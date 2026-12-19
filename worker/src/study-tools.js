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
export function windowFor(period, items) {
  if(!Object.hasOwn(periods,period)) return "";
  const [from,to]=periods[period];
  const busy=items.map(e=>[minutes(e.start),minutes(e.end)]);
  if(busy.some(([a,b])=>!(b>a))) return "";
  for(let t=from;t+45<=to;t+=15){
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
  const mine=events?JSON.parse(events.items).filter(e=>e.date===day).sort((a,b)=>a.start.localeCompare(b.start)):[];
  for(const item of mine.slice(0,3)) notes.push("• "+item.start+" "+escape(item.title));
  const pref=await db.prepare("SELECT period FROM study_preferences WHERE uid=?").bind(uid).first().catch(()=>null);
  const slot=windowFor(pref?.period,[...lessons,...mine]);
  if(slot) notes.push("✦ Можно позаниматься "+slot+". Учёл пары и дела из бота. Проверь личный календарь.");
  return notes.length?["",...notes]:[];
}
