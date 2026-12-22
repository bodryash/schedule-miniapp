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
    const list=[{label:title(),value:String(s.count),caption:pairs,sub:L("Сколько всего случилось с сентября","Look how far you’ve come since September","九月以来的点点滴滴","9월부터 함께한 시간")}];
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
  const gold="#ffda8c",ivory="#fff3d8";
  function paint(canvas,slide,index){
    const c=canvas.getContext("2d");
    c.setTransform(canvas.width/1080,0,0,canvas.height/1920,0,0);
    const [base,light,shade]=[
      ["#81152b","#e74938","#420821"],["#053d38","#16957c","#031926"],
      ["#17304f","#4078c2","#090f27"],["#502049","#bd4670","#240c30"]
    ][slide.summary?0:index%4];
    const gradient=c.createRadialGradient(410,790,0,510,800,1220);
    gradient.addColorStop(0,light);gradient.addColorStop(.55,base);gradient.addColorStop(1,shade);
    c.fillStyle=gradient;c.fillRect(0,0,1080,1920);
    let seed=1547;
    const rand=()=>((seed=seed*16807%2147483647)/2147483647);
    function line(x,y,X,Y,color,width=2){
      c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.strokeStyle=color;c.lineWidth=width;c.stroke();
    }
    function dot(x,y,r,color){
      c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();
    }
    function star(x,y,r){
      c.save();c.translate(x,y);c.scale(.75,1);c.beginPath();c.moveTo(0,-r);
      for(let k=0;k<4;k++){c.quadraticCurveTo(0,0,r,0);c.rotate(Math.PI/2)}
      c.fillStyle=gold;c.fill();c.restore();
    }
    for(let i=0;i<480;i++)dot(rand()*1080,rand()*1920,rand()*3,ivory+"65");
    for(let i=0;i<26;i++){
      const x=rand()*1080,y=rand()*1920;
      if(y<300||y>1620||((x<125||x>955)&&y<1390))star(x,y,10+rand()*26);
    }
    function pine(x,y,a){
      c.save();c.translate(x,y);c.rotate(a);
      line(0,0,440,0,gold+"a0",4);
      for(let i=0;i<95;i++){
        const t=i*4.5,h=(.6+rand()*.6)*(1-t/530);
        for(const sign of [-1,1])line(t,0,t+110*h,sign*(60+rand()*65)*h,gold+(i%3?"77":"ca"),2);
      }
      c.restore();
    }
    pine(-30,1880,-1.28);pine(-30,1890,-.82);pine(1110,1890,-1.9);pine(1110,1890,-2.4);
    function text(str,y,size,style="600",color=ivory,width=930,x=540){
      c.fillStyle=color;c.textAlign="center";c.textBaseline="middle";
      const serif=style.includes("italic")||style==="400";
      c.font=style+" "+size+"px "+(serif?'Georgia, "Times New Roman", serif':'Arial, sans-serif');
      c.fillText(String(str),x,y,width);
    }
    function wrap(str,y,size,maxLines,width=850,style="italic",color=ivory){
      let lines;
      do{
        c.font=style+" "+size+"px Georgia,serif";lines=[""];
        for(const word of String(str).split(/(\s+|(?=[\u3000-\u9fff]))/u)){
          if(c.measureText(lines.at(-1)+word).width>width&&lines.at(-1).trim())lines.push(word);
          else lines[lines.length-1]+=word;
        }
        if(lines.length<=maxLines&&lines.every(v=>c.measureText(v).width<=width))break;
        size-=4;
      }while(size>40);
      lines.forEach((v,i)=>text(v.trim(),y+(i-(lines.length-1)/2)*size*1.07,size,style,color,width));
    }
    text(":P   /   2026",155,42,"bold",ivory,410,265);
    line(540,0,540,256,gold,3);star(540,224,38);
    c.strokeStyle=gold;c.lineWidth=4;c.beginPath();c.arc(540,291,23,Math.PI,2*Math.PI);c.stroke();
    c.fillStyle=gold;c.fillRect(484,290,112,44);
    for(let i=0;i<9;i++)line(492+i*12,291,492+i*12,333,shade+"66",4);
    c.save();c.translate(540,857);
    const ball=c.createRadialGradient(-190,-300,5,0,0,530);
    ball.addColorStop(0,light);ball.addColorStop(.7,base);ball.addColorStop(.91,shade);ball.addColorStop(1,base);
    dot(0,0,530,ball);
    for(const r of [530,519,490]){
      c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.strokeStyle=r===519?gold+"70":gold;c.lineWidth=r===530?5:2;c.stroke();
    }
    for(let i=0;i<144;i++){
      c.rotate(Math.PI/72);dot(0,-505,i%6===0?5:2,gold);
      if(i%18===0)star(0,-505,23);
    }
    c.restore();
    if(slide.value?.includes(":")){
      for(let i=0;i<60;i++){
        const a=i*Math.PI/30,r=i%5?465:435;
        line(540+Math.sin(a)*478,857+Math.cos(a)*478,540+Math.sin(a)*r,857+Math.cos(a)*r,gold,i%5?2:6);
      }
    }
    star(540,460,42);
    text(slide.label,565,50,"600",gold,685);
    if(slide.summary){
      const rows=slide.summary;
      rows.forEach(([label,value],i)=>{
        const y=858+(i-(rows.length-1)/2)*165;
        text(label,y,46,"600",ivory,405,390);
        text(value,y,107,"italic",gold,254,786);
        if(i<rows.length-1)line(213,y+79,867,y+79,gold+"77");
      });
    }else{
      if(slide.bars){
        const peak=Math.max(...slide.bars);
        slide.bars.forEach((v,j)=>{
          const h=Math.max(5,v/peak*186),x=270+j*90;
          c.fillStyle=v===peak?gold:ivory+"99";
          c.fillRect(x-24,999-h,48,h);
          text(new Intl.DateTimeFormat(LOCALE,{weekday:"short"}).format(new Date(2026,11,7+j)),1040,29,"600",ivory,79,x);
        });
        text(slide.value,695,117,"400",ivory,760);
      }else wrap(slide.value,852,/^\d+$/.test(slide.value)?410:slide.value.includes(":")?250:130,3,875,"400");
      text(slide.caption,1155,47,"600",ivory,682);
    }
    star(540,1252,35);star(479,1252,14);star(601,1252,14);
    wrap(slide.sub,1510,66,2,835,"italic",ivory);
    text("bodryash.ru",1720,48,"bold",gold);
    text("@FGPshedulebot",1780,36,"500",ivory);
  }
  const paths={
    close:"M5 5l14 14M5 19L19 5",pause:"M8 5v14M16 5v14",play:"M7 4l12 8-12 8Z",
    share:"M12 16V2m-5 5 5-5 5 5M5 10H3v11h18V10h-2",save:"M12 2v14m-5-5 5 5 5-5M4 17v4h16v-4",
    arrow:"M9 6l6 6-6 6",replay:"M4 11a8 8 0 1 1 2 7M4 4v7h7"
  };
  const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="'+paths[k]+'"/></svg>';
  let modal;
  function open(list){
    if(modal?.open)return;
    const dialog=modal=el("dialog","wr-dialog");
    dialog.setAttribute("aria-label",title());
    const frame=el("div","wr-frame"),progress=el("div","wr-progress"),tools=el("div","wr-tools"),actions=el("div","wr-actions");
    const canvas=el("canvas");canvas.width=1620;canvas.height=2880;
    canvas.setAttribute("role","img");canvas.setAttribute("aria-live","polite");
    const bars=list.map(()=>{const i=el("i"),b=el("b");i.append(b);progress.append(i);return b});
    const toast=el("div","wr-toast");toast.hidden=true;toast.setAttribute("role","status");
    const sparks=el("div","wr-sparks");sparks.setAttribute("aria-hidden","true");
    for(let i=0;i<24;i++){
      const spark=el("i","",i%3?"·":"✦");
      spark.style.cssText="left:"+(i%2?93+i%7:i%8)+"%;top:"+(i*31%97)+"%;animation-delay:-"+(i*.74)+"s;font-size:"+(11+i%11)+"px";
      sparks.append(spark);
    }
    frame.append(canvas,el("div","wr-orbit"),sparks,progress,tools,toast);dialog.append(frame,actions);
    const button=(parent,k,label,fn,cls="")=>{
      const b=el("button",cls);b.innerHTML=icon(k);b.type="button";b.setAttribute("aria-label",label);
      b.onclick=fn;parent.append(b);return b;
    };
    let closing=false,uploading=false,request;
    let n=0,elapsed=0,last=0,paused=reduced(),raf,notice,art;
    const final=()=>n===list.length-1;
    const setPause=on=>{
      paused=on;last=0;dialog.classList.toggle("wr-paused",on);
      if(art&&!final())on?art.pause():art.play();pause.innerHTML=icon(on?"play":"pause");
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
    function show(i){
      if(closing||uploading||dialog.querySelector(".wr-preview"))return;
      if(i<0||i>=list.length)return;
      const dir=i>=n?1:-1;
      n=i;elapsed=last=0;toast.hidden=true;
      const slide=list[n];
      const hue=["#81152b","#053d38","#17304f","#502049"][slide.summary?0:n%4];
      frame.style.setProperty("--wr-bg",hue);
      frame.querySelector(".wr-old")?.remove();
      if(canvas.hasAttribute("aria-label")&&!reduced()&&canvas.animate){
        const old=canvas.cloneNode(false);
        old.getContext("2d").drawImage(canvas,0,0);
        old.className="wr-old";old.setAttribute("aria-hidden","true");
        frame.insertBefore(old,canvas.nextSibling);
        old.animate([{opacity:1},{opacity:0,transform:"translateX("+(-dir*6)+"%) scale(1.05)"}],{duration:510,easing:"cubic-bezier(.22,.65,.26,1)"}).onfinish=()=>old.remove();
      }
      paint(canvas,slide,n);
      canvas.setAttribute("aria-label",[slide.label,slide.value,slide.caption,slide.summary?.flat().join(" "),slide.sub].filter(Boolean).join(". "));

      art?.cancel();
      if(!reduced()&&canvas.animate)art=canvas.animate([
        {opacity:.7,transform:"translateX("+dir*9+"%) scale(1.045)"},
        {opacity:1,transform:"translateX(0) scale(1)",offset:.11},
        {opacity:1,transform:"scale(1.022)"}
      ],{duration:5600,easing:"linear",fill:"forwards"});
      bars.forEach((b,j)=>b.style.transform="scaleX("+(j<n||final()?1:0)+")");
      pause.hidden=final();replay.hidden=!final()||list.length===1;
      setPause(paused);
    }
    function hint(msg){toast.textContent=msg;toast.hidden=false;clearTimeout(notice);notice=setTimeout(()=>toast.hidden=true,4200)}
    async function exportSlide(share){
      if(uploading||closing)return;
      setPause(true);
      if(share&&tg?.initData&&tg.isVersionAtLeast?.("7.8")&&tg.shareToStory){
        uploading=true;
        const btn=actions.querySelector(".wr-share");
        btn.disabled=true;btn.classList.add("wr-loading");
        try{
          const host="https://fgp-schedule-beta.bodryash.workers.dev/recap/";
          request=new AbortController();
          let jpg=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",.94));
          if(jpg?.size>900000)jpg=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",.84));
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
          if(!closing)hint(L("Не удалось открыть сторис. Повтори или сохрани фото стрелкой.","Try again or save the image with the arrow.","请重试或点击箭头保存图片","다시 시도하거나 화살표로 저장하세요"));
        }finally{uploading=false;btn.disabled=false;btn.classList.remove("wr-loading")}
        return;
      }
      const pic=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
      if(!pic)return;
      const file=new File([pic],"semester-2026-"+(n+1)+".png",{type:"image/png"});
      if(share&&navigator.canShare?.({files:[file]})){
        try{await navigator.share({files:[file]});return}catch(e){if(e.name==="AbortError")return}
      }
      if(tg?.initData&&/ios|android/.test(tg.platform)){
        const overlay=el("div","wr-preview"),img=el("img");
        img.src=URL.createObjectURL(pic);img.alt=canvas.getAttribute("aria-label");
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
    button(actions,"share",shareText,()=>exportSlide(true),"wr-share").append(shareText);
    button(actions,"save",L("Сохранить PNG","Save PNG","保存 PNG","PNG 저장"),()=>exportSlide(false),"wr-round");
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
      const dy=Math.max(0,e.clientY-start.y),ratio=Math.min(1,dy/dialog.clientHeight);
      if(dy<5||Math.abs(e.clientX-start.x)>dy)return;
      dialog.style.transform="translateY("+dy+"px) scale("+(1-ratio*.22)+")";
      dialog.style.opacity=1-ratio*.55;dialog.style.borderRadius=Math.min(36,dy/3)+"px";
    };
    frame.onpointercancel=resetDrag;
    frame.onpointerup=e=>{
      if(!start||!e.isPrimary)return;
      const dx=e.clientX-start.x,dy=e.clientY-start.y;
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
    dialog.onclose=()=>{if(restoreSwipes)tg.enableVerticalSwipes();cancelAnimationFrame(raf);clearTimeout(notice);dialog.remove()};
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
      inner.append(el("strong","",title()),el("small","",L("Твоя осень в цифрах","Your autumn in numbers","用数字回顾秋季","숫자로 보는 가을")+"  ·  2026"));
      b.innerHTML=icon("arrow");b.prepend(inner);host.append(mark,b);
      b.onclick=()=>{
        const s=stats(activeGroup());
        open(s.count?slides(s):[{label:title(),value:"2027",caption:L("За осень нет данных","No autumn classes found","没有秋季课程数据","가을 수업 기록이 없어요"),sub:L("Пусть в новом году будет больше свободного времени!","Here’s to more free time!","祝你有更多自由时间！","새해에는 여유가 가득하기를!")}]);
      };
    }
    const brand=document.querySelector(".web-brand-mark");
    if(brand&&!brand.classList.contains("wr-cap")){
      brand.classList.add("wr-cap");brand.addEventListener("click",gift);
    }
  }
  return {mount,phrase};
})();
