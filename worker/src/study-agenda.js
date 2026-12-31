import {clockLabel,clockMinutes,dateError,displayDay,moveDay,studyDay} from "./study-time.js";

const missing="Сначала выбери группу в приложении. Если группа уже выбрана, открой расписание в Telegram для синхронизации.";
const stamp = (day,group) => displayDay(day)+(group?" · "+group:"");
const active = v => v.l.filter(row => row[4]!==1);
const timed = r => Number.isFinite(clockMinutes(r[0]));
const interval = r => timed(r) && clockMinutes(r[1])>clockMinutes(r[0]);
const time = ([a,b]) => a ? a+(b?"–"+b:"") : "время уточняется";
const line = r => time(r)+" · "+r[2]+(r[3]?" · ауд. "+r[3]:"")+(r[4]===1?" · отменено":r[4]===2?" · замена":"");
const minutesLabel = n => n<60 ? n+" мин" : Math.floor(n/60)+" ч"+(n%60?" "+n%60+" мин":"");
const normalize = s => s.toLowerCase().replace(/ё/g,"е").replace(/[?!.,]+$/,"").trim().replace(/\s+/g," ").replace(/^(?:а |и |скажи[, ]+|подскажи[, ]+|покажи |напомни )+/,"");

// Match whole short questions. A subject, a support request or an action with
// additional parameters belongs to the more specific router, never a generic day.
const shortcuts = [
  ["now", /^(?:куда (?:мне )?сейчас|где (?:у меня )?сейчас|пара сейчас|сейчас|сейчас (?:пара|что|какая пара|что за пара|что идет|идет пара)|что (?:сейчас|идет сейчас|сейчас идет|за пара сейчас|сейчас за пара|сейчас по расписанию|по расписанию сейчас)|какая (?:сейчас пара|пара сейчас|пара идет|пара сейчас идет)|где сейчас пара|сколько (?:еще )?(?:до конца пары|осталось до конца (?:этой |текущей )?пары)|what(?:'s| is) on now|current class|now)$/],
  ["next", /^(?:(?:через сколько|сколько (?:времени )?(?:осталось )?до|когда|где|какая|что за|во сколько|что) )?(?:будет |начнется )?(?:ближайш[а-я]+|следующ[а-я]+|след\.?) (?:пар[аыу]|заняти[ея])(?: начинается| начнется| по расписанию)?$/],
  ["next", /^(?:что дальше|когда мне (?:на учебу|в универ|на пары)|когда (?:снова |опять )?учусь|через сколько (?:начнется )?пара|сколько (?:осталось )?до пары|next class|when is my next class)$/],
  ["remaining", /^(?:остались (?:еще )?пары|есть еще пары|(?:сколько|много ли) (?:еще )?(?:пар|занятий) (?:еще )?осталось|сколько (?:еще )?осталось (?:пар|занятий)|сколько еще (?:пар|занятий)(?: будет)?|какие пары (?:еще )?остались)$/],
  ["changes", /^(?:(?:какие |есть ли |были ли |что |какие пары )?(?:изменения|поменялось|изменилось|отмены|отменили|замены|перенесли)(?: в расписании| в парах| пар| пары)?)$/],
  ["gaps", /^(?:найди |есть ли |когда |какие |есть )?(?:окно|окна|окошко|перерывы|перерыв|свободное время|окошки|gaps|breaks)(?: между парами)?(?: на обед| (?:от|на) \d+ минут| на час| на полчаса)?$/],
  ["brief", /^(?:(?:что|как) (?:по парам|по расписанию|по учебе|за пары)|план на день|мой день|моя сводка|сводка)$/],
  ["day", /^(?:есть ли |будут ли |есть |будут )?(?:занятия|учеба|учимся|я учусь|мы учимся|выходной|пары)(?: есть| будут)?$/]
];
const detailQuestion=/^(?:где|во сколько|когда|где именно|какой кабинет|какая аудитория|в какой аудитории|куда идти|что за пара|во сколько заканчивается|когда закончится|где она|аудитория)$/;
const removeDate=/(?:^|\s)(?:(?:на|во?) )?(?:сегодня|завтра|послезавтра|вчера|позавчера|today|tomorrow|yesterday|(?:следующ[а-я]+ |прошл[а-я]+ )?(?:пн|вт|ср|чт|пт|сб|вс|понедельник|вторник|сред[уа]|четверг|пятниц[уа]|суббот[ау]|воскресенье)|\d{1,2}\.\d{1,2}(?:\.\d{2,4})?|20\d\d-\d\d-\d\d|\d{1,2} [а-я]+(?: 20\d\d)?|через \d+ (?:день|дня|дней)|(?:mon|tues|wednes|thurs|fri|satur|sun)day)(?=\s|$)/;
export function agendaIntent(input, previous, now) {
  if(!input||input.length>155)return;
  const q=normalize(input);
  const date=studyDay(q,now.day);
  const last=previous?.agenda;
  if(last && /^(?:остальные|все остальные|все пары|покажи остальные|что еще)$/.test(q))return {action:"day",on:last.on};
  if(last && /^(?:сколько пар|когда домой|до скольки|когда освобожусь|к скольки|ко скольки)$/.test(q))return {action:"brief",on:last.on};
  if(last?.ref && detailQuestion.test(q))return {...last};
  const core=(date===undefined?q:q.replace(removeDate," "))
    .replace(/(?:^|\s)у (?:нас|меня)(?=\s|$)/g," ").replace(/щас|счас/g,"сейчас").trim().replace(/\s+/g," ");
  let action=shortcuts.find(([,rule])=>rule.test(core))?.[0];
  if(date!==undefined && !core && last)action=last.action==="now"?"day":last.action;
  // Preserve the native Telegram day shortcut for today and tomorrow.
  if(!action && date!==undefined && !/сегодня|завтра|today|tomorrow/.test(q) &&
      /^(?:что|мое расписание|расписание|какие пары|какие занятия|учимся ли мы|classes|schedule)?$/.test(core))action="day";
  if(!action||action==="day"&&/^пары(?: (?:сегодня|завтра|послезавтра))?$/.test(q))return;
  const min=(last?.action===action&&!core&&last.min)||Number(q.match(/(?:от|на) (\d+) минут/)?.[1])||(/на час/.test(q)?60:30);
  return {action,on:date===undefined?now.day:date,explicit:date!==undefined,min};
}

function gapLines(rows,min=30,from=0){
  if(!rows.length)return "Занятий в расписании нет.";
  if(!rows.every(interval))return "Не у всех занятий указано время. Точные окна неизвестны.";
  const spans=[];
  let until=0;
  for(const row of rows){
    const a=clockMinutes(row[0]),b=clockMinutes(row[1]);
    const start=Math.max(until,from);
    if(until&&a-start>=min)spans.push(clockLabel(start)+"–"+row[0]+" · "+minutesLabel(a-start));
    until=Math.max(until,b);
  }
  return spans.length?"Перерывы между парами от "+min+" минут\n"+spans.join("\n"):"Перерывов между парами от "+min+" минут нет.";
}

export async function agendaReply(request,now,getDay){
  const {action,on,explicit,min,ref}=request;
  if(!on)return {text:dateError};
  const days=action==="next"&&!explicit&&!ref?14:1;
  for(let n=0;n<days;n++){
    const day=moveDay(on,n),v=await getDay(day);
    if(v.e)return {text:v.e==="group"?missing:"Не удалось загрузить расписание. Попробуй ещё раз."};
    const rows=active(v);
    const starts=[...new Set(rows.filter(timed).map(r=>r[0]))];
    const unknown=rows.filter(r=>!timed(r));
    const here=now.day===day;
    const current=rows.filter(r=>here&&interval(r)&&r[0]<=now.hhmm&&r[1]>now.hhmm);
    const future=rows.filter(r=>timed(r)&&(!here||r[0]>now.hhmm));
    const pack=(text,first)=>({text:stamp(day,v.g)+"\n"+text,agenda:{action,on:day,ref:first?.[0],min}});
    if(action==="changes"){
      const changed=v.l.filter(r=>r[4]===1||r[4]===2);
      return pack(changed.length?"Изменения в расписании\n"+changed.map(line).join("\n"):"В расписании нет отмеченных отмен или замен.");
    }
    if(action==="gaps")return pack(gapLines(rows,min,here&&request.remaining?clockMinutes(now.hhmm):0));
    if(action==="remaining"){
      const rest=[...current,...future,...unknown];
      const uncertain=rows.filter(r=>here&&timed(r)&&!interval(r)&&r[0]<=now.hhmm);
      const info=uncertain.length?"\nБез времени окончания\n"+uncertain.map(line).join("\n"):"";
      return pack((rest.length?"Осталось занятий, включая текущие — "+new Set(rest.filter(timed).map(r=>r[0])).size+(unknown.length?" · без времени — "+unknown.length:"")+"\n"+rest.map(line).join("\n"):"Дальше по времени пар нет.")+info);
    }
    if(action==="now"||action==="next"){
      const first=ref?rows.find(r=>r[0]===ref):action==="now"&&current.length?current[0]:future[0];
      if(ref&&!first)return pack("Расписание изменилось. Спроси про следующую пару ещё раз.");
      const unconfirmed=rows.filter(r=>!timed(r)||(!interval(r)&&here&&r[0]<=now.hhmm));
      const detail=unconfirmed.length?"\nНужно уточнить время\n"+unconfirmed.map(line).join("\n"):"";
      if(!first){
        if(unconfirmed.length)return pack(detail.trim());
        if(n+1<days)continue;
        if(days>1)return {text:"С "+displayDay(on)+" по "+displayDay(day)+" следующих занятий в доступном расписании не нашёл."};
        return pack(rows.length?(here?"Сегодня больше нет пар.":"Следующих занятий нет."):"На этот день пар нет.");
      }
      const choices=rows.filter(r=>r[0]===first[0]);
      const diff=clockMinutes(first[0])-clockMinutes(now.hhmm);
      const until=here&&diff>0?" · через "+minutesLabel(diff):"";
      const live=current.includes(first);
      const title=live?"Сейчас"+(current.length===1?" · до конца "+minutesLabel(clockMinutes(first[1])-clockMinutes(now.hhmm)):""):
        here&&action==="now"&&!ref?"Сейчас пары нет. Следующая"+until:here&&diff<0?"Занятие":"Следующая пара"+until;
      return pack(title+"\n"+(live&&!ref?current:choices).map(line).join("\n")+detail,first);
    }
    const details=v.l.map(line);
    if(!rows.length)return pack(["Занятий нет.",...details].join("\n"));
    if(action==="brief"){
      const end=rows.every(interval)?rows.map(r=>r[1]).sort().at(-1):"";
      const head=["По времени — "+starts.length,unknown.length?"без времени — "+unknown.length:"",end?starts[0]+"–"+end:""].filter(Boolean);
      if(rows.length>1&&end)details.push("",gapLines(rows));
      details.unshift(head.join(" · "),"");
    }
    return pack(details.join("\n"));
  }
}
