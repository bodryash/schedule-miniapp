// Only events created through the bot live here. Device-local entries never leave the device.
const dateOK = d => /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10)===d;
const timeOK = t => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t);
const text = (s,n=80) => typeof s==="string" ? s.replace(/[\u0000-\u001f]/g," ").trim().slice(0,n) : "";
const display = e => e.date.split("-").reverse().join(".")+" · "+e.start+"–"+e.end+" · "+e.title+(e.place?" · "+e.place:"");
const normal = s => text(s).toLowerCase().replace(/ё/g,"е").replace(/^["«]|["»]$/g,"").replace(/([а-я]{3,})у(?=\s|$)/g,"$1а");
const id = () => crypto.randomUUID().replaceAll("-","");
export async function events(db,uid) {
  await db.prepare("CREATE TABLE IF NOT EXISTS bot_events(uid INTEGER PRIMARY KEY, rev INTEGER NOT NULL, items TEXT NOT NULL)").run();
  const row=await db.prepare("SELECT rev,items FROM bot_events WHERE uid=?").bind(uid).first();
  return {rev:row?.rev||0,items:row?JSON.parse(row.items):[]};
}
export async function writeEvents(db,uid,rev,items) {
  if(!Number.isSafeInteger(rev)||items.length>60) return false;
  const r=await db.prepare("INSERT INTO bot_events(uid,rev,items) VALUES (?,1,?) ON CONFLICT(uid) DO UPDATE SET rev=rev+1,items=excluded.items WHERE rev=? RETURNING rev").bind(uid,JSON.stringify(items),rev).first();
  return !!r;
}
export function validEvent(e) {
  return e && typeof e.title==="string" && text(e.title) && text(e.title)===e.title &&
    text(e.place)===e.place && dateOK(e.date) && timeOK(e.start) && timeOK(e.end) && e.end>e.start;
}
export async function editEvent(db,uid,body) {
  const {items,rev}=await events(db,uid);
  const i=items.findIndex(e=>e.id===body.id);
  if(i<0||body.rev!==rev) return false;
  if(body.remove===true) items.splice(i,1);
  else {
    const {title,date,start,end,place,kind,color}=body.entry||{};
    const e={id:body.id,title,date,start,end,place,kind,color};
    if(!validEvent(e)||!["sport","work","club","meet","study","other"].includes(kind)||!/^#[0-9a-f]{6}$/i.test(color))return false;
    items[i]=e;
  }
  return writeEvents(db,uid,rev,items);
}
const proposals=new Map();
export async function propose(db,uid,r) {
  const {items,rev}=await events(db,uid);
  const now=new Date(Date.now()+10800000).toISOString().slice(0,10);
  if(r.action==="list") {
    const rows=items.filter(e=>r.date?e.date===r.date:e.date>=now).sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start));
    return {message:rows.length?"Ближайшие дела из бота\n"+rows.slice(0,12).map(display).join("\n"):"На эти даты дел из бота нет."};
  }
  if(!["create","move","rename","delete"].includes(r.action))return {message:"Уточни действие, название дела, дату и время."};
  let e;
  if(r.action==="create") {
    if(items.length>=60)return {message:"Достигнут лимит в 60 дел. Сначала удали ненужные."};
    e={id:"bot-"+id(),title:text(r.title),place:text(r.place),kind:"other",color:"#8e8e93"};
  } else {
    const matches=items.filter(x=>normal(x.title)===normal(r.title)&&(!r.oldDate||r.oldDate===x.date)&&(!r.oldStart||r.oldStart===x.start));
    if(matches.length!==1)return {message:matches.length?"Нашёл несколько дел. Повтори команду с исходной датой и временем.":"Такого дела в боте нет. Напиши «Мои дела», чтобы сверить название. Записи с телефона доступны только в приложении."};
    e=matches[0];items.splice(items.indexOf(e),1);
  }
  let before=r.action==="create"?"":display(e);
  if(r.action==="rename")e.title=text(r.newTitle);
  if(r.action==="create"||r.action==="move"){
    const mins=s=>Number(s.slice(0,2))*60+Number(s.slice(3));
    const duration=e.end?mins(e.end)-mins(e.start):60;
    e.date=r.date||e.date;
    e.start=r.start||e.start;
    if(!timeOK(e.start)||!dateOK(e.date)||e.date<now)return {message:"Укажи название, дату и время, например «Добавь тренировку завтра в 18:00»."};
    const end=mins(e.start)+duration;
    e.end=r.end||String(Math.floor(end/60)).padStart(2,"0")+":"+String(end%60).padStart(2,"0");
    if(r.place)e.place=text(r.place);
  }
  if(!validEvent(e))return {message:"Проверь название, дату и время начала и окончания в пределах одного дня."};
  let warning="";
  if(r.action!=="delete"){
    if(items.some(x=>x.date===e.date&&x.start===e.start&&normal(x.title)===normal(e.title)))return {message:"Такое дело уже есть."};
    if(items.some(x=>x.date===e.date&&x.start<e.end&&x.end>e.start))warning="\nЕсть пересечение с другим делом из бота.";
    items.push(e);
  }
  for(const [key,x] of proposals)if(x.expiry<Date.now()||x.uid===uid)proposals.delete(key);
  const key=id();
  proposals.set(key,{uid,items,rev,expiry:Date.now()+600000});
  const title={create:"Добавить",move:"Перенести",rename:"Переименовать",delete:"Удалить"}[r.action];
  return {message:title+" дело?\n"+(before&&r.action!=="delete"?before+"\n↓\n":"")+display(e)+warning,key};
}
export async function confirm(db,uid,key,yes){
  const x=proposals.get(key);
  if(!x||x.uid!==uid||x.expiry<Date.now())return "Подтверждение недоступно. Повтори команду.";
  proposals.delete(key);
  if(!yes)return "Отменено. Дела не изменены.";
  return await writeEvents(db,uid,x.rev,x.items)?"Готово. Расписание обновлено.":"Список изменился. Повтори команду.";
}
