import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {openDatabase} from "./d1.mjs";
import {preview,useDraftStore} from "./study-intake.mjs";
import {sender,replyRecipient} from "../worker/src/sender.js";

globalThis.SCHEDULE_OWN_SERVER=true;
const {default:worker}=await import("../worker/src/index.js");
const user={id:234567,first_name:"Ира",last_name:"<Б>",username:"ira_7"};
const owner=99,bot={id:777,is_bot:true};
const env={OWNER_ID:owner,BOT_TOKEN:"777:test",WEBHOOK_SECRET:"test",STATS_SALT:"test"};
const reply=text=>({from:{id:owner},chat:{id:owner,type:"private"},reply_to_message:{from:bot,text}});
test("sender label stays on one line and never invents a username",()=>{
  assert.equal(sender(user),"Ира <Б> · @ira_7 · id 234567");
  assert.equal(sender({tg_id:9,name:"A\n· id 123",username:"@bad<>"},{link:true}),'<a href="tg://user?id=9">A · 123</a> · без username · id 9');
  assert.equal(sender({id:1,username:"@Student"}),"Без имени · @Student · id 1");
  assert.equal(sender(user,{code:true}),"Ира &lt;Б&gt; · @ira_7 · id <code>234567</code>");
});
test("private replies use the original bot header only",()=>{
  for(const text of ["💬 "+sender(user),"💬 Запрос человеку · "+sender(user),"📥 Расписание для нового факультета от "+sender(user),"🤖 20:03 МСК\n"+sender(user)]){
    const m=reply(text+"\n\nА вот ещё · id 999999");
    assert.equal(replyRecipient(m,env),"234567");
    m.reply_to_message.forward_origin={type:"user"};
    assert.equal(replyRecipient(m,env),undefined);
    delete m.reply_to_message.forward_origin;
    m.reply_to_message.from={is_bot:true,id:123};
    assert.equal(replyRecipient(m,env),undefined);
  }
  assert.equal(replyRecipient(reply("Входящие\n💬 Тест · id 999"),env),undefined);
  assert.equal(replyRecipient(reply("💬 текст\n· id 999"),env),undefined);
});
test("private webhook, album, request to a person, report and a confirmed draft all identify the right sender",async t=>{
  const db=openDatabase(":memory:");
  db.raw.exec(readFileSync(new URL("../worker/schema.sql",import.meta.url),"utf8"));
  useDraftStore(db.raw);
  t.after(()=>db.raw.close());
  const calls=[];
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    if(String(url).endsWith("/sendMessage"))calls.push(JSON.parse(opts.body));
    return Response.json({ok:true,result:{date:1700000000}});
  });
  globalThis.SCHEDULE_SAVE_NOTE=async()=>{};
  globalThis.SCHEDULE_SAVE_FILE=async()=>{};
  const rows=[{name:"Ира",username:"ira_7",id:user.id,at:"2026-12-20T20:15:00Z",text:"<>&".repeat(1300)}];
  globalThis.SCHEDULE_READ_NOTES=()=>[...rows,...rows];
  let i=0;
  async function post(from,fields){
    calls.length=0;
    const message={from,chat:{id:from.id,type:"private"},date:Math.floor(Date.now()/1000),message_id:++i,...fields};
    const res=await worker.fetch(new Request("https://test.local/",{method:"POST",headers:{"X-Telegram-Bot-Api-Secret-Token":"test"},
      body:JSON.stringify({message,update_id:i})}),{...env,STATS:db});
    assert.equal(res.status,200);
    return calls.filter(x=>Number(x.chat_id)===owner).map(x=>x.text);
  }
  for(const fields of [{photo:[{file_id:"mock"}],caption:"расписание"}, {document:{file_id:"mock",file_name:"file.pdf"}},{text:"ты тут?"}]){
    const got=await post(user,fields);
    assert.ok(got.some(x=>x.includes("@ira_7 · id ")&&x.includes("234567")),JSON.stringify(got));
    assert.ok(!calls.some(x=>x.chat_id===user.id&&x.text.includes("@ira_7")));
  }
  await post(user,{text:"💬 Написать человеку"});
  const [ticket]=await post(user,{text:"спросите про · id 999"});
  assert.match(ticket,/Ира <Б> · @ira_7 · id 234567/);
  await post({id:owner},{...reply(ticket),text:"Принято"});
  assert.equal(calls.filter(x=>Number(x.chat_id)===user.id).length,1);
  assert.ok(!calls.some(x=>Number(x.chat_id)===999));
  const batch=await post({id:owner},{text:"/messages"});
  assert.equal(batch.length,2);
  assert.ok(batch.every(x=>x.length<=4096&&x.includes("@ira_7 · id 234567")));
  const csv=Buffer.from("24.12.2026;12:40;Зачёт;Русский язык;Иванов И.И.;438");
  for(const username of ["changed_1",undefined]){
    await post({...user,username},{text:"уточнение"});
    const sent=[];
    await preview(user.id,"mpgu-fno 2 204","table.csv",csv,async(...args)=>sent.push(args),owner);
    const info=sent.find(([id])=>id===owner)?.[1];
    assert.ok(info?.includes((username?"@"+username:"без username")+" · id 234567"),JSON.stringify(sent));
    assert.ok(!info.includes("@ira_7"));
  }
});
