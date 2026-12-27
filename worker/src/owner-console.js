// Only private owner updates reach the command adapter. Telegram callbacks carry
// catalog indexes, never executable user-supplied commands.
export const consoleLabel="🎛 Консоль";
const who="Укажи @ник или Telegram ID",num="Введи номер",body="Напиши текст сообщения",grp="Укажи группу",fac="Укажи короткое название факультета, например фгп";
const themes="гламур брутал чемпион волонтёр цска нокия океан закат мята лаванда графит вишня дьявол мгу трамп путин снять".split(" ");
const pages={
  stats:["📊 Аналитика",[
    ["Сводка","stats"],["Новые","whonew"],["Посетители","who"],["По группе","who",[grp]],["Преподаватели","who преп"],["Визиты","visits"],["По рекламе","ads"],["Факультеты","faculties"],["Запросы к ИИ","aistats"]]],
  mail:["✉️ Сообщения",[
    ["Входящие","messages",["Сколько сообщений показать?"],false,["5","10","15","30","40"]],["Файлы","inbox",[],true],
    ["В личку","dm",[who,body],true],["Ответ студенту","say",["Введи Telegram ID",body],true],["Список чатов","say"],["В чат","@chat",["Название чата или его ID",body]],["Объявление","notice",["Группа, курс, @ник или все",body],true],["Снять объявление","unnotice",[num+" объявления или все"],true],["Объявления","notice"],["Включить дежурство","onduty",[],true],["Выключить","offduty",[],true]]],
  casts:["📣 Рассылки",[
    ["Всем","broadcast",[body]],["Студентам","broadcast #студенты",[body]],["Вузу","broadcast #вуз:",["Короткое название вуза",body]],["Факультету","broadcast #",[fac,body]],["Курсу","broadcast #",[fac,"Выбери курс",body]],["Группе","broadcast #",[fac,grp,body]],["Кроме факультета","broadcast #-",[fac,body]],["Обновление ФГП","updated"],["ФГП с текстом","updated",[body]],["История","casts"],["Остановить","stopcast",[],true],["Факультеты","faculties"]]],
  study:["📚 Расписание",[
    ["Сегодня","today"],["Завтра","tomorrow"],["Виджет дня","widget"],["Очереди","queues"],["Очередь группы","queues",[grp]],["Отменить пару","cancel",["Группа, дата, пара и причина. Например 311гэу завтра 3 Болезнь"],true],["Вернуть пару","uncancel",[num+" отмены"],true],["Отмены","cancel"],["Заменить пару","change",["Например 311гэу 22.09 3 ауд 614"],true],["Убрать замену","unchange",[num+" замены"],true],["Замены","change"],["Важные","important"],["Отметить","important",["Фамилия или предмет и название"],true],["Снять отметку","unimportant",["Фамилия или предмет и название"],true],["Импорт CSV в бету","import",["Код факультета, курс и группа, например msu-hist 1 101","Прикрепи файл CSV"],true]]],
  people:["👥 Пользователи",[
    ["Старосты","starosta"],["Назначить","starosta",[grp,who],true],["Снять старосту","unstarosta",[who+" и при необходимости группу"],true],["Ограничения","shadowbans"],["Закрыть доступ","shadowban",[who],true],["Вернуть доступ","unshadowban",[who],true],["Страница списка","shadowbans",[num+" страницы"]],["Блокировки","blocks"],["Блокировать","block",["Получатель, срок в днях и причина. Без срока — навсегда"],true],["Разблокировать","unblock",["Укажи получателя"],true]]],
  forum:["💬 Подслушка",[
    ["Посты","forum"],["Статистика","fstats"],["Автор","fwho",["Номер поста или ответа, например r5"]],["Удалить","fdel",["Номер поста или ответа, например r5"],true],["Удалить и бан","fban",["Номер поста, дни и причина"],true],["Карма","karma",[who,"Сколько добавить или снять? Например −5 или 25"],true],["Роли","froles"],["Модераторы","@roles"],["Проверка постов","@review"],["Открыть","fopen",[],true],["Закрыть","fclose"],["Очистить","fclear"]]],
  roles:["Роли Подслушки",[["Назначить модератора","fmod",[who],true],["Снять модератора","funmod",[who],true],["Добавить тестера","ftester",[who],true],["Убрать тестера","funtester",[who],true],["Только тестеры","forum testers",[],true],["Доступ всем","forum all",[],true]]],
  review:["Проверка публикаций",[["Первый пост · вкл","forum newbie on",[],true],["Первый пост · выкл","forum newbie off",[],true],["Фото всех","forum photo all",[],true],["Фото новичков","forum photo new",[],true],["Без проверки фото","forum photo off",[],true]]],
  comments:["📝 Комментарии",[["Комментарии","comments"],["Удалить","delcomment",[num+" комментария"],true],["Баны","bans"],["Запретить писать","ban",["Ник или ID, дни и причина. Без срока — навсегда"],true],["Снять бан","unban",[who],true]]],
  look:["🎨 Оформление",[["Темы","themes"],["Сменить тему","theme",["Укажи @ник, группу, курс или все","Выбери тему"],true,themes],["Приветствия","hellos"],["Задать приветствие","hello",["Укажи @ник, группу, курс или все",body],true],["Убрать приветствие","hello",["Для кого убрать приветствие?"],true],["Сезонная тема","winter"],["Включить зиму","winter on",[],true],["Вернуть темы","winter off",[],true]]],
  games:["🎮 Игры",[["Турнир 2048","g2048"],["Начать турнир","g2048 start",[],true],["Скрыть турнир","g2048 stop",[],true],["Рефералы","ref"],["Начать акцию","ref start",[],true],["Завершить акцию","ref stop",[],true],["Кликер","clicker"],["Убрать игрока","clicker ban",["ID игрока"],true],["Вернуть игрока","clicker unban",["ID игрока"],true]]],
  ai:["✨ Помощник",[["Спросить Gemini","@gemini",["Напиши вопрос до 480 символов"]],["Спросить ИИ","ai",["Напиши вопрос"]],["Очистить диалог","reset",[],true],["Статистика ИИ","aistats"],["Режим ИИ","ai_on"],["Режим человека","human"]]],
  service:["⚙️ Сервис",[["Бета","beta"],["Открыть бота","start"],["Ключ чтения","readkey",[],true],["Мои данные","forget"],["Удалить мои данные","forget да",[],true],["Подключить чат","watch",["ID группы с минусом"],true],["Отключить чат","unwatch",["ID группы с минусом"],true],["Кнопки пар в чат","pairs",["ID группы с минусом"],true]]]
};
const btn=(text,data)=>({text,callback_data:"oc:"+data});
const rows=list=>list.reduce((a,b,i)=>{if(i%2===0)a.push([]);a.at(-1).push(b);return a},[]);
const roots=Object.keys(pages).filter(k=>!["roles","review"].includes(k));
const home=btn("⌂ Консоль","home");
let current;
function menu(page){
  const p=pages[page];
  if(!p)return ["🎛 Консоль владельца\nВыбери раздел",rows(roots.map(k=>btn(pages[k][0],k)))];
  const back=["roles","review"].includes(page)?[btn("‹ Подслушка","forum"),home]:[home];
  return [p[0], [...rows(p[1].map(([label],i)=>btn(label,page+"."+i))),back]];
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
  if(cb&&!cb.data?.startsWith("oc:"))return false;
  if(current&&current.until<Date.now())current=null;
  if(!cb&&!start&&!current)return false;
  if(!cb&&!start&&(m.reply_to_message||m.forward_from||m.is_automatic_forward))return false;
  const api=(method,payload)=>call(env.BOT_TOKEN,method,payload);
  const show=async (title,keyboard,edit=false)=>{
    const payload={chat_id:id,text:title,reply_markup:{inline_keyboard:keyboard}};
    if(edit&&cb){
      const res=await api("editMessageText",{...payload,message_id:m.message_id});
      if(res?.ok)return true;
    }
    await api("sendMessage",payload);
    return true;
  };
  const data=start?"home":cb?.data.slice(3);
  if(cb)void api("answerCallbackQuery",{callback_query_id:cb.id}).catch(()=>{});
  if(start&&text==="/start console"){
    await api("sendMessage",{chat_id:id,text:"Консоль закреплена на клавиатуре.",reply_markup:{keyboard:[[{text:"☀️ Сегодня"},{text:"🌙 Завтра"}],[{text:consoleLabel}]],resize_keyboard:true,is_persistent:true}});
  }
  if(data==="home"||Object.hasOwn(pages,data)){
    current=null;
    return show(...menu(data),true);
  }
  const [page,n]=data?.split(".")||[];
  let s=current;
  if(Object.hasOwn(pages,page)&&/^\d+$/.test(n)&&pages[page][1][n]){
    const item=pages[page][1][n];
    current=null;
    if(item[1]==="@roles"||item[1]==="@review")return show(...menu(item[1].slice(1)),true);
    s=current={page,item,args:[],token:crypto.randomUUID().slice(0,12),until:Date.now()+600000};
  }else{
    if(!cb&&(text.startsWith("/")||/^(☀️|🌙|💬|🤖)/u.test(text))){current=null;return false}
    if(!s||s.until<Date.now()||s.owner&&s.owner!==id||cb&&data.split(":")[1]!==s.token)
      return show("Этот шаг устарел. Открой консоль заново.",[[home]]);
    if(s.ready&&data!=="ok:"+s.token)return cb?true:false;
    if(!s.ready){
      if(cb){
        const v=s.options?.[Number(data.split(":")[2])];
        if(!data.startsWith("pick:")||v===undefined)return true;
        s.args.push(s.values?.[Number(data.split(":")[2])]??v);
      }else{
        const media=s.item[1].startsWith("broadcast")&&s.args.length===s.item[2].length-1&&(m.photo||m.video||m.animation||m.document);
        const file=s.item[1]==="import"&&s.args.length===1;
        if(file&&!m.document||!file&&!media&&!text||s.options&&!s.manual)return show("Используй кнопки или пришли запрошенные данные.",[[home]]);
        if(media||file)s.media=m;
        s.args.push(file?"":media?(m.caption||""):text);
      }
    }
  }
  s.owner=id;
  const [label,cmd,questions=[],confirm,options]=s.item;
  const back=[btn("‹ Отмена",s.page),home];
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
    return show(label+"\n\n"+questions[i]+(cmd.startsWith("broadcast")&&i===questions.length-1?" или прикрепи медиа с подписью.":""),
      [...rows((s.options||[]).map((v,j)=>btn(v,"pick:"+s.token+":"+j))),back]);
  }
  const line=build(s).trim();
  if(s.item[1].startsWith("broadcast")&&s.item[2].length>1&&s.args.slice(0,-1).some(a=>!/^#?[\p{L}\d_:.-]+$/u.test(a))){
    current=null;return show("Проверь код аудитории. Ничего не отправлено.",[[home]]);
  }
  if(cmd==="dm"&&!/^(?:@\w+|\d{3,})$/.test(s.args[0])){current=null;return show("Проверь @ник или ID. Ничего не отправлено.",[[home]])}
  if(cmd==="say"&&s.args.length&&!/^\d{3,}$/.test(s.args[0])){current=null;return show("Укажи числовой ID студента.",[[home]])}
  if(line.length>4000||s.media&&line.length>1024){current=null;return show("Слишком длинный текст. Сократи сообщение.",[[home]])}
  if(confirm&&!s.ready){
    s.ready=true;
    s.token=crypto.randomUUID().slice(0,12);
    return show(label+" · подтвердить?\n\n"+(s.args.join("\n").trim()||(cmd==="forget да"?"Личные данные будут стёрты без возможности восстановления.":"Подтверди выбранное действие."))+
      (cmd==="readkey"?"\nПрежний ключ перестанет работать.":""),[[btn("Подтвердить","ok:"+s.token)],back]);
  }
  current=null;
  if(s.ready&&cb)await show(label+" · запрос принят",[[btn("‹ Назад",s.page),home]],true);
  if(["watch","unwatch","pairs"].includes(cmd)){
    if(!/^-\d+$/.test(s.args[0]))return show("Нужен отрицательный ID группы.",[[home]]);
    return groupAction(cmd,s.args[0],show);
  }
  update.message=s.media?{...s.media,caption:line,caption_entities:[]}:{message_id:m.message_id,date:Math.floor(Date.now()/1000),chat:m.chat,from:actor,text:line};
  delete update.callback_query;
  return false;
}
