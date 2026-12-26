// Fixed fixtures only. No production database, Telegram token or repository access.
import {parentPort,workerData} from "node:worker_threads";
import {readFileSync} from "node:fs";
import {openDatabase} from "./d1.mjs";
import {writeEvents} from "../worker/src/planner.js";
import {saveSession} from "../worker/src/study-tools.js";
import {interpretOwner} from "../worker/src/owner-actions.js";
globalThis.SCHEDULE_OWN_SERVER=true;
const {handleStudyChat,studyRoute}=await import("../worker/src/index.js");
const db=openDatabase(":memory:");
db.raw.exec(readFileSync(new URL("../worker/schema.sql",import.meta.url),"utf8"));
db.raw.exec("INSERT INTO users(id,name,username) VALUES(123456,'Студент','demotest'); INSERT INTO people(uid,first,last,tg_id,grp) VALUES('fixture','x','x',123456,'321гид'); CREATE TABLE bot_chats(chat_id TEXT,title TEXT,seen TEXT); INSERT INTO bot_chats VALUES('-456','Гидычи',''); INSERT INTO reminders(tg_id,grp,updated) VALUES(999999,'101','now')");
const env={OWNER_ID:999999,STATS:db,BOT_TOKEN:"0:test",STUDY_AI_KEY:workerData.key};
const day=n=>new Date(Date.now()+10800000+n*86400000).toISOString().slice(0,10);
const lessons=[["09:00","10:30","История","440"],["12:00","13:30","Математика","441"]].map(([start,end,subject,room],i)=>({start,end,subject,room,teacher:i?"Иванов":"Петрова",group:"101",slot:i+1,dates:[day(1)]}));
const schedule={lessons,bells:lessons.map(({slot:n,start,end})=>({n,start,end})),weeks:[]};
const files={"data/tenants.json":[{id:"msu-fgp",university:"МГУ",short:"ФГП",path:""}],"data/groups.json":[{id:"321гид",course:3,level:"бакалавриат"}],"data/schedule.json":schedule};
globalThis.SCHEDULE_READ_DATA=p=>files[p];
await saveSession(db,999999,"101",[{day:day(4),kind:"exam",subject:"Право",start:"12:00",room:"109"},{day:day(3),kind:"credit",subject:"История"}]);
let sent=[],model=[],last=0;
const request=globalThis.fetch;
globalThis.fetch=async(url,opt={})=>{
 if(url==="https://foundation-models.api.cloud.ru/v1/chat/completions"){
   if(workerData.offline)return Response.json({}, {status:503});
   await new Promise(r=>setTimeout(r,Math.max(0,last+3200-Date.now())));
   last=Date.now();
   const r=await request(url,opt);
   model.push([r.status,(await r.clone().json().catch(()=>null))?.choices?.[0]?.message?.content?.slice(0,220)]);
   return r;
 }
 if(url.includes("/data/"))return Response.json(files["data/"+url.split("/data/").at(-1)]||[]);
 if(!url.startsWith("https://api.telegram.org/bot0:test/"))throw Error("isolated");
 const p=JSON.parse(opt.body);
 if(url.endsWith("/getChat"))return Response.json({ok:true,result:p.chat_id<0?{id:-456,type:"supergroup",title:"Гидычи"}:{id:123456,type:"private",username:"demotest"}});
 if(url.endsWith("/sendMessage"))sent.push([p.chat_id,p.text?.slice(0,240),p.reply_markup?.inline_keyboard?.flat().map(x=>x.text)]);
 return Response.json({ok:true,result:{date:1,message_id:1}});
};
const cases=[
 "Закрой доступ @demotest","Верни доступ @demotest","Передай в чат Гидычи завтра встреча","Черкани @demotest в личку, что пара в 9","Хочу тему океан для @demotest",
 "Разошли ФГП 3 курсу Завтра зачёт в 9 утра","Разошли всем: Завтра встреча","Забань @demotest","Сними бан с @demotest","Поставь мне тему океан","Напиши в группу Гидычи: Завтра встреча","Напиши в лс @demotest: Пара в 9",
 "Сколько завтра пар?","Кто завтра ведёт историю?","Где завтра математика?","Когда следующая пара?","Какие аудитории свободны завтра в 09:30?","Завтра на первой паре 440 свободна?","Есть ли завтра окно?","Какая нагрузка на следующей неделе?","Когда последний экзамен?","А зачёт?","Когда я завтра освобожусь?","Во сколько мне завтра к универу?","Добавь тренировку завтра в 18:00","Не бань @demotest","Сделай рассылку для третьего курса ФГП: Завтра зачёт","Сбрось тему @demotest","Когда у меня ближайший дедлайн?","Перенеси тренировку с завтра 18:00 на 19:00","Удали тренировку завтра в 18:00","Переименуй тренировку завтра в 18:00 в бассейн","Мои дела","Добавь тренировку завтра с 18:00 до 19:00","Передай в чат Гидычи: Встреча в 10:00","Забань @demotest и @testtwo","Сколько пар завтра?","Завтра где можно посидеть в 12:00?"];
for(const [i,text] of cases.entries()){
 if(i===29)await writeEvents(db,999999,0,[{id:"test",date:day(1),title:"тренировка",start:"18:00",end:"19:00",place:"",kind:"sport",color:"#ffffff"}]);
 sent=[];model=[];
 let error;
 try{
  const m={from:{id:999999},chat:{id:999999,type:"private"},text,message_id:i+1};
  const handled=await handleStudyChat(env,m);
  if(handled)for(let n=0;n<170&&!sent.length;n++)await new Promise(r=>setTimeout(r,100));
  if(!model.length&&!workerData.offline&&[0,2,8,13,17,20,21,22,23,26].includes(i)){
    if(i<12||[25,26,27].includes(i))await interpretOwner(text,{океан:"ocean"},workerData.key,fetch,true);
    else await studyRoute(env,text,Date.now()+4000,false,[],true);
  }
 }catch(e){error=e.name}
 parentPort.postMessage({i,text,sent,model,error});
}
db.raw.close();
