// Closed beta. Resolve common questions locally, ask for consent before cloud routing.
const studyIntent = (() => {
  const examples = {
    day: "что сегодня|что завтра|сколько пар|когда занятия|во сколько первая пара|расписание|когда закончу|пары|что у меня завтра|classes|schedule|what do i have|课程|课程表|수업|시간표",
    gaps: "окна|есть окно|свободное время|когда я свободен|перерыв|окно между парами|free time|breaks|gaps|空闲时间|空闲|공강",
    due: "дедлайны|что сдавать|срок сдачи|дедлайн|deadlines|what is due|截止日期|마감일",
    session: "сессия|ближайший экзамен|когда зачет|экзамены|зачеты|консультации|next exam|exams|credits|考试|시험"
  };
  function vector(s) {
    const grams = new Set();
    for (const word of s.split(/\s+/)) {
      if (!word) continue;
      const w = '^' + word + '$';
      for (let i=0; i<w.length-2; i++) grams.add(w.slice(i,i+3));
    }
    return grams;
  }
  const samples = Object.entries(examples).flatMap(([key,list]) =>
    list.split('|').map(s => [key,vector(s)]));
  return function(query, now) {
    const s = query.toLowerCase().replace(/ё/g,'е').replace(/[?!,？]/g,'').trim();
    const date = new Date(now);
    date.setHours(12,0,0,0);
    const exact = s.match(/(?:^|\s)(\d{1,2})[./](\d{1,2})(?:[./](\d{4}))?(?=\s|$)/);
    const weekday = [/воскресень|sunday/,/понедельник|monday/,/вторник|tuesday/,/сред[ау]|wednesday/,/четверг|thursday/,/пятниц|friday/,/суббот|saturday/].findIndex(r=>r.test(s));
    const relative = [/сегодня|today|今天|오늘/,/завтра|tomorrow|明天|내일/,/послезавтра|day after tomorrow|后天|모레/].findLastIndex(r=>r.test(s));
    const dated = Boolean(exact || weekday>=0 || relative>=0);
    if (exact) {
      const [,d,m,y] = exact.map(Number);
      const year = y || date.getFullYear() + Number(m < date.getMonth()+1);
      date.setFullYear(year,m-1,d);
      if (date.getMonth()!==m-1 || date.getDate()!==d || date.getFullYear()!==year) return null;
    } else if (/\d|вчера|yesterday|следующ.*недел|next week/.test(s)) return null;
    else date.setDate(date.getDate() + (weekday>=0 ? (weekday-date.getDay()+7)%7 : Math.max(0,relative)));
    const words = vector(s.replace(exact?.[0] || '', ''));
    let best = .39, intent = null;
    for (const [key, sample] of samples) {
      let hits = 0;
      for (const gram of sample) if (words.has(gram)) hits++;
      const score = hits / Math.sqrt(sample.size*words.size);
      if (score>best) { best=score; intent=key; }
    }
    if (/зачет|экзамен|консультаци|exam|credit|考试|시험/.test(s)) intent='session';
    else if (/дедлайн|deadline|截止|마감/.test(s)) intent='due';
    else if (/окн[оа]|свободн.*врем|free time|空闲|공강/.test(s)) intent='gaps';
    else if (dated && !intent && /^(а |в |на )?(завтра|послезавтра|сегодня|tomorrow|today|明天|今天|내일|오늘)$/.test(s)) intent='day';
    else if (!intent && (exact || weekday>=0) && s.split(/\s+/).length<=3) intent='day';
    return intent && {intent,date,dated,s};
  };
})();

