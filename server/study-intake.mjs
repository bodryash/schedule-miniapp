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
async function read(path,data){
  if(/\.(csv|txt|tsv)$/i.test(path))return data.toString("utf8");
  const pdf=/\.pdf$/i.test(path);
  if(!pdf&&!/\.(png|jpe?g)$/i.test(path))return "";
  const args=pdf?["pdftotext","-layout",path,"-"]:["tesseract",path,"stdout","-l","rus+eng","--psm","6","-c","preserve_interword_spaces=1"];
  return (await run("prlimit",["--as=536870912","--cpu=9","--",...args],{
    timeout:12000,maxBuffer:64000,env:{PATH:"/usr/bin:/bin",OMP_THREAD_LIMIT:"1"}
  })).stdout;
}

const drafts=new Map();
let busy=false;
const team="\n\n— Команда :Расписания";
export async function preview(uid,caption,path,data,send,owner){
  const match=/^(?:расписание\s+)?([a-z0-9-]{2,60})\s+([1-6])\s+([\p{L}\d_-]{1,32})$/iu.exec(caption.trim());
  if(!uid||busy||data.length>5000000)return;
  if(!match){
    if(!/\.(png|jpe?g|pdf)$/i.test(path))return;
    busy=true;
    try{
      const {times,dates}=extractClues(await read(path,data));
      if(!owner||(!dates.length&&times.length<2))return;
      const lines=["Предварительный разбор файла. Проверь по оригиналу."];
      if(dates.length)lines.push("Даты: "+dates.slice(0,10).join(", "));
      if(times.length)lines.push("Распознанное время: "+times.slice(0,14).join(", "));
      lines.push("Автоматически не опубликовано. Команда получила оригинал.");
      return await send(owner,lines.join("\n")+team);
    }finally{busy=false;}
  }
  busy=true;
  let csv;
  try { csv=table(await read(path,data)); } catch {csv=null;} finally {busy=false;}
  if(!csv)return send(uid,"Не удалось уверенно разобрать таблицу. Оригинал остался у команды для ручной проверки."+team);
  const [,faculty,course,group]=match;
  for(const [key,d] of drafts)if(d.until<Date.now()||d.uid===uid&&!d.review) drafts.delete(key);
  if(drafts.size>=100)return;
  const key=randomUUID();
  const summary=faculty+" · "+course+" курс · "+group+"\nКаждую неделю, без подгрупп\n\n"+csv;
  drafts.set(key,{uid,faculty:faculty.toLowerCase(),course:Number(course),group,csv,summary,until:Date.now()+86400000});
  return send(uid,"Сверь все строки с оригиналом. Это только черновик.\n"+summary+team,key);
}
export async function review(uid,owner,key,yes,send,publish){
  const d=drafts.get(key);
  if(!d||d.until<Date.now()||String(uid)!==String(d.review?owner:d.uid)||d.busy)return "Черновик недоступен.";
  if(!yes){drafts.delete(key);return "Автоимпорт отменён. Оригинал сохранён для проверки.";}
  d.busy=true;
  try{
    if(!d.review){
      const next=randomUUID();
      await send(owner,"Проверь перед созданием PR в main. Отправитель "+d.uid+"\n"+d.summary+team,next);
      drafts.delete(key);
      drafts.set(next,{...d,review:true,busy:false});
      return "Передал команде на проверку.";
    }
    const url=await publish(d.faculty,d.course,d.group,d.csv);
    drafts.delete(key);
    await send(owner,"Изменения готовы к проверке: "+url+team);
    return "Создан запрос на проверку в main.";
  }finally{d.busy=false;}
}

// Owner diagnostics only. Never publish or acknowledge a historical upload.
export async function inspectAttachment(path){
  if(busy)return {busy:true};
  busy=true;
  try{
    const text=await read(path,null);
    const {times,dates,slots}=extractClues(text);
    return {slots,characters:text.trim().length,rows:text.split("\n").filter(l=>l.trim()).length,
      times:[...new Set(times)].slice(0,12),dates:[...new Set(dates)].slice(0,12),
      keywords:[...new Set(text.toLowerCase().match(/экзамен|зач[её]т|консультаци[яи]|группа|психологи[яи]|педагогика|практикум|язык|лекция|семинар/g)||[])],
      ready:Boolean(table(text))};
  }catch{return {failed:true};}finally{busy=false;}
}

export function extractClues(text){
  const calendar=/\b(?:0?[1-9]|[12]\d|3[01])[./](?:0?[1-9]|1[0-2])[./]20\d\d\b/g;
  const dates=[...new Set(text.match(calendar)||[])];
  const clock=/\b(?:[01]?\d|2[0-3])[:.][0-5]\d\b/g;
  const rows=text.replace(calendar," ").split(/\r?\n/).filter(s=>s.trim());
  const slots=[],times=[];
  for(const [i,row] of rows.entries()){
    if(i===0&&/\d:\d\d/.test(row)&&!/\d:\d\d\s*[-–—]\s*\d/.test(row))continue;
    const matches=(row.match(clock)||[]).map(t=>t.replace(".",":").padStart(5,"0"));
    times.push(...matches);
    if(matches.length===2&&matches[0]<matches[1])slots.push(matches.join("–"));
  }
  return {times:[...new Set(times)],dates,slots};
}
