const team="\n\n— Команда :Расписания";
const privateOwner=(env,m)=>m?.chat?.type==="private"&&String(m.chat.id)===String(env.OWNER_ID)&&m.from?.id===m.chat.id&&!m.from.is_bot;
const help="Укажи получателя и действие. Например «Забань @ник», «Поставь @ник тему океан», «Напиши в группу Гидычи: Завтра встреча», «Напиши в лс @ник: Привет».";
function parse(text,themes){
  const direct=text.match(/^(?:пожалуйста,?\s+)?(?:напиши|сообщи|отправь|пошли|скинь)(?:\s+сообщение)?\s+(?:(?:в\s+)?(группу|чат|лс|личку|личные сообщения|пользователю)\s+)?(.{1,100}?)(?:\s*:\s*|,?\s+что\s+|\n)([\s\S]+)$/iu);
  if(direct){
    const [,kind="",who,body]=direct;
    if(/^(?:всем|всем пользователям|всем студентам)$/iu.test(who)&&!kind)return {action:"broadcast",body:body.trim()};
    if(/курс|факультет/i.test(who)&&!kind)return null;
    if(!kind&&!/^(@\w+|\d+)$/.test(who))return null;
    return {action:/чат|группу/iu.test(kind)?"group":"dm",who:who.trim(),body:body.trim()};
  }
  const all=text.match(/^(?:разошли|сделай рассылку|рассылка)\s+(?:для всех|всем)(?: пользователям| студентам)?\s*:\s*([\s\S]+)$/iu);
  if(all)return {action:"broadcast",body:all[1].trim()};
  const msg=text.match(/^(?:напиши|отправь|сообщи)\s+(?:в (?:лс|личку) )?(@[a-z0-9_]{3,32}|-?\d+)\s+([\s\S]+)$/iu);
  if(msg)return {action:msg[1].startsWith("-")?"group":"dm",who:msg[1],body:msg[2].trim()};
  const lower=text.toLowerCase();
  if(!/^(?:пожалуйста,?\s+)?(?:бан |шадоубан|анбан|забан|разбан|заблокир|разблокир|сним|убери|сброс|поставь|выдай|включи|смени|измени|поменяй|установи|тема )/.test(lower)||!/бан|заблокир|разблокир|тем[ауые]|оформлен/.test(lower)||/^(?:кто|как|почему|что|какая|покажи|список)|(?:^|\s)не\s/.test(lower))return null;
  const targets=text.match(/@[a-z0-9_]{3,32}|(?<![\p{L}\d])\d{5,16}(?![\p{L}\d])/giu)||[];
  if(targets.length>1)return {action:"help"};
  const who=targets[0]||(/(?:^| )мне(?: |$)/.test(lower)?"self":null);
  if(/тем[ауые]|оформлен/.test(lower)){
    const names=lower.replace(/@\w+/g,"").split(/[^\p{L}]+/u).filter(x=>Object.hasOwn(themes,x));
    const off=/сними|снять|убери|сброс|стандартн|по умолчанию/.test(lower);
    const target=who||(/(?:^| )всем(?: |$)/.test(lower)?"всем":lower.match(/(?:группе|для группы)\s+([\p{L}\d_-]+)/u)?.[1]);
    return target&&(off||names.length===1)?{action:"theme",who:target,theme:off?"снять":names[0]}:{action:"help"};
  }
  if(!who)return {action:"help"};
  if(/разбан|анбан|сним[иь].*бан|убери.*бан|разблокир/.test(lower))return {action:"unban",who};
  if(/забан|заблокир|(?:^| )бан(?: |$)|шадоубан/.test(lower))return {action:"ban",who};
}
async function ensure(db){
  await db.prepare("CREATE TABLE IF NOT EXISTS owner_confirmations(token TEXT PRIMARY KEY,owner INTEGER,payload TEXT,expires INTEGER)").run();
  await db.prepare("DELETE FROM owner_confirmations WHERE expires<=?").bind(Date.now()).run();
}
async function resolve(env,cmd,api){
  const who=cmd.who==="self"?String(env.OWNER_ID):cmd.who;
  if(cmd.action==="theme"&&!/^@|^\d{5,}$/.test(who)){
    const resolved=await api.resolveTargets(who,env);
    if(resolved.error||resolved.ids.length!==1)return;
    return {target:resolved.ids[0],label:who};
  }
  let id;
  if(cmd.action==="group"){
    if(/^-\d+$/.test(who))id=Number(who);
    else{
      const rows=await env.STATS.prepare("SELECT chat_id,title FROM bot_chats").all().catch(()=>({results:[]}));
      const found=rows.results.filter(r=>r.title?.toLowerCase()===who.toLowerCase());
      if(found.length!==1)return;
      id=Number(found[0].chat_id);
    }
    if(id>=0)return;
  }else{
    if(!/^(?:@\w{3,32}|\d{5,16})$/.test(who))return;
    id=Number((await api.findPerson(env,who))?.tg_id);
    if(id<=0)return;
  }
  if(!Number.isSafeInteger(id))return;
  const info=await api.telegram("getChat",{chat_id:id}).then(r=>r.json()).then(j=>j.result).catch(()=>null);
  if(!info||info.id!==id||(id<0?!["group","supergroup"].includes(info.type):info.type!=="private"))return;
  if(who.startsWith("@")&&![info.username,...(info.active_usernames||[])].some(n=>n?.toLowerCase()===who.slice(1).toLowerCase()))return;
  if(id<0&&!who.startsWith("-")&&info.title?.toLowerCase()!==who.toLowerCase())return;
  return {id,target:"user:"+id,label:[info.title||info.first_name,info.username?"@"+info.username:"",id].filter(Boolean).join(" · ")};
}
export async function ownerDraft(env,m,input,api){
  if(!privateOwner(env,m)||m.forward_origin||m.forward_from||m.is_automatic_forward||input.startsWith("/"))return false;
  const cmd=parse(input,api.themes);
  if(!cmd)return false;
  const send=async(text,reply_markup)=>{await api.telegram("sendMessage",{chat_id:m.chat.id,text,reply_markup});return true};
  if(cmd.action==="help"||cmd.body?.length>3200||cmd.body==="")return send(help);
  if(cmd.body)cmd.body=cmd.body.replace(/\n+— Команда :Расписания\s*$/u,"")+team;
  if(cmd.action==="broadcast"){await api.broadcast(env,m.chat.id,api.escape(cmd.body));return true}
  const recipient=await resolve(env,cmd,api);
  if(!recipient)return send("Не удалось однозначно подтвердить получателя. Укажи Telegram ID или точное название известного боту чата. Ничего не отправлено.");
  if(["ban","unban"].includes(cmd.action)&&String(recipient.id)===String(env.OWNER_ID))return send("Доступ владельца защищён.");
  const token=crypto.randomUUID(),db=env.STATS;
  await ensure(db);
  const label=({ban:"Закрыть доступ к расписанию",unban:"Вернуть доступ к расписанию",theme:"Тема · "+cmd.theme,group:"В группу",dm:"В личные сообщения"})[cmd.action];
  const summary=label+"\n"+recipient.label+(cmd.body?"\n\n"+cmd.body:"");
  await db.prepare("INSERT INTO owner_confirmations VALUES(?,?,?,?)").bind(token,m.from.id,JSON.stringify({...cmd,...recipient,summary}),Date.now()+900000).run();
  return send(summary+"\n\nПодтвердить? Кнопка действует 15 минут.",{inline_keyboard:[["Подтвердить","Отмена"].map((text,i)=>({text,callback_data:"ownerop:"+i+":"+token}))]});
}
export async function ownerClick(env,cb,api){
  const match=/^ownerop:([01]):([a-f0-9-]{36})$/.exec(cb.data);
  if(!match||!privateOwner(env,{chat:cb.message?.chat,from:cb.from}))return;
  await api.telegram("answerCallbackQuery",{callback_query_id:cb.id}).catch(()=>{});
  const db=env.STATS;
  await ensure(db);
  const row=await db.prepare("DELETE FROM owner_confirmations WHERE token=? AND owner=? AND expires>? RETURNING payload").bind(match[2],cb.from.id,Date.now()).first();
  const reply=text=>api.telegram("sendMessage",{chat_id:cb.from.id,text});
  if(!row)return reply("Кнопка истекла или уже использована.");
  await api.telegram("editMessageReplyMarkup",{chat_id:cb.from.id,message_id:cb.message.message_id,reply_markup:{inline_keyboard:[]}}).catch(()=>{});
  if(match[1]==="1")return reply("Отменено.");
  const c=JSON.parse(row.payload);
  try{
    if(c.action==="dm"||c.action==="group"){
      const sent=await api.telegram("sendMessage",{chat_id:c.id,text:c.body}).then(r=>r.json());
      if(!sent.ok||!sent.result?.date)throw Error("delivery");
      const time=new Date(sent.result.date*1000).toLocaleString("ru-RU",{timeZone:"Europe/Moscow"});
      return reply("Отправлено · "+time+" МСК\n"+c.summary);
    }
    if(c.action==="theme"){
      if(c.theme==="снять")await db.prepare("DELETE FROM themes WHERE target=?").bind(c.target).run();
      else await db.prepare("INSERT OR REPLACE INTO themes(target,theme,created) VALUES(?,?,?)").bind(c.target,api.themes[c.theme],new Date().toISOString()).run();
    }else if(c.action==="ban"||c.action==="unban"){
      if(!c.id||String(c.id)===String(env.OWNER_ID))throw Error("protected");
      const key="schedule_restriction:"+c.id;
      if(c.action==="ban")await db.prepare("INSERT OR REPLACE INTO forum_settings(key,value) VALUES(?,?)").bind(key,new Date().toISOString()).run();
      else await db.prepare("DELETE FROM forum_settings WHERE key=?").bind(key).run();
    }else throw Error("unknown");
    return reply("Готово · "+c.summary);
  }catch{return reply("Не удалось подтвердить выполнение. Проверь результат перед повтором.")}
}
