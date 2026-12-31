import {studentCommands,studentLabel} from "./student-commands.js";
import {agendaReply} from "./study-agenda.js";
import {displayDay,moveDay,clockMinutes} from "./study-time.js";
import {datesReply,windowFor} from "./study-tools.js";
import {remember,humanMode} from "./study-dialog.js";
import {events,propose,onDate,occupied,leads} from "./planner.js";
import {taskLead,setTaskLead} from "./task-alerts.js";
import {roomQuestion} from "./room-question.js";
import {scheduleOf,dayPayload} from "./widget.js";

const sign="\n\n— Команда :Расписания";
const button=(text,action)=>({text,callback_data:"sd:"+action});
const back=[button("‹ Меню","menu")];
const days=["Пн","Вт","Ср","Чт","Пт","Сб","Вс"];
const topics={session:"сессия",exams:"экзамены",credits:"зачёты",consult:"консультации",last:"последний экзамен",deadlines:"дедлайны"};
const daily=new Set(["brief","day","changes","focus","gaps"]);
const missing="Сначала выбери группу в приложении. Если группа уже выбрана, открой расписание в Telegram для синхронизации.";
const routes=new Set(["personal",...Object.keys(studentCommands),...Object.keys(topics),"day","upload","remaining"]);
const pairRows=items=>Array.from({length:Math.ceil(items.length/2)},(_,i)=>items.slice(i*2,i*2+2));
const safeText = data => data.length>3900 ? data.slice(0,3870).split("\n").slice(0,-1).join("\n")+"\n… Показана часть записей." : data;

// Only reminder preferences can be changed here. Recipient and rights come
// from the signed private update. No arbitrary command dispatch from callbacks.
export function menuAction(text){
  if([studentLabel,"/start menu"].includes(text))return "menu";
  const cmd=text.match(/^\/([a-z]+)(?:@FGPshedulebot)?$/i)?.[1]?.toLowerCase();
  return Object.hasOwn(studentCommands,cmd)?cmd:null;
}
function root(human){
  return {text:"🧭 Меню расписания\n\n"+(human?"Свободные сообщения идут команде. Кнопки работают и без ИИ.":"Нажми кнопку или задай вопрос своими словами. Например, «Где следующая пара?»"),
    rows:[
      [button("Сейчас","now"),button("Следующая пара","next")],
      [button("Мой день","brief"),button("Неделя","week")],
      [button("Окна","gaps"),button("Аудитории","rooms")],
      [button("Сессия","session"),button("Дедлайны","deadlines")],
      [button("Мои дела","tasks"),button("45 минут на учёбу","focus")],
      [button("Отмены и замены","changes"),button("Уведомления","reminders")],
      [button("Прислать расписание","upload"),button("Как пользоваться","help")],
      [{text:"🎛 Консоль владельца",callback_data:"oc:home"}]
    ]};
}

function dateRow(action,day,now){
  const adjacent=n=>moveDay(day,n);
  const label=n=>adjacent(n)===now.day?"Сегодня":adjacent(n)===moveDay(now.day,1)?"Завтра":displayDay(adjacent(n)).slice(0,5);
  const nav=[];
  if(day>moveDay(now.day,action==="focus"?0:-90))nav.push(button("‹ "+label(-1),action+":"+adjacent(-1)));
  if(Math.abs(Date.parse(now.day)-Date.parse(day))>86400000)nav.push(button("Сегодня",action));
  if(day<moveDay(now.day,180))nav.push(button(label(1)+" ›",action+":"+adjacent(1)));
  return nav;
}
async function weekView(day,getDay){
  const monday=moveDay(day,1-(new Date(day).getUTCDay()||7));
  const lines=[],buttons=[];
  let total=0,unknown=0;
  for(const [i,name] of days.entries()){
    const date=moveDay(monday,i);
    const data=await getDay(date);
    if(data.e)return {text:missing,rows:[back]};
    const active=data.l.filter(r=>r[4]!==1);
    const starts=[...new Set(active.map(r=>r[0]).filter(Boolean))].sort();
    const ends=active.map(r=>r[1]).filter(Boolean).sort();
    const untimed=active.filter(r=>!r[0]).length;
    const summary=starts.length?starts[0]+(ends.length===active.length?"–"+ends.at(-1):"")+" · "+starts.length:"";
    const title=name+" "+displayDay(date).slice(0,5);
    lines.push(title+"   "+(active.length?[summary,untimed?"без времени · "+untimed:""].filter(Boolean).join(" · "):"нет занятий"));
    total+=starts.length;
    unknown+=untimed;
    buttons.push(button(title,"day:"+date));
  }
  const nav=[button("‹ Неделя","week:"+moveDay(monday,-7)),button("Текущая","week"),button("Неделя ›","week:"+moveDay(monday,7))];
  return {text:"Занятий по времени — "+total+(unknown?" · без времени — "+unknown:"")+"\n\n"+lines.join("\n")+"\n\nВыбери день для подробностей.",
    rows:[...pairRows(buttons),nav,back]};
}

