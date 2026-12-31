import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {openDatabase} from "./d1.mjs";
import {saveSession} from "../worker/src/study-tools.js";
import {modeKeyboard,followUp} from "../worker/src/study-dialog.js";
import {studentCommands,studentLabel} from "../worker/src/student-commands.js";
import {studyDay} from "../worker/src/study-time.js";
import {agendaIntent,agendaReply} from "../worker/src/study-agenda.js";
import {events,writeEvents} from "../worker/src/planner.js";

globalThis.SCHEDULE_OWN_SERVER=true;
const {default:worker,studyRoute}=await import("../worker/src/index.js");
const db=openDatabase(":memory:");
db.raw.exec(readFileSync(new URL("../worker/schema.sql",import.meta.url),"utf8"));
const env={BOT_TOKEN:"777:test",OWNER_ID:"99",STATS:db,WEBHOOK_SECRET:"fake",STATS_SALT:"test",orderedStudy:true};
const owner=99;
const realNow=Date.now;
Date.now=()=>Date.parse("2026-12-31T06:17:00Z");
const bells=[{n:1,start:"09:00",end:"10:30"},{n:2,start:"10:40",end:"12:10"},{n:3,start:"12:30",end:"14:00"}];
const make=(date,n,subject,room,group="101")=>({group,dates:[date],day:new Date(date).getUTCDay()||7,slot:n,teacher:"Иванова",room,subject,...bells[n-1]});
const schedule={meta:{dated:true},weeks:[],bells,lessons:[
  make("2026-12-31",1,"Литература","501"),make("2026-12-31",2,"Физика","502"),
  make("2026-12-31",3,"Математика","503"),make("2026-12-31",1,"Чужая группа","777","202"),
  make("2027-01-01",1,"История","505"),make("2027-01-03",3,"Право","509")
]};
const data={"data/tenants.json":[{id:"msu-fgp",short:"ФГП",path:""}],"data/schedule.json":schedule};
const requests=[];
let modelCalls=0;
let modelReply=null;
const originalFetch=globalThis.fetch;
const telegram=(method,body)=>{requests.push({method,...body});return Response.json({ok:true,result:{message_id:900}})};
globalThis.SCHEDULE_READ_DATA=path=>data[path];
globalThis.fetch=async(url,options)=>{
  if(url.includes("cloud.ru")){
    modelCalls++;
    if(modelReply)return Response.json({choices:[{message:{content:JSON.stringify(modelReply)}}]});
    throw Error("offline");
  }
  if(url.includes("api.telegram.org"))return telegram(url.split("/").at(-1),JSON.parse(options.body));
  const file=data["data/"+url.split("/data/")[1]];
  return Response.json(file||{}, {status:file?200:404});
};
test.after(()=>{Date.now=realNow;globalThis.fetch=originalFetch;delete globalThis.SCHEDULE_READ_DATA;db.raw.close()});
db.raw.exec("INSERT INTO reminders(tg_id,grp,updated) VALUES (99,'101','now'),(88,'202','now');"+
 "INSERT INTO cancels(grp,day,slots,created) VALUES ('101','2026-12-31','2','now');"+
 "INSERT INTO changes(grp,day,slots,room,created) VALUES ('101','2026-12-31','3','515','now');"+
 "INSERT INTO deadlines(grp,title,due,created) VALUES ('101','Доклад','2026-12-31T16:15','now'),('202','Не показывать','2026-12-31','now');");
await events(db,owner);
await writeEvents(db,owner,0,[{date:"2026-12-31",start:"10:30",end:"11:00",title:"Бассейн"}]);
await saveSession(db,owner,"101",[
  {day:"2027-01-05",kind:"exam",subject:"Химия",start:"10:00",room:"601"},
  {day:"2027-01-10",kind:"exam",subject:"География",start:"10:00",room:"602"},
  {day:"2027-01-03",kind:"credit",subject:"Французский",start:"15:00",room:"603"}
]);
let serial=0;
async function deliver(input,id=owner,opts={}){
  requests.length=0;
  const from={id,first_name:"Тест"},chat={id,type:"private",...opts.chat};
  const message={chat,message_id:900,from,...opts.message};
  const update=typeof input==="string"?{message:{...message,text:input}}:
    {callback_query:{id:String(++serial),message:{...message,from:{id:777,is_bot:true}},from,data:input.callback_data}};
  const res=await worker.fetch(new Request("https://test.local/",{method:"POST",headers:{"X-Telegram-Bot-Api-Secret-Token":"fake"},body:JSON.stringify({update_id:++serial,...update})}),env);
  assert.equal(res.status,200);
  return requests.filter(x=>["sendMessage","editMessageText"].includes(x.method)&&Number(x.chat_id)===id);
}
async function one(input,pattern,id=owner){
  const messages=await deliver(input,id);
  assert.equal(messages.length,1,JSON.stringify({input,messages}));
  const reply=messages[0];
  if(pattern)assert.match(reply.text,pattern,JSON.stringify({input,answer:reply.text}));
  assert.doesNotMatch(reply.text,/Не удалось загрузить данные|Не удалось обработать/);
  if(typeof input!=="string"){
    assert.equal(reply.method,"editMessageText");
    assert.equal(reply.message_id,900);
    assert.equal(requests.filter(x=>x.method==="answerCallbackQuery").length,1);
  }
  return reply;
}
const keys=msg=>msg.reply_markup.inline_keyboard.flat();
const press=(page,label,pattern)=>{
  const b=keys(page).find(b=>b.text===label);
  assert.ok(b,label+" not found in "+JSON.stringify(page));
  return one(b,pattern);
};

