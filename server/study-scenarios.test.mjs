import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {openDatabase} from "./d1.mjs";
globalThis.SCHEDULE_OWN_SERVER=true;
const {default:worker}=await import("../worker/src/index.js");
import {saveSession} from "../worker/src/study-tools.js";
const db=openDatabase(":memory:");
db.raw.exec(readFileSync(new URL("../worker/schema.sql",import.meta.url),"utf8"));
const env={BOT_TOKEN:"777:test",OWNER_ID:99,STATS:db,WEBHOOK_SECRET:"fake",STATS_SALT:"test"};
const sent=[],widgets=[];
let reject=0;
globalThis.SCHEDULE_SAVE_NOTE=async()=>{};
globalThis.SCHEDULE_SAVE_FILE=async()=>{};
globalThis.fetch=async (url,options)=>{
  if(String(url).endsWith("sendWidget")){
    widgets.push(JSON.parse(options.body));
    if(reject-->0)return Response.json({ok:false,error_code:400,description:"invalid markup"},{status:400});
    return Response.json({ok:true,result:{widget:{}}});
  }
  if(/\/(sendMessage|editMessageText)$/.test(String(url)))sent.push({...JSON.parse(options.body),api:String(url).split("/").pop()});
  return Response.json({ok:true,result:{}});
};
let i=0;
async function check(input,pattern,id=123){
  sent.length=0;
  const message={message_id:++i,from:{id,first_name:"Тест"},chat:{id,type:"private"},...(typeof input==="string"?{text:input}:input)};
  const res=await worker.fetch(new Request("https://test.local/",{method:"POST",headers:{"X-Telegram-Bot-Api-Secret-Token":"fake"},body:JSON.stringify({update_id:i,message})}),env);
  assert.equal(res.status,200);
  await new Promise(r=>setTimeout(r,15));
  const replies=sent.filter(x=>x.chat_id===id);
  console.log(i,JSON.stringify(input).slice(0,40),replies.map(x=>x.text.slice(0,88)));
  if(typeof pattern==="number"){
    assert.equal(replies.length,1);
    assert.equal(widgets.length,0);
    assert.match(replies[0].text,/выберите группу/i);
    assert.equal(globalThis.SCHEDULE_WIDGET_STATS.send.format,"text");
    return;
  }
  assert.equal(replies.length,1);
  assert.match(replies[0].text,pattern);
}
const day=n=>new Date(Date.now()+10800000+n*86400000).toISOString().slice(0,10);
await check("а все остальные",/Что ещё показать/,777);
await check("Когда у меня последний экзамен?",/10 минут/);
db.raw.exec("INSERT INTO reminders(tg_id,grp,updated) VALUES(123,'101','now')");
await check("Когда последний экзамен?",/10 минут/);
await saveSession(db,123,"101",[
 {day:day(4),kind:"consult",subject:"Поздняя консультация"},
 {day:day(3),kind:"credit",subject:"История"},
 {day:day(2),kind:"exam",subject:"Право",start:"12:00",room:"109"},
 {day:day(1),kind:"exam",subject:"Физика"},
]);
await check("Когда у меня последний экзамен?",/12:00\nПраво · ауд. 109/);
await check("а все остальные",/Физика[\s\S]*Право/);
await check("первый экзамен",/неизвестно\nФизика/);
await check("Когда последний зачет",/История/);
await check("когда заканчивается сессия?",/Поздняя консультация/);
await check("экзамены завтра",/Физика/);
await check("Есть зачёты сегодня?",/нет зачётов/);
await check("какие дедлайны?",/нет записанных/);
await check("ты тут?",/здесь/);
assert.ok(sent.some(x=>x.chat_id==99 && x.text.includes("Тест · без username · id 123")));
await check({from:{id:123,first_name:"Ира &",last_name:"<Б>",username:"ira_test"},text:"ты тут?"},/здесь/);
assert.ok(sent.some(x=>x.chat_id==99 && x.text.includes("Ира &amp; &lt;Б&gt; · @ira_test · id 123")));
await check("Спасибо!",/Пожалуйста/);
await check("что это".repeat(90),/480/);
await check("мои дела",/дел/i);
await check("запомни вечером",/Запомнил/);
await check("поддержка не открывается",/Сообщение получил/);
await check("109",/номер группы или аудитории/);
await check("https://example.org/a",/Получили/,124);
await check({photo:[{file_id:"abc"}]},/Фото получил/,125);
await check({document:{mime_type:"application/pdf",file_name:"test.pdf",file_id:"abc"}},/Файл получил/);
await check({voice:{duration:45}},/30 секунд/);
await check({voice:{duration:5}},/недоступно/);
await check({sticker:{file_id:"abc"}},/Для вопроса/);
await check({video_note:{file_id:"abc"}},/Для вопроса/);
await check("Сколько калорий в помидоре?",/недоступен/);
await check("Сколько экзаменов осталось?",/2/);
await check("Когда экзамен по праву?",/Право/);
await check("Когда экзамен по биологии?",/нет экзаменов/);
await check("Когда экзамен по физике?",/Физика/);
await check("Какие пары завтра?",1,126);
await check("Сегодня",0,126);
await check("А завтра?",1,126);
await check("☀️ Сегодня",0,126);
await check("🌙 Завтра",1,126);
await check("/today",0,126);
await check("/tomorrow",1,126);
let card;
env.dayCard=async(id,data,messageId)=>{card={id,data,messageId};return {ok:true,result:{photo:[{}]}}};
reject=2;
await check("/tomorrow",1,126);
assert.equal(card,undefined);
const cb={id:"test",from:{id:126},message:{chat:{id:126,type:"private"},message_id:42},data:"wc:today"};
await worker.fetch(new Request("https://test.local/",{method:"POST",headers:{"X-Telegram-Bot-Api-Secret-Token":"fake"},body:JSON.stringify({update_id:++i,callback_query:cb})}),env);
assert.equal(card.messageId,42);
assert.equal(card.data.d,day(0));
delete env.dayCard;
reject=1;
await check("/today",0,126);
assert.equal(widgets.length,0);
reject=2;
await check("/tomorrow",/выберите группу/i,126);
assert.equal(globalThis.SCHEDULE_WIDGET_STATS.send.format,"text");
await check("https://example.org/b",/Получили/,124);
await check({photo:[{file_id:"abc2"}]},/Фото получил/,125);
await check({text:"Когда последний экзамен?",reply_to_message:{text:"Утренняя сводка"}},/Право/);
await check("А зачет?",/История/);
await check("А экзамен?",/Право/);
await check("А во сколько?",/12:00/);
await check("А первый?",/Физика/);
await check("Забудь диалог",/очищен/);
await check("/aistats",/Сессия/,99);
await check({chat:{id:-42,title:"test",type:"supergroup"},text:"/ai@FGPshedulebot а зачёт?"},/личке/,-42);
await check("💬 Написать человеку",/ИИ выключен/);
await check("Когда последний экзамен?",/передано команде/);
assert.ok(sent.some(x=>x.chat_id===99&&x.text.includes("Когда последний экзамен")));
await check({voice:{duration:6}},/передано команде/);
await check("🤖 Включить ИИ",/включён/);
await check("Когда последний экзамен?",/Право/);


