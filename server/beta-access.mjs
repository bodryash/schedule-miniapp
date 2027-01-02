import { randomBytes } from "node:crypto";

const ttl = 12 * 3600;
const sessions = new Map();
const cookie = "__Host-schedule-beta";
const gate = `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Вход в бету</title>
<style>
html{color-scheme:light dark;font:16px system-ui}
body{margin:0;display:grid;place-content:center;text-align:center;min-height:100vh;min-height:100dvh;padding:0 24px}
button{font:inherit;border:0;border-radius:18px;background:#e47513;color:white;padding:12px 20px}
#status{max-width:25rem;line-height:1.45}
#status:empty{display:none}
#pulse:not([hidden]){display:flex;gap:7px;align-items:center;justify-content:center}
#pulse i{width:9px;height:9px;border-radius:50%;background:currentColor;opacity:.6}
@media(prefers-reduced-motion:no-preference){
  #pulse i{animation:lift .94s ease-in-out infinite}
  #pulse i:nth-child(2){animation-delay:.1s}
  #pulse i:nth-child(3){animation-delay:.2s}
  @keyframes lift{0%,65%,100%{transform:translateY(0) scale(.85);opacity:.3}32%{transform:translateY(-5px) scale(1.1);opacity:.86}}
}
</style>
<div id="pulse" role="status" aria-label="Загрузка"><i></i><i></i><i></i></div>
<p id="status" role="status"></p><button id="retry" hidden>Повторить вход</button>
<script>
const pulse = document.getElementById("pulse");
const label = document.getElementById("status"), retry = document.getElementById("retry");
// Read the signed launch payload directly. Keep it out of URLs and logs.
const hash = location.hash.slice(1);
const args = new URLSearchParams(hash.slice(hash.indexOf("?") + 1));
let data = args.get("tgWebAppData");
if (!data) {
  try { data = JSON.parse(sessionStorage.getItem("__telegram__initParams"))?.tgWebAppData; } catch {}
}
function show(message) {
  pulse.hidden = true;
  label.textContent = message;
  retry.hidden = !data;
  try {
    if (window.TelegramWebviewProxy) window.TelegramWebviewProxy.postEvent("web_app_ready","{}");
    else if (window.webkit?.messageHandlers?.performAction) window.webkit.messageHandlers.performAction.postMessage({eventName:"web_app_ready",eventData:"{}"});
    else if (window.parent !== window) window.parent.postMessage(JSON.stringify({eventType:"web_app_ready"}),"https://web.telegram.org");
  } catch {}
}
async function login() {
  if (!data) return show("Откройте бету кнопкой из команды /beta в боте @FGPshedulebot.");
  retry.hidden = true;
  label.textContent = "";
  pulse.hidden = false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const options = {signal:controller.signal, credentials:"same-origin", cache:"no-store"};
    const r = await fetch("/_beta/login", {...options,method:"POST",body:data});
    if (r.status === 403) return show("Вход не подтверждён. Закройте окно и снова отправьте /beta с разрешённого аккаунта.");
    if (r.status !== 204) throw new Error();
    const probe = await fetch("/", {...options,method:"HEAD"});
    if (probe.status === 401) return show("Telegram не сохранил вход. Закройте окно и откройте бету заново через /beta.");
    if (!probe.ok) throw new Error();
    location.reload();
  } catch { show("Не удалось подключиться к бете. Попробуйте ещё раз."); }
  finally { clearTimeout(timer); }
}
retry.onclick = login;
login();
</script></html>`;

export async function betaAccess(req, res, env, verify, canAccess, readBody) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.url === "/_beta/login" && req.method === "POST") {
    const data = (await readBody(req)).toString("utf8");
    const params = new URLSearchParams(data);
    const age = Date.now()/1000 - Number(params.get("auth_date"));
    const user = !params.has("web") && age >= -30 && age < 300 && await verify(data, env.BOT_TOKEN);
    if (!user || !(await canAccess(env, user.id))) {
      res.writeHead(403).end();
      return;
    }
    for (const [key, expires] of sessions) if (expires <= Date.now()) sessions.delete(key);
    const key = randomBytes(32).toString("hex");
    sessions.set(key, Date.now() + ttl * 1000);
    res.setHeader("Set-Cookie", cookie + "=" + key + "; Path=/; Secure; HttpOnly; SameSite=None; Max-Age=" + ttl);
    res.writeHead(204).end();
    return;
  }
  const token = (req.headers.cookie || "").split(/;\s*/).find(v => v.startsWith(cookie+"="))?.slice(cookie.length+1);
  if (req.url === "/_beta/check" && sessions.get(token) > Date.now()) {
    res.writeHead(204).end();
    return;
  }
  res.writeHead(401, {"Content-Type":"text/html; charset=utf-8"}).end(gate);
}
