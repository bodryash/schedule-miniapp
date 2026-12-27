import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {setTimeout as pause} from "node:timers/promises";
import {openDatabase} from "./d1.mjs";
import {datedPlan} from "./dated-csv.mjs";
import {normCode,parseCards,reconcile,extractCards} from "./gemini-cards.mjs";
import {missedPhoto,collectCards,complete,finishAlbum,matchAlbum,preview,resumeAlbums,review,useDraftStore} from "./study-intake.mjs";
const group="26о9-190211-ТХ/1";
const meta="Проверочный университет | Хлебопечение | 1 | "+group;
const lesson=["пн 22.02","08:30-10:00","Химия, п/г 1","Лаб","Иванов В.В.","В-11-12"];
const other=[...lesson.slice(0,2),"Информатика, п/г 2","Пр","Петров А.П.","А-508"];
const csv=rows=>rows.map(row=>row.map(v=>'"'+v+'"').join(",")).join("\n");
const fromModel=(rows,code=group)=>parseCards(JSON.stringify({group:code,rows}));
const original={rows:[lesson,other],date:lesson[0],group};
function setup(t){
  const db=openDatabase(":memory:");
  db.raw.exec(readFileSync(new URL("../worker/schema.sql",import.meta.url),"utf8"));
  db.raw.exec("INSERT INTO users(id,name,username) VALUES(3456,'Ира','irina_7')");
  useDraftStore(db.raw);
  const {tenant,schedule}=datedPlan([csv(original.rows)],meta,2027);
  const log=[];
  const send=async(...args)=>{log.push(args);return {date:1737212400,text:args[1]}};
  globalThis.SCHEDULE_READ_DATA=path=>path==="data/tenants.json"?[tenant]:path.endsWith("groups.json")?schedule.groups:schedule;
  t.after(()=>{
    db.raw.exec("DELETE FROM intake_waiting");
    db.raw.close();
    delete globalThis.SCHEDULE_READ_DATA;
    delete globalThis.SCHEDULE_PENDING_UPLOADS;
  });
  return {db,send,log,tenant,schedule};
}
test("same Cyrillic buildings and subgroups in different order, missing badge, spelling and initials",()=>{
  const ocr={...original,group:"2609-190211-тхл",rows:[[...lesson.slice(0,3),"Занятие",...lesson.slice(4)],other]};
  const model=fromModel([[...other.slice(0,5),"A-508"],[...lesson.slice(0,3),"Лаб.","Иванов В. В.","B-11-12"]],"26о9-190211-TX/1");
  const card=reconcile(ocr,model);
  assert.equal(normCode(model.group),normCode(group));
  assert.deepEqual(card.rows,[other,lesson]);
  assert.equal(card.matched,2);
  assert.equal(card.conflicts,0);
  assert.equal(reconcile({rows:[]},null),null);
  assert.equal(reconcile(null,model),model);
  assert.equal(reconcile(ocr,null),ocr);
});
test("unavailable or malformed vision response falls back to local extraction",async()=>{
  for(const ask of [async()=>null,async()=>"invalid response",async()=>{throw Error("timeout")}]){
    const result=await extractCards(ask,Buffer.from([255,216,1]));
    assert.equal(reconcile(original,result),original);
    assert.equal(reconcile(null,result),null);
  }
});
test("true conflicts cannot be approved or bypassed with group metadata",async t=>{
  const {send,log,db}=setup(t);
  for(const [field,value] of [[0,"ср 24.02"],[1,"08:35-10:05"],[2,"Химия, п/г 3"],[2,"Физика, п/г 1"],[3,"Пр"],[4,"Иванов А.В."],[5,"В-11-13"]]){
    const row=lesson.slice();row[field]=value;
    const card=reconcile(original,fromModel([row,other]));
    assert.ok(card.conflicts>0);
    if(field===5)assert.equal(card.conflicts,1);
    log.length=0;
    await collectCards(3456,card,send,99);
    await complete(3456,meta+" | 2027",send);
    assert.equal(log.filter(x=>x[2]).length,0);
    assert.match(log[0][1],/Сверка снимков · Ира · @irina_7 · id 3456/);
    if(field===5)assert.match(log[0][1],/В-11-12.*В-11-13/);
    assert.equal(db.raw.prepare("SELECT count(*) n FROM intake_drafts").get().n,0);
  }
});
test("first-time sender matched by exact full header, never by ambiguous prefix or two groups",async t=>{
  const {tenant}=setup(t);
  const item={headers:[group],parts:[csv([lesson,other])]};
  const ref=[tenant.id+"/"+group.replace("/","-")];
  assert.equal(matchAlbum(item,[]).count,2);
  assert.equal(matchAlbum({...item,headers:[group.slice(0,-1)+"2"]},ref),null);
  assert.equal(matchAlbum({...item,headers:["101"]},[]),null);
  assert.equal(matchAlbum({...item,headers:[group,group.slice(0,-1)+"2"]},ref),null);
});
test("album recovers after restart, waits for an outstanding download and creates one owner-only review",async t=>{
  const {db,send,log}=setup(t);
  await collectCards(3456,fromModel([lesson]),send,99,{album:"ab"});
  await collectCards(3456,fromModel([other]),send,99,{album:"ab"});
  await collectCards(3456,fromModel([other]),send,99,{album:"ab"});
  globalThis.SCHEDULE_PENDING_UPLOADS=()=>true;
  useDraftStore(db.raw);
  db.raw.exec("UPDATE intake_waiting SET payload=json_set(payload,'$.dueAt',1)");
  assert.equal(resumeAlbums(send),1);
  await pause(1450);
  assert.equal(log.length,0);
  globalThis.SCHEDULE_PENDING_UPLOADS=()=>false;
  db.raw.exec("UPDATE intake_waiting SET payload=json_set(payload,'$.dueAt',1)");
  assert.equal(resumeAlbums(send),1);
  await pause(1550);
  const approvals=log.filter(x=>x[2]);
  assert.equal(approvals.length,1);
  const [owner,text,key]=approvals[0];
  assert.equal(owner,99);
  assert.match(text,/Занятий 2/);
  assert.match(text,/@irina_7 · id 3456/);
  assert.equal(resumeAlbums(send),0);
  let writes=0;
  const publish=async()=>{writes++};
  assert.match(await review(3456,99,key,true,send,publish),/недоступен/);
  const response=await review(99,99,key,true,send,publish);
  assert.match(response,/Сверка подтверждена/);
  assert.match(response,/@irina_7 · id 3456[\s\S]*МСК[\s\S]*Сверили присланные/);
  assert.equal(writes,0);
  assert.match(await review(99,99,key,true,send,publish),/недоступен/);
});
test("unresolved groups ask once, not on every restart",async t=>{
  const {send,log,db}=setup(t);
  await collectCards(3456,fromModel([lesson],"Иная-123"),send,99);
  await finishAlbum(3456,send);
  assert.equal(log.filter(x=>x[0]===3456).length,1);
  assert.equal(log.filter(x=>x[0]===99&&!x[2]).length,1);
  assert.equal(resumeAlbums(send),0);
  assert.equal(db.raw.prepare("SELECT count(*) n FROM intake_drafts").get().n,0);
});
test("a slow file for one student does not block another student's CSV",async t=>{
  setup(t);
  let release;
  const gate=new Promise(r=>release=r);
  const a=preview(42,"","a.csv",Buffer.from("пн;1;История;Пр;Иванов;204"),()=>gate,99);
  let received=false;
  const b=preview(43,"","b.csv",Buffer.from("пн;1;Право;Пр;Смирнов;201"),async()=>{received=true},99);
  await Promise.race([b,pause(250)]);
  release();
  assert.equal(received,true);
  await Promise.all([a,b]);
});
test("an unreadable page is remembered across restarts and cannot be skipped by specifying the group",async t=>{
  const {db,send,log}=setup(t);
  missedPhoto(3456,"broken");
  useDraftStore(db.raw);
  await collectCards(3456,fromModel([lesson,other]),send,99,{album:"broken"});
  await complete(3456,meta+" | 2027",send);
  assert.match(log[0][1],/Часть альбома не прочиталась/);
  assert.equal(log.filter(x=>x[2]).length,0);
  await collectCards(3456,fromModel([lesson,other]),send,99,{album:"new"});
  await finishAlbum(3456,send);
  assert.equal(log.filter(x=>x[2]).length,1);
});
test("preserve a conversational group clarification during a download, use the current key only at processing time",async t=>{
  const {db,send,log}=setup(t);
  const originalFetch=globalThis.fetch;
  let calls=0;
  globalThis.fetch=async(url,opts)=>{
    assert.match(url,/chat\/completions/);
    assert.equal(opts.headers.authorization,"Bearer test-key");
    calls++;
    return Response.json({choices:[{message:{content:JSON.stringify(meta.split(" | "))}}]});
  };
  t.after(()=>{globalThis.fetch=originalFetch});
  await collectCards(3456,fromModel([lesson]),send,99,{album:"two"});
  globalThis.SCHEDULE_PENDING_UPLOADS=()=>true;
  await complete(3456,"Проверочный университет Хлебопечение 1 курс группа "+group+" 2027",send,"test-key");
  assert.equal(log.filter(x=>x[2]).length,0);
  await collectCards(3456,fromModel([other]),send,99,{album:"two"});
  assert.doesNotMatch(db.raw.prepare("SELECT payload FROM intake_waiting").get().payload,/test-key/);
  globalThis.SCHEDULE_PENDING_UPLOADS=()=>false;
  await finishAlbum(3456,send,null,"test-key");
  assert.equal(calls,1);
  assert.equal(log.filter(x=>x[2]).length,1);
});
