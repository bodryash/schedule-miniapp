import {studentLabel} from "./student-commands.js";
import {consoleLabel} from "./owner-console.js";
// Context belongs to one participant in one topic. Never feed personal schedules to the model.
const threads=new Map();
const ttl=10*60*1000;
const key=m=>[m.chat.id,m.message_thread_id||0,m.from.id].join(":");
export function context(m,now=Date.now()){
  const id=key(m);
  const old=threads.get(id);
  if(old && old.until>now)return old;
  threads.delete(id);
  return {};
}
export function remember(m,value,now=Date.now()){
  for(const [id,item] of threads)if(item.until<=now)threads.delete(id);
  if(threads.size>=1500)threads.delete(threads.keys().next().value);
  const id=key(m);
  if(!value)threads.delete(id);
  else threads.set(id,{...value,until:now+ttl});
}
export function followUp(previous,input){
  const q=input.toLowerCase().trim().replace(/\s+/g," ").replace(/[?!.]+$/,"").trim().replace(/^(?:а|и)\s+/,"");
  // Bare numbers can be answers to an intake question about a group.
  // Only carry a room number over an explicit follow-up, never "109" alone.
  if(previous.room){
    let base=previous.room.trim().replace(/[?!.]+$/,"");
    const slot=/^(?:на |во? )?(\d{1,2}(?:-?[йю])?|(?:перв|втор|трет|четв[её]рт|пят|шест|седьм|восьм)[а-яё]*)(?: пар[еуы])?$/i.exec(q);
    const time=/^(?:в |на )?(\d{1,2}:\d{2})$/.exec(q);
    if(time||slot&&/пар|[а-я]|[?]/i.test(input)){
      base=base.replace(/(?:^|\s)(?:(?:на |во? )?(?:\d{1,2}(?:-?[йю])?|(?:перв|втор|трет|четв[её]рт|пят|шест|седьм|восьм)[а-яё]*) пар[еуы]|(?:в |на )?\d{1,2}:\d\d|в \d{1,2})(?=\s|$)/gi,"");
      return base+" "+(time?"в "+time[1]:"на "+slot[1]+" паре");
    }
    if(/^(?:а|и)\s+/i.test(input)&&/^[а-яa-z]?\d{3}[а-яa-z]?$/.test(q))
      return base.replace(/(^|\s)[а-яa-z]?\d{3}[а-яa-z]?(?=\s|$)/ig," ").trim()+" "+q;
    if(/^(?:завтра|послезавтра|сегодня)$/.test(q))
      return base.replace(/(^|\s)(?:сегодня|завтра|послезавтра|сейчас|\d{1,2}\.\d{1,2}(?:\.\d{4})?)(?=\s|$)/ig," ").trim()+" "+q;
  }
  if(/^(?:покажи )?(?:вс[её] )?(?:остальные|остальное|другие|ещ[её]|вс[её]|остальных|остальные пары)$/.test(q)){
    if(previous.room){
      const base=previous.room.replace(/(^|\s)[а-яa-z]?\d{3}[а-яa-z]?(?=\s|[?,.!]|$)/i," ").trim();
      return ("свободные аудитории "+base.replace(/^(?:свободные аудитории|свободна|занята|пустая)(?=\s|$)/i,"")).replace(/\s+/g," ").trim();
    }
    if(previous.dates){
      const type=previous.dates.match(/экзамен|зач[её]т|консультаци|дедлайн/i)?.[0];
      return (type?{экзамен:"экзамены",зачет:"зачеты",зачёт:"зачёты",консультаци:"консультации",дедлайн:"дедлайны"}[type]:"сессия")+
        (previous.dates.match(/ (?:послезавтра|завтра|сегодня)/)?.[0]||"");
    }
    if(previous.day)return "пары "+(previous.when||"сегодня");
  }
  if(previous.dates){
    const type=previous.dates.match(/экзамен|зач[её]т|сесси|консультаци|дедлайн/i)?.[0];
    const when=/последн|заканч|конец/.test(previous.dates)?"последний":/перв/.test(previous.dates)?"первый":
      /сколько(?! д)/.test(previous.dates)?"сколько":/следующ|ближайш|когда/.test(previous.dates)?"ближайший":"";
    if(/^(?:зач[её]т[ы]?|экзамены?|консультаци[яи]|дедлайны?)$/.test(q))return (when+" "+q).trim();
    if(/^(?:первый|последний|следующий|ближайший|первое|последняя|первая|последнее|сколько осталось|сколько их)$/.test(q)&&type)return q+" "+type;
    if(/^(?:где|во сколько|когда|где именно|аудитория|в какой аудитории|какая аудитория|сколько дней осталось|через сколько дней)$/.test(q))
      return previous.dates;
    if(/^(?:по .{2,55}|завтра|сегодня|послезавтра)$/.test(q)&&type)return type+" "+q;
  }
  if(previous.day && previous.when && /^(?:сколько пар|сколько их|какая первая|со скольки|ко скольки|к скольки|до скольки|во сколько освобожусь|когда освобожусь|когда домой|окна|есть ли окна|есть окно|последняя пара)$/.test(q)){
    const ask=/^сколько/.test(q)?"сколько пар":/домой|освобожусь|до скольки/.test(q)?"когда освобожусь":/окн/.test(q)?"окна":"первая пара";
    return ask+" "+previous.when;
  }
  if(previous.day&&/^(завтра|послезавтра|сегодня)$/.test(q))return "пары "+q;
  return input;
}

