import test from "node:test";
import assert from "node:assert/strict";
import {prepare,example} from "./faculty-intake.mjs";
import {preview,review,intakeText} from "./study-intake.mjs";
import {importStudyGroup} from "../worker/src/index.js";
const grid="над чертой\tпонедельник\tпятница\n1 пара (9:00-10:30)\tФизра\t\nпод чертой\tпонедельник\tпятница\n1 пара (9:00-10:30)\t\tЭкономика (ауд. 200-1) до 23.10 НПО ПД Харламов П. В. (ауд. 200-1) с 06.11 по 18.12";
test("grid dates and guards",()=>{
  const s=prepare(example,{grid}).schedule;
  assert.equal(s.lessons.length,3);
  assert.equal(s.lessons[1].dates.at(-1),"2026-10-23");
  assert.deepEqual(s.lessons[2].dates,["2026-11-06","2026-11-20","2026-12-04","2026-12-18"]);
  assert.equal(s.lessons[2].teacher,"Харламов П. В.");
  assert.throws(()=>prepare(example,{grid:grid.replace("06.11","10.10")}),/Пересечение/);
  assert.throws(()=>prepare(example.replace("верх первая",""),{grid}),/верх первая/);
  assert.throws(()=>prepare(example,{grid:grid+"\nсломано"}),/Строка/);
});
test("student upload, owner-only one-shot commit to mocked GitHub",async t=>{
  const sent=[],send=async(...args)=>sent.push(args);
  await preview(44,"","input.tsv",Buffer.from(grid),send,55);
  assert.equal(sent.length,1);
  await intakeText(44,example,send,55);
  const key=sent.find(x=>x[0]===55)?.[2];
  assert.ok(key);
  const writes=[];
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    const payload=options.body&&JSON.parse(options.body);
    if(payload)writes.push(payload);
    const result=url.endsWith("commits/main")?{sha:"main",commit:{tree:{sha:"root"}}}:
      url.includes("tenants.json")?[]:url.endsWith("trees/root")?{tree:[{path:"docs",type:"tree",sha:"docs"}]}:
      url.endsWith("trees/docs")?{tree:[{path:"data",type:"tree",sha:"data"}]}:
      url.endsWith("trees/data")?{tree:[]}:url.endsWith("heads/main")?{object:{sha:"new"}}:{sha:"new"};
    return {ok:true,json:async()=>result};
  });
  const publish=(f,c,g,csv,...rest)=>importStudyGroup({GITHUB_TOKEN:"mock"},f,c,g,csv,true,...rest);
  const run=id=>review(id,55,key,true,send,publish);
  await run(44);
  assert.equal(writes.length,0);
  assert.match(await run(55),/Опубликовано/);
  await run(55);
  assert.equal(writes.length,3);
  assert.equal(writes[0].tree.length,3);
  assert.equal(writes[2].force,false);
  assert.equal(JSON.parse(writes[0].tree[1].content).lessons.length,3);
  const plan=prepare(example,{grid});
  globalThis.fetch=async url=>({ok:true,json:async()=>url.includes("tenants.json")?[plan.tenant]:{sha:"main"}});
  await assert.rejects(publish(plan.tenant.id,1,"101","dated",true,null,null,plan),/duplicate/);
});

test("new faculty from session matrix and weekly rows",()=>{
  const info="Университет | Факультет | 1 курс | группа 101";
  const csv="дата;время;предмет;тип;преподаватель;аудитория\n2027-01-11;10:00;Право;Экзамен;Иванов;108";
  const plan=prepare(info,{matrix:{101:csv}});
  assert.equal(plan.schedule.lessons[0].start,"10:00");
  assert.equal(plan.schedule.meta.period.from,"11.01.2027");
  assert.throws(()=>prepare(info,{matrix:{102:csv}}),/колонку/);
  assert.equal(prepare(info,{csv},[plan.tenant]).existing,true);
  const weekly={csv:"день;пара;предмет;тип;преподаватель;аудитория\nвт;1;Право;Лекция;Иванов;108"};
  assert.throws(()=>prepare(info,weekly),/семестра/);
  assert.deepEqual(prepare(info+" | 01.09.2026–10.09.2026 | 09:00-10:30",weekly).schedule.lessons[0].dates,["2026-09-01","2026-09-08"]);
});
