import assert from "node:assert/strict";
import {openDatabase} from "./d1.mjs";
import {gemini} from "./gemini.mjs";
const db=openDatabase(":memory:").raw;
let now=Date.UTC(2026,11,27),calls=0;
const ask=gemini(db,"test",async (_,opts)=>{
  calls++;
  assert.equal(JSON.parse(opts.body).model,"google/gemini-3.1-flash-lite");
  return Response.json({usage:{prompt_tokens:100,completion_tokens:10},choices:[{message:{content:"ok"}}]});
},()=>now);
assert.equal(await ask([]),"ok");
assert.equal(db.prepare("SELECT spent FROM gemini_budget").get().spent,6870);
db.exec("UPDATE gemini_budget SET spent=499999999");
assert.equal(await ask([]),null);
assert.equal(calls,1);
now=Date.UTC(2026,11,31,21);
assert.equal(await ask([]),"ok");
assert.equal(calls,2);
assert.equal(gemini(db,""),undefined);

import {parseCards,reconcile,extractCards} from "./gemini-cards.mjs";
const record=["пн 22.02","08:30-10:00","Химия, п/г 1","Лаб","Иванов В.В.","В-11-12"];
const raw=JSON.stringify({group:"A",rows:[record]});
const card=parseCards(raw);
assert.deepEqual(card.rows[0],record);
assert.equal(reconcile(card,card).matched,1);
assert.ok(reconcile(card,parseCards(raw.replace("Химия","Физика"))).conflicts);
assert.equal(parseCards('{"rows":[]}'),null);
assert.throws(()=>parseCards(raw.replace("08:30","32:00")));
assert.throws(()=>parseCards(raw.replace("Химия","<script>")));
assert.equal((await extractCards(async msgs=>{
  assert.match(msgs[0].content[1].image_url.url,/^data:image\/jpeg;base64,/);
  return raw;
},Buffer.from([255,216,255]))).vision,true);
