import assert from "node:assert/strict";
import {openDatabase} from "./d1.mjs";
import {table,preview,review} from "./study-intake.mjs";
import {handleStudyChat} from "../worker/src/index.js";
import {groupQuestion,preference,morningNotes,windowFor,DAY_LIMIT} from "../worker/src/study-tools.js";
import {events,writeEvents} from "../worker/src/planner.js";
const db=openDatabase(":memory:");
db.raw.exec("CREATE TABLE forum_settings(key TEXT);CREATE TABLE deadlines(grp TEXT,title TEXT,due TEXT)");
const env={BOT_TOKEN:"777:test",OWNER_ID:99,STATS:db,STUDY_AI_KEY:"fake"};
const m={chat:{type:"supergroup",id:-100},message_id:4,message_thread_id:7,from:{id:123},text:"Привет"};
const sent=[];
globalThis.fetch=async (url,options)=>{
  const body=JSON.parse(options.body);
  if(url.includes("cloud.ru")){
    assert.equal(body.messages.at(-1).content,"Что такое ВВП?");
    return Response.json({choices:[{message:{content:JSON.stringify({intent:"help",answer:"Валовой внутренний продукт"})}}]});
  }
  if(url.endsWith("sendMessage"))sent.push(body);
  return Response.json({ok:true});
};
assert.equal(await handleStudyChat(env,m),false);
assert.equal(groupQuestion({...m,text:"/pairs@FGPshedulebot"},env.BOT_TOKEN),null);
assert.equal(groupQuestion({...m,text:"/ai@FGPshedulebot привет"},env.BOT_TOKEN),"привет");
assert.equal(groupQuestion({...m,reply_to_message:{from:{id:777,is_bot:true}}},env.BOT_TOKEN),"Привет");
assert.equal(groupQuestion({...m,reply_to_message:{from:{id:779,is_bot:true}}},env.BOT_TOKEN),null);
for(const q of ["мои дела","добавь дело","какие пары завтра?","запомни утром"]){
  await handleStudyChat(env,{...m,text:"@FGPshedulebot "+q});
  assert.match(sent.at(-1).text,/личке/);
}
assert.equal(DAY_LIMIT,30);
db.raw.exec("CREATE TABLE study_usage(uid INTEGER PRIMARY KEY,day TEXT,n INTEGER)");
db.raw.prepare("INSERT INTO study_usage VALUES(123,?,29)").run(new Date(Date.now()+10800000).toISOString().slice(0,10));
await handleStudyChat(env,{...m,text:"@FGPshedulebot, Что такое ВВП?"});
await new Promise(r=>setTimeout(r,80));
assert.match(sent.at(-1).text,/Валовой/);
assert.ok(sent.every(x=>x.chat_id===-100&&x.reply_parameters.message_id===4&&x.message_thread_id===7));
await handleStudyChat(env,{...m,chat:{type:"private",id:123},text:"Что это?"});
assert.match(sent.at(-1).text,/30 вопросов/);
await preference(db,123,"Запомни, мне удобнее заниматься вечером");
assert.match(await preference(db,123,"Мои предпочтения"),/вечером/);
assert.match(await preference(db,111,"Мои предпочтения"),/Можно сохранить/);
assert.equal(windowFor("вечером",[{start:"18:00",end:"?"}]),"");
db.raw.exec("INSERT INTO deadlines VALUES('101','Доклад','2026-12-16'),('102','Другой','2026-12-15')");
await events(db,123);
await writeEvents(db,123,0,[{date:"2026-12-15",title:"Зал",start:"18:00",end:"19:00"}]);
const notes=(await morningNotes(db,123,"101","2026-12-15",[{start:"19:00",end:"19:45"}],x=>x)).join(" ");
assert.match(notes,/Завтра — Доклад/);
assert.match(notes,/19:45–20:30/);
assert.doesNotMatch(notes,/Другой/);
await preference(db,123,"Забудь предпочтения");
assert.equal(db.raw.prepare("SELECT count(*) n FROM study_preferences").get().n,0);
const csv="пн;1;Физика;лекция;Иванов;123";
assert.equal(table(csv+"\n"+csv),null);
assert.equal(table("пн;1;Физика"),null);
assert.equal(table(csv+" чётная неделя"),null);
let token,count=0;
const send=async(uid,text,key)=>{token=key};
const publish=async()=>{count++;return "test"};
await preview(123,"msu-hist 1 101","schedule.csv",Buffer.from(csv),send);
assert.ok(token);
const approve=uid=>review(uid,99,token,true,send,publish);
await approve(222);
await approve(123);
await approve(123);
assert.equal(count,0);
await Promise.all([approve(99),approve(99)]);
assert.equal(count,1);
db.raw.close();