function openStudyAssistant() {
  const group = activeGroup();
  if (!group || !data) return;
  const copy = dashboardCopy;
  const shell = el('div','sheet-backdrop');
  const panel = el('div','sheet study-ask');
  panel.setAttribute('role','dialog');
  panel.setAttribute('aria-modal','true');
  const name = copy('Помощник','Assistant','学习助手','학습 도우미');
  panel.setAttribute('aria-label',name);
  function close() { shell.hidden=true; shell.remove(); document.removeEventListener('keydown',escape); }
  function escape(e) { if(e.key==='Escape') close(); }
  document.addEventListener('keydown',escape);
  shell.onclick = e => { if(e.target===shell) close(); };
  const head = el('div','ask-head');
  const x = el('button','icon','×');
  x.setAttribute('aria-label',t('Закрыть'));
  x.onclick = close;
  head.append(el('span','ask-star','✦'),el('h2',null,name), x);
  const chips = el('div','ask-chips');
  const answer = el('div','ask-answer');
  answer.setAttribute('aria-live','polite');
  const form = el('form','ask-form');
  const field = el('input');
  field.placeholder = copy('Например, сколько пар завтра?','How many classes tomorrow?','明天有几节课？','내일 수업은?');
  field.setAttribute('aria-label', field.placeholder);
  field.maxLength = 480;
  const submit = el('button',null,'↑');
  submit.setAttribute('aria-label',copy('Спросить','Ask','提问','질문'));
  form.append(field,submit);
  form.onsubmit = e => { e.preventDefault(); if(field.value.trim()) ask(field.value); };
  let bubble;
  function row(time,title,room) {
    const line = el('div','ask-row');
    line.append(el('strong',null,time),el('span',null,[title,room].filter(Boolean).join(' · ')));
    bubble.append(line);
  }
  function ask(question, remote = null) {
    haptic('select');
    field.blur();
    field.value='';
    const now = new Date();
    const result = remote || (/объясни|помоги|составь|подготовиться|explain|help me|study plan/i.test(question) ? null : studyIntent(question,now));
    const label = el('h3');
    if (!remote) {
      answer.append(el('div','ask-question',question));
      bubble = el('div','ask-bubble');
      answer.append(bubble);
    }
    bubble.replaceChildren(label);
    while (answer.children.length>20) answer.firstChild.remove();
    const current=bubble;
    requestAnimationFrame(()=>{answer.scrollTop=Math.max(0,current.offsetTop-58);});
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      bubble.animate([{opacity:.3,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:190});
    if (!result) {
      label.textContent=copy('Выбери тему ниже или укажи дату в формате 18.12','Choose a topic or enter a date like 18.12','请选择主题或输入日期，如 18.12','주제를 선택하거나 18.12 형식으로 날짜를 입력하세요');
      if (tg?.initData) {
        label.textContent=copy('Могу передать этот вопрос учебному помощнику.','Ask the study assistant about this.','可以询问学习助手。','학습 도우미에게 물어보세요.');
        const send = el('button','ask-go',copy('Передать вопрос в GigaChat','Send question to GigaChat','发送问题给 GigaChat','GigaChat에 질문 보내기'));
        send.onclick = async () => {
          send.disabled=true;
          send.textContent=copy('Думаю…','Thinking…','思考中…','생각 중…');
          try {
            const res = await fetch(API_URL+'/study/ask',{method:'POST',body:JSON.stringify({question,initData:tg.initData}),signal:AbortSignal.timeout(9000)});
            const {route} = await res.json();
            if (!send.isConnected) return;
            if (route?.intent==='help') {
              current.replaceChildren(el('div','ask-text',route.answer));
              return;
            }
            if (current!==bubble) {send.remove();return;}
            if (route) return ask(question,{intent:route.intent,date:route.day?new Date(route.day+'T12:00:00'):now,dated:!!route.day,s:question.toLowerCase()});
          } catch {}
          send.textContent=copy('Нет ответа. Выбери тему','No response. Pick a topic','暂无回复','응답이 없어요');
        };
        bubble.append(send);
      }
      return;
    }
    const {intent,date,dated,s} = result;
    const iso = isoDate(date);
    const stamp = d => d.toLocaleDateString(LANG,{day:'numeric',month:'short',weekday:'short'});
    if (intent==='due') {
      const done = new Set(readLocal('schedule.deadlinesDone',[]));
      const items = allDeadlines().filter(d=>!done.has(d.key) && (dated ? d.due.slice(0,10)===iso : dueDate(d.due)>=now))
        .sort((a,b)=>dueDate(a.due)-dueDate(b.due)).slice(0,5);
      label.textContent = items.length ? t('Дедлайны') : copy('Предстоящих дедлайнов не найдено','No upcoming deadlines found','没有即将到期的任务','예정된 마감이 없어요');
      for (const d of items) row(stamp(dueDate(d.due)),d.title,d.due.split('T')[1]);
      return;
    }
    let target = date;
    if (intent==='session') {
      const kind = /зачет|credit/.test(s) ? t('Зачёт') : /экзамен|exam/.test(s) ? t('Экзамен') : /консультаци/.test(s) ? t('Консультация') : '';
      const items = sessionExams(dated).filter(e=>(!dated || e.day===iso) && (!kind || e.kind===kind)).slice(0,5);
      label.textContent = items.length ? t('Сессия') : copy('Событий сессии не найдено','No assessments found','未找到考试安排','시험 일정이 없어요');
      if (!items.length) return;
      target = new Date(items[0].day+'T12:00:00');
      for (const e of items) row(stamp(new Date(e.day+'T12:00:00'))+' · '+(e.start||'?'),e.kind+' · '+tr(e.subject),e.room);
    } else {
      label.textContent = FULL_DATE.format(date);
      const lessons = lessonsWithTimes(group,date.getDay()||7,weekOfDate(date));
      const events = ownEventsOn(date);
      if (intent==='gaps') {
        const busy = lessons.filter(l=>!l.cancelled).concat(events);
        const windows = busy.length ? freeWindows(busy) : [];
        row('≥ 1 '+copy('ч','h','小时','시간'), windows.join(' · ') || copy('Нет подтверждённых окон','No confirmed gaps','没有确认的空闲时间','확인된 공강이 없어요'));
      } else {
        for(const l of lessons) row(l.start ? [l.start,l.end].filter(Boolean).join('–') : '?',
          [l.cancelled?t('Отменено'):'',datedAssessment(l.lesson),tr(shownSubject(l.lesson))].filter(Boolean).join(' · '),l.lesson.room);
        for(const e of events) row(e.start||'?',e.title);
        if(!lessons.length && !events.length) bubble.append(el('p','hint',copy('На эту дату в расписании нет записей','No entries for this date','当天没有记录','이 날짜에 등록된 일정이 없어요')));
      }
    }
    const go = el('button','ask-go',t('Открыть день')+' → '+stamp(target));
    go.onclick = () => {
      close();
      selectedWeek=weekOfDate(target);
      selectedDay=target.getDay()||7;
      openTab('schedule');
    };
    bubble.append(go);
  }
  for(const title of [copy('Что сегодня?','Classes today','今天课程','오늘 수업'),copy('Что завтра?','Classes tomorrow','明天课程','내일 수업'),copy('Окна','Free time','空闲','공강'),copy('Сессия','Exams','考试','시험'),copy('Дедлайны','Deadlines','截止日期','마감일')]) {
    const chip = el('button','ask-topic',title);
    chip.onclick=()=>ask(title);
    chips.append(chip);
  }
  panel.append(head,el('div','group-name',groupLabel(group)),answer,chips,form);
  shell.append(panel);
  document.body.append(shell);
  ask(chips.firstChild.textContent);
}

document.addEventListener('DOMContentLoaded',()=>{
  for(const label of document.querySelectorAll('.ask-label')) label.textContent=dashboardCopy('Спросить','Ask','提问','질문');
  document.getElementById('ask-open').onclick=openStudyAssistant;
});
