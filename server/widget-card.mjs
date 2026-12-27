import {randomUUID} from "node:crypto";
const pending=new Map();
export function serveCard(req,res){
  const png=pending.get(req.url);
  if(!png || !["GET","HEAD"].includes(req.method))return false;
  res.writeHead(200,{"Content-Type":"image/png","Content-Length":png.length,"Cache-Control":"private, no-store"});
  res.end(req.method==="HEAD"?undefined:png);
  return true;
}
import {execFile} from "node:child_process";
import {fileURLToPath} from "node:url";

const renderer=fileURLToPath(new URL("./telegram-card.py",import.meta.url));
let active=0;
function render(data){
  return new Promise((resolve,reject)=>{
    const child=execFile("/usr/bin/python3",[renderer],{timeout:5000,encoding:"buffer",maxBuffer:2000000},
      (err,out)=>err?reject(err):resolve(out));
    child.stdin.on("error",reject);
    child.stdin.end(JSON.stringify(data));
  });
}
export async function sendCard(env,id,data,messageId){
  if(active>=3)return null;
  active++;
  let png;
  try{png=await render(data)}catch(err){
    return {ok:false,description:"render "+(err.code||err.name)+" "+String(err.message).split("\n").filter(Boolean).at(-1).slice(0,120)};
  }finally{active--}
  const move=n=>new Date(Date.parse(data.d)+86400000*n).toISOString().slice(0,10);
  const buttons=[["‹",move(-1)],["Сегодня","today"],["›",move(1)]]
    .map(([text,d])=>({text,callback_data:"wc:"+d}));
  const action=messageId?"editMessageMedia":"sendPhoto";
  const method="https://api.telegram.org/bot"+env.BOT_TOKEN+"/"+action;
  // Telegram fetches the image over HTTPS. No personal data in filenames or on disk.
  if(pending.size<64){
    const path="/day-image/"+randomUUID()+".png";
    const url="https://api.bodryash.ru"+path;
    pending.set(path,png);
    try{
      const payload={chat_id:id,reply_markup:{inline_keyboard:[buttons]},...(messageId?
        {message_id:messageId,media:{type:"photo",media:url}}:{photo:url})};
      const response=await fetch(method,{method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify(payload),signal:AbortSignal.timeout(20000)});
      const result=await response.json();
      if(result.ok||result.error_code!==400||!/content|url|http|image|photo/i.test(result.description||""))return result;
    }finally{pending.delete(path)}
  }
  const form=new FormData();
  form.set("chat_id",String(id));
  form.set("photo",new Blob([png],{type:"image/png"}),"day.png");
  form.set("reply_markup",JSON.stringify({inline_keyboard:[buttons]}));
  if(messageId){
    form.set("message_id",String(messageId));
    form.set("media",JSON.stringify({type:"photo",media:"attach://photo"}));
  }
  const res=await fetch(method,
    {method:"POST",body:form,signal:AbortSignal.timeout(30000)});
  return res.json().catch(()=>({ok:false,description:"photo HTTP "+res.status}));
}
