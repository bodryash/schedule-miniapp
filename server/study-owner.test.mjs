import test from "node:test";
import assert from "node:assert/strict";
import {openDatabase} from "./d1.mjs";
import {ownerDraft,ownerClick} from "../worker/src/owner-actions.js";
import {classQuestion,roomQuestion} from "../worker/src/room-question.js";
import {readFileSync} from "node:fs";
test("owner commands require one private click and verified recipient",async()=>{
 const db=openDatabase(":memory:");
 db.raw.exec("CREATE TABLE themes(target TEXT PRIMARY KEY,theme TEXT,created TEXT);CREATE TABLE forum_settings(key TEXT PRIMARY KEY,value TEXT);CREATE TABLE bot_chats(chat_id TEXT,title TEXT);INSERT INTO bot_chats VALUES('-123','Гидычи')");
 const env={STATS:db,OWNER_ID:"123456"},m={chat:{id:123456,type:"private"},from:{id:123456}},log=[];
 const api={themes:{океан:"ocean"},findPerson:async()=>({tg_id:987654}),telegram:async(method,p)=>{
   log.push(p);
   return Response.json({ok:true,result:{date:1,id:p.chat_id,username:"student",title:"Гидычи",type:p.chat_id<0?"supergroup":"private"}});
 }};
 const draft=async s=>{
   assert.ok(await ownerDraft(env,m,s,api));
   return {message:m,from:m.from,data:log.at(-1).reply_markup.inline_keyboard[0][0].callback_data};
 };
 assert.equal(await ownerDraft(env,{...m,from:{id:11}},"забань @student",api),false);
 const changed=await draft("Напиши в лс @student: Тест");
 const find=api.findPerson;
 api.findPerson=async()=>({tg_id:987650});
 await ownerClick(env,changed,api);
 assert.match(log.at(-1).text,/Получатель изменился/);
 assert.equal(log.some(p=>p.chat_id===987654&&p.text),false);
 api.findPerson=find;
 const cb=await draft("Напиши в группу Гидычи: Привет");
 await ownerClick(env,{...cb,from:{id:22}},api);
 assert.equal(log.filter(p=>p.chat_id===-123&&p.text).length,0);
 await ownerClick(env,cb,api);await ownerClick(env,cb,api);
 assert.deepEqual(log.filter(p=>p.chat_id===-123&&p.text).map(p=>p.text),["Привет\n\n— Команда :Расписания"]);
 const dm=await draft("Напиши в лс @student: привет");
 await ownerClick(env,{...dm,data:dm.data.replace(":0:",":1:")},api);
 await ownerClick(env,dm,api);
 assert.equal(log.filter(p=>p.chat_id===987654&&p.text).length,0);
 await ownerClick(env,await draft("Поставь @student тему океан"),api);
 assert.equal(db.raw.prepare("SELECT theme FROM themes WHERE target='user:987654'").get().theme,"ocean");
 for(const msg of ["Забань @student","Разбань @student"]){
   await ownerClick(env,await draft(msg),api);
   assert.equal(!!db.raw.prepare("SELECT * FROM forum_settings WHERE key='schedule_restriction:987654'").get(),msg.startsWith("З"));
 }
});
test("room check uses actual faculty and dated schedule, personal class excludes cancellations",async()=>{
 const db=openDatabase(":memory:");
 db.raw.exec(readFileSync(new URL("../worker/schema.sql",import.meta.url),"utf8"));
 globalThis.SCHEDULE_READ_DATA=path=>JSON.parse(readFileSync(new URL("../docs/"+path,import.meta.url),"utf8"));
 const check=q=>roomQuestion(db,q,null,null,()=>({day:"2026-09-07",hhmm:"09:15"}));
 assert.match(await check("Свободна ли аудитория 440 ФГП 07.09.2026 в 09:15?"),/440 · занята/);
 assert.match(await check("Какие аудитории свободны ФГП 07.09.2026 на 1 паре?"),/Свободны по расписанию/);
 assert.match(await check("Свободные аудитории завтра"),/факультет/);
 assert.match(await classQuestion("Когда последняя пара?",{},async()=>({g:"101",l:[["09:00","10:30","Право","440",0],["11:00","12:00","Отмена","",1]]})),/Право · ауд. 440/);
});
