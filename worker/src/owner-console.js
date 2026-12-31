import {studentLabel} from "./student-commands.js";
import {sender} from "./sender.js";
// Only private owner updates reach the command adapter. Telegram callbacks carry
// catalog indexes, never executable user-supplied commands.
export const consoleLabel="🎛 Консоль";
const who="Укажи @ник или Telegram ID",num="Введи номер",body="Напиши текст сообщения",grp="Укажи группу",fac="Укажи короткое название факультета, например фгп";
const themes="гламур брутал чемпион волонтёр цска нокия океан закат мята лаванда графит вишня дьявол мгу трамп путин снять".split(" ");
const pages={
  stats:["📊 Аналитика",[
    ["Общая статистика","stats"],["Новые сегодня","whonew"],["Кто открывал","who"],["Найти по группе","who",[grp]],["Режим преподавателя","who преп"],["Визиты человека","visits",[who]],["По рекламе","ads"],["Факультеты","faculties"],["Запросы к ИИ","aistats"]]],
  mail:["✉️ Сообщения",[
    ["Читать входящие","messages",["Сколько сообщений показать?"],false,["5","10","15","30","40"]],["Разобрать файлы","inbox",[],true],
    ["Написать лично","dm",[who,body],true],["Ответ студенту","say",["Введи Telegram ID",body],true],["Список чатов","say"],["Написать в чат","@chat",["Название чата или его ID",body]],["Объявление","notice",["Группа, курс, @ник или все",body],true],["Снять объявление","unnotice",[num+" объявления или все"],true],["Объявления","notice"],["Включить дежурство","onduty",[],true],["Снять с дежурства","offduty",[],true]]],
  casts:["📣 Рассылки",[
    ["Всем","broadcast",[body]],["Студентам","broadcast #студенты",[body]],["Вузу","broadcast #вуз:",["Короткое название вуза",body]],["Факультету","broadcast #",[fac,body]],["Курсу","broadcast #",[fac,"Выбери курс",body]],["Группе","broadcast #",[fac,grp,body]],["Кроме факультета","broadcast #-",[fac,body]],["Обновление ФГП","updated"],["ФГП с текстом","updated",[body]],["История","casts"],["Остановить рассылку","stopcast",[],true],["Факультеты","faculties"]]],
  study:["📚 Расписание",[
    ["Сегодня","today"],["Завтра","tomorrow"],["Ближайший день","widget"],["Очереди","queues"],["Очередь группы","queues",[grp]],["Отменить пару","cancel",["Группа, дата, пара и причина. Например 311гэу завтра 3 Болезнь"],true],["Вернуть пару","uncancel",[num+" отмены"],true],["Отмены","cancel"],["Заменить пару","change",["Например 311гэу 22.09 3 ауд 614"],true],["Убрать замену","unchange",[num+" замены"],true],["Замены","change"],["Важные пары","important"],["Отметить важным","important",["Фамилия или предмет и название"],true],["Снять отметку","unimportant",["Фамилия или предмет и название"],true],["Импорт CSV в бету","import",["Код факультета, курс и группа, например msu-hist 1 101","Прикрепи файл CSV"],true],["🧭 Моё меню","menu"]]],
  people:["👥 Пользователи",[
    ["Список старост","starosta"],["Назначить старосту","starosta",[grp,who],true],["Снять старосту","unstarosta",[who+" и при необходимости группу"],true],
    ["Кто в теневом бане","shadowbans"],["Выдать теневой бан","shadowban",[who],true],["Снять теневой бан","unshadowban",[who],true],["Номер страницы","shadowbans",[num+" страницы"]],
    ["Кто в обычном бане","blocks"],["Выдать обычный бан","block",["Укажи @ник, ID, группу или курс. Можно добавить срок в днях и причину. Без срока бан бессрочный."],true],["Снять обычный бан","unblock",["Кому открыть доступ? Укажи @ник, ID, группу или курс."],true],
    ["Писали боту","@bot"],["Открывали расписание","@app"],["Писали, но не открывали","@onlybot"],["Открывали, но не писали","@onlyapp"],
    ["Найти человека","visits",[who]],["Старосты","@heads"],["Баны","@bans"],["Диагностика уведомлений","visits",[who]]
  ]],
  heads:["Старосты",[]],
  bans:["🚫 Баны",[]],
  shadow:["Теневой бан",[]],
  regular:["Обычный бан",[]],
  forum:["💬 Подслушка",[
    ["Посты","forum"],["Статистика","fstats"],["Узнать автора","fwho",["Номер поста или ответа, например r5"]],["Удалить пост","fdel",["Номер поста или ответа, например r5"],true],["Бан в Подслушке","fban",["Номер поста, дни и причина"],true],["Карма","karma",[who,"Сколько добавить или снять? Например −5 или 25"],true],["Роли","froles"],["Модераторы","@roles"],["Проверка постов","@review"],["Открыть","fopen",[],true],["Закрыть","fclose"],["Удалить все посты","fclear"]]],
  roles:["Роли Подслушки",[["Назначить модератора","fmod",[who],true],["Снять модератора","funmod",[who],true],["Добавить тестера","ftester",[who],true],["Убрать тестера","funtester",[who],true],["Только тестеры","forum testers",[],true],["Доступ всем","forum all",[],true]]],
  review:["Проверка публикаций",[["Первый пост · вкл","forum newbie on",[],true],["Первый пост · выкл","forum newbie off",[],true],["Фото всех","forum photo all",[],true],["Фото новичков","forum photo new",[],true],["Без проверки фото","forum photo off",[],true]]],
  comments:["📝 Комментарии",[["Комментарии","comments"],["Удалить комментарий","delcomment",[num+" комментария"],true],["Список банов","bans"],["Запретить писать","ban",["Ник или ID, дни и причина. Без срока — навсегда"],true],["Разрешить писать","unban",[who],true]]],
  look:["🎨 Оформление",[["Темы","themes"],["Сменить тему","theme",["Укажи @ник, группу, курс или все","Выбери тему"],true,themes],["Приветствия","hellos"],["Задать приветствие","hello",["Укажи @ник, группу, курс или все",body],true],["Убрать приветствие","hello",["Для кого убрать приветствие?"],true],["Сезонная тема","winter"],["Включить зиму","winter on",[],true],["Вернуть темы","winter off",[],true]]],
  games:["🎮 Игры",[["Турнир 2048","g2048"],["Начать турнир","g2048 start",[],true],["Скрыть турнир","g2048 stop",[],true],["Рефералы","ref"],["Начать акцию","ref start",[],true],["Завершить акцию","ref stop",[],true],["Кликер","clicker"],["Убрать игрока","clicker ban",["ID игрока"],true],["Вернуть игрока","clicker unban",["ID игрока"],true]]],
  ai:["✨ Помощник",[["Спросить Gemini","@gemini",["Напиши вопрос до 480 символов"]],["Спросить помощника","ai",["Напиши вопрос"]],["Очистить диалог","reset",[],true],["Статистика ИИ","aistats"],["Режим ИИ","ai_on"],["Режим человека","human"],["Состояние ИИ","aihealth"],["Где ИИ ошибается","aiproblems"]]],
  service:["⚙️ Сервис",[["Бета","beta"],["Приветствие бота","start"],["Ключ чтения","readkey",[],true],["Мои данные","forget"],["Удалить мои данные","forget да",[],true],["Подключить чат","watch",["ID группы с минусом"],true],["Отключить чат","unwatch",["ID группы с минусом"],true],["Кнопки пар в чат","pairs",["ID группы с минусом"],true]]]
};
const btn=(text,data)=>({text,callback_data:"oc:"+data});
const rows=list=>list.reduce((a,b,i)=>{if(i%2===0)a.push([]);a.at(-1).push(b);return a},[]);
// Keep original indexes for messages sent by older versions.
const items=pages.people[1];
pages.heads[1]=items.slice(0,3);
pages.shadow[1]=[items[4],items[5],items[3]];
pages.regular[1]=[items[8],items[9],items[7]];
pages.bans[1]=[["Теневой бан","@shadow"],["Обычный бан","@regular"],
  ["Комментарии","@bancomments"],["Подслушка","@banforum"]];
