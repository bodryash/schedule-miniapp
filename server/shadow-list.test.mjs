import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {openDatabase} from "./d1.mjs";
globalThis.SCHEDULE_OWN_SERVER=true;
const {default:worker}=await import("../worker/src/index.js");
test("owner-only list, names, dates, pagination and removal",async t=>{
  const db=openDatabase(":memory:");
  db.raw.exec(readFileSync(new URL("../worker/schema.sql",import.meta.url),"utf8"));
  const env={OWNER_ID:"99",STATS:db,BOT_TOKEN:"mock",WEBHOOK_SECRET:"test",STATS_SALT:"test"};
  const sent=[];
  t.mock.method(globalThis,"fetch",async(_,o)=>{sent.push(JSON.parse(o.body));return Response.json({ok:true})});
  let update_id=0;
  async function command(text,id=99,type="private"){
    const message={text,from:{id},chat:{type,id}};
    await worker.fetch(new Request("https://test.local/",{method:"POST",headers:{"X-Telegram-Bot-Api-Secret-Token":"test"},body:JSON.stringify({message,update_id:++update_id})}),env);
    return sent.at(-1)?.text;
  }
  await command("/shadowbans",12);
  await command("/shadowbans",99,"group");
  assert.equal(sent.length,0);
  assert.match(await command("/shadowbans"),/нет/);
  db.raw.exec("INSERT INTO users(id,name,username) VALUES(123456,'Иван','user123')");
  await command("/shadowban 123456");
  const answer=await command("/shadowbans@FGPshedulebot");
  assert.match(answer,/Иван @user123\nID 123456 .*МСК/);
  await command("/unshadowban 123456");
  assert.match(await command("/shadowbanlist"),/нет/);
  for(let i=100;i<116;i++)await command("/shadowban "+i);
  assert.match(await command("/shadowbans"),/Страница 1 из 2/);
  assert.match(await command("/shadowbans 2"),/16\. Без имени/);
});
