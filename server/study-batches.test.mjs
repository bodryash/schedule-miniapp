import test from "node:test";
import assert from "node:assert/strict";
import {datedPlan} from "./dated-csv.mjs";
import {matchAlbum,collectCards,datedSheet,intakeText,review} from "./study-intake.mjs";
import {importStudyGroup} from "../worker/src/index.js";
import {interpretOwner} from "../worker/src/owner-actions.js";
const meta="Тестовый институт | Экономика | 1 | 123-А";
const card=["Пн 11.01","08:30-10:00","История","Пр","Иванов И.И.","404"];
test("mobile album merges duplicates, owner sees exact diff, stale draft cannot overwrite later edits",async t=>{
 const log=[],send=async(...a)=>log.push(a);
 const original=datedPlan([card.join(",")],meta,2027);
 const {tenant,schedule}=original;
 globalThis.SCHEDULE_READ_DATA=p=>p==="data/tenants.json"?[tenant]:schedule;
 t.after(()=>delete globalThis.SCHEDULE_READ_DATA);
 const changed={date:card[0],rows:[[...card.slice(0,5),"405"]]};
 await collectCards(12,changed,send,99);
 await collectCards(12,changed,send,99);
 await intakeText(12,meta+" | 2027",send,99);
 assert.ok(log.some(([id,s])=>id===99&&/404 → .*405/.test(s)));
 const key=log.find(x=>x[2])[2];
 let payload;
 await review(99,99,key,true,send,async(...args)=>{payload=args;return "mock"});
 let updated;
 t.mock.method(globalThis,"fetch",async(url,opt)=>{
   if(url.endsWith("commits/main"))return Response.json({sha:"abc",commit:{tree:{sha:"tree"}}});
   if(url.includes("schedule.json"))return Response.json(schedule);
   if(url.includes("groups.json"))return Response.json(schedule.groups);
   if(url.endsWith("git/trees"))updated=JSON.parse(JSON.parse(opt.body).tree[0].content);
   return Response.json({sha:"new",object:{sha:"new"}});
 });
 const run=()=>importStudyGroup({GITHUB_TOKEN:"mock"},...payload.slice(0,4),true,...payload.slice(4));
 assert.equal(await run(),"new");
 assert.equal(updated.lessons.length,1);assert.equal(updated.lessons[0].room,"405");
 schedule.lessons[0].room="406";
 await assert.rejects(run,/collision/);
});
test("dated office columns and conflicting times",()=>{
 const h="День\tВремя\tПредмет\tТип\tПреподаватель\tАудитория";
 const data=datedSheet(h+"\n"+card.join("\t"));
 assert.equal(datedPlan([data],meta,2027).schedule.lessons.length,1);
 assert.throws(()=>datedPlan([data,data.replace("404","405")],meta,2027),/Пересечение/);
});
test("GigaChat proposal must retain exact recipient and message",async()=>{
 const ask=who=>interpretOwner("Передай в чат Гидычи завтра встреча",{},"test",async()=>Response.json({choices:[{message:{content:JSON.stringify({action:"group",who,body:"завтра встреча"})}}]}));
 assert.equal((await ask("Гидычи")).body,"завтра встреча");
 assert.equal(await ask("Другие"),undefined);
});
test("model cannot invert access, invent a theme or target multiple people",async()=>{
 const ask=(text,action,theme)=>interpretOwner(text,{океан:"ocean"},"test",async()=>Response.json({choices:[{message:{content:JSON.stringify({action,who:"@student",theme})}}]}));
 assert.equal(await ask("Разбань @student","ban"),undefined);
 assert.equal(await ask("Заблокируй @student","unban"),undefined);
 assert.equal(await ask("Не заблокируй @student","ban"),undefined);
 assert.equal(await ask("Забань @student и @other","ban"),undefined);
 assert.equal(await ask("Поменяй тему @student","theme","океан"),undefined);
 assert.equal((await ask("Включи тему Океан для @student","theme","океан")).theme,"океан");
});

import {rangeQuestion} from "../worker/src/study-range.js";
test("weekly summary, next class after day off, teacher substitution and subject search",async()=>{
 const now={day:"2027-01-10",hhmm:"18:00"};
 const schedule=datedPlan([card.join(",")],meta,2027).schedule;
 schedule.lessons[0].slot=1;
 const file=async()=>({raw:"123-А",tenantId:"demo",schedule,teacherChanges:async()=>[{slots:"1",teacher:"Петров"}]});
 const day=async d=>({l:d==="2027-01-11"?[["08:30","10:00","История","404",0],["11:00","12:00","Физика","205",1]]:[]});
 const ask=q=>rangeQuestion(q,now,day,file);
 assert.match(await ask("сколько пар на следующей неделе"),/Всего пар по расписанию — 1/);
 assert.match(await ask("когда следующая пара"),/11.01 · 08:30/);
 assert.match(await ask("кто ведет историю завтра"),/Петров/);
 assert.match(await ask("где история"),/404/);
});

test("album only uses a known group with strong evidence, removes overlapping badge variants",t=>{
 const source=[card.join(","),card.join(",").replace("08:30-10:00","11:00-12:30")];
 const {tenant,schedule}=datedPlan(source,meta,2027);
 globalThis.SCHEDULE_READ_DATA=p=>p==="data/tenants.json"?[tenant]:schedule;
 t.after(()=>delete globalThis.SCHEDULE_READ_DATA);
 const refs=[tenant.id+"/123-А"];
 const item={parts:[...source,source[0].replace("Пр","Занятие"),source[0].replace("11.01","18.01")]};
 assert.equal(matchAlbum(item,[]),null);
 assert.equal(matchAlbum({...item,headers:["987654"]},refs),null);
 assert.equal(matchAlbum(item,refs).changes,1);
 assert.equal(matchAlbum(item,refs).count,3);
 assert.equal(matchAlbum({parts:[source[0]]},refs),null);
});
