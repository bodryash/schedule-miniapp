import {proposals} from "./mag-review.mjs";
import {organize} from "./intake-ai.mjs";
import {lookup,identify,sessionHeader,sessionTable} from "./intake-match.mjs";
import {readFileSync} from "node:fs";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {randomUUID} from "node:crypto";

const header="день;пара;предмет;тип;преподаватель;аудитория";
export function table(text) {
  if(text.length>64000)return null;
  const rows=text.replace(/^\uFEFF/,"").trim().split(/\r?\n/).filter(x=>x.trim())
    .map(x=>(x.includes(";") ? x.split(";") : x.trim().split(/[|\t]|\s{2,}/)).map(v=>v.trim()));
  if(rows[0]?.join(";").toLowerCase()===header) rows.shift();
  if(!rows.length || rows.length>40) return null;
  const seen=new Set();
  for(const r of rows){
    r[0]=r[0].toLowerCase();
    if(r.length!==6 || !/^(пн|вт|ср|чт|пт|сб)$/.test(r[0]) || !/^[1-9]$/.test(r[1]) ||
       !r[2] || r.some(v=>v.length>90||/[<>\u0000-\u001f\ufffd]/.test(v)) ||
       /ч[её]тн|подгруп|недел|через раз|экзамен|зач[её]т/i.test(r.join(" ")))return null;
    const slot=r[0]+r[1];
    if(seen.has(slot))return null;
    seen.add(slot);
  }
  const csv=[header,...rows.map(r=>r.join(";"))].join("\n");
  return csv.length<=3000?csv:null;
}

const run=promisify(execFile);
import {fileURLToPath} from "node:url";
const gridPath=fileURLToPath(new URL("./grid.py",import.meta.url));
export async function scanGrid(path){
  if(!/\.(png|jpe?g)$/i.test(path))return null;
  try{
    const {stdout}=await run("prlimit",["--as=536870912","--cpu=20","--","/usr/bin/python3",gridPath,path],{
      timeout:23000,maxBuffer:64000,env:{PATH:"/usr/bin:/bin",OMP_THREAD_LIMIT:"1",PYTHONUTF8:"1"}});
    return JSON.parse(stdout).map(([subject,teacher,kind,details])=>{
      details=details.replace(/(\d\d\.\d\d)\.?(20\d\d)(?=\d\d?[.:]\d\d)/g,"$1.$2 ").replace(/ДЗ(?=\s|$)/gu,"Д3");
      const {dates,times}=extractClues(details);
      return {subject,teacher,kind,details,dates,times};
    });
  }catch{return null}
}
function gridCSV(rows){
  if(!rows?.length)return null;
  const lines=[];
  for(const {subject,teacher,kind,details,dates,times} of rows){
    const room=details.match(/(?:ауд\.?\s*| )([А-ЯA-Z]?\d{1,4}[а-я]?)\s*$/i);
    if(!subject||!teacher||!room||dates.length!==1||times.length!==1||
       !/^(?:зач[её]т|экзамен|консультация)$/i.test(kind)||/групп/i.test(details)||
       !/^\d\d\.\d\d\.\d{4}\s+\d{1,2}[.:]\d\d\s+(?:ауд\.?\s*)?[А-ЯA-Z]?\d{1,4}[а-я]?$/i.test(details))return null;
    lines.push([dates[0],times[0],subject,kind,teacher,room[1]].join(";"));
  }
  return sessionTable(lines.join("\n"));
}
async function read(path,data){
  if(/\.(csv|txt|tsv)$/i.test(path))return (data??readFileSync(path)).toString("utf8");
  if(/\.(docx|xlsx)$/i.test(path)){
    const script=fileURLToPath(new URL("./office_text.py",import.meta.url));
    return (await run("prlimit",["--as=268435456","--cpu=6","--","/usr/bin/python3","-I",script,path],{
      timeout:9000,maxBuffer:512000,env:{PATH:"/usr/bin:/bin",LANG:"C.UTF-8"}
    })).stdout;
  }
  const pdf=/\.pdf$/i.test(path);
  if(!pdf&&!/\.(png|jpe?g)$/i.test(path))return "";
  const args=pdf?["pdftotext","-layout",path,"-"]:["tesseract",path,"stdout","-l","rus+eng","--psm","6","-c","preserve_interword_spaces=1"];
  return (await run("prlimit",["--as=536870912","--cpu=9","--",...args],{
    timeout:12000,maxBuffer:64000,env:{PATH:"/usr/bin:/bin",OMP_THREAD_LIMIT:"1"}
  })).stdout;
}

