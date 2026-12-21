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
  window.languagePicker=()=>{
    const select=document.createElement("select");
    select.setAttribute("aria-label",({en:"Language",ru:"Язык",zh:"语言",ko:"언어"})[window.__lang]);
    select.className="site-language";
    select.style.cssText="font:600 14px system-ui;color:inherit;background:rgba(127,127,127,.1);border:0;border-radius:14px;padding:8px;cursor:pointer;width:auto;flex:none";
    const flags={ru:"🇷🇺",en:"🇺🇸",zh:"🇨🇳",ko:"🇰🇷"};
    for(const [code,title] of Object.entries(names)) select.add(new Option(flags[code]+" "+title,code));
    select.style.minWidth="115px";
    select.style.maxWidth="100%";
    select.title=select.getAttribute("aria-label")+" · "+names[window.__lang];
    select.value=window.__lang;
    select.onchange=()=>{
      try{localStorage.setItem("schedule.lang",select.value)}catch{}
      const url=new URL(location.href);
      url.searchParams.set("lang",select.value);
      location.replace(url);
    };
    return select;
  };
})();