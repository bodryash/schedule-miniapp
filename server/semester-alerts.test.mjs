import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash, createHmac} from "node:crypto";
import {runInNewContext} from "node:vm";
import {openDatabase} from "./d1.mjs";
globalThis.SCHEDULE_OWN_SERVER = true;
const {default:worker,dueReminders,deliverReminders}=await import("../worker/src/index.js");
import {dayPayload} from "../worker/src/widget.js";
import {lessonsOn} from "../worker/src/inline.js";
import {classPeriod,teachingDay} from "../worker/src/academic-period.js";
import {compileCalendar,filterPlan} from "../worker/src/reminder-calendar.js";
import {saveSession} from "../worker/src/study-tools.js";
import {reminderAudit} from "./reminder-audit.mjs";

const read=path=>JSON.parse(readFileSync(new URL("../docs/"+path,import.meta.url),"utf8"));
const stamp=(day,minutes)=>Date.parse(day+"T00:00:00+03:00")+minutes*60000;
const bell=(day,minutes,env,limit=30,shift=0)=>dueReminders(env,{day,minutes},shift,limit);
const fgp="321гид";
const offDay="2026-12-21";
const regular="2026-12-16";
const exam={day:offDay,start:"10:00",end:"",subject:"Испанский язык",kind:"credit",room:"635"};
const oneDay=day=>new Date(day+"T12:00:00Z");

function setup(t) {
  const db=openDatabase(":memory:");
  db.raw.exec(readFileSync(new URL("../worker/schema.sql",import.meta.url),"utf8"));
  for(const sql of ["ALTER TABLE reminders ADD COLUMN changes INTEGER NOT NULL DEFAULT 1",
      "ALTER TABLE cancels ADD COLUMN subject TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE cancels ADD COLUMN subgroup INTEGER NOT NULL DEFAULT 0"]) {
    try {db.raw.exec(sql)} catch(e) {if(!/duplicate column/.test(e.message)) throw e}
  }
  const sent=[], env={STATS:db,BOT_TOKEN:"mock:1234",OWNER_ID:"1"};
  const before=globalThis.fetch, old=Date.now;
  globalThis.SCHEDULE_READ_DATA=path=>read(path);
  globalThis.fetch=async (url,opts)=>{
    if (String(url).startsWith("https://api.telegram.org/")) {
      sent.push(JSON.parse(opts.body));
      const status=sent.at(-1).chat_id===403?403:200;
      return Response.json({ok:status===200},{status});
    }
    throw new Error("offline");
  };
  t.after(()=>{db.raw.close();globalThis.fetch=before;delete globalThis.SCHEDULE_READ_DATA;Date.now=old});
  const insert=(sql,...args)=>db.raw.prepare(sql).run(...args);
  const person=(id,group=fgp,shift=0)=>insert(
    "INSERT INTO reminders(tg_id,grp,morning,before,updated,shift,wake,changes) VALUES (?,?,1,15,'old',?,100,1)",id,group,shift);
  const plan=(id,day=offDay,subject="Пара по старому плану",start="09:00",end="10:30",room="20")=>
    insert("INSERT INTO reminder_plan(tg_id,day,start,end,subject,room) VALUES (?,?,?,?,?,?)",id,day,start,end,subject,room);
  return {db,env,sent,person,plan,insert};
}

test("teaching boundaries include the last day and exclude gaps, extra week days and missing parity",()=>{
  const calendar={meta:{period:{from:"01.09.2026",to:"2026-09-18"}},weeks:[
    {from:"2026-08-31",to:"2026-09-06"},{from:"2026-09-14",to:"2026-09-20"}]};
  const period=classPeriod(calendar);
  for(const [day,active] of [["2026-08-31",false],["2026-09-01",true],["2026-09-09",false],["2026-09-18",true],["2026-09-19",false]]){
    assert.equal(teachingDay(period,day),active);
  }
  assert.equal(classPeriod({weeks:calendar.weeks}).to,"2026-09-20");
});

test("old saved plans after class cut-off disappear in morning, wake, before, widget, inline and AI data",async t=>{
  const {env,person,plan}=setup(t);
  person(1);person(2,"msu-mm/101");
  plan(1,regular);plan(1,"2026-12-17");plan(1,offDay);plan(2,"2026-12-26");plan(2,"2026-12-28");
  for (const day of ["2026-12-17",offDay,"2026-12-28"]) {
    for(const time of [451,530]) assert.equal((await bell(day,time,env)).length,0);
    assert.equal((await dayPayload(env,day==="2026-12-28"?2:1,day,undefined,true)).l.length,0);
  }
  assert.equal((await bell(regular,451,env)).length,2);
  assert.equal((await bell("2026-12-26",451,env)).length,2);
  const file={...read("data/msu-mm/schedule.json"),group:{id:"msu-mm/101"}};
  assert.equal(lessonsOn(file,oneDay("2026-12-28")).buckets.length,0);
});

