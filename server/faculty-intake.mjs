import {createHash} from "node:crypto";
import {sessionHeader} from "./intake-match.mjs";
import {catalog} from "./intake-input.mjs";

const days=["понедельник","вторник","среда","четверг","пятница","суббота"];
const weekday=s=>days.findIndex((v,i)=>[v,["пн","вт","ср","чт","пт","сб"][i]].includes(s.toLowerCase().replace(/\s/g,"")))+1;
const iso=d=>d.toISOString().slice(0,10);
const local=s=>s.split("-").reverse().join(".");
const plus=(s,n)=>iso(new Date(Date.parse(s)+n*86400000));
const day=s=>new Date(s).getUTCDay()||7;
const check=(ok,msg)=>{if(!ok)throw Error(msg||"Проверь формат заявки.")};
const clean=s=>s.toLowerCase().replace(/ё/g,"е").replace(/[^\p{L}\d]/gu,"");
export const example="МГУ | Факультет дизайна | 1 курс | 101 | 01.09.2026–31.12.2026 | верх первая";
export const isGrid=text=>text.split(/\r?\n/).some(s=>s.split("\t").slice(1).filter(v=>weekday(v)).length>=2);
const interval=/^([01]?\d|2[0-3])[:.]([0-5]\d)\s*[-–—]\s*([01]?\d|2[0-3])[:.]([0-5]\d)$/;
function bell(n,text){
  const m=text.match(interval);
  check(m,"Нужно время начала и конца пары "+n);
  const start=m[1].padStart(2,"0")+":"+m[2],end=m[3].padStart(2,"0")+":"+m[4];
  check(start<end,"Проверь время пары "+n);
  return {n,start,end};
}
function restrict(cell,calendar,dates){
  const resolve=v=>{
    const d=calendar.find(s=>local(s).slice(0,5)===v);
    check(d,"Дата "+v+" вне семестра");
    return d;
  };
  const list=cell.match(/\s+(\d\d\.\d\d(?:,\s*\d\d\.\d\d)*)$/);
  const range=cell.match(/\s+(с|до|по)\s+(\d\d\.\d\d)(?:\s+по\s+(\d\d\.\d\d))?$/i);
  if(range){
    const start=range[1].toLowerCase()==="с";
    const first=resolve(range[2]),last=range[3]?resolve(range[3]):calendar.at(-1);
    dates=dates.filter(d=>start?d>=first&&d<=last:d<=first);
    cell=cell.slice(0,range.index);
  }else if(list){
    const exact=list[1].split(/,\s*/).map(resolve);
    check(exact.every(d=>dates.includes(d))&&new Set(exact).size===exact.length,"Сверь даты и чётность недели");
    dates=exact;
    cell=cell.slice(0,list.index);
  }
  check(dates.length&&!/\d[./:]\d|подгруп|кроме|через неделю|замен|отмен|неч[её]т|недел|зач[её]т|экзамен/i.test(cell),"Нужна сверка дат или подгрупп");
  const room=cell.match(/\s*\(?ауд\.?\s*([\p{L}\d-]+)\)?$/iu);
  if(room)cell=cell.slice(0,room.index);
  const teacher=cell.match(/\s+([А-ЯЁ][а-яё-]+\s+[А-ЯЁ]\.\s*[А-ЯЁ]\.(?:,\s*[А-ЯЁ][а-яё-]+\s+[А-ЯЁ]\.\s*[А-ЯЁ]\.)*)$/);
  const subject=(teacher?cell.slice(0,teacher.index):cell).trim().replace(/,$/,"").trim();
  check(subject&&subject.length<=180&&!/ауд\.|[<>?]/i.test(subject),"Проверь предмет и аудиторию");
  return {subject,teacher:teacher?.[1]||"",room:room?.[1]||"",type:"Занятие",dates};
}
export function prepare(text,{grid,csv,matrix},tenants=catalog()){
  const [university,faculty,c,g,term="",parity="",times="",...extra]=text.split("|").map(v=>v.trim());
  const course=Number(c?.match(/^([1-6])(?:\s*курс)?$/i)?.[1]);
  const group=g?.replace(/^группа\s+/i,"").replace(/\s+группа$/i,"");
  check(!extra.length&&course&&group&&/^[\p{L}\d_-]{1,32}$/u.test(group)&&/\d/.test(group)&&
    [university,faculty].every(v=>/^[\p{L}][\p{L}\d .«»()—-]{1,110}$/u.test(v)),"Нужны вуз, факультет, курс и группа через |");
  const matches=tenants.filter(t=>clean(t.university)===clean(university)&&[t.faculty,t.short,t.id].some(v=>v&&clean(v)===clean(faculty)));
  check(matches.length<=1&&matches[0]?.id!=="msu-fgp","Факультет требует ручной сверки");
  const id=matches[0]?.id||"uni-"+createHash("sha256").update(clean(university)+"|"+clean(faculty)).digest("hex").slice(0,12);
  const tenant=matches[0]||{id,university,faculty,path:id,features:[]};
  if(matrix)csv=Object.hasOwn(matrix,group)?matrix[group]:null;
  check(csv||grid,"Не удалось прочитать колонку этой группы");
  const session=csv?.startsWith(sessionHeader);
  if(matches.length&&session)return {existing:true,faculty:id,course,group,csv};
  const rows=csv?.split("\n").slice(1).map(r=>r.split(";"));
  const bounds=session?rows.map(r=>r[0]).sort():term.match(/^(\d\d\.\d\d\.20\d\d)\s*[-–—]\s*(\d\d\.\d\d\.20\d\d)$/)?.slice(1).map(v=>v.split(".").reverse().join("-"));
  check(bounds&&bounds.every(v=>Number.isFinite(Date.parse(v))&&iso(new Date(v))===v),"Укажи границы семестра, например 01.09.2026–31.12.2026");
  const from=bounds[0],to=bounds.at(-1);
  check(from<=to&&Date.parse(to)-Date.parse(from)<=200*86400000,"Проверь границы семестра");
  const calendar=[],weeks=[],lessons=[],bells=[],taken=new Map();
  for(let d=from;d<=to;d=plus(d,1)){
    calendar.push(d);
    if(d===from||day(d)===1)weeks.push({from:d,to:d,parity:weeks.length%2?"even":"odd"});
    weeks.at(-1).to=d;
  }
  function add(info,b){
    check(info.subject&&info.dates.length&&lessons.length<60&&!/[<>?\u0000-\u001f\ufffd]|уточн|проект|подгруп/i.test(JSON.stringify([info.subject,info.teacher,info.room])),"Проверь данные занятия или раздели файл");
    const old=bells.find(v=>v.n===b.n);
    if(old)check(old.start===b.start&&old.end===b.end,"Разное время для одной пары");
    else if(b.n)bells.push(b);
    for(const d of info.dates){
      const same=taken.get(d)||[];
      check(!same.some(v=>v.start===b.start||v.end>b.start&&v.start<b.end),"Пересечение занятий "+local(d));
      same.push(b);taken.set(d,same);
    }
    lessons.push({...info,group,day:day(info.dates[0]),slot:b.n,start:b.start,end:b.end,week:"all",subgroup:null,elective:null,note:"",link:""});
  }
  if(grid){
    let cols,mode;
    const modes=new Set();
    for(const [i,line] of grid.split(/\r?\n/).entries()){
      if(!line.trim())continue;
      const [label,...cells]=line.split("\t").map(s=>s.trim());
      try{
        const header=cells.map(weekday);
        if(header.filter(Boolean).length>=2){
          check(header.every(Boolean)&&new Set(header).size===header.length,"Проверь заголовки дней");
          cols=header;
          mode=/^(над чертой|числитель|верх)$/i.test(label)?"верх":/^(под чертой|знаменатель|низ)$/i.test(label)?"низ":"";
          check(mode||/^(время|пара|№)?$/i.test(label),"Неизвестная неделя");
          if(mode)check(/^(верх|низ) первая$/i.test(parity),"Укажи «верх первая» или «низ первая»");
          modes.add(mode);continue;
        }
        const slot=label.match(/^([1-9])\s*(?:пара)?\s*\(?([^()]+)\)?$/i);
        check(cols&&slot&&cells.length<=cols.length&&cells.every(v=>v.length<=500),"Проверь номер пары и колонки");
        const b=bell(+slot[1],slot[2].trim());
        cells.forEach((cell,j)=>{
          if(!cell||/^[-–—]$/.test(cell))return;
          const dates=calendar.filter(d=>day(d)===cols[j]&&(!mode||((Math.floor(((Date.parse(d)-Date.parse(from))/86400000+day(from)-1)/7)%2===0)===parity.toLowerCase().startsWith(mode))));
          for(const part of cell.split(/(?<=до \d\d\.\d\d)\s+(?=[А-ЯЁ])/))add(restrict(part,calendar,dates),b);
        });
      }catch(e){throw Error("Строка "+(i+1)+". "+e.message)}
    }
    check(modes.has("")?modes.size===1:modes.size===2,"Нужны обе недели");
  }else{
    const slots=(times||parity).split(/,\s*/);
    for(const [d,n,subject,type,teacher,room] of rows){
      const dates=session?[d]:calendar.filter(v=>day(v)===weekday(d));
      check(type&&room&&n!=="?","Нужны тип, аудитория и время");
      add({dates,subject,type,teacher,room},session?{n:null,start:n,end:""}:bell(+n,slots[n-1]||""));
    }
  }
  check(lessons.length,"Нет занятий");
  bells.sort((a,b)=>a.n-b.n);
  const groups=[{id:group,title:group,course,level:"бакалавриат",manual:true}];
  const meta={updated:iso(new Date()),semester:"",faculty,period:{from:local(from),to:local(to)}};
  return {tenant,schedule:{meta,groups,lessons,weeks,bells},create:!matches.length};
}
