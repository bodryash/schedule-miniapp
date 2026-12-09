// Used before the website's first paint and before the app loads its dictionary.
window.siteLanguage = (() => {
  const languages = ["ru", "en", "zh", "ko"];
  function preference() {
    const requested = new URLSearchParams(location.search).get("lang");
    if (languages.includes(requested)) return requested;
    try {
      const saved = localStorage.getItem("schedule.lang");
      if (languages.includes(saved)) return saved;
    } catch {}
    return "";
  }
  function country() {
    try { return sessionStorage.getItem("schedule.siteCountry") || ""; } catch { return ""; }
  }
  function language() {
    const chosen = preference();
    if (chosen) return chosen;
    const user = window.Telegram?.WebApp?.initDataUnsafe?.user;
    const code = (user?.language_code || navigator.language || "").split("-")[0].toLowerCase();
    if (!user && (country() === "US" || code === "en")) return "en";
    return ["zh", "ko"].includes(code) ? code : "ru";
  }
  async function checkCountry() {
    if (preference() || country() || language() === "en" || window.Telegram?.WebApp?.initData) return language();
    // Only request the country code. Never send a referrer, cookies or account data.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1800);
    try {
      const response = await fetch("https://api.country.is/", {
        signal: controller.signal, credentials: "omit", referrerPolicy: "no-referrer"
      });
      if (response.ok) {
        const {country: code} = await response.json();
        if (/^[A-Z]{2}$/.test(code)) {
          try { sessionStorage.setItem("schedule.siteCountry", code); } catch {}
          if (code === "US") return preference() || "en";
        }
      }
    } catch {} finally { clearTimeout(timeout); }
    return language();
  }
  return {language, checkCountry};
})();
