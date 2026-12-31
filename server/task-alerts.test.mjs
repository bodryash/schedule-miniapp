import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHmac} from "node:crypto";
import {openDatabase} from "./d1.mjs";
import {events,writeEvents,propose,confirm,occupied,quickTask} from "../worker/src/planner.js";
import {dueTasks,taskLead,setTaskLead} from "../worker/src/task-alerts.js";
globalThis.SCHEDULE_OWN_SERVER=true;
const {default:worker,handleStudyChat,sendReminders,deliverReminders}=await import("../worker/src/index.js");

const owner=99;
const event={id:"bot-app-unit-test-42",title:"Зал <b>&",place:"А & Б",date:"2027-01-02",
  start:"18:00",end:"19:00",kind:"sport",color:"#abcdef"};
function setup(t){
  const db=openDatabase(":memory:");
  db.raw.exec(readFileSync(new URL("../worker/schema.sql",import.meta.url),"utf8"));
  const env={STATS:db,OWNER_ID:String(owner),BOT_TOKEN:"777:mock",WEBHOOK_SECRET:"mock",STATS_SALT:"salt"};
  const calls=[];
  const oldFetch=globalThis.fetch,oldTime=Date.now;
  const time=local=>Date.now=()=>Date.parse(local+":00+03:00");
  time("2027-01-02T17:45");
  globalThis.fetch=async(url,o)=>{
    assert.ok(url.startsWith("https://api.telegram.org/bot777:mock/"),url);
    const args=JSON.parse(o.body);
    calls.push({method:url.split("/").at(-1),...args});
    return Response.json({ok:true,result:{message_id:72}});
  };
  t.after(()=>{db.raw.close();globalThis.fetch=oldFetch;Date.now=oldTime});
  const save=async(items,id=owner)=>assert.ok(await writeEvents(db,id,(await events(db,id)).rev,items));
  const pending=()=>dueTasks(env,shift=>{
    const local=new Date(Date.now()+(shift+3)*3600000);
    return {day:local.toISOString().slice(0,10),minutes:local.getUTCHours()*60+local.getUTCMinutes()};
  },x=>x);
  const api=async(body={},id=owner)=>{
    const p=new URLSearchParams({auth_date:Math.floor(Date.now()/1000),user:JSON.stringify({id,first_name:"Тест"})});
    const key=createHmac("sha256","WebAppData").update(env.BOT_TOKEN).digest();
    p.set("hash",createHmac("sha256",key).update([...p].map(a=>a.join("=")).join("\n")).digest("hex"));
    const res=await worker.fetch(new Request("https://example.test/personal/events",{method:"POST",body:JSON.stringify({initData:p.toString(),...body})}),env);
    return res.json();
  };
  return {db,env,calls,time,save,pending,api};
}
test("confirmed bot task without a class subscription fires only in private on holiday and only once",async t=>{
  const {db,env,time,calls}=setup(t);
  const x=await propose(db,owner,{action:"create",...event},{lead:15});
  assert.match(x.message,/за 15 мин/);
  assert.equal(await sendReminders(env),0);
  await confirm(db,owner,x.key,true);
  const y=await propose(db,88,{action:"create",...event});
  await confirm(db,88,y.key,true);
  time("2027-01-02T17:44");
  assert.equal(await sendReminders(env),0);
  time("2027-01-02T17:45");
  await Promise.all(Array.from({length:4},()=>sendReminders(env)));
  time("2027-01-02T17:59");
  await sendReminders(env);
  assert.equal(calls.length,1);
  assert.equal(calls[0].chat_id,owner);
  assert.equal(calls[0].method,"sendMessage");
  assert.match(calls[0].text,/Зал &lt;b&gt;&amp;/);
  assert.match(calls[0].text,/18:00–19:00/);
  assert.match(calls[0].text,/А &amp; Б/);
  assert.match(calls[0].text,/Команда :Расписания/);
});
test("scheduled notification is invalidated by a move, deletion, new timezone, mute or start time",async t=>{
  const {db,env,time,calls,save,pending}=setup(t);
  await save([event]);
  const batch=await pending();
  assert.equal(batch.length,1);
  await setTaskLead(db,owner,0);
  assert.equal(await deliverReminders(env,batch,{}),0);
  await setTaskLead(db,owner,15);
  db.raw.exec("INSERT INTO reminders(tg_id,grp,updated,shift) VALUES(99,'','',2)");
  assert.equal(await deliverReminders(env,batch,{}),0);
  db.raw.exec("UPDATE reminders SET shift=0 WHERE tg_id=99");
  const x=await propose(db,owner,{action:"move",title:event.title,start:"19:00"});
  await confirm(db,owner,x.key,true);
  assert.equal(await deliverReminders(env,batch,{}),0);
  time("2027-01-02T18:45");
  const moved=await pending();
  assert.equal(moved.length,1);
  time("2027-01-02T19:00");
  assert.equal(await deliverReminders(env,moved,{}),0);
  time("2027-01-02T18:50");
  await save([]);
  assert.equal(await deliverReminders(env,moved,{}),0);
  assert.deepEqual(calls,[]);
});
test("cross-midnight campus time, year boundary and weekly recurrence across cancellations",async t=>{
  const {db,env,time,calls,save}=setup(t);
  db.raw.exec("INSERT INTO reminders(tg_id,grp,updated,shift) VALUES(99,'','',7)");
  await save([{...event,date:"2027-01-01",weekly:true,start:"00:07",end:"01:10",remind:10}]);
  time("2026-12-24T16:58");
  assert.equal(await sendReminders(env),0);
  time("2026-12-31T16:56");
  assert.equal(await sendReminders(env),0);
  time("2026-12-31T16:57");
  assert.equal(await sendReminders(env),1);
  assert.match(calls[0].text,/Завтра, 01.01.2027/);
  time("2026-12-31T17:01");
  assert.equal(await sendReminders(env),0);
  time("2027-01-07T17:01");
  assert.equal(await sendReminders(env),1);
  assert.match(calls[1].text,/Сегодня, 08.01.2027/);
  const list=await propose(db,owner,{action:"list"},{shift:7});
  assert.match(list.message,/08.01.2027/);
  await save([]);
  time("2027-01-14T17:01");
  assert.equal(await sendReminders(env),0);
});
test("signed app opt-in, idempotent retry, legacy edits, disabled task and other accounts",async t=>{
  const {api,db,env,time,calls}=setup(t);
  const add={id:event.id,entry:{...event,remind:30,weekly:true},rev:0,add:true};
  assert.equal((await api({initData:"no"})).ok,false);
  assert.equal((await api(add,88)).ok,false);
  assert.equal((await api({},88)).lead,undefined);
  assert.equal((await api()).lead,15);
  for(const patch of [{remind:0},{remind:1},{remind:"5"},{date:"2027-02-30"},{weekly:"yes"},{start:"25:00"},{color:"invalid"}]){
    assert.equal((await api({...add,entry:{...add.entry,...patch}})).ok,false);
  }
  const created=await api(add);
  assert.equal(created.rev,1);
  assert.equal((await api(add)).rev,1);
  assert.equal((await api({rev:1,id:event.id,remove:true},88)).ok,false);
  assert.equal((await api({...add,entry:{...add.entry,title:"Заменить"}})).ok,false);
  const updated=await api({id:event.id,rev:1,entry:{...event,title:"Перенос"}});
  assert.equal(updated.items[0].remind,30);
  assert.equal(updated.items[0].weekly,true);
  time("2027-01-02T17:30");
  assert.equal(await sendReminders(env),1);
  assert.match(calls[0].text,/Перенос/);
  assert.equal((await api({id:event.id,rev:1,remove:true})).ok,false);
  assert.equal((await api({id:event.id,rev:2,entry:{...event,remind:0}})).rev,3);
  time("2027-01-09T17:59");
  assert.equal(await sendReminders(env),0);
  assert.equal((await api({id:event.id,rev:3,remove:true})).ok,true);
  await setTaskLead(db,owner,0);
  assert.equal((await api({...add,rev:4})).ok,false);
});
test("one task crosses midnight, two at the same time, one muted and one late",async t=>{
  const {env,api,calls,time,save,db}=setup(t);
  const added=await api({id:event.id,entry:{...event,end:"02:00",remind:15},rev:0,add:true});
  assert.equal(added.ok,true);
  assert.equal(occupied(added.items,"2027-01-03")[0].start,"00:00");
  await save([...added.items,{...event,id:"bot-2"},{...event,id:"bot-3",remind:0},{...event,id:"bot-4",start:"17:45"}]);
  assert.equal(await sendReminders(env),2);
  assert.match(calls[0].text,/1 день/);
  time("2027-01-02T19:04");
  assert.equal(await sendReminders(env),0);
  const old=(await events(db,99)).rev;
  db.raw.exec("DELETE FROM bot_events");
  assert.equal(await writeEvents(db,99,old,[event]),false);
});
test("owner adjusts or disables personal reminders in place, copied controls have no effect",async t=>{
  const {db,env,calls}=setup(t);
  let serial=0;
  const tap=async(data,id=owner,type="private")=>{
    calls.length=0;
    const cb={id:"q",data:"sd:"+data,from:{id},message:{message_id:31,from:{id:777,is_bot:true},chat:{id,type}}};
    const response=await worker.fetch(new Request("https://example.test/",{method:"POST",headers:{"X-Telegram-Bot-Api-Secret-Token":"mock"},
      body:JSON.stringify({update_id:++serial,callback_query:cb})}),env);
    assert.equal(response.status,200);
    assert.equal(calls.filter(c=>c.method==="sendMessage").length,0);
    return calls.find(c=>c.method==="editMessageText");
  };
  assert.equal(await tap("personal:30",88),undefined);
  assert.equal(await tap("personal:30",owner,"group"),undefined);
  assert.equal(await taskLead(db,owner),15);
  const panel=await tap("personal");
  assert.equal(panel.message_id,31);
  assert.ok(panel.reply_markup.inline_keyboard.flat().some(b=>b.callback_data==="sd:personal:0"));
  assert.match((await tap("personal:30")).text,/за 30 мин/);
  assert.equal(await taskLead(db,owner),30);
  await tap("personal:999");
  assert.equal(await taskLead(db,owner),30);
  await tap("personal:0");
  assert.equal(await taskLead(db,owner),0);
  assert.match((await tap("reminders")).text,/выключены/);
});