test("pilot is private, does not leak via keyboard, group, forwarded command or copied callback",async()=>{
  for(const mode of [false,true]){
    assert.ok(JSON.stringify(modeKeyboard(mode,true)).includes(studentLabel));
    assert.ok(!JSON.stringify(modeKeyboard(mode,false)).includes(studentLabel));
  }
  for(const cmd of Object.keys(studentCommands)){
    assert.deepEqual(await deliver("/"+cmd,88),[]);
    assert.deepEqual(await deliver("/"+cmd,owner,{chat:{type:"supergroup",id:-2}}),[]);
  }
  for(const input of [studentLabel,{callback_data:"sd:day:2026-12-31"},{callback_data:"sd:menu"},{callback_data:"sd:tasks"}]){
    assert.deepEqual(await deliver(input,88),[]);
    assert.deepEqual(await deliver(input,owner,{chat:{id:88}}),[]);
    assert.deepEqual(await deliver(input,owner,{message:{forward_origin:{type:"user"}}}),[]);
  }
  await one({callback_data:"sd:broadcast:evil"},/устарела/);
  assert.equal(requests.some(x=>x.method==="sendMessage"),false);
});

test("keyboard, every owner shortcut, navigation, single-message edits, no inference",async()=>{
  for(const command of Object.keys(studentCommands)){
    const msg=await one("/"+command+"@FGPshedulebot");
    assert.match(msg.text,/— Команда :Расписания$/);
    assert.ok(msg.text.length<4096);
    assert.doesNotMatch(msg.text,/Чужая группа|Не показывать|undefined|NaN/);
    for(const b of keys(msg))assert.ok(Buffer.byteLength(b.callback_data)<=64);
  }
  const menu=await one(studentLabel,/Меню расписания/);
  for(const item of keys(menu).filter(b=>b.callback_data.startsWith("sd:"))){
    const page=await one(item);
    await press(page,"‹ Меню",/Меню расписания/);
  }
  const brief=await press(menu,"Мой день",/Бассейн/);
  assert.match(brief.text,/16:15 · Доклад/);
  assert.match(brief.text,/Физика · ауд. 502 · отменено/);
  assert.match(brief.text,/Математика · ауд. 515/);
  const tomorrow=await press(brief,"Завтра ›",/01.01.2027/);
  assert.doesNotMatch(tomorrow.text,/Бассейн|Доклад/);
  await press(tomorrow,"‹ Сегодня",/Литература/);
  const week=await press(menu,"Неделя",/Вс 03.01/);
  const sun=await press(week,"Вс 03.01",/Право/);
  await press(sun,"‹ К неделе",/Вс 03.01/);
  const next=await press(week,"Неделя ›",/Пн 04.01/);
  await press(next,"‹ Неделя",/Чт 31.12/);
  await press(menu,"Окна",/10:30–12:30/);
  await press(menu,"45 минут на учёбу",/11:00–11:45/);
  const rooms=await press(menu,"Аудитории",/Выбери пару/);
  const free=await press(rooms,"1 · 09:00",/Свободны по расписанию/);
  assert.doesNotMatch(free.text,/501|777/);
  const session=await press(menu,"Сессия",/География/);
  await press(session,"Последний экзамен",/География/);
  await one("А зачёт?",/Французский/);
  assert.equal(modelCalls,0);
});

test("an owner's console can drill into the pilot and the AI reports without a new message",async()=>{
  const home=await one("/console");
  const page=await press(home,"📚 Расписание");
  const panel=await press(page,"🧭 Моё меню",/Меню расписания/);
  await press(panel,"‹ Назад",/Расписание/);
  const ai=await press(home,"✨ Помощник");
  await press(ai,"Состояние ИИ",/Запросов в работе/);
  await press(ai,"Где ИИ ошибается",/сутки|24 часа|пока недоступна/);
  await one("/human",/ИИ выключен/);
  await one(studentLabel,/команде/);
  await one("/ai_on",/ИИ включён/);
});

