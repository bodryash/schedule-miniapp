import {randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";

const prefix=/^(?:(?:дисциплина|курс)\s+)?(?:по выбору|дпв|дв)\s*[·:—–-]\s*/i;
const label=s=>s.replace(prefix,"").replace(/\s*\((?:акад\.|проф\.|доц\.|ст\.\s*пр|пр\.|преп\.).*/i,"").trim();
const normalize=s=>s.toLowerCase().replace(/ё/g,"е").replace(/[^\p{L}\d]+/gu," ").trim();
const stem=s=>s.length>5?s.replace(/(?:иями|иям|ией|ию|ия|ии|ые|ых|ую|ой|ам|ов|ы|а|у|е)$/,""):s;

export function parseChoice(text){
  const match=text.trim().match(/^(?:пожалуйста[,\s]+)?(?:(введи|выбери|запиши|добавь|поставь|установи|замени|убери|удали|покажи|какие)(?:\s+мне)?[,\s]+)?(?:(?:у меня|мои|мою|мой)\s+)?(?:дпв|дв|дисциплин[уыа] по выбору|курсы? по выбору)(?=$|[\s:,.?!—-])[\s:,.—-]*(.*)$/isu);
  if(!match)return null;
  const verb=(match[1]||"").toLowerCase();
  const names=match[2].replace(/^(?:на|это)\s+/i,"").replace(/[.!?]+$/,"").trim();
  const mode=/убери|удали/.test(verb)?"remove":/добавь/.test(verb)?"add":/замени|выбери|установи|введи|поставь|запиши/.test(verb)?"set":names&&!verb?"set":"show";
  return {mode,names};
}

async function catalog(p){
  const tenant=p.tenant||"msu-fgp";
  if(!/^[a-z0-9-]+$/.test(tenant))return [];
  const group=String(p.group).replace(new RegExp("^"+tenant+"/"),"");
  const base=new URL("../docs/data/",import.meta.url);
  const file=new URL((tenant==="msu-fgp"?"":tenant+"/")+"schedule.json",base);
  const courses=new Map();
  for(const l of JSON.parse(await readFile(file,"utf8")).lessons){
    if(l.group===group&&(l.elective==="по выбору"||prefix.test(l.subject)))
      courses.set(normalize(label(l.subject)),l.subject);
  }
  if(tenant==="msu-fgp"){
    const src=await readFile(new URL("fgp-session-2026.js",base),"utf8");
    const events=JSON.parse(src.slice(src.indexOf("["),src.lastIndexOf("]")+1).replace(/,\s*\]$/,"]"));
    for(const e of events){
      if(!e.groups.includes(group)||!prefix.test(e.subject))continue;
      const title=label(e.subject);
      if(!courses.has(normalize(title)))courses.set(normalize(title),title);
    }
  }
  return [...courses.values()];
}

function find(raw,options){
  const needle=normalize(raw);
  if(!needle)return [];
  const exact=options.filter(x=>normalize(label(x))===needle);
  if(exact.length)return exact;
  const words=needle.split(" ").map(stem);
  return options.filter(x=>{
    const tokens=normalize(label(x)).split(" ").map(stem);
    return words.every(w=>tokens.includes(w));
  });
}

export function electiveService(db){
  db.raw.exec("CREATE TABLE IF NOT EXISTS elective_pending (id INTEGER PRIMARY KEY, token TEXT UNIQUE, until_ms INTEGER, stamp INTEGER, courses TEXT)");
  const get=id=>db.prepare("SELECT data,updated FROM user_prefs WHERE tg_id=?").bind(id).first().catch(()=>null);
  return {
    parse:parseChoice,
    async prepare(id,{mode,names}){
      const row=await get(id);
      const data=JSON.parse(row?.data||"{}");
      const p=JSON.parse(data["schedule.prefs"]||"{}");
      if(!p.group||p.teacher||p.planner)return {text:"Открой расписание в Telegram, выбери свою группу и повтори запрос."};
      const options=await catalog(p).catch(()=>[]);
      if(!options.length)return {text:"Для твоей группы в расписании пока нет списка дисциплин по выбору. Пришли его команде."};
      const selected=Array.isArray(p.electives)?p.electives:[];
      const list=a=>a.length?a.map(x=>"• "+x).join("\n"):"ничего не выбрано";
      if(!names||mode==="show")return {text:"Сейчас выбрано\n"+list(selected)+"\n\nДоступные дисциплины\n"+list(options)+"\n\nНапиши «Введи мои ДпВ: …» или «Добавь ДпВ: …»."};
      const parts=find(names,options).length===1?[names]:names.split(/[,;\n]+|\s+и\s+/i).map(x=>x.trim()).filter(Boolean);
      const chosen=[];
      for(const part of parts){
        const hits=find(part,options);
        if(hits.length!==1)return {text:(hits.length?"Уточни название":"Не нашёл в твоей группе")+" «"+part+"». Выбор не изменён.\n"+list(hits.length?hits:options)+"\n\nПовтори запрос с полными названиями через запятую."};
        chosen.push(hits[0]);
      }
      if(!chosen.length)return {text:"Укажи название дисциплины. Выбор не изменён."};
      const next=[...new Set(mode==="remove"?selected.filter(x=>!chosen.includes(x)):mode==="add"?selected.concat(chosen):chosen)];
      if(next.length===selected.length&&next.every(x=>selected.includes(x)))return {text:"Уже выбрано\n"+list(selected)};
      db.raw.prepare("DELETE FROM elective_pending WHERE until_ms<=? OR id=?").run(Date.now(),id);
      if(db.raw.prepare("SELECT COUNT(*) AS n FROM elective_pending").get().n>=1000)return {text:"Повтори запрос через несколько минут."};
      const key=randomUUID();
      db.raw.prepare("INSERT INTO elective_pending VALUES(?,?,?,?,?)").run(id,key,Date.now()+86400000,row.updated,JSON.stringify(next));
      const removed=selected.filter(x=>!next.includes(x));
      return {key,text:"Группа "+p.group+". Сохранить такой выбор?\n"+list(next)+(removed.length?"\n\nБудут убраны\n"+list(removed):"")+"\n\nИзменится только твоё расписание."};
    },
    async confirm(id,key,yes){
      const item=db.raw.prepare("DELETE FROM elective_pending WHERE id=? AND token=? RETURNING stamp AS updated, courses, until_ms").get(id,key);
      if(!item||item.until_ms<Date.now())return "Подтверждение устарело. Повтори запрос.";
      item.next=JSON.parse(item.courses);
      if(!yes)return "Отменено. Выбор не изменён.";
      const row=await get(id);
      const stale="Настройки изменились. Повтори запрос для текущей группы.";
      if(!row||row.updated!==item.updated)return stale;
      const data=JSON.parse(row.data);
      const p=JSON.parse(data["schedule.prefs"]);
      p.electives=item.next;
      data["schedule.prefs"]=JSON.stringify(p);
      if(data["schedule.profiles"]){
        const store=JSON.parse(data["schedule.profiles"]);
        const active=store.list?.find(x=>x.id===store.active)?.prefs;
        if(active?.group===p.group&&(active.tenant||"msu-fgp")===(p.tenant||"msu-fgp")&&!active.teacher){
          active.electives=item.next;
          data["schedule.profiles"]=JSON.stringify(store);
        }
      }
      const encoded=JSON.stringify(data);
      if(encoded.length>16000)return "Настройки слишком большие для синхронизации. Выбор не изменён.";
      const result=await db.prepare("UPDATE user_prefs SET data=?, updated=? WHERE tg_id=? AND updated=?")
        .bind(encoded,Math.max(Date.now(),row.updated+1),id,row.updated).run();
      return result.meta.changes?"Сохранил ДпВ. Открой расписание в Telegram, чтобы обновить пары и сессию.":stale;
    }
  };
}
