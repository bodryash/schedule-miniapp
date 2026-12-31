import {iso,loadJson,lessonsOn,DEFAULT_TENANT,today} from "./inline.js";
import {studyDay,dateError,clockMinutes} from "./study-time.js";
const read=path=>globalThis.SCHEDULE_READ_DATA?.("data/"+path)||loadJson(path);
const minutes=clockMinutes;
export async function roomQuestion(db,input,id,groupOfUser,clock){
  const q=input.toLowerCase().replace(/ё/g,"е");
  const number=q.match(/(?:^|\s)([а-яa-z]?\d{3}[а-яa-z]?)(?=\s|[?,.!]|$)/)?.[1];
  if(!(/свобод|занят[аыо]?($|[ ?,.])|пуст/.test(q)&&(number||/ауд|кабинет|комнат/.test(q)))&&!/где (можно )?посидеть/.test(q))return;
  const tenants=await read("tenants.json");
  const words=q.split(/[^\p{L}\d-]+/u);
  const candidates=tenants.filter(t=>[t.short,t.id].some(n=>n&&words.includes(n.toLowerCase())));
  let t=candidates[0];
  if(!t&&id){
    const g=(await db.prepare("SELECT grp FROM reminders WHERE tg_id=?").bind(id).first())?.grp||await groupOfUser({STATS:db},id);
    if(g)t=tenants.find(a=>a.id===(g.includes("/")?g.split("/")[0]:DEFAULT_TENANT));
  }
  if(!t||candidates.length>1)return "Укажи факультет. Например «Какие аудитории свободны на ФГП завтра на 3 паре?»";
  const now=clock(t.shift??((t.tz??3)-3));
  const day=studyDay(q,now.day);
  if(day===null)return dateError;
  return checkRooms(db,q,number,t,day||now.day,now);
}

async function checkRooms(db,q,number,t,day,now){
  const date=new Date(day+"T00:00:00Z");
  const ordinal=q.match(/(перв|втор|трет|четверт|пят|шест|седьм|восьм)[а-я]*\s+пар/)?.[1];
  const slot=ordinal?"перв втор трет четверт пят шест седьм восьм".split(" ").indexOf(ordinal)+1:Number(q.match(/(?:^|\s)(\d{1,2})(?:-?й|-?ю)?\s+пар/)?.[1]);
  const at=q.match(/(\d{1,2}:\d\d)/)?.[1]||q.match(/(?:^|\s)в (\d{1,2})(?=\s|$|\?)/)?.[1]?.concat(":00");
  if(!slot&&!at&&day!==now.day)return "На какую пару или время проверить? Например «Свободные аудитории ФГП "+day.split("-").reverse().join(".")+" в 12:00».";
  const file=await read((t.path?t.path+"/":"")+"schedule.json");
  const bells=new Map((file.bells||[]).map(b=>[b.n,b])),bell=bells.get(slot);
  const when=slot?bell?.start:at||now.hhmm;
  if(slot&&!bell)return "Такой пары в расписании звонков нет. Укажи время, например 12:00.";
  const a=minutes(when),b=slot?minutes(bell?.end):a+1;
  if(!(a>=0&&b>a&&b<=1440)||Number(when.slice(-2))>=60)return "Уточни время в формате 12:00 или номер пары.";
  const rows=async(table)=>(await db.prepare("SELECT * FROM "+table+" WHERE removed=0 AND day=?").bind(day).all()).results.map(r=>({...r,slots:r.slots?r.slots.split(",").map(Number):[]}));
  const cancels=await rows("cancels"),changes=await rows("changes");
  const overrides=(await db.prepare("SELECT * FROM room_overrides WHERE removed=0 AND weekday=?").bind(date.getUTCDay()||7).all().catch(e=>{
    if(String(e).includes("no such table: room_overrides"))return {results:[]};
    throw e;
  })).results;
  const groups=new Map(),rooms=new Map(),busy=new Set();
  const clean=r=>String(r||"").trim().toUpperCase();
  for(const l of file.lessons){
    if(!groups.has(l.group))groups.set(l.group,[]);
    groups.get(l.group).push(l);
    const r=clean(l.room);
    if(t.id===DEFAULT_TENANT?/^\d{3}[А-ЯЁ]?$/.test(r):/^(?=.*\d)[А-ЯЁA-Z\d-]{1,12}$/.test(r))rooms.set(r,1+(rooms.get(r)||0));
  }
  let count=0;
  for(const [g,lessons] of groups){
    const gid=t.id===DEFAULT_TENANT?g:t.id+"/"+g;
    const applies=r=>r.grp===gid||r.grp==="*";
    const cs=cancels.filter(applies);
    cs.changes=changes.filter(applies);
    const {buckets}=lessonsOn({...file,group:{id:gid},lessons},date,cs);
    for(const bucket of buckets)bucket.forEach((l,i)=>{
      if(bucket.cancels[i]||l.cancelOn?.includes(day))return;
      count++;
      const start=minutes(l.start||bells.get(l.slot)?.start),end=minutes(l.end||(!l.start&&bells.get(l.slot)?.end));
      if(start>=b||end>start&&end<=a)return;
      const mark=r=>{r=clean(r);busy.add(r);for(const n of r.split(/[\s,;/]+/))busy.add(n)};
      mark(l.roomOn?.[day]||l.room);
      for(const o of overrides)if(applies(o)&&o.slot===l.slot)mark(o.room);
    });
  }
  const label=(t.short||t.faculty)+" · "+day.split("-").reverse().join(".")+" · "+when+(slot?"–"+bell.end:"");
  if(!count)return label+"\nНет занятий для сверки. Подтвердить свободные аудитории не могу.";
  const specific=number?.toUpperCase()||q.match(/(?:аудитори[яюи]|ауд\.?|кабинет)\s*([а-яa-z]?\d{3,}[а-яa-z]?)/)?.[1]?.toUpperCase();
  const known=[...rooms.keys()].filter(r=>t.id===DEFAULT_TENANT||rooms.get(r)>=3);
  const free=known.filter(r=>!busy.has(r)).sort();
  const result=specific?specific+" · "+(busy.has(specific)?"занята":known.includes(specific)?"свободна по расписанию":"нет данных"):
    free.length?"Свободны по расписанию · "+free.slice(0,60).join(", "):"Свободных аудиторий не нашёл.";
  return label+"\n"+result+"\nУчтены только занятия факультета. Проверь на месте.";
}

