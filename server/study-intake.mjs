import {sender} from "../worker/src/sender.js";
import {reconcile,normCode} from "./gemini-cards.mjs";
import {csvHeader,datedPlan,csvDetails} from "./dated-csv.mjs";
import {sourceLink,collect,audit,root as psyRoot} from "./psy-calendar.mjs";
import {pdfGrid,interpretMany} from "./pdf-session.mjs";
import {prepare,example,isGrid} from "./faculty-intake.mjs";
import {destination,sheetLink,sheetData,matrixSessions,matrixReport,compareMatrix} from "./intake-input.mjs";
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

let drafts=new Map(),store;
// Use the latest direct Telegram profile, including a removed username.
function applicant(id){
  const row=store?.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='users'").get()
    ? store.prepare("SELECT name,username FROM users WHERE id=?").get(id) : null;
  return sender({id,...row});
}
// Expire owner approvals after a day, including across service restarts.
export function useDraftStore(db){
  store=db;
  db.exec("CREATE TABLE IF NOT EXISTS intake_unreadable (uid TEXT,album TEXT,expires INTEGER NOT NULL,PRIMARY KEY(uid,album))");
  db.prepare("DELETE FROM intake_unreadable WHERE expires<=?").run(Date.now());
  db.exec("CREATE TABLE IF NOT EXISTS intake_drafts (id TEXT PRIMARY KEY, payload TEXT NOT NULL, expires INTEGER NOT NULL)");
  const prune=()=>db.prepare("DELETE FROM intake_drafts WHERE expires<=?").run(Date.now());
  drafts={
    get size(){prune();return db.prepare("SELECT count(*) AS n FROM intake_drafts").get().n},
    get(id){const row=db.prepare("SELECT payload FROM intake_drafts WHERE id=?").get(id);return row&&JSON.parse(row.payload)},
    set(id,d){db.prepare("INSERT INTO intake_drafts VALUES(?,?,?)").run(id,JSON.stringify(d),d.until)},
    delete(id){db.prepare("DELETE FROM intake_drafts WHERE id=?").run(id)}
  };
  prune();
  db.exec("CREATE TABLE IF NOT EXISTS intake_waiting (uid TEXT PRIMARY KEY,payload TEXT NOT NULL,expires INTEGER NOT NULL)");
  const clear=()=>db.prepare("DELETE FROM intake_waiting WHERE expires<=?").run(Date.now());
  clear();
  waiting={
    get(uid){clear();const row=db.prepare("SELECT payload FROM intake_waiting WHERE uid=?").get(String(uid));return row&&JSON.parse(row.payload)},
    set(uid,item){
      clear();
      db.prepare("INSERT OR REPLACE INTO intake_waiting VALUES(?,?,?)").run(String(uid),JSON.stringify(item),item.until);
      db.exec("DELETE FROM intake_waiting WHERE uid IN (SELECT uid FROM intake_waiting ORDER BY expires DESC LIMIT -1 OFFSET 500)");
    },
    delete(uid){db.prepare("DELETE FROM intake_waiting WHERE uid=?").run(String(uid))}
  };
}
const reviewing=new Set();
const jobs=new Map();
let imageQueue=Promise.resolve();
let busy=0;
const team="\n\n— Команда :Расписания";
let waiting=new Map();
const detailed=s=>(s?.match(/\|/g)||[]).length>=3;
const photoDetails=s=>typeof s==="string"&&s.length<=250&&!/https?:|\n|[?]/i.test(s)&&
  (detailed(s)||/\d/.test(s)&&/курс/i.test(s)&&/групп/i.test(s));
export function missedPhoto(uid,album){
  if(!store||!uid||!album)return;
  store.prepare("DELETE FROM intake_unreadable WHERE expires<=?").run(Date.now());
  store.prepare("INSERT OR REPLACE INTO intake_unreadable VALUES(?,?,?)").run(String(uid),String(album),Date.now()+86400000);
}
function albumIncomplete(uid,item){
  return item.photos&&item.album&&store?.prepare("SELECT 1 FROM intake_unreadable WHERE uid=? AND album=? AND expires>?").get(String(uid),String(item.album),Date.now());
}
const instructions="Для нового факультета или сетки по дням пришли одной строкой по образцу\n"+example+
  "\nДля сессии достаточно первых четырёх полей. Для обычной таблицы без времени вместо «верх первая» укажи интервалы с первой пары через запятую, например 09:00-10:30,10:40-12:10.";
