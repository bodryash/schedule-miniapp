const origin="https://beta.bodryash.ru";
const cors={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"Content-Type, X-Launch","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store"};
async function owner(raw,env){
  if(!raw||raw.length>8192||!env.BOT_ID||!env.OWNER_ID)return false;
  const fields=new URLSearchParams(raw);
  const age=Date.now()/1000-Number(fields.get("auth_date"));
  if(!(age>=-30&&age<43200)||String(JSON.parse(fields.get("user"))?.id)!==env.OWNER_ID)return false;
  const sig=fields.get("signature").replace(/-/g,"+").replace(/_/g,"/");
  fields.delete("signature");fields.delete("hash");fields.sort();
  const body=env.BOT_ID+":WebAppData\n"+Array.from(fields,([k,v])=>k+"="+v).join("\n");
  const bytes=Uint8Array.from("e7bf03a2fa4602af4580703d88dda5bb59f32ed8b02a56c187fe7d34caed242d".match(/../g),x=>parseInt(x,16));
  const key=await crypto.subtle.importKey("raw",bytes,"Ed25519",false,["verify"]);
  return crypto.subtle.verify("Ed25519",key,Uint8Array.from(atob(sig),s=>s.charCodeAt(0)),new TextEncoder().encode(body));
}
export class RecapImage {
  constructor(ctx){this.storage=ctx.storage}
  async fetch(req){
    if(req.method==="POST"){
      const expires=Date.now()+600000;
      await this.storage.setAlarm(expires);
      await this.storage.put({expires,image:await req.arrayBuffer()});
      return new Response(null,{status:201});
    }
    if(!(await this.storage.get("expires")>Date.now()))return new Response(null,{status:404});
    return new Response(req.method==="HEAD"?null:await this.storage.get("image"),{headers:{"Content-Type":"image/jpeg","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
  }
  async alarm(){await this.storage.deleteAll()}
}
export default {
  async fetch(req,env){
    const url=new URL(req.url);
    if(!url.pathname.startsWith("/recap/")){url.hostname="beta.bodryash.ru";return Response.redirect(url.href,302)}
    const reply=(status,body=null)=>new Response(body,{status,headers:cors});
    if(req.method==="OPTIONS")return reply(204);
    const stub=id=>env.RECAP.get(env.RECAP.idFromName(id));
    if(req.method==="POST"&&url.pathname==="/recap/image"){
      if(req.headers.get("origin")!==origin||!await owner(req.headers.get("x-launch"),env).catch(()=>false))return reply(403);
      if(req.headers.get("content-type")!=="image/jpeg"||!(Number(req.headers.get("content-length"))>0&&Number(req.headers.get("content-length"))<=900000))return reply(413);
      const buf=new Uint8Array(await req.arrayBuffer());
      if(buf[0]!==255||buf[1]!==216||buf[2]!==255||buf.at(-2)!==255||buf.at(-1)!==217)return reply(415);
      const id=crypto.randomUUID();
      const saved=await stub(id).fetch("https://storage/image",{method:"POST",body:buf});
      return saved.ok?reply(201,id):reply(503);
    }
    const match=url.pathname.match(/^\/recap\/([0-9a-f-]{36})\.jpg$/);
    if(match&&["GET","HEAD"].includes(req.method))return stub(match[1]).fetch("https://storage/image",{method:req.method});
    return reply(404);
  }
};
