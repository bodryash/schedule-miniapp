import {randomUUID} from "node:crypto";
import {mkdir,writeFile,readFile,unlink,readdir,stat} from "node:fs/promises";
import {join} from "node:path";

const ttl=600000;
const imageName=/^[a-f0-9-]{36}\.jpg$/;
export function recapRoute(dir,authenticate,body,now=Date.now){
  const rates=new Map();
  let used=0;
  async function prune(){
    for(const [user,r] of rates)if(r.until<=now())rates.delete(user);
    const files=await readdir(dir).catch(()=>[]);
    for(const name of files){
      if(!imageName.test(name))continue;
      const file=join(dir,name);
      const info=await stat(file).catch(()=>null);
      if(info&&info.mtimeMs+ttl<=now())await unlink(file).catch(()=>{});
    }
  }
  const timer=setInterval(()=>prune().catch(()=>{}),30000);
  timer.unref();
  void prune().catch(()=>{});
  return async function handle(req,res){
    res.setHeader("Cache-Control","no-store");
    res.setHeader("X-Content-Type-Options","nosniff");
    const finish=(code,out)=>res.writeHead(code).end(out);
    if(req.url==="/recap/image"){
      const origin=req.headers.origin;
      if(!["https://bodryash.ru","https://app.bodryash.ru","https://www.bodryash.ru"].includes(origin))return finish(403);
      res.setHeader("Access-Control-Allow-Origin",origin);
      res.setHeader("Access-Control-Allow-Headers","Content-Type, X-Launch");
      res.setHeader("Access-Control-Allow-Methods","POST, OPTIONS");
      if(req.method==="OPTIONS")return finish(204);
      if(req.method!=="POST")return finish(405);
      const raw=req.headers["x-launch"];
      if(!raw||raw.length>8192||new URLSearchParams(raw).has("web"))return finish(403);
      const user=await authenticate(raw).catch(()=>null);
      if(!user?.id)return finish(403);
      const size=Number(req.headers["content-length"]);
      if(!(size>4&&size<=490000)||req.headers["content-type"]!=="image/jpeg")return finish(413);
      const r=rates.get(user.id);
      const rate=r&&r.until>now()?r:{count:0,until:now()+60000};
      if(rate.count>=20||used>=2000)return finish(429);
      rates.set(user.id,rate);rate.count++;
      used++;
      let saved=false;
      try{
        const bytes=await body(req);
        if(bytes.length!==size||bytes.readUIntBE(0,3)!==0xffd8ff||bytes.readUInt16BE(size-2)!==0xffd9)return finish(415);
        const id=randomUUID();
        await mkdir(dir,{recursive:true,mode:0o700});
        await writeFile(join(dir,id+".jpg"),bytes,{flag:"wx",mode:0o600});
        saved=true;
        setTimeout(()=>{used--},ttl).unref();
        return finish(201,id);
      }finally{if(!saved)used--}
    }
    const name=req.url.slice("/recap/".length);
    if(!imageName.test(name)||!["GET","HEAD"].includes(req.method))return finish(404);
    const path=join(dir,name);
    const info=await stat(path).catch(()=>null);
    if(!info||info.mtimeMs+ttl<=now())return finish(404);
    res.setHeader("Content-Type","image/jpeg");
    res.setHeader("Content-Length",info.size);
    return finish(200,req.method==="HEAD"?undefined:await readFile(path));
  };
}
