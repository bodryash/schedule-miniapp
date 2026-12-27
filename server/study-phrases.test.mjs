// Fixed fixtures only. No production database, Telegram token or repository access.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {openDatabase} from "./d1.mjs";
import {events,writeEvents} from "../worker/src/planner.js";
import {saveSession} from "../worker/src/study-tools.js";

globalThis.SCHEDULE_OWN_SERVER=true;
const {handleStudyChat}=await import("../worker/src/index.js");
const db=openDatabase(":memory:");
db.raw.exec(readFileSync(new URL("../worker/schema.sql",import.meta.url),"utf8"));
db.raw.exec("INSERT INTO users(id,name,username) VALUES(123456,'Студент','demotest'); INSERT INTO people(uid,first,last,tg_id,grp) VALUES('fixture','x','x',123456,'321гид'); CREATE TABLE bot_chats(chat_id TEXT,title TEXT,seen TEXT); INSERT INTO bot_chats VALUES('-456','Гидычи',''); INSERT INTO reminders(tg_id,grp,updated) VALUES(999999,'101','now')");
const env={OWNER_ID:999999,STATS:db,BOT_TOKEN:"0:test",STUDY_AI_KEY:'mock'};
const day=n=>new Date(Date.now()+10800000+n*86400000).toISOString().slice(0,10);
const lessons=[["09:00","10:30","История","440"],["12:00","13:30","Математика","441"]].map(([start,end,subject,room],i)=>({start,end,subject,room,teacher:i?"Иванов":"Петрова",group:"101",slot:i+1,dates:[day(1)]}));
const schedule={lessons,bells:lessons.map(({slot:n,start,end})=>({n,start,end})),weeks:[]};
const files={"data/tenants.json":[{id:"msu-fgp",university:"МГУ",short:"ФГП",path:""}],"data/groups.json":[{id:"321гид",course:3,level:"бакалавриат"}],"data/schedule.json":schedule};
globalThis.SCHEDULE_READ_DATA=p=>files[p];
await saveSession(db,999999,"101",[{day:day(4),kind:"exam",subject:"Право",start:"12:00",room:"109"},{day:day(3),kind:"credit",subject:"История"}]);
let sent=[];
globalThis.fetch=async(url,opt={})=>{
 if(url==="https://foundation-models.api.cloud.ru/v1/chat/completions")return Response.json({choices:[{message:{content:'{"text":"Завтра зачёт в 9 утра"}'}}]});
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
await events(db,999999);
for(const [i,text] of cases.entries()){
 if(i===29)await writeEvents(db,999999,0,[{id:"test",date:day(1),title:"тренировка",start:"18:00",end:"19:00",place:"",kind:"sport",color:"#ffffff"}]);
 if([24,29,30,31,33].includes(i))continue; // planner model tested separately
 sent=[];
 const m={from:{id:999999},chat:{id:999999,type:"private"},text,message_id:i+1};
 assert.ok(await handleStudyChat(env,m),text);
 assert.equal(sent.length,1,text);
 const [[id,answer,buttons]]=sent;
 assert.equal(id,999999,text);
 const expected=[
 /Закрыть доступ/,/Вернуть доступ/,/Гидычи.*завтра встреча/s,/личные сообщения.*пара в 9/s,/Тема · океан/,
 /ФГП, 3 курс.*Завтра зачёт в 9 утра/s,/ВСЕМ/,/Закрыть доступ/,/Вернуть доступ/,/Твой аккаунт/,/Гидычи/,/личные сообщения/,
 /расписанию — 2/,/Петрова/,/441/,/История/,/441/,/440 · занята/,/10:30–12:00/,/Всего пар|занятий по этому запросу нет/,
 /Право/,/История/,/13:30/,/09:00/,null,/Ничего не менял/,/ФГП, 3 курс/,/снять/,/дедлайнов/,null,null,null,/тренировка/,null,/Встреча в 10:00/,/Укажи получателя/,/расписанию — 2/,/440/
 ];
 assert.match(answer,expected[i],text);
 if(i<12||[26,27,34].includes(i)){
   assert.match(buttons[0],/Подтвердить|Отправить \(1\)/,text);
   assert.equal(buttons[1],"Отмена",text);
 }else assert.ok(!buttons,text);
}
db.raw.close();
