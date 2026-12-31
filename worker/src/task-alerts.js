// Personal notifications use the existing minute tick and Telegram transport.
// The pilot is independent of class subscriptions, term dates and group chats.
import {ensureEvents,leads,onDate,validEvent} from "./planner.js";
import {clockMinutes,displayDay,moveDay} from "./study-time.js";

const DEFAULT_LEAD=15;
export function taskPilot(env,uid) {
  return Number.isSafeInteger(uid) && uid>0 && String(uid)===String(env.OWNER_ID);
}
export async function ensureAlerts(db) {
  await ensureEvents(db);
  await db.prepare("CREATE TABLE IF NOT EXISTS bot_task_settings(uid INTEGER PRIMARY KEY, lead INTEGER NOT NULL)").run();
}
export async function taskLead(db,uid) {
  await ensureAlerts(db);
  const row=await db.prepare("SELECT lead FROM bot_task_settings WHERE uid=?").bind(uid).first();
  return row ? (leads.includes(row.lead)?row.lead:0) : DEFAULT_LEAD;
}
export async function setTaskLead(db,uid,lead) {
  if(lead!==0&&!leads.includes(lead))return false;
  await ensureAlerts(db);
  await db.prepare("INSERT INTO bot_task_settings(uid,lead) VALUES (?,?) ON CONFLICT(uid) DO UPDATE SET lead=excluded.lead")
    .bind(uid,lead).run();
  return true;
}
const preference="COALESCE((SELECT lead FROM bot_task_settings s WHERE s.uid=b.uid),"+DEFAULT_LEAD+")";
const timezone="COALESCE((SELECT shift FROM reminders r WHERE r.tg_id=b.uid),0)";

function remaining(now,day,start) {
  const offset=day===now.day ? 0 : day===moveDay(now.day,1) ? 1440 : -1440;
  return offset+clockMinutes(start)-now.minutes;
}

export async function dueTasks(env,clock,escape) {
  const uid=Number(env.OWNER_ID);
  if(!taskPilot(env,uid))return [];
  const db=env.STATS;
  await ensureAlerts(db);
  // One primary-key lookup for the pilot. No scan across student records.
  const row=await db.prepare("SELECT b.rev,b.items,"+preference+" AS lead,"+timezone+" AS shift FROM bot_events b WHERE uid=?")
    .bind(uid).first();
  if(!row||!leads.includes(row.lead))return [];
  const items=JSON.parse(row.items).filter(e=>validEvent(e)&&typeof e.id==="string"&&e.id.startsWith("bot-"));
  const now=clock(row.shift);
  const days=[now.day];
  if(now.minutes>=1380)days.push(moveDay(now.day,1));
  const result=[];
  for(const day of days){
    for(const e of onDate(items,day)){
      const before=e.remind??row.lead;
      const left=remaining(now,day,e.start);
      if(!leads.includes(before)||left<=0||left>before)continue;
      const key=day+"|own|"+e.id+"|"+e.start;
      result.push({
        tg_id:uid,key,shift:row.shift,
        task:{day,start:e.start,rev:row.rev,lead:row.lead,before},
        text:[
          "🔔 <b>"+escape(e.title)+"</b>",
          (day===now.day?"Сегодня":"Завтра")+", "+displayDay(day)+" · "+e.start+"–"+e.end+(e.overnight?" (+1 день)":""),
          ...(e.place?["📍 "+escape(e.place)]:[]),
          "","— Команда :Расписания"
        ].join("\n")
      });
    }
  }
  if(!result.length)return [];
  const {results:sent}=await db.prepare("SELECT key FROM reminder_sent WHERE tg_id=? AND key>=? AND key<?")
    .bind(uid,now.day,moveDay(now.day,2)).all();
  const seen=new Set(sent.map(s=>s.key));
  return result.filter(x=>!seen.has(x.key));
}

// Check time again after any queueing, then atomically validate the exact task
// list, current settings and campus clock. Deletions and moves invalidate it.
export function taskClaim(env,item,clock) {
  if(!taskPilot(env,item.tg_id))return null;
  const {day,start,rev,lead,before}=item.task;
  const left=remaining(clock(item.shift),day,start);
  if(left<=0||left>before)return null;
  return env.STATS.prepare("INSERT OR IGNORE INTO reminder_sent(tg_id,key) "+
    "SELECT b.uid,? FROM bot_events b WHERE b.uid=? AND b.rev=? AND "+preference+"=? AND "+timezone+"=?")
    .bind(item.key,item.tg_id,rev,lead,item.shift);
}