const roots=["people","bans","stats","mail","casts","study","forum","comments","look","games","ai","service"];
const parents={roles:"forum",review:"forum",heads:"people",shadow:"bans",regular:"bans",bancomments:"bans",banforum:"bans"};
pages.bancomments=["Баны в комментариях",pages.comments[1].slice(2)];
pages.banforum=["Бан в Подслушке",[pages.forum[1][4]]];
const descriptions={
  people:"Здесь можно найти человека и проверить, пользовался ли он расписанием. Учитываются только записи с Telegram ID.",
  bans:"Теневой бан закрывает расписание без уведомления о бане.\n\nОбычный бан показывает экран блокировки.\n\nЗапреты в комментариях и Подслушке действуют отдельно.",
  shadow:"Только для одного человека. Вместо расписания появится ошибка загрузки. Действует до снятия.",
  regular:"Пользователь увидит блокировку. Можно выбрать человека, группу или курс и указать срок.",
  bancomments:"Бан запрещает писать комментарии к парам. Другие разделы остаются доступны.",
  banforum:"Бан за пост удаляет публикацию и ограничивает автора в Подслушке.",
  comments:"Здесь можно запретить писать комментарии к парам. Расписание останется доступным.",
  forum:"Публикации, модераторы и доступ к Подслушке. Бан за пост удаляет публикацию.",
  stats:"Новые сегодня — те, кто впервые открыл расписание с полуночи по Москве.",
  casts:"Выбери получателей. Перед отправкой проверь текст и число адресатов.",
  mail:"Входящие и ответы студентам, сообщения в группы и объявления."
};
const home=btn("⌂ Консоль","home");
const nav=page=>[btn("‹ Назад",page),...(page==="home"?[]:[home])];
let current;
async function dashboard(db){
  const now=Date.now(),since=now-86400000;
  const count=async(sql,arg)=>{
    try{return (await db.prepare(sql).bind(arg).first()).n}catch{return "—"}
  };
  const [drafts,waiting,heads,active,metrics]=await Promise.all([
    count("SELECT count(*) n FROM intake_drafts WHERE expires>?",now),
    count("SELECT count(*) n FROM intake_waiting WHERE expires>?",now),
    count("SELECT count(*) n FROM starosta_requests WHERE status=?","new"),
    count("SELECT count(DISTINCT tg_id) n FROM people WHERE tg_id>0 AND last>=?",new Date(since).toISOString()),
    (async()=>{try{return await db.prepare("SELECT count(*) n,count(CASE WHEN status='уточнение' THEN 1 END) clarify,count(CASE WHEN status='сбой' THEN 1 END) failed,count(CASE WHEN topic='Подключение расписания' THEN 1 END) uploads FROM study_metrics WHERE at>=?").bind(since).first()}catch{return null}})()
  ]);
  return ["🎛 Консоль владельца","","Сейчас","Черновики на подтверждение · "+drafts,"В обработке или ждут данных · "+waiting,"Заявки старост · "+heads,"","За 24 часа","Открывали расписание · "+active,"Прислали материалов · "+(metrics?.uploads??"—"),"Обращения к помощнику · "+(metrics?.n??"—"),"Уточнения · "+(metrics?.clarify??"—")+"   Сбои модели · "+(metrics?.failed??"—")].join("\n");
}
function menu(page){
  const p=pages[page];
  if(!p)return ["🎛 Консоль владельца\nВыбери раздел",rows(roots.map(k=>btn(pages[k][0],k)))];
  const key=i=>btn(p[1][i][0],page+"."+i);
  const layout=page==="people"?[[key(14),key(15)],[key(17)],[key(10)],[key(11)],[key(12)],[key(13)]]
    :["regular","shadow","heads","bancomments","banforum"].includes(page)?p[1].map((_,i)=>[key(i)]):rows(p[1].map((_,i)=>key(i)));
  return [[p[0],descriptions[page]].filter(Boolean).join("\n\n"),[...layout,nav(parents[page]||"home")]];
}
const panelKey=Symbol("owner console");
const ttl=10*60*1000;
const libraries={
  "@bot":["Писали боту","users","id",""],
  "@app":["Открывали расписание","people","tg_id",""],
  "@onlybot":["Писали боту, открытий не найдено","users","id","AND t.id NOT IN (SELECT tg_id FROM people WHERE tg_id>0)"],
  "@onlyapp":["Открывали расписание, сообщений боту нет","people","tg_id","AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id=t.tg_id)"]
};
async function directory(db,code,page,show){
  const [label,table,key,where]=libraries[code];
  const source=" FROM "+table+" t WHERE "+key+">0 "+where;
  const {n}=await db.prepare("SELECT count(DISTINCT "+key+") AS n"+source).first();
  const pages=Math.max(1,Math.ceil(n/12));
  page=Math.max(1,Math.min(page,pages));
  const {results}=await db.prepare("SELECT "+key+" AS id,name,username,MAX(last) AS recent"+source+
    " GROUP BY "+key+" ORDER BY recent DESC,id DESC LIMIT 12 OFFSET ?").bind((page-1)*12).all();
  const list=results.map((r,i)=>((page-1)*12+i+1)+". "+sender(r)).join("\n");
  const arrows=[];
  const to=(label,num)=>btn(label,"dir:"+code.slice(1)+":"+num);
  if(page>1)arrows.push(to("‹ Ранее",page-1));
  if(page<pages)arrows.push(to("Далее ›",page+1));
  return show(label+" · "+n+(pages>1?"\nСтраница "+page+" из "+pages:"")+"\n\n"+(list||"Таких записей пока нет.")+
    "\n\nПо данным бота с Telegram ID. Анонимные заходы на сайт не учитываются.",
    [...(arrows.length?[arrows]:[]),nav("people")]);
}

