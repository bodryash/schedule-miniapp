import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {openDatabase} from "./d1.mjs";
import {electiveService,parseChoice} from "./electives.mjs";
globalThis.SCHEDULE_OWN_SERVER=true;
const {default:worker}=await import("../worker/src/index.js");
const db=openDatabase(":memory:");
db.raw.exec(readFileSync(new URL("../worker/schema.sql",import.meta.url),"utf8"));
db.raw.exec("CREATE TABLE IF NOT EXISTS user_prefs(tg_id INTEGER PRIMARY KEY,data TEXT,updated INTEGER)");
const choices=electiveService(db);
const env={BOT_TOKEN:"777:test",OWNER_ID:99,STATS:db,WEBHOOK_SECRET:"fake",STATS_SALT:"test",electives:choices};
const sent=[];
globalThis.fetch=async (url,opt)=>{
 if(/sendMessage|editMessageText/.test(url))sent.push(JSON.parse(opt.body));
 return Response.json({ok:true,result:{}});
};
const p={tenant:"msu-fgp",group:"101",electives:["История мировой экономики"],mfk:["one"]};
const data={"schedule.prefs":JSON.stringify(p),"schedule.profiles":JSON.stringify({active:1,list:[{id:1,prefs:p},{id:2,prefs:p}]})};
db.raw.prepare("INSERT INTO user_prefs VALUES(?,?,?)").run(123,JSON.stringify(data),1);
const saved=()=>JSON.parse(db.raw.prepare("SELECT data FROM user_prefs WHERE tg_id=123").get().data);
let n=0;
const msg={from:{id:123},chat:{id:123,type:"private"},message_id:1};
async function dispatch(update){
 const res=await worker.fetch(new Request("https://test.local/",{method:"POST",headers:{"X-Telegram-Bot-Api-Secret-Token":"fake"},body:JSON.stringify({update_id:++n,...update})}),env);
 assert.equal(res.status,200);
 await new Promise(r=>setTimeout(r,25));
}
const text="Введи мои дисциплины по выбору: межкультурные аспекты и социологию";
await dispatch({message:{...msg,text}});
const answer=sent.find(x=>x.chat_id===123);
console.log(answer?.text);
const names=["Межкультурные аспекты международного сотрудничества","Социология международных отношений"];
for(const name of names)assert.ok(answer.text.includes(name));
const cb=answer.reply_markup.inline_keyboard[0][0].callback_data;
assert.ok(cb.startsWith("dv:yes:"));
const key=cb.split(":")[2];
assert.match(await choices.confirm(456,key,true),/устарело/);
assert.deepEqual(saved(),data);
env.electives=electiveService(db);
await dispatch({callback_query:{id:"a",message:msg,from:msg.from,data:cb}});
const after=saved();
assert.deepEqual(JSON.parse(after["schedule.prefs"]),{...p,electives:names});
const list=JSON.parse(after["schedule.profiles"]).list;
assert.deepEqual(list[0].prefs.electives,names);
assert.deepEqual(list[1].prefs,p);
assert.match(await choices.confirm(123,key,true),/устарело/);
for(const raw of ["дпв: неизвестный","введи дв: социологию, не знаю","выбери ДпВ: международных"]){
 assert.ok(!(await choices.prepare(123,parseChoice(raw))).key);
}
const remove=await choices.prepare(123,parseChoice("Убери ДпВ: социологию"));
assert.match(await choices.confirm(123,remove.key,false),/Отменено/);
const add=await choices.prepare(123,parseChoice("Добавь ДпВ историю мировой экономики"));
assert.ok(add.key);
db.raw.exec("UPDATE user_prefs SET updated=updated+1");
assert.match(await choices.confirm(123,add.key,true),/изменились/);
assert.deepEqual(saved(),after);
db.raw.close();