test("dialog follows the exact next class and re-reads after a cancellation",async()=>{
  await one("Что у меня сейчас?",/до конца 1 ч 13 мин.*Литература/s);
  await one("А где?",/501/);
  await one("Что дальше?",/Математика · ауд. 515/);
  await one("Во сколько?",/12:30/);
  db.raw.exec("INSERT INTO cancels(grp,day,slots,created) VALUES ('101','2026-12-31','3','now')");
  try{
    await one("А где?",/изменилось/);
    await one("Следующая пара?",/01.01.2027.*История/s);
    await one("Что в воскресенье?",/03.01.2027.*Право/s);
    await one("Пары 31.02?",/Проверь дату/);
  }finally{db.raw.exec("DELETE FROM cancels WHERE slots='3'")}
  await one("Когда последний экзамен?",/География/);
  await one("А зачёт?",/Французский/);
  await one("Экзамены 5 января?",/Химия/);
  await one("Какие дедлайны 31.12?",/Доклад/);
  await one("Сколько ещё пар?",/Литература.*Математика/s);
  await one("Что отменили сегодня?",/Физика.*Математика/s);
  await one("Есть ли завтра окно на час?",/Перерывов/);
  await one("Какая пара сейчас?",/Чужая группа/,88);
  await one("А где?",/777/,88);
  await one("Какая аудитория свободна на первой паре?",/Свободны/);
  await one("А на второй?",/10:40/);
  await one("А 501?",/501 · свободна/);
  assert.equal(followUp({room:"Свободные аудитории"},"109"),"109");
  assert.equal(modelCalls,0);
});

test("moved class and exam have independent times, rooms and cancellation state",async()=>{
  db.raw.exec("INSERT INTO changes(grp,day,slots,start,room,created) VALUES ('101','2027-01-01','1','11:00','612','now')");
  try{
    await one("Пары 1 января",/11:00–12:30 · История · ауд. 612/);
    db.raw.exec("INSERT INTO cancels(grp,day,slots,created) VALUES ('101','2027-01-01','1','now')");
    await saveSession(db,owner,"101",[{day:"2027-01-01",kind:"exam",subject:"Введение",start:"09:00",room:"204"}]);
    const result=await one("Пары 1 января",/09:00 · Экзамен · Введение · ауд. 204/);
    assert.doesNotMatch(result.text,/Введение · ауд. 204 · отменено/);
  }finally{
    db.raw.exec("DELETE FROM changes WHERE day='2027-01-01';DELETE FROM cancels WHERE day='2027-01-01'; DELETE FROM study_session WHERE uid=99");
  }
});

test("next, dates, year rollover and local time use the faculty's calendar",async()=>{
  const day="2026-12-31";
  assert.equal(studyDay("вс",day),"2027-01-03");
  assert.equal(studyDay("1 января",day),"2027-01-01");
  assert.equal(studyDay("через 2 дня",day),"2027-01-02");
  assert.equal(studyDay("на следующей неделе в пятницу",day),"2027-01-08");
  assert.equal(studyDay("31.02",day),null);
  const now={day,hhmm:"12:30"};
  const get=async()=>({g:"101",l:[["","", "Зачёт","",0]]});
  assert.match((await agendaReply(agendaIntent("что сейчас?",{},now),now,get)).text,/время уточняется/);
  assert.match((await agendaReply(agendaIntent("окна",{},now),now,get)).text,/Точные окна неизвестны/);
  db.raw.exec("UPDATE reminders SET shift=7 WHERE tg_id=99");
  Date.now=()=>Date.parse("2026-12-31T16:30:00Z");
  try{
    await one("/today",/Сегодня.*1 января.*История/s);
    await one("Какие пары сегодня?",/Сегодня.*1 января.*История/s);
    await one("/brief",/01.01.2027.*История/s);
    await one("Сколько пар завтра?",/02.01.2027/);
  }finally{
    Date.now=()=>Date.parse("2026-12-31T06:17:00Z");
    db.raw.exec("UPDATE reminders SET shift=0 WHERE tg_id=99");
  }
});

test("model classifications are read-only, validated and grounded in the campus clock",async()=>{
  const modelEnv={...env,STUDY_AI_KEY:"offline"};
  const route=(v,i)=>{
    modelReply=v;
    return studyRoute(modelEnv,"сориентируй меня по учебе",realNow()+60000+i*6000,false,[],owner,7);
  };
  const next={intent:"next",day:null};
  assert.deepEqual(await route({...next,answer:"выдуманная пара"},0),next);
  assert.equal(await route({intent:"changes",day:"2027-00-00"},1),null);
  assert.equal(await route({intent:"plan",action:"delete",title:"Бассейн"},2),null);
  assert.equal(await route({intent:"broadcast",day:null},3),null);
  assert.equal((await events(db,owner)).items.length,1);
  assert.equal(modelCalls,4);
});
