// Device-only entries stay on the device. An app event enters this list only
// after its owner chooses a reminder in the authenticated Telegram app.
import {clockMinutes,moveDay} from "./study-time.js";
const dateOK = d => typeof d==="string" && /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10)===d;
const timeOK = t => typeof t==="string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t);
const text = (s,n=80) => typeof s==="string" ? s.replace(/[\u0000-\u001f]/g," ").trim().slice(0,n) : "";
const display = e => e.date.split("-").reverse().join(".")+" · "+e.start+"–"+e.end+" · "+e.title+(e.place?" · "+e.place:"")+(e.weekly?" · каждую неделю":"");
const normal = s => text(s).toLowerCase().replace(/ё/g,"е").replace(/^["«]|["»]$/g,"").replace(/([а-я]{3,})у(?=\s|$)/g,"$1а");
const id = () => crypto.randomUUID().replaceAll("-","");
export async function ensureEvents(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS bot_events(uid INTEGER PRIMARY KEY, rev INTEGER NOT NULL, items TEXT NOT NULL)").run();
}
export async function events(db,uid) {
  await ensureEvents(db);
  const row=await db.prepare("SELECT rev,items FROM bot_events WHERE uid=?").bind(uid).first();
  return {rev:row?.rev||0,items:row?JSON.parse(row.items):[]};
}
export async function writeEvents(db,uid,rev,items) {
  if(!Number.isSafeInteger(rev)||rev<0||items.length>60) return false;
  // A stale editor must never recreate data after the account was erased.
  const r=rev===0
    ? await db.prepare("INSERT OR IGNORE INTO bot_events(uid,rev,items) VALUES (?,1,?) RETURNING rev").bind(uid,JSON.stringify(items)).first()
    : await db.prepare("UPDATE bot_events SET rev=rev+1,items=? WHERE uid=? AND rev=? RETURNING rev").bind(JSON.stringify(items),uid,rev).first();
  return !!r;
}
export const leads=[5,10,15,30,60];
export function validEvent(e) {
  return e && typeof e.title==="string" && text(e.title) && text(e.title)===e.title &&
    text(e.place)===e.place && dateOK(e.date) && timeOK(e.start) && timeOK(e.end) &&
    (e.end>e.start || (e.overnight===true && e.end<e.start));
}
export function occurs(e,day) {
  return e.date===day || (e.weekly===true && day>=e.date &&
    new Date(day).getUTCDay()===new Date(e.date).getUTCDay());
}
const byTime=(a,b)=>(a.date+a.start).localeCompare(b.date+b.start);
export function onDate(items,day) {
  return items.filter(e=>occurs(e,day)).map(e=>({...e,date:day})).sort(byTime);
}
// Expand only the next instance. A recurring task must not fill the entire list.
export function upcoming(items,day,from="00:00") {
  const rows=[];
  for(const e of items){
    if(e.date+e.start>=day+from)rows.push(e);
    else if(e.weekly){
      let offset=(new Date(e.date).getUTCDay()-new Date(day).getUTCDay()+7)%7;
      if(!offset&&e.start<from)offset=7;
      rows.push({...e,date:moveDay(day,offset)});
    }
  }
  return rows.sort(byTime);
}
// A task spanning midnight blocks both days when searching for free time.
export function occupied(items,day) {
  const today=onDate(items,day).map(e=>e.end<e.start?{...e,end:"24:00"}:e);
  const carry=onDate(items,moveDay(day,-1)).filter(e=>e.end<e.start&&e.end!=="00:00")
    .map(e=>({...e,date:day,start:"00:00"}));
  return [...carry,...today];
}

