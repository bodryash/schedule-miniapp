import {addDays, iso, parseDay, today} from "./inline.js";

// Dates in the assistant live on the student's campus calendar, even close
// to midnight. Invalid dates must not silently turn into today's classes.
const months = "января февраля марта апреля мая июня июля августа сентября октября ноября декабря".split(" ");
const aliases = new Map([
  ["today","сегодня"], ["tomorrow","завтра"], ["yesterday","вчера"],
  ...["monday","tuesday","wednesday","thursday","friday","saturday","sunday"].map((w,i)=>[w,["пн","вт","ср","чт","пт","сб","вс"][i]])
]);
const monthForm = new RegExp("(?:^|\\s)(\\d{1,2}) ("+months.join("|")+")(?: (20\\d\\d))?(?=\\s|$)");
export const displayDay = day => day.split("-").reverse().join(".");
export const moveDay = (day,n) => iso(addDays(new Date(day+"T00:00:00Z"),n));
export const clockMinutes = str => /^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(str) ? Number(str.split(":")[0])*60+Number(str.slice(-2)) : NaN;
export const clockLabel = n => String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
export const dateError = "Проверь дату. Например, напиши «пары 15.01» или «в пятницу».";

export function studyDay(question, day) {
  const base = day ? new Date(day+"T00:00:00Z") : today();
  const q=question.toLowerCase().replace(/ё/g,"е").replace(/[,?!;()\n]+/g," ").trim().replace(/[.]+$/,"").replace(/\s+/g," ");
  const month=q.match(monthForm);
  const numeric=q.match(/(?:^|\s)(\d{1,2}\.\d{1,2}(?:\.\d{2,4})?)(?=\s|$)/);
  const full=q.match(/(?:^|\s)(20\d\d)-(\d\d)-(\d\d)(?=\s|$)/);
  const value=full ? [full[3],full[2],full[1]].join(".") : month ? [month[1],months.indexOf(month[2])+1,month[3]].filter(Boolean).join(".") : numeric?.[1];
  if(value){
    const date=parseDay(value,base);
    return date ? iso(date) : null;
  }
  const relative=q.match(/(?:^|\s)через (\d{1,3}) (?:день|дня|дней)(?=\s|$)/);
  if(relative) return iso(addDays(base, Number(relative[1])));
  for(const part of q.split(" ")){
    const token=aliases.get(part)||part;
    if(token==="вчера")return iso(addDays(base,-1));
    if(token==="позавчера")return iso(addDays(base,-2));
    const date=parseDay(token,base);
    if(!date)continue;
    if(!/сегодня|завтра/.test(token)){
      const next=/(?:следующ|будущ|прошл)[а-я]+ (?:недел|понедель|вторник|сред|четверг|пятниц|суббот|воскрес)|\bnext (?:mon|tue|wed|thu|fri|sat|sun)/.test(q);
      if(next) return iso(addDays(base,(date.getUTCDay()||7)-(base.getUTCDay()||7)+(/прошл/.test(q)?-7:7)));
    }
    return iso(date);
  }
  return undefined;
}
