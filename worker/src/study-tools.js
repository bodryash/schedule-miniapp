import {onDate,occupied} from "./planner.js";
import {studyDay,dateError} from "./study-time.js";
export const DAY_LIMIT = 30;

export function groupQuestion(m, token) {
  if (!["group","supergroup"].includes(m.chat.type) || m.sender_chat || !m.text) return null;
  const text = m.text.trim();
  const reply = m.reply_to_message?.from;
  const directed = /^\/ai(?:@FGPshedulebot)?(?=\s|$)/i;
  const mention = /(^|[\s,])@FGPshedulebot(?=[\s,.:!?]|$)/i;
  if (text.startsWith("/") && !directed.test(text)) return null;
  if (!directed.test(text) && !mention.test(text) &&
      !(reply?.is_bot && String(reply.id) === String(token).split(":")[0])) return null;
  return text.replace(directed,"").replace(mention," ").replace(/^[\s,:]+/,"").trim();
}

const periods = {утром:[480,720],днём:[720,1080],вечером:[1080,1320]};
async function preferences(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS study_preferences(uid INTEGER PRIMARY KEY,period TEXT NOT NULL)").run();
}
export async function preference(db, uid, q) {
  const cmd=q.toLowerCase().replace(/[.!?]+$/,"").trim();
  if (!/^(запомни\b|запомни[ ,:]|забудь предпочтения$|мои предпочтения$|запомни$)/u.test(cmd)) return null;
  await preferences(db);
  if(cmd==="забудь предпочтения"){
    await db.prepare("DELETE FROM study_preferences WHERE uid=?").bind(uid).run();
    return "Удалил предпочтения.";
  }
  if(cmd==="мои предпочтения"){
    const row=await db.prepare("SELECT period FROM study_preferences WHERE uid=?").bind(uid).first();
    if(row) return "Удобнее заниматься "+row.period+". Чтобы убрать, напиши «Забудь предпочтения».";
  }
  const match=cmd.match(/^запомни[, :]+(?:(?:я |мне )?(?:предпочитаю |удобнее |люблю )?(?:учиться |заниматься )?)?(утром|дн[её]м|вечером)$/);
  if(!match) return "Можно сохранить время для учёбы. Напиши «Запомни, мне удобнее заниматься вечером», «утром» или «днём».";
  const period=match[1].replace("днем","днём");
  await db.prepare("INSERT INTO study_preferences VALUES (?,?) ON CONFLICT(uid) DO UPDATE SET period=excluded.period").bind(uid,period).run();
  return "Запомнил. В утренней сводке буду искать 45 минут для учёбы "+period+". Чтобы удалить, напиши «Забудь предпочтения».";
}

const minutes=t=>/^\d\d:\d\d$/.test(t)?Number(t.slice(0,2))*60+Number(t.slice(3)):NaN;
const clock=n=>[Math.floor(n/60),n%60].map(x=>String(x).padStart(2,"0")).join(":");
export function windowFor(period, items, notBefore=0) {
  if(!Object.hasOwn(periods,period)) return "";
  const [from,to]=periods[period];
  const busy=items.map(e=>[minutes(e.start),minutes(e.end)]);
  if(busy.some(([a,b])=>!(b>a))) return "";
  for(let t=Math.max(from,Math.ceil(notBefore/15)*15);t+45<=to;t+=15){
    if(!busy.some(([a,b])=>a<t+45&&t<b)) return clock(t)+"–"+clock(t+45);
  }
  return "";
}

export async function morningNotes(db,uid,grp,day,lessons,escape) {
  const notes=[];
  const tomorrow=new Date(Date.parse(day)+86400000).toISOString().slice(0,10);
  const due=await db.prepare("SELECT title,substr(due,1,10) AS d FROM deadlines WHERE grp=? AND substr(due,1,10) IN (?,?) ORDER BY due LIMIT 3")
    .bind(grp,day,tomorrow).all().catch(()=>({results:[]}));
  for(const item of due.results) notes.push("⏳ "+(item.d===day?"Сегодня":"Завтра")+" — "+escape(String(item.title).slice(0,75)));
  const events=await db.prepare("SELECT items FROM bot_events WHERE uid=?").bind(uid).first().catch(()=>null);
  const tasks=events?JSON.parse(events.items):[];
  const mine=onDate(tasks,day);
  for(const item of mine.slice(0,3)) notes.push("• "+item.start+" "+escape(item.title));
  const pref=await db.prepare("SELECT period FROM study_preferences WHERE uid=?").bind(uid).first().catch(()=>null);
  const slot=windowFor(pref?.period,[...lessons,...occupied(tasks,day)]);
  if(slot) notes.push("✦ Можно позаниматься "+slot+". Учёл пары и дела из бота. Проверь личный календарь.");
  return notes.length?["",...notes]:[];
}

// Keep the same filtered assessments as the student's session screen.
export function sessionRecords(rows){
  if(!Array.isArray(rows)||rows.length>300)return;
  const events=[];
  for(const e of rows){
    if(!e||!["exam","credit","consult","other"].includes(e.kind)||typeof e.subject!=="string"||
       !/^\d{4}-\d\d-\d\d$/.test(e.day)||!Number.isFinite(Date.parse(e.day)))return;
    const time=t=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t)?t:"";
    events.push({day:e.day,kind:e.kind,start:time(e.start),end:time(e.end),
      subject:e.subject.slice(0,170),room:String(e.room||"").slice(0,45)});
  }
  return events.sort((a,b)=>(a.day+a.start).localeCompare(b.day+b.start));
}
export async function sessionWrite(db,uid,grp,events){
  await db.prepare("CREATE TABLE IF NOT EXISTS study_session(uid INTEGER PRIMARY KEY,grp TEXT,updated INTEGER,events TEXT)").run();
  return db.prepare("INSERT OR REPLACE INTO study_session VALUES(?,?,?,?)")
    .bind(uid,grp,Date.now(),JSON.stringify(events));
}
export async function saveSession(db,uid,grp,rows){
  const events=sessionRecords(rows);
  if(events)await (await sessionWrite(db,uid,grp,events)).run();
}

