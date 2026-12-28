// DOM adapter for Liquid Glass. Leave normal navigation intact without motion.
(() => {
  const bar=document.getElementById("tabs"), lens=document.getElementById("tabs-drop");
  if(!bar||!lens||!window.scheduleTabMotion)return;
  const mobile=matchMedia("(max-width:899px)");
  const reduce=matchMedia("(prefers-reduced-motion:reduce)");
  let model,buttons=[],box,frame=0,previous=0,gesture=null,suppress=0;
  function tick(time){
    frame=0;
    if(!model)return;
    const dt=previous?Math.min(.034,(time-previous)/1000):1/60;
    previous=time;
    const f=model.step(dt), l=f.lens;
    lens.style.setProperty("--lens-left",(l.x-l.w/2)+"px");
    lens.style.setProperty("--lens-width",l.w+"px");
    lens.style.setProperty("--lens-y",l.sy*(1+l.grow/Math.max(1,box.height-10)));
    lens.style.setProperty("--lift",f.up);
    bar.style.setProperty("--pull-x",f.bar.x+"px");
    bar.style.setProperty("--pull-y",f.bar.y+"px");
    bar.style.setProperty("--grow",f.bar.sx+" "+f.bar.sy);
    if(f.moving)frame=requestAnimationFrame(tick);
    else previous=0;
  }
  function wake(){if(!frame)frame=requestAnimationFrame(tick)}
  function sync(){
    buttons=Array.from(bar.querySelectorAll(".tab:not([hidden])")).filter(b=>b.offsetWidth);
    const active=buttons.findIndex(b=>b.classList.contains("tab--on"));
    if(active<0||!mobile.matches||reduce.matches||bar.hidden){
      model=null;gesture=null;if(bar.classList.contains("glass-live"))bar.classList.remove("glass-live");return;
    }
    if(gesture)return;
    box=bar.getBoundingClientRect();
    const size={w:bar.clientWidth,h:bar.clientHeight,slots:buttons.map(b=>({x:b.offsetLeft+b.offsetWidth/2,w:b.offsetWidth}))};
    if(!model){
      model=window.scheduleTabMotion(size,active);
      model.rest(active);
      tick(performance.now());
      bar.classList.add("glass-live");
    }else{
      model.layout(size);
      model.select(active);
      wake();
    }
  }
  // Highlight only the control in use. No idle pointer tracking.
  document.addEventListener("pointerdown",event=>{
    if(reduce.matches||!event.isPrimary)return;
    const target=event.target.closest(".bar-actions button,.forum-fab,.sheet .primary,.sheet-x,#dl-chips .dl-chip");
    if(!target||target.disabled||target.classList.contains("glass-press"))return;
    target.classList.add("glass-press");
    setTimeout(()=>target.classList.remove("glass-press"),380);
  },{passive:true});
  const point=e=>({x:e.clientX-box.left,y:e.clientY-box.top});
  bar.addEventListener("pointerdown",e=>{
    const button=e.target.closest(".tab");
    if(!model||gesture||!button||!e.isPrimary||e.button!==0)return;
    suppress=0;
    box=bar.getBoundingClientRect();
    if(!model.press(point(e)))return;
    gesture={id:e.pointerId,x:e.clientX,drag:false,button};
    button.setPointerCapture?.(e.pointerId);
    wake();
  });
  bar.addEventListener("pointermove",e=>{
    if(!gesture||gesture.id!==e.pointerId)return;
    if(Math.abs(e.clientX-gesture.x)>7)gesture.drag=true;
    if(gesture.drag)model.move(point(e));
  });
  function release(e){
    if(!gesture||gesture.id!==e.pointerId)return;
    const drag=gesture.drag, choose=e.type==="pointerup"&&Math.abs(e.clientY-box.top-box.height/2)<box.height;
    const index=model.release(choose&&drag);
    gesture=null;
    if(drag||!choose)suppress=performance.now()+400;
    if(drag&&choose)buttons[index]?.click();
    wake();
  }
  for(const type of ["pointerup","pointercancel","lostpointercapture"])bar.addEventListener(type,release);
  bar.addEventListener("click",e=>{
    if(e.isTrusted&&e.detail&&performance.now()<suppress){e.preventDefault();e.stopImmediatePropagation()}
  },true);
  const observer=new MutationObserver(records=>{
    if(records.some(r=>r.attributeName==="hidden"||r.target.matches(".tab")))sync();
  });
  observer.observe(bar,{attributes:true,subtree:true,attributeFilter:["class","hidden"]});
  if(window.ResizeObserver)new ResizeObserver(sync).observe(bar);
  for(const query of [mobile,reduce])query.addEventListener?.("change",sync);
  sync();
})();