test("do not mix an exam and old recurring classes or give unknown times a default bell",async t=>{
  const {env,person,plan,db}=setup(t);
  person(3);plan(3);plan(3,offDay,"Испанский язык","10:00","",exam.room);
  plan(3,offDay,"Старая пара в тот же час","10:00");
  await saveSession(db,3,fgp,[exam,{...exam,start:"",subject:"Английский",kind:"exam"}]);
  const morning=await bell(offDay,451,env);
  assert.equal(morning.length,1);
  assert.match(morning[0].text,/Зачёт · Испанский язык/);
  assert.doesNotMatch(morning[0].text,/Старая|старому|09:00|Английский|пар: 0|одна пара/);
  assert.equal((morning[0].text.match(/Испанский/g)||[]).length,1);
  const soon=await bell(offDay,590,env);
  assert.equal(soon.length,2);
  assert.ok(soon.every(e=>/Зачёт/.test(e.text)&&!/первая пара|Старая/.test(e.text)));
  const day=await dayPayload(env,3,offDay,undefined,true);
  assert.equal(day.l.length,2);
  assert.ok(day.l.some(([start,,title])=>!start&&title==="Экзамен · Английский"));
  await saveSession(db,3,"another/101",[exam]);
  assert.equal((await bell(offDay,590,env)).length,0);
});

test("cancelled first class never triggers a wake call, next class takes over; disabled flags and groups are rechecked",async t=>{
  const {env,person,plan,insert,sent}=setup(t);
  person(4);plan(4,regular,"Тренинг");plan(4,regular,"Лекция","10:45","12:15");
  insert("INSERT INTO cancels(grp,day,slots,subject,reason,created) VALUES(?,?,'1','Тренинг','','x')",fgp,regular);
  const morning=await bell(regular,451,env);
  assert.equal(morning.length,1);assert.ok(morning[0].key.endsWith("morning"));
  assert.match(morning[0].text,/Начало в 10:45/);
  assert.deepEqual(await bell(regular,530,env),[]);
  const wake=await bell(regular,560,env);
  assert.equal(wake.length,1);assert.match(wake[0].text,/Пора выходить.*10:45/);
  Date.now=()=>stamp(regular,560);
  insert("UPDATE reminders SET grp='102',updated='new' WHERE tg_id=4");
  await deliverReminders(env,wake,{minutes:560});
  assert.equal(sent.length,0);
});

test("a stale subscriber cannot consume the quota of an active faculty; personal deadlines survive the break",async t=>{
  const {env,person,plan,insert}=setup(t);
  for (let i=1;i<=11;i++){person(i);plan(i)}
  person(12,"msu-mm/101");plan(12);
  const batch=await bell(offDay,451,env,1);
  assert.equal(batch.length,1);assert.equal(batch[0].tg_id,12);
  const db=env.STATS.raw;
  const fields=db.prepare("PRAGMA table_info(deadlines)").all().map(c=>c.name);
  const values={grp:fgp,title:"Вовремя",due:"2026-12-22",created:"2026-12-20",subject:"",uid:1,author:1};
  const keys=Object.keys(values).filter(k=>fields.includes(k));
  insert("INSERT INTO deadlines("+keys.join(",")+") VALUES ("+keys.map(()=>"?").join(",")+")",...keys.map(k=>values[k]));
  assert.ok((await bell(offDay,1080,env)).some(d=>d.key.includes("|dl|") && d.text.includes("Вовремя")));
});

test("atomic delivery, no late reminders, correct shift, and no successful receipt for a rejected Telegram call",async t=>{
  const {env,person,plan,sent}=setup(t);
  person(5,fgp,7);person(403,fgp,7);plan(5,regular);plan(403,regular);
  Date.now=()=>stamp(regular,530-420);
  const batch=await bell(regular,530,env,6,7);
  assert.equal(batch.length,4);
  assert.equal((await bell(regular,530,env)).length,0);
  const done=await Promise.all(Array.from({length:3},()=>deliverReminders(env,batch,{minutes:110})));
  assert.equal(done.reduce((a,b)=>a+b,0),2);
  assert.equal(sent.length,4);
  assert.deepEqual(await bell(regular,530,env,6,7),[]);
  env.STATS.raw.exec("DELETE FROM reminder_sent");
  Date.now=()=>stamp(regular,545-420);
  assert.equal(await deliverReminders(env,batch,{minutes:125}),0);
});

