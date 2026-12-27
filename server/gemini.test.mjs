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