let drafts=new Map();
// Expire owner approvals after a day, including across service restarts.
export function useDraftStore(db){
  db.exec("CREATE TABLE IF NOT EXISTS intake_drafts (id TEXT PRIMARY KEY, payload TEXT NOT NULL, expires INTEGER NOT NULL)");
  const prune=()=>db.prepare("DELETE FROM intake_drafts WHERE expires<=?").run(Date.now());
  drafts={
    get size(){prune();return db.prepare("SELECT count(*) AS n FROM intake_drafts").get().n},
    get(id){const row=db.prepare("SELECT payload FROM intake_drafts WHERE id=?").get(id);return row&&JSON.parse(row.payload)},
    set(id,d){db.prepare("INSERT INTO intake_drafts VALUES(?,?,?)").run(id,JSON.stringify(d),d.until)},
    delete(id){db.prepare("DELETE FROM intake_drafts WHERE id=?").run(id)}
  };
  prune();
}
const reviewing=new Set();
let queue=Promise.resolve();
let busy=false;
const team="\n\n— Команда :Расписания";
const waiting=new Map();
export async function complete(uid,text,send){
  const item=waiting.get(uid);
  if(!item||item.until<Date.now()||!text)return false;
  const target=identify(text,item.hint);
  if(!target)return false;
  waiting.delete(uid);
  if(item.hint){
    const title=item.hint[2]+" · "+target.group;
    await send(uid,"Этот файл уже подключён. Спасибо! Поделись расписанием с одногруппниками."+team,null,{...target,title});
    return true;
  }
  await offer(uid,target,item.csv,send,item.owner);
  return true;
}

export function preview(...args){
  const task=queue.then(()=>processUpload(...args));
  queue=task.catch(()=>{});
  return task;
}
async function processUpload(uid,caption,path,data,send,owner,aiKey){
  if(!uid)return;
  if(data.length>5000000)return send(uid,"Файл больше 5 МБ. Для автоматического разбора пришли только страницы своей группы."+team);
  waiting.delete(uid);
  const hint=lookup(data);
  const raw=/^([a-z0-9-]{2,60})\s+([1-6])\s+([\p{L}\d_-]{1,32})$/iu.exec(caption.trim());
  const target=raw&&!hint?{faculty:raw[1],course:Number(raw[2]),group:raw[3]}:identify(caption,hint);
  let csv;
  if(!hint){

    busy=true;
    try{
      const text=await read(path,data).catch(()=>"");
      const grid=await scanGrid(path);
      csv=sessionTable(text)||table(text)||gridCSV(grid);
      if(!csv&&owner){
        const organized=await organize(text,uid,aiKey).catch(()=>null);
        if(organized)csv=sessionTable(organized)||table(organized);
      }
      if(!csv){
        const {times,dates}=extractClues(text);
        const cells=grid;
        if(owner){
          await send(owner,["Предварительный разбор файла · id "+uid,
            cells?.length?"По строкам, нужно сверить:\n"+cells.map(r=>[r.subject,r.teacher,r.kind,r.details].join(" · ")).join("\n").slice(0,2850):"",
            dates.length?"Даты: "+dates.slice(0,10).join(", "):"",
            times.length?"Распознанное время: "+times.slice(0,14).join(", "):"",
            "Проверь оригинал. Автоматически не опубликовано."].filter(Boolean).join("\n")+team);
        }
        await send(uid,"Не удалось уверенно разобрать таблицу. Оригинал у команды для ручной проверки."+team);
        return;
      }
    }finally{busy=false;}
  }

  if(target&&!hint)return offer(uid,target,csv,send,owner);
  for(const [id,d] of waiting)if(d.until<Date.now())waiting.delete(id);
  if(waiting.size>=500)waiting.delete(waiting.keys().next().value);
  waiting.set(uid,{hint,csv,owner,until:Date.now()+1800000});
  if(hint&&target)return complete(uid,caption,send);
  await send(uid,(hint?"Узнал файл — "+hint[2]+". Напиши номер своей группы, пришлю ссылку.":"Таблицу прочитал. Укажи факультет, курс и группу одним сообщением, например «МПГУ ФНО 2 курс 204 группа».")+team);
}