test("the actual settings endpoint filters even old application plans; one student's shift never deletes someone else's day",async t=>{
  const {env,person,plan,db}=setup(t);
  Date.now=()=>stamp("2026-12-20",23*60);
  person(8);plan(8,"2026-12-20");
  const web={id:7,first_name:"Тест",auth_date:Math.floor(Date.now()/1000)};
  const check=Object.keys(web).sort().map(k=>k+"="+web[k]).join("\n");
  const hash=createHmac("sha256",createHash("sha256").update(env.BOT_TOKEN).digest()).update(check).digest("hex");
  const initData=new URLSearchParams({web:"1",...web,hash}).toString();
  const sync=async (group,plan,session=[])=>{
    const body={initData,group,plan,session,morning:true,before:15};
    const res=await worker.fetch(new Request("https://schedule.test/reminders",{method:"POST",body:JSON.stringify(body)}),env,{waitUntil(){}});
    assert.equal((await res.json()).ok,true);
  };
  const stale={...exam,subject:"Лишняя пара",start:"12:00"};
  await sync(fgp,[exam,stale,{...stale,start:"24:99"}],[exam]);
  assert.deepEqual(db.raw.prepare("SELECT subject FROM reminder_plan WHERE tg_id=7").all().map(x=>x.subject),[exam.subject]);
  await sync("tgmu-vl-stom/тест",[]);
  assert.equal(db.raw.prepare("SELECT COUNT(*) n FROM reminder_plan WHERE tg_id=8").get().n,1);
  assert.equal(db.raw.prepare("SELECT COUNT(*) n FROM reminder_plan WHERE tg_id=7").get().n,0);
});

test("all faculties: client, worker, reminders and explicit one-offs use the same cut-offs",()=>{
  const app=readFileSync(new URL("../docs/app.js",import.meta.url),"utf8");
  const code=app.slice(app.indexOf("let termSource, termBounds;"),app.indexOf("function readPrefs()"));
  const context={data:null};
  runInNewContext(code,context);
  const tenants=read("data/tenants.json");
  let groups=0,weekly=0,after=0;
  for(const t of tenants){
    const file=read("data/"+(t.path?t.path+"/":"")+"schedule.json");
    context.data=file;
    const cal=compileCalendar(file,t.id), p=cal.period;
    assert.ok(p.to && p.from,t.id);
    const tomorrow=new Date(Date.parse(p.to)+86400000).toISOString().slice(0,10);
    assert.equal(context.outsideClasses(tomorrow),true,t.id);
    assert.equal(context.onDate({week:"all"},null,tomorrow),false,t.id);
    for (const group of file.groups||[]) {
      groups++;
      const id=t.id==="msu-fgp"?group.id:t.id+"/"+group.id;
      if (cal.weekly.has(group.id)) weekly++;
      const fake={day:tomorrow,start:"03:07",subject:"Лишняя пара"};
      assert.equal(filterPlan(cal,id,tomorrow,[fake]).length,0,id);
    }
    for(const l of file.lessons||[]){
      for(const d of l.dates||[]){
        if (d<=p.to) continue;
        after++;
        assert.equal(context.onDate(l,null,d),true,t.id+"/"+l.group+" "+d);
        const start=l.start||cal.bells.get(l.slot);
        if (!start || l.cancelOn?.includes(d)) continue;
        const id=t.id==="msu-fgp"?l.group:t.id+"/"+l.group;
        assert.equal(filterPlan(cal,id,d,[{day:d,start,subject:l.subject}]).length,1,id);
      }
    }
  }
  console.log("calendar audit",{tenants:tenants.length,groups,weekly,after});
  assert.ok(tenants.length&&groups);
});
test("private read-only audit measures stale plans without identifying or contacting anyone",async t=>{
  const {db,person,plan,sent}=setup(t);
  person(32345);plan(32345);plan(32345,offDay,exam.subject,exam.start,"");
  await saveSession(db,32345,fgp,[exam]);
  const result=await reminderAudit(db.raw,stamp(offDay,0));
  assert.deepEqual(result,{days:14,subscribers:1,planned:1,checked:2,excluded:1,affected:1,
      kept:1,datedOutside:1,unavailable:0,byDate:{[offDay]:1}});
  assert.doesNotMatch(JSON.stringify(result),/32345|321гид|Испанский|635/);
  assert.equal(sent.length,0);
  assert.equal(db.raw.prepare("SELECT count(*) n FROM reminder_sent").get().n,0);
  assert.equal(db.raw.prepare("SELECT count(*) n FROM reminder_plan").get().n,2);
});
