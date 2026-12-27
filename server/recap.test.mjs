import test from "node:test";
import assert from "node:assert/strict";
import {recapRoute} from "./recap.mjs";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
test("recap checks login, JPEG envelope, origin, expiry and rate",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"recap-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  let now=Date.now();
  const pic=Buffer.from("ffd8ff00ffd9","hex");
  const route=recapRoute(dir,async v=>v==="ok"?{id:1}:null,async r=>r.body,()=>now);
  async function run(url="/recap/image",method="POST",headers={},body=pic){
    const res={setHeader(){},writeHead(code){this.code=code;return this},end(out){this.out=out}};
    await route({url,method,body,headers:{origin:"https://bodryash.ru","x-launch":"ok","content-type":"image/jpeg","content-length":body.length,...headers}},res);
    return res;
  }
  assert.equal((await run(undefined,"OPTIONS")).code,204);
  assert.equal((await run(undefined,"POST",{"x-launch":"fake"})).code,403);
  assert.equal((await run(undefined,"POST",{origin:"https://invalid.example"})).code,403);
  assert.equal((await run(undefined,"POST",{},Buffer.alloc(12))).code,415);
  const post=await run();
  assert.equal(post.code,201);
  const url="/recap/"+post.out+".jpg";
  assert.deepEqual((await run(url,"GET")).out,pic);
  assert.equal((await run(url,"HEAD")).code,200);
  for(let i=0;i<18;i++)assert.equal((await run()).code,201);
  assert.equal((await run()).code,429);
  now+=610000;
  assert.equal((await run(url,"GET")).code,404);
});
