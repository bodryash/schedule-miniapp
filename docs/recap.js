window.WinterRecap=(()=>{
  const L=(...v)=>v[["ru","en","zh","ko"].indexOf(LANG)]||v[0];
  const reduced=()=>matchMedia("(prefers-reduced-motion: reduce)").matches;
  const title=()=>L("Итоги семестра","Semester recap","学期回顾","학기 결산");
  const today=()=>isoDate(new Date());
  const season=()=>today()>="2026-12-01"&&today()<="2027-01-15";
  function phrase(date){
    const d=isoDate(date);
    if(d==="2026-12-31")return ["🥗",L("Канун Нового года","New Year’s Eve","跨年夜","한 해의 마지막 날"),L("Сегодня единственный дедлайн — успеть нарезать оливье","One last deadline. Get the salad ready by midnight!","今天唯一的截止时间是午夜前做好沙拉！","오늘의 마감은 자정까지 샐러드 만들기!")];
    if(d==="2027-01-01")return ["🥂",L("С Новым годом!","Happy New Year!","新年快乐！","새해 복 많이 받으세요!"),L("Расписание тоже проснётся попозже","Even your schedule is sleeping in","今天课表也要睡个懒觉","오늘은 시간표도 늦잠을 자요")];
  }
  const top=map=>[...map].sort((a,b)=>b[1]-a[1])[0];
  function stats(group){
    const bells=new Map(data.bells.map(b=>[b.n,b]));
    const weekdays=new Map(),subjects=new Map(),rooms=new Map(),dates=new Set();
    const inc=(m,k)=>m.set(k,(m.get(k)||0)+1);
    let count=0,duration=0,timed=0,early=0,late=0,saturdays=0,changes=0;
    const loads=new Map(),months=new Map(),starts=new Map();
    let gap=0,breakDay;
    for(const w of data.weeks||[]){
      if(w.to<"2026-09-01"||w.from>"2026-12-31"||w.from>today())continue;
      const week=weekOfDate(new Date(w.from+"T12:00:00"));
      for(let day=1;day<=7;day++){
        const iso=isoDate(dateOfDay(day,week));
        if(iso<w.from||iso>w.to||iso<"2026-09-01"||iso>"2026-12-31"||iso>today())continue;
        const slots=new Map();
        for(const l of ownLessonsForDay(group,day,week)){
          if(datedAssessment(l)||lessonCancelOn(l,iso)||!l.subject)continue;
          const time=timesOf(l,bells),key=time?.start||l.start||l.slot||l.subject;
          if(!slots.has(key))slots.set(key,{time,names:new Set(),places:new Set()});
          const s=slots.get(key);
          s.names.add(l.subject);
          const room=String(l.room||"").trim();
          if(/\d/.test(room)&&!/вирт|дистант|онлайн|online|zoom|https|каф\.|[,;/]/i.test(room))s.places.add(room);
          else s.places.add("");
        }
        if(slots.size){
          loads.set(iso,slots.size);
          if(day===6)saturdays++;
          const ordered=[...slots.values()].filter(v=>v.time?.start).sort((a,b)=>a.time.start.localeCompare(b.time.start));
          if(ordered.length===slots.size){
            const first=ordered[0].time.start;
            inc(starts,first);
            if(minutes(first)<600)early++;
            if(minutes(first)>=720)late++;
            for(let j=1;j<ordered.length;j++){
              const prev=ordered[j-1],next=ordered[j];
              if(prev.places.size===1&&next.places.size===1&&[...prev.places][0]!==[...next.places][0])changes++;
              if(!prev.time.end)continue;
              const wait=minutes(next.time.start)-minutes(prev.time.end);
              if(wait>gap){gap=wait;breakDay=iso}
            }
          }
        }
        for(const {time,names,places} of slots.values()){
          inc(months,iso.slice(0,7));
          count++;dates.add(iso);inc(weekdays,day);
          if(names.size===1)inc(subjects,[...names][0]);
          if(places.size===1&&!places.has(""))inc(rooms,[...places][0]);
          if(time?.end&&time.start&&minutes(time.end)>minutes(time.start)){
            timed++;duration+=minutes(time.end)-minutes(time.start);
          }
        }
      }
    }
    let streak=0,run=0,prev;
    for(const d of [...dates].sort()){
      run=Date.parse(d)-prev===86400000?run+1:1;
      streak=Math.max(streak,run);prev=Date.parse(d);
    }
    return {weekdays,streak,early,late,saturdays,changes,gap,breakDay,load:top(loads),month:top(months),start:top(starts),unique:subjects.size,rooms:rooms.size,count,days:dates.size,weekday:top(weekdays),subject:top(subjects),room:top(rooms),hours:timed===count?Number((duration/60).toFixed(1)).toLocaleString(LOCALE):null};
  }
  function slides(s){
    const pairs=L("Пар в расписании","Scheduled classes","课表中的课程","시간표 수업 수");
    const days=L("Учебных дней","Class days","上课天数","수업일");
    const hours=L("Часов занятий","Hours of class","课时","총 수업 시간");
    const labels=[[pairs,s.count],[days,s.days]];
    if(s.hours!=null)labels.push([hours,s.hours]);
    const list=[{label:title(),value:String(s.count),caption:pairs,sub:L("И это всего за один семестр","Look how far you’ve come since September","九月以来的点点滴滴","9월부터 함께한 시간")}];
    const weekday=new Intl.DateTimeFormat(LOCALE,{weekday:"long"}).format(new Date(2026,11,6+s.weekday[0]));
    list.push({label:L("Самый плотный день","Busiest weekday","最忙的一天","가장 바쁜 요일"),value:weekday[0].toUpperCase()+weekday.slice(1),caption:pairs+"  ·  "+s.weekday[1],sub:L("Теперь понятно, когда нужен кофе","Now you know when to get coffee","这一天最需要咖啡","커피가 필요한 날")});
    if(s.room)list.push({label:L("Второй дом","Home away from home","第二个家","제2의 집"),value:s.room[0],caption:L("Пар в этой аудитории","Classes in this room","在这里上课的次数","이 강의실에서 열린 수업")+"  ·  "+s.room[1],sub:L("Сюда уже можно без навигатора","You could find it with your eyes closed","闭着眼睛也能找到","눈 감고도 찾을 수 있어요")});
    if(s.subject)list.push({label:L("Чаще всего в расписании","Most frequent class","最常上的课","가장 많은 수업"),value:tr(s.subject[0]),caption:pairs+"  ·  "+s.subject[1],sub:L("С кем-то из друзей вы виделись реже","More dates than with some friends","比见朋友还频繁","친구보다 더 자주 만났어요")});
    const add=(label,value,caption,sub)=>list.push({label,value:String(value),caption,sub});
    const date=d=>new Date(d+"T12:00:00").toLocaleDateString(LOCALE,{month:"long",day:"numeric"});
    if(s.start)add(L("Час икс","Your usual start","惯常开课时间","평소 첫 수업"),s.start[0],days+"  ·  "+s.start[1],L("В это время чаще всего начинались пары","The most common start to your day","最常见的第一节课时间","첫 수업이 가장 많았던 시간"));
    add(L("День-марафон","Marathon day","马拉松日","마라톤 데이"),date(s.load[0]),pairs+"  ·  "+s.load[1],L("В этот день расписание побило рекорд","Your busiest date of the semester","本学期课程最多的一天","이번 학기에 가장 바빴던 날"));
    if(s.gap>=45)add(L("Самое длинное окно","Longest break","最长课间","가장 긴 공강"),Math.floor(s.gap/60)+":"+String(s.gap%60).padStart(2,"0"),date(s.breakDay)+"  ·  "+L("часы и минуты","hours and minutes","时和分","시간과 분"),L("Хватило бы даже на обед без спешки","Enough time for a very leisurely lunch","足够慢慢享用午餐","여유롭게 점심을 먹을 시간"));
    add(L("Без передышки","Longest streak","连续上课","최장 연속 수업"),s.streak,L("Дней подряд с парами","Class days in a row","连续上课天数","연속 수업일"),L("А потом календарь наконец выдохнул","And then the calendar took a breath","然后日历终于喘了口气","드디어 달력도 숨을 돌렸어요"));
    if(s.changes)add(L("Кампусный квест","Campus quest","校园任务","캠퍼스 탐험"),s.changes,L("Переходов между аудиториями","Room changes between classes","换教室次数","강의실 이동 횟수"),L("Вот откуда берутся шаги на переменах","That explains your step count","原来步数都是这么来的","걸음 수의 비밀이 풀렸어요"));
    add(L("Пиковый месяц","Peak month","最忙的月份","가장 바쁜 달"),new Date(s.month[0]+"-01T12:00:00").toLocaleDateString(LOCALE,{month:"long"}),pairs+"  ·  "+s.month[1],L("В этом месяце было больше всего пар","Your calendar was working overtime","这个月课最多","수업이 가장 많았던 달이에요"));
    if(s.start)add(L("Битва с будильником","Alarm clock duel","闹钟大战","알람과의 대결"),s.early,L("Дней с началом до 10 утра","Days starting before 10 am","十点前上课的天数","오전 10시 전 시작한 날"),L("А с полудня и позже — ","Days starting at noon or later · ","中午或以后开始的天数 · ","정오 이후 시작한 날 · ")+s.late);
    add(L("Выходной под вопросом","Weekend plans","周末计划","주말 계획"),s.saturdays,L("Суббот с занятиями","Saturdays with classes","有课的周六","수업이 있는 토요일"),s.saturdays?L("Воскресенье держало оборону","Sunday held the line","还好有星期天","일요일은 지켰어요"):L("Субботы удалось отстоять!","You kept your Saturdays!","守住了周六！","토요일을 지켰어요!"));
    if(s.rooms)add(L("Карта семестра","Semester map","学期地图","학기 지도"),s.rooms,L("Разных аудиторий","Distinct rooms","不同的教室","서로 다른 강의실"),L("Теперь можно проводить экскурсии","Ready to give campus tours","可以当校园导游了","이젠 캠퍼스 안내도 가능해요"));
    list.push({label:L("Мой семестр","My semester","我的学期","나의 학기"),summary:labels,sub:L("В новом году — поменьше первых пар!","Here’s to fewer early classes next year!","祝新的一年早八更少！","새해에는 아침 수업이 줄어들기를!")});
    list[1].bars=Array.from({length:7},(_,i)=>s.weekdays.get(i+1)||0);
    return list;
  }

  // The same 9:16 artwork is used for playback and local PNG export.
  const gold="#aceaff",ivory="#f6fbff";
  function context(canvas){
    const c=canvas.getContext("2d");
    c.setTransform(canvas.width/1080,0,0,canvas.height/1920,0,0);
    c.clearRect(0,0,1080,1920);
    return c;
  }
  function sky(canvas){
    const c=context(canvas);
    let seed=2026;
    const rand=()=>((seed=seed*16807%2147483647)/2147483647);
    const bg=c.createLinearGradient(0,0,0,1920);
    ["#050e23","#142f58","#143866","#4c94c1","#aecfe5","#07162d"].forEach((v,i)=>bg.addColorStop([0,.34,.56,.73,.81,1][i],v));
    c.fillStyle=bg;c.fillRect(0,0,1080,1920);
    for(let i=0;i<1080;i+=2){
      const y=240+Math.sin(i/195)*137+Math.sin(i/99)*41;
      const beam=c.createLinearGradient(i,y-345-rand()*75,i,y+128);
      beam.addColorStop(0,"#59e6ee00");beam.addColorStop(.74,"rgba(78,235,218,"+(.13+rand()*.10)+")");beam.addColorStop(1,"#6ca9ff00");
      c.fillStyle=beam;c.fillRect(i,0,2,620);
    }
    for(let i=0;i<450;i++){
      const x=rand()*1080,y=rand()*1480,r=rand()*2.7;
      c.fillStyle="rgba(255,255,255,"+(y>420&&y<1280?.17:.65)+")";
      c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
    }
    for(const [x,y,r] of [[147,354,20],[918,284,39],[875,337,11],[825,168,12],[97,1143,12],[984,955,17]]){
      c.save();c.translate(x,y);c.scale(.62,1);c.fillStyle=ivory;c.beginPath();c.moveTo(0,-r);
      for(let j=0;j<4;j++){c.quadraticCurveTo(0,0,r,0);c.rotate(Math.PI/2)}
      c.fill();c.restore();
    }
    function poly(color,points){
      c.fillStyle=color;c.beginPath();for(const [x,y] of points)c.lineTo(x,y);c.closePath();c.fill();
    }
    for(let k=0;k<3;k++){
      const profile=Array.from({length:91},(_,i)=>[i*12,1400+k*96+Math.sin(i*.114+k*3)*64+Math.cos(i*.23)*28-rand()*16]);
      poly(["#749bbb","#3c6b93","#183e65"][k],[...profile,[1080,1920],[0,1920]]);
      for(const [x,y] of profile){
        const h=rand()*(k+1)*23;
        poly(["#749bbb","#3c6b93","#183e65"][k],[[x-11,y+20],[x,y-h],[x+11,y+20]]);
      }
    }
    poly("#091e39",[[0,1530],[480,1690],[1080,1560],[1080,1920],[0,1920]]);
    for(let i=0;i<90;i++){
      const x=rand()*1080,edge=Math.abs(x-540)/540;
      const y=1720-edge*122,h=(60+rand()*350)*edge**3+52;
      for(let j=0;j<8;j++){
        const w=h*(.042+j*.019),b=y-h+j*h*.115;
        poly("#091e39",[[x,b],[x-w,b+h*.32],[x+w,b+h*.32]]);
        if(h>170)poly("#a9d7f5",[[x,b],[x-w,b+h*.32],[x-w*.27,b+h*.15]]);
      }
    }
    const fade=c.createLinearGradient(0,1640,0,1920);fade.addColorStop(0,"#050e2300");fade.addColorStop(1,"#050e23");
    c.fillStyle=fade;c.fillRect(0,1640,1080,280);
    label(c,":P   /   2026",540,220,46,500,ivory,700,true);
    label(c,"bodryash.ru   ·   @FGPshedulebot",540,1760,39,904,"#d1e6ff",650);
  }
  function label(c,value,x,y,size,width,color=ivory,weight=700,display=false){
    const font=display?"Unbounded":"Manrope";
    c.textAlign="center";c.textBaseline="middle";c.fillStyle=color;
    c.font=weight+" "+size+"px "+font+", system-ui, sans-serif";
    const fit=Math.min(1,width/Math.max(1,c.measureText(value).width));
    if(fit<1)c.font=weight+" "+Math.floor(size*fit)+"px "+font+", system-ui, sans-serif";
    c.fillText(value,x,y);
  }
  function multiline(c,value,y,size,max,display=false){
    let lines;
    do{
      lines=[""];c.font="700 "+size+"px "+(display?"Unbounded":"Manrope")+", system-ui, sans-serif";
      for(const word of value.split(/(\s+|(?=[\u3000-\u9fff]))/u)){
        if(lines.at(-1).trim()&&c.measureText(lines.at(-1)+word).width>922)lines.push(word);
        else lines[lines.length-1]+=word;
      }
      if(lines.length<=max&&lines.every(v=>c.measureText(v.trim()).width<=928))break;
      size-=3;
    }while(size>32);
    lines.forEach((v,i)=>label(c,v.trim(),540,y+(i-(lines.length-1)/2)*size*1.17,size,925,ivory,700,display));
  }
  function paint(canvas,slide,caption=false){
    const c=caption?canvas.getContext("2d"):context(canvas);
    if(caption){
      multiline(c,slide.sub,1180,56,2);
      return;
    }
    label(c,slide.label,540,459,62,910,gold);
    if(slide.summary){
      slide.summary.forEach(([name,value],i,arr)=>{
        const y=790+(i-(arr.length-1)/2)*163;
        label(c,name,310,y,53,468,ivory,600);
        label(c,value,797,y,98,352,gold,700,true);
        if(i<arr.length-1){c.fillStyle="#ffffff4a";c.fillRect(95,y+79,890,2)}
      });
    }else{
      if(slide.bars){
        label(c,slide.value,540,601,108,920,ivory,700,true);
        const peak=Math.max(...slide.bars);
        slide.bars.forEach((v,j)=>{
          const height=Math.max(9,v/peak*175),x=159+127*j;
          c.fillStyle=v===peak?"#83ffe0":"#ffffff55";
          if(c.roundRect){c.beginPath();c.roundRect(x-40,882-height,80,height,16);c.fill()}else c.fillRect(x-40,882-height,80,height);
          label(c,new Intl.DateTimeFormat(LOCALE,{weekday:"short"}).format(new Date(2026,11,7+j)),x,923,37,103);
        });
      }else if(/^[0-9:]+$/.test(slide.value)){
        label(c,slide.value,540,758,slide.value.includes(":")?278:403,940,ivory,700,true);
      }else multiline(c,slide.value,745,130,3,true);
      label(c,slide.caption,540,1010,56,905,"#a6f8eb",700);
    }
  }
  const paths={
    close:"M5 5l14 14M5 19L19 5",pause:"M8 5v14M16 5v14",play:"M7 4l12 8-12 8Z",
    share:"M12 16V2m-5 5 5-5 5 5M5 10H3v11h18V10h-2",
    arrow:"M9 6l6 6-6 6",replay:"M4 11a8 8 0 1 1 2 7M4 4v7h7"
  };
  const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="'+paths[k]+'"/></svg>';
  let modal;
  async function open(list){
    await Promise.allSettled(["700 60px Manrope","700 130px Unbounded"].map(font=>document.fonts.load(font,"Итоги Semester 2026")));

    if(modal?.open)return;
    const dialog=modal=el("dialog","wr-dialog");
    dialog.setAttribute("aria-label",title());
    const frame=el("div","wr-frame"),progress=el("div","wr-progress"),tools=el("div","wr-tools"),actions=el("div","wr-actions");
    const canvas=el("canvas");
    const scale=Math.min(120,Math.max(90,Math.ceil(Math.min(innerWidth,innerHeight*.49)*(devicePixelRatio||1)/9)));
    canvas.width=scale*9;canvas.height=scale*16;
    canvas.setAttribute("role","img");canvas.setAttribute("aria-live","polite");
    const bars=list.map(()=>{const i=el("i"),b=el("b");i.append(b);progress.append(i);return b});
    const toast=el("div","wr-toast");toast.hidden=true;toast.setAttribute("role","status");
    const sparks=el("div","wr-sparks");sparks.setAttribute("aria-hidden","true");
    for(let i=0;i<24;i++){
      const spark=el("i","",i%3?"·":"✦");
      spark.style.cssText="left:"+(i%2?93+i%7:i%8)+"%;top:"+(i*31%97)+"%;animation-delay:-"+(i*.74)+"s;font-size:"+(11+i%11)+"px";
      sparks.append(spark);
    }
    const scene=canvas.cloneNode(false),note=canvas.cloneNode(false);
    const view=el("div","wr-view"),track=el("div","wr-track");
    const pages=[note,canvas,canvas.cloneNode(false)];
    track.append(...pages);view.append(track);
    for(const layer of [scene,note]){layer.removeAttribute("role");layer.removeAttribute("aria-live");layer.setAttribute("aria-hidden","true")}
    scene.className="wr-scene";
    sky(scene);
    frame.append(view,scene,sparks,progress,tools,toast);dialog.append(frame,actions);
    const button=(parent,k,label,fn,cls="")=>{
      const b=el("button",cls);b.innerHTML=icon(k);b.type="button";b.setAttribute("aria-label",label);
      b.onclick=fn;parent.append(b);return b;
    };
    let closing=false,uploading=false,request;
    let n=0,elapsed=0,last=0,paused=reduced(),raf,notice;
    const final=()=>n===list.length-1;
    const setPause=on=>{
      paused=on;last=0;dialog.classList.toggle("wr-paused",on);
      pause.innerHTML=icon(on?"play":"pause");
      pause.setAttribute("aria-label",on?L("Продолжить","Play","继续","재생"):L("Пауза","Pause","暂停","일시 정지"));
      cancelAnimationFrame(raf);if(!on&&!final())raf=requestAnimationFrame(tick);
    };
    const pause=button(tools,"pause","",()=>setPause(!paused));
    function dismiss(){
      if(closing)return;
      closing=true;request?.abort();cancelAnimationFrame(raf);
      if(reduced()||!dialog.animate){dialog.close();return}
      const out=dialog.animate([{transform:getComputedStyle(dialog).transform,opacity:getComputedStyle(dialog).opacity},
        {transform:"translateY(38vh) scale(.82)",opacity:0,borderRadius:"42px"}],
        {duration:320,easing:"cubic-bezier(.25,.7,.25,1)",fill:"forwards"});
      out.onfinish=()=>dialog.close();
    }
    dialog.oncancel=e=>{e.preventDefault();dismiss()};
    button(tools,"close",L("Закрыть","Close","关闭","닫기"),dismiss);
    function tick(now){
      if(!dialog.open||paused||final())return;
      if(last&&!document.hidden)elapsed+=Math.min(100,now-last);
      last=now;bars[n].style.transform="scaleX("+Math.min(1,elapsed/5800)+")";
      if(elapsed>=5800)show(n+1);else raf=requestAnimationFrame(tick);
    }
    let moving=null,goal=0,displayed=0;
    function preparePages(){
      pages.forEach((layer,j)=>{
        const index=displayed+j-1,slide=list[index];
        layer.style.transform="translate3d("+((j-1)*100)+"%,0,0)";
        layer.style.visibility=slide?"visible":"hidden";
        layer.setAttribute("aria-hidden",String(j!==1));
        if(!slide||layer.dataset.page===String(index))return;
        paint(layer,slide);paint(layer,slide,true);
        layer.dataset.page=String(index);
        layer.setAttribute("aria-label",[slide.label,slide.value,slide.caption,slide.summary?.flat().join(" "),slide.sub].filter(Boolean).join(". "));
      });
    }
    function travel(offset=0){
      if(moving||closing)return;
      const target=goal,dir=Math.sign(target-displayed);
      track.style.transform="";
      if(reduced()||!track.animate||(!dir&&!offset)){
        displayed=target;preparePages();return;
      }
      if(Math.abs(target-displayed)>1){
        const next=pages[1+dir];
        paint(next,list[target]);paint(next,list[target],true);
        delete next.dataset.page;
        next.style.visibility="visible";
      }
      const duration=Math.max(140,Math.round((goal===displayed?270:420)*Math.abs(dir+offset)));
      moving=track.animate([{transform:"translate3d("+offset*100+"%,0,0)"},{transform:"translate3d("+(-dir*100)+"%,0,0)"}],
        {duration,easing:"cubic-bezier(.24,.76,.24,1)",fill:"forwards"});
      moving.onfinish=()=>{
        if(dir>0)pages.push(pages.shift());
        if(dir<0)pages.unshift(pages.pop());
        displayed=target;
        moving.cancel();moving=null;
        if(closing||!dialog.open)return;
        preparePages();
        if(goal!==displayed)travel();
      };
    }
    function show(i,offset=0){
      if(closing||uploading||dialog.querySelector(".wr-preview"))return;
      if(i<0||i>=list.length){if(offset)travel(offset);return}
      goal=n=i;elapsed=last=0;toast.hidden=true;
      travel(offset);
      bars.forEach((b,j)=>b.style.transform="scaleX("+(j<n||final()?1:0)+")");
      pause.hidden=final();replay.hidden=!final()||list.length===1;
      setPause(paused);
    }
    function hint(msg){toast.textContent=msg;toast.hidden=false;clearTimeout(notice);notice=setTimeout(()=>toast.hidden=true,4200)}
    async function exportSlide(){
      if(uploading||closing)return;
      setPause(true);
      if(moving){
        moving.cancel();moving=null;displayed=goal;preparePages();
      }
      const poster=el("canvas");
      poster.width=1620;poster.height=2880;
      sky(poster);
      const layer=poster.cloneNode(false);
      paint(layer,list[n]);paint(layer,list[n],true);
      const ctx=poster.getContext("2d");
      // Composite in bitmap pixels, independent of the preview's CSS and the sky transform.
      ctx.setTransform(1,0,0,1,0,0);
      ctx.drawImage(layer,0,0,poster.width,poster.height);
      layer.width=0;
      if(tg?.initData&&tg.isVersionAtLeast?.("7.8")&&tg.shareToStory){
        uploading=true;
        const btn=actions.querySelector(".wr-share");
        btn.disabled=true;btn.classList.add("wr-loading");
        try{
          const host="https://api.bodryash.ru/recap/";
          request=new AbortController();
          let jpg=await new Promise(resolve=>poster.toBlob(resolve,"image/jpeg",.94));
          for(const quality of [.88,.80,.70])if(jpg?.size>490000)jpg=await new Promise(resolve=>poster.toBlob(resolve,"image/jpeg",quality));
          if(!jpg||closing)throw Error("canvas");
          const timeout=setTimeout(()=>request.abort(),12000);
          let reply;
          try{
            reply=await fetch(host+"image",{method:"POST",headers:{"Content-Type":"image/jpeg","X-Launch":tg.initData},
              credentials:"omit",redirect:"error",body:jpg,signal:request.signal});
          }finally{clearTimeout(timeout)}
          const id=await reply.text();
          if(!reply.ok||!/^[0-9a-f-]{36}$/.test(id)||closing)throw Error("story");
          const url="https://t.me/FGPshedulebot";
          const options={text:title()+" · "+url};
          if(tg.initDataUnsafe?.user?.is_premium)options.widget_link={url,name:L("Открыть расписание","Open schedule","打开课表","시간표 열기")};
          tg.shareToStory(host+id+".jpg",options);
        }catch{
          if(!closing)hint(L("Не удалось открыть сторис. Попробуй ещё раз.","Could not open stories. Try again.","无法打开动态，请重试","스토리를 열 수 없습니다. 다시 시도하세요"));
        }finally{uploading=false;btn.disabled=false;btn.classList.remove("wr-loading")}
        return;
      }
      const pic=await new Promise(resolve=>poster.toBlob(resolve,"image/png"));
      if(!pic)return;
      const file=new File([pic],"semester-2026-"+(n+1)+".png",{type:"image/png"});
      if(navigator.canShare?.({files:[file]})){
        try{await navigator.share({files:[file]});return}catch(e){if(e.name==="AbortError")return}
      }
      if(tg?.initData&&/ios|android/.test(tg.platform)){
        const overlay=el("div","wr-preview"),img=el("img");
        img.src=URL.createObjectURL(pic);img.alt=pages[1].getAttribute("aria-label");
        overlay.append(img,el("span","",L("Удерживай фото, чтобы сохранить для сторис","Hold the image to save it for stories","长按图片保存到相册","사진을 길게 눌러 저장하세요")));
        const close=()=>{URL.revokeObjectURL(img.src);overlay.remove()};
        button(overlay,"close",L("Закрыть","Close","关闭","닫기"),close);
        dialog.append(overlay);dialog.addEventListener("close",close,{once:true});return;
      }
      const a=el("a");a.href=URL.createObjectURL(pic);a.download=file.name;
      dialog.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
      hint(L("Добавь сохранённое фото в сторис","Add the saved image to your story","将保存的图片添加到动态","저장한 사진을 스토리에 올려 보세요"));
    }
    const replay=button(actions,"replay",L("Ещё раз","Replay","重播","다시 보기"),()=>{paused=reduced();show(0)},"wr-round");
    const shareText=L("Поделиться в сторис","Share to stories","分享到动态","스토리에 공유");
    button(actions,"share",shareText,exportSlide,"wr-share").append(shareText);
    let start;
    const resetDrag=()=>{
      if(!start)return;
      const {wasPaused}=start;start=null;
      dialog.style.transition=reduced()?"none":"transform .32s cubic-bezier(.2,.85,.25,1),opacity .32s,border-radius .32s";
      dialog.style.transform="";dialog.style.opacity="";dialog.style.borderRadius="";
      setPause(wasPaused);
    };
    frame.onpointerdown=e=>{
      if(!e.isPrimary||closing||uploading||e.target.closest("button"))return;
      start={x:e.clientX,y:e.clientY,wasPaused:paused};
      frame.setPointerCapture(e.pointerId);dialog.style.transition="none";setPause(true);
    };
    frame.onpointermove=e=>{
      if(!start||!e.isPrimary||reduced())return;
      const dx=e.clientX-start.x;
      if(!start.axis&&Math.max(Math.abs(dx),Math.abs(e.clientY-start.y))>6)
        start.axis=Math.abs(dx)>Math.abs(e.clientY-start.y)?"x":"y";
      if(start.axis==="x"){
        if(moving)return;
        const edge=(dx>0&&n===0)||(dx<0&&final());
        start.offset=Math.max(-1,Math.min(1,dx/view.clientWidth))*(edge?.18:1);
        track.style.transform="translate3d("+start.offset*100+"%,0,0)";
        return;
      }
      const dy=Math.max(0,e.clientY-start.y),ratio=Math.min(1,dy/dialog.clientHeight);
      if(dy<5||Math.abs(e.clientX-start.x)>dy)return;
      dialog.style.transform="translateY("+dy+"px) scale("+(1-ratio*.22)+")";
      dialog.style.opacity=1-ratio*.55;dialog.style.borderRadius=Math.min(36,dy/3)+"px";
    };
    frame.onpointercancel=()=>{const offset=start?.offset;resetDrag();if(offset)travel(offset)};
    frame.onpointerup=e=>{
      if(!start||!e.isPrimary)return;
      const dx=e.clientX-start.x,dy=e.clientY-start.y;
      if(start.axis==="x"){
        const offset=start.offset||0;
        resetDrag();
        if(Math.abs(dx)>30)show(n+(dx>0?-1:1),offset);
        else if(offset)travel(offset);
        return;
      }
      if(dy>75&&Math.abs(dx)<dy){start=null;dismiss();return}
      resetDrag();
      if(Math.abs(dy)>22&&Math.abs(dy)>Math.abs(dx))return;
      const back=Math.abs(dx)>30?dx>0:e.clientX<frame.getBoundingClientRect().left+frame.clientWidth*.36;
      show(n+(back?-1:1));
    };
    dialog.onkeydown=e=>{
      if(e.key==="ArrowRight"||e.key==="ArrowLeft"){e.preventDefault();show(n+(e.key==="ArrowRight"?1:-1))}
    };
    const restoreSwipes=tg?.isVerticalSwipesEnabled&&tg?.isVersionAtLeast?.("7.7");
    if(restoreSwipes)tg.disableVerticalSwipes();
    dialog.onclose=()=>{moving?.cancel();if(restoreSwipes)tg.enableVerticalSwipes();cancelAnimationFrame(raf);clearTimeout(notice);dialog.remove()};
    // Keep day navigation from handling gestures while the story is open.
    for(const type of ["touchstart","touchmove","touchend","keydown","pointerdown","pointerup"]){
      dialog.addEventListener(type,event=>event.stopPropagation());
    }
    document.body.append(dialog);dialog.showModal();show(0);
  }
  function fireworks(){
    if(reduced())return;
    const canvas=el("canvas","wr-fire"),c=canvas.getContext("2d");
    const w=canvas.width=innerWidth,h=canvas.height=innerHeight;
    document.body.append(canvas);haptic("medium");
    const particles=Array.from({length:240},(_,i)=>{
      const a=Math.random()*Math.PI*2,r=40+Math.random()*Math.min(155,w*.36);
      return [w*[.27,.7,.49][i%3],h*[.34,.26,.47][i%3],Math.cos(a)*r,Math.sin(a)*r,i%3*430,[gold,"#ff626b","#7aebdb","#fff"][i%4]];
    });
    const then=performance.now();
    function draw(now){
      c.clearRect(0,0,w,h);
      for(const [x,y,vx,vy,delay,color] of particles){
        const f=(now-then-delay)/1500;
        if(f<0||f>1)continue;
        const d=1-(1-f)**3;c.globalAlpha=1-f*f;c.fillStyle=color;
        c.beginPath();c.arc(x+d*vx,y+d*vy+95*f*f,2.3-f,0,Math.PI*2);c.fill();
      }
      if(now-then<2450)requestAnimationFrame(draw);else canvas.remove();
    }
    requestAnimationFrame(draw);
  }
  let taps=0,previous=0;
  function gift(){
    const now=performance.now();
    taps=now-previous<1200?taps+1:1;previous=now;
    if(taps!==5)return;
    taps=0;haptic("medium");
    const predictions=[
      L("Вытянешь знакомый билет","You’ll draw a question you know","你会抽到熟悉的题目","익숙한 문제가 나올 거예요"),
      L("Первую пару перенесут","Your early class will start later","早八会推迟","첫 수업이 늦춰질 거예요"),
      L("Зачёт прилетит автоматом","You’ll pass without the test","你会免试通过","시험 없이 통과할 거예요")];
    open([{label:L("Твоё предсказание","Your fortune","你的新年预言","새해 운세"),value:predictions[Math.floor(Math.random()*3)],caption:"✦  2027  ✦",sub:L("Но конспект всё же пролистай","Still, take a look at your notes","不过别忘了复习","그래도 노트는 읽어 보세요")}]);
  }
  let armed=false;
  function midnight(){
    if(armed)return;armed=true;
    let played=false;
    const check=()=>{
      const delta=Date.now()-new Date(2027,0,1).getTime();
      if(!played&&!document.hidden&&delta>=0&&delta<60000){
        played=true;
        try{if(localStorage.getItem("wr.2027"))return;localStorage.setItem("wr.2027","1")}catch{}
        fireworks();
      }
    };
    check();document.addEventListener("visibilitychange",check);
    const wait=new Date(2027,0,1).getTime()-Date.now();
    if(wait>0)setTimeout(()=>{armed=false;document.removeEventListener("visibilitychange",check);midnight()},Math.min(wait+30,86400000));
  }
  function mount(group){
    const host=document.getElementById("winter-recap");
    if(!host)return;
    host.hidden=!season()||!group||!!group.teacher||!!prefs.planner||!data?.weeks?.length;
    if(season())midnight();
    document.body.classList.toggle("wr-season",season());
    if(host.hidden)return;
    if(!host.children.length){
      const mark=el("button","wr-mark wr-cap",":P");
      mark.setAttribute("aria-label",L("Нажми пять раз","Tap five times","点按五次","다섯 번 누르세요"));
      mark.onclick=gift;
      const b=el("button","wr-launch"),inner=el("span");
      inner.append(el("strong","",title()),el("small","",L("С сентября по декабрь","September to December","九月至十二月","9월부터 12월까지")+"  ·  2026"));
      b.innerHTML=icon("arrow");b.prepend(inner);host.append(mark,b);
      b.onclick=()=>{
        const s=stats(activeGroup());
        open(s.count?slides(s):[{label:title(),value:"2027",caption:L("За семестр нет данных","No semester data","暂无学期数据","학기 데이터가 없어요"),sub:L("Пусть в новом году будет больше свободного времени!","Here’s to more free time!","祝你有更多自由时间！","새해에는 여유가 가득하기를!")}]);
      };
    }
    const brand=document.querySelector(".web-brand-mark");
    if(brand&&!brand.classList.contains("wr-cap")){
      brand.classList.add("wr-cap");brand.addEventListener("click",gift);
    }
  }
  return {mount,phrase};
})();