// Only an unforgeable per-update marker enables this adapter. The original
// transport remains in use for other chats, deliveries and background tasks.
let reportPages;
async function display(call,token,id,message,payload){
  const data={...payload,chat_id:id};
  if(message){
    const result=await call(token,"editMessageText",{...data,message_id:message});
    if(result.ok)return result;
    const error=await result.clone?.().json().catch(()=>null);
    if(/message is not modified/i.test(error?.description||""))return Response.json({ok:true,result:{message_id:message}});
    if(/message is too long|can't parse entities|message text is empty/i.test(error?.description||"")){
      const back=data.reply_markup?.inline_keyboard?.at(-1);
      return call(token,"editMessageText",{chat_id:id,message_id:message,text:"Не удалось показать ответ целиком. Уточни запрос.",
        reply_markup:{inline_keyboard:[back||nav("home")]}});
    }
    if(!/message to edit not found|message can't be edited/i.test(error?.description||""))return result;
  }
  return call(token,"sendMessage",{...data,protect_content:true});
}
function pagePayload(entry,i){
  const buttons=[];
  if(i)buttons.push(btn("‹ Ранее","report:"+entry.token+":"+(i-1)));
  if(i+1<entry.pages.length)buttons.push(btn("Далее ›","report:"+entry.token+":"+(i+1)));
  const p=entry.pages[i];
  return {...p,reply_markup:{inline_keyboard:[...(p.reply_markup?.inline_keyboard||[]),...(buttons.length?[buttons]:[]),nav(entry.page)]}};
}
export function consoleTransport(update,call){
  const panel=update[panelKey];
  if(!panel)return call;
  const {id,message,page}=panel;
  const send=async(token,method,payload)=>{
    if(String(payload.chat_id)!==String(id)||!["sendMessage","editMessageText","editMessageReplyMarkup"].includes(method)
      ||(method!=="sendMessage"&&payload.message_id!==message))return call(token,method,payload);
    if(method==="editMessageReplyMarkup"){
      return call(token,method,{...payload,reply_markup:{inline_keyboard:[...(payload.reply_markup?.inline_keyboard||[]),nav(page)]}});
    }
    const {text,parse_mode,entities,link_preview_options,reply_markup}=payload;
    const p={text,parse_mode,entities,link_preview_options,reply_markup};
    return display(call,token,id,message,pagePayload({pages:[p],page},0));
  };
  // Display an entire result with a single edit, even for 40 long incoming messages.
  send.pages=(token,pages)=>{
    const entry={id,message,page,pages,token:crypto.randomUUID().slice(0,12),until:Date.now()+ttl};
    if(pages.length>1){
      reportPages=entry;
      const timer=setTimeout(()=>{if(reportPages===entry)reportPages=null},ttl);
      timer?.unref?.();
    }
    return display(call,token,id,message,pagePayload(entry,0));
  };
  return send;
}
function build(s){
  const [label,cmd,questions]=s.item;
  const args=s.args.slice();
  if(cmd==="@chat")return "Напиши в чат "+args[0]+": "+args[1];
  if(cmd==="@gemini")return "Gemini, "+args[0];
  if(cmd==="hello"&&questions.length===1)args.push("снять");
  if(cmd==="karma")args[1]=args[1].replace("−","-");
  if(cmd.startsWith("broadcast #")&&cmd!=="broadcast #студенты"){
    args[0]=args[0].replace(/^#/,"");
    if(label==="Курсу")args[1]=(args[1].startsWith("маг:")?"":"курс:")+args[1];
    if(label==="Группе")args[1]="гр:"+args[1];
    return "/"+cmd+args.join(" ");
  }
  return ["/"+cmd,...args].join(" ");
}
export async function ownerConsole(env,update,call,groupAction){
  const cb=update.callback_query,m=cb?.message||update.message,actor=cb?.from||m?.from;
  const id=env.OWNER_ID;
  if(!id||m?.chat?.type!=="private"||String(actor?.id)!==String(id)||String(m.chat.id)!==String(id)||actor.is_bot||m.forward_origin||m.forward_date||m.via_bot)return false;
  const text=m.text?.trim()||"";
  const start=!cb&&[consoleLabel,"/console","/start console","Консоль"].includes(text);
  if(cb&&!cb.data?.startsWith("oc:")){
    const back=cb.message?.reply_markup?.inline_keyboard?.at(-1)?.[0];
    const parent=back?.callback_data?.slice(3);
    if(back?.text==="‹ Назад"&&back.callback_data?.startsWith("oc:")&&Object.hasOwn(pages,parent))
      update[panelKey]={id:m.chat.id,message:m.message_id,page:parent};
    return false;
  }
  if(current&&current.until<Date.now())current=null;
  if(!cb&&!start&&!current)return false;
  if(!cb&&!start&&(m.reply_to_message||m.forward_from||m.is_automatic_forward))return false;
  const api=(method,payload)=>call(env.BOT_TOKEN,method,payload);
  const message=cb?m.message_id:start?null:current?.message;
  const show=async (title,keyboard)=>{
    const result=await display(call,env.BOT_TOKEN,m.chat.id,message,{text:title,reply_markup:{inline_keyboard:keyboard}});
    if(current&&result.ok&&result.clone){
      const json=await result.clone().json().catch(()=>null);
      if(json?.result?.message_id)current.message=json.result.message_id;
    }
    return true;
  };
  const data=start?"home":cb?.data.slice(3);
  if(cb)void api("answerCallbackQuery",{callback_query_id:cb.id}).catch(()=>{});
  const banPage=/^shadowlist:([1-9]\d{0,7})$/.exec(data);
  if(banPage){
    current=null;
    update[panelKey]={id:m.chat.id,message,page:"shadow"};
    update.message={chat:m.chat,from:actor,message_id:message,text:"/shadowbans "+banPage[1]};
    delete update.callback_query;
    return false;
  }
  const dir=/^dir:(bot|app|onlyapp|onlybot):(\d{1,9})$/.exec(data);
  if(dir){current=null;return directory(env.STATS,"@"+dir[1],Number(dir[2]),show)}
  const report=/^report:([a-f0-9-]+):(\d+)$/.exec(data);
  if(report){
    const r=reportPages,i=Number(report[2]);
    if(!r||r.until<Date.now()||r.message!==message||r.id!==m.chat.id||r.token!==report[1]||!r.pages[i])
      return show("Список устарел. Открой раздел ещё раз.",[nav("home")]);
    await display(call,env.BOT_TOKEN,m.chat.id,message,pagePayload(r,i));
    return true;
  }
  if(start&&text==="/start console"){
    await api("sendMessage",{chat_id:id,text:"Консоль закреплена на клавиатуре.",reply_markup:{keyboard:[[{text:"☀️ Сегодня"},{text:"🌙 Завтра"}],[{text:studentLabel},{text:consoleLabel}]],resize_keyboard:true,is_persistent:true}});
  }
  if(data==="home"||Object.hasOwn(pages,data)){
    current=null;
    reportPages=null;
    const [title,buttons]=menu(data);
    return show(data==="home"?await dashboard(env.STATS):title,buttons);
  }
  const [page,n]=data?.split(".")||[];
  let s=current;
  if(Object.hasOwn(pages,page)&&/^\d+$/.test(n)&&pages[page][1][n]){
    const item=pages[page][1][n];
    current=null;
    if(Object.hasOwn(libraries,item[1]))return directory(env.STATS,item[1],1,show);
    if(item[1].startsWith("@")&&Object.hasOwn(pages,item[1].slice(1)))return show(...menu(item[1].slice(1)));
    s=current={page,item,message,args:[],token:crypto.randomUUID().slice(0,12),until:Date.now()+600000};
  }else{
    if(!cb&&(text.startsWith("/")||text===studentLabel||/^(☀️|🌙|💬|🤖)/u.test(text))){current=null;return false}
    if(!s||s.until<Date.now()||s.owner!==id||cb&&(data.split(":")[1]!==s.token||message!==s.message)){
      if(s&&s.message===message)return true;
      return show("Этот шаг уже завершён. Выбери действие заново.",[nav("home")]);
    }
    if(data==="back:"+s.token){
      s.ready=false;
      s.args.pop();
      delete s.media;
    }else if(s.ready){
      if(data!=="ok:"+s.token)return cb?true:false;
    }else{
      if(cb){
        const v=s.options?.[Number(data.split(":")[2])];
        if(!data.startsWith("pick:")||v===undefined)return true;
        s.args.push(s.values?.[Number(data.split(":")[2])]??v);
      }else{
        const media=s.item[1].startsWith("broadcast")&&s.args.length===s.item[2].length-1&&(m.photo||m.video||m.animation||m.document);
        const file=s.item[1]==="import"&&s.args.length===1;
        if(file&&!m.document||!file&&!media&&!text||s.options&&!s.manual)return show("Используй кнопки или пришли запрошенные данные.",[...rows((s.options||[]).map((v,j)=>btn(v,"pick:"+s.token+":"+j))),nav(s.page)]);
        if(media||file)s.media=m;
        s.args.push(file?"":media?(m.caption||""):text);
      }
    }
  }
  s.owner=id;
  const [label,cmd,questions=[],confirm,options]=s.item;
  const back=()=>s.args.length?[btn("‹ Назад","back:"+s.token),btn("Отмена",s.page)]:nav(s.page);
  if(s.args.length<questions.length){
    const i=s.args.length;
    s.options=questions[i]==="Выбери курс"?["1","2","3","4","5","6","маг:1","маг:2"]:i===questions.length-1?options:null;
    s.manual=false;
    s.values=null;
    if(i===0&&["watch","unwatch","pairs","@chat"].includes(cmd)){
      const chats=(await env.STATS.prepare("SELECT chat_id,title FROM bot_chats ORDER BY seen DESC LIMIT 16").all().catch(()=>({results:[]}))).results.filter(c=>/^-\d+$/.test(c.chat_id));
      s.manual=true;
      s.values=chats.map(c=>String(c.chat_id));
      s.options=chats.map(c=>(c.title||String(c.chat_id)).slice(0,29));
    }
    if(questions[i]===fac){
      const tenants=globalThis.SCHEDULE_READ_DATA?.("data/tenants.json")||[];
      const picked=tenants.filter(t=>t.short&&t.id).slice(0,16);
      s.manual=true;
      s.values=picked.map(t=>t.id);
      s.options=picked.map(t=>(t.university+" · "+t.short).slice(0,30));
    }
    s.token=crypto.randomUUID().slice(0,12);
    return show(label+(questions.length>1?" · шаг "+(i+1)+" из "+questions.length:"")+"\n\n"+questions[i]+(cmd.startsWith("broadcast")&&i===questions.length-1?" или прикрепи медиа с подписью.":""),
      [...rows((s.options||[]).map((v,j)=>btn(v,"pick:"+s.token+":"+j))),back()]);
  }
  const line=build(s).trim();
  if(s.item[1].startsWith("broadcast")&&s.item[2].length>1&&s.args.slice(0,-1).some(a=>!/^#?[\p{L}\d_:.-]+$/u.test(a))){
    current=null;return show("Проверь код аудитории. Ничего не отправлено.",[nav(s.page)]);
  }
  if(cmd==="dm"&&!/^(?:@\w+|\d{3,})$/.test(s.args[0])){current=null;return show("Проверь @ник или ID. Ничего не отправлено.",[nav(s.page)])}
  if(cmd==="say"&&s.args.length&&!/^\d{3,}$/.test(s.args[0])){current=null;return show("Укажи числовой ID студента.",[nav(s.page)])}
  if(line.length>4000||s.media&&line.length>1024){current=null;return show("Слишком длинный текст. Сократи сообщение.",[nav(s.page)])}
  if(confirm&&!s.ready){
    s.ready=true;
    s.token=crypto.randomUUID().slice(0,12);
    const note=["shadowban","block","fban","ban"].includes(cmd)?descriptions[s.page]+"\n\n":"";
    return show(label+" · подтвердить?\n\n"+note+(s.args.join("\n").trim()||(cmd==="forget да"?"Личные данные будут стёрты без возможности восстановления.":"Подтверди выбранное действие."))+
      (cmd==="readkey"?"\nПрежний ключ перестанет работать.":""),[[btn("Подтвердить","ok:"+s.token)],back()]);
  }
  current=null;
  update[panelKey]={id:m.chat.id,message,page:s.page};
  if(["watch","unwatch","pairs"].includes(cmd)){
    if(!/^-\d+$/.test(s.args[0]))return show("Нужен отрицательный ID группы.",[nav(s.page)]);
    return groupAction(cmd,s.args[0],(text)=>show(text,[nav(s.page)]),consoleTransport(update,call));
  }
  update.message=s.media?{...s.media,caption:line,caption_entities:[]}:{message_id:m.message_id,date:Math.floor(Date.now()/1000),chat:m.chat,from:actor,text:line};
  delete update.callback_query;
  return false;
}