export async function classQuestion(input,now,getDay){
  const q=input.toLowerCase().replace(/ё/g,"е");
  const gaps=/окн[ао]|перерыв|свободное время/.test(q);
  const leave=/освобожусь|освобождаюсь|когда .*домой|конец учебного дня/.test(q);
  const arrive=/к универу|к скольки|ко скольки|во сколько (?:мне )?(?:надо )?(?:приехать|прийти)/.test(q);
  if((!leave&&!arrive&&!gaps&&!/пар(?:[аеуы]|\s|[?!.]|$)|заняти/.test(q))||/зачет|экзамен|дедлайн|недел|месяц/.test(q))return;
  const count=/сколько (?:(?:у меня|сегодня|завтра|послезавтра) )*(?:будет )?(?:пар|заняти)/.test(q);
  const last=leave||/последн|законч|конец|до скольки/.test(q);
  const next=!gaps&&/следующ|остал/.test(q);
  const first=arrive||/первая|первую|начн|со скольки/.test(q);
  const nth=Number(q.match(/(\d+)(?:-?я|-?ю)?\s+пар/)?.[1]);
  if(!gaps&&!count&&!first&&!last&&!next&&!nth)return;
  const requested=studyDay(q,now.day);
  if(requested===null)return dateError;
  const day=requested||now.day||iso(today()),v=await getDay(day);
  if(v.e)return "Сначала выбери группу в приложении.";
  const rows=v.l.filter(r=>r[4]!==1&&(!next||day!==now.day||r[0]>now.hhmm));
  const title=day.split("-").reverse().join(".")+" · "+v.g+"\n";
  const times=[...new Set(rows.map(r=>r[0]))];
  if(gaps){
    const spans=[];
    let until="";
    for(const [start,end] of rows){
      if(!(minutes(end)>minutes(start)))return title+"Не у всех занятий указано время. Точные окна неизвестны.";
      if(until&&minutes(start)-minutes(until)>=30)spans.push(until+"–"+start);
      if(!until||minutes(end)>minutes(until))until=end;
    }
    return title+(spans.length?"Перерывы между парами от 30 минут · "+spans.join(", "):"Перерывов между парами от 30 минут нет.");
  }
  if(count)return title+"Пар по расписанию — "+times.length+".";
  if(leave&&rows.length&&rows.every(r=>minutes(r[1])>minutes(r[0])))return title+"Последняя пара закончится в "+rows.map(r=>r[1]).sort().at(-1)+".";
  if(arrive&&rows[0]?.[0])return title+"Первая пара в "+rows[0][0]+" · "+rows[0][2]+(rows[0][3]?" · ауд. "+rows[0][3]:"");
  const start=times[last?times.length-1:nth?nth-1:0];
  if(!start)return title+"Такой пары в графике на этот день не нашёл.";
  return title+rows.filter(r=>r[0]===start).map(([s,e,name,room])=>s+(e?"–"+e:"")+" · "+name+(room?" · ауд. "+room:"")).join("\n");
}
