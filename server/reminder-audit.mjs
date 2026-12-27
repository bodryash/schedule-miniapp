import {calendarFor,filterPlan,readEvents} from "../worker/src/reminder-calendar.js";
import {teachingDay} from "../worker/src/academic-period.js";
import {setImmediate as yieldToBot} from "node:timers/promises";

// Private operational check. Counts only. No Telegram calls, sent marks,
// scheduling, plan writes or personal data in the response.
export async function reminderAudit(db, now=Date.now()) {
  const report={days:14,subscribers:0,planned:0,checked:0,excluded:0,affected:0,
    kept:0,datedOutside:0,unavailable:0,byDate:{}};
  const people=db.prepare(`SELECT tg_id,grp,shift FROM reminders
    WHERE tg_id>? AND grp!='' AND grp!='planner' AND (morning=1 OR before>0 OR wake>0)
    ORDER BY tg_id LIMIT 150`);
  const plan=db.prepare(`SELECT day,start,end,subject,room FROM reminder_plan
    WHERE tg_id=? AND day>=? AND day<? ORDER BY day,start`);
  const sessions=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='study_session'").get()?
    db.prepare("SELECT events FROM study_session WHERE uid=? AND grp=?"):null;
  const iso=ms=>new Date(ms).toISOString().slice(0,10);
  let cursor=0;
  for (;;) {
    const users=people.all(cursor);
    if (!users.length) break;
    for (const user of users) {
      cursor=user.tg_id;
      report.subscribers++;
      const local=now+(3+user.shift)*3600000;
      const items=plan.all(cursor,iso(local),iso(local+report.days*86400000));
      if (!items.length) continue;
      report.planned++;
      const calendar=await calendarFor(user.grp);
      if (!calendar) { report.unavailable++; continue; }
      const events=sessions?.get(cursor,user.grp)?.events;
      let skip=0;
      for (const day of new Set(items.map(p=>p.day))) {
        const dayRows=items.filter(p=>p.day===day);
        const kept=filterPlan(calendar,user.grp,day,dayRows,readEvents(events,day));
        const removed=dayRows.length-kept.length;
        report.checked+=dayRows.length;
        report.kept+=kept.length;
        if (!teachingDay(calendar.period,day)) report.datedOutside+=kept.length;
        report.excluded+=removed;
        if (removed) report.byDate[day]=(report.byDate[day]||0)+removed;
        skip+=removed;
      }
      if (skip) report.affected++;
    }
    await yieldToBot();
  }
  return report;
}
