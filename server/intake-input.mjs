import {readFileSync} from "node:fs";
const fallback=JSON.parse(readFileSync(new URL("../docs/data/tenants.json",import.meta.url),"utf8"));
const norm=s=>String(s||"").toLowerCase().replace(/ё/g,"е").replace(/[^\p{L}\d_-]+/gu," ").trim();
const aliases={"mpgu-fno":"фно","mpgu-ipp":"ипп","msu-journ":"журфак","msu-fgp":"фгп","msu-cmc":"вмк"};
export const catalog=()=>globalThis.SCHEDULE_READ_DATA?.("data/tenants.json")||fallback;
export function destination(text){
  const tenants=catalog();
  const words=" "+norm(text)+" ";
  const has=s=>s&&words.includes(" "+norm(s)+" ");
  const universities=new Set(tenants.filter(t=>has(t.university)).map(t=>norm(t.university)));
  const explicit=tenants.filter(t=>has(t.id));
  const options=explicit.length?explicit:tenants.filter(t=>has(t.faculty)||has(aliases[t.id])||
    (t.short&&norm(t.short)!==norm(t.university)&&has(t.short)));
  const matches=options.filter(t=>!universities.size||universities.has(norm(t.university)));
  if(matches.length!==1||universities.size>1)return null;
  const courses=[...words.matchAll(/(?:^| )([1-6])(?:-й)? +курс(?:а|е)?(?= )| курс +([1-6])(?= )/g)];
  const raw=words.trim().match(/^([a-z0-9-]+) ([1-6]) ([\p{L}\d_-]+)$/u);
  const course=Number(raw?.[2]||(courses.length===1&&(courses[0][1]||courses[0][2])));
  if(!course)return null;
  const rest=words.replaceAll(" "+matches[0].id+" "," ").replace(/ [1-6](?:-й)? +курс[ае]? | курс +[1-6] /g," ");
  const ids=rest.trim().split(/\s+/).filter(v=>/\d/.test(v));
  const group=raw?.[3]||(ids.length===1?ids[0]:null);
  if(!group||!/^[\p{L}\d_-]{2,32}$/u.test(group)||/магистр|подгруп/i.test(words))return null;
  const faculty=matches[0].id;
  const existing=globalThis.SCHEDULE_READ_DATA?.("data/"+(matches[0].path?faculty+"/":"")+"groups.json")||[];
  const found=existing.filter(g=>[g.id,g.title].some(v=>norm(v)===group));
  if(found.length>1||found.some(g=>Number(g.course)!==course))return null;
  return {faculty,course,group:found[0]?.id||group};
}

// Only public Sheets exports. Never follow a URL supplied by a model.
export function sheetLink(text){
  const links=text.match(/https?:\/\/\S+/gi)||[];
  if(links.length!==1)return null;
  let url;
  try{url=new URL(links[0])}catch{return null}
  const match=url.pathname.match(/^\/spreadsheets\/d\/([\w-]{15,120})(?:\/(?:edit|view|preview|export)?)?$/);
  if(url.origin!=="https://docs.google.com"||!match||url.username||url.password)return null;
  const gid=url.searchParams.get("gid")||new URLSearchParams(url.hash.slice(1)).get("gid")||"0";
  if(!/^\d{1,12}$/.test(gid))return null;
  return {caption:text.replace(links[0],"").trim(),url:"https://docs.google.com/spreadsheets/d/"+match[1]+"/export?format=tsv&gid="+gid};
}
export async function sheetData(link,request=fetch){
  const signal=AbortSignal.timeout(12000);
  let url=new URL(link.url);
  for(let i=0;i<3;i++){
    if(url.protocol!=="https:"||url.username||url.password||url.port||
       !(url.hostname==="docs.google.com"||/^doc-[a-z0-9-]+-sheets\.googleusercontent\.com$/.test(url.hostname)))throw Error("host");
    const r=await request(url,{redirect:"manual",signal});
    if(r.status>=300&&r.status<400&&r.headers.has("location")){
      await r.body?.cancel();url=new URL(r.headers.get("location"),url);continue;
    }
    if(!r.ok||/html/i.test(r.headers.get("content-type")||""))throw Error("private");
    const chunks=[];let n=0;
    for await(const chunk of r.body){
      n+=chunk.length;if(n>64000)throw Error("size");
      chunks.push(chunk);
    }
    const data=Buffer.concat(chunks);
    if(!data.includes(9))throw Error("format");
    return data;
  }
  throw Error("redirect");
}
import {sessionTable} from "./intake-match.mjs";

