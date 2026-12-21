(() => {
  const names={ru:"Русский",en:"English",zh:"中文",ko:"한국어"};
  const valid=k=>Object.prototype.hasOwnProperty.call(names,k);
  function language(){
    const asked=new URLSearchParams(location.search).get("lang");
    if(valid(asked))return asked;
    try{const saved=localStorage.getItem("schedule.lang");if(valid(saved))return saved}catch{}
    const tg=window.Telegram?.WebApp?.initDataUnsafe?.user?.language_code;
    const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
    if(!tg && /^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Boise|Juneau|Sitka|Nome|Adak|Yakutat|Metlakatla|Menominee|Indianapolis|Louisville|Indiana\/.+|Kentucky\/.+|North_Dakota\/.+)|Pacific\/Honolulu|US\/.+)$/.test(zone))return "en";
    const code=(tg||navigator.language||"").split("-")[0].toLowerCase();
    return valid(code)?code:"ru";
  }
  window.__lang=document.documentElement.lang=language();
  window.languagePicker=(custom=false)=>{
    const select=document.createElement("select");
    select.setAttribute("aria-label",({en:"Language",ru:"Язык",zh:"语言",ko:"언어"})[window.__lang]);
    select.className="site-language";
    select.style.cssText="font:600 14px system-ui;color:inherit;background:rgba(127,127,127,.1);border:0;border-radius:14px;padding:8px;cursor:pointer;width:auto;flex:none";
    const flags={ru:"🇷🇺",en:"🇺🇸",zh:"🇨🇳",ko:"🇰🇷"};
    for(const [code,title] of Object.entries(names)) select.add(new Option(flags[code]+" "+title,code));
    // Windows system fonts often show two country letters instead of the flag.
      const designs={
        ru:'<path fill="white" d="M0 0h30v20H0z"/><path fill="#0039a6" d="M0 6.67h30v6.67H0z"/><path fill="#d52b1e" d="M0 13.33h30V20H0z"/>',
        en:'<path fill="white" d="M0 0h30v20H0z"/><path stroke="#b22234" stroke-width="1.54" d="'+Array.from({length:7},(_,i)=>'M0 '+(.77+i*3.077)+'h30').join(' ')+'"/><path fill="#3c3b6e" d="M0 0h14v10.77H0z"/>'+Array.from({length:50},(_,i)=>'<circle cx="'+(1+(i%6)*2.2+(Math.floor(i/6)%2)*.7)+'" cy="'+(1+Math.floor(i/6)*1.1)+'" r=".35" fill="white"/>').join(""),
        zh:'<path fill="#de2910" d="M0 0h30v20H0z"/><path fill="#ffde00" d="M5 2l1 2h2L6.4 5.5 7 8 5 6.5 3 8l.6-2.5L2 4h2zM10 1h1v1h-1zM12 3h1v1h-1zM12 6h1v1h-1zM10 8h1v1h-1z"/>',
        ko:'<path fill="white" d="M0 0h30v20H0z"/><g transform="rotate(32 15 10)"><circle cx="15" cy="10" r="5" fill="#0047a0"/><path fill="#cd2e3a" d="M10 10a5 5 0 0 1 10 0a2.5 2.5 0 0 0-5 0a2.5 2.5 0 0 1-5 0"/><path stroke="black" d="M5 7v6m1.5-6v6M8 7v6M22 7v6m1.5-6v6M25 7v6"/></g><path stroke="black" d="M4 13l4 4m-3-5 4 4m-3-5 4 4M20 5l4 4m-3-5 4 4m-3-5 4 4"/>'
      };
    if (/Windows/.test(navigator.userAgent)) {
      for(const option of select.options)option.text=names[option.value];
      const icon='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20">'+designs[window.__lang]+'</svg>';
      select.style.backgroundImage='url("data:image/svg+xml,'+encodeURIComponent(icon)+'")';
      select.style.backgroundRepeat="no-repeat";
      select.style.backgroundPosition="8px center";
      select.style.backgroundSize="20px auto";
      select.style.paddingLeft="34px";
    }
    select.style.minWidth="120px";
    select.style.maxWidth="100%";
    select.title=select.getAttribute("aria-label")+" · "+names[window.__lang];
    select.value=window.__lang;
    select.onchange=()=>{
      try{localStorage.setItem("schedule.lang",select.value)}catch{}
      const url=new URL(location.href);
      url.searchParams.set("lang",select.value);
      location.replace(url);
    };
    if(!custom || !window.HTMLDialogElement)return select;
    const lang=window.__lang;
    const make=(tag,cls,text="")=>{
      const el=document.createElement(tag);
      el.className=cls;
      el.textContent=text;
      if(tag==="button")el.type="button";
      return el;
    };
    function flag(code){
      const image=make("img","lang-flag");
      image.alt="";
      image.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20">'+designs[code]+'</svg>');
      return image;
    }
    const trigger=make("button","lang-trigger");
    trigger.setAttribute("aria-label",select.title);
    trigger.title=select.title;
    trigger.setAttribute("aria-haspopup","dialog");
    trigger.setAttribute("aria-expanded","false");
    trigger.append(flag(lang),make("span","lang-long",names[lang]),make("span","lang-short",lang.toUpperCase()),make("span","lang-arrow"));
    const panel=make("dialog","lang-panel");
    panel.setAttribute("aria-label",select.getAttribute("aria-label"));
    for(const [code,name] of Object.entries(names)){
      const item=make("button","lang-choice");
      item.lang=code;
      item.append(flag(code),make("span","",name));
      item.setAttribute("aria-pressed",String(code===lang));
      item.onclick=()=>{
        panel.close();
        if(code!==lang){select.value=code;select.onchange()}
      };
      panel.append(item);
    }
    trigger.onclick=e=>{
      e.stopPropagation();
      document.body.append(panel);
      panel.showModal();
      const rect=trigger.getBoundingClientRect();
      panel.style.left=Math.max(10,Math.min(innerWidth-panel.offsetWidth-10,rect.right-panel.offsetWidth))+"px";
      panel.style.top=Math.max(8,Math.min(innerHeight-panel.offsetHeight-8,rect.bottom+8))+"px";
      trigger.setAttribute("aria-expanded","true");
      panel.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
    };
    panel.onclick=e=>{if(e.target===panel)panel.close()};
    panel.onclose=()=>{trigger.setAttribute("aria-expanded","false");panel.remove()};
    return trigger;
  };
})();