function category(q){
  q=q.toLowerCase();
  if(/окн[ао]|перерыв/.test(q))return "Окна";
  if(/аудитор|кабинет/.test(q)&&/свобод|занят|пуст/.test(q))return "Свободные аудитории";
  if(/сейчас|следующ|сколько осталось пар|сколько пар осталось/.test(q)&&!/экзам|зач[её]т|дедлайн|сесси/.test(q))return "Текущая и следующая пара";
  if(/последн/.test(q)&&/экзам/.test(q))return "Последний экзамен";
  if(/последн/.test(q)&&/зач[её]т/.test(q))return "Последний зачёт";
  if(/сколько/.test(q)&&/экзам|зач[её]т/.test(q))return "Количество экзаменов и зачётов";
  if(/экзам|сесси|зач[её]т|консультац/i.test(q))return "Сессия";
  if(/дедлайн|срок сдачи/i.test(q))return "Дедлайны";
  if(/расписани|пары|пара |пар[ау]? |аудитор|окно/i.test(q))return "Пары и аудитории";
  if(/создай|добавь|перенеси|удали|запиши|запланируй|мои дела/i.test(q))return "Личные дела";
  if(/подготов|объясни|реши|переведи|помоги/i.test(q))return "Учёба";
  return "Другие вопросы";
}
let nextCleanup=0;
export async function metric(db,q,channel,answer,follow=false,topic="",failed=false){
  const now=Date.now();
  const status=failed?"сбой":/нет записей|не получилось|не удалось|недоступ|уточни|нужен свежий|выбери (?:свою )?группу|укажи факультет|проверь дату|открой расписание в Telegram|попробуй через|лимит обновится/i.test(answer)?"уточнение":"ответ";
  await db.prepare("CREATE TABLE IF NOT EXISTS study_metrics(at INTEGER,topic TEXT,channel TEXT,status TEXT,follow INTEGER)").run();
  await db.prepare("INSERT INTO study_metrics VALUES(?,?,?,?,?)").bind(now,topic||category(q),channel,status,Number(follow)).run();
  if(now>nextCleanup){await db.prepare("DELETE FROM study_metrics WHERE at<?").bind(now-7*86400000).run();nextCleanup=now+3600000;}
}
export async function report(db){
  const {results}=await db.prepare("SELECT topic,channel,status,COUNT(*) n,SUM(follow) f FROM study_metrics WHERE at>=? GROUP BY topic,channel,status")
    .bind(Date.now()-86400000).all().catch(()=>({results:[]}));
  const topics={},channels={};
  let count=0,follow=0,clarify=0;
  for(const r of results){
    count+=r.n;follow+=r.f;if(r.status==="уточнение")clarify+=r.n;
    topics[r.topic]=(topics[r.topic]||0)+r.n;
    channels[r.channel]=(channels[r.channel]||0)+r.n;
  }
  const lines=obj=>Object.entries(obj).sort((a,b)=>b[1]-a[1]).map(([k,v])=>k+" — "+v);
  return ["Помощник за 24 часа","Обращений — "+count,"Продолжений диалога — "+follow,
    "Нужны данные или повтор — "+clarify,"",...lines(topics),"",...lines(channels)].join("\n");
}

export function modeKeyboard(human,owner=false){
  return {keyboard:[[{text:"☀️ Сегодня"},{text:"🌙 Завтра"}],
    [{text:human?"🤖 Включить ИИ":"💬 Написать человеку"}],...(owner?[[{text:studentLabel},{text:consoleLabel}]]:[])],resize_keyboard:true,is_persistent:true};
}
export async function humanMode(db,id){
  await db.prepare("CREATE TABLE IF NOT EXISTS human_mode(uid INTEGER PRIMARY KEY)").run();
  return Boolean(await db.prepare("SELECT uid FROM human_mode WHERE uid=?").bind(id).first());
}
export async function switchMode(db,m,channel,owner=false){
  const cmd=m.text?.trim().toLowerCase().replace(/[?!.]+$/,"");
  const human=/^(?:💬 написать человеку|\/human|выключить ии|отключить ии|отключи ии|хочу (?:написать|поговорить с) (?:человеку|человеком)|позови оператора|оператор|как тебя отключить)$/.test(cmd);
  if(!human&&!/^(?:🤖 включить ии|\/ai_on|включить ии|включи ии)$/.test(cmd))return false;
  await db.prepare(human?"INSERT OR IGNORE INTO human_mode VALUES(?)":"DELETE FROM human_mode WHERE uid=?").bind(m.from.id).run();
  remember(m,null);
  await channel((human?"💬 ИИ выключен. Теперь твои сообщения пойдут команде. Напиши вопрос здесь, человек ответит, когда будет на связи.":"🤖 Режим ИИ включён. Задавай вопросы текстом или голосом. Чтобы связаться с командой, нажми «Написать человеку».")+"\n\n— Команда :Расписания",modeKeyboard(human,owner));
  return true;
}
