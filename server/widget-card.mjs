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
  const form=new FormData();
  form.set("chat_id",String(id));
  form.set("photo",new Blob([png],{type:"image/png"}),"day.png");
  form.set("reply_markup",JSON.stringify({inline_keyboard:[buttons]}));
  if(messageId){
    form.set("message_id",String(messageId));
    form.set("media",JSON.stringify({type:"photo",media:"attach://photo"}));
  }
  const action=messageId?"editMessageMedia":"sendPhoto";
  const res=await fetch("https://api.telegram.org/bot"+env.BOT_TOKEN+"/"+action,
    {method:"POST",body:form,signal:AbortSignal.timeout(30000)});
  return res.json().catch(()=>({ok:false,description:"photo HTTP "+res.status}));
}