// Only date-by-group tables with explicit year bounds and numbered columns.
export function matrixSessions(text){
  if(!text||text.length>128000)return null;
  const result={},seen=new Set();
  let range,columns,date;
  for(const line of text.split(/\r?\n/)){
    const cells=line.split("\t").map(s=>s.trim().replace(/\s+/g," "));
    const first=cells.shift();
    const title=first.match(/^расписание (зач[её]тов|экзаменов) с (\d\d)\.(\d\d)\.(\d{2}|20\d\d) по (\d\d)\.(\d\d)\.(\d{2}|20\d\d)$/i);
    if(title){
      const [,kind,d,m,y,dd,mm,yy]=title;
      range={from:"20"+y.slice(-2)+"-"+m+"-"+d,to:"20"+yy.slice(-2)+"-"+mm+"-"+dd,kind:/экз/i.test(kind)?"Экзамен":"Зачёт"};
      columns=null;date=null;continue;
    }
    if(!range)continue;
    if(!columns){
      while(cells.length&&!cells.at(-1))cells.pop();
      if(first||cells.length<2||cells.length>35||!cells.every(c=>/^\d{3}$/.test(c))){range=null;continue}
      columns=cells;
      for(const g of columns){
        if(seen.has(g))result[g]=null;
        else result[g]=[];
        seen.add(g);
      }
      continue;
    }
    if(first){
      const day=first.match(/^(\d\d)\.(\d\d)(?:\s+[а-яё.]+)?$/i);
      date=day?range.from.slice(0,5)+day[2]+"-"+day[1]:null;
      if(date&&date<range.from&&range.from.slice(0,4)!==range.to.slice(0,4))date=range.to.slice(0,5)+day[2]+"-"+day[1];
    }
    columns.forEach((g,i)=>{
      const value=cells[i];
      if(!value||!result[g])return;
      // Some columns put the subject before the room or the room after the teacher.
      const canonical=value
        .replace(/^(\d{1,2}[.:]\d\d) ([^0-9]+?) ауд\.?\s*(\d{1,4}) (.+)$/iu,"$1 ауд. $3 $2 $4")
        .replace(/^(\d{1,2}[.:]\d\d) ([^\d]+?) ([А-ЯЁ][а-яё-]+\s+[А-ЯЁ]\.\s*[А-ЯЁ]\.) (\d{1,4})$/u,"$1 ауд. $4 $2 $3")
        .replace(/([А-ЯЁ]\.),\s+(?=[А-ЯЁ][а-яё-]+\s+[А-ЯЁ]\.)/gu,"$1 ");
      const fields=canonical.match(/^(\d{1,2})(?:[.:]|\.\.)(\d\d)\s+(?:ауд\.?\s*)?([А-ЯA-Z]{0,3}-?\d{1,4}(?:-?[а-яА-Я])?(?:,\s*(?:МЗ|\d{1,4}))?|МЗ)\s+(?:(ЭКЗАМЕН|ЗАЧ[ЕЁ]Т)\s+)?(.+?)\s+([А-ЯЁ][а-яё-]+\s+[А-ЯЁ]\.\s*[А-ЯЁ]\.?(?:\s+[А-ЯЁ][а-яё-]+\s+[А-ЯЁ]\.\s*[А-ЯЁ]\.?)*),?$/u);
      if(!date||date<range.from||date>range.to||!fields||/\d[.:]\d\d|подгруп|перенос|отмен|[;|]/i.test(fields[5])){
        result[g]=null;return;
      }
      const [,hour,min,room,kind,subject,teacher]=fields;
      result[g].push([date,hour.padStart(2,"0")+":"+min,subject,kind||range.kind,teacher,room].join(";"));
    });
  }
  const valid=Object.entries(result).map(([g,rows])=>[g,rows?.length&&sessionTable(rows.join("\n"))]).filter(([,csv])=>csv);
  return valid.length?Object.fromEntries(valid):null;
}