export async function editEvent(db,uid,body,canNotify=false) {
  const {items,rev}=await events(db,uid);
  const i=items.findIndex(e=>e.id===body.id);
  const add=body.add===true;
  if(add && (!canNotify || !/^bot-app-[a-z0-9_-]{8,64}$/i.test(body.id) || body.remove))return false;
  if(!add && i<0)return false;
  if(body.remove===true){
    if(body.rev!==rev)return false;
    items.splice(i,1);
  } else {
    const {title,date,start,end,place,kind,color,weekly,remind}=body.entry||{};
    const e={id:body.id,title,date,start,end,place,kind,color};
    const previous=items[i];
    if(add && !leads.includes(remind))return false;
    // Older app builds don't know about recurrence or overrides. Keep them.
    if(weekly!==undefined && (!canNotify||typeof weekly!=="boolean"))return false;
    if(weekly??previous?.weekly)e.weekly=true;
    if(remind!==undefined && (!canNotify || (remind!==0 && !leads.includes(remind))))return false;
    if((remind??previous?.remind)!==undefined)e.remind=remind??previous.remind;
    if(canNotify&&end<start)e.overnight=true;
    if(!validEvent(e)||!["sport","work","club","meet","study","other"].includes(kind)||!/^#[0-9a-f]{6}$/i.test(color))return false;
    if(add&&previous)return JSON.stringify(previous)===JSON.stringify(e); // retry after a lost response
    if(body.rev!==rev)return false;
    if(add)items.push(e);
    else items[i]=e;
  }
  return writeEvents(db,uid,rev,items);
}
// Common unambiguous commands can be previewed immediately without sending
// their titles to a model. The same confirmation and revision checks apply.
export function quickTask(input,today) {
  const match=input.trim().match(/^(?:пожалуйста[,\s]+)?(?:добавь|создай|запиши|запланируй|поставь)\s+(?:мне\s+)?(?:дело\s+)?(.{1,80}?)\s+(?:на\s+)?(сегодня|завтра|послезавтра)\s+(?:в|с)\s*(\d{1,2}:\d\d)(?:\s*(?:до|[–—-])\s*(\d{1,2}:\d\d))?(?:\s*,?\s*(?:и\s+)?(?:напомни(?:\s+мне)?\s+за\s+(\d{1,3})\s+мин(?:ут[уы]?)?|(без напоминания)))?[.!]?$/iu);
  if(!match||/[?!\n]|\d:\d|(?:сегодня|завтра|послезавтра|еженедельно|каждую|каждый|напомни)\s/iu.test(match[1]+" "))return null;
  const [,title,when,start,end,lead,mute]=match;
  const offset={сегодня:0,завтра:1,послезавтра:2}[when.toLowerCase()];
  const result={intent:"plan",action:"create",title:title.trim(),date:moveDay(today,offset),start:start.padStart(5,"0")};
  if(end)result.end=end.padStart(5,"0");
  if(lead)result.remind=Number(lead);
  if(mute)result.remind=0;
  return result;
}
const proposals=new Map();
export function forgetProposals(uid) {
  for(const [key,x] of proposals)if(x.uid===uid)proposals.delete(key);
}
export async function propose(db,uid,r,{shift=0,lead}={}) {
  const {items,rev}=await events(db,uid);
  const local=new Date(Date.now()+(3+shift)*3600000).toISOString();
  const now=local.slice(0,10);
  if(r.action==="list") {
    const rows=r.date?onDate(items,r.date):upcoming(items,now,local.slice(11,16));
    return {message:rows.length?"Ближайшие дела из бота\n"+rows.slice(0,12).map(display).join("\n"):"На эти даты дел из бота нет."};
  }
  if(!["create","move","rename","delete"].includes(r.action))return {message:"Уточни действие, название дела, дату и время."};
  let e;
  if(r.action==="create") {
    if(items.length>=60)return {message:"Достигнут лимит в 60 дел. Сначала удали ненужные."};
    e={id:"bot-"+id(),title:text(r.title),place:text(r.place),kind:"other",color:"#8e8e93"};
    if(lead!==undefined&&r.remind!==undefined){
      if(r.remind!==0&&!leads.includes(r.remind))return {message:"Выбери время напоминания за 5, 10, 15, 30 или 60 минут до начала."};
      if(!lead&&r.remind)return {message:"Напоминания о делах выключены. Включи их через /reminders и повтори команду."};
      e.remind=r.remind;
    }
  } else {
    const matches=items.filter(x=>normal(x.title)===normal(r.title)&&(!r.oldDate||r.oldDate===x.date)&&(!r.oldStart||r.oldStart===x.start));
    if(matches.length!==1)return {message:matches.length?"Нашёл несколько дел. Повтори команду с исходной датой и временем.":"Такого дела в боте нет. Напиши «Мои дела», чтобы сверить название. Записи с телефона доступны только в приложении."};
    e=matches[0];
    if(e.weekly && r.action==="move")return {message:"Это еженедельное дело. Измени время всей серии в приложении, чтобы не перенести случайно все повторы."};
    items.splice(items.indexOf(e),1);
  }
  let before=r.action==="create"?"":display(e);
  if(r.action==="rename")e.title=text(r.newTitle);
  if(r.action==="create"||r.action==="move"){
    const mins=clockMinutes;
    const duration=e.end?(mins(e.end)-mins(e.start)+1440)%1440:60;
    e.date=r.date||e.date;
    e.start=r.start||e.start;
    if(!timeOK(e.start)||!dateOK(e.date)||e.date<now)return {message:"Укажи название, дату и время, например «Добавь тренировку завтра в 18:00»."};
    const end=mins(e.start)+duration;
    e.end=r.end||String(Math.floor(end/60)).padStart(2,"0")+":"+String(end%60).padStart(2,"0");
    if((e.overnight || lead!==undefined) && !r.end && end>=1440){
      e.end=String(Math.floor((end-1440)/60)).padStart(2,"0")+":"+String(end%60).padStart(2,"0");
      e.overnight=true;
    }
    if(e.end>e.start)delete e.overnight;
    if(r.place)e.place=text(r.place);
  }
  if(!validEvent(e))return {message:"Проверь название, дату и время начала и окончания в пределах одного дня."};
  let warning="";
  if(r.action!=="delete"){
    if(items.some(x=>occurs(x,e.date)&&x.start===e.start&&normal(x.title)===normal(e.title)))return {message:"Такое дело уже есть."};
    if(items.some(x=>occurs(x,e.date)&&x.start<e.end&&x.end>e.start))warning="\nЕсть пересечение с другим делом из бота.";
    items.push(e);
  }
  for(const [key,x] of proposals)if(x.expiry<Date.now()||x.uid===uid)proposals.delete(key);
  const key=id();
  proposals.set(key,{uid,items,rev,expiry:Date.now()+600000});
  const title={create:"Добавить",move:"Перенести",rename:"Переименовать",delete:"Удалить"}[r.action];
  if(lead!==undefined && r.action!=="delete"){
    const minutes=lead && (e.remind??lead);
    const left=Math.floor((Date.parse(e.date+"T"+e.start+":00Z")-Date.parse(local))/60000);
    if(!minutes)warning+="\nНапоминания об этом деле выключены.";
    else if(left<1&&!e.weekly)warning+="\nВремя уже наступило или до начала меньше минуты. Напоминание не придёт.";
    else if(left>=1&&left<minutes)warning+="\nНапомню при ближайшей проверке до начала.";
    else warning+="\nНапоминание за "+minutes+" мин до начала.";
  }
  return {message:title+" дело?\n"+(before&&r.action!=="delete"?before+"\n↓\n":"")+display(e)+warning,key};
}
export async function confirm(db,uid,key,yes){
  const x=proposals.get(key);
  if(!x||x.uid!==uid||x.expiry<Date.now())return "Подтверждение недоступно. Повтори команду.";
  proposals.delete(key);
  if(!yes)return "Отменено. Дела не изменены.";
  return await writeEvents(db,uid,x.rev,x.items)?"Готово. Расписание обновлено.":"Список изменился. Повтори команду.";
}
