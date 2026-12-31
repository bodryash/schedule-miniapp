import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {openDatabase} from "./d1.mjs";
globalThis.SCHEDULE_OWN_SERVER=true;
const {default:worker}=await import("../worker/src/index.js");
const wire=[],db=openDatabase(":memory:");
db.raw.exec(readFileSync(new URL("../worker/schema.sql",import.meta.url),"utf8"));
const env={BOT_TOKEN:"123:test",OWNER_ID:"99",STATS:db,STATS_SALT:"test",WEBHOOK_SECRET:"test",orderedStudy:true};
const owner={id:99,first_name:"Владелец"},chat={id:99,type:"private"};
let i=0,last;
globalThis.fetch=async(url,options)=>{
  const method=String(url).split("/").pop();
  const data=JSON.parse(options.body);
  if(method==="answerCallbackQuery")return Response.json({ok:true});
  if(method==="getChat")return Response.json({ok:true,result:{id:+data.chat_id,type:"private",username:"alice"}});
  wire.push({method,...data});
  if(+data.chat_id===99&&data.text)last=data;
  return Response.json({ok:true,result:{message_id:data.message_id||500,date:1}});
};
async function request(input){
  i++;
  const obj=typeof input==="string"?{message:{from:owner,chat,text:input,message_id:1000+i}}:
    {callback_query:{data:input.callback_data,id:String(i),from:owner,message:{chat,message_id:500,text:last.text,reply_markup:last.reply_markup}}};
  const r=await worker.fetch(new Request("https://test.local/",{method:"POST",headers:{"X-Telegram-Bot-Api-Secret-Token":"test"},body:JSON.stringify({update_id:i,...obj})}),env);
  assert.equal(r.status,200);
  return last;
}
const get=label=>{
  const list=last.reply_markup.inline_keyboard.flat();
  const hit=list.find(b=>b.text===label);
  assert.ok(hit,label+" not found in "+list.map(b=>b.text));
  return hit;
};
const press=label=>request(get(label));
const back=()=>press("‹ Назад");
const open=()=>request("🎛 Консоль");
test("private owner console stays in the original message across commands, typed steps and nested menus",async()=>{
  await open();
  assert.match(last.text,/За 24 часа/);
  db.raw.exec("INSERT INTO users(id,name,username) VALUES(998877,'Preview','previewtest'); INSERT INTO reminders(tg_id,grp,updated,shift) VALUES(998877,'foo','2026',2)");
  await press("👥 Пользователи");
  await press("Диагностика уведомлений");
  await request("@previewtest");
  assert.match(last.text,/UTC\+5/);
  assert.match(last.text,/нет занятий в сохранённом плане/);
  await back();
  await back();
  const root=last.reply_markup.inline_keyboard.flat();
  for(const b of root){
    await request(b);
    assert.equal(last.reply_markup.inline_keyboard.at(-1)[0].text,"‹ Назад");
    await back();
    assert.match(last.text,/Консоль владельца/);
  }
  await press("🚫 Баны");
  await press("Теневой бан");
  assert.match(last.text,/ошибка загрузки/);
  await press("Выдать теневой бан");
  await request("@alice");
  assert.match(last.text,/теневой бан/i);
  const old=get("Подтвердить");
  await back();
  assert.match(last.text,/Укажи/);
  await request("@another");
  await request(old);
  assert.match(last.text,/@another/);
  await press("Отмена");
  await back();
  await press("Обычный бан");
  assert.match(last.text,/увидит блокировку/);
  await back();
  await press("Комментарии");
  await back();
  assert.match(last.text,/теневой бан/i);
  await back();
  await press("📣 Рассылки");
  await press("Курсу");
  await request("фгп");
  await press("2");
  await back();
  await press("3");
  assert.match(last.text,/шаг 3 из 3/);
  await press("Отмена");
  await back();
  await press("📊 Аналитика");
  await press("Новые сегодня");
  await back();
  await press("Визиты человека");
  await request("@alice");
  await back();
  await back();
  assert.equal(wire.filter(r=>r.method==="sendMessage").length,1);
  assert.ok(wire.slice(1).every(r=>r.method==="editMessageText"&&r.message_id===500));
  assert.equal(db.raw.prepare("SELECT count(*) AS n FROM broadcasts").get().n,0);
  assert.equal(db.raw.prepare("SELECT count(*) AS n FROM forum_settings WHERE key LIKE 'schedule_restriction:%'").get().n,0);
});
test("directory excludes group chats and anonymous views and distinguishes bot contacts from app visitors",async()=>{
  db.raw.exec("INSERT OR REPLACE INTO users(id,name,username) VALUES(1001,'OnlyBot','bot_only'),(1002,'Both','both'),(-123,'Group','group');"+
    "INSERT INTO people(uid,first,last,tg_id,name,username) VALUES('a','1','1',1002,'Both','both'),('b','1','2',1003,'OnlyApp','app_only'),('c','1','3',NULL,'Guest',NULL)");
  await open();await press("👥 Пользователи");
  await press("Писали, но не открывали");
  assert.match(last.text,/OnlyBot · @bot_only · id 1001/);
  assert.doesNotMatch(last.text,/Group|OnlyApp|Guest|Both/);
  await back();await press("Открывали, но не писали");
  assert.match(last.text,/OnlyApp · @app_only · id 1003/);
  assert.doesNotMatch(last.text,/Group|OnlyBot|Guest|Both/);
  await back();
  for(let j=0;j<24;j++)db.raw.prepare("INSERT INTO users(id,name) VALUES(?,?)").run(j+3000,"person "+j);
  await press("Писали боту");
  assert.match(last.text,/Страница 1 из 3/);
  await press("Далее ›");
  assert.match(last.text,/Страница 2 из 3/);
  await press("‹ Ранее");
  assert.match(last.text,/Страница 1 из 3/);
});
test("long inbox uses a single edit, paging and back",async()=>{
  globalThis.SCHEDULE_READ_NOTES=()=>[1,2,3].map(n=>({at:1,id:1000+n,name:"Sender "+n,text:"Z".repeat(2800)}));
  await open();await press("✉️ Сообщения");await press("Читать входящие");
  const count=wire.length;
  await press("5");
  assert.equal(wire.length,count+1);
  assert.match(last.text,/Sender 1/);
  await press("Далее ›");
  assert.match(last.text,/Sender 2/);
  await press("Далее ›");
  assert.match(last.text,/Sender 3/);
  await back();get("Читать входящие");
  assert.ok(wire.slice(count).every(r=>r.method==="editMessageText"&&r.message_id===500));
});
test("broadcast preview and cancellation never send to students or remove navigation",async()=>{
  await open();await press("📣 Рассылки");await press("Всем");
  const start=wire.length;
  await request("Пробная рассылка");
  assert.match(last.text,/Пробная рассылка/);
  await press("Отмена");
  assert.match(last.text,/Отменено/);
  await back();get("Всем");
  assert.ok(wire.slice(start).every(r=>r.method==="editMessageText"&&r.message_id===500&&+r.chat_id===99));
  assert.equal(db.raw.prepare("SELECT COUNT(*) n FROM outbox").get().n,0);
});
test("ban lists page inside the panel and ordinary day buttons keep back navigation",async()=>{
  for(let j=0;j<18;j++)db.raw.prepare("INSERT INTO forum_settings(key,value) VALUES(?,?)").run("schedule_restriction:"+(j+5000),new Date().toISOString());
  await open();
  const start=wire.length;
  await press("🚫 Баны");await press("Теневой бан");await press("Кто в теневом бане");
  assert.match(last.text,/Страница 1 из 2/);
  await press("Далее ›");assert.match(last.text,/Страница 2 из 2/);
  await press("Снять теневой бан");await back();await back();await back();
  await press("📚 Расписание");
  for(const name of ["Сегодня","Завтра","Ближайший день"]){
    await press(name);
    assert.match(last.text,/группу|расписание/i);
    await back();
  }
  assert.ok(wire.slice(start).every(r=>r.method==="editMessageText"&&r.message_id===500));
});