test("a plain message sets the right local date and lead, only the owner's confirmation starts delivery",async t=>{
  const {env,db,time,calls}=setup(t);
  db.raw.exec("INSERT INTO reminders(tg_id,grp,updated,shift) VALUES(99,'','',7)");
  time("2026-12-31T17:30");
  const from={id:owner,first_name:"Test"},chat={type:"private",id:owner};
  const text="Добавь встречу завтра в 16:00 и напомни за 10 минут";
  await handleStudyChat(env,{from,chat,text,message_id:28});
  const sent=calls.find(x=>x.method==="sendMessage");
  assert.match(sent.text,/02.01.2027 · 16:00–17:00/);
  assert.match(sent.text,/за 10 мин/);
  assert.equal((await events(db,owner)).items.length,0);
  const data=sent.reply_markup.inline_keyboard[0][0].callback_data;
  assert.match(data,/^plan:yes:/);
  const cb={id:"c",from,data,message:{message_id:23,from:{id:777,is_bot:true},chat}};
  await worker.fetch(new Request("https://test.local/",{method:"POST",headers:{"X-Telegram-Bot-Api-Secret-Token":"mock"},
    body:JSON.stringify({update_id:723,callback_query:cb})}),env);
  assert.equal((await events(db,owner)).items[0].remind,10);
  time("2027-01-02T08:49");
  assert.equal(await sendReminders(env),0);
  time("2027-01-02T08:50");
  assert.equal(await sendReminders(env),1);
  assert.equal(quickTask("Запиши в зал сегодня с 9:10 до 10:00 без напоминания","2026-12-31").remind,0);
  assert.equal(quickTask("Добавь урок на завтра в 9:30","2026-12-31").start,"09:30");
  assert.equal(quickTask("Добавь каждый день бассейн завтра в 19:00","2026-12-31"),null);
  assert.equal(quickTask("Добавь встречу завтра в 9:00 и доклад в 13:00","2026-12-31"),null);
});