import {context,remember,followUp} from "../worker/src/study-dialog.js";
import {extractClues} from "./study-intake.mjs";
const remembered={dates:"когда у меня последний экзамен"};
remember(m,remembered,1000);
assert.equal(followUp(context(m,1050),"А зачет?"),"последний зачет");
assert.equal(followUp(context(m,1050),"А где?"),remembered.dates);
assert.equal(context({...m,from:{id:5}},1100).dates,undefined);
assert.equal(context({...m,message_thread_id:8},1100).dates,undefined);
assert.equal(context({...m,chat:{id:123}},1100).dates,undefined);
assert.equal(context(m,601000).dates,undefined);
assert.deepEqual(extractClues("9:27 4G\n23.01.2027\n09:00 — 10:30"),{times:["09:00","10:30"],dates:["23.01.2027"],slots:["09:00–10:30"]});

import {sessionTable,identify} from "./intake-match.mjs";
import {complete} from "./study-intake.mjs";
import {importStudyGroup} from "../worker/src/index.js";
const testRow="21.12.2026;12:40;Психология;Зачёт;Иванов;428";
const session=sessionTable(testRow);
assert.ok(session.includes("2026-12-21"));
assert.equal(sessionTable("31.02.2027;11:00;Наука;Экзамен;;"),null);
assert.equal(sessionTable(testRow+"\n"+testRow),null);
assert.equal(identify("101, 102 группы",["msu-fgp",1,"ФГП","101 102"]),null);
const log=[];
const ack=async(...args)=>log.push(args);
await preview(444,"","in.csv",Buffer.from(testRow),ack);
assert.equal(await complete(445,"МПГУ ФНО 2 курс 204 группа",ack),false);
assert.ok(await complete(444,"МПГУ, факультет начального образования, 2 курс, 204 группа",ack));
assert.match(log.at(-1)[1],/Сессия по датам/);
assert.match(log.at(-1)[1],/204/);
let tree;
globalThis.fetch=async (url,options)=>{
  if(url.endsWith("commits/main"))return Response.json({sha:"test",commit:{tree:{sha:"base"}}});
  if(url.includes("schedule.json"))return Response.json({groups:[{id:"204",course:2}],lessons:[],bells:[{n:3,start:"12:40"}]});
  if(url.includes("groups.json"))return Response.json([{id:"204",course:2}]);
  if(url.endsWith("/git/trees"))tree=JSON.parse(options.body).tree;
  return Response.json({sha:"draft",html_url:"test-url"});
};
assert.equal(await importStudyGroup({GITHUB_TOKEN:"fake"},"mpgu-fno",2,"204",session,true),"test-url");
assert.equal(tree.length,1);
assert.deepEqual(JSON.parse(tree[0].content).lessons[0].dates,["2026-12-21"]);

// A confirmed table can only go straight to main for an authorized sender.
const previousFetch=globalThis.fetch;
let pushes=0;
globalThis.fetch=async (url,options)=>{
  if(url.endsWith("/git/refs/heads/main")){
    assert.equal(options.method,"PATCH");
    assert.deepEqual(JSON.parse(options.body),{sha:"draft",force:false});
    pushes++;
    return Response.json({object:{sha:"draft"}});
  }
  return previousFetch(url,options);
};
const direct=(...args)=>importStudyGroup({GITHUB_TOKEN:"fake"},...args.slice(0,4),true,args[4]);
for(const [id,allowed,input] of [[552,false,testRow],[553,true,testRow.replace("12:40","?")],[554,true,testRow]]){
  await preview(id,"mpgu-fno 2 204","table.csv",Buffer.from(input),ack);
  const draft=log.at(-1)[2];
  const result=await review(id,99,draft,true,ack,direct,async()=>allowed);
  assert.match(result,id===554?/Опубликовано/:/проверку/);
  assert.equal(pushes,id===554?1:0);
  assert.match(await review(id,99,draft,true,ack,direct,async()=>allowed),/недоступен/);
}
await assert.rejects(direct("mpgu-fno",2,"204",session+"\n2026-12-21;12:40;Другой;Зачёт;Иванов;428",true),/collision|duplicate/);
assert.equal(pushes,1);