async function offer(uid,{faculty,course,group},csv,send,owner){
  if(!owner||drafts.size>=500)return send(uid,"Файл сохранён для ручной проверки."+team);
  const session=csv.startsWith(sessionHeader);
  const title=faculty+" · "+course+" курс · "+group;
  const summary=title+(session?"\nСессия по датам":"\nКаждую неделю, без подгрупп")+"\n\n"+csv;
  if(faculty.toLowerCase()==="msu-fgp"||csv.split("\n").slice(1).some(row=>{
    const [,time,subject,type,,room]=row.split(";");
    return !subject||!type||!room||time==="?"||/[?]|уточн|предварит|подгруп|проект/i.test(row);
  })){
    await send(owner,"Требуется ручная проверка · id "+uid+"\n"+summary+team);
    return send(uid,"Передал расписание команде для проверки."+team);
  }
  const key=randomUUID();
  drafts.set(key,{uid,faculty:faculty.toLowerCase(),course:Number(course),group,csv,title,until:Date.now()+86400000});
  try{
    await send(owner,"Добавить в основное расписание? Отправитель "+uid+
      "\nСтрок: "+(csv.split("\n").length-1)+" · подтверждение действует сутки\n"+summary+team,key);
  }catch(e){drafts.delete(key);throw e}
  await send(uid,"Спасибо! Отправил расписание на подтверждение владельцу. Сообщу после публикации."+team);
}

export async function stageChecked(uid,owner,item,send){
  const {faculty,course,group,events,mode,title}=item;
  if(!owner||!uid||drafts.size>=500)throw Error("owner required");
  if(mode==="cutoff"){
    const key=randomUUID();
    drafts.set(key,{uid,faculty,course,group,title,csv:"",cutoff:"2026-12-20",until:Date.now()+86400000});
    try{
      return await send(owner,title+"\nСтудент просит убрать обычные занятия с 20 декабря. Номер группы не указан. По его файлам предлагаю применить к 1-му курсу ВМК (22 группы)."+
        "\nПосле подтверждения обычные пары останутся по 19.12.2026 включительно. Уйдут 524 записи пар за 21–26 декабря. Зачёты, экзамены и другие курсы останутся без изменений."+
        "\nПодтверждай, только если срок общий для курса. Кнопка действует сутки."+team,key);
    }catch(e){drafts.delete(key);throw e}
  }
  const existing=mode==="existing";
  const dated=mode==="new";
  const lines=dated?events.map(r=>{
    const period=r.dates.length===1?r.dates[0]:r.dates[0]+"…"+r.dates.at(-1)+(r.dates.length<10?" через неделю":"");
    return [period,["","Пн","Вт","Ср","Чт","Пт","Сб"][r.day],r.start+"–"+r.end,r.subject,r.room,r.teacher].join(" · ");
  }):events.map(([day,time,subject,kind,teacher,room])=>[day,time||"?",kind,subject,room,teacher].filter(Boolean).join(" · "));
  const csv=dated?"":sessionTable(events.map(row=>row.join(";")).join("\n"));
  if(!existing&&!dated&&!csv)throw Error("invalid table");
  const sports=existing&&group==="Менеджмент в спорте";
  const action=existing?(sports?
    "Уже в расписании. Подтвердить отправку студентке ссылки на спорт и вопроса о дате английского для II группы. Дублей не будет.":
    "Уже в расписании. Подтвердить сверку без повторной публикации и без отправки студентке чужой группы."):
    "Подтвердить добавление в основное расписание и сообщение отправителю.";
  const note=existing?"\nII группа Мишиной · 10:45 · Е629 — нет даты, не добавлено.":
    dated?"\nПервая неделя нечётная. 18.12 вместо лекции — практика.":"";
  const text=[title,action,"Отправитель "+uid+" · строк "+lines.length+" · кнопка действует сутки",...lines,note].join("\n")+team;
  if(text.length>4000)throw Error("long draft");
  const key=randomUUID();
  drafts.set(key,{uid,faculty,course,group,title,csv,existing,sports,dated:dated?events:null,until:Date.now()+86400000});
  try{return await send(owner,text,key)}
  catch(e){drafts.delete(key);throw e}
}
export async function stageReview(owner,name,send){
  if(!owner||!Object.hasOwn(proposals,name)||drafts.size>=500)throw Error("unsupported proposal");
  const key=randomUUID();
  drafts.set(key,{reviewName:name,until:Date.now()+86400000});
  try{return await send(owner,proposals[name]+"\n\nПодтверждение действует сутки."+team,key)}
  catch(e){drafts.delete(key);throw e}
}
export async function review(uid,owner,key,yes,send,publish,approve){
  if(!owner||String(uid)!==String(owner)||reviewing.has(key))return "Черновик недоступен.";
  const d=drafts.get(key);
  if(!d||d.until<=Date.now()){drafts.delete(key);return "Черновик недоступен."}
  if(!yes){drafts.delete(key);return "Публикация отменена. Оригинал сохранён."}
  reviewing.add(key);
  try{
    if(d.reviewName){
      const status=await approve(d.reviewName);
      drafts.delete(key);
      return status;
    }
    if(d.existing){
      if(d.sports)await send(d.uid,"Спасибо за уточнение! Вот расписание именно для «Менеджмента в спорте». Подскажи, пожалуйста, дату зачёта у II группы Мишиной в 10:45, ауд. Е629, если знаешь. Поделись ботом с одногруппниками."+team,null,{faculty:d.faculty,group:d.group,title:d.title});
      drafts.delete(key);
      return "Сверка подтверждена · "+d.title+(d.sports?". Ссылка отправлена.":". Дубли не добавлены.");
    }
    if(!d.dated&&!d.cutoff){
      const clean=d.csv.startsWith(sessionHeader)?sessionTable(d.csv):table(d.csv);
      if(!clean||clean!==d.csv)return "Нужна ручная проверка таблицы.";
    }
    const sha=await publish(d.faculty,d.course,d.group,d.csv,true,d.dated,d.cutoff);
    if(!sha)throw Error("unconfirmed");
    drafts.delete(key);
    let status="Уведомление отправлено.";
    try{
      if(d.cutoff)await send(d.uid,"Спасибо за уточнение! Убрали обычные пары с 20 декабря у первого курса ВМК. Сессия осталась. Поделись, пожалуйста, ботом с одногруппниками."+team);
      else await send(d.uid,"Спасибо! Расписание опубликовано. Сайт обновится в течение нескольких минут. Поделись ботом с одногруппниками."+team,null,{faculty:d.faculty,group:d.group,title:d.title});
    }catch{status="Не удалось уведомить отправителя."}
    return "Опубликовано · "+d.title+"\n"+status+"\nhttps://github.com/bodryash/schedule-miniapp/commit/"+sha;
  }catch(e){
    return "Публикация не подтверждена. "+(["collision","duplicate","unknown group","unsafe row","row"].includes(e.message)?
      "Проверь группу, время и совпадения с расписанием.":"Проверь main перед повтором.");
  }finally{reviewing.delete(key)}
}

