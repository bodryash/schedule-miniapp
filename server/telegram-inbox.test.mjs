import test from "node:test";
import assert from "node:assert/strict";
import {setImmediate as tick} from "node:timers/promises";
import {openDatabase} from "./d1.mjs";
import {telegramInbox} from "./telegram-inbox.mjs";
const msg=(update_id,id)=>({update_id,message:{chat:{id}}});
test("slow upload leaves another chat and the owner free, callbacks stay ordered",async()=>{
  const db=openDatabase(":memory:").raw,log=[],stats={processed:0};
  const gate=Promise.withResolvers();
  const q=telegramInbox(db,99,async u=>{
    log.push(u.update_id);
    if(u.update_id===1)await gate.promise;
  },stats,2);
  const arr=[msg(1,10),{update_id:2,callback_query:{message:{chat:{id:10}}}},msg(3,11),msg(4,12),msg(5,99)];
  q.enqueue(arr);q.enqueue(arr);
  await tick();
  assert.deepEqual(log,[1,3,5,4]);
  gate.resolve();await tick();
  assert.deepEqual(log,[1,3,5,4,2]);
  assert.equal(stats.processed,5);
  assert.equal(stats.queued,0);
  await q.close();db.close();
});
test("failure survives restart without replaying successful chats or skipping a clarification",async()=>{
  const db=openDatabase(":memory:").raw,stats={processed:0};
  const q=telegramInbox(db,99,async u=>{if(u.update_id===7)throw Error("offline")},stats);
  q.enqueue([msg(7,12),msg(8,12),msg(9,13)]);
  await tick();await q.close();
  assert.equal(stats.retries,1);
  assert.equal(stats.queued,2);
  db.exec("UPDATE telegram_inbox SET due=0");
  const log=[];
  const next=telegramInbox(db,99,async u=>log.push(u.update_id),stats);
  assert.equal(next.offset,10);
  await tick();await next.close();
  assert.deepEqual(log,[7,8]);
  assert.equal(stats.queued,0);
  db.close();
});
test("a failed batch cannot advance the Telegram offset",async()=>{
  const db=openDatabase(":memory:").raw;
  const q=telegramInbox(db,9,async()=>{}, {processed:0});
  assert.throws(()=>q.enqueue([msg(7,10),{...msg(8,10),bad:1n}]));
  assert.equal(q.offset,0);
  assert.equal(db.prepare("SELECT count(*) AS n FROM telegram_inbox").get().n,0);
  await q.close();db.close();
});