export async function studyWindow(db,id,day,now,data){
  if(data.e)return missing;
  const mine=occupied((await events(db,id)).items,day);
  const rows=data.l.filter(r=>r[4]!==1).map(([start,end])=>({start,end}));
  const busy=[...rows,...mine];
  const title="45 минут на учёбу · "+displayDay(day)+"\n\n";
  if(busy.some(e=>!((e.end==="24:00"?1440:clockMinutes(e.end))>clockMinutes(e.start))))return title+"У части занятий нет точного времени. Не могу надёжно подобрать окно.";
  if(day<now.day)return title+"Выбери сегодняшний или будущий день.";
  const notBefore=day===now.day?clockMinutes(now.hhmm):0;
  const slots=["утром","днём","вечером"].map(period=>windowFor(period,busy,notBefore)).filter(Boolean);
  return title+(slots.length?slots.join("\n")+"\n\nУчёл пары и дела из бота. Перед планированием проверь личный календарь.":"До 22:00 не нашёл подходящего времени.");
}

async function render(env,actor,route,services){
  const {clock,groupTitle,groupOfUser,reminders}=services;
  const id=actor.from.id,db=env.STATS;
  const [action,date,slot]=route.split(":");
  if(action==="menu")return root(await humanMode(db,id));
  if(action==="help")return {text:"Напиши или запиши голосовое до 30 секунд.\n\n«Что у меня сейчас?»\n«Есть ли завтра окно на час?»\n«Когда последний экзамен?» → «А зачёт?»\n«Добавь тренировку завтра с 18:00 до 19:00»\n\nИзменения дел требуют подтверждения. /reset очищает контекст диалога. Если включена связь с командой, сначала нажми «Включить ИИ».",rows:[[button("Как подключить расписание","upload")],back]};
  if(action==="upload")return {text:"Пришли сюда PDF, таблицу, ссылку или чёткие скриншоты. Несколько страниц можно отправить одним альбомом.\n\nУкажи вуз, факультет, курс, группу и период. У таблицы должны быть видны шапка, даты и номера групп. Публикацию подтверждает владелец.",rows:[back]};
  if(action==="personal"){
    const lead=await taskLead(db,id);
    const title=lead?"По умолчанию напомню за "+lead+" мин до начала.":"Все напоминания о делах выключены.";
    const choices=leads.map(n=>button((lead===n?"✓ ":"")+n+" мин","personal:"+n));
    choices.push(button((!lead?"✓ ":"")+"Выключить все","personal:0"));
    return {text:"🔔 Личные дела\n\n"+title+"\n\nРаботают и в выходные, и на каникулах. Для отдельного дела можно выбрать своё время в приложении. Отключение здесь остановит все напоминания о делах.\n\nНа уведомления о парах это не влияет.",
      rows:[...pairRows(choices),[button("‹ Уведомления","reminders"),button("Мои дела","tasks")],back]};
  }
  if(action==="reminders"){
    const lead=await taskLead(db,id);
    const personal=lead?"за "+lead+" мин по умолчанию":"выключены";
    return {text:"🔔 Личные дела · "+personal+"\n\n"+(await reminders(env,id,true))+"\n\nНапоминания о парах можно изменить в настройках приложения.",
      rows:[[button("Настроить личные дела","personal")],[button("Обновить","reminders")],back]};
  }
  const settings=await db.prepare("SELECT grp,shift FROM reminders WHERE tg_id=?").bind(id).first();
  if(action==="tasks")return {text:(await propose(db,id,{action:"list"},{shift:settings?.shift||0})).message+"\n\nЧтобы запланировать дело, напиши «Добавь встречу завтра в 16:00 и напомни за 10 минут».",
    rows:[[button("Напоминания о делах","personal")],[button("Найти 45 минут","focus")],back]};
  if(!settings?.grp)return {text:missing,rows:[[button("Как подключить расписание","upload")],back]};
  const now=clock(settings.shift||0),day=date||now.day;
  if(!Number.isFinite(Date.parse(day))||moveDay(day,0)!==day||day<moveDay(now.day,-90)||day>moveDay(now.day,180))return {text:"Эта дата вне доступного периода. Выбери день заново.",rows:[back]};
  const getDay=d=>dayPayload(env,id,d,groupTitle,true);
  if(action==="week")return weekView(day,getDay);
  if(Object.hasOwn(topics,action)){
    const q=topics[action];
    const text=await datesReply(db,id,q,clock);
    const pending=/Нужен свежий/.test(text);
    const rows=action==="deadlines"?[[button("Мои дела","tasks")]]:[
      [button("Экзамены","exams"),button("Зачёты","credits")],
      [button("Консультации","consult"),button("Последний экзамен","last")],
      [button("Все события","session")]
    ];
    return {text:pending?"Открой расписание в Telegram. В течение 10 минут после запроса я смогу прислать ответ, как только график обновится.":text,rows:[...rows,back],memory:{dates:q,pending}};
  }
  if(action==="rooms"){
    const file=await scheduleOf(settings.grp);
    const slots=(file?.schedule.bells||[]).filter(b=>Number.isInteger(b.n)&&b.n>0&&b.n<=99&&b.start);
    if(slot&&slot!=="now"&&!slots.some(b=>String(b.n)===slot))return {text:"Такой пары в расписании звонков нет.",rows:[back]};
    const q="свободные аудитории "+displayDay(day)+(slot&&slot!=="now"?" на "+slot+" паре":"");
    const text=slot?await roomQuestion(db,q,id,groupOfUser,clock):
      "Аудитории · "+displayDay(day)+"\n\n"+(slots.length?"Выбери пару. Учтены занятия только твоего факультета.":"Нет расписания звонков. Спроси, например, «Свободные аудитории завтра в 12:00?»");
    const rows=pairRows(slots.slice(0,20).map(b=>button(b.n+" · "+b.start,"rooms:"+day+":"+b.n)));
    if(day===now.day)rows.unshift([button("Проверить сейчас","rooms:"+day+":now")]);
    return {text,rows:[...rows,dateRow(action,day,now),back],memory:slot?{room:q}:undefined};
  }
  const rows=[];
  let result;
  if(action==="focus")result={text:await studyWindow(db,id,day,now,await getDay(day))};
  else result=await agendaReply({action,on:day,explicit:!!date,remaining:true},now,getDay);
  if(action==="brief"){
    const mine=onDate((await events(db,id)).items,day);
    if(mine.length)result.text+="\n\nМои дела из бота\n"+mine.map(e=>e.start+"–"+e.end+" · "+e.title).join("\n");
    const due=await datesReply(db,id,"дедлайны "+displayDay(day),clock);
    if(due.startsWith("Дедлайны группы"))result.text+="\n\n"+due;
  }
  if(["now","next","remaining"].includes(action))rows.push([button("Сейчас","now"),button("Дальше","next"),button("Осталось","remaining")]);
  if(action==="day")rows.push([button("‹ К неделе","week:"+day),button("Окна","gaps:"+day)]);
  if(action==="gaps")rows.push([button("Аудитории","rooms:"+day),button("45 минут на учёбу","focus:"+day)]);
  if(daily.has(action))rows.push(dateRow(action,day,now));
  return {text:result.text,rows:[...rows,back],memory:result.agenda?{agenda:result.agenda}:undefined};
}