async function stageFaculty(uid,text,item,send){
  let plan;
  try{plan=prepare(text,item)}catch(e){
    await send(uid,e.message+".\n"+instructions+team);
    return true;
  }
  if(plan.existing){
    await offer(uid,plan,plan.csv,send,item.owner);
    waiting.delete(uid);
    return true;
  }
  const {tenant,schedule,create}=plan;
  const {lessons,groups,meta}=schedule;
  const {id:group,course}=groups[0];
  const faculty=tenant.id;
  if(!item.owner||drafts.size>=500){
    await send(uid,"Передал файл на ручную проверку."+team);return true;
  }
  if(!create&&globalThis.SCHEDULE_READ_DATA?.("data/"+faculty+"/groups.json")?.some(g=>[g.id,g.title].some(v=>String(v).toLowerCase()===group.toLowerCase()))){
    await send(item.owner,"Сверь обновление существующей группы "+faculty+" · "+group+" · "+applicant(uid)+team);
    await send(uid,"Группа уже есть. Передал изменения на сверку."+team);
    waiting.delete(uid);return true;
  }
  const title=[tenant.university,tenant.faculty,course+" курс",group].join(" · ");
  const key=randomUUID();
  const heading=(create?"Создать факультет и группу":"Добавить группу")+" · "+key.slice(0,8)+"\n"+title+
    "\nБакалавриат · "+meta.period.from+"–"+meta.period.to+" · "+applicant(uid)+
    "\nСтрок "+lessons.length+" · занятий "+lessons.reduce((a,l)=>a+l.dates.length,0);
  let page=heading;
  for(const r of lessons){
    const line="\n\n"+[r.type,r.subject,r.teacher||"без преподавателя",r.room||"без аудитории"].join(" · ")+
      "\n"+r.start+(r.end?"–"+r.end:"")+" · "+r.dates.join(", ");
    if(page.length+line.length>3750){await send(item.owner,page+team);page=heading}
    page+=line;
  }
  drafts.set(key,{uid,faculty,course,group,title,csv:"dated",...(create?{proposal:plan}:{dated:lessons}),until:Date.now()+86400000});
  try{await send(item.owner,page+"\n\nПодтвердить все строки в main? Кнопка действует сутки."+team,key)}
  catch(e){drafts.delete(key);throw e}
  waiting.delete(uid);
  await send(uid,"Спасибо! Отправил на подтверждение владельцу. Сообщу после публикации."+team);
  return true;
}
export async function autoSession(path,target,uid,key,grid,all=false){
  const catalog=globalThis.SCHEDULE_READ_DATA?.("data/tenants.json");
  const entry=catalog?.find(t=>t.id===target?.faculty&&t.path);
  if(!entry||entry.id==="msu-fgp"||!globalThis.SCHEDULE_READ_DATA("data/"+entry.id+"/groups.json")?.some(g=>g.id===target.group&&Number(g.course)===target.course))throw Error("unknown group");
  grid??=await pdfGrid(path);
  const known=globalThis.SCHEDULE_READ_DATA("data/"+entry.id+"/groups.json").filter(g=>Number(g.course)===target.course);
  const targets=all?grid.groups.map(id=>{
    const found=known.filter(g=>String(g.id).toLowerCase()===id.toLowerCase());
    if(found.length!==1)throw Error("unknown column");
    return {...target,group:found[0].id};
  }):[target];
  if(!targets.some(t=>t.group===target.group))throw Error("missing group");
  const items=await interpretMany(grid,targets,uid,key);
  const live=globalThis.SCHEDULE_READ_DATA("data/"+entry.id+"/schedule.json");
  for(const item of items){
    item.silent=item.group!==target.group;
    verifySession(item,entry,live);
  }
  return all?items:items[0];
}
function verifySession(item,entry,live){
  const target=item;
  item.title=entry.university+" · "+(entry.short||entry.faculty)+" · "+target.course+" курс · "+target.group;
  if(!live?.lessons)throw Error("no schedule");
  const slots=item.events.map(([date,time])=>live.lessons.filter(l=>l.group===target.group&&l.dates?.includes(date)&&l.start===time));
  if(slots.some(rows=>rows.length)){
    if(!slots.every((rows,i)=>rows.length===1&&["subject","type","teacher","room"].every((k,j)=>rows[0][k]===item.events[i][j+2])))throw Error("schedule conflict");
    item.mode="existing";
    item.verified=true;
  }
  return item;
}
export async function stageDates(uid,owner,parts,metadata,year,send,warning=""){
  const plan=datedPlan(parts,metadata,year);
  const {tenant,schedule,missing}=plan;
  const {lessons,groups,meta}=schedule;
  const {id:group,course}=groups[0],title=[tenant.university,tenant.faculty,course+" курс",groups[0].title].join(" · ");
  const key=randomUUID();
  const dates=new Set(lessons.map(l=>l.dates[0]));
  const update=plan.update;
  const describe=r=>[r.start+"–"+r.end,r.subject,r.type,r.teacher,r.room].join(" · ");
  const details=update?.changes.map(({before,row})=>row.dates[0]+" "+(before?describe(before)+" → ":"+ ")+describe(row))||(warning.startsWith("Распознано")?lessons.map(l=>l.dates[0]+" "+describe(l)):[]);
  const lines=[title,(update?.existing?"Уже подключено · сверка":update&&!update.addGroup?"Обновление группы":"Новая группа")+" · отправитель "+applicant(uid),meta.period.from+" — "+meta.period.to,
    "Занятий "+lessons.length+" · учебных дней "+dates.size,warning,
    missing.length?"Пропущены строки без данных: "+missing.slice(0,15).join(", "):"",
    "Предметы: "+[...new Set(lessons.map(l=>l.subject))].join(", ").slice(0,850),
    "Первые и последние записи:",...[...new Set([...lessons.slice(0,4),...lessons.slice(-3)])].map(l=>[l.dates[0],l.start,l.subject,l.room].join(" · ").slice(0,210)),
    update?"Изменений "+details.length:"",
    update?.existing?"Подтвердить сверку без повторной публикации?":"Подтвердить публикацию в main и ответ отправителю? Кнопка действует сутки."];
  if(!owner||drafts.size>=500)throw Error("Нет места для черновика");
  let page=title;
  for(const line of details){
    if(page.length+line.length>3700){await send(owner,page+team);page=title}
    page+="\n"+line;
  }
  if(details.length)await send(owner,page+team);
  drafts.set(key,{uid,faculty:tenant.id,course,group,title,csv:"",existing:update?.existing,proposal:plan,until:Date.now()+86400000});
  try{return await send(owner,lines.filter(Boolean).join("\n")+team,key)}catch(e){drafts.delete(key);throw e}
}
const csvRow=values=>values.map(v=>'"'+v.replaceAll('"','""')+'"').join(",");
export function datedSheet(text){
  const lines=text.trim().split(/\r?\n/);
  const delim=lines[0].includes("\t")?"\t":";";
  if(!csvHeader.test(lines[0].split(delim).map(x=>x.trim()).join(",")))return;
  if(csvHeader.test(lines[0]))return text;
  const rows=lines.slice(1).filter(x=>x.trim()).map(x=>x.split(delim));
  if(!rows.length||rows.some(r=>r.length!==6))return;
  return rows.map(csvRow).join("\n");
}
async function mobileCards(path){
  if(!/\.(png|jpe?g)$/i.test(path))return;
  const script=fileURLToPath(new URL("./day_cards.py",import.meta.url));
  const {stdout}=await run("prlimit",["--as=536870912","--cpu=15","--","/usr/bin/python3","-I",script,path],{
    timeout:18000,maxBuffer:32000,env:{PATH:"/usr/bin:/bin",OMP_THREAD_LIMIT:"1",PYTHONUTF8:"1"}});
  return JSON.parse(stdout);
}
const photoTimers=new Map();

