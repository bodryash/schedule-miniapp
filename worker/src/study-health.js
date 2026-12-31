// Owner-only operational summaries. No raw questions, provider keys or file contents.
export async function aiHealth(env, pending, now=Date.now()) {
  const db=env.STATS,month=new Date(now+10800000).toISOString().slice(0,7);
  const query=async(sql,value)=>{
    try{return (await db.prepare(sql).bind(value).first())?.n??null}
    catch{return null}
  };
  const [cost,drafts,waiting]=await Promise.all([
    query("SELECT COALESCE(SUM(spent),0) n FROM gemini_budget WHERE month=?",month),
    query("SELECT COUNT(*) n FROM intake_drafts WHERE expires>?",now),
    query("SELECT COUNT(*) n FROM intake_waiting WHERE expires>?",now)
  ]);
  const model={verified:"проверка пройдена",checking:"идёт проверка",failed:"проверка не пройдена",disabled:"выключен"};
  const voice=env.voice?.status||"";
  const rows=["Состояние ИИ", "",
    "GigaChat · "+(env.STUDY_AI_KEY?"ключ настроен":"нет ключа"),
    "Gemini · "+(model[env.geminiStatus]||"нет статуса"),
    "Голосовые · "+(!voice?"выключены":voice==="ready"?"готовы":voice.startsWith("failed")?"ошибка запуска":"запуск"),
    "Запросов в работе · "+pending];
  if(cost!==null){
    const limit=env.geminiCap;
    rows.push("", "Gemini за "+month+" · "+(cost/1000000).toFixed(2)+" ₽"+(limit?" из "+limit/1000000+" ₽":""),
      "Оценка с учётом зарезервированных запросов.");
  }
  rows.push("","Заявки на расписания","Ждут подтверждения · "+(drafts??"нет данных"),
    "В обработке или ждут данных · "+(waiting??"нет данных"),
    "", "По данным сервера. Повторных запросов к моделям не делал.");
  return rows.join("\n");
}

export async function aiProblems(db,now=Date.now()) {
  const {results}=await db.prepare(
    "SELECT topic,channel,status,COUNT(*) n FROM study_metrics WHERE at>=? AND status IN ('сбой','уточнение') GROUP BY topic,channel,status ORDER BY n DESC,topic,channel"
  ).bind(now-86400000).all().catch(()=>({results:null}));
  if(!results)return "Статистика помощника пока недоступна.";
  if(!results.length)return "За сутки в журнале нет сбоев и запросов на уточнение.";
  const lines=["Помощник · за 24 часа"];
  for(const [status,label] of [["сбой","Сбои"],["уточнение","Нужны данные или уточнение"]]){
    const items=results.filter(r=>r.status===status);
    lines.push("",label+" · "+items.reduce((n,r)=>n+r.n,0));
    for(const row of items.slice(0,12))lines.push(row.topic+" · "+row.channel+" — "+row.n);
  }
  lines.push("","Уточнение может означать, что студент ещё не выбрал группу или не обновил график.");
  return lines.join("\n");
}