export async function studentMenu(env,update,call,services){
  const cb=update.callback_query,m=cb?cb.message:update.message,from=cb?cb.from:m?.from;
  const action=cb?cb.data?.startsWith("sd:")&&cb.data.slice(3):menuAction(m?.text?.trim()||"");
  if(!action)return false;
  const api=(method,payload)=>call(env.BOT_TOKEN,method,payload);
  // Pilot access: neither knowing the command nor forwarding a keyboard grants access.
  const valid=m?.chat?.type==="private"&&from?.id===m.chat.id&&services.isOwner(env,from.id)&&
    !from.is_bot&&!m.forward_origin&&!m.forward_date&&!m.forward_from&&!m.is_automatic_forward&&!m.via_bot&&
    (!cb||(m.message_id>0&&(!m.from||String(m.from.id)===env.BOT_TOKEN.split(":")[0])));
  if(cb)void api("answerCallbackQuery",{callback_query_id:cb.id,...(!valid?{text:"Кнопка недоступна."}:{})}).catch(()=>{});
  if(!valid)return !!cb || m?.chat?.type==="private";
  const id=from.id;
  const actor={chat:m.chat,from,message_thread_id:m.message_thread_id};
  const name=action.split(":")[0];
  let panel;
  try{
    if(/^personal:(?:0|5|10|15|30|60)$/.test(action)){
      await setTaskLead(env.STATS,id,Number(action.split(":")[1]));
      panel=await render(env,actor,"personal",services);
    }else if(!/^[a-z]+(?::\d{4}-\d\d-\d\d(?::(?:now|\d{1,2}))?)?$/.test(action)||!routes.has(name))panel={text:"Кнопка устарела. Вернись в меню.",rows:[back]};
    else panel=await render(env,actor,action,services);
  }catch{
    panel={text:"Не удалось загрузить данные. Попробуй ещё раз.",rows:[[button("Повторить",action)],back],failed:true};
  }
  const payload={chat_id:id,text:safeText(panel.text)+sign,reply_markup:{inline_keyboard:panel.rows},link_preview_options:{is_disabled:true}};
  const response=await api(cb?"editMessageText":"sendMessage",cb?{...payload,message_id:m.message_id}:payload);
  const sent=await response.json().catch(()=>({ok:response.ok}));
  const unchanged=sent.description?.includes("message is not modified");
  if(cb&&!sent.ok&&!unchanged&&sent.error_code===400&&/message (?:to edit not found|can't be edited)/i.test(sent.description||"")){
    const copy=await api("sendMessage",payload);
    if(!copy.ok)return true;
  }else if(!sent.ok&&!unchanged)return true;
  if(panel.memory)remember(actor,panel.memory);
  return true;
}
