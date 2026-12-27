import {test} from "node:test";
import assert from "node:assert/strict";
import {openDatabase} from "./d1.mjs";
import {useDraftStore,beginIntake,preview,review,intakeText} from "./study-intake.mjs";
import {destination,sheetLink,sheetData,matrixSessions,matrixReport,compareMatrix} from "./intake-input.mjs";
import {readFileSync} from "node:fs";
globalThis.SCHEDULE_OWN_SERVER=true;
const {default:worker}=await import("../worker/src/index.js");

const matrix="Расписание зачетов с 21.12.26 по 26.12.26\n\t101\t102\n21.12 понед.\t10.30 ауд. 614 БЖД Рудичева Н.И.\t10.30 ауд. 615 Мат.анализ Лапонин В.С.\n\t\t12.00 687 Практикум на ЭВМ Цыбров Е.Г.";
const db=openDatabase(":memory:");
db.raw.exec(readFileSync(new URL("../worker/schema.sql",import.meta.url),"utf8"));
useDraftStore(db.raw);
test("catalog and columns",()=>{
  assert.equal(destination("МГУ журфак 1 курс 114 группа").faculty,"msu-journ");
  assert.equal(destination("МПГУ ИПП 1 курс 109").faculty,"mpgu-ipp");
  assert.equal(destination("МГУ ВМК 1 курс 101 и 102"),null);
  assert.equal(destination("МГУ ФНО 2 курс 204"),null);
  const groups=matrixSessions(matrix);
  assert.ok(!groups["101"].includes("687"));
  assert.ok(groups["102"].includes("687"));
  assert.ok(!matrixSessions(matrix.replace("12.00","??"))["102"]);
});
test("public sheet only, bounded size and redirects",async()=>{
  const link=sheetLink("МГУ ВМК https://docs.google.com/spreadsheets/d/0123456789abcdef/edit#gid=123");
  assert.ok(link.url.endsWith("gid=123"));
  assert.equal(sheetLink("https://example.org/spreadsheets/d/0123456789abcdef/edit"),null);
  await assert.rejects(sheetData(link,async()=>Response.redirect("https://example.org/")));
  await assert.rejects(sheetData(link,async()=>new Response("x".repeat(65000))));
  assert.equal((await sheetData(link,async()=>new Response(matrix))).toString(),matrix);
});
test("owner-only Telegram callback after restart, no real messages or GitHub writes",async t=>{
  const logs=[],send=async(...args)=>logs.push(args);
  await preview(17,"МГУ ВМК 1 курс","table.tsv",Buffer.from(matrix),send,99);
  useDraftStore(db.raw);
  assert.equal(await intakeText(18,"101",send,99),false);
  assert.ok(await intakeText(17,"101",send,99));
  const draft=logs.find(([id,,k])=>id===99&&k);
  assert.match(draft[1],/614/);assert.doesNotMatch(draft[1],/687/);
  const key=draft[2];let published=0;
  const env={OWNER_ID:"99",STATS:db,BOT_TOKEN:"mock",WEBHOOK_SECRET:"test",STATS_SALT:"test",
    reviewIntake:(uid,k,yes,publish,onStart)=>review(uid,99,k,yes,send,async(f,c,g)=>{assert.deepEqual([f,c,g],["msu-cmc",1,"101"]);published++;return "mock"},null,onStart)};
  const labels=[];
  t.mock.method(globalThis,"fetch",async(url,opt)=>{
    if(url.endsWith("/editMessageReplyMarkup"))labels.push(JSON.parse(opt.body).reply_markup.inline_keyboard[0][0].text);
    return Response.json({ok:true,result:{}});
  });
  let i=0;
  async function tap(id,type="private"){
    const callback_query={id:String(++i),from:{id},message:{message_id:123,chat:{type,id}},data:"intake:yes:"+key};
    const res=await worker.fetch(new Request("https://test.local/",{method:"POST",headers:{"X-Telegram-Bot-Api-Secret-Token":"test"},body:JSON.stringify({callback_query,update_id:i})}),env);
    assert.equal(res.status,200);
  }
  await tap(17);await tap(99,"group");assert.equal(published,0);
  await tap(99);await tap(99);assert.equal(published,1);assert.deepEqual(labels,["⏳ Подключаю…","✅ Подключено"]);
  assert.equal(logs.at(-1)[3].group,"101");
});
test("fast reply while processing, cancellation, direct text",async()=>{
  const logs=[],send=async(...args)=>logs.push(args);
  const ticket=beginIntake(19,"МГУ ВМК 1 курс");
  assert.ok(await intakeText(19,"102",send,99));
  await preview(19,"МГУ ВМК 1 курс","table.tsv",Buffer.from(matrix),send,99,null,ticket);
  const draft=logs.find(([id,,k])=>id===99&&k);
  assert.match(draft[1],/687/);
  await review(99,99,draft[2],false,send);
  assert.match(await review(99,99,draft[2],true,send),/недоступен/);
  assert.ok(await intakeText(20,"МПГУ ФНО 2 курс 204\n22.12.2026;12:00;Право;экзамен;Иванов;215",send,99));
  assert.ok(logs.find(([id,text,k])=>id===99&&k&&text.includes("Право")));
});

test("matrix keeps parallel rooms, separate times, missing subject and same-time conflicts for owner",()=>{
  const source=matrix.split("\n").slice(0,2).join("\n")+
    "\n21.12\tАнгл.язык 13.00 Иванов А.А..786 14.00 Петров З.Е. 73\t11.00 Англ.язык Иванов О.И. 740 Петров Д.З.778"+
    "\n23.12\t13.30 ауд. 782 Иванов П.В.\t13.00 ауд. 71 Англ.язык Петров Н.М."+
    "\n\t\t13.00 ауд. 696 БЖД Волков О.И."+
    "\n28.12\t9.00 ауд. 508 Алгебра Руднев С.Г.\t";
  const report=matrixReport(source);
  assert.deepEqual(report.errors,{});
  assert.equal(report.result[101].length,4);
  assert.match(report.result[102][0],/740 \/ 778$/);
  assert.equal(report.warnings[101].length,2);
  assert.match(report.warnings[102][0],/совпадение/);
  const lessons=Object.entries(report.result).flatMap(([group,rows])=>rows.map(row=>{
    const [date,start,subject,type,teacher,room]=row.split(";");
    return {group,dates:[date],start,subject,type,teacher,room};
  }));
  assert.equal(compareMatrix(report,{lessons}).total,7);
  lessons.pop();
  assert.equal(compareMatrix(report,{lessons}),null);
  assert.equal(matrixSessions(source),null);
});