export function matchAlbum(item,refs,read=globalThis.SCHEDULE_READ_DATA){
  if(!item.parts?.length||!read)return;
  const tenants=read("data/tenants.json")||[],matches=[];
  const headers=[...new Set((item.headers||[]).map(normCode).filter(Boolean))];
  const candidates=new Set(refs);
  // A full distinctive group code can identify a first-time sender's imported group.
  // Do not infer a group from an unqualified number or a prefix.
  if(headers.length===1&&headers[0].length>=7&&/[а-яa-z]/.test(headers[0])&&/\d/.test(headers[0])){
    for(const t of tenants){
      if(!/^uni-[a-f0-9]{12}$/.test(t.id)||t.path!==t.id)continue;
      const groups=read("data/"+t.id+"/groups.json");
      if(!Array.isArray(groups))continue;
      for(const g of groups)if(normCode(g.title||g.id)===headers[0])candidates.add(t.id+"/"+g.id);
    }
  }
  for(const ref of candidates){
    const [id,g]=ref.split("/");
    const tenant=tenants.find(t=>t.id===id&&t.path===id&&/^uni-[a-f0-9]{12}$/.test(id));
    if(!tenant||!g)continue;
    const schedule=read("data/"+id+"/schedule.json");
    const group=schedule?.groups.find(x=>x.id===g);
    if(!group)continue;
    const code=normCode(group.title||g);
    const exact=headers.length===1&&headers[0]===code;
    if(headers.some(h=>h!==code&&(
      h.length>=6&&h.slice(0,6)!==code.slice(0,6) ||
      h.length>=3&&/\d$/.test(h)&&/\d$/.test(code))))continue;
    const metadata=[tenant.university,tenant.faculty,group.course,group.title||g].join(" | ");
    const old=schedule.lessons.filter(l=>l.group===g);
    for(const year of new Set(old.flatMap(l=>l.dates||[]).map(d=>Number(d.slice(0,4))))){
      let plan;
      try{plan=datedPlan(item.parts,metadata,year)}catch{continue}
      if(!plan.update||plan.update.addGroup)continue;
      const count=plan.schedule.lessons.length,known=count-plan.update.changes.length;
      if(!exact&&known<2)continue;
      matches.push({metadata,year,known,count,title:group.title||g,changes:plan.update.changes.length});
    }
  }
  return matches.length===1?matches[0]:null;
}
function conflictNote(item){
  if(!item?.differences)return "";
  return "Распознавание требует проверки · "+item.differences+"\n"+(item.diff||[]).join("\n").slice(0,2600);
}
async function checkConflicts(uid,item,send){
  const note=albumIncomplete(uid,item)?"Часть альбома не прочиталась. Сверь все файлы перед публикацией.":conflictNote(item);
  if(!note)return false;
  await send(item.owner,["⚠️ Сверка снимков · "+applicant(uid),note,
    "Остановил подготовку к публикации. Оригиналы сохранены, проверь отмеченные строки."].join("\n")+team);
  if(waiting.get(uid)?.revision===item.revision)waiting.delete(uid);
  await send(uid,"На снимках есть неоднозначные строки. Передал их команде на проверку. Если есть исходная таблица, пришли её, пожалуйста."+team);
  return true;
}
export async function finishAlbum(uid,send,replay=null,aiKey){
  const notify=!replay,item=replay||waiting.get(uid);
  if(!item?.photos||!store||!item.owner)return;
  if(notify){
    if(await checkConflicts(uid,item,send))return {matched:false,conflicts:item.differences};
    if(photoDetails(item.caption)&&await complete(uid,item.caption,send,aiKey))return {metadata:true};
  }
  const refs=store.prepare("SELECT prefs FROM shares WHERE owner=? ORDER BY created DESC LIMIT 25").all(uid)
    .flatMap(({prefs})=>{try{return [JSON.parse(prefs).group].filter(x=>typeof x==="string")}catch{return []}});
  const match=matchAlbum(item,refs);
  if(!match){
    if(notify){
      if(item.dueAt)waiting.set(uid,{...item,dueAt:0});
      const title=(item.headers||[]).join(" / ").slice(0,120);
      await send(uid,"Снимки у меня. Уточни данные одной строкой, например «МГУ | История | 1 | 101 | 2027». Укажи свой вуз, факультет, курс, полный код группы и год занятий. Фото повторять не нужно."+team);
      await send(item.owner,"🕓 Жду уточнение группы · "+applicant(uid)+"\nПринято файлов: "+item.parts.length+(title?" · на снимке "+title:"")+
        "\nЗапросил вуз, факультет, курс, группу и год. После ответа продолжу разбор."+team);
    }
    return {matched:false};
  }
  if(!replay)waiting.delete(uid);
  const summary="По фото · "+match.title+" · занятий "+match.count+", уже есть "+match.known+", изменений "+match.changes;
  let sent;
  try{
    sent=await stageDates(uid,item.owner,item.parts,match.metadata,match.year,send,summary+
      (item.scans?.some(Boolean)?"\nGemini · файлов "+item.scans.filter(Boolean).length+" из "+item.scans.length+
        (item.matched?" · сверено с OCR: "+item.matched+" строк":" · дополнительная сверка недоступна"):"")+

      (item.cuts?.length?"\nПроверь края снимков за "+item.cuts.join(", "):""));
  }catch(e){if(!replay&&!waiting.get(uid))waiting.set(uid,item);throw e}
  if(notify)await send(uid,"Проверил расписание группы "+match.title+". "+(match.changes?
    "Занятий на снимках — "+match.count+". Уже есть "+match.known+". На подтверждение отправил изменения ("+match.changes+"). Напишу, когда они появятся.":
    "Все распознанные занятия уже есть в расписании. Отправил на контрольную сверку.")+team);
  return {matched:true,summary,mid:sent?.message_id,at:sent?.date};
}
function deferAlbum(uid,send,delay,aiKey){
  clearTimeout(photoTimers.get(uid));
  photoTimers.set(uid,setTimeout(async()=>{
    photoTimers.delete(uid);
    const item=waiting.get(uid);
    if(!item?.photos||!item.dueAt)return;
    if(active.has(String(uid))||globalThis.SCHEDULE_PENDING_UPLOADS?.(uid,item.album))return deferAlbum(uid,send,Date.now()-item.dueAt>10000?5000:800,aiKey);
    if(item.dueAt>Date.now())return deferAlbum(uid,send,item.dueAt-Date.now(),aiKey);
    try{await finishAlbum(uid,send,null,aiKey)}
    catch{
      const current=waiting.get(uid);
      if(current?.revision===item.revision){
        waiting.set(uid,{...current,dueAt:0});
        await send(item.owner,"⚠️ Не удалось завершить сверку фото · "+applicant(uid)+". Проверь сохранённые оригиналы."+team).catch(()=>{});
        await send(uid,"Не удалось завершить сверку. Снимки сохранены, повторно присылать их не нужно."+team).catch(()=>{});
      }
    }
  },Math.max(1,delay)).unref());
}
// Recover only active debounces. Never re-send a past request for clarification.
export function resumeAlbums(send,aiKey){
  if(!store)return 0;
  const rows=store.prepare("SELECT uid, json_extract(payload,'$.dueAt') AS dueAt FROM intake_waiting WHERE expires>? AND json_extract(payload,'$.photos')=1 AND json_extract(payload,'$.dueAt')>0").all(Date.now());
  for(const {uid,dueAt} of rows)deferAlbum(Number(uid),send,Math.max(1200,dueAt-Date.now()),aiKey);
  return rows.length;
}
// Recheck saved photos through the same parser, without contacting the sender.
export async function recheckAlbum(uid,paths,owner,send){
  if(active.has(String(uid))||photoTimers.has(uid))throw Error("busy");
  const cards=[];
  for(const path of paths){
    const card=await mobileCards(path);
    if(!card?.rows.length)return {matched:false,failed:cards.length};
    cards.push(card);
  }
  if(active.has(String(uid))||photoTimers.has(uid))throw Error("busy");
  const album={owner,photos:true,parts:cards.map(c=>c.rows.map(csvRow).join("\n")),
    headers:cards.map(c=>c.group),cuts:[...new Set(cards.filter(c=>c.incomplete).map(c=>c.date))]};
  const result=await finishAlbum(uid,send,album);
  return {...result,rows:cards.map(c=>c.rows.length)};
}
export async function collectCards(uid,card,send,owner,ticket={},aiKey){
  let prev=waiting.get(uid);
  if(!card.rows?.length)return;
  if(ticket.album&&prev?.album&&ticket.album!==prev.album){
    if(prev.dueAt&&!globalThis.SCHEDULE_PENDING_UPLOADS?.(uid,prev.album))await finishAlbum(uid,send,null,aiKey);
    if(waiting.get(uid)?.revision===prev.revision){
      await send(owner,"📎 Новый альбом · "+applicant(uid)+"\nПредыдущий набор требует отдельной проверки. Снимки двух альбомов не объединял."+team);
      waiting.delete(uid);
    }
    prev=null;
  }
  const parts=prev?.parts||[];
  const data=card.rows.map(csvRow).join("\n");
  if(parts.length>=80)return send(uid,"Лимит 80 частей. Заверши сбор перед следующим файлом."+team);
  const caption=[ticket.reply,ticket.caption,prev?.caption].find(photoDetails);
  if(parts.includes(data)&&!card.conflicts&&prev?.photos&&(!card.group||prev.headers?.includes(card.group))){
    if(caption&&caption!==prev.caption)waiting.set(uid,{...prev,caption});
    if(prev.dueAt&&store)deferAlbum(uid,send,Math.max(100,prev.dueAt-Date.now()),aiKey);
    return;
  }
  if(data&&!parts.includes(data))parts.push(data);
  const cuts=[...new Set([...(prev?.cuts||[]),...(card.incomplete||!data?[card.date]:[])])];
  const headers=[...new Set([...(prev?.headers||[]),card.group].filter(Boolean))];
  const scans=[...(prev?.scans||[]),card.vision?card.rows.length:0];
  const diff=[...new Set([...(prev?.diff||[]),...(card.diff||[])])].slice(0,5);
  const differences=(prev?.differences||0)+(card.conflicts||0);
  const codes=headers.map(normCode).filter(x=>x.length>=3);
  const disagreement=codes.some(x=>x!==codes[0]&&(/\d$/.test(x)&&/\d$/.test(codes[0])||x.slice(0,6)!==codes[0].slice(0,6)));
  if(disagreement)diff.unshift("В одном наборе разные группы: "+headers.join(", ").slice(0,160));
  const delay=ticket.album?2400:7500;
  waiting.set(uid,{parts,cuts,headers,scans,diff,differences:differences+Number(disagreement),photos:true,owner,
    revision:randomUUID(),album:ticket.album||prev?.album,matched:(prev?.matched||0)+(card.matched||0),
    caption:caption?.slice(0,250),dueAt:Date.now()+delay,until:Date.now()+86400000});
  if(store)deferAlbum(uid,send,delay,aiKey);

}
async function csvPart(uid,text,send,owner,aiKey){
  const previous=waiting.get(uid);
  const parts=previous?.parts||[];
  if(parts.includes(text))return send(uid,"Эта часть уже сохранена."+team);
  if(parts.length>=80||text.length>120000)return send(uid,"Пришли расписание одним CSV до 120 000 символов."+team);
  clearTimeout(photoTimers.get(uid));photoTimers.delete(uid);
  waiting.set(uid,{...(previous?.parts?previous:{}),dueAt:0,parts:[...parts,text],owner,until:Date.now()+86400000});
  return send(uid,"Сохранено частей: "+(parts.length+1)+". Присылай следующие. В конце напиши вуз | факультет | курс | группа | год, например МГУ | История | 1 | 101 | 2027."+team);
}
export async function complete(uid,text,send,aiKey){
  const item=waiting.get(uid);
  if(!item||item.until<Date.now()||!text)return false;
  if(item.parts){
    if(/^сбросить заявку$/i.test(text)){waiting.delete(uid);await send(uid,"Сбор заявки сброшен."+team);return true}
    if(text.length>250||!/\d/.test(text)||!/[|]|курс|групп/i.test(text)||/^(?:напиши|отправь|забань|поставь|разбань)/i.test(text))return false;
    if(item.photos&&globalThis.SCHEDULE_PENDING_UPLOADS?.(uid,item.album)&&!active.has(String(uid))){
      waiting.set(uid,{...item,caption:text,dueAt:Date.now()+2400});
      deferAlbum(uid,send,2400,aiKey);
      await send(uid,"Запомнил данные. Дождусь оставшихся снимков и проверю их вместе."+team);
      return true;
    }
    if(await checkConflicts(uid,item,send))return true;
    const input=text.replace(/\s*\|\s*20\d\d\s*$/,"");
    const info=await csvDetails(input,uid,aiKey).catch(()=>null);
    if(!info||info.split("|").filter(p=>p.trim()).length!==4){
      if(item.photos&&waiting.get(uid)?.revision===item.revision)waiting.set(uid,{...item,dueAt:0});
      await send(uid,"Напиши одной строкой вуз | факультет | курс | группа | год."+team);return true
    }
    const code=normCode(info.split("|")[3]);
    if(item.photos&&item.headers?.some(h=>{
      const label=normCode(h);
      return label.length>=3&&code.length>=3&&label!==code&&/\d$/.test(label)&&/\d$/.test(code);
    })){
      waiting.set(uid,{...item,dueAt:0});
      await send(uid,"Код группы не совпадает с заголовком снимка. Проверь полный код и пришли данные ещё раз. Начать заново — «Сбросить заявку»."+team);
      return true;
    }
    const now=new Date(),year=Number(text.match(/(?:\||\s)\s*(20\d\d)\s*(?:г(?:од)?\.?)?$/i)?.[1])||now.getUTCFullYear()+Number(now.getUTCMonth()>=10&&/\d\d\.0[1-4]"?,/.test(item.parts[0]));
    if(JSON.stringify(waiting.get(uid))!==JSON.stringify(item)){
      await send(uid,"Пришли новые данные. После последней части повтори группу."+team);return true;
    }
    waiting.delete(uid);
    try{await stageDates(uid,item.owner,item.parts,info,year,send,item.photos?"Распознано по фото. Сверь группу и записи с оригиналами. Обрезанные снимки: "+(item.cuts?.join(", ")||"нет"):"")}
    catch(e){
      if(!waiting.get(uid))waiting.set(uid,{...item,dueAt:0});
      await send(item.owner,"Нужна сверка CSV · "+applicant(uid)+" · "+info+"\n"+e.message.slice(0,100)+team);
      await send(uid,"Не удалось собрать таблицу. "+e.message.slice(0,100)+". Данные сохранены для проверки."+team);
      return true;
    }
    await send(uid,"Собрал все части и отправил владельцу на подтверждение."+team);return true;
  }
  if(item.manual){
    if(text.length>250||/https?:|[;\n]/i.test(text)||!(/курс|групп|\d{3}/i.test(text)&&/\d/.test(text)))return false;
    const target=destination(text);
    const label=target?[target.faculty,target.course+" курс",target.group].join(" · "):text;
    waiting.delete(uid);
    try{await send(item.owner,"Уточнение к файлу "+item.manual+" · "+applicant(uid)+"\n"+label+"\nНужна ручная сверка."+team)}
    catch(e){waiting.set(uid,item);throw e}
    await send(uid,"Спасибо! Передал уточнение вместе с файлом на проверку. Повторно отправлять его не нужно."+team);
    return true;
  }
  if(!item.pdf&&!item.hint&&detailed(text)&&text.length<=500&&!/[;\n]|https?:/i.test(text))return stageFaculty(uid,text,item,send);
  if(item.grid){
    if(!/курс|групп|\d{3}/i.test(text))return false;
    await send(uid,instructions+team);return true;
  }
  if(text.length>250||/https?:|рассыл|разошли|[;\n]/i.test(text))return false;
  const target=item.hint?identify(text,item.hint):destination([item.caption,text].filter(Boolean).join(" "))||destination(text);
  if(!target){
    if(!/(?:^|\s)\d{3}(?:\s|$)|групп|курс/i.test(text))return false;
    await send(uid,"Не могу однозначно выбрать группу. Напиши вуз, факультет, курс и одну группу вместе, например «МГУ ВМК 1 курс 101». " +instructions+team);
    return true;
  }
  waiting.delete(uid);
  if(item.hint){
    const title=item.hint[2]+" · "+target.group;
    await send(uid,"Этот файл уже подключён. Спасибо! Поделись расписанием с одногруппниками."+team,null,{...target,title});
    return true;
  }
  if(item.pdf){
    const plans=await autoSession(null,target,uid,aiKey,item.pdf,true).catch(()=>null);
    const plan=plans?.find(p=>!p.silent);
    if(!plan){
      await send(item.owner,"Проверь PDF вручную · "+item.file+" · "+target.faculty+" · "+target.group+" · "+applicant(uid)+team);
      await send(uid,"Передал файл и группу на ручную проверку."+team);
    }else{
      for(const draft of plans)await stageChecked(uid,item.owner,draft,send);
      await send(uid,(plan.verified?"Записи группы "+target.group+" уже есть в расписании. ":"Расписание группы "+target.group+" отправлено владельцу на подтверждение. ")+plan.note+team);
    }
    return true;
  }
  const csv=item.matrix?item.matrix[target.group]:item.csv;
  if(!csv){
    await send(item.owner,"Не разобрал колонку "+target.group+" · "+target.faculty+" · "+applicant(uid)+". Проверь исходную таблицу."+team);
    await send(uid,"Не получилось точно прочитать твою колонку. Пришли отдельный скриншот группы вместе с датами."+team);
    return true;
  }
  try{await offer(uid,target,csv,send,item.owner)}catch(e){waiting.set(uid,item);throw e}
  return true;
}

const reading=new Map();
const active=new Map();
const deferred=new Map();
export function beginIntake(uid,caption="",album=""){
  const ticket={caption,album,until:Date.now()+120000};
  reading.set(String(uid),ticket);
  for(const [key,r] of reading)if(r.until<Date.now())reading.delete(key);
  return ticket;
}
export function preview(...args){
  const id=String(args[0]);
  const ticket=args[7]||beginIntake(id,args[1]);
  args[7]=ticket;
  active.set(id,(active.get(id)||0)+1);
  const vision=globalThis.SCHEDULE_VISION&&/\.(png|jpe?g)$/i.test(args[2])&&args[3]?.length<=5000000
    ? Promise.resolve().then(()=>globalThis.SCHEDULE_VISION(args[0],args[2],args[3])).catch(()=>null):null;
  // OCR is CPU-bound on a small VPS. Keep it serial but overlap it with model I/O.
  const scan=/\.(png|jpe?g)$/i.test(args[2])&&args[3]?.length<=5000000
    ? (imageQueue=imageQueue.then(()=>mobileCards(args[2])).catch(()=>null)):null;
  const previous=jobs.get(id)||Promise.resolve();
  const task=previous.catch(()=>{}).then(()=>processUpload(...args.slice(0,8),vision,scan)).finally(async()=>{
    const n=active.get(id)-1;
    if(n)active.set(id,n);
    else{
      active.delete(id);
      const text=deferred.get(id);
      deferred.delete(id);
      if(text&&!await complete(args[0],text,args[4],args[6]))await args[4](args[0],"Не удалось привязать уточнение. Пришли группу вместе с таблицей."+team);
    }
    if(reading.get(id)===ticket)reading.delete(id);
  });
  jobs.set(id,task);
  const release=()=>{if(jobs.get(id)===task)jobs.delete(id)};
  task.then(release,release);
  return task;
}
async function processUpload(uid,caption,path,data,send,owner,aiKey,ticket,vision,scan){
  if(!uid)return;
  if(data.length>5000000){
    missedPhoto(uid,ticket.album);
    if(owner)await send(owner,"📎 Файл больше 5 МБ · "+applicant(uid)+"\nСохранён во входящих. Запросил только страницы группы."+team);
    return send(uid,"Файл больше 5 МБ. Для автоматического разбора пришли только страницы своей группы."+team);
  }
  if(/\.(csv|txt)$/i.test(path)&&csvHeader.test(data.toString("utf8").split(/\r?\n/)[0]))return csvPart(uid,data.toString("utf8"),send,owner,aiKey);
  const cards=reconcile(await scan,await vision);
  if(cards)return collectCards(uid,cards,send,owner,ticket,aiKey);
  const prior=waiting.get(uid);
  if(prior?.parts){
    const extra=datedSheet(await read(path,data).catch(()=>""));
    if(extra)return csvPart(uid,extra,send,owner,aiKey);
    missedPhoto(uid,ticket.album);
    await send(owner,"Отдельный файл у заявки "+applicant(uid)+" не удалось объединить. Проверь оригинал."+team);
    return send(uid,"Прошлые части сохранены. Этот файл передан на сверку отдельно. Чтобы начать заново, напиши «Сбросить заявку»."+team);
  }
  waiting.delete(uid);
  const hint=lookup(data);
  const target=hint?identify(caption,hint):destination(caption);
  let csv,matrix;
  if(!hint){

    busy++;
    try{
      if(owner&&aiKey&&/\.pdf$/i.test(path)){
        const pdf=await pdfGrid(path).catch(()=>null);
        if(pdf){
          waiting.set(uid,{pdf,owner,file:String(path).split(/[\\/]/).pop(),caption:caption.slice(0,250),until:Date.now()+1800000});
          if(target||ticket.reply)return complete(uid,target?caption:ticket.reply,send,aiKey);
          return send(uid,"Вижу таблицу сессии. Напиши вуз, факультет, курс и группу одним сообщением."+team);
        }
      }
      const text=await read(path,data).catch(()=>"");
      const sheet=datedSheet(text);
      if(sheet)return csvPart(uid,sheet,send,owner,aiKey);
      if(text.length<=64000&&isGrid(text)){
        const item={grid:text,owner,until:Date.now()+1800000};
        waiting.set(uid,item);
        const info=detailed(ticket.reply)?ticket.reply:caption;
        if(detailed(info))return stageFaculty(uid,info,item,send);
        return send(uid,"Вижу сетку по дням недели. "+instructions+team);
      }
      const grid=await scanGrid(path);
      csv=sessionTable(text)||table(text)||gridCSV(grid);
      if(!csv){
        const report=matrixReport(text);
        matrix=matrixSessions(text,report);
        if(report&&Object.keys(report.result).length){
          if(target&&report.result[target.group]&&owner&&await stageMatrix(owner,target.faculty,text,send)){
            return send(uid,"События твоей группы из ведомости уже есть в расписании. Спасибо! Поделись ботом с одногруппниками."+team,null,{...target,title:target.group});
          }
          if(owner&&Object.keys(report.warnings).length){
            const notes=Object.entries(report.warnings).map(([g,w])=>g+" · "+w.join(", ")+"\n"+report.result[g]?.join("\n"));
            await send(owner,"Нужна сверка отдельных колонок · "+applicant(uid)+"\n"+notes.join("\n").slice(0,3650)+team);
          }
          matrix??={};
        }
      }
      if(!csv&&!matrix&&owner){
        if(globalThis.SCHEDULE_DATED_DOCUMENT&&/\.(pdf|docx|xlsx|txt|csv|tsv)$/i.test(path)){
          const card=await globalThis.SCHEDULE_DATED_DOCUMENT(uid,text).catch(()=>null);
          if(card)return collectCards(uid,card,send,owner,ticket,aiKey);
        }
        const organized=await organize(text,uid,aiKey).catch(()=>null);
        if(organized)csv=sessionTable(organized)||table(organized);
      }
      if(!csv&&!matrix){
        missedPhoto(uid,ticket.album);
        const {times,dates}=extractClues(text);
        const cells=grid;
        if(owner){
          const manual=String(path).split(/[\\/]/).pop().slice(-130);
          const info=ticket.reply||caption;
          if(!target&&!ticket.target&&!ticket.reply)waiting.set(uid,{manual,owner,until:Date.now()+1800000});
          await send(owner,["Предварительный разбор файла · "+applicant(uid),manual,info?.slice(0,250),
            cells?.length?"По строкам, нужно сверить:\n"+cells.map(r=>[r.subject,r.teacher,r.kind,r.details].join(" · ")).join("\n").slice(0,2850):"",
            dates.length?"Даты: "+dates.slice(0,10).join(", "):"",
            times.length?"Распознанное время: "+times.slice(0,14).join(", "):"",
            "Проверь оригинал. Автоматически не опубликовано."].filter(Boolean).join("\n")+team);
        }
        await send(uid,"Не удалось уверенно разобрать таблицу. Оригинал у команды для ручной проверки."+team);
        return;
      }
    }finally{busy--;}
  }

  const info=detailed(ticket.reply)?ticket.reply:caption;
  if(!hint&&detailed(info)){
    const item={csv,matrix,owner,until:Date.now()+1800000};
    waiting.set(uid,item);
    return stageFaculty(uid,info,item,send);
  }
  if(!hint&&!matrix&&(target||ticket.target))return offer(uid,target||ticket.target,csv,send,owner);
  if(waiting instanceof Map)for(const [id,d] of waiting)if(d.until<Date.now())waiting.delete(id);
  if(waiting.size>=500)waiting.delete(waiting.keys().next().value);
  waiting.set(uid,{hint,csv,matrix,owner,caption:caption.slice(0,250),until:Date.now()+1800000});
  if((hint||matrix)&&(target||ticket.reply))return complete(uid,target?caption:ticket.reply,send);
  await send(uid,(hint?"Узнал файл — "+hint[2]+". Напиши номер своей группы, пришлю ссылку.":"Таблицу прочитал. Укажи факультет, курс и группу одним сообщением, например «МПГУ ФНО 2 курс 204 группа».\n"+instructions)+team);
}

async function offer(uid,{faculty,course,group},csv,send,owner){
  if(!owner||drafts.size>=500)return send(uid,"Файл сохранён для ручной проверки."+team);
  const session=csv.startsWith(sessionHeader);
  const entry=globalThis.SCHEDULE_READ_DATA?.("data/tenants.json")?.find(t=>t.id===faculty);
  const title=(entry?entry.university+" · "+(entry.faculty||entry.short):faculty)+" · "+course+" курс · "+group;
  const summary=title+(session?"\nСессия по датам":"\nКаждую неделю, без подгрупп")+"\n\n"+csv;
  const catalog=globalThis.SCHEDULE_READ_DATA?.("data/"+faculty+"/groups.json");
  const known=catalog?.some(g=>String(g.id).toLowerCase()===group.toLowerCase());
  if(faculty.toLowerCase()==="msu-fgp"||(catalog&&session!==known)||csv.split("\n").slice(1).some(row=>{
    const [,time,subject,type,,room]=row.split(";");
    return !subject||!type||!room||time==="?"||/[?]|уточн|предварит|подгруп|проект/i.test(row);
  })){
    const reason=faculty==="msu-fgp"?"У ФГП отдельный формат расписания.":catalog&&session!==known?
      (session?"Группа не найдена.":"У группы уже есть расписание, нужна сверка изменений."):"Проверь время, аудитории и подгруппы.";
    await send(owner,"Требуется ручная проверка · "+applicant(uid)+"\n"+reason+"\n"+summary+team);
    return send(uid,"Передал расписание команде для проверки."+team);
  }
  const key=randomUUID();
  drafts.set(key,{uid,faculty:faculty.toLowerCase(),course:Number(course),group,csv,title,until:Date.now()+86400000});
  try{
    await send(owner,"Добавить в основное расписание? Отправитель "+applicant(uid)+
      "\nСтрок: "+(csv.split("\n").length-1)+" · подтверждение действует сутки\n"+summary+team,key);
  }catch(e){drafts.delete(key);throw e}
  await send(uid,"Спасибо! Отправил расписание на подтверждение владельцу. Сообщу после публикации."+team);
}

export async function stageMatrix(owner,faculty,text,send){
  if(!owner||drafts.size>=500||typeof text!=="string"||!/^[-a-z0-9]+$/.test(faculty))return null;
  const entry=globalThis.SCHEDULE_READ_DATA("data/tenants.json")?.find(t=>t.id===faculty&&t.path===faculty);
  if(!entry)return null;
  const report=matrixReport(text);
  const match=compareMatrix(report,globalThis.SCHEDULE_READ_DATA("data/"+faculty+"/schedule.json"));
  if(!match)return null;
  const {summary,total,exams,notes}=match;
  const title=entry.university+" · "+entry.faculty+" · групп "+summary.length;
  const message=[title,"Все "+total+" событий перечисленных групп уже есть в основном расписании. Экзаменов "+exams+".",
    "Группа и число событий",summary.join("   |   "),
    notes.length?"Проверь особенности оригинала\n"+Object.entries(report.warnings).map(([g,w])=>g+" — "+w.join(", ")).join("\n")+"\n"+notes.join("\n"):"",
    "Подтвердить сверку без повторной публикации. Данные не изменятся, студенты сообщений не получат. Кнопка действует сутки."].filter(Boolean).join("\n\n")+team;
  if(message.length>4000)return null;
  const key=randomUUID();
  drafts.set(key,{uid:owner,existing:true,title,until:Date.now()+86400000});
  try{return await send(owner,message,key)}catch(e){drafts.delete(key);throw e}
}

export async function stageChecked(uid,owner,item,send){
  const {faculty,course,group,events,mode,title}=item;
  if(!owner||!uid||drafts.size>=500)throw Error("owner required");
  if(mode==="cutoff"){
    const key=randomUUID();
    drafts.set(key,{uid,faculty,course,group,title,csv:"",cutoff:"2026-12-20",until:Date.now()+86400000});
    try{
      return await send(owner,title+"\n"+applicant(uid)+"\nСтудент просит убрать обычные занятия с 20 декабря. Номер группы не указан. По его файлам предлагаю применить к 1-му курсу ВМК (22 группы)."+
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
  const action=item.verified?"Все строки ниже уже есть в основном расписании. Подтвердить сверку без повторной публикации и уведомления.":existing?(sports?
    "Уже в расписании. Подтвердить отправку студентке ссылки на спорт и вопроса о дате английского для II группы. Дублей не будет.":
    "Уже в расписании. Подтвердить сверку без повторной публикации и без отправки студентке чужой группы."):
    item.silent?"Добавить в основное расписание без уведомления отправителя из другой группы?":"Подтвердить добавление в основное расписание и сообщение отправителю.";
  const note=item.verified?item.note:existing?"\nII группа Мишиной · 10:45 · Е629 — нет даты, не добавлено.":
    dated?"\nПервая неделя нечётная. 18.12 вместо лекции — практика.":item.note||"";
  const text=[title,action,"Отправитель "+applicant(uid)+" · строк "+lines.length+" · кнопка действует сутки",...lines,note].join("\n")+team;
  if(text.length>4000)throw Error("long draft");
  const key=randomUUID();
  drafts.set(key,{uid,faculty,course,group,title,csv,existing,sports,silent:item.silent,dated:dated?events:null,until:Date.now()+86400000});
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
async function notifyApplicant(d,send,body,withLink=true){
  const recipient=applicant(d.uid);
  const target=withLink?{faculty:d.faculty,group:d.group,title:d.title}:undefined;
  try{
    const result=await send(d.uid,body+team,null,target);
    const time=result?.date?new Date(result.date*1000).toLocaleString("ru-RU",{timeZone:"Europe/Moscow"})+" МСК":"";
    return ["Уведомление отправлено · "+recipient,time,result?.text||((target?d.title+"\n":"")+body+team)].filter(Boolean).join("\n");
  }catch{return "Не удалось уведомить отправителя · "+recipient+". Проверь доставку."}
}
export async function review(uid,owner,key,yes,send,publish,approve,onStart){
  if(!owner||String(uid)!==String(owner)||reviewing.has(key))return "Черновик недоступен.";
  const d=drafts.get(key);
  if(!d||d.until<=Date.now()){drafts.delete(key);return "Черновик недоступен."}
  if(!yes){
    if(d.faculty==="msu-psy")psyJob={state:"idle"};
    drafts.delete(key);
    if(!d.silent&&d.uid&&String(d.uid)!==String(owner)&&!d.reviewName&&!d.existing){
      return "Публикация отменена. Оригинал сохранён.\n"+await notifyApplicant(d,send,"Черновик не опубликован. Пришли актуальную таблицу с вузом, факультетом, курсом и группой.",false);
    }
    return "Публикация отменена. Оригинал сохранён.";
  }
  reviewing.add(key);
  try{
    await onStart?.();
    if(d.reviewName){
      const status=await approve(d.reviewName);
      drafts.delete(key);
      return status;
    }
    if(d.existing){
      let status="";
      if(!d.silent&&d.proposal?.update?.existing)status=await notifyApplicant(d,send,"Сверили присланные занятия. Они уже есть в расписании. Спасибо! Поделись ботом с одногруппниками.");
      if(!d.silent&&d.sports)status=await notifyApplicant(d,send,"Спасибо за уточнение! Вот расписание именно для «Менеджмента в спорте». Подскажи, пожалуйста, дату зачёта у II группы Мишиной в 10:45, ауд. Е629, если знаешь. Поделись ботом с одногруппниками.");
      drafts.delete(key);
      return "Сверка подтверждена · "+d.title+". Дубли не добавлены."+(status?"\n"+status:"");
    }
    if(!d.proposal&&!d.dated&&!d.cutoff){
      const clean=d.csv.startsWith(sessionHeader)?sessionTable(d.csv):table(d.csv);
      if(!clean||clean!==d.csv)return "Нужна ручная проверка таблицы.";
    }
    const sha=await publish(d.faculty,d.course,d.group,d.csv,true,d.dated,d.cutoff,d.proposal);
    if(!sha)throw Error("unconfirmed");
    drafts.delete(key);
    if(d.silent)return "Опубликовано · "+d.title+" без повторного уведомления.";
    const schedule=d.proposal?.schedule;
    const scope=schedule?.groups.length>1
      ? "Подключён весь факультет. Групп в каталоге — "+schedule.groups.length+", с занятиями — "+new Set(schedule.lessons.map(l=>l.group)).size+"."
      : "";
    const status=await notifyApplicant(d,send,d.cutoff?
      "Спасибо за уточнение! Убрали обычные пары с 20 декабря у первого курса ВМК. Сессия осталась. Поделись, пожалуйста, ботом с одногруппниками.":
      "Спасибо! "+(scope||"Расписание опубликовано.")+" Сайт обновится в течение нескольких минут. Поделись ботом с одногруппниками.",!d.cutoff);
    return (scope?d.proposal.tenant.university+" · "+d.proposal.tenant.faculty+"\n"+scope+"\nГруппа отправителя — "+d.group:"Опубликовано · "+d.title)+"\n"+status+"\nhttps://github.com/bodryash/schedule-miniapp/commit/"+sha;
  }catch(e){
    return "Публикация не подтверждена. "+(["collision","duplicate","unknown group","unsafe row","row"].includes(e.message)?
      "Проверь группу, время и совпадения с расписанием.":"Проверь main перед повтором.");
  }finally{reviewing.delete(key)}
}

// Owner diagnostics only. Never publish or acknowledge a historical upload.
export async function inspectAttachment(path){
  if(busy)return {busy:true};
  busy++;
  try{
    const text=await read(path,null);
    const {times,dates,slots}=extractClues(text);
    const grid=await scanGrid(path);
    return {grid,known:lookup(readFileSync(path))?.[2]||null,slots,characters:text.trim().length,rows:text.split("\n").filter(l=>l.trim()).length,
      times:[...new Set(times)].slice(0,12),dates:[...new Set(dates)].slice(0,12),
      keywords:[...new Set(text.toLowerCase().match(/экзамен|зач[её]т|консультаци[яи]|группа|психологи[яи]|педагогика|практикум|язык|лекция|семинар/g)||[])],
      ready:Boolean(sessionTable(text)||table(text)||gridCSV(grid))};
  }catch{return {failed:true};}finally{busy--;}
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

const fetching=new Set(), recent=new Map();
let psyJob={state:"idle"};
export function psychologyJob(){return psyJob}
export function startPsychology(uid,slug,send,owner,key){
  if(!owner||!uid||!slug||psyJob.state==="running"||psyJob.until>Date.now())return false;
  const job=psyJob={state:"running",progress:"catalog"};
  void (async()=>{
    const {plan,group}=await collect(slug,s=>job.progress=s);
    const {tenant,schedule,total,exams,empty}=plan;
    if(empty.includes(group.title))throw Error("empty requested calendar");
    job.progress="GigaChat";
    const {checked}=await audit(plan,key,group.id).catch(()=>({checked:false}));
    const token=randomUUID(),until=Date.now()+86400000;
    const title="МГУ · Факультет психологии · "+group.title;
    const examples=schedule.lessons.filter(l=>l.group===group.id&&l.type==="Экзамен").slice(0,6)
      .map(l=>l.dates[0]+" "+l.start+" · "+l.subject+" · "+l.room);
    const text=["Подключить весь факультет психологии МГУ?",psyRoot,
      "Заявка "+applicant(uid)+" · "+group.title+" · "+schedule.meta.period.from+" — "+schedule.meta.period.to,
      "Групп "+schedule.groups.length+" · с занятиями "+(schedule.groups.length-empty.length),
      "Записей "+total+" · из них экзаменов "+exams,
      empty.length?"Нет записей в источнике: "+empty.join(", "):"",
      checked?"GigaChat проверил примеры типов занятий.":"Типы по календарю, проверка GigaChat не подтверждена.",
      ...examples,"После подтверждения — публикация в main и уведомление отправителю. Кнопка действует сутки."].filter(Boolean).join("\n")+team;
    if(text.length>4000||drafts.size>=500)throw Error("draft limit");
    drafts.set(token,{uid,faculty:tenant.id,course:group.course,group:group.id,title,csv:"",proposal:plan,until});
    try{
      const sent=await send(owner,text,token);
      Object.assign(job,{state:"sent",at:sent.date,mid:sent.message_id,text,until,checked});
    }catch(e){drafts.delete(token);throw e}
  })().catch(e=>{job.state="failed";job.error=String(e.message).slice(0,140);
    void send(owner,"Не удалось собрать расписание психфака · "+slug+" · "+job.progress+". Публикации не было."+team).catch(()=>{})});
  return true;
}
export async function intakeText(uid,text,send,owner,aiKey){
  if(!uid||!owner||!text||text.startsWith("/")||/рассылк|разошли/i.test(text))return false;
  const sheet=datedSheet(text);
  if(sheet){await csvPart(uid,sheet,send,owner,aiKey);return true}
  if(active.has(String(uid))&&text.length<=250&&(/\|.*\|.*\|/.test(text)||/курс.*групп/i.test(text))){
    deferred.set(String(uid),text);
    await send(uid,"Сначала дочитаю файлы, затем сверю группу."+team);
    return true;
  }
  if(waiting.get(uid)?.parts)return complete(uid,text,send,aiKey);
  const slug=sourceLink(text);
  if(slug){
    const existing=globalThis.SCHEDULE_READ_DATA?.("data/msu-psy/groups.json");
    if(existing){
      const group=existing.find(g=>g.slug===slug);
      if(group){
        await send(uid,"Факультет уже подключён. Если в календаре есть изменения, уточни дату и предмет."+team,null,{faculty:"msu-psy",course:group.course,group:group.id,title:group.title});
        return true;
      }
      return false;
    }
    const started=startPsychology(uid,slug,send,owner,aiKey);
    await send(uid,(started?"Спасибо за ссылку! Проверяю календари всего психфака МГУ. Публикацию подтвердит владелец.":"Заявка по психфаку уже на проверке.")+team);
    return true;
  }
  const current=reading.get(String(uid));
  if(current&&current.until>Date.now()&&text.length<=200&&!/[;\n]|https?:/i.test(text)){
    if(detailed(text)){current.reply=text;await send(uid,"Запомнил данные. Ещё читаю файл."+team);return true}
    const target=destination(current.caption+" "+text)||destination(text);
    if(target&&!destination(current.caption)){
      current.target=target;
      current.reply=text;
      await send(uid,"Запомнил группу "+target.group+". Ещё читаю файл."+team);
      return true;
    }
  }
  const link=sheetLink(text);
  const lines=text.trim().split(/\r?\n/);
  const caption=lines.length>1&&/[;\t|]|\d{2}\.\d{2}\.20\d\d/.test(text)&&(destination(lines[0])||detailed(lines[0])&&/курс/i.test(lines[0]))?lines.shift():"";
  const body=lines.join("\n");
  const plain=caption&&lines.every(line=>/^\d{2}\.\d{2}\.20\d\d\s+\d{1,2}:\d\d\s+.*(?:экзамен|зач[её]т|консультация)/i.test(line));
  if(!link&&!plain&&!isGrid(body)&&!sessionTable(body)&&!table(body)&&!matrixSessions(body))return complete(uid,text,send,aiKey);
  if(fetching.has(uid)||fetching.size>=8||Date.now()-(recent.get(uid)||0)<10000){
    await send(uid,"Подожди 10 секунд и пришли таблицу ещё раз."+team);return true;
  }
  fetching.add(uid);
  for(const [id,t] of recent)if(Date.now()-t>10000)recent.delete(id);
  recent.set(uid,Date.now());
  try{
    const data=link?await sheetData(link):Buffer.from(body);
    await preview(uid,link?link.caption:caption,"input.tsv",data,send,owner,aiKey);
  }catch{
    await send(uid,"Не удалось обработать таблицу. Пришли файл XLSX, PDF или скриншот с группой."+team);
  }finally{fetching.delete(uid)}
  return true;
}