// Owner diagnostics only. Never publish or acknowledge a historical upload.
export async function inspectAttachment(path){
  if(busy)return {busy:true};
  busy=true;
  try{
    const text=await read(path,null);
    const {times,dates,slots}=extractClues(text);
    const grid=await scanGrid(path);
    return {grid,known:lookup(readFileSync(path))?.[2]||null,slots,characters:text.trim().length,rows:text.split("\n").filter(l=>l.trim()).length,
      times:[...new Set(times)].slice(0,12),dates:[...new Set(dates)].slice(0,12),
      keywords:[...new Set(text.toLowerCase().match(/экзамен|зач[её]т|консультаци[яи]|группа|психологи[яи]|педагогика|практикум|язык|лекция|семинар/g)||[])],
      ready:Boolean(sessionTable(text)||table(text)||gridCSV(grid))};
  }catch{return {failed:true};}finally{busy=false;}
}

export function extractClues(text){
  const calendar=/\b(?:0?[1-9]|[12]\d|3[01])[./](?:0?[1-9]|1[0-2])[./](?:20)?\d\d\b/g;
  const dates=[...new Set((text.match(calendar)||[]).map(d=>d.replace(/([./])(\d\d)$/,(_,sep,y)=>sep+"20"+y)))];
  const clock=/\b(?:[01]?\d|2[0-3])[:.][0-5]\d\b/g;
  const rows=text.replace(calendar," ").split(/\r?\n/).filter(s=>s.trim());
  const slots=[],times=[];
  for(const [i,row] of rows.entries()){
    if(i===0&&!text.split(/\r?\n/,1)[0].match(calendar)&&/\d:\d\d/.test(row)&&!/\d:\d\d\s*[-–—]\s*\d/.test(row))continue;
    const matches=(row.match(clock)||[]).map(t=>t.replace(".",":").padStart(5,"0"));
    times.push(...matches);
    if(matches.length===2&&matches[0]<matches[1])slots.push(matches.join("–"));
  }
  return {times:[...new Set(times)],dates,slots};
}