export function wantsDates(q){
  return /экзам|зач[её]т|сесси|консультаци|дедлайн|срок сдачи|(?:last|next|first) exam/i.test(q)
    && !/подготов|готовиться|выуч|сдать|сдавать ли|объясни|напиши|присла|пришлю|загруз|подключ|добав|перенес|не вижу|не отображ|что такое|ошибк|материал|билет|вопросы к|помоги/i.test(q);
}

export async function datesReply(db,uid,input,clock){
  const q=input.toLowerCase();
  const r=await db.prepare("SELECT grp,shift FROM reminders WHERE tg_id=?").bind(uid).first().catch(()=>null);
  if(!r?.grp)return "Открой расписание в Telegram и выбери свою группу. Затем повтори вопрос.";
  const now=clock(r.shift||0);
  const last=/последн|конец|заканч|закончи|last exam/.test(q);
  const single=last||/ближайш|следующ|перв|когда|во сколько|next exam|first exam/.test(q);
  const fmt=d=>d.split("-").reverse().join(".");
  const on=studyDay(q,now.day);
  if(on===null)return dateError;
  if(!/экзам|зач[её]т|сесси|консультаци| exam/.test(q)&&/дедлайн|срок сдачи/.test(q)){
    const {results}=await db.prepare("SELECT title,due,every FROM deadlines WHERE grp=? AND (substr(due,1,10)>=? OR every='week')").bind(r.grp,now.day).all();
    const due=results.map(e=>{
      let d=e.due.slice(0,10);
      if(e.every==="week"&&d<now.day)d=new Date(Date.parse(d)+Math.ceil((Date.parse(now.day)-Date.parse(d))/604800000)*604800000).toISOString().slice(0,10);
      return {day:d,time:e.due.slice(11,16),title:e.title};
    }).filter(e=>!on||e.day===on).sort((a,b)=>(a.day+a.time).localeCompare(b.day+b.time));
    if(!due.length)return "На этот период у группы нет записанных дедлайнов.";
    return "Дедлайны группы\n"+(last?due.slice(-1):due.slice(0,single?1:8)).map(e=>fmt(e.day)+(e.time?" · "+e.time:"")+" · "+String(e.title).slice(0,120)).join("\n");
  }
  const row=await db.prepare("SELECT updated,events FROM study_session WHERE uid=? AND grp=?").bind(uid,r.grp).first().catch(()=>null);
  if(!row||Date.now()-row.updated>7*86400000)return "Нужен свежий личный график. Открой расписание в Telegram один раз, дождись загрузки и повтори вопрос.";
  const kind=/консультаци/.test(q)?"consult":/экзам| exam/.test(q)&&!/зач[её]т/.test(q)?"exam":/зач[её]т/.test(q)&&!/экзам/.test(q)?"credit":"";
  const names={exam:"Экзамен",credit:"Зачёт",consult:"Консультация",other:"Событие"};
  let all=JSON.parse(row.events).filter(e=>(!kind||e.kind===kind)&&(!on||e.day===on));
  const subject=q.match(/(?:экзамен[ауыеов]*|зач[её]т[ауыеов]*|консультаци[яию])\s+по\s+([^?!.]+)/)?.[1];
  if(subject){
    const words=subject.replace(/сегодня|послезавтра|завтра|у меня|будет|(?:в |на )?(?:понедельник|вторник|среду|четверг|пятницу|субботу|воскресенье)|\d+[.\d]*/g,"").trim().split(/\s+/).filter(w=>w.length>=2);
    all=all.filter(e=>words.every(w=>e.subject.toLowerCase().replaceAll("ё","е").includes(w.replaceAll("ё","е").slice(0,w.length>6?-2:w.length>=4?-1:w.length))));
  }
  if(!all.length)return "На этот период в расписании нет "+({exam:"экзаменов",credit:"зачётов",consult:"консультаций"}[kind]||"событий сессии")+".";
  const upcoming=all.filter(e=>e.day>now.day||(e.day===now.day&&(!e.end||e.end>now.hhmm)));
  const list=last||/прош[её]л|был|прошедш/.test(q)?all:upcoming;
  if(!list.length)return "Все события по этому запросу уже прошли.";
  if(/сколько/.test(q)&&!/во сколько|сколько д|сколько времени/.test(q))return "Количество событий по твоему запросу: "+list.length+".";
  const target=last?list.at(-1):list[0];
  const same=list.filter(e=>e.day===target.day);
  const show=single?(same.some(e=>!e.start)?same:[target]):list;
  const left=Math.round((Date.parse(target.day)-Date.parse(now.day))/86400000);
  const lead=single?(kind==="exam"||kind==="credit"?(last?"Последний ":"Ближайший ")+names[kind].toLowerCase():(last?"Последняя дата":"Ближайшая дата"))+(left<0?" · уже прошла":left===0?" · сегодня":left===1?" · завтра":" · через "+left+" д."):"Твой график";
  return lead+"\n"+show.slice(0,10).map(e=>(single&&show.length===1&&["exam","credit"].includes(kind)?"":names[e.kind]+" · ")+fmt(e.day)+" · "+(e.start||"время пока неизвестно")+"\n"+e.subject+(e.room?" · ауд. "+e.room:"")).join("\n\n")+(show.length>10?"\nПоказаны первые 10 из "+show.length:"");
}
