import {studyDay,dateError} from "./study-time.js";
import {addDays,iso,lessonsOn} from "./inline.js";
import {shownSubject} from "./subjects.js";

const words=s=>s.toLowerCase().replaceAll("ё","е").match(/[\p{L}\d]+/gu)||[];
const stems=s=>words(s).filter(x=>x.length>=4).map(x=>x.replace(/(?:ому|ого|ему|ыми|иях|ую|ый|ий|ая|ой|ые|ие|ом|ам|ов|я|а|у|и|е|ю)$/,""));
const fmt=d=>d.slice(8)+"."+d.slice(5,7);
export async function rangeQuestion(q,now,getDay,getFile){
  if(q.length>220||/экзам|зач[её]т|сесси|дедлайн|добав|измени|запиш|отмен[ия]|помоги|рассыл|аудитор.*свобод/i.test(q))return;
  const week=/недел/i.test(q)&&/пар(?:ы|\s|$|\?)|заняти|расписани|учусь|выходн|свободн|нагруз|дней|дни/i.test(q);
  const teacher=/кто (?:(?:у меня|сегодня|завтра|послезавтра) )*(?:вед[её]т|препода|читает)|какой препод|кто препод/i.test(q);
  const next=/следующ.*(?:пара|занятие)|когда (?:мне |у меня )?(?:снова |опять )?на (?:уч[её]бу|пары)/i.test(q);
  const looking=teacher||/^(?:а )?(?:когда|где|во сколько|в какой аудитор|в каком кабинет)/i.test(q);
  if(!week&&!next&&!looking)return;
  const anchor=new Date(now.day+"T00:00:00Z");
  const requested=studyDay(q,now.day);
  if(requested===null)return dateError;
  const explicit=requested?new Date(requested+"T00:00:00Z"):null;
  const terms=stems(q).filter(x=>!/^(когда|сколько|будет|ближайш|следующ|сегодня|завтра|послезавтра|аудитор|кабинет|пар$|занят|како|ведет|препод|читает|меня|перв|последн|нашей|групп|расписан|учеб|снова|опять|недел)/.test(x));
  if(!week&&!next&&!terms.length&&!teacher)return;
  const offset=/следующ|будущ/i.test(q)?7:/прошл/i.test(q)?-7:0;
  const start=week?addDays(anchor,1-(anchor.getUTCDay()||7)+offset):explicit||anchor;
  const size=week?7:explicit||teacher&&!terms.length?1:14;
  const data=await getFile();
  if(!data)return;
  const {schedule,raw,tenantId}=data;
  const groupLessons=schedule.lessons.filter(l=>l.group===raw);
  if(!groupLessons.length)return;
  const file={...schedule,lessons:groupLessons,group:{id:tenantId+"/"+raw}};
  if(tenantId==="msu-fgp")file.group.id=raw;
  const subjectMatch=name=>terms.some(t=>t.length>=3&&stems(name).some(s=>s===t||t.length>=5&&s.startsWith(t)));
  const filtered=terms.length&&groupLessons.some(l=>subjectMatch(shownSubject(l,tenantId)));
  if(!week&&!next&&!filtered&&(!teacher||terms.length))return;
  const lines=[],free=[];
  let total=0;
  for(let i=0;i<size;i++){
    const date=addDays(start,i),day=iso(date);
    const v=await getDay(day);
    if(v.e)return "Сначала выбери группу в приложении.";
    const rows=v.l.filter(r=>r[4]!==1&&(!filtered||subjectMatch(r[2]))&&
      (week||explicit||teacher||day!==now.day||r[0]>now.hhmm));
    if(!rows.length){free.push(fmt(day));continue}
    const slots=[...new Set(rows.map(r=>r[0]))];
    total+=slots.length;
    if(week&&!teacher&&!filtered){
      lines.push(fmt(day)+" · "+ "пар — "+slots.length+" · "+slots[0]+"–"+(rows.at(-1)[1]||"?"));
      continue;
    }
    const actual=lessonsOn(file,date).buckets.flat();
    const changes=teacher&&data.teacherChanges?await data.teacherChanges(day):[];
    for(const [time,end,name,room] of rows){
      if(next&&!week&&rows[0][0]!==time)break;
      const matches=actual.filter(l=>shownSubject(l,tenantId)===name&&(l.start||file.bells?.find(b=>b.n===l.slot)?.start)===time);
      const names=[...new Set(matches.map(l=>changes.find(c=>c.slots.split(",").map(Number).includes(l.slot)&&(!c.from_teacher||l.teacher?.includes(c.from_teacher)))?.teacher||l.teacher).filter(Boolean))];
      const who=teacher?(names.length===1?names[0]:"преподавателя нужно уточнить"):"";
      lines.push([fmt(day)+" · "+time,name,room?"ауд. "+room:"",who].filter(Boolean).join(" · "));
    }
    if(!week)break;
  }
  const period=fmt(iso(start))+(size>1?"–"+fmt(iso(addDays(start,size-1))):"");
  if(!lines.length)return period+" · В доступном расписании занятий по этому запросу нет.";
  if(week)lines.unshift(period+" · "+raw+" · Всего пар по расписанию — "+total);
  if(week&&!filtered&&free.length)lines.push("Без пар в расписании · "+free.join(", "));
  return lines.join("\n");
}