await check("Напиши простой калькулятор на Python",/^Чё самый умный думаешь\?\)$/u,829);
await check({chat:{id:-829,title:"test",type:"supergroup"},text:"/ai сделай простенький калькулятор на питоне"},/^Чё самый умный думаешь\?\)$/u,-829);
const {simplePythonCalculator}=await import("../worker/src/index.js");
for(const q of ["17 + 25","Проверь простой калькулятор на Python","Напиши простой калькулятор на JS","Напиши скрипт на Python","Напомни сделать простой калькулятор на Python"])assert.equal(simplePythonCalculator(q),false);
for(const q of ["Калькулятор на питоне","напиши мне на пайтоне калькулятор","Python calculator please","Haz una calculadora en Python","用Python写个计算器","파이썬으로 계산기 만들어줘","電卓をPythonで作って","اكتب آلة حاسبة ببايثون","Taschenrechner mit Python","Сделай кальк на py","калькулятор на питоне 3.11","сделай calculator.py"])assert.equal(simplePythonCalculator(q),true,q);
for(const q of ["как работает калькулятор на питоне","debug my python calculator","Напиши калькулятор на Java","посчитай на Python 5+5"])assert.equal(simplePythonCalculator(q),false,q);
await check("用Python写一个计算器",/^Чё самый умный думаешь\?\)$/u,830);

let paid=0;
env.gemini=async messages=>{paid++;assert.equal(messages.at(-1).content,"17 + 25?");return "42"};
await check("Gemini, 17 + 25?",/Gemini · 42/,99);
await check("Gemini, 17 + 25?",/Gemini · 42/,123);
assert.equal(paid,2);
await check("🎛 Консоль",/Консоль владельца/,99);
assert.equal(sent.at(-1).reply_markup.inline_keyboard.flat().length,12);
async function tap(data,uid=99){
  sent.length=0;
  const callback_query={id:"q"+(++i),from:{id:uid},message:{chat:{id:uid,type:"private"},message_id:22},data};
  await worker.fetch(new Request("https://test.local/",{method:"POST",headers:{"X-Telegram-Bot-Api-Secret-Token":"fake"},body:JSON.stringify({update_id:i,callback_query})}),env);
}
await tap("oc:stats.8");
assert.ok(sent.some(m=>m.chat_id===99&&m.text.includes("Сессия")&&m.api==="editMessageText"&&m.message_id===22));
await tap("oc:mail.3");
assert.match(sent.at(-1).text,/ID/);
await check("123456",/текст сообщения/,99);
assert.equal(sent.at(-1).message_id,22);
await check("Тест передачи",/подтвердить/,99);
assert.equal(sent.at(-1).api,"editMessageText");
assert.equal(sent.at(-1).message_id,22);
const token=sent.at(-1).reply_markup.inline_keyboard[0][0].callback_data;
await tap(token,555);
assert.ok(!sent.some(m=>String(m.chat_id)==="123456"));
await tap(token);
assert.equal(sent.filter(m=>String(m.chat_id)==="123456"&&m.api==="sendMessage").length,1);
assert.equal(sent.filter(m=>m.chat_id===99&&m.api==="sendMessage").length,0);
assert.equal(sent.at(-1).reply_markup.inline_keyboard.at(-1)[0].text,"‹ Назад");
await tap(token);
assert.ok(!sent.some(m=>String(m.chat_id)==="123456"));
db.raw.close();
