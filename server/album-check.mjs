import {workerData,parentPort} from "node:worker_threads";
import {readFileSync} from "node:fs";
import {openDatabase} from "./d1.mjs";
import {beginIntake,preview,useDraftStore} from "./study-intake.mjs";

const {uid,owner,paths,groups,profile}=workerData;
const db=openDatabase(":memory:");
db.raw.exec(readFileSync(new URL("../worker/schema.sql",import.meta.url),"utf8"));
useDraftStore(db.raw);
groups.forEach((group,i)=>db.raw.prepare("INSERT INTO shares(code,owner,prefs,created) VALUES(?,?,?,?)")
  .run(String(i),uid,JSON.stringify({group}),new Date(Date.now()-i).toISOString()));
globalThis.SCHEDULE_OWN_SERVER=true;
globalThis.SCHEDULE_READ_DATA=path=>{
  if(!/^data\/(tenants|[\w-]+\/(groups|schedule|meta))\.json$/.test(path))return null;
  try{return JSON.parse(readFileSync(new URL("../docs/"+path,import.meta.url),"utf8"))}catch{return null}
};
globalThis.fetch=async()=>Response.json({ok:true,result:{}});
globalThis.SCHEDULE_SAVE_NOTE=async()=>{};
const {default:worker}=await import("../worker/src/index.js");
const env={BOT_TOKEN:"777:test",OWNER_ID:owner,STATS:db,WEBHOOK_SECRET:"fake",STATS_SALT:"test"};
const seen=new Set(),events=[];
const started=Date.now();
const callbacks=new Map(),vision=[];
globalThis.SCHEDULE_VISION=(uid,path)=>new Promise(resolve=>{
  const photo=paths.indexOf(path);
  callbacks.set(photo,resolve);
  parentPort.postMessage({photo});
});
parentPort.on("message",({i,card})=>{
  vision[i]=card?.rows.length||0;
  callbacks.get(i)?.(card);
  callbacks.delete(i);
});
let approval;
function report(){
  parentPort.postMessage({vision,files:seen.size,elapsed:Date.now()-started,events,approval});
}
setTimeout(report,68000);
async function send(id,text,key){
  events.push([String(id)===String(owner)?"owner":"sender",text.slice(0,130)]);
  if(!key&&events.length>=2&&!approval&&events.some(([who])=>who==="sender"))setImmediate(report);
  if(String(id)===String(owner)&&key){
    const draft=JSON.parse(db.raw.prepare("SELECT payload FROM intake_drafts WHERE id=?").get(key).payload);
    approval={key,text,until:draft.until,existing:!!draft.existing};
    setImmediate(report);
  }
}
globalThis.SCHEDULE_SAVE_FILE=async(doc,from,caption)=>{
  if(!doc.directSubmission||from.id!==uid)throw Error("unexpected upload");
  const path=paths[Number(doc.file_id)];
  seen.add(path);
  return preview(uid,caption||"",path,readFileSync(path),send,owner,null,beginIntake(uid,caption,doc.media_group_id));
};
for(const [i,path] of paths.entries()){
  const message={message_id:i+1,date:Math.floor(Date.now()/1000),from:{id:uid,first_name:profile?.name||"Тест",username:profile?.username},chat:{id:uid,type:"private"},
    media_group_id:String(started),photo:[{file_id:String(i),file_unique_id:"test"+i,file_size:readFileSync(path).length,width:1000,height:2000}]};
  const res=await worker.fetch(new Request("https://test.local/",{method:"POST",headers:{"X-Telegram-Bot-Api-Secret-Token":"fake"},body:JSON.stringify({update_id:i+1,message})}),env);
  if(!res.ok)throw Error("webhook failed");
}
