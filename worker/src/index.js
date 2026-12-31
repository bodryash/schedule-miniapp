import { calendarFor, filterPlan, groupCode, validTime, readEvents, titledLesson } from "./reminder-calendar.js";
import { weeklyAllowed, calendarDate } from "./academic-period.js";
import {sender, handle as userHandle, replyRecipient} from "./sender.js";
import {ownerConsole,consoleTransport} from "./owner-console.js";
import {ownerDraft,ownerClick} from "./owner-actions.js";
import {roomQuestion,classQuestion} from "./room-question.js";
function ownerTools(env){
  const callTelegram=env.consoleCall || telegramApi;
  return {themes:THEME_NAMES,resolveTargets,findPerson,escape,broadcast:draftBroadcast,
    telegram:(method,payload)=>callTelegram(env.BOT_TOKEN,method,payload)};
}
import {groupQuestion, preference, morningNotes, DAY_LIMIT, sessionRecords, sessionWrite, datesReply, wantsDates} from "./study-tools.js";
import {context,remember,followUp,metric,report,humanMode,switchMode,modeKeyboard} from "./study-dialog.js";
import * as planner from "./planner.js";
import {taskPilot,taskLead,dueTasks,ensureAlerts,taskClaim} from "./task-alerts.js";
/**
 * Бот на вебхуке: Telegram сам стучится сюда, поэтому ничего крутить на
 * компьютере не нужно. Отвечает на /start сообщением с кнопкой,
 * открывающей мини-приложение, и на /stats — сводкой по открытиям.
 *
 * Второй маршрут — POST /hit: мини-приложение сообщает, что его открыли.
 * Считает обезличенно, см. schema.sql.
 */

import { handleIcs } from "./ics.js";
import {
  addDays,
  answerInline,
  dateLabel,
  iso,
  loadGroups,
  loadJson,
  loadTenants,
  DEFAULT_TENANT,
  normalize,
  parityOf,
  parseDay,
  shiftOf,
  today,
} from "./inline.js";
import {
  banCommand,
  bansList,
  canComment,
  commentCounts,
  commentsApi,
  deleteCommentCommand,
  listCommentsCommand,
  moderateComment,
  purgeAuthor,
  unbanCommand,
} from "./comments.js";
import { gameApi, gameCommand, gameTick } from "./game.js";
import { karmaCommand } from "./forum-fun.js";
import { refActivate, refApi, refCommand, refStart, refTick } from "./referral.js";
import { shownSubject } from "./subjects.js";
import {aiHealth,aiProblems} from "./study-health.js";
import {agendaIntent,agendaReply} from "./study-agenda.js";
import {studentMenu,studyWindow} from "./student-menu.js";
import {moveDay,studyDay} from "./study-time.js";
import {rangeQuestion} from "./study-range.js";
import { scheduleOf, answerWidget, dayPayload, sendDayWidget } from "./widget.js";
import { promoTick } from "./promo.js";
import { avaSig, forumApi, forumCloseConfirm, forumCommand, forumFun, forumModerate, forumWipe } from "./forum.js";

let forumErrorAt = 0;
/** true — владельцу про ошибку форума недавно уже писали. */
function forumErrorQuiet() {
  if (Date.now() - forumErrorAt < 10 * 60 * 1000) return true;
  forumErrorAt = Date.now();
  return false;
}

// На своём сервере адрес приложения задаётся в настройках (APP_URL), в
// Cloudflare остаётся прежний.
const WEB_APP_URL = globalThis.SCHEDULE_APP_URL || "https://bodryash.github.io/schedule-miniapp/";

// Тестовая сборка — ветка beta на своём сервере (beta.bodryash.ru, обновляется
// сама вместе с сервером). Копия на Cloudflare (fgp-schedule-beta…workers.dev)
// осталась запасной: workers.dev из России часто не открывается.
const BETA_URL = "https://beta.bodryash.ru/";

// Объявление само снимается через неделю: забытая плашка «пара перенесена»
// через месяц вводила бы в заблуждение сильнее, чем её отсутствие.
const NOTICE_DAYS = 7;

// Открытие засчитываем не чаще раза в час на человека, иначе тот, кто за
// пару десять раз посмотрел расписание, перевесит целую группу.
const HIT_COOLDOWN = 3600;

const avatarMemo = new Map();
let avatarBusy = 0;
// Счётчики аватарок для /healthz: только числа и текст последней ошибки.
const avaStats = (globalThis.SCHEDULE_AVA_STATS = { asked: 0, anon: 0, ok: 0, noPhoto: 0, busy: 0, fail: 0, lastError: "" });
async function avatarPhoto(env, tgId) {
  const hit = avatarMemo.get(tgId);
  if (hit && Date.now() < hit.until) return hit.data ? hit.data : hit.pending ? hit.pending : null;
  if (avatarBusy >= 4) {
    avaStats.busy += 1;
    return null;
  }
  avatarBusy += 1;
  const pending = (async () => {
    const api = async (method, query) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        return await (await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}?${query}`, { signal: controller.signal })).json();
      } finally {
        clearTimeout(timer);
      }
    };
    const photos = await api("getUserProfilePhotos", `user_id=${tgId}&limit=1`);
    if (!photos?.ok) avaStats.lastError = `getUserProfilePhotos: ${String(photos?.description || "нет ответа").slice(0, 120)}`;
    const sizes = photos?.result?.photos?.[0];
    if (!sizes?.length) {
      avaStats.noPhoto += 1;
      return null;
    }
    const pick = sizes.find((x) => x.width >= 160) || sizes[sizes.length - 1];
    const info = await api("getFile", `file_id=${encodeURIComponent(pick.file_id)}`);
    if (!info?.result?.file_path) return null;
    if (globalThis.SCHEDULE_TG_PHOTO) return globalThis.SCHEDULE_TG_PHOTO(pick.file_unique_id || pick.file_id, info.result.file_path, pick.file_size || info.result.file_size);
    const img = await fetch(`https://api.telegram.org/file/bot${env.BOT_TOKEN}/${info.result.file_path}`);
    return img.ok ? new Uint8Array(await img.arrayBuffer()) : null;
  })();
  avatarMemo.set(tgId, { until: Date.now() + 60000, pending });
  try {
    const data = await pending;
    if (avatarMemo.size > 2000) avatarMemo.delete(avatarMemo.keys().next().value);
    avatarMemo.set(tgId, { until: Date.now() + (data ? 6 * 3600000 : 30 * 60000), data });
    if (data) avaStats.ok += 1;
    return data;
  } catch (error) {
    avaStats.fail += 1;
    avaStats.lastError = String(error?.message || error).slice(0, 160);
    avatarMemo.set(tgId, { until: Date.now() + 10 * 60000, data: null });
    return null;
  } finally {
    avatarBusy -= 1;
  }
}

async function callTelegram(token, method, payload) {
  // Связь с Telegram идёт через прокси и иногда рвётся на секунду. Обрыв —
  // не повод сдаваться: повторяем через паузу. «Слишком часто» (429) —
  // ждём, сколько попросил Telegram, но не дольше 5 секунд.
  const send = () => fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    // Без предела зависший ответ держал минутную задачу целиком: вставали
    // напоминания и рассылка.
    signal: AbortSignal.timeout(20000),
  });
  let response;
  for (let attempt = 0; ; attempt++) {
    try {
      response = await send();
    } catch (error) {
      if (attempt >= 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1) ** 2));
      continue;
    }
    if (response.status === 429 && attempt < 2) {
      const wait = Number((await response.clone().json().catch(() => ({})))?.parameters?.retry_after) || 1;
      await new Promise((resolve) => setTimeout(resolve, Math.min(5, wait) * 1000));
      continue;
    }
    break;
  }
  // Telegram отвергает сообщение целиком из-за одной ошибки в разметке или
  // длины — без записи в журнал это выглядит как «бот молчит».
  if (!response.ok) {
    console.log(`${method} rejected ${response.status}`, (await response.clone().text()).slice(0, 300));
  }
  return response;
}

// Объединяем только одновременные проверки. Каждый новый запуск
// спрашивает Telegram заново, чтобы учитывать отписку.
const subscriptionPending = new Map();

async function raspnoteSubscription(env, userId) {
  if (!subscriptionPending.has(userId)) {
    subscriptionPending.set(userId, fetchRaspnoteSubscription(env, userId)
      .finally(() => subscriptionPending.delete(userId)));
  }
  return subscriptionPending.get(userId);
}

async function fetchRaspnoteSubscription(env, userId) {
  const url = `https://api.telegram.org/bot${env.RASPNOTE_BOT_TOKEN || env.BOT_TOKEN}/getChatMember`;
  const body = JSON.stringify({ chat_id: "@raspnote", user_id: userId });
  let retryDelay = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (retryDelay) await new Promise((resolve) => setTimeout(resolve, retryDelay));
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
        signal: AbortSignal.timeout(2500),
      });
      const data = await response.json().catch(() => null);
      if (response.ok && data?.ok === true && data.result?.user?.id === userId) {
        const { status, is_member } = data.result;
        return ["creator", "administrator", "member"].includes(status)
          || (status === "restricted" && is_member === true);
      }
      const code = data?.error_code || response.status;
      if (code === 429) {
        retryDelay = (Number(data?.parameters?.retry_after) || 1) * 1000;
        if (retryDelay > 2000) return null;
      } else if (code >= 500) {
        retryDelay = 300;
      } else {
        return null;
      }
    } catch {
      retryDelay = 300;
    }
  }
  return null;
}

async function hmac(key, message) {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    typeof key === "string" ? new TextEncoder().encode(key) : key,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return new Uint8Array(
    await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(message))
  );
}

function toHex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Проверяет подпись initData мини-приложения. Без неё эндпоинт открыт
 * всему интернету и счётчики можно накрутить одной командой.
 */
export async function verifyInitData(initData, token) {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");
  // Сайт на компьютере: вход кнопкой «Войти через Telegram» (Login Widget).
  // Подпись у неё своя: ключ — SHA-256 от токена бота, а не «WebAppData».
  if (params.get("web") === "1") return verifyWebLogin(params, hash, token);

  const checkString = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secret = await hmac("WebAppData", token);
  const expected = toHex(await hmac(secret, checkString));
  if (expected !== hash) return null;

  // Свежесть: подписанную строку нельзя переиспользовать бесконечно.
  const authDate = Number(params.get("auth_date") || 0);
  if (!authDate || Date.now() / 1000 - authDate > 86400) return null;

  try {
    return JSON.parse(params.get("user") || "null");
  } catch {
    return null;
  }
}

/** Вход на сайте через Telegram Login Widget. Держится 30 дней. */
async function verifyWebLogin(params, hash, token) {
  params.delete("web");
  const checkString = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  const expected = toHex(await hmac(secret, checkString));
  if (expected !== hash) return null;
  const authDate = Number(params.get("auth_date") || 0);
  if (!authDate || Date.now() / 1000 - authDate > 30 * 86400) return null;
  const id = Number(params.get("id"));
  if (!id) return null;
  return {
    id,
    first_name: params.get("first_name") || "",
    last_name: params.get("last_name") || undefined,
    username: params.get("username") || undefined,
    photo_url: params.get("photo_url") || undefined,
  };
}

// Сколько дней хранится журнал заходов.
const VISITS_KEEP_DAYS = 30;

async function recordOpen(env, user, group) {
  if (!env.STATS || !user?.id) return;

  // Идентификатор Telegram не храним: только хэш с серверным секретом.
  const uid = toHex(await hmac(env.STATS_SALT || "salt", String(user.id))).slice(0, 32);
  const now = Math.floor(Date.now() / 1000);
  const today = new Date().toISOString().slice(0, 10);

  const seen = await env.STATS.prepare("SELECT last FROM people WHERE uid = ?")
    .bind(uid)
    .first();
  const lastSeen = seen ? Math.floor(new Date(seen.last).getTime() / 1000) : 0;

  const stamp = new Date().toISOString();
  await env.STATS.prepare(
    `INSERT INTO people (uid, first, last, grp, tg_id, name, username)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(uid) DO UPDATE SET
       last = excluded.last, grp = excluded.grp,
       name = excluded.name, username = excluded.username`
  )
    .bind(
      uid,
      stamp,
      stamp,
      group.id || null,
      user.id,
      [user.first_name, user.last_name].filter(Boolean).join(" ") || null,
      user.username || null
    )
    .run();

  if (now - lastSeen < HIT_COOLDOWN) return;

  // Журнал заходов для /visits: один заход — одна строка, не чаще, чем
  // счётчик открытий. Старше 30 дней стираем тут же.
  await env.STATS.batch([
    env.STATS.prepare("INSERT INTO visits (tg_id, at, grp) VALUES (?, ?, ?)").bind(user.id, stamp, group.id || null),
    env.STATS.prepare("DELETE FROM visits WHERE at < ?").bind(new Date(Date.now() - VISITS_KEEP_DAYS * 86400000).toISOString()),
  ]).catch(() => {});

  // «zh-hans» и «zh» — один язык.
  const lang = String(user.language_code || "—").toLowerCase().split("-")[0];
  await env.STATS.batch([
    env.STATS.prepare(
      `INSERT INTO opens (day, grp, course, level, count) VALUES (?, ?, ?, ?, 1)
       ON CONFLICT(day, grp) DO UPDATE SET count = count + 1`
    ).bind(today, group.id || "—", group.course ?? null, group.level ?? null),
    env.STATS.prepare(
      `INSERT INTO langs (day, lang, count) VALUES (?, ?, 1)
       ON CONFLICT(day, lang) DO UPDATE SET count = count + 1`
    ).bind(today, lang),
  ]);
}

const LANG_NAMES = {
  ru: "русский", en: "английский", zh: "китайский", uk: "украинский",
  be: "белорусский", kk: "казахский", uz: "узбекский", ky: "киргизский",
  tg: "таджикский", az: "азербайджанский", hy: "армянский", ka: "грузинский",
  tr: "турецкий", ar: "арабский", fa: "персидский", ko: "корейский",
  ja: "японский", vi: "вьетнамский", mn: "монгольский", fr: "французский",
  de: "немецкий", es: "испанский", it: "итальянский", pt: "португальский",
  "—": "не указан",
};

/** Языки Telegram за неделю — доля открытий, чтобы решить про перевод. */
async function languageLines(env, since) {
  const { results = [] } = await env.STATS.prepare(
    `SELECT lang, SUM(count) AS n FROM langs WHERE day >= ?
     GROUP BY lang ORDER BY n DESC`
  )
    .bind(since)
    .all();
  if (!results.length) return ["", "<b>Языки Telegram</b>", "Данных пока нет — копятся с открытий."];

  const total = results.reduce((sum, r) => sum + r.n, 0);
  const shown = results.slice(0, 8).map((r) => {
    const share = Math.round((r.n / total) * 100);
    // «<1» пишем как &lt;1: иначе Telegram примет это за начало тега и
    // отвергнет всё сообщение целиком.
    return `${escape(LANG_NAMES[r.lang] || r.lang)} — ${r.n} (${share < 1 ? "&lt;1" : share}%)`;
  });
  const rest = results.slice(8).reduce((sum, r) => sum + r.n, 0);
  if (rest) shown.push(`другие — ${rest}`);
  return ["", "<b>Языки Telegram</b> (открытия за неделю)", ...shown];
}

const REPO = "bodryash/schedule-miniapp";

// За один запуск воркер успевает немного: обращений наружу разрешено около
// полусотни. Поэтому за раз рассылаем порцию, остальное — на следующей
// минуте.
// Порции отправки. В Cloudflare запуск ограничен 50 обращениями наружу,
// поэтому там порции маленькие. На своём сервере этого предела нет: шлём
// до 600 сообщений в минуту — это 10 в секунду, втрое ниже потолка
// Telegram, и порция успевает уйти до следующей минуты.
const OWN_SERVER = Boolean(globalThis.SCHEDULE_OWN_SERVER);
const BATCH = OWN_SERVER ? 600 : 40;
const SEND_BUDGET = OWN_SERVER ? 700 : 44;
// Сколько сообщений рассылки отправляем одновременно (только свой сервер).
const CAST_LANES = 8;

/**
 * Получатели рассылки одному факультету — те, кто выбрал у него группу.
 * Группа ФГП записана без приставки («311гэу»), у остальных — «вуз/группа».
 * Кто группу ещё не выбирал, тот ничей: ему уходит только общая рассылка.
 */
const AUDIENCE_SQL = `SELECT DISTINCT u.id FROM users u JOIN people p ON p.tg_id = u.id
  WHERE p.grp IS NOT NULL AND p.grp != '' AND p.grp NOT LIKE 'преп:%'
    AND CASE WHEN instr(p.grp, '/') > 0 THEN substr(p.grp, 1, instr(p.grp, '/') - 1) ELSE 'msu-fgp' END = ?`;

// «Всем, кроме факультета»: у кого выбрана группа на любом другом факультете.
const AUDIENCE_EXCEPT_SQL = AUDIENCE_SQL.replace(/END = \?$/, "END != ?");

/**
 * Получатели рассылки: «msu-fgp» — один факультет, «!msu-fgp» — все, кроме
 * него, «in:msu-fgp,msu-law» — несколько факультетов (весь вуз).
 * Возвращает [запрос, ...значения для bind].
 */
function audienceQuery(audience) {
  // «students» — все, кто выбрал учебную группу; преподаватели (преп:…) и
  // ежедневник без группы не получают.
  if (audience === "students") {
    return [`SELECT DISTINCT u.id FROM users u JOIN people p ON p.tg_id = u.id WHERE p.grp IS NOT NULL AND p.grp != '' AND p.grp NOT LIKE 'преп:%'`];
  }
  // «u:123» — один человек.
  if (audience.startsWith("u:")) return ["SELECT id FROM users WHERE id = ?", Number(audience.slice(2))];
  // «g:msu-fgp-группа|…» — точные группы (одна группа или весь курс), как
  // они записаны в people.grp: у ФГП без префикса, у остальных «факультет/группа».
  if (audience.startsWith("g:")) {
    const keys = audience.slice(2).split("|").filter(Boolean);
    return [
      `SELECT DISTINCT u.id FROM users u JOIN people p ON p.tg_id = u.id WHERE p.grp IN (${keys.map(() => "?").join(", ") || "''"})`,
      ...keys,
    ];
  }
  if (audience.startsWith("in:")) {
    const ids = audience.slice(3).split(",").filter(Boolean);
    const sql = AUDIENCE_SQL.replace(/END = \?$/, `END IN (${ids.map(() => "?").join(", ")})`);
    return [sql, ...ids];
  }
  return audience.startsWith("!") ? [AUDIENCE_EXCEPT_SQL, audience.slice(1)] : [AUDIENCE_SQL, audience];
}

/** Группы факультета из его groups.json: [{ id, course, level }]. */
async function tenantGroups(tenant) {
  const path = tenant.id === "msu-fgp" ? "data/groups.json" : `data/${tenant.path || tenant.id}/groups.json`;
  const response = await fetch(`${WEB_APP_URL}${path}`);
  if (!response.ok) throw new Error(`groups ${response.status}`);
  return response.json();
}

/** Как группа записана у людей: у ФГП — просто номер, у остальных — с факультетом. */
const groupKey = (tenant, group) => (tenant.id === "msu-fgp" ? group : `${tenant.id}/${group}`);

/** «#фгп», «#msu-fgp», «#Филфак» → факультет. Регистр и пробелы не важны. */
async function findAudience(word) {
  const want = normalize(word);
  const tenants = await loadTenants().catch(() => []);
  return tenants.find((t) => normalize(t.id) === want || normalize(t.short || "") === want) || null;
}

// Рассылка с вложением: чем отправлять и в каком поле лежит файл.
const MEDIA_SEND = {
  video: ["sendVideo", "video"],
  animation: ["sendAnimation", "animation"],
  photo: ["sendPhoto", "photo"],
  document: ["sendDocument", "document"],
};
// Столько знаков Telegram разрешает в подписи к вложению.
const CAPTION_MAX = 1024;

/** Видео, гифка, фото или файл из сообщения владельца — для рассылки. */
function mediaOf(message) {
  if (message.video) return { kind: "video", id: message.video.file_id };
  // У гифки Telegram дублирует файл в document — поэтому она раньше.
  if (message.animation) return { kind: "animation", id: message.animation.file_id };
  if (message.photo?.length) return { kind: "photo", id: message.photo.at(-1).file_id };
  if (message.document) return { kind: "document", id: message.document.file_id };
  return null;
}

/** Одно сообщение рассылки: текст или вложение с подписью. */
function sendCast(env, chatId, job, markup) {
  const send = MEDIA_SEND[job.media_kind];
  if (!send || !job.media_id) {
    return callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: chatId, text: job.text, reply_markup: markup });
  }
  return callTelegram(env.BOT_TOKEN, send[0], {
    chat_id: chatId,
    [send[1]]: job.media_id,
    caption: job.text || undefined,
    reply_markup: markup,
  });
}

/** Готовит черновик рассылки и показывает его с кнопками подтверждения. */
async function draftBroadcast(env, chatId, text, { button = false, audience = null, media = null } = {}) {
  const callTelegram=env.consoleCall || telegramApi;
  const key = audience ? `${audience.except ? "!" : ""}${audience.id}` : "";
  const [audSql, ...audArgs] = audience ? audienceQuery(key) : [];
  const { count } = audience
    ? await env.STATS.prepare(`SELECT COUNT(*) AS count FROM (${audSql})`).bind(...audArgs).first()
    : await env.STATS.prepare("SELECT COUNT(*) AS count FROM users WHERE id > 0").first();

  const draft = await env.STATS.prepare(
    "INSERT INTO broadcasts (text, created, button, audience, media_kind, media_id) VALUES (?, ?, ?, ?, ?, ?) RETURNING id"
  )
    .bind(text, new Date().toISOString(), button ? 1 : 0, key, media?.kind || "", media?.id || "")
    .first();

  // С вложением черновик — само сообщение в том виде, в каком его получат,
  // а вопрос с кнопками идёт следом отдельной строкой.
  if (media) {
    const shown = await sendCast(env, chatId, { text, media_kind: media.kind, media_id: media.id });
    if (!shown.ok) {
      await env.STATS.prepare("UPDATE broadcasts SET status = 'cancelled' WHERE id = ?").bind(draft.id).run();
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: chatId,
        text: `Telegram не принял вложение: ${(await shown.json().catch(() => ({}))).description || "неизвестная ошибка"}. Ничего не отправлено.`,
      });
      return;
    }
  }

  const extra = button ? "\n(с кнопкой «📅 Открыть расписание»)" : "";
  const whom = audience?.label
    ? `${audience.label}: ${count} получателям.`
    : audience?.except
    ? `Всем, КРОМЕ ${audience.university} · ${audience.short || audience.faculty}: ${count} получателям — тем, у кого выбрана группа на другом факультете.`
    : audience
    ? `Только ${audience.university} · ${audience.short || audience.faculty}: ${count} получателям — тем, кто выбрал там группу.`
    : `Разослать это ВСЕМ — ${count} получателям?`;
  await callTelegram(env.BOT_TOKEN, "sendMessage", {
    chat_id: chatId,
    text: media ? `${whom}${extra}\n\nСообщение — выше, ровно так его и получат.` : `${whom}${extra}\n\n———\n${text}\n———`,
    reply_markup: {
      inline_keyboard: [
        [
          { text: `Отправить (${count})`, callback_data: `send:${draft.id}` },
          { text: "Отмена", callback_data: `drop:${draft.id}` },
        ],
      ],
    },
  });
}

/**
 * Текст «расписание обновлено» на русском и английском; extra — от владельца.
 *
 * Без даты: в самом PDF дата утверждения не заполнена («"_____" августа»),
 * а дата разбора — это не версия деканата. К тому же сайт отдаёт данные с
 * кэшем, и бот читал старую дату: в рассылке висело 13 сентября при
 * опубликованном 16-м. Лучше без даты, чем с неверной.
 */
function updatedText(extra) {
  return [
    "📅 Расписание обновлено по последней версии из деканата.",
    "Проверьте свои пары: изменения уже в приложении.",
    ...(extra ? ["", extra] : []),
    "",
    "📅 The schedule has been updated to the latest version from the dean's office.",
    "Please check your classes: the changes are already in the app.",
  ].join("\n");
}

/** Кнопки под черновиком. Нажать может только владелец. */
async function handleButton(env, query) {
  const callTelegram=env.consoleCall || telegramApi;
  const [action, rawId] = (query.data || "").split(":");
  const id = Number(rawId);
  const owner = String(query.from?.id) === String(env.OWNER_ID);

  let notice = "Недоступно";
  if (owner && id) {
    if (action === "drop") {
      await env.STATS.prepare(
        "UPDATE broadcasts SET status = 'cancelled' WHERE id = ? AND status = 'draft'"
      )
        .bind(id)
        .run();
      notice = "Отменено";
    } else if (action === "resume") {
      // Дослать остановленную рассылку тем, кто её не получил. Кто получил
      // (даже по ошибке несколько раз), второй раз не получит: строка «sent».
      await env.STATS.batch([
        env.STATS.prepare("UPDATE outbox SET state = 'pending' WHERE broadcast = ? AND state IN ('skipped', 'sending')").bind(id),
        env.STATS.prepare("UPDATE broadcasts SET status = 'sending' WHERE id = ? AND status IN ('cancelled', 'done')").bind(id),
      ]);
      notice = "Досылаю";
    } else if (action === "send") {
      // Очередь наполняем разом, а разбираем порциями по расписанию.
      const draft = await env.STATS.prepare("SELECT audience FROM broadcasts WHERE id = ?").bind(id).first();
      await env.STATS.batch([
        draft?.audience
          ? env.STATS.prepare(
              `INSERT OR IGNORE INTO outbox (broadcast, chat_id) SELECT ?, id FROM (${audienceQuery(draft.audience)[0]}) WHERE id > 0`
            ).bind(id, ...audienceQuery(draft.audience).slice(1))
          : env.STATS.prepare(
              "INSERT OR IGNORE INTO outbox (broadcast, chat_id) SELECT ?, id FROM users WHERE id > 0"
            ).bind(id),
        env.STATS.prepare(
          "UPDATE broadcasts SET status = 'sending' WHERE id = ? AND status = 'draft'"
        ).bind(id),
      ]);
      notice = "Отправляю";
    }
  }

  await callTelegram(env.BOT_TOKEN, "answerCallbackQuery", {
    callback_query_id: query.id,
    text: notice,
  });

  if (owner && id) {
    if(env.consoleCall)return callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:query.message.chat.id,text:notice});
    await callTelegram(env.BOT_TOKEN, "editMessageReplyMarkup", {
      chat_id: query.message.chat.id,
      message_id: query.message.message_id,
      reply_markup: { inline_keyboard: [] },
    });
  }
}

/**
 * Похожесть двух текстов рассылки, 0…1: доля общих пар букв (коэффициент
 * Дайса). Регистр, знаки и пробелы не считаются, «/broadcast #фгп» — тоже.
 */
function castSimilarity(a, b) {
  const clean = (text) =>
    String(text || "")
      .toLowerCase()
      .replace(/^\/broadcast\s*/, "")
      .replace(/[^\p{L}\p{N}]+/gu, "");
  const pairs = (text) => {
    const map = new Map();
    for (let i = 0; i < text.length - 1; i++) {
      const pair = text.slice(i, i + 2);
      map.set(pair, (map.get(pair) || 0) + 1);
    }
    return map;
  };
  const x = clean(a);
  const y = clean(b);
  if (!x && !y) return 1;
  if (x.length < 2 || y.length < 2) return x === y ? 1 : 0;
  const px = pairs(x);
  const py = pairs(y);
  let common = 0;
  for (const [pair, n] of px) common += Math.min(n, py.get(pair) || 0);
  return (2 * common) / (x.length - 1 + y.length - 1);
}

// Сообщение, похожее на уже полученное хотя бы на 90 %, второй раз не шлём.
const CAST_SIMILAR = 0.9;
const castTwins = new Map(); // id рассылки → id похожих прошлых рассылок

/** Прошлые рассылки за 60 дней, похожие на эту: им же второй раз не шлём. */
async function similarCasts(env, job) {
  if (castTwins.has(job.id)) return castTwins.get(job.id);
  const since = new Date(Date.now() - 60 * 86400000).toISOString();
  const { results = [] } = await env.STATS.prepare(
    "SELECT id, text, media_kind FROM broadcasts WHERE id != ? AND status != 'draft' AND created > ?"
  )
    .bind(job.id, since)
    .all();
  const twins = results
    .filter((row) => (row.media_kind || "") === (job.media_kind || "") && castSimilarity(row.text, job.text) >= CAST_SIMILAR)
    .map((row) => row.id);
  castTwins.set(job.id, twins);
  return twins;
}

/** Разбирает очередь порциями. Вызывается задачей по расписанию. */
async function drainOutbox(env, limit = BATCH) {
  if (limit <= 0) return;
  const job = await env.STATS.prepare(
    "SELECT id, text, button, media_kind, media_id FROM broadcasts WHERE status = 'sending' ORDER BY id LIMIT 1"
  ).first();
  if (!job) return;

  // Группы и каналы (отрицательные id) рассылка не трогает никогда.
  await env.STATS.prepare("UPDATE outbox SET state = 'skipped' WHERE broadcast = ? AND state = 'pending' AND chat_id < 0").bind(job.id).run().catch(() => {});
  const { results = [] } = await env.STATS.prepare(
    "SELECT chat_id FROM outbox WHERE broadcast = ? AND state = 'pending' AND chat_id > 0 LIMIT ?"
  )
    .bind(job.id, limit)
    .all();

  if (!results.length) {
    const totals = await env.STATS.prepare(
      `SELECT SUM(state = 'sent') AS sent, SUM(state = 'failed') AS failed, SUM(state = 'duplicate') AS twins
       FROM outbox WHERE broadcast = ?`
    )
      .bind(job.id)
      .first();

    await env.STATS.prepare(
      "UPDATE broadcasts SET status = 'done', sent = ?, failed = ? WHERE id = ?"
    )
      .bind(totals.sent || 0, totals.failed || 0, job.id)
      .run();

    await callTelegram(env.BOT_TOKEN, "sendMessage", {
      chat_id: env.OWNER_ID,
      text:
        `Рассылка закончена. Доставлено ${totals.sent || 0}, не дошло ${totals.failed || 0}.` +
        (totals.twins ? ` Не отправлено ${totals.twins}: они уже получали почти такое же сообщение.` : ""),
    });
    return;
  }

  const twins = await similarCasts(env, job);
  const sendOne = async (row) => {
    // Сначала «занимаем» строку: если запуски пошли внахлёст, второй её
    // уже не возьмёт и одному человеку не уйдёт два одинаковых сообщения.
    const claimed = await env.STATS.prepare(
      "UPDATE outbox SET state = 'sending' WHERE broadcast = ? AND chat_id = ? AND state = 'pending' RETURNING chat_id"
    )
      .bind(job.id, row.chat_id)
      .first();
    if (!claimed) return;
    // Уже получал почти такое же сообщение — второй раз не шлём.
    if (twins.length) {
      const got = await env.STATS.prepare(
        `SELECT 1 AS got FROM outbox WHERE chat_id = ? AND state = 'sent' AND broadcast IN (${twins.map(() => "?").join(",")}) LIMIT 1`
      )
        .bind(row.chat_id, ...twins)
        .first();
      if (got) {
        await env.STATS.prepare("UPDATE outbox SET state = 'duplicate' WHERE broadcast = ? AND chat_id = ?")
          .bind(job.id, row.chat_id)
          .run();
        return;
      }
    }
    let state = "sent";
    try {
      const response = await sendCast(
        env,
        row.chat_id,
        job,
        // Рассылка идёт в личные чаты — там кнопка web_app разрешена.
        job.button
          ? { inline_keyboard: [[{ text: "📅 Открыть расписание", web_app: { url: WEB_APP_URL } }]] }
          : undefined
      );
      // Заблокировавшие бота и удалённые аккаунты — не ошибка рассылки.
      if (!response.ok) state = "failed";
    } catch {
      state = "failed";
    }
    await env.STATS.prepare(
      "UPDATE outbox SET state = ? WHERE broadcast = ? AND chat_id = ?"
    )
      .bind(state, job.id, row.chat_id)
      .run();
  };
  // По нескольку сразу: по одному с пересыльщиком к Telegram выходило около
  // секунды на сообщение, и рассылка тянулась полчаса. 8 одновременно — это
  // всё ещё далеко от потолка Telegram (~30 в секунду).
  const queue = [...results];
  const lanes = OWN_SERVER ? CAST_LANES : 1;
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      while (queue.length) await sendOne(queue.shift());
    })
  );
}

/**
 * Запускает сборку на GitHub: разбор PDF живёт там, потому что парсер
 * написан на Python, а здесь JavaScript.
 */
async function startUpdate(env, document) {
  if (!env.GITHUB_TOKEN) return "Обновление не настроено: нет доступа к GitHub.";

  const response = await fetch(`https://api.github.com/repos/${REPO}/dispatches`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.GITHUB_TOKEN}`,
      accept: "application/vnd.github+json",
      "content-type": "application/json",
      "user-agent": "fgp-schedule-bot",
    },
    body: JSON.stringify({
      event_type: "new-schedule",
      client_payload: { file_id: document.file_id },
    }),
  });

  if (!response.ok) {
    return `GitHub отказал: ${response.status}. Проверьте права токена.`;
  }
  return `Принял «${document.file_name || "файл"}». Разбираю и проверяю, отчитаюсь через пару минут.`;
}

function daysAgo(count) {
  return new Date(Date.now() - count * 86400000).toISOString().slice(0, 10);
}

async function buildStats(env) {
  if (!env.STATS) return "Статистика не подключена.";

  const today = new Date().toISOString().slice(0, 10);
  const week = daysAgo(7);

  const [todayRow, weekRow, people, top, total, fresh, wrote] = await Promise.all([
    env.STATS.prepare("SELECT COALESCE(SUM(count), 0) AS n FROM opens WHERE day = ?")
      .bind(today)
      .first(),
    env.STATS.prepare("SELECT COALESCE(SUM(count), 0) AS n FROM opens WHERE day >= ?")
      .bind(week)
      .first(),
    env.STATS.prepare(
      "SELECT COUNT(*) AS n FROM people WHERE last >= ?"
    )
      .bind(week)
      .first(),
    env.STATS.prepare(
      `SELECT grp, SUM(count) AS n FROM opens WHERE day >= ?
       GROUP BY grp ORDER BY n DESC LIMIT 8`
    )
      .bind(week)
      .all(),
    env.STATS.prepare(
      `SELECT COUNT(*) AS people, COALESCE(
         (SELECT SUM(count) FROM opens), 0) AS opens FROM people`
    ).first(),
    env.STATS.prepare("SELECT COUNT(*) AS n FROM people WHERE first >= ?")
      .bind(today)
      .first(),
    // Писали боту — это другая величина: кнопка меню открывает приложение
    // мимо бота, а часть людей наоборот только нажала /start и не вернулась.
    env.STATS.prepare("SELECT COUNT(*) AS n FROM users").first(),
  ]);

  const lines = [
    `<b>За всё время</b>`,
    `Людей: ${total.people}, открытий: ${total.opens}`,
    `Писали боту: ${wrote ? wrote.n : "—"}`,
    "",
    `<b>Открытия</b>`,
    `Сегодня: ${todayRow.n}${fresh.n ? `, новых людей ${fresh.n}` : ""}`,
    `За неделю: ${weekRow.n}, людей ${people.n}`,
  ];

  if (top.results?.length) {
    lines.push("", "<b>Активнее всех</b>");
    lines.push(top.results.map((r) => `${r.grp} — ${r.n}`).join("\n"));
  } else {
    lines.push("", "Пока ни одного открытия.");
  }

  lines.push(...(await catalogLines(env, week, today)));
  lines.push(...(await languageLines(env, week)));

  // Молчащие группы — самое полезное здесь: они отвечают на вопрос, до кого
  // ссылка не дошла. Целый курс без единого открытия — это не про
  // приложение, а про то, что старосте забыли написать.
  const silent = await silentGroups(env, week);
  if (silent === null) {
    lines.push("", "Список групп недоступен.");
  } else if (silent.length) {
    lines.push("", `<b>Ни разу не заходили</b> (${silent.length})`);
    lines.push(silent.slice(0, 25).join(", "));
    if (silent.length > 25) lines.push(`… и ещё ${silent.length - 25}`);
  } else {
    lines.push("", "Заходили из всех групп.");
  }

  return lines.join("\n");
}

/** Поимённый список заходивших. `/who 311гэу` — только по этой группе. */
/**
 * /who — кто заходил. Без слова — все; с группой — эта группа; «преп» —
 * все в режиме преподавателя; фамилия преподавателя — кто смотрит его
 * расписание; @username или имя — поиск конкретного человека.
 */
async function buildWho(env, filter, newToday = false) {
  if (!env.STATS) return "Статистика не подключена.";

  const limit = 60;
  const word = String(filter || "").trim();
  const lower = word.toLowerCase();
  let query;
  let head;
  if (newToday) {
    const day = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
    const since = new Date(day + "T00:00:00+03:00").toISOString();
    query = env.STATS.prepare(
      "SELECT name, username, grp, first AS last FROM people WHERE first >= ? ORDER BY first DESC LIMIT ?"
    ).bind(since, limit + 1);
    head = "<b>Впервые открыли расписание сегодня (МСК)</b>";
  } else if (!word) {
    query = env.STATS.prepare(
      `SELECT name, username, grp, last FROM people ORDER BY last DESC LIMIT ?`
    ).bind(limit + 1);
    head = "<b>Кто заходил</b>";
  } else if (["преп", "препод", "преподаватели", "преподаватель"].includes(lower)) {
    query = env.STATS.prepare(
      `SELECT name, username, grp, last FROM people WHERE grp LIKE 'преп:%'
       ORDER BY last DESC LIMIT ?`
    ).bind(limit + 1);
    head = "<b>Заходили в режиме преподавателя</b>";
  } else if (word.startsWith("@")) {
    query = env.STATS.prepare(
      `SELECT name, username, grp, last FROM people WHERE lower(username) = ?
       ORDER BY last DESC LIMIT ?`
    ).bind(lower.slice(1), limit + 1);
    head = `<b>${escape(word)}</b>`;
  } else {
    // Группа — точное совпадение; иначе ищем по фамилии преподавателя и по
    // имени человека: «/who Пфандер» найдёт и того, кто открыл её расписание.
    query = env.STATS.prepare(
      `SELECT name, username, grp, last FROM people
       WHERE grp = ? OR grp LIKE ? OR lower(name) LIKE ?
       ORDER BY last DESC LIMIT ?`
    ).bind(word, `преп:${word}%`, `%${lower}%`, limit + 1);
    head = `<b>Заходили: ${escape(word)}</b>`;
  }

  const { results = [] } = await query.all();
  if (!results.length) {
    if (newToday) return "Сегодня новых пользователей пока нет.";
    return word ? `По «${escape(word)}» никто не заходил.` : "Пока никто не заходил.";
  }

  const lines = results.slice(0, limit).map((row) => {
    const who = row.username ? `@${row.username}` : escape(row.name || "без имени");
    // Режим преподавателя подписываем понятно, а не служебным ключом.
    const grp = String(row.grp || "—");
    const where = grp.startsWith("преп:") ? `👩‍🏫 ${grp.slice(5)}` : grp;
    return `${who} · ${escape(where)} · ${visitTime(row.last)}`;
  });

  if (results.length > limit) lines.push(`… показаны последние ${limit}`);
  return [head, "", ...lines].join("\n");
}

/** Время захода по Москве: «сегодня 09:41», «вчера 23:05», «03.10 14:20». */
function visitTime(iso) {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return String(iso || "").slice(0, 10);
  const moscow = (date) => new Date(date.getTime() + 3 * 3600000).toISOString();
  const stamp = moscow(at);
  const today = moscow(new Date()).slice(0, 10);
  const yesterday = moscow(new Date(Date.now() - 86400000)).slice(0, 10);
  const time = stamp.slice(11, 16);
  const day = stamp.slice(0, 10);
  if (day === today) return `сегодня ${time}`;
  if (day === yesterday) return `вчера ${time}`;
  return `${day.slice(8, 10)}.${day.slice(5, 7)} ${time}`;
}

function escape(text) {
  return String(text).replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]);
}

/**
 * Охват каталога для /stats: сколько вузов и факультетов подключено, сколько
 * из них реально открывают, какие вузы активнее всех, новые за неделю.
 * Группа не основного вуза записана как «вуз/группа» — по префиксу и делим.
 */
async function catalogLines(env, week, today) {
  const tenants = await loadJson("tenants.json").catch(() => []);
  if (!tenants.length) return [];
  const byId = new Map(tenants.map((t) => [t.id, t]));
  const unis = new Set(tenants.map((t) => t.university));
  const { results: rows = [] } = await env.STATS.prepare(
    "SELECT grp, SUM(count) AS n, COUNT(DISTINCT day) AS d FROM opens WHERE day >= ? GROUP BY grp"
  ).bind(week).all();
  const tenantOf = (grp) => (String(grp).includes("/") ? String(grp).split("/")[0] : tenants[0].id);
  const perTenant = new Map();
  const perUni = new Map();
  for (const r of rows) {
    const t = byId.get(tenantOf(r.grp));
    if (!t) continue;
    perTenant.set(t.id, (perTenant.get(t.id) || 0) + r.n);
    perUni.set(t.university, (perUni.get(t.university) || 0) + r.n);
  }
  const yesterday = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10);
  const [y, newWeek, back] = await Promise.all([
    env.STATS.prepare("SELECT COALESCE(SUM(count), 0) AS n FROM opens WHERE day = ?").bind(yesterday).first(),
    env.STATS.prepare("SELECT COUNT(*) AS n FROM people WHERE first >= ?").bind(week).first(),
    // Вернулись: пришли раньше недели назад и заходили на этой неделе.
    env.STATS.prepare("SELECT COUNT(*) AS n FROM people WHERE first < ? AND last >= ?").bind(week, week).first(),
  ]);
  const top = [...perUni].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const lines = [
    "",
    "<b>Каталог</b>",
    `Вузов: ${unis.size}, факультетов: ${tenants.length}`,
    `Открывали за неделю: вузов ${new Set([...perTenant.keys()].map((id) => byId.get(id).university)).size}, факультетов ${perTenant.size}`,
    `Ни разу за неделю: факультетов ${tenants.length - perTenant.size}`,
    "",
    "<b>Динамика</b>",
    `Вчера открытий: ${y.n}`,
    `Новых людей за неделю: ${newWeek.n}, вернулись старые: ${back.n}`,
  ];
  const w = globalThis.SCHEDULE_WIDGET_STATS;
  if (w?.queries) lines.push(`Виджет: запросов с запуска сервера ${w.queries}`);
  if (top.length) {
    lines.push("", "<b>Вузы — открытия за неделю</b>");
    lines.push(top.map(([u, n]) => `${u} — ${n}`).join("\n"));
  }
  return lines;
}

async function silentGroups(env, since) {
  let groups;
  try {
    const response = await fetch(`${WEB_APP_URL}data/groups.json`);
    if (!response.ok) return null;
    groups = await response.json();
  } catch {
    return null;
  }

  const active = await env.STATS.prepare(
    "SELECT DISTINCT grp FROM opens WHERE day >= ?"
  )
    .bind(since)
    .all();
  const seen = new Set((active.results || []).map((r) => r.grp));
  return groups.map((g) => g.id).filter((id) => !seen.has(id));
}

// Объявление на курс хранится одной записью с таким ключом, а не копией на
// каждую группу: снимается одной командой, и новая группа курса его тоже видит.
const courseKey = (level, course) => `курс:${level}:${course}`;

function courseLabel(key) {
  const [, level, course] = key.split(":");
  return level === "магистратура" ? `маг${course}` : `${course}курс`;
}

/**
 * «3 курс» и «маг 1» пишут с пробелом, а адресат — первое слово команды:
 * без склейки «курс» ушёл бы в текст, а «3» не нашлось бы как группа.
 */
const glueCourse = (body) =>
  body
    .replace(/^(\d)\s+курс(?=[\s,]|$)/i, "$1курс")
    .replace(/^маг(?:истратура)?\s+(\d)(?=[\s,]|$)/i, "маг$1");

/** «3курс», «3 курс», «маг1», «1маг» → ключ курса; иначе null. */
function parseCourse(name) {
  const key = normalize(name);
  let match = key.match(/^(\d)курс$/);
  if (match) return courseKey("бакалавриат", Number(match[1]));
  match = key.match(/^маг(?:истратура)?(\d)$/) || key.match(/^(\d)маг(?:истратура)?$/);
  if (match) return courseKey("магистратура", Number(match[1]));
  return null;
}

// «3курс» в /cancel, /change, /notice — это курс «своего» факультета (ФГП МГУ).
// Раньше курс считался по всем факультетам сразу: третьекурсники ФИЯР получали
// отмену «3 курс · Политика мягкой силы», которой у них нет. Другим факультетам
// курс-адресат не подходит: им — группа целиком (с префиксом) или «вуз:…».
const courseOf = (group) =>
  group.tenant && group.tenant !== DEFAULT_TENANT
    ? "—"
    : group.level && group.course
      ? courseKey(group.level, group.course)
      : "—";

/**
 * Отмены пар группы — с позавчерашнего дня по Москве: часы телефона могут
 * отставать от сервера, и вчерашняя отмена не должна исчезнуть раньше срока.
 */
async function activeCancels(env, group) {
  if (!env.STATS || !group?.id) return [];
  const { results = [] } = await env.STATS.prepare(
    `SELECT id, day, slots, reason, subject, subgroup FROM cancels
     WHERE grp IN (?, ?, '*') AND removed = 0 AND day >= ?
     ORDER BY day, id LIMIT 40`
  )
    .bind(group.id, courseOf(group), iso(addDays(today(), -1)))
    .all();
  return results.map((c) => ({ ...c, slots: c.slots ? c.slots.split(",").map(Number) : [] }));
}

/** Замены пар группы (/change) — с позавчерашнего дня, как отмены. */
async function activeChanges(env, group) {
  if (!env.STATS || !group?.id) return [];
  const { results = [] } = await env.STATS.prepare(
    `SELECT id, day, slots, from_teacher, teacher, room, start, reason FROM changes
     WHERE grp IN (?, ?, '*') AND removed = 0 AND day >= ?
     ORDER BY day, id LIMIT 40`
  )
    .bind(group.id, courseOf(group), iso(addDays(today(), -1)))
    .all();
  return results.map((c) => ({ ...c, slots: c.slots.split(",").map(Number) }));
}

/** Объявления группы: её собственные, её курса и общие для всех. */
/**
 * Объявления группы: её собственные, её курса, общие для всех и — если
 * известен человек — личные. Личные передаём только в приложение: карточку
 * расписания из чатов пересылают в общие беседы, там им не место.
 */
async function activeNotices(env, group, userId = null) {
  if (!env.STATS || !group?.id) return [];
  const course = courseOf(group);
  const personal = userId ? `user:${userId}` : "—";
  const { results = [] } = await env.STATS.prepare(
    `SELECT id, text, created, color, grp LIKE 'user:%' AS personal FROM notices
     WHERE grp IN (?, ?, '*', ?) AND expires > ? ORDER BY id DESC LIMIT 10`
  )
    .bind(group.id, course, personal, new Date().toISOString())
    .all();
  return results.map((n) => ({ ...n, color: n.color || "yellow", personal: Boolean(n.personal) }));
}

async function groupOfUser(env, userId) {
  if (!env.STATS || !userId) return null;
  const row = await env.STATS.prepare(
    "SELECT grp FROM people WHERE tg_id = ? ORDER BY last DESC LIMIT 1"
  )
    .bind(userId)
    .first();
  return row?.grp || null;
}

// Цвет объявления — первым словом после адресата: «#красный» или кружок.
const NOTICE_COLORS = new Map([
  ["#жёлтый", "yellow"], ["#желтый", "yellow"], ["🟡", "yellow"],
  ["#красный", "red"], ["🔴", "red"],
  ["#зелёный", "green"], ["#зеленый", "green"], ["🟢", "green"],
  ["#синий", "blue"], ["🔵", "blue"],
  ["#серый", "gray"], ["⚪", "gray"],
]);
const COLOR_DOT = { yellow: "🟡", red: "🔴", green: "🟢", blue: "🔵", gray: "⚪" };

const NOTICE_HELP = [
  "<b>Объявления</b> — плашка в приложении, висит неделю. Можно несколько сразу.",
  "",
  "/notice 311гэу Пара в четверг переносится в 614",
  "/notice 311гэу #красный Пара отменена — цветом",
  "/notice 311гэу,312гэу Текст — нескольким группам",
  "/notice 3курс Текст — курсу бакалавриата (1курс … 4курс)",
  "/notice маг1 Текст — курсу магистратуры (маг1, маг2)",
  "/notice @ivanov Текст — одному человеку (или id)",
  "/notice все Текст — всему факультету",
  "/unnotice 12 — снять объявление №12",
  "/unnotice все — снять все разом",
  "",
  "Цвета: #жёлтый (обычный), #красный, #зелёный, #синий, #серый — или 🟡🔴🟢🔵⚪.",
].join("\n");

/* ---------- Домашка и старосты ---------- */

const HOMEWORK_MAX = 1000;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

// Больше двух недель за запрос не отдаём: приложение показывает по неделе,
// а без предела один запрос мог бы вычитать всю таблицу.
const HOMEWORK_SPAN_DAYS = 14;

/**
 * Диапазон дат из запроса. Приложение просит неделю, которую показывает;
 * без диапазона (старые версии) — неделя назад и неделя вперёд.
 */
function homeworkRange(from, to) {
  if (ISO_DAY.test(from || "") && ISO_DAY.test(to || "") && from <= to) {
    const span = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000;
    if (span <= HOMEWORK_SPAN_DAYS) return { from, to };
  }
  const now = today();
  return { from: iso(addDays(now, -7)), to: iso(addDays(now, 7)) };
}

async function groupHomework(env, groupId, range) {
  if (!env.STATS || !groupId) return [];
  const { from, to } = range || homeworkRange();
  const { results = [] } = await env.STATS.prepare(
    `SELECT subject, subgroup, day, text FROM homework
     WHERE grp = ? AND day >= ? AND day <= ? ORDER BY day LIMIT 200`
  )
    .bind(groupId, from, to)
    .all();
  return results;
}

const isOwner = (env, id) => String(id) === String(env.OWNER_ID);

// Отпечаток Telegram ID с ключом бота, чтобы не хранить сам ID в репозитории.
const BETA_TESTER_FINGERPRINT = "876e942ecd935ef54d0276512e92e855f8e63ee64d694ba300c8f13a586ce091";

export async function canAccessBeta(env, id) {
  if (!Number.isSafeInteger(id) || id <= 0) return false;
  return isOwner(env, id)
    || toHex(await hmac(env.BOT_TOKEN, `beta-access:${id}`)) === BETA_TESTER_FINGERPRINT;
}


/** Может ли человек с этой подписью Telegram вносить домашку группе. */
async function canEditHomework(env, initData, groupId) {
  if (!groupId) return false;
  const user = await verifyInitData(initData, env.BOT_TOKEN);
  if (!user?.id) return false;
  // Владелец может везде — чтобы проверить и чтобы подменить старосту.
  if (isOwner(env, user.id)) return true;
  const row = await env.STATS.prepare("SELECT 1 AS ok FROM starostas WHERE grp = ? AND tg_id = ?")
    .bind(groupId, user.id)
    .first();
  return Boolean(row);
}

async function saveHomework(env, body) {
  const groupId = String(body.group || "");
  const subject = String(body.subject || "").trim();
  const subgroup = Number(body.subgroup) || 0;
  const day = String(body.day || "");
  const text = String(body.text || "").trim();

  if (!groupId || !subject || subject.length > 200 || !ISO_DAY.test(day)) {
    return { ok: false, error: "bad request" };
  }
  if (!Number.isInteger(subgroup) || subgroup < 0 || subgroup > 30) return { ok: false, error: "bad subgroup" };
  if (text.length > HOMEWORK_MAX) return { ok: false, error: "too long" };

  const user = await verifyInitData(body.initData || "", env.BOT_TOKEN);
  if (!user?.id) return { ok: false, error: "unauthorized" };
  if (!(await canEditHomework(env, body.initData, groupId))) return { ok: false, error: "forbidden" };

  if (!text) {
    await env.STATS.prepare("DELETE FROM homework WHERE grp = ? AND subject = ? AND subgroup = ? AND day = ?")
      .bind(groupId, subject, subgroup, day)
      .run();
  } else {
    await env.STATS.prepare(
      `INSERT INTO homework (grp, subject, subgroup, day, text, author, updated)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(grp, subject, subgroup, day) DO UPDATE SET
         text = excluded.text, author = excluded.author, updated = excluded.updated`
    )
      .bind(groupId, subject, subgroup, day, text, user.id, new Date().toISOString())
      .run();
  }
  // Возвращаем только этот день: приложение заменит его у себя, остальное
  // у него уже есть.
  return { ok: true, day, homework: await groupHomework(env, groupId, { from: day, to: day }) };
}

/* ---------- Дедлайны и опросы группы ---------- */

const DEADLINE_DUE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/;

/** Старые базы: колонка повтора появилась позже — добавляем один раз. */
let deadlineEveryReady = false;
async function ensureDeadlineEvery(env) {
  if (deadlineEveryReady || !env.STATS) return;
  try {
    await env.STATS.prepare("ALTER TABLE deadlines ADD COLUMN every TEXT NOT NULL DEFAULT ''").run();
  } catch {
    // уже есть
  }
  deadlineEveryReady = true;
}

async function groupDeadlines(env, groupId) {
  if (!env.STATS || !groupId) return [];
  await ensureDeadlineEvery(env);
  // Прошедшие держим ещё три дня — чтобы было видно «просрочено».
  // Еженедельные — всегда: у них всегда есть следующий срок.
  const since = iso(addDays(today(), -3));
  const { results = [] } = await env.STATS.prepare(
    "SELECT id, title, subject, due, every FROM deadlines WHERE grp = ? AND (substr(due, 1, 10) >= ? OR every = 'week') ORDER BY due LIMIT 100"
  )
    .bind(groupId, since)
    .all();
  return results;
}

async function saveDeadline(env, body) {
  const groupId = String(body.group || "");
  const user = await verifyInitData(body.initData || "", env.BOT_TOKEN);
  if (!user?.id) return { ok: false, error: "unauthorized" };
  if (!(await canEditHomework(env, body.initData, groupId))) return { ok: false, error: "forbidden" };
  await ensureDeadlineEvery(env);
  const every = body.every === "week" ? "week" : "";
  if (body.remove) {
    await env.STATS.prepare("DELETE FROM deadlines WHERE id = ? AND grp = ?").bind(Number(body.remove) || 0, groupId).run();
  } else {
    const title = String(body.title || "").trim().slice(0, 140);
    const subject = String(body.subject || "").trim().slice(0, 200);
    const due = String(body.due || "");
    if (!title || !DEADLINE_DUE.test(due)) return { ok: false, error: "bad request" };
    if (body.id) {
      await env.STATS.prepare("UPDATE deadlines SET title = ?, subject = ?, due = ?, every = ? WHERE id = ? AND grp = ?")
        .bind(title, subject, due, every, Number(body.id) || 0, groupId)
        .run();
    } else {
      await env.STATS.prepare("INSERT INTO deadlines (grp, title, subject, due, author, created, every) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .bind(groupId, title, subject, due, user.id, new Date().toISOString(), every)
        .run();
    }
  }
  return { ok: true, deadlines: await groupDeadlines(env, groupId) };
}

async function groupPolls(env, groupId, userId) {
  if (!env.STATS || !groupId) return [];
  // Открытые и закрытые за последние двое суток — чтобы итоги ещё повисели.
  const since = new Date(Date.now() - 2 * 86400000).toISOString();
  const { results: polls = [] } = await env.STATS.prepare(
    "SELECT id, question, options, closed, created FROM polls WHERE grp = ? AND (closed = 0 OR created >= ?) ORDER BY id DESC LIMIT 10"
  )
    .bind(groupId, since)
    .all();
  if (!polls.length) return [];
  const ids = polls.map((p) => p.id);
  const marks = ids.map(() => "?").join(",");
  const { results: counts = [] } = await env.STATS.prepare(
    `SELECT poll_id, choice, COUNT(*) AS n FROM poll_votes WHERE poll_id IN (${marks}) GROUP BY poll_id, choice`
  )
    .bind(...ids)
    .all();
  const { results: mine = [] } = userId
    ? await env.STATS.prepare(`SELECT poll_id, choice FROM poll_votes WHERE tg_id = ? AND poll_id IN (${marks})`)
        .bind(userId, ...ids)
        .all()
    : { results: [] };
  return polls.map((p) => {
    let options = [];
    try {
      options = JSON.parse(p.options);
    } catch {
      options = [];
    }
    const votes = options.map((_, i) => counts.find((c) => c.poll_id === p.id && c.choice === i)?.n || 0);
    const my = mine.find((m) => m.poll_id === p.id);
    return { id: p.id, question: p.question, options, votes, closed: Boolean(p.closed), mine: my ? my.choice : null };
  });
}

async function savePoll(env, body) {
  const groupId = String(body.group || "");
  const user = await verifyInitData(body.initData || "", env.BOT_TOKEN);
  if (!user?.id) return { ok: false, error: "unauthorized" };
  if (!(await canEditHomework(env, body.initData, groupId))) return { ok: false, error: "forbidden" };
  if (body.close) {
    await env.STATS.prepare("UPDATE polls SET closed = 1 WHERE id = ? AND grp = ?").bind(Number(body.close) || 0, groupId).run();
  } else if (body.remove) {
    const id = Number(body.remove) || 0;
    await env.STATS.prepare("DELETE FROM poll_votes WHERE poll_id = ? AND poll_id IN (SELECT id FROM polls WHERE grp = ?)").bind(id, groupId).run();
    await env.STATS.prepare("DELETE FROM polls WHERE id = ? AND grp = ?").bind(id, groupId).run();
  } else {
    const question = String(body.question || "").trim().slice(0, 200);
    const options = (Array.isArray(body.options) ? body.options : [])
      .map((o) => String(o || "").trim().slice(0, 80))
      .filter(Boolean)
      .slice(0, 6);
    if (!question || options.length < 2) return { ok: false, error: "bad request" };
    await env.STATS.prepare("INSERT INTO polls (grp, question, options, author, created) VALUES (?, ?, ?, ?, ?)")
      .bind(groupId, question, JSON.stringify(options), user.id, new Date().toISOString())
      .run();
  }
  return { ok: true, polls: await groupPolls(env, groupId, user.id) };
}

async function votePoll(env, body) {
  const groupId = String(body.group || "");
  const user = await verifyInitData(body.initData || "", env.BOT_TOKEN);
  if (!user?.id) return { ok: false, error: "unauthorized" };
  const poll = await env.STATS.prepare("SELECT id, options, closed FROM polls WHERE id = ? AND grp = ?")
    .bind(Number(body.poll) || 0, groupId)
    .first();
  if (!poll || poll.closed) return { ok: false, error: "closed" };
  const count = (() => {
    try {
      return JSON.parse(poll.options).length;
    } catch {
      return 0;
    }
  })();
  const choice = Number(body.choice);
  if (body.choice === null || body.choice === undefined) {
    await env.STATS.prepare("DELETE FROM poll_votes WHERE poll_id = ? AND tg_id = ?").bind(poll.id, user.id).run();
  } else if (Number.isInteger(choice) && choice >= 0 && choice < count) {
    await env.STATS.prepare(
      `INSERT INTO poll_votes (poll_id, tg_id, choice, voted) VALUES (?, ?, ?, ?)
       ON CONFLICT(poll_id, tg_id) DO UPDATE SET choice = excluded.choice, voted = excluded.voted`
    )
      .bind(poll.id, user.id, choice, new Date().toISOString())
      .run();
  } else {
    return { ok: false, error: "bad choice" };
  }
  return { ok: true, polls: await groupPolls(env, groupId, user.id) };
}

async function winterEnabled(env) {
  const row = await env.STATS.prepare("SELECT value FROM forum_settings WHERE key = 'winter:2026'").first();
  return row?.value === "1";
}

function jsonReply(result) {
  return new Response(JSON.stringify(result), {
    status: result.ok ? 200 : 400,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "access-control-allow-origin": "*",
      "cache-control": "no-store",
    },
  });
}

/** «@ivanov» или числовой id → человек из тех, кто писал боту или открывал приложение. */
async function findPerson(env, token) {
  const raw = String(token || "").trim();
  if (/^\d+$/.test(raw)) {
    const row =
      (await env.STATS.prepare("SELECT id AS tg_id, name, username FROM users WHERE id = ?").bind(Number(raw)).first()) ||
      (await env.STATS.prepare("SELECT tg_id, name, username FROM people WHERE tg_id = ? LIMIT 1").bind(Number(raw)).first());
    return row || { tg_id: Number(raw), name: null, username: null };
  }
  const username = raw.replace(/^@/, "");
  if (!/^\w{3,32}$/.test(username)) return null;
  return (
    (await env.STATS.prepare(
      "SELECT id AS tg_id, name, username FROM users WHERE lower(username) = lower(?) LIMIT 1"
    ).bind(username).first()) ||
    (await env.STATS.prepare(
      "SELECT tg_id, name, username FROM people WHERE lower(username) = lower(?) AND tg_id IS NOT NULL LIMIT 1"
    ).bind(username).first())
  );
}

const personLabel = p => sender(p);

/**
 * /dm @ivanov текст или /dm 123456 текст — сообщение одному человеку от
 * имени бота. Текст уходит как есть, без разметки: так в нём можно писать
 * любые знаки. Доставить можно только тем, кто хоть раз запускал бота.
 */
async function directMessage(env, text) {
  const body = String(text).replace(/^\/dm(@\w+)?/, "").trim();
  const match = body.match(/^(\S+)\s+([\s\S]+)$/);
  if (!match) {
    return "Кому и что: <code>/dm @ivanov Привет! Расписание вашей группы подключили.</code>\nМожно и по номеру: <code>/dm 123456789 текст</code>";
  }
  const person = await findPerson(env, match[1]);
  if (!person?.tg_id) {
    return `Не знаю человека ${escape(match[1])}: он не открывал расписание и не писал боту. Можно по номеру Telegram.`;
  }
  const message = match[2].trim().slice(0, 4000);
  let result = null;
  try {
    result = await (await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: person.tg_id, text: message })).json();
  } catch {
    result = null;
  }
  if (!result?.ok) {
    return `Не доставлено ${escape(personLabel(person))}: ${escape(result?.description || "Telegram не ответил")}. Чаще всего человек не запускал бота или заблокировал его.`;
  }
  return `Отправлено ${escape(personLabel(person))}:\n\n${escape(message)}`;
}

const STAROSTA_HELP = [
  "<b>Старосты</b> — вносят домашку своей группе прямо в расписании.",
  "",
  "/starosta 311гэу @ivanov — назначить",
  "/unstarosta @ivanov — снять со всех групп",
  "/unstarosta @ivanov 311гэу — снять с одной",
  "/starosta — список",
  "",
  "Человек должен хоть раз написать боту или открыть расписание — иначе Telegram не даёт узнать его по @username. Можно указать и числовой id.",
].join("\n");

async function handleStarosta(env, text) {
  const [, groupName, who] = text.trim().split(/\s+/);

  if (!groupName) {
    const { results = [] } = await env.STATS.prepare(
      "SELECT grp, tg_id, name, username FROM starostas ORDER BY grp, created"
    ).all();
    const list = results.map((r) => `${escape(r.grp)} — ${escape(personLabel(r))}`);
    return [STAROSTA_HELP, "", list.length ? list.join("\n") : "Старост пока нет."].join("\n");
  }
  if (!who) return `Не хватает человека.\n\n${STAROSTA_HELP}`;

  let groups;
  try {
    groups = await loadGroups();
  } catch {
    return "Не удалось загрузить список групп. Попробуйте позже.";
  }
  let group = groups.find((g) => normalize(g.id) === normalize(groupName));
  // Группа другого факультета: «msu-vshssn/УП-1» — так её id хранит приложение.
  if (!group && groupName.includes("/")) {
    const [tid, gid] = [groupName.slice(0, groupName.indexOf("/")), groupName.slice(groupName.indexOf("/") + 1)];
    const tenants = await loadJson("tenants.json").catch(() => []);
    const tenant = tenants.find((t) => t.id === tid);
    const list = tenant ? await loadJson(`${tenant.path ? `${tenant.path}/` : ""}groups.json`).catch(() => []) : [];
    const found = list.find((g) => normalize(g.id) === normalize(gid));
    if (found) group = { ...found, id: `${tid}/${found.id}`, title: `${found.title || found.id} · ${tenant.short || tenant.faculty}` };
  }
  if (!group) return `Не нашёл группу ${escape(groupName)}. Пишите полностью, например 311гэу, а для других факультетов — факультет/группа, например msu-vshssn/УП-1.`;

  const person = await findPerson(env, who);
  if (!person) {
    return `Не нашёл ${escape(who)}. Пусть сначала напишет боту /start или откроет расписание, затем повторите.`;
  }

  await env.STATS.prepare(
    `INSERT INTO starostas (grp, tg_id, name, username, created) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(grp, tg_id) DO UPDATE SET name = excluded.name, username = excluded.username`
  )
    .bind(group.id, person.tg_id, person.name || null, person.username || null, new Date().toISOString())
    .run();

  // Предупреждаем самого старосту. Не дошло — не беда: кнопка и так появится.
  await callTelegram(env.BOT_TOKEN, "sendMessage", {
    chat_id: person.tg_id,
    text: `Вас назначили старостой группы ${group.title}.\n\nОткройте расписание: у пар появилась кнопка «＋ ДЗ». Домашку увидит вся группа.`,
    reply_markup: { inline_keyboard: [[{ text: "📅 Открыть расписание", web_app: { url: WEB_APP_URL } }]] },
  }).catch(() => null);

  return `Готово: ${escape(personLabel(person))} — староста ${escape(group.title)}. Кнопка «＋ ДЗ» появится у него при следующем открытии расписания.`;
}

/**
 * Заявка в старосты. Раньше человек писал «я староста», владелец выяснял
 * группу и набирал команду руками. Теперь группу бот берёт из того, что
 * человек сам выбрал в расписании, а владельцу приходит сообщение с двумя
 * кнопками. Права появляются только после его «Назначить».
 */
async function requestStarosta(env, from) {
  const open = { inline_keyboard: [[{ text: "📅 Открыть расписание", web_app: { url: WEB_APP_URL } }]] };
  const noGroup = {
    text: "Заявка подаётся на ту группу, которая выбрана у вас в расписании.\n\nОткройте расписание, выберите в настройках свой вуз, факультет и группу — и напишите сюда «я староста» ещё раз.",
    reply_markup: open,
  };
  const seen = await env.STATS.prepare(
    "SELECT grp FROM people WHERE tg_id = ? AND grp IS NOT NULL AND grp != '' ORDER BY last DESC LIMIT 1"
  )
    .bind(from.id)
    .first();
  if (!seen?.grp || seen.grp.startsWith("преп:")) return noGroup;
  const groups = await loadGroups().catch(() => []);
  const group = groups.find((g) => g.id === seen.grp);
  if (!group) return noGroup;

  const already = await env.STATS.prepare("SELECT 1 AS yes FROM starostas WHERE grp = ? AND tg_id = ?")
    .bind(group.id, from.id)
    .first();
  if (already) return { text: `Вы уже староста группы ${group.title}. Кнопка «＋ ДЗ» есть у пар в расписании.`, reply_markup: open };
  const pending = await env.STATS.prepare(
    "SELECT id FROM starosta_requests WHERE tg_id = ? AND grp = ? AND status = 'new'"
  )
    .bind(from.id, group.id)
    .first();
  if (pending) return { text: `Заявка на группу ${group.title} уже у владельца сервиса. Как только он ответит — напишу.` };

  const name = [from.first_name, from.last_name].filter(Boolean).join(" ") || null;
  await env.STATS.prepare(
    "INSERT INTO starosta_requests (tg_id, grp, name, username, created) VALUES (?, ?, ?, ?, ?)"
  )
    .bind(from.id, group.id, name, from.username || null, new Date().toISOString())
    .run();
  const request = await env.STATS.prepare(
    "SELECT id FROM starosta_requests WHERE tg_id = ? AND grp = ? AND status = 'new' ORDER BY id DESC LIMIT 1"
  )
    .bind(from.id, group.id)
    .first();
  const tenants = await loadTenants().catch(() => []);
  const tenant = tenants.find((t) => t.id === group.tenant);
  const where = tenant ? `${tenant.university} · ${tenant.short || tenant.faculty}` : "";
  const others = await env.STATS.prepare("SELECT COUNT(*) AS n FROM starostas WHERE grp = ?").bind(group.id).first();
  await callTelegram(env.BOT_TOKEN, "sendMessage", {
    chat_id: env.OWNER_ID,
    text: [
      "<b>Заявка в старосты</b>",
      "",
      `${sender(from, {code:true})}`,
      `Группа: <b>${escape(group.title)}</b>${where ? ` — ${escape(where)}` : ""}`,
      others?.n ? `В этой группе уже есть старост: ${others.n}.` : "В этой группе старост пока нет.",
      "",
      "Группа взята из того, что человек сам выбрал в расписании — подтверждений, что он староста, у бота нет.",
    ].join("\n"),
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [[
        { text: "✅ Назначить", callback_data: `stok:${request.id}` },
        { text: "❌ Отклонить", callback_data: `stno:${request.id}` },
      ]],
    },
  });
  return {
    text: `Заявка отправлена: староста группы ${group.title}${where ? ` (${where})` : ""}.\n\nВладелец сервиса подтвердит — и у пар появится кнопка «＋ ДЗ». Если группа не та, смените её в настройках расписания и напишите «я староста» ещё раз.`,
  };
}

/** Владелец нажал кнопку под заявкой. */
async function decideStarosta(env, id, approve) {
  const request = await env.STATS.prepare("SELECT * FROM starosta_requests WHERE id = ?").bind(id).first();
  if (!request) return { note: "Заявка не найдена", line: "" };
  if (request.status !== "new") return { note: "Уже обработано", line: "" };
  const groups = await loadGroups().catch(() => []);
  const title = groups.find((g) => g.id === request.grp)?.title || request.grp;
  const who = personLabel(request);
  if (approve) {
    await env.STATS.batch([
      env.STATS.prepare(
        `INSERT INTO starostas (grp, tg_id, name, username, created) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(grp, tg_id) DO UPDATE SET name = excluded.name, username = excluded.username`
      ).bind(request.grp, request.tg_id, request.name, request.username, new Date().toISOString()),
      env.STATS.prepare("UPDATE starosta_requests SET status = 'ok' WHERE id = ?").bind(id),
    ]);
    await callTelegram(env.BOT_TOKEN, "sendMessage", {
      chat_id: request.tg_id,
      text: `Вас назначили старостой группы ${title} ✅\n\nОткройте расписание: у пар появилась кнопка «＋ ДЗ» — домашнее задание увидит вся группа.`,
      reply_markup: { inline_keyboard: [[{ text: "📅 Открыть расписание", web_app: { url: WEB_APP_URL } }]] },
    }).catch(() => null);
    return { note: "Назначен", line: `✅ Назначен: ${escape(who)} — староста ${escape(title)}` };
  }
  await env.STATS.prepare("UPDATE starosta_requests SET status = 'no' WHERE id = ?").bind(id).run();
  await callTelegram(env.BOT_TOKEN, "sendMessage", {
    chat_id: request.tg_id,
    text: `Заявку на старосту группы ${title} не подтвердили. Если это ошибка — напишите сюда, почему права нужны именно вам.`,
  }).catch(() => null);
  return { note: "Отклонено", line: `❌ Отклонено: ${escape(who)} — ${escape(title)}` };
}

async function handleUnstarosta(env, text) {
  const [, who, groupName] = text.trim().split(/\s+/);
  if (!who) return `Укажите человека.\n\n${STAROSTA_HELP}`;
  const person = await findPerson(env, who);
  if (!person) return `Не нашёл ${escape(who)}.`;

  const result = groupName
    ? await env.STATS.prepare("DELETE FROM starostas WHERE tg_id = ? AND lower(grp) = lower(?)")
        .bind(person.tg_id, groupName)
        .run()
    : await env.STATS.prepare("DELETE FROM starostas WHERE tg_id = ?").bind(person.tg_id).run();
  const count = result.meta?.changes || 0;
  return count
    ? `${escape(personLabel(person))} больше не староста${groupName ? ` ${escape(groupName)}` : ""}. Внесённая домашка остаётся.`
    : `${escape(personLabel(person))} не был старостой${groupName ? ` ${escape(groupName)}` : ""}.`;
}

/** «311гэу,312гэу», «3курс», «маг1», «все» → ключи адресатов для /notice и /cancel. */
async function resolveTargets(target, env = null) {
  if (["все", "всем", "*"].includes(target.toLowerCase())) return { ids: ["*"] };

  let groups;
  try {
    groups = await loadGroups();
  } catch {
    return { error: "Не удалось загрузить список групп. Попробуйте позже." };
  }
  // Только точное совпадение: «31» не должно уйти десятку групп разом.
  const byName = new Map(groups.map((g) => [normalize(g.id), g.id]));
  const courses = new Set(groups.map((g) => courseKey(g.level, g.course)));
  const ids = [];
  const unknown = [];
  for (const name of target.split(",").filter(Boolean)) {
    const uni = name.match(/^вуз:(.+)$/i);
    if (uni) {
      const tenants = await loadTenants().catch(() => []);
      const found = tenants.find((t) => normalize(t.university) === normalize(uni[1]));
      if (found) ids.push(`uni:${normalize(found.university)}`);
      else unknown.push(name);
      continue;
    }
    // Человек — только там, где передан env: объявление одному можно, а
    // отменить пару одному человеку смысла нет.
    if (env && (name.startsWith("@") || /^\d{5,}$/.test(name))) {
      const person = await findPerson(env, name);
      if (person?.tg_id) ids.push(`user:${person.tg_id}`);
      else unknown.push(name);
      continue;
    }
    const course = parseCourse(name);
    const id = course && courses.has(course) ? course : byName.get(normalize(name));
    if (id) ids.push(id);
    else unknown.push(name);
  }
  if (unknown.length) {
    const people = env ? ", человека (@username или id)" : "";
    const hint = env ? " Человек должен хоть раз написать боту или открыть расписание." : "";
    return {
      error: `Не нашёл: ${escape(unknown.join(", "))}. Пишите группу полностью (311гэу), курс (3курс, маг1)${people} или «все».${hint}`,
    };
  }
  return { ids: [...new Set(ids)] };
}

const CANCEL_HELP = [
  "<b>Отмена пар</b> — пара зачёркивается в приложении и в расписании в чатах.",
  "",
  "/cancel 311гэу 14.09 3 Преподаватель заболел",
  "/cancel 3курс завтра — весь день",
  "/cancel 311гэу,312гэу пт 1-2",
  "/cancel все 15.09 5,6",
  "/cancel преп Шестова 14.09 Заболела — все пары преподавателя",
  "/cancel преп Иванов А.А. пт 3-4 — однофамильцев различают инициалы",
  "/cancel 3курс преп Шестова ср — только у курса или групп (101,102)",
  "/uncancel 7 — вернуть пару, /uncancel 7,8,9 — несколько",
  "",
  "Порядок: кому, день, номера пар, причина. Кому — как в /notice. День — 14.09, сегодня, завтра или пн…сб. Без номеров отменяется весь день. Причину можно не писать.",
  "По преподавателю отменяются только его пары — предмет и подгруппа, а не вся пара группы.",
].join("\n");

const SLOT_LIST = /^\d(?:[-–,]\d)*$/;

function parseSlots(token) {
  const slots = new Set();
  for (const part of token.split(",")) {
    const [from, to = from] = part.split(/[-–]/).map(Number);
    for (let n = Math.min(from, to); n <= Math.max(from, to); n++) slots.add(n);
  }
  return [...slots].sort((a, b) => a - b);
}

function slotsLabel(slots) {
  if (!slots.length) return "весь день";
  return `${slots.join(", ")} ${slots.length === 1 ? "пара" : "пары"}`;
}

async function handleCancel(env, text) {
  const body = glueCourse(text.replace(/^\/cancel(@\w+)?/, "").trim());

  if (!body) {
    const { results = [] } = await env.STATS.prepare(
      `SELECT id, grp, day, slots, reason, subject, subgroup, teacher FROM cancels
       WHERE removed = 0 AND day >= ? ORDER BY day, id LIMIT 30`
    )
      .bind(iso(today()))
      .all();
    const list = results.map((c) => {
      const date = new Date(`${c.day}T00:00:00Z`);
      const slots = c.slots ? c.slots.split(",").map(Number) : [];
      const reason = c.reason ? `\n${escape(c.reason)}` : "";
      const who = c.teacher
        ? ` · ${escape(c.teacher)}: ${escape(c.subject)}${c.subgroup ? ` (гр. ${c.subgroup})` : ""}`
        : "";
      return `№${c.id} · ${escape(targetLabel(c.grp))} · ${dateLabel(date)} · ${slotsLabel(slots)}${who}${reason}`;
    });
    return [CANCEL_HELP, "", list.length ? list.join("\n\n") : "Отменённых пар впереди нет."].join("\n");
  }

  const words = body.split(/\s+/);
  if (TEACHER_WORDS.has(words[0].toLowerCase())) return cancelByTeacher(env, words.slice(1));
  // «/cancel 3курс преп Шестова ср» — преподаватель, но только у этих групп.
  if (words[1] && TEACHER_WORDS.has(words[1].toLowerCase())) {
    return cancelByTeacher(env, words.slice(2), words[0]);
  }
  const [target, dayWord, slotWord] = words;
  if (!dayWord) return `Не хватает дня.\n\n${CANCEL_HELP}`;

  const date = parseDay(dayWord);
  if (!date) return `Не понял день «${escape(dayWord)}». Пишите 14.09, завтра или чт.`;
  if (date < today()) return "Эта дата уже прошла.";
  if (date.getUTCDay() === 0) return `${dateLabel(date)} — пар нет.`;

  let slots = [];
  let rest = words.slice(2);
  if (slotWord && SLOT_LIST.test(slotWord)) {
    slots = parseSlots(slotWord);
    rest = words.slice(3);
    if (slots.some((n) => n < 1 || n > 7)) return "Номера пар — от 1 до 7.";
  }
  const reason = rest.join(" ");
  if (reason.length > 200) return "Причина слишком длинная: до 200 знаков.";

  const resolved = await resolveTargets(target);
  if (resolved.error) return resolved.error;

  const stamp = new Date().toISOString();
  const created = await env.STATS.batch(
    resolved.ids.map((grp) =>
      env.STATS.prepare(
        "INSERT INTO cancels (grp, day, slots, reason, created) VALUES (?, ?, ?, ?, ?) RETURNING id"
      ).bind(grp, iso(date), slots.join(","), reason, stamp)
    )
  );
  const numbers = created.map((r) => r.results[0].id);
  return [
    `Отменено: ${escape(resolved.ids.map(targetLabel).join(", "))} · ${dateLabel(date)} · ${slotsLabel(slots)}${reason ? ` · ${escape(reason)}` : ""}.`,
    "В приложении и в расписании в чатах пара уже зачёркнута.",
    `Вернуть: ${numbers.map((n) => `/uncancel ${n}`).join(", ")}`,
  ].join("\n");
}

/**
 * Отмена из приложения: только владельцу. action cancel — отменить предмет
 * в этих парах у группы или всего её курса; restore — вернуть по номерам.
 */
/**
 * Отмена из приложения. Владелец — у любой группы и целого курса. Староста —
 * только у своей группы, только сегодня и на две недели вперёд и вернуть
 * может только отмены своей группы. О каждой отмене старосты бот пишет
 * владельцу, а группе — уведомление (см. «Уведомления об изменениях»).
 */
async function appCancel(env, body) {
  const user = await verifyInitData(body.initData || "", env.BOT_TOKEN);
  if (!user) return { ok: false, error: "forbidden" };
  const owner = isOwner(env, user.id);
  const group = String(body.group || "");
  if (!owner && !(await canEditHomework(env, body.initData || "", group))) return { ok: false, error: "forbidden" };
  if (body.action === "restore") {
    const ids = (body.ids || []).map(Number).filter(Boolean).slice(0, 20);
    if (!ids.length) return { ok: false, error: "no ids" };
    await env.STATS.batch(
      ids.map((id) =>
        owner
          ? env.STATS.prepare("UPDATE cancels SET removed = 1 WHERE id = ?").bind(id)
          : env.STATS.prepare("UPDATE cancels SET removed = 1 WHERE id = ? AND grp = ?").bind(id, group)
      )
    );
    if (!owner) await tellOwnerAbout(env, user, `↩️ вернул(а) пару · ${groupTitle(group)}`);
    return { ok: true };
  }
  const day = String(body.day || "");
  const slots = (body.slots || []).map(Number).filter((n) => n >= 1 && n <= 7);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !slots.length || !group) return { ok: false, error: "bad lesson" };
  if (!owner && (day < iso(today()) || day > iso(addDays(today(), 14)))) return { ok: false, error: "bad day" };
  const grp =
    owner && body.scope === "course" && body.level && body.course ? courseKey(body.level, Number(body.course)) : group;
  await env.STATS.prepare(
    `INSERT INTO cancels (grp, day, slots, reason, created, subject, subgroup, teacher)
     VALUES (?, ?, ?, ?, ?, ?, 0, '')`
  )
    .bind(grp, day, slots.join(","), String(body.reason || "").slice(0, 200), new Date().toISOString(), String(body.subject || ""))
    .run();
  if (!owner) {
    await tellOwnerAbout(
      env,
      user,
      `❌ отменил(а) · ${groupTitle(group)} · ${dateLabel(new Date(`${day}T00:00:00Z`))} · ${slotsLabel(slots)}${body.subject ? ` — ${body.subject}` : ""}`
    );
  }
  return { ok: true };
}

/* ---------- Аудитории из приложения ----------
 * Владелец или староста меняет аудиторию пары прямо в приложении:
 * «только в этот день» — обычная замена (/change), «каждую неделю» —
 * постоянная правка поверх расписания из файла (таблица room_overrides).
 */
async function ensureRoomTable(env) {
  await env.STATS.prepare(
    `CREATE TABLE IF NOT EXISTS room_overrides (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       grp TEXT NOT NULL, weekday INTEGER NOT NULL, slot INTEGER NOT NULL,
       subject TEXT NOT NULL DEFAULT '', subgroup INTEGER NOT NULL DEFAULT 0,
       room TEXT NOT NULL, created TEXT NOT NULL, removed INTEGER NOT NULL DEFAULT 0)`
  ).run();
}

async function roomOverrides(env, groupId) {
  if (!env.STATS || !groupId) return [];
  await ensureRoomTable(env);
  const { results = [] } = await env.STATS.prepare(
    "SELECT id, weekday, slot, subject, subgroup, room FROM room_overrides WHERE grp = ? AND removed = 0 ORDER BY id"
  )
    .bind(groupId)
    .all();
  return results;
}

async function appRoom(env, body) {
  const user = await verifyInitData(body.initData || "", env.BOT_TOKEN);
  if (!user) return { ok: false, error: "forbidden" };
  const owner = isOwner(env, user.id);
  const group = String(body.group || "");
  if (!group || (!owner && !(await canEditHomework(env, body.initData || "", group)))) return { ok: false, error: "forbidden" };
  const subject = String(body.subject || "").slice(0, 200);
  const subgroup = Number(body.subgroup) || 0;
  const slots = (body.slots || []).map(Number).filter((n) => n >= 1 && n <= 7);
  const room = String(body.room || "").trim().slice(0, 40);
  const day = String(body.day || "");
  if (!slots.length || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false, error: "bad lesson" };
  const weekday = ((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
  await ensureRoomTable(env);
  const stamp = new Date().toISOString();
  // «Как в расписании»: снимаем и постоянную правку, и замены этого дня.
  if (body.scope === "reset") {
    await env.STATS.batch([
      ...slots.map((slot) =>
        env.STATS.prepare("UPDATE room_overrides SET removed = 1 WHERE grp = ? AND weekday = ? AND slot = ? AND subject = ? AND removed = 0").bind(group, weekday, slot, subject)
      ),
      env.STATS.prepare("UPDATE changes SET removed = 1 WHERE grp = ? AND day = ? AND slots = ? AND teacher = '' AND start = '' AND removed = 0").bind(group, day, slots.join(",")),
    ]);
    return { ok: true };
  }
  if (!room) return { ok: false, error: "no room" };
  if (body.scope === "always") {
    await env.STATS.batch(
      slots.flatMap((slot) => [
        env.STATS.prepare("UPDATE room_overrides SET removed = 1 WHERE grp = ? AND weekday = ? AND slot = ? AND subject = ? AND removed = 0").bind(group, weekday, slot, subject),
        env.STATS.prepare("INSERT INTO room_overrides (grp, weekday, slot, subject, subgroup, room, created) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(group, weekday, slot, subject, subgroup, room, stamp),
      ])
    );
  } else {
    if (!owner && (day < iso(today()) || day > iso(addDays(today(), 30)))) return { ok: false, error: "bad day" };
    await env.STATS.prepare(
      `INSERT INTO changes (grp, day, slots, from_teacher, teacher, room, start, reason, created)
       VALUES (?, ?, ?, '', '', ?, '', ?, ?)`
    )
      .bind(group, day, slots.join(","), room, "Другая аудитория", stamp)
      .run();
  }
  if (!owner) {
    await tellOwnerAbout(env, user, `🚪 аудитория ${room} · ${groupTitle(group)} · ${subject || slotsLabel(slots)} · ${body.scope === "always" ? "каждую неделю" : dateLabel(new Date(`${day}T00:00:00Z`))}`);
  }
  return { ok: true };
}

/* Примечания владельца к парам: на один день (day) или каждую неделю (weekday). */
async function ensureNoteTable(env) {
  await env.STATS.prepare(
    `CREATE TABLE IF NOT EXISTS lesson_notes (
       id INTEGER PRIMARY KEY AUTOINCREMENT, grp TEXT NOT NULL, day TEXT NOT NULL DEFAULT '',
       weekday INTEGER NOT NULL DEFAULT 0, slot INTEGER NOT NULL, subject TEXT NOT NULL DEFAULT '',
       text TEXT NOT NULL, created TEXT NOT NULL, removed INTEGER NOT NULL DEFAULT 0)`
  ).run();
}

async function lessonNotes(env, groupId) {
  if (!env.STATS || !groupId) return [];
  await ensureNoteTable(env);
  const { results = [] } = await env.STATS.prepare(
    "SELECT day, weekday, slot, subject, text FROM lesson_notes WHERE grp = ? AND removed = 0 AND (day = '' OR day >= ?) ORDER BY id"
  )
    .bind(groupId, iso(addDays(today(), -1)))
    .all();
  return results;
}

async function appLessonNote(env, body) {
  const user = await verifyInitData(body.initData || "", env.BOT_TOKEN);
  if (!user || !isOwner(env, user.id)) return { ok: false, error: "forbidden" };
  const group = String(body.group || "");
  const subject = String(body.subject || "").slice(0, 200);
  const slots = (body.slots || []).map(Number).filter((n) => n >= 1 && n <= 7);
  const day = String(body.day || "");
  const text = String(body.text || "").trim().slice(0, 160);
  if (!group || !slots.length || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false, error: "bad lesson" };
  const weekday = ((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
  await ensureNoteTable(env);
  const off = (slot) => [
    env.STATS.prepare("UPDATE lesson_notes SET removed = 1 WHERE grp = ? AND slot = ? AND subject = ? AND day = ? AND removed = 0").bind(group, slot, subject, day),
    env.STATS.prepare("UPDATE lesson_notes SET removed = 1 WHERE grp = ? AND slot = ? AND subject = ? AND day = '' AND weekday = ? AND removed = 0").bind(group, slot, subject, weekday),
  ];
  if (body.scope === "reset") {
    await env.STATS.batch(slots.flatMap(off));
    return { ok: true };
  }
  if (!text) return { ok: false, error: "no text" };
  const always = body.scope === "always";
  const stamp = new Date().toISOString();
  await env.STATS.batch(
    slots.flatMap((slot) => [
      always
        ? env.STATS.prepare("UPDATE lesson_notes SET removed = 1 WHERE grp = ? AND slot = ? AND subject = ? AND day = '' AND weekday = ? AND removed = 0").bind(group, slot, subject, weekday)
        : env.STATS.prepare("UPDATE lesson_notes SET removed = 1 WHERE grp = ? AND slot = ? AND subject = ? AND day = ? AND removed = 0").bind(group, slot, subject, day),
      env.STATS.prepare("INSERT INTO lesson_notes (grp, day, weekday, slot, subject, text, created) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(group, always ? "" : day, always ? weekday : 0, slot, subject, text, stamp),
    ])
  );
  return { ok: true };
}

/** Владельцу — кто из старост что сделал: видно, если права используют не по делу. */
async function tellOwnerAbout(env, user, what) {
  const who = sender(user);
  await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: env.OWNER_ID, text: `Староста ${who} ${what}` }).catch(() => {});
}

/* ---------- Уведомления об изменениях ----------
 * Отмены, замены и объявления появляются в базе разными путями: командами
 * бота, из приложения, отменой по преподавателю. Вместо того чтобы
 * вставлять рассылку в каждый, раз в минуту смотрим, что появилось нового
 * (отметка — последний разобранный номер), и складываем сообщения в очередь.
 * Получатели — у кого включены напоминания и не выключены изменения: они
 * уже разрешили боту писать.
 */

const ALERT_KINDS = ["cancels", "changes", "notices"];
const ALERT_BATCH = 200;
const ALERT_AHEAD_DAYS = 14;

/** «msu-mm/101» → «101»: человеку своя группа понятна и без факультета. */
const groupTitle = (grp) => (grp.includes("/") ? grp.slice(grp.indexOf("/") + 1) : grp);

/** Кому слать про запись для grp: сама группа, весь её курс или лично человек. */
async function alertRecipients(env, grp) {
  if (!grp || grp === "*" || grp.startsWith("uni:")) return [];
  if (grp.startsWith("user:")) {
    const id = Number(grp.slice(5));
    const row = await env.STATS.prepare("SELECT tg_id FROM reminders WHERE tg_id = ? AND changes = 1").bind(id).first();
    return row ? [{ id, grp: "" }] : [];
  }
  const { results = [] } = await env.STATS.prepare(
    "SELECT tg_id AS id, grp FROM reminders WHERE changes = 1 AND grp != ''"
  ).all();
  if (!grp.startsWith("курс:")) return results.filter((r) => r.grp === grp);
  const groups = new Map((await loadGroups().catch(() => [])).map((g) => [g.id, g]));
  return results.filter((r) => groups.has(r.grp) && courseOf(groups.get(r.grp)) === grp);
}

function alertText(kind, row) {
  const date = row.day ? dateLabel(new Date(`${row.day}T00:00:00Z`)) : "";
  const slots = row.slots ? row.slots.split(",").map(Number) : [];
  const where = (grp) => (grp.startsWith("курс:") ? courseLabel(grp) : groupTitle(grp));
  if (kind === "cancels") {
    const what = row.subject ? ` — ${row.subject}${row.subgroup ? ` (подгруппа ${row.subgroup})` : ""}` : "";
    return [`❌ Отмена · ${where(row.grp)} · ${date}`, `${slotsLabel(slots)}${what}`, row.reason, "Если это твоя пара, проверь, освободилось ли время для других дел."].filter(Boolean).join("\n");
  }
  if (kind === "changes") {
    const from = row.from_teacher ? ` · пары ${row.from_teacher}` : "";
    return [`🔁 Замена · ${where(row.grp)} · ${date}`, `${slotsLabel(slots)}${from} → ${changeLabel(row)}`, row.reason].filter(Boolean).join("\n");
  }
  const text = String(row.text || "").slice(0, 700);
  return row.grp.startsWith("user:") ? `📢 Сообщение для вас\n${text}` : `📢 Объявление · ${where(row.grp)}\n${text}`;
}

// Пока функция на проверке, уведомления получает только владелец. На
// публикации — true.
const ALERTS_LIVE = true;

async function queueAlert(env, recipients, text) {
  if (!ALERTS_LIVE) recipients = recipients.filter((r) => String(r.id) === String(env.OWNER_ID));
  if (!recipients.length) return 0;
  const stamp = new Date().toISOString();
  // Тот же текст тому же человеку за последние 12 часов — не дублируем
  // (одну замену могли внести дважды, отменить на группу и на курс).
  const since = new Date(Date.now() - 12 * 3600000).toISOString();
  const { results: already = [] } = await env.STATS.prepare("SELECT chat_id FROM alerts WHERE text = ? AND created >= ?").bind(text, since).all();
  const had = new Set(already.map((r) => String(r.chat_id)));
  const unique = [...new Set(recipients.map((r) => r.id))].filter((id) => !had.has(String(id)));
  if (!unique.length) return 0;
  for (let i = 0; i < unique.length; i += 100) {
    await env.STATS.batch(
      unique.slice(i, i + 100).map((id) =>
        env.STATS.prepare("INSERT INTO alerts (chat_id, text, created) VALUES (?, ?, ?)").bind(id, text, stamp)
      )
    );
  }
  return unique.length;
}

async function scanAlerts(env) {
  const from = iso(today());
  const until = iso(addDays(today(), ALERT_AHEAD_DAYS));
  for (const kind of ALERT_KINDS) {
    const mark = await env.STATS.prepare("SELECT last FROM alert_marks WHERE kind = ?").bind(kind).first();
    const top = await env.STATS.prepare(`SELECT COALESCE(MAX(id), 0) AS id FROM ${kind}`).first();
    if (!mark) {
      // Первый запуск: всё, что уже было, — не новость.
      await env.STATS.prepare("INSERT INTO alert_marks (kind, last) VALUES (?, ?)").bind(kind, top.id).run();
      continue;
    }
    if (top.id <= mark.last) continue;
    const { results = [] } = await env.STATS.prepare(`SELECT * FROM ${kind} WHERE id > ? ORDER BY id LIMIT 50`)
      .bind(mark.last)
      .all();
    // Сначала занимаем порцию: минутные задачи на своём сервере идут
    // внахлёст, и две читали одну отметку — каждое уведомление уходило
    // дважды. Кто сдвинул отметку, тот и рассылает.
    const claimed = results.length ? results[results.length - 1].id : mark.last;
    const claim = await env.STATS.prepare("UPDATE alert_marks SET last = ? WHERE kind = ? AND last = ?").bind(claimed, kind, mark.last).run();
    if (!claim?.meta?.changes) continue;
    for (const row of results) {
      const live = kind === "notices" ? row.expires > new Date().toISOString() : !row.removed && row.day >= from && row.day <= until;
      if (live) await queueAlert(env, await alertRecipients(env, row.grp), alertText(kind, row));
    }
  }
}

async function drainAlerts(env) {
  const { results = [] } = await env.STATS.prepare(
    "SELECT id, chat_id, text FROM alerts WHERE sent = 0 ORDER BY id LIMIT ?"
  )
    .bind(ALERT_BATCH)
    .all();
  const open = { inline_keyboard: [[{ text: "📅 Открыть расписание", web_app: { url: WEB_APP_URL } }]] };
  for (const alert of results) {
    // То же: занимаем сообщение до отправки, второй проход его уже не возьмёт.
    const claim = await env.STATS.prepare("UPDATE alerts SET sent = 3 WHERE id = ? AND sent = 0").bind(alert.id).run();
    if (!claim?.meta?.changes) continue;
    let ok = false;
    try {
      const keyboard = alert.text.startsWith("❌ Отмена ·") ? {
        inline_keyboard:[...open.inline_keyboard,[{text:"✦ Что можно перенести?",callback_data:"study:reschedule"}]]
      } : open;
      const reply = await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: alert.chat_id, text: alert.text, reply_markup: keyboard });
      ok = Boolean(reply?.ok);
    } catch {
      ok = false;
    }
    await env.STATS.prepare("UPDATE alerts SET sent = ? WHERE id = ?").bind(ok ? 1 : 2, alert.id).run();
  }
  await env.STATS.prepare("DELETE FROM alerts WHERE sent != 0 AND created < ?")
    .bind(new Date(Date.now() - 7 * 86400000).toISOString())
    .run();
}

/* Расписание на сайте вуза поменялось: дважды в день сверяем пары каждой
 * группы, у которой есть подписчики, на неделю вперёд с прошлым слепком.
 * Новых дней не замечаем — сообщаем, только если поменялся уже известный
 * день в ближайшие трое суток. Если поменялась бо́льшая часть групп
 * факультета разом — это переразбор файла, а не новость: молчим. */

const WATCH_TIMES = new Set(["08:10", "20:10"]);
const WATCH_AHEAD = 7;
const WATCH_TELL = 3;

function dayParity(weeks, day) {
  const found = (weeks || []).find((w) => w.from <= day && day <= w.to);
  return found ? found.parity : null;
}

function dayLessons(schedule, group, day, tenantId = "") {
  const date = new Date(`${day}T00:00:00Z`);
  const weekday = date.getUTCDay() || 7;
  const weekly = weeklyAllowed(schedule, day);
  const parity = dayParity(schedule.weeks, day);
  const bells = new Map((schedule.bells || []).map((b) => [b.n, b]));
  const seen = new Set();
  const out = [];
  for (const l of schedule.lessons || []) {
    if (l.group !== group) continue;
    const on = l.dates ? l.dates.includes(day) : weekly && l.day === weekday && (l.week === "all" || !parity || l.week === parity);
    if (!on) continue;
    const start = l.start || bells.get(l.slot)?.start || "";
    // В строке — то же название, что в приложении («Мир Франции: история»).
    const line = `${start} ${shownSubject(l, tenantId)}${l.room ? ` · ${l.room}` : ""}`;
    if (seen.has(line)) continue;
    seen.add(line);
    out.push({ start, line, key: [start, l.end || "", l.subject, l.type || "", l.room || "", l.teacher || "", l.subgroup || 0, l.week].join("|") });
  }
  out.sort((a, b) => a.start.localeCompare(b.start) || a.line.localeCompare(b.line));
  return out;
}

function fingerprint(list) {
  const text = list.map((l) => l.key).sort().join("\n");
  let h = 0x811c9dc5;
  for (const char of text) h = Math.imul(h ^ char.codePointAt(0), 0x01000193) >>> 0;
  return `${list.length}:${h.toString(36)}`;
}

async function watchSchedules(env) {
  const { results = [] } = await env.STATS.prepare(
    "SELECT DISTINCT grp FROM reminders WHERE changes = 1 AND grp != ''"
  ).all();
  const byTenant = new Map();
  for (const { grp } of results) {
    const slash = grp.indexOf("/");
    const tenant = slash > 0 ? grp.slice(0, slash) : DEFAULT_TENANT;
    if (!byTenant.has(tenant)) byTenant.set(tenant, []);
    byTenant.get(tenant).push(grp);
  }
  const tenants = await loadJson("tenants.json").catch(() => []);
  const days = Array.from({ length: WATCH_AHEAD }, (_, i) => iso(addDays(today(), i))).filter(
    (day) => new Date(`${day}T00:00:00Z`).getUTCDay() !== 0
  );
  await env.STATS.prepare("DELETE FROM plan_hash WHERE day < ?").bind(days[0] || iso(today())).run();
  for (const [tenantId, groups] of byTenant) {
    const tenant = tenants.find((t) => t.id === tenantId);
    if (!tenant) continue;
    let schedule;
    try {
      schedule = await loadJson(`${tenant.path ? `${tenant.path}/` : ""}schedule.json`);
    } catch {
      continue;
    }
    const pending = [];
    let changed = 0;
    for (const grp of groups) {
      const raw = tenantId === DEFAULT_TENANT ? grp : grp.slice(tenantId.length + 1);
      let groupChanged = false;
      for (const day of days) {
        const list = dayLessons(schedule, raw, day, tenantId);
        const hash = fingerprint(list);
        const old = await env.STATS.prepare("SELECT hash FROM plan_hash WHERE grp = ? AND day = ?").bind(grp, day).first();
        if (old?.hash === hash) continue;
        await env.STATS.prepare(
          "INSERT INTO plan_hash (grp, day, hash) VALUES (?, ?, ?) ON CONFLICT(grp, day) DO UPDATE SET hash = excluded.hash"
        )
          .bind(grp, day, hash)
          .run();
        // A previously cached out-of-term weekly pattern disappearing is
        // housekeeping. It must not generate an "all classes cancelled" push.
        if (!old || (!list.length && !weeklyAllowed(schedule, day))) continue;
        groupChanged = true;
        if (days.indexOf(day) < WATCH_TELL) pending.push({ grp, day, list });
      }
      changed += groupChanged ? 1 : 0;
    }
    if (!pending.length) continue;
    if (groups.length >= 4 && changed / groups.length > 0.5) {
      await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: env.OWNER_ID, text: `Сверка расписаний: у ${tenantId} изменились ${changed} из ${groups.length} групп разом — похоже на переразбор, уведомления не отправлял.` }).catch(() => {});
      continue;
    }
    for (const { grp, day, list } of pending) {
      const lines = list.slice(0, 8).map((l) => l.line);
      if (list.length > 8) lines.push(`…и ещё ${list.length - 8}`);
      const text = [
        `🗓 Расписание изменилось · ${groupTitle(grp)} · ${dateLabel(new Date(`${day}T00:00:00Z`))}`,
        lines.length ? `Теперь:\n${lines.join("\n")}` : "Теперь пар в этот день нет.",
      ].join("\n");
      await queueAlert(env, await alertRecipients(env, grp), text);
    }
  }
}

async function runAlerts(env) {
  await scanAlerts(env);
  const now = new Date(Date.now() + 3 * 3600000);
  const clock = `${String(now.getUTCHours()).padStart(2, "0")}:${String(now.getUTCMinutes()).padStart(2, "0")}`;
  if (WATCH_TIMES.has(clock)) await watchSchedules(env);
  await drainAlerts(env);
}

/** «09:05» → 545. */
function minutesOfDay(time) {
  const [h, m] = String(time).split(":").map(Number);
  return h * 60 + (m || 0);
}

/* ---------- Напоминания ---------- */

/**
 * Приложение присылает свой план на две недели: у каждого свои языки,
 * подгруппы и МФК, и восстановить их на стороне бота нельзя.
 */

/**
 * Синхронизация настроек между устройствами. Клиент шлёт свои настройки
 * с меткой времени; сервер хранит самую свежую версию и отдаёт её.
 */
const PREFS_MAX = 16000;
async function syncPrefs(env, body) {
  const user = await verifyInitData(body.initData || "", env.BOT_TOKEN);
  if (!user?.id) return { ok: false, error: "no user" };
  await env.STATS.prepare("CREATE TABLE IF NOT EXISTS user_prefs (tg_id INTEGER PRIMARY KEY, data TEXT NOT NULL, updated INTEGER NOT NULL)").run();
  const row = await env.STATS.prepare("SELECT data, updated FROM user_prefs WHERE tg_id = ?").bind(user.id).first();
  const set = body.set;
  if (set && typeof set.data === "object" && set.data && Number.isFinite(Number(set.updated))) {
    const updated = Math.min(Date.now() + 60000, Number(set.updated));
    const data = JSON.stringify(set.data);
    if (data.length > PREFS_MAX) return { ok: false, error: "too big" };
    if (!row || updated > Number(row.updated)) {
      await env.STATS.prepare(
        "INSERT INTO user_prefs (tg_id, data, updated) VALUES (?, ?, ?) ON CONFLICT(tg_id) DO UPDATE SET data = excluded.data, updated = excluded.updated"
      ).bind(user.id, data, updated).run();
      return { ok: true, updated, data: set.data };
    }
  }
  if (!row) return { ok: true, updated: 0, data: null };
  let data = null;
  try {
    data = JSON.parse(row.data);
  } catch {
    data = null;
  }
  return { ok: true, updated: Number(row.updated), data };
}

async function saveReminders(env, body) {
  const user = await verifyInitData(body.initData || "", env.BOT_TOKEN);
  if (!user?.id) return { ok: false, error: "no user" };

  const morning = body.morning ? 1 : 0;
  const before = Math.min(60, Math.max(0, Number(body.before) || 0));
  // План приходит в местном времени вуза: запоминаем, на сколько часов он
  // впереди Москвы, чтобы напоминать по его часам, а не по московским.
  const shift = await shiftOf(body.group);
  // «Пора выходить» перед первой парой: время дороги, до четырёх часов; 0 — выключено.
  const wake = Math.min(240, Math.max(0, Math.round(Number(body.wake) || 0)));
  // Уведомления об изменениях: старые версии приложения поля не шлют — включены.
  const changes = body.changes === false || body.changes === 0 ? 0 : 1;
  const grp = String(body.group || "");
  const config = env.STATS.prepare(
    `INSERT INTO reminders (tg_id, grp, morning, before, updated, shift, wake, changes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(tg_id) DO UPDATE SET grp = excluded.grp, morning = excluded.morning,
       before = excluded.before, updated = excluded.updated, shift = excluded.shift, wake = excluded.wake,
       changes = excluded.changes`
  )
    .bind(user.id, grp, morning, before, new Date().toISOString(), shift, wake, changes);

  const events = sessionRecords(body.session);
  const plan = Array.isArray(body.plan) ? body.plan.slice(0, 240) : [];
  const from = moscowNow(shift).day;
  const writes = [
    config,
    env.STATS.prepare("DELETE FROM reminder_plan WHERE tg_id = ?").bind(user.id),
  ];
  if (events) writes.push(await sessionWrite(env.STATS,user.id,grp,events));
  const byDay = new Map();
  for (const item of plan) {
    if (!item || typeof item.subject !== "string" || !item.subject.trim() ||
        !calendarDate(item.day) || item.day < from || !validTime(item.start)) continue;
    if (!byDay.has(item.day)) byDay.set(item.day, []);
    byDay.get(item.day).push(item);
  }
  const calendar = byDay.size ? await calendarFor(grp) : null;
  for (const [day, rows] of byDay) {
    // If the calendar source is temporarily unavailable, retain the plan for
    // the next tick. Dispatch always checks the current term independently.
    const active = calendar ? filterPlan(calendar, grp, day, rows, events || []) : rows;
    for (const item of active) {
      writes.push(env.STATS.prepare(
        `INSERT OR REPLACE INTO reminder_plan (tg_id, day, start, end, subject, room)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).bind(user.id, day, item.start, validTime(item.end) ? item.end : "",
        item.subject.slice(0, 120), String(item.room || "").slice(0, 60)));
    }
  }
  // Never pair a newly selected group with the old group's reminder plan.
  await env.STATS.batch(writes);
  const message={chat:{id:user.id},from:{id:user.id}};
  const pending=context(message);
  if(pending.pending && Array.isArray(body.session) && body.group && body.group!=="planner"){
    pending.pending=false;
    const answer=await datesReply(env.STATS,user.id,pending.dates,moscowNow).catch(()=>null);
    if(answer && !/Нужен свежий|выбери свою группу/.test(answer)){
      await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:user.id,text:answer+"\n\n— Помощник команды :Расписания"}).catch(()=>{});
    }
  }
  return { ok: true };
}

/**
 * Время, по которому живёт расписание: московское плюс сдвиг вуза в часах
 * (Оренбург — 2, Владивосток — 7). Воркер сам живёт по UTC.
 */
function moscowNow(shift = 0) {
  const now = new Date(Date.now() + (3 + shift) * 3600000);
  return {
    day: now.toISOString().slice(0, 10),
    minutes: now.getUTCHours() * 60 + now.getUTCMinutes(),
    hhmm: now.toISOString().slice(11, 16),
  };
}

// Один запуск воркера на бесплатном тарифе может сделать не больше 50
// обращений наружу. Раньше утреннее напоминание уходило всем разом, и после
// полусотни сообщений остальные просто не отправлялись — а окно было ровно
// в одну минуту, так что до них очередь уже не доходила. Теперь за запуск
// уходит не больше порции, остальные — в следующие минуты.
const REMIND_BATCH = OWN_SERVER ? 600 : 24;

// Утро — не одна минута, а окно: если в 7:30 не успели всем, дошлём до 8:30.
const MORNING_FROM = 7 * 60 + 30;
const MORNING_TO = 8 * 60 + 30;

// «Скоро пара» тоже с окном: крон бывает запаздывает на минуту-другую, и
// точное совпадение минут теряло напоминание целиком. Пишем, пока пара не
// началась, но не раньше чем за 3 минуты до срока.
const SOON_EARLY = 3;

const START_MINUTES = "(CAST(substr(p.start, 1, 2) AS INTEGER) * 60 + CAST(substr(p.start, 4, 2) AS INTEGER))";

/**
 * Сколько пар в блоке «с 9:00 до 12:15»: пара — полтора часа, перемена —
 * около пятнадцати минут. Сдвоенная пара приходит из приложения одной
 * записью, и без этого бот считал её за одну.
 */
function pairsIn(start, end) {
  const at = (time) => {
    const [h, m] = String(time || "").split(":").map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
  };
  const from = at(start);
  const to = at(end);
  if (from === null || to === null || to <= from) return 1;
  return Math.max(1, Math.round((to - from + 15) / 105));
}

function pairsWord(n) {
  const tens = n % 100;
  const ones = n % 10;
  if (tens >= 11 && tens <= 14) return "пар";
  if (ones === 1) return "пара";
  if (ones >= 2 && ones <= 4) return "пары";
  return "пар";
}

function minutesWord(n) {
  const tens = n % 100;
  const ones = n % 10;
  if (tens >= 11 && tens <= 14) return "минут";
  if (ones === 1) return "минуту";
  if (ones >= 2 && ones <= 4) return "минуты";
  return "минут";
}

/** Раз в минуту: кому пора написать про утро и про ближайшую пару. */
async function sendReminders(env) {
  if (!env.STATS) return;
  const now = moscowNow();
  // У каждого часового пояса своё «сейчас» — собираем по поясам.
  const { results: zones = [] } = await env.STATS.prepare("SELECT DISTINCT shift FROM reminders").all();
  const outgoing = await dueTasks(env,moscowNow,escape).catch(()=>{
    console.log("personal reminder check failed");
    return [];
  });
  for (const { shift } of zones) {
    if (outgoing.length >= REMIND_BATCH) break;
    outgoing.push(...(await dueReminders(env, moscowNow(shift), shift, REMIND_BATCH - outgoing.length)));
  }
  return deliverReminders(env, outgoing, now);
}

async function reminderSchedule(env, now, shift, morning, inspect=null) {
  // Select only IDs with an actual time window. Apply the send limit after
  // filtering the calendar, so stale records cannot starve the remaining IDs.
  const { results: people = [] } = inspect ? {results:[inspect]} : await env.STATS.prepare(
    `SELECT DISTINCT r.tg_id,r.grp,r.updated,r.before,r.wake,r.morning
     FROM reminder_plan p JOIN reminders r ON r.tg_id=p.tg_id
     WHERE p.day=?1 AND r.shift=?2 AND (
       (?3 AND r.morning=1 AND NOT EXISTS
         (SELECT 1 FROM reminder_sent s WHERE s.tg_id=p.tg_id AND s.key=?1||'|morning'))
       OR (${START_MINUTES}>?4 AND (
         (r.before>0 AND ${START_MINUTES}-r.before<=?4+?5 AND NOT EXISTS
           (SELECT 1 FROM reminder_sent s WHERE s.tg_id=p.tg_id AND s.key=?1||'|'||p.start))
         OR (r.wake>0 AND ${START_MINUTES}-r.wake<=?4 AND NOT EXISTS
           (SELECT 1 FROM reminder_sent s WHERE s.tg_id=p.tg_id AND s.key=?1||'|wake'))
       ))
     ) ORDER BY r.tg_id`
  ).bind(now.day, shift, Number(morning), now.minutes, SOON_EARLY).all();
  if (!people.length) return [];
  const { results: cancels = [] } = await env.STATS.prepare(
    "SELECT grp, slots, subject, subgroup, reason FROM cancels WHERE removed=0 AND day=?"
  ).bind(now.day).all();
  const result = [];
  for (let start=0; start<people.length; start+=300) {
    const batch=people.slice(start,start+300);
    const ids=batch.map(p=>p.tg_id);
    const placeholders=ids.map(()=>"?").join(",");
    const { results: rows=[] }=await env.STATS.prepare(
      `SELECT tg_id,day,start,end,subject,room FROM reminder_plan
       WHERE day=? AND tg_id IN (${placeholders}) ORDER BY tg_id,start,subject`
    ).bind(now.day,...ids).all();
    const { results: marks=[] }=await env.STATS.prepare(
      `SELECT tg_id,key FROM reminder_sent WHERE key LIKE ? AND tg_id IN (${placeholders})`
    ).bind(now.day+"|%",...ids).all();
    const { results: sessions=[] }=await env.STATS.prepare(
      `SELECT uid,grp,events FROM study_session WHERE uid IN (${placeholders})`
    ).bind(...ids).all().catch(()=>({results:[]}));
    const plans=new Map(), sent=new Set(marks.map(m=>m.tg_id+"/"+m.key));
    const byUser=new Map(sessions.map(s=>[s.uid,s]));
    for (const row of rows) {
      if (!plans.has(row.tg_id)) plans.set(row.tg_id,[]);
      plans.get(row.tg_id).push(row);
    }
    const calendars=new Map();
    for (const person of batch) {
      const {tg_id:id,grp}=person;
      if (!calendars.has(grp)) calendars.set(grp,await calendarFor(grp));
      const calendar=calendars.get(grp);
      const session=byUser.get(id);
      const events=session?.grp===grp ? readEvents(session.events,now.day) : [];
      const checked=filterPlan(calendar,grp,now.day,plans.get(id)||[],events);
      if (!checked.length) continue;
      const group=calendar?.groups.get(groupCode(grp));
      const course=group&&courseOf(group);
      const mine=cancels.filter(c=>c.grp===grp || c.grp==="*" || course && c.grp===course);
      const dropped=new Set(), blocks=new Map();
      for (const row of checked) {
        // Compare individual rows before combining simultaneous subjects.
        // Cancelling one elective must not cancel another at the same time.
        const cancel=mine.find(c=>{
          const starts=String(c.slots||"").split(",").map(Number).filter(Boolean).map(n=>calendar?.bells.get(n));
          return (!starts.length||starts.includes(row.start)) && (!c.subject||row.subject.includes(c.subject));
        });
        if (cancel) { dropped.add(cancel); continue; }
        if (!blocks.has(row.start)) blocks.set(row.start,{start:row.start,end:"",subjects:[],rooms:[],kind:row.kind});
        const block=blocks.get(row.start);
        block.subjects.push(titledLesson(row));
        if (row.end > block.end && validTime(row.end)) block.end=row.end;
        if (row.room && !block.rooms.includes(row.room)) block.rooms.push(row.room);
      }
      const lessons=[...blocks.values()];
      if (!lessons.length) continue;
      for (const lesson of lessons) {
        lesson.room=lesson.rooms.join(" / ");
        lesson.pairs=lesson.kind?1:pairsIn(lesson.start,lesson.end);
        lesson.at=minutesOfDay(lesson.start);
      }
      result.push({ ...person, lessons, cancelled:[...dropped],
        delivered:suffix=>sent.has(id+"/"+now.day+"|"+suffix) });
    }
  }
  return result;
}

async function dueReminders(env, now, shift, limit) {
  if (limit<=0) return [];
  const outgoing = [];
  const morning=now.minutes>=MORNING_FROM && now.minutes<MORNING_TO;
  const people=await reminderSchedule(env,now,shift,morning);
  const message=(person,suffix,at,text)=>({
    tg_id:person.tg_id,key:now.day+"|"+suffix,text,
    group:person.grp,updated:person.updated,shift,at
  });
  // One validated plan feeds all three reminders, including the "leave now" alarm.
  for (const person of people) {
    for (const row of person.lessons) {
      const left=row.at-now.minutes;
      if (!person.before || left<=0 || left>person.before+SOON_EARLY || person.delivered(row.start)) continue;
      outgoing.push(message(person,row.start,row.at,[
        `⏰ Через ${left} ${minutesWord(left)}: ${escape(row.subjects.join(" / "))}`,
        row.room ? `📍 ${escape(row.room)}` : "",
        row.pairs>1 ? `${row.pairs} ${pairsWord(row.pairs)} подряд: с ${row.start} до ${row.end}.`
          : `Начало в ${row.start}${row.end ? ", до "+row.end : ""}.`
      ].filter(Boolean).join("\n")));
    }
  }
  outgoing.sort((a,b)=>a.at-b.at);
  if (outgoing.length>=limit) return outgoing.slice(0,limit);

  for (const person of people) {
    const row=person.lessons[0], left=row.at-now.minutes;
    if (!person.wake || left<=0 || left>person.wake || person.delivered("wake")) continue;
    const span=[left>=60?Math.floor(left/60)+" ч":"",left%60?left%60+" мин":""].filter(Boolean).join(" ");
    outgoing.push(message(person,"wake",row.at,[
      `🚶 Пора выходить: ${row.kind?"начало":"первая пара"} в ${row.start}, через ${span}`,
      escape(row.subjects.join(" / ")),
      row.room ? `📍 ${escape(row.room)}` : "",
      person.lessons.length>1 ? `Всего сегодня занятий: ${person.lessons.length}.` : ""
    ].filter(Boolean).join("\n")));
    if (outgoing.length>=limit) return outgoing;
  }

  // Дедлайны группы на завтра — вечером накануне, тем, у кого включены
  // напоминания (любые) и выбрана эта группа.
  const dlRoom = limit - outgoing.length;
  if (dlRoom > 0 && now.minutes >= 18 * 60 && now.minutes < 22 * 60) {
    await ensureDeadlineEvery(env);
    const tomorrow = iso(addDays(new Date(`${now.day}T12:00:00Z`), 1));
    const { results: due = [] } = await env.STATS.prepare(
      `SELECT r.tg_id, d.id, d.title, d.subject, d.due FROM deadlines d
       JOIN reminders r ON r.grp = d.grp AND r.shift = ?1 AND (r.morning = 1 OR r.before > 0 OR r.wake > 0 OR r.changes = 1)
       WHERE (substr(d.due, 1, 10) = ?2
              OR (d.every = 'week' AND substr(d.due, 1, 10) < ?2 AND strftime('%w', substr(d.due, 1, 10)) = strftime('%w', ?2)))
         AND NOT EXISTS (SELECT 1 FROM reminder_sent s WHERE s.tg_id = r.tg_id AND s.key = ?3 || d.id)
       LIMIT ?4`
    )
      .bind(shift, tomorrow, `${now.day}|dl|`, dlRoom)
      .all();
    for (const row of due) {
      const time = row.due.length > 10 ? ` до ${row.due.slice(11)}` : "";
      outgoing.push({
        tg_id: row.tg_id,
        key: `${now.day}|dl|${row.id}`,
        text: [`📌 Завтра${time} срок: ${escape(row.title)}`, row.subject ? escape(row.subject) : ""].filter(Boolean).join("\n"),
      });
    }
  }

  if (morning) {
    for (const person of people) {
      if (outgoing.length>=limit) break;
      if (!person.morning || person.delivered("morning")) continue;
      const {tg_id:id,grp,lessons,cancelled}=person;
      const total=lessons.reduce((sum,l)=>sum+l.pairs,0);
      const lines=[];
      const extras=ALERTS_LIVE || String(id)===String(env.OWNER_ID);
      lessons.forEach((l,i)=>{
        const prev=lessons[i-1];
        if (extras && prev?.end) {
          const gap=minutesOfDay(l.start)-minutesOfDay(prev.end);
          if (gap>=80) lines.push(`☕ окно ${prev.end}–${l.start}`);
          else if (gap>=40) lines.push(`🍽 обед ${prev.end}–${l.start}`);
        }
        lines.push(l.start+(l.end?"–"+l.end:"")+" · "+escape(l.subjects.join(" / "))+
          (l.pairs>1?` (${l.pairs} ${pairsWord(l.pairs)} подряд)`:"")+
          (l.room?"\n      📍 "+escape(l.room):""));
      });
      const cancelLines=extras?cancelled.map(c=>{
        const slots=c.slots?c.slots.split(",").map(Number):[];
        const what=c.subject?" — "+escape(c.subject)+(c.subgroup?" (подгруппа "+c.subgroup+")":""):"";
        return "❌ отменено: "+slotsLabel(slots)+what+(c.reason?" · "+escape(c.reason):"");
      }):[];
      const header=lessons.some(l=>l.kind)?"☀️ Сегодня · расписание на день":
        (total===1?"☀️ Сегодня одна пара":"☀️ Сегодня пар: "+total);
      const end=lessons.at(-1).end;
      outgoing.push(message(person,"morning",null,[
        header,"",...lines,...(cancelLines.length?["",...cancelLines]:[]),"",
        "Начало в "+lessons[0].start+(end?", конец в "+end:"")+".",
        ...await morningNotes(env.STATS,id,grp,now.day,lessons,escape).catch(()=>[]),
      ].join("\n")));
    }
  }

  return outgoing;
}

async function deliverReminders(env, outgoing, now) {
  // Отправляем по одному. Отметку ставим и когда Telegram отказал (человек
  // заблокировал бота) — долбиться в него каждую минуту не надо. А если
  // упала сама отправка (кончился лимит обращений), дальше не шлём: эти
  // люди останутся без отметки и получат своё в следующую минуту.
  // Одно сообщение не ушло и после повторов — пропускаем его (без отметки,
  // уйдёт в следующую минуту) и шлём остальным. Останавливаемся, только
  // если подряд не ушли три: значит, связи нет совсем.
  // Отметку ставим ДО отправки: на своём сервере минутная задача не ждёт
  // прошлую, и пока одна ещё рассылает утренние сводки, следующая видела
  // тех же людей «неотправленными» и слала им ту же сводку раз за разом.
  // Кто первым занял отметку, тот и шлёт; не ушло — отметку снимаем.
  const sent = [];
  let failedInRow = 0;
  for (const item of outgoing) {
    // The queue can outlive a profile edit or the start of the class.
    // Claim and check the exact plan revision in the same SQL statement.
    if (item.group !== undefined) {
      const local = moscowNow(item.shift);
      if (!item.key.startsWith(local.day + "|") ||
          (item.at != null && local.minutes >= item.at) ||
          (item.key.endsWith("|morning") && local.minutes >= MORNING_TO)) continue;
    }
    const guard = item.task ? taskClaim(env,item,moscowNow) : item.group !== undefined
      ? env.STATS.prepare("INSERT OR IGNORE INTO reminder_sent (tg_id, key) SELECT tg_id, ? FROM reminders WHERE tg_id=? AND grp=? AND updated=?")
          .bind(item.key, item.tg_id, item.group, item.updated)
      : env.STATS.prepare("INSERT OR IGNORE INTO reminder_sent (tg_id, key) VALUES (?, ?)").bind(item.tg_id,item.key);
    if(!guard)continue;
    const claim = await guard.run().catch(() => null);
    if (!claim?.meta?.changes) continue;
    try {
      const response = await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: item.tg_id,
        text: item.text,
        parse_mode: "HTML",
      });
      const delivery = await response.json().catch(() => null);
      if (!response.ok || !delivery?.ok) {
        const code = delivery?.error_code || response.status;
        if (code===403 || code===400) {
          // A permanent refusal is neither a delivery nor a network outage.
          failedInRow=0;
          continue;
        }
        throw new Error("Telegram reminder HTTP " + code);
      }
      sent.push(item);
      failedInRow = 0;
    } catch (error) {
      // Человек заблокировал бота — отметка остаётся (слать снова незачем).
      // Сбой связи — снимаем, сообщение уйдёт в следующую минуту.
      if (!/403|blocked|deactivated|chat not found/i.test(String(error?.message || error))) {
        await env.STATS.prepare("DELETE FROM reminder_sent WHERE tg_id = ? AND key = ?").bind(item.tg_id, item.key).run().catch(() => {});
      }
      failedInRow += 1;
      console.log("reminder failed", String(error?.message || error));
      if (failedInRow >= 3) {
        console.log("reminder stopped: no connection");
        break;
      }
    }
  }

  if (outgoing.length) console.log(`reminders: sent ${sent.length} of ${outgoing.length}`);

  // Старые отметки не нужны: чистим раз в сутки, в начале утреннего окна.
  // Вчерашние оставляем: к западу от Москвы вчера ещё может длиться.
  if (now.minutes === MORNING_FROM) {
    const yesterday = new Date(Date.now() + 3 * 3600000 - 86400000).toISOString().slice(0, 10);
    await env.STATS.prepare("DELETE FROM reminder_sent WHERE key < ?").bind(yesterday).run();
    await env.STATS.prepare("DELETE FROM reminder_plan WHERE day < ?").bind(yesterday).run();
  }
  return sent.length;
}

/* ---------- Важные пары ---------- */

const IMPORTANT_HELP = [
  "<b>Важные пары</b> — красная полоса и метка «важно» у всех студентов.",
  "",
  "/important Ильин — все пары преподавателя (по фамилии)",
  "/important предмет Теория международных отношений — все пары предмета",
  "/unimportant Ильин — снять",
  "/important — список",
].join("\n");

/** Весь список — он короткий и один на всех, приложение сверяет само. */
async function importantList(env) {
  if (!env.STATS) return [];
  const { results = [] } = await env.STATS.prepare(
    "SELECT kind, value FROM important ORDER BY created LIMIT 50"
  ).all();
  return results;
}

async function importantCommand(env, text) {
  const body = String(text).replace(/^\/(un)?important(@\w+)?/, "").trim();
  const remove = text.startsWith("/unimportant");
  if (!body) {
    const list = await importantList(env);
    const lines = list.map((row) => `• ${row.kind === "subject" ? "предмет" : "преподаватель"}: ${escape(row.value)}`);
    return [IMPORTANT_HELP, "", lines.length ? lines.join("\n") : "Пока ничего не помечено."].join("\n");
  }
  // «предмет …» — точное название, как в расписании; иначе — фамилия.
  const subject = body.match(/^предмет\s+(.+)$/i);
  const kind = subject ? "subject" : "teacher";
  const value = (subject ? subject[1] : body.split(/\s+/)[0]).trim().slice(0, 120);
  if (remove) {
    const result = await env.STATS.prepare("DELETE FROM important WHERE value = ? COLLATE NOCASE")
      .bind(value)
      .run();
    return result.meta?.changes ? `Снято: ${escape(value)}.` : `«${escape(value)}» не был помечен.`;
  }
  await env.STATS.prepare(
    `INSERT INTO important (kind, value, created) VALUES (?, ?, ?)
     ON CONFLICT(value) DO UPDATE SET kind = excluded.kind`
  )
    .bind(kind, value, new Date().toISOString())
    .run();
  return `🔴 Помечено как важное — ${kind === "subject" ? "предмет" : "преподаватель"}: ${escape(value)}.\nСтуденты увидят при следующем открытии расписания.`;
}

/* ---------- Темы оформления ---------- */

const THEME_NAMES = {
  гламур: "glam",
  glam: "glam",
  брутал: "brutal",
  brutal: "brutal",
  чемпион: "champion",
  champion: "champion",
  волонтёр: "volunteer",
  волонтер: "volunteer",
  зелёная: "volunteer",
  зеленая: "volunteer",
  volunteer: "volunteer",
  цска: "cska",
  cska: "cska",
  нокия: "nokia",
  нокиа: "nokia",
  nokia: "nokia",
  "8бит": "nokia",
  "8bit": "nokia",
  "океан": "ocean",
  ocean: "ocean",
  "голубая": "ocean",
  "закат": "sunset",
  sunset: "sunset",
  "оранжевая": "sunset",
  "мята": "mint",
  mint: "mint",
  "бирюзовая": "mint",
  "лаванда": "lavender",
  lavender: "lavender",
  "фиолетовая": "lavender",
  "графит": "graphite",
  graphite: "graphite",
  "серая": "graphite",
  "вишня": "cherry",
  cherry: "cherry",
  "красная": "cherry",
  "именинник": "birthday",
  "именинница": "birthday",
  "др": "birthday",
  birthday: "birthday",
  "магнат": "magnate",
  magnate: "magnate",
  "трамп": "trump",
  "trump": "trump",
  "америка": "trump",
  "путин": "putin",
  "putin": "putin",
  "россия": "putin",
  "хеллоуин": "halloween",
  "тыква": "halloween",
  halloween: "halloween",
  "дьявол": "devil",
  "прада": "devil",
  "devil": "devil",
  "prada": "devil",
  "чёрно-красная": "devil",
  "черно-красная": "devil",
  "мгу": "msu",
  "msu": "msu",
  "высотка": "msu",
};

const THEME_HELP = [
  "<b>Темы оформления</b> — выдаёт только владелец, сам человек их не включает.",
  "",
  "/theme @ivanov гламур — розовые акценты",
  "/theme @ivanov брутал — чёрный с золотом",
  "/theme @ivanov чемпион — золото и корона, приз победителю кликера",
  "/theme @ivanov волонтёр — зелёная, тем, кто распространяет расписание; её человек может сам выключить в настройках",
  "/theme @ivanov цска — красно-синяя, для болельщиков",
  "/theme @ivanov нокия — 8-битная, как экран Nokia 3310",
  "/theme @ivanov океан — голубая",
  "/theme @ivanov закат — оранжево-розовая",
  "/theme @ivanov мята — бирюзовая",
  "/theme @ivanov лаванда — фиолетовая",
  "/theme @ivanov графит — строгая серая",
  "/theme @ivanov вишня — тёмно-красная",
  "/theme @ivanov дьявол — чёрная с красным, как с подиума",
  "/theme @ivanov мгу — синяя с золотом и силуэтом Главного здания",
  "/theme @ivanov трамп — красно-сине-золотая, звёзды и флаг США",
  "/theme @ivanov путин — триколор, флаг России и медведь",
  "/theme вуз:мгу мгу — всем, у кого выбран факультет МГУ",
  "/theme @ivanov снять — вернуть обычный вид",
  "/theme 311гэу гламур — всей группе, можно и курс («3курс», «все»)",
  "/themes — кому что выдано",
  "/winter off — вернуть всем личные темы; /winter on — включить новогоднюю",
].join("\n");

/* ---------- Поделиться расписанием ---------- */

// Настройки (вуз, группа, языки, МФК) не влезают в ссылку Telegram: там
// 64 знака. Поэтому храним их у себя под коротким кодом, а в ссылке — код.
const SHARE_PER_USER = 20;
const SHARE_PREFS_MAX = 3000;

function shareCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return [...bytes].map((b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
}

async function shareSave(env, body) {
  const user = await verifyInitData(body.initData || "", env.BOT_TOKEN);
  if (!user?.id) return { ok: false, error: "no user" };
  if (!body.prefs || typeof body.prefs !== "object" || Array.isArray(body.prefs)) return { ok: false, error: "no prefs" };
  const prefs = JSON.stringify(body.prefs);
  if (prefs.length > SHARE_PREFS_MAX) return { ok: false, error: "too big" };
  const name = String(body.name || "").replace(/\s+/g, " ").trim().slice(0, 24);
  const code = shareCode();
  await env.STATS.batch([
    env.STATS.prepare("INSERT INTO shares (code, owner, name, prefs, created) VALUES (?, ?, ?, ?, ?)").bind(
      code,
      user.id,
      name,
      prefs,
      new Date().toISOString()
    ),
    // У человека остаются последние ссылки: старые перестают работать.
    env.STATS.prepare(
      `DELETE FROM shares WHERE owner = ?1 AND code NOT IN
         (SELECT code FROM shares WHERE owner = ?1 ORDER BY created DESC LIMIT ?2)`
    ).bind(user.id, SHARE_PER_USER),
  ]);
  return { ok: true, code };
}

/* ---------- Приглашение группы ---------- */

// Ссылка на расписание группы целиком: открыл — и приложение сразу настроено
// на эту группу. Код зависит только от факультета и группы, поэтому у всей
// группы одна и та же ссылка, а записей в базе столько же, сколько групп.
async function inviteCode(tenantId, group) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${tenantId}|${group}`)));
  return [...digest.slice(0, 8)].map((b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
}

async function inviteSave(env, body) {
  const tenantId = String(body.tenant || "").slice(0, 60);
  const group = String(body.group || "").slice(0, 160);
  if (!tenantId || !group) return { ok: false, error: "no group" };
  const tenants = await loadTenants().catch(() => []);
  if (tenants.length && !tenants.some((t) => t.id === tenantId)) return { ok: false, error: "no tenant" };
  const name = String(body.name || "").replace(/\s+/g, " ").trim().slice(0, 40);
  const code = await inviteCode(tenantId, group);
  await env.STATS.prepare("INSERT OR IGNORE INTO shares (code, owner, name, prefs, created) VALUES (?, 0, ?, ?, ?)")
    .bind(code, name, JSON.stringify({ tenant: tenantId, group }), new Date().toISOString())
    .run();
  return { ok: true, code };
}

async function shareLoad(env, code) {
  if (!/^[a-z0-9]{8}$/.test(code || "")) return { ok: false, error: "bad code" };
  const row = await env.STATS.prepare("SELECT name, prefs FROM shares WHERE code = ?").bind(code).first();
  if (!row) return { ok: false, error: "not found" };
  let prefs = null;
  try {
    prefs = JSON.parse(row.prefs);
  } catch {
    return { ok: false, error: "broken" };
  }
  return { ok: true, name: row.name, prefs };
}

/* ---------- Реклама и рост ---------- */

const ADS_HELP = [
    "<b>Рекламные метки</b> — чтобы видеть, откуда приходят люди.",
    "",
    "Ссылка для размещения: <code>https://t.me/FGPshedulebot?start=ad_МЕТКА</code>",
    "Метка — латиница, цифры, «_» и «-», до 40 знаков: <code>ad_mgimo_chat1</code>.",
    "",
    "/ads — сколько пришло по каждой метке",
    "/faculties — сколько людей на каждом факультете",
].join("\n");

/** Сколько людей пришло по каждой метке и сколько из них открыли расписание. */
async function adsReport(env) {
  const { results = [] } = await env.STATS.prepare(
    `SELECT s.label, COUNT(*) AS came,
            SUM(CASE WHEN p.tg_id IS NOT NULL THEN 1 ELSE 0 END) AS opened,
            SUM(CASE WHEN s.created >= ?1 THEN 1 ELSE 0 END) AS week,
            MIN(s.created) AS first
     FROM sources s LEFT JOIN (SELECT DISTINCT tg_id FROM people WHERE tg_id IS NOT NULL) p ON p.tg_id = s.tg_id
     GROUP BY s.label ORDER BY came DESC LIMIT 60`
  )
    .bind(new Date(Date.now() - 7 * 86400000).toISOString())
    .all();
  if (!results.length) return [ADS_HELP, "", "По меткам пока никто не приходил."].join("\n");
  const lines = results.map(
    (r) =>
      `<code>${escape(r.label)}</code> — пришло ${r.came}, открыли расписание ${r.opened}` +
      (r.week ? `, за неделю +${r.week}` : "") +
      ` · с ${String(r.first).slice(0, 10)}`
  );
  return ["<b>Рекламные метки</b>", "", ...lines, "", "«Пришло» — нажали «Запустить» по ссылке; «открыли» — после этого зашли в расписание."].join("\n");
}

/** Люди по факультетам: всего, новых и активных за неделю. */
async function facultiesReport(env) {
  const since = new Date(Date.now() - 7 * 86400000).toISOString();
  const { results = [] } = await env.STATS.prepare(
    `SELECT CASE WHEN grp LIKE 'преп:%' THEN '~teachers'
                 WHEN instr(grp, '/') > 0 THEN substr(grp, 1, instr(grp, '/') - 1)
                 ELSE 'msu-fgp' END AS tenant,
            COUNT(*) AS total,
            SUM(CASE WHEN first >= ?1 THEN 1 ELSE 0 END) AS fresh,
            SUM(CASE WHEN last >= ?1 THEN 1 ELSE 0 END) AS active
     FROM people WHERE grp IS NOT NULL AND grp != '' GROUP BY tenant ORDER BY total DESC`
  )
    .bind(since)
    .all();
  const tenants = await loadTenants().catch(() => []);
  const title = (id) => {
    if (id === "~teachers") return "Преподаватели (все вузы)";
    const t = tenants.find((x) => x.id === id);
    return t ? `${t.university} · ${t.short || t.faculty}` : id;
  };
  const sum = (key) => results.reduce((n, r) => n + (r[key] || 0), 0);
  const seen = new Set(results.map((r) => r.tenant));
  const empty = tenants.filter((t) => !seen.has(t.id)).map((t) => `${t.university} · ${t.short || t.faculty}`);
  return [
    "<b>Люди по факультетам</b>",
    `Всего ${sum("total")} · новых за неделю ${sum("fresh")} · заходили за неделю ${sum("active")}`,
    "",
    ...results.map((r) => `${escape(title(r.tenant))} — ${r.total}` + (r.fresh ? ` (+${r.fresh})` : "") + ` · активных ${r.active}`),
    ...(empty.length ? ["", `<i>Пока никого: ${escape(empty.join("; "))}</i>`] : []),
    "",
    "В скобках — новые за 7 дней. Считается по последней выбранной группе.",
  ].join("\n");
}

/* ---------- Заходы одного человека ---------- */

const VISITS_HELP = "Кого смотреть? <code>/visits @username</code> или <code>/visits 123456789</code>";

/** «13.10 в 14:05» по московскому времени и сколько это назад. */
function whenMsk(iso) {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "—";
  const msk = new Date(at.getTime() + 3 * 3600000);
  const two = (n) => String(n).padStart(2, "0");
  const ago = Math.max(0, Date.now() - at.getTime());
  const days = Math.floor(ago / 86400000);
  const since = days >= 1 ? `${days} дн. назад` : ago >= 3600000 ? `${Math.floor(ago / 3600000)} ч назад` : `${Math.max(1, Math.floor(ago / 60000))} мин назад`;
  return `${two(msk.getUTCDate())}.${two(msk.getUTCMonth() + 1)} в ${two(msk.getUTCHours())}:${two(msk.getUTCMinutes())} (${since})`;
}

/** Группа так, как её видит человек: «МГУ · ВМК · 107». */
async function groupLabel(grp) {
  if (!grp) return "группа не выбрана";
  if (grp.startsWith("преп:")) return `преподаватель ${grp.slice(5)}`;
  const slash = grp.indexOf("/");
  const tenantId = slash > 0 ? grp.slice(0, slash) : "msu-fgp";
  const name = slash > 0 ? grp.slice(slash + 1) : grp;
  const tenant = (await loadTenants().catch(() => [])).find((t) => t.id === tenantId);
  return tenant ? `${tenant.university} · ${tenant.short || tenant.faculty} · ${name}` : grp;
}

/** /visits — что известно о заходах одного человека. Только владельцу. */
async function reminderPreview(env,id,plain=false){
  const db=env.STATS;
  const r=await db.prepare("SELECT * FROM reminders WHERE tg_id=?").bind(id).first();
  if(!r)return "Нет подписки на напоминания о парах.";
  const now=moscowNow(r.shift),zone=3+r.shift;
  const label=plain?String:escape;
  const lines=[plain?"Уведомления о занятиях":"<b>Уведомления о занятиях</b>",label(r.grp||"Группа не выбрана")+" · UTC"+(zone>=0?"+":"")+zone+" · "+now.hhmm,
    "Утром "+(r.morning?"07:30":"выкл")+" · До пары "+(r.before?r.before+" мин":"выкл")+" · Выход "+(r.wake?r.wake+" мин":"выкл")];
  for(const offset of [0,1]){
    const day=new Date(Date.parse(now.day)+offset*86400000).toISOString().slice(0,10);
    const [p]=await reminderSchedule(env,{...now,day},r.shift,false,r);
    const prefix=offset?"Завтра":"Сегодня";
    const marks=await db.prepare("SELECT key FROM reminder_sent WHERE tg_id=? AND key LIKE ?").bind(id,day+"|%").all();
    const logged=marks.results.map(x=>x.key.split("|")[1]).filter(x=>/^(morning|wake|\d\d:\d\d)$/.test(x));
    if(logged.length)lines.push("Отмечено в журнале · "+logged.map(x=>({morning:"утро",wake:"выход"}[x]||x)).join(", "));
    if(!p){
      const row=await db.prepare("SELECT count(*) n FROM reminder_plan WHERE tg_id=? AND day=?").bind(id,day).first();
      lines.push(prefix+" · "+(row.n?"занятия исключены календарём или отменами":"нет занятий в сохранённом плане"));
      continue;
    }
    const upcoming=[];
    const add=(minute,key,name)=>{
      if(!p.delivered(key)&&minute>=(offset?0:now.minutes)&&minute<1440)
        upcoming.push(new Date(minute*60000).toISOString().slice(11,16)+" "+name);
    };
    if(r.morning)add(MORNING_FROM,"morning","утро");
    if(r.wake)add(p.lessons[0].at-r.wake,"wake","выход");
    if(r.before)for(const lesson of p.lessons)add(lesson.at-r.before,lesson.start,"к "+lesson.start);
    lines.push(prefix+" · "+p.lessons[0].start+" "+label(p.lessons[0].subjects.join(", ").slice(0,85)), "План · "+(upcoming.sort().join(", ")||"нет оставшихся напоминаний"));
  }
  return lines.join("\n");
}
async function visitsReport(env, who) {
  if (!who) return VISITS_HELP;
  const person = await findPerson(env, who);
  if (!person?.tg_id) {
    return `Не нашёл «${escape(who)}». Человек должен хоть раз открыть расписание или написать боту.`;
  }
  const id = person.tg_id;
  const { results: rows = [] } = await env.STATS.prepare(
    "SELECT first, last, grp, name, username FROM people WHERE tg_id = ? ORDER BY last DESC"
  ).bind(id).all();
  const known = rows[0] || {};
  const name = known.name || person.name || "";
  const nick = known.username || person.username || "";
  const lines = [
    sender({name, username:nick, id}, {code:true}),
    await reminderPreview(env,id).catch(()=>"Диагностика уведомлений временно недоступна."),
  ];
  if (!rows.length) {
    lines.push("", "Расписание не открывал — только писал боту.");
    return lines.join("\n");
  }
  lines.push("", `Группа: ${escape(await groupLabel(known.grp || ""))}`);
  const first = rows.reduce((min, r) => (r.first < min ? r.first : min), rows[0].first);
  lines.push(`Первый заход: ${whenMsk(first)}`, `Последний заход: ${whenMsk(known.last)}`);

  const source = await env.STATS.prepare("SELECT label FROM sources WHERE tg_id = ? LIMIT 1").bind(id).first().catch(() => null);
  if (source?.label) lines.push(`Пришёл по метке: <code>${escape(source.label)}</code>`);
  const theme = await env.STATS.prepare("SELECT theme FROM themes WHERE target = ?").bind(`user:${id}`).first();
  if (theme?.theme) lines.push(`Тема: ${escape(theme.theme)}`);
  const starosta = await env.STATS.prepare("SELECT grp FROM starostas WHERE tg_id = ? LIMIT 1").bind(id).first().catch(() => null);
  if (starosta?.grp) lines.push(`Староста: ${escape(await groupLabel(starosta.grp))}`);
  // Журнал за последние 30 дней: по дням, со временем каждого захода.
  const { results: log = [] } = await env.STATS.prepare(
    "SELECT at FROM visits WHERE tg_id = ? AND at >= ? ORDER BY at DESC LIMIT 200"
  ).bind(id, new Date(Date.now() - VISITS_KEEP_DAYS * 86400000).toISOString()).all();
  if (log.length) {
    const days = new Map();
    for (const row of log) {
      const msk = new Date(new Date(row.at).getTime() + 3 * 3600000);
      const two = (n) => String(n).padStart(2, "0");
      const day = `${two(msk.getUTCDate())}.${two(msk.getUTCMonth() + 1)}`;
      if (!days.has(day)) days.set(day, []);
      days.get(day).push(`${two(msk.getUTCHours())}:${two(msk.getUTCMinutes())}`);
    }
    lines.push("", `<b>Заходы за ${VISITS_KEEP_DAYS} дней</b> — ${log.length}, дней с заходами — ${days.size}`);
    for (const [day, times] of [...days].slice(0, 30)) lines.push(`${day}: ${times.reverse().join(", ")}`);
  } else {
    lines.push("", `Журнал заходов пуст: он ведётся с 13 октября 2026 года и хранит ${VISITS_KEEP_DAYS} дней.`);
  }
  return lines.join("\n");
}

/* ---------- Удаление своих данных ---------- */

const FORGET_HELP = [
  "<b>Удаление данных</b>",
  "",
  "Бот хранит о вас: имя и ник из Telegram, группу, время заходов за последние 30 дней, настройки напоминаний, места в очередях, комментарии, попытки в играх.",
  "",
  "Чтобы стереть всё это, отправьте: <code>/forget да</code>",
  "Расписание после этого продолжит открываться — данные появятся снова, только если вы снова им воспользуетесь.",
].join("\n");

/**
 * Стирает всё, что бот знает о человеке. Блокировки не трогаем: иначе
 * забаненный снимал бы бан одной командой. Домашка, которую он вносил как
 * староста, остаётся группе — обезличенной.
 */
async function forgetUser(env, userId) {
  const id = Number(userId);
  await ensureAlerts(env.STATS);
  planner.forgetProposals(id);
  const uid = toHex(await hmac(env.STATS_SALT || "salt", String(id))).slice(0, 32);
  const run = (sql, ...args) => env.STATS.prepare(sql).bind(...args);
  const results = await env.STATS.batch([
    run("DELETE FROM people WHERE tg_id = ? OR uid = ?", id, uid),
    run("DELETE FROM visits WHERE tg_id = ?", id),
    run("DELETE FROM users WHERE id = ?", id),
    run("DELETE FROM outbox WHERE chat_id = ?", id),
    run("DELETE FROM reminders WHERE tg_id = ?", id),
    run("DELETE FROM reminder_plan WHERE tg_id = ?", id),
    run("DELETE FROM reminder_sent WHERE tg_id = ?", id),
    run("DELETE FROM bot_events WHERE uid = ?", id),
    run("DELETE FROM bot_task_settings WHERE uid = ?", id),
    run("DELETE FROM queue_spots WHERE tg_id = ?", id),
    run("DELETE FROM comments WHERE tg_id = ?", id),
    run("DELETE FROM comment_reports WHERE tg_id = ?", id),
    // Подслушка: посты и ответы убираются и обезличиваются, лайки и жалобы стираются.
    run("UPDATE forum_posts SET tg_id = 0, name = '', username = NULL, text = '', hidden = 2 WHERE tg_id = ?", id),
    run("UPDATE forum_replies SET tg_id = 0, name = '', username = NULL, text = '', hidden = 2 WHERE tg_id = ?", id),
    run("DELETE FROM forum_likes WHERE tg_id = ?", id),
    run("DELETE FROM forum_reply_likes WHERE tg_id = ?", id),
    run("DELETE FROM forum_prefs WHERE tg_id = ?", id),
    run("DELETE FROM forum_roles WHERE tg_id = ?", id),
    run("DELETE FROM forum_reports WHERE tg_id = ?", id),
    run("DELETE FROM forum_trusted WHERE tg_id = ?", id),
    run("DELETE FROM clicker WHERE user_id = ?", id),
    run("DELETE FROM shares WHERE owner = ?", id),
    run("DELETE FROM sources WHERE tg_id = ?", id),
    run("DELETE FROM word_guesses WHERE user_id = ?", id),
    run("UPDATE word_wins SET name = '', user_id = 0 WHERE user_id = ?", id),
    run("DELETE FROM starostas WHERE tg_id = ?", id),
    run("DELETE FROM starosta_requests WHERE tg_id = ?", id),
    run("DELETE FROM themes WHERE target = ?", `user:${id}`),
    run("DELETE FROM greetings WHERE target = ?", `user:${id}`),
    run("DELETE FROM notices WHERE grp = ?", `user:${id}`),
    run("UPDATE homework SET author = 0 WHERE author = ?", id),
    run("DELETE FROM poll_votes WHERE tg_id = ?", id),
    run("UPDATE polls SET author = 0 WHERE author = ?", id),
    run("UPDATE deadlines SET author = 0 WHERE author = ?", id),
    run("UPDATE queues SET author = 0 WHERE author = ?", id),
  ]);
  return results.reduce((sum, r) => sum + (r.meta?.changes || 0), 0);
}

/* ---------- Приветствие на заставке ---------- */

const HELLO_MAX = 120;
const HELLO_HELP = [
  "<b>Приветствие на заставке</b> — надпись, которую человек видит при открытии расписания.",
  "",
  "/hello @ivanov Удачи на коллоквиуме! — одному человеку",
  "/hello 311гэу С днём группы! — группе, можно курс («3курс») и «все»",
  "/hello @ivanov снять — вернуть обычное приветствие",
  "/hellos — кому что написано",
  "",
  "«{имя}» в тексте заменится на имя из Telegram. Личная надпись важнее групповой. Человек увидит её со следующего открытия.",
].join("\n");

/** Надпись для человека: личная важнее групповой, та — курсовой и общей. */
async function helloFor(env, userId, group) {
  if (!env.STATS) return "";
  const row = await env.STATS.prepare(
    `SELECT text FROM greetings WHERE target IN (?, ?, ?, ?, '*') AND (until = '' OR until > ?)
     ORDER BY CASE target WHEN ? THEN -1 WHEN ? THEN 0 WHEN ? THEN 1 WHEN ? THEN 2 ELSE 3 END LIMIT 1`
  )
    .bind(
      `user:${userId || 0}:day`,
      `user:${userId || 0}`,
      group?.id || "—",
      courseOf(group || {}),
      new Date().toISOString(),
      `user:${userId || 0}:day`,
      `user:${userId || 0}`,
      group?.id || "—",
      courseOf(group || {})
    )
    .first();
  return row?.text || "";
}

async function helloCommand(env, text) {
  const rest = glueCourse(String(text).replace(/^\/hello(@\w+)?/, "").trim());
  const [target = "", ...words] = rest.split(/\s+/).filter(Boolean);
  const body = words.join(" ").trim();
  if (!target || !body) return HELLO_HELP;
  const off = ["снять", "убрать", "off", "нет"].includes(body.toLowerCase());
  if (!off && body.length > HELLO_MAX) return `Слишком длинно: ${body.length} знаков, а на заставку влезает ${HELLO_MAX}.`;

  const resolved = await resolveTargets(target, env);
  if (resolved.error) return resolved.error;
  const now = new Date().toISOString();
  await env.STATS.batch(
    resolved.ids.map((id) =>
      off
        ? env.STATS.prepare("DELETE FROM greetings WHERE target = ?").bind(id)
        : env.STATS.prepare(
            `INSERT INTO greetings (target, text, created) VALUES (?, ?, ?)
             ON CONFLICT(target) DO UPDATE SET text = excluded.text, created = excluded.created`
          ).bind(id, body, now)
    )
  );
  const who = resolved.ids.map((id) => targetLabel(id)).join(", ");
  return off ? `Приветствие снято: ${escape(who)}.` : `Приветствие для ${escape(who)}:\n«${escape(body)}»`;
}

async function hellosList(env) {
  const { results = [] } = await env.STATS.prepare(
    "SELECT target, text FROM greetings ORDER BY created DESC LIMIT 60"
  ).all();
  if (!results.length) return `${HELLO_HELP}\n\nПока никому ничего не написано.`;
  const lines = results.map((row) => `• ${escape(targetLabel(row.target))} — «${escape(row.text)}»`);
  return [HELLO_HELP, "", ...lines].join("\n");
}

/** Тема человека: личная важнее групповой. */
async function themeFor(env, userId, group) {
  if (!env.STATS) return "";
  // Вуз группы: у ФГП в id нет факультета, у остальных — «факультет/группа».
  const tenantId = group?.id?.includes("/") ? group.id.split("/")[0] : "msu-fgp";
  const tenants = await loadTenants().catch(() => []);
  const university = tenants.find((t) => t.id === tenantId)?.university;
  const uni = university ? `uni:${normalize(university)}` : "—";
  const row = await env.STATS.prepare(
    // «user:ID:day» — тема на один день (день рождения) поверх постоянной:
    // кончился срок — снова видна прежняя, её не надо восстанавливать.
    `SELECT theme FROM themes WHERE target IN (?, ?, ?, ?, ?, '*') AND (until = '' OR until > ?)
     ORDER BY CASE target WHEN ? THEN -1 WHEN ? THEN 0 WHEN ? THEN 1 WHEN ? THEN 2 WHEN ? THEN 3 ELSE 4 END LIMIT 1`
  )
    .bind(
      `user:${userId || 0}:day`,
      `user:${userId || 0}`,
      group?.id || "—",
      courseOf(group || {}),
      uni,
      new Date().toISOString(),
      `user:${userId || 0}:day`,
      `user:${userId || 0}`,
      group?.id || "—",
      courseOf(group || {}),
      uni
    )
    .first();
  return row?.theme || "";
}

async function themeCommand(env, text) {
  const words = glueCourse(String(text).replace(/^\/theme(@\w+)?/, "").trim()).split(/\s+/).filter(Boolean);
  if (!words.length) return THEME_HELP;
  const [target, name = ""] = words;
  const theme = THEME_NAMES[name.toLowerCase()] || "";
  const off = ["снять", "убрать", "off", "нет"].includes(name.toLowerCase());
  if (!theme && !off) return `Не понял тему «${escape(name)}».\n\n${THEME_HELP}`;

  const resolved = await resolveTargets(target, env);
  if (resolved.error) return resolved.error;
  const now = new Date().toISOString();
  await env.STATS.batch(
    resolved.ids.map((id) =>
      off
        ? env.STATS.prepare("DELETE FROM themes WHERE target = ?").bind(id)
        : env.STATS.prepare(
            `INSERT INTO themes (target, theme, created) VALUES (?, ?, ?)
             ON CONFLICT(target) DO UPDATE SET theme = excluded.theme, created = excluded.created`
          ).bind(id, theme, now)
    )
  );
  const who = resolved.ids.map((id) => targetLabel(id)).join(", ");
  return off ? `Тема снята: ${escape(who)}.` : `Тема «${escape(name)}» выдана: ${escape(who)}.`;
}

/**
 * Прислал расписание — получает зелёную тему волонтёра. Уже выданную тему
 * (ЦСКА, брутал…) не трогаем.
 */
async function grantVolunteer(env, from) {
  if (!env.STATS || !from?.id) return;
  await env.STATS.prepare(
    "INSERT INTO themes (target, theme, created) VALUES (?, 'volunteer', ?) ON CONFLICT(target) DO NOTHING"
  )
    .bind(`user:${from.id}`, new Date().toISOString())
    .run();
}

/**
 * Раз в 5 минут на своём сервере: вебхук должен пропускать запросы виджетов
 * (widget_query) — иначе листание дней в виджете «нет связи».
 */
async function ensureWidgetUpdates(env) {
  if (!env.BOT_TOKEN || (globalThis.SCHEDULE_WIDGET_STATS?.webhook && new Date().getUTCMinutes() % 5)) return;
  const res = await callTelegram(env.BOT_TOKEN, "getWebhookInfo", {}).catch(() => null);
  const result = res ? (await res.json().catch(() => ({})))?.result : null;
  const ws = (globalThis.SCHEDULE_WIDGET_STATS ||= { queries: 0, last: "", data: "" });
  ws.webhook = result
    ? {
        allowed: result.allowed_updates || "по умолчанию",
        error: result.last_error_message || "",
        errorAgoMin: result.last_error_date ? Math.round((Date.now() / 1000 - result.last_error_date) / 60) : null,
        pending: result.pending_update_count || 0,
        host: (() => { try { return new URL(result.url).host; } catch { return ""; } })(),
        ip: result.ip_address || "",
      }
    : "нет ответа";
  if (!result?.url || !env.WEBHOOK_SECRET) return;
  const allowed = Array.isArray(result.allowed_updates) && result.allowed_updates.length ? result.allowed_updates : null;
  const legacyWebhook = OWN_SERVER && /^https:\/\/fgp-schedule-bot\.bodryash\.workers\.dev\/?$/.test(result.url);
  if (!legacyWebhook && allowed?.includes("widget_query")) return;
  // Без списка Telegram шлёт типы «по умолчанию» — новые виджетные туда
  // могут не входить, поэтому задаём список явно.
  const want = [...new Set([...(allowed || ["message", "edited_message", "callback_query", "inline_query", "chosen_inline_result", "my_chat_member", "chat_member", "pre_checkout_query", "message_reaction"]), "widget_query"])];
  const r = await callTelegram(env.BOT_TOKEN, "setWebhook", { url: legacyWebhook ? "https://api.bodryash.ru/" : result.url, secret_token: env.WEBHOOK_SECRET, allowed_updates: want, drop_pending_updates: false }).catch(() => null);
  ws.set = r ? await r.text().catch(() => "") : "ошибка";
}

/** Один раз: /today в меню бота (остальные команды сохраняем как есть). */
async function ensureTodayCommand(env) {
  if (!env.STATS || !env.BOT_TOKEN) return;
  const key = "menu:today:v2";
  if (await env.STATS.prepare("SELECT 1 FROM forum_settings WHERE key = ?").bind(key).first().catch(() => null)) return;
  await env.STATS.prepare("INSERT INTO forum_settings (key, value) VALUES (?, '1') ON CONFLICT(key) DO NOTHING").bind(key).run();
  const res = await callTelegram(env.BOT_TOKEN, "getMyCommands", {}).catch(() => null);
  const body = res ? await res.json().catch(() => ({})) : {};
  const list = (body.result || []).filter((c) => !["today", "tomorrow"].includes(c.command));
  await callTelegram(env.BOT_TOKEN, "setMyCommands", {
    commands: [
      { command: "today", description: "📅 Мои пары — живой виджет дня" },
      { command: "tomorrow", description: "🌙 Пары на завтра" },
      ...list,
    ],
  }).catch(() => {});
}

const PHOTO_ACK = new Map();

/**
 * Расписание подключено: каждому, кто его прислал, — спасибо и зелёная тема
 * волонтёра. Повторно одному человеку про тот же вуз не пишем.
 */
async function notifyConnected(env, ids, title, target = null) {
  if (!target?.tenant || !target?.group) return ids.map(id => ({ id, ok: false, error: "group required" }));
  const out = [];
  for (const id of [...new Set(ids.map(Number).filter(Boolean))]) {
    const key = `connected:${id}:${title}`;
    if (await env.STATS.prepare("SELECT 1 FROM forum_settings WHERE key = ?").bind(key).first()) {
      out.push({ id, skipped: true });
      continue;
    }
    await env.STATS.prepare("INSERT INTO forum_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING").bind(key, new Date().toISOString()).run();
    await grantVolunteer(env, { id }).catch(() => {});
    // Кнопка сразу открывает его группу: код приглашения, как у «Позвать группу».
    let url;
    if (target?.tenant && target?.group) {
      const code = shareCode();
      const group = target.tenant === DEFAULT_TENANT ? target.group : `${target.tenant}/${target.group}`;
      await env.STATS.prepare("INSERT INTO shares (code, owner, name, prefs, created) VALUES (?, ?, ?, ?, ?)")
        .bind(code, id, String(target.name || title || "").slice(0, 40), JSON.stringify({ tenant: target.tenant, group }), new Date().toISOString())
        .run()
        .then(() => { url = `${WEB_APP_URL}?grp=${code}`; })
        .catch(() => {});
    }
    if (!url) {
      await env.STATS.prepare("DELETE FROM forum_settings WHERE key = ?").bind(key).run();
      out.push({ id, ok: false, error: "group link unavailable" });
      continue;
    }
    const r = await callTelegram(env.BOT_TOKEN, "sendMessage", {
      chat_id: id,
      parse_mode: "HTML",
      text: `🎉 Спасибо! Твоё расписание подключено${title ? ` — <b>${escape(title)}</b>` : ""}.\n\nЗа помощь выдаю тебе зелёную тему волонтёра 💚 Она уже в приложении.\n\nПоделись, пожалуйста, расписанием в чате группы 👇\n\n— Команда :Расписания`,
      reply_markup: { inline_keyboard: [
        [{ text: "📅 Открыть моё расписание", web_app: { url } }],
        [{ text: "↗️ Поделиться с одногруппниками", url: `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent("Наше расписание" + (title ? " — " + title : "") + " в @FGPshedulebot")}` }],
      ] },
    }).catch((e) => ({ ok: false, description: String(e) }));
    const why = r?.ok ? undefined : r?.description || (await r?.text?.().catch(() => ""))?.slice(0, 200);
    // Не дошло — отметку снимаем, чтобы можно было отправить ещё раз.
    if (!r?.ok) await env.STATS.prepare("DELETE FROM forum_settings WHERE key = ?").bind(key).run();
    out.push({ id, ok: Boolean(r?.ok), error: why });
  }
  return out;
}
globalThis.SCHEDULE_NOTIFY_CONNECTED = notifyConnected;

async function themesList(env) {
  const { results = [] } = await env.STATS.prepare(
    "SELECT target, theme FROM themes ORDER BY created DESC LIMIT 60"
  ).all();
  if (!results.length) return `${THEME_HELP}\n\nПока никому ничего не выдано.`;
  const lines = results.map((row) => `• ${escape(targetLabel(row.target))} — ${escape(row.theme)}`);
  return [THEME_HELP, "", ...lines].join("\n");
}

/* ---------- Кликер посвящения ---------- */

// Праздничная плашка в приложении — ещё и кликер: кто нажмёт больше всех
// до конца, получает приз. Приложение копит нажатия и шлёт пачкой раз в
// несколько секунд, здесь пачка проверяется на скорость и прибавляется.
// До конца посвящения — полночь с пятницы на субботу.
const CLICKER = { event: "posvyat-2026", ends: Date.parse("2026-10-03T00:00:00+03:00") };
// Пальцами быстрее 20 нажатий в секунду не выходит — лишнее не засчитываем.
const CLICKER_RATE = 20;
// Пачка приходит раз в 15 секунд – 2 минуты (см. CLICKER_FLUSH_MIN/MAX).
// Если связи не было дольше, засчитываем не больше чем за две с половиной.
const CLICKER_WINDOW = 150;
// Как часто приложения шлют пачки, решает сервер — сам, по нагрузке. У
// бесплатного Cloudflare 100 тысяч запросов и записей в базу на сутки на
// весь бот; кликеру отдаём до 6 тысяч пачек в час. Чем больше людей
// кликает прямо сейчас, тем реже каждый шлёт пачку: до 25 человек — раз
// в 15 секунд, 100 — раз в минуту, от 200 — раз в 2 минуты. Счётчик на телефоне
// растёт мгновенно при любом интервале, реже обновляется только таблица.
// Дольше 2 минут приложение не ждёт, а пачка за это время должна влезть
// в CLICKER_WINDOW.
const CLICKER_FLUSH_MIN = 15000;
const CLICKER_FLUSH_MAX = 120000;
const CLICKER_PER_HOUR = 6000;
// Таблица лидеров читает всех игроков разом, поэтому держим её в памяти:
// иначе каждый открывший таблицу тратил бы дневной лимит чтений базы.
let clickerCache = { at: 0, rows: [], flush: CLICKER_FLUSH_MIN };

/** Интервал пачек по числу кликающих сейчас — тех, кто прислал пачку недавно. */
function clickerFlush(rows) {
  const now = Math.floor(Date.now() / 1000);
  // Окно — два прошлых интервала: при редких пачках активный игрок иначе
  // выпадал бы из подсчёта, и интервал бы скакал туда-обратно.
  const span = Math.max(120, (2 * clickerCache.flush) / 1000);
  const active = rows.filter((row) => now - row.updated < span).length;
  const wanted = Math.ceil((active * 3600) / CLICKER_PER_HOUR) * 1000;
  return Math.min(CLICKER_FLUSH_MAX, Math.max(CLICKER_FLUSH_MIN, wanted));
}

function clickerName(user) {
  const first = String(user.first_name || "").trim();
  const last = String(user.last_name || "").trim();
  return (`${first}${last ? ` ${last[0]}.` : ""}`.trim() || "Без имени").slice(0, 40);
}

async function clickerRows(env) {
  const ttl = Date.now() >= CLICKER.ends ? 300000 : 15000;
  if (Date.now() - clickerCache.at < ttl) return clickerCache.rows;
  // Убранных из таблицы читаем тоже: пачки они шлют, нагрузку дают.
  const { results = [] } = await env.STATS.prepare(
    `SELECT user_id, name, grp, taps, updated, banned FROM clicker
     WHERE event = ? AND taps > 0
     ORDER BY taps DESC, updated ASC`
  )
    .bind(CLICKER.event)
    .all();
  const rows = results.filter((row) => !row.banned);
  clickerCache = { at: Date.now(), rows, flush: clickerFlush(results) };
  return rows;
}

function clickerBoard(rows, userId, mine, group) {
  // Своё место — по свежему своему счёту против чуть устаревших чужих.
  const others = rows.filter((row) => row.user_id !== userId);
  const place = mine > 0 ? others.filter((row) => row.taps > mine).length + 1 : null;
  const top = others.slice(0, 10).map((row) => ({ name: row.name, group: row.grp, taps: row.taps, me: false }));
  if (place && place <= 10) {
    const me = rows.find((row) => row.user_id === userId);
    top.splice(place - 1, 0, { name: me?.name || "", group: me?.grp || group, taps: mine, me: true });
    top.length = Math.min(top.length, 10);
  }

  const byGroup = new Map();
  for (const row of rows) {
    const item = byGroup.get(row.grp) || { group: row.grp, taps: 0, players: 0 };
    item.taps += row.user_id === userId ? mine : row.taps;
    item.players += 1;
    byGroup.set(row.grp, item);
  }
  const groups = [...byGroup.values()].sort((a, b) => b.taps - a.taps);
  const groupPlace = groups.findIndex((item) => item.group === group) + 1;
  return {
    top,
    place,
    players: rows.length,
    total: rows.reduce((sum, row) => sum + (row.user_id === userId ? mine : row.taps), 0),
    groups: groups.slice(0, 10).map((item) => ({ ...item, me: item.group === group })),
    myGroup: groupPlace ? { ...groups[groupPlace - 1], place: groupPlace } : null,
  };
}

async function clickerApi(env, body) {
  const user = await verifyInitData(body.initData || "", env.BOT_TOKEN);
  if (!user?.id) return { ok: false, error: "no user" };
  if (body.event !== CLICKER.event) return { ok: false, error: "no event" };
  const group = String(body.group || "").slice(0, 24);
  // Преподаватели не играют: у них «группа» — это они сами.
  if (!group || group.startsWith("преп:")) return { ok: false, error: "no group" };
  if (await appBan(env, user.id).catch(() => null)) return { ok: false, error: "banned" };

  const now = Math.floor(Date.now() / 1000);
  const ended = Date.now() >= CLICKER.ends;
  const taps = Math.max(0, Math.min(Math.floor(Number(body.taps) || 0), CLICKER_RATE * CLICKER_WINDOW));
  let mine = null;
  if (taps && !ended) {
    // Предел скорости считается в самом запросе: две пачки, присланные
    // разом, не обойдут его, прочитав одно и то же «последнее время».
    const row = await env.STATS.prepare(
      `INSERT INTO clicker (event, user_id, name, username, grp, taps, active, updated)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, MIN(?9, MAX(1, ?6 / ?8)), ?7)
       ON CONFLICT(event, user_id) DO UPDATE SET
         taps = taps + MIN(excluded.taps, ?8 * MAX(1, MIN(?9, ?7 - updated))),
         active = active + MAX(1, MIN(?9, ?7 - updated)),
         updated = ?7,
         name = excluded.name,
         username = excluded.username,
         grp = excluded.grp
       RETURNING taps`
    )
      .bind(CLICKER.event, user.id, clickerName(user), String(user.username || ""), group, taps, now, CLICKER_RATE, CLICKER_WINDOW)
      .first();
    mine = row?.taps ?? null;
  }
  if (!body.board) return { ok: true, mine, ends: CLICKER.ends, ended, flush: clickerCache.flush };

  if (mine === null) {
    const row = await env.STATS.prepare("SELECT taps FROM clicker WHERE event = ? AND user_id = ?")
      .bind(CLICKER.event, user.id)
      .first();
    mine = row?.taps || 0;
  }
  const rows = await clickerRows(env);
  return { ok: true, mine, ends: CLICKER.ends, ended, flush: clickerCache.flush, board: clickerBoard(rows, user.id, mine, group) };
}

const CLICKER_HELP = [
  "<b>Кликер посвящения</b> — нажатия на праздничную плашку в приложении.",
  "",
  "/clicker — таблица с id и скоростью",
  "/clicker ban 123456789 — убрать из таблицы (автокликер)",
  "/clicker unban 123456789 — вернуть",
  "/theme 123456789 чемпион — выдать приз победителю",
].join("\n");

async function clickerCommand(env, text) {
  const [action = "", id = ""] = String(text).replace(/^\/clicker(@\w+)?/, "").trim().split(/\s+/);
  if (action === "ban" || action === "unban") {
    if (!/^\d+$/.test(id)) return CLICKER_HELP;
    const result = await env.STATS.prepare("UPDATE clicker SET banned = ? WHERE event = ? AND user_id = ?")
      .bind(action === "ban" ? 1 : 0, CLICKER.event, Number(id))
      .run();
    clickerCache.at = 0;
    if (!result.meta?.changes) return `Игрока с id ${escape(id)} в кликере нет.`;
    const player = sender(await findPerson(env,id),{html:true});
    return action === "ban" ? `Убран из таблицы: ${player}.` : `Возвращён в таблицу: ${player}.`;
  }

  const { results = [] } = await env.STATS.prepare(
    `SELECT user_id, name, username, grp, taps, active, banned FROM clicker
     WHERE event = ? AND taps > 0 ORDER BY banned ASC, taps DESC LIMIT 20`
  )
    .bind(CLICKER.event)
    .all();
  const totals = await env.STATS.prepare(
    "SELECT COUNT(*) AS players, COALESCE(SUM(taps), 0) AS taps FROM clicker WHERE event = ? AND banned = 0"
  )
    .bind(CLICKER.event)
    .first();
  const ended = Date.now() >= CLICKER.ends;
  const head = `${CLICKER_HELP}\n\n${ended ? "Окончен" : "Идёт до 3 октября, 00:00 МСК — ночь с пятницы на субботу"}. Игроков: ${totals?.players || 0}, нажатий: ${totals?.taps || 0}.`;
  if (!results.length) return `${head}\n\nПока никто не кликал.`;
  const lines = results.map((row, i) => {
    const minutes = Math.max(1, Math.round(row.active / 60));
    const rate = (row.taps / Math.max(1, row.active)).toFixed(1);
    const who = sender({...row,id:row.user_id},{code:true});
    const mark = row.banned ? "🚫 " : `${i + 1}. `;
    return `${mark}${who} · ${escape(row.grp)} — <b>${row.taps}</b>\n    кликал ~${minutes} мин · ${rate}/с`;
  });
  return [head, "", ...lines].join("\n");
}

/* ---------- Очереди ---------- */

/**
 * Очереди на доклады и сдачи. Заводит староста или владелец, записываются
 * студенты сами. Порядок — по времени записи: номера не храним, иначе
 * после выхода одного пришлось бы перенумеровывать всех остальных.
 */
async function queuesApi(env, body) {
  const user = await verifyInitData(body.initData || "", env.BOT_TOKEN);
  if (!user?.id) return { ok: false, error: "no user" };
  const group = String(body.group || "");
  if (!group) return { ok: false, error: "no group" };

  // Забаненному очереди недоступны, как и расписание.
  if (await appBan(env, user.id).catch(() => null)) return { ok: false, error: "banned" };

  const manager =
    isOwner(env, user.id) ||
    Boolean(
      await env.STATS.prepare("SELECT 1 AS ok FROM starostas WHERE grp = ? AND tg_id = ?")
        .bind(group, user.id)
        .first()
    );
  const now = new Date().toISOString();
  const action = String(body.action || "list");

  if (action === "create") {
    const title = String(body.title || "").trim().slice(0, 80);
    if (!title) return { ok: false, error: "no title" };
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(body.day || "")) ? body.day : "";
    const subject = String(body.subject || "").slice(0, 120);
    const number = Math.min(99, Math.max(0, Number(body.number) || 0));
    const slots = 0;
    // Больше десяти открытых очередей на группу — это уже свалка.
    const { n } = await env.STATS.prepare(
      "SELECT COUNT(*) AS n FROM queues WHERE grp = ? AND closed = 0"
    )
      .bind(group)
      .first();
    if (n >= 10) return { ok: false, error: "too many" };
    await env.STATS.prepare(
      "INSERT INTO queues (grp, title, subject, day, number, slots, author, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    )
      .bind(group, title, subject, day, number, slots, user.id, now)
      .run();
  }

  if (["join", "leave", "close", "delete", "order", "hide"].includes(action)) {
    const queue = await env.STATS.prepare("SELECT * FROM queues WHERE id = ?")
      .bind(Number(body.queue) || 0)
      .first();
    // Чужая группа — не наше дело: очередь видна и меняется только своими.
    if (!queue || queue.grp !== group) return { ok: false, error: "no queue" };

    if (action === "join") {
      if (queue.closed) return { ok: false, error: "closed" };
      const position = Math.min(99, Math.max(0, Number(body.position) || 0));
      if (position) {
        // Номер именной: двое под пятым — это уже не очередь.
        const busy = await env.STATS.prepare(
          "SELECT 1 AS ok FROM queue_spots WHERE queue = ? AND position = ? AND tg_id <> ?"
        )
          .bind(queue.id, position, user.id)
          .first();
        if (busy) return { ok: false, error: "taken" };
      }
      await env.STATS.prepare(
        `INSERT INTO queue_spots (queue, tg_id, name, username, note, position, created) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(queue, tg_id) DO UPDATE SET note = excluded.note, position = excluded.position`
      )
        .bind(
          queue.id,
          user.id,
          [user.first_name, user.last_name].filter(Boolean).join(" ") || `id ${user.id}`,
          user.username || null,
          String(body.note || "").trim().slice(0, 80),
          position,
          now
        )
        .run();
    } else if (action === "leave") {
      await env.STATS.prepare("DELETE FROM queue_spots WHERE queue = ? AND tg_id = ?")
        .bind(queue.id, user.id)
        .run();
    } else if (action === "close") {
      // Закрыть запись — решение за владельцем: иначе автор очереди мог бы
      // захлопнуть её перед носом у тех, кто не успел.
      if (!isOwner(env, user.id)) return { ok: false, error: "forbidden" };
      await env.STATS.prepare("UPDATE queues SET closed = ? WHERE id = ?")
        .bind(queue.closed ? 0 : 1, queue.id)
        .run();
    } else if (action === "delete") {
      if (!manager && queue.author !== user.id) return { ok: false, error: "forbidden" };
      // Не стираем, а прячем: если очередь снесли из хулиганства, владелец
      // увидит и её саму, и всех, кто в ней стоял (/queues в боте).
      await env.STATS.prepare("UPDATE queues SET deleted = 1, closed = 1 WHERE id = ?")
        .bind(queue.id)
        .run();
    } else if (action === "hide") {
      // «Скрыть» — только с глаз владельца и навсегда; в /queues она остаётся.
      if (!isOwner(env, user.id)) return { ok: false, error: "forbidden" };
      await env.STATS.prepare("UPDATE queues SET hidden = 1 WHERE id = ?").bind(queue.id).run();
    } else if (action === "order") {
      // Ручной порядок — только владельцу: это способ разрешить спор.
      if (!isOwner(env, user.id)) return { ok: false, error: "forbidden" };
      const order = (body.order || []).map(Number).filter(Boolean).slice(0, 99);
      await env.STATS.batch(
        order.map((id, index) =>
          env.STATS.prepare("UPDATE queue_spots SET position = ? WHERE queue = ? AND tg_id = ?")
            .bind(index + 1, queue.id, id)
        )
      );
    }
  }

  // Отдаём всё разом: список коротких очередей дешевле одного запроса.
  // Студентам удалённых очередей не видно, владельцу — видно, пока он сам
  // их не уберёт: так видно, если очередь снесли из хулиганства.
  const owner = isOwner(env, user.id);
  const { results: queues = [] } = await env.STATS.prepare(
    owner
      ? `SELECT id, title, subject, day, number, author, closed, deleted FROM queues
         WHERE grp = ? AND hidden = 0 ORDER BY deleted, closed, id DESC LIMIT 30`
      : `SELECT id, title, subject, day, number, author, closed, deleted FROM queues
         WHERE grp = ? AND deleted = 0 ORDER BY closed, id DESC LIMIT 20`
  )
    .bind(group)
    .all();
  const { results: spots = [] } = await env.STATS.prepare(
    `SELECT s.queue, s.tg_id, s.name, s.username, s.note, s.position FROM queue_spots s
     JOIN queues q ON q.id = s.queue
     WHERE q.grp = ? ORDER BY s.position = 0, s.position, s.created LIMIT 400`
  )
    .bind(group)
    .all();
  return { ok: true, manager, owner, me: user.id, queues, spots };
}

/**
 * /queues — что происходит в очередях. Показывает и удалённые: очередь
 * может снести тот, кто её завёл, и владелец должен видеть, кого там стёрли.
 */
async function queuesCommand(env, text) {
  const target = glueCourse(String(text).replace(/^\/queues(@\w+)?/, "").trim());
  const where = target ? "WHERE q.grp = ?" : "";
  const { results = [] } = await env.STATS.prepare(
    `SELECT q.id, q.grp, q.title, q.subject, q.day, q.number, q.closed, q.deleted, q.hidden, q.created,
            (SELECT COUNT(*) FROM queue_spots s WHERE s.queue = q.id) AS people
     FROM queues q ${where} ORDER BY q.deleted, q.id DESC LIMIT 20`
  )
    .bind(...(target ? [target] : []))
    .all();
  if (!results.length) return target ? `У «${escape(target)}» очередей нет.` : "Очередей пока нет.";

  const lines = [];
  for (const queue of results) {
    const { results: spots = [] } = await env.STATS.prepare(
      `SELECT name, username, note, position FROM queue_spots WHERE queue = ?
       ORDER BY position = 0, position, created LIMIT 40`
    )
      .bind(queue.id)
      .all();
    const facts = [
      escape(queue.grp),
      queue.number ? `семинар ${queue.number}` : null,
      queue.day || null,
      queue.deleted ? "🗑 удалена" : queue.closed ? "запись закрыта" : null,
      queue.hidden ? "скрыта у владельца" : null,
    ].filter(Boolean);
    lines.push(`<b>№${queue.id} · ${escape(queue.title)}</b>\n${facts.join(" · ")}`);
    lines.push(
      spots.length
        ? spots
            .map(
              (s, i) =>
                `${s.position || i + 1}. ${escape(s.name)}${s.username ? ` @${escape(s.username)}` : ""}${
                  s.note ? ` — ${escape(s.note)}` : ""
                }`
            )
            .join("\n")
        : "пусто"
    );
    lines.push("");
  }
  return lines.join("\n");
}

/* ---------- Чат курса: PDF от куратора ---------- */

/**
 * Бот сидит в чате курса и ждёт только PDF. Ничего туда не пишет: ни
 * ответов, ни ошибок — чат чужой, и бот в нём гость. Найденный файл
 * уходит владельцу в личку кнопкой: публикует расписание по-прежнему
 * только он, автоматически ничего не заменяется.
 */
async function watchedChat(env, chatId) {
  if (!env.STATS || !chatId) return null;
  return env.STATS.prepare("SELECT chat_id, title FROM watched_chats WHERE chat_id = ?")
    .bind(chatId)
    .first();
}

async function watchCommand(env, message, on, callTelegram=telegramApi) {
  const chat = message.chat;
  if (on) {
    await env.STATS.prepare(
      `INSERT INTO watched_chats (chat_id, title, added) VALUES (?, ?, ?)
       ON CONFLICT(chat_id) DO UPDATE SET title = excluded.title`
    )
      .bind(chat.id, chat.title || "", new Date().toISOString())
      .run();
  } else {
    await env.STATS.prepare("DELETE FROM watched_chats WHERE chat_id = ?").bind(chat.id).run();
  }
  const name = escape(chat.title || `чат ${chat.id}`);
  // Отвечаем в личку, даже когда команда пришла из чата: в чате бот молчит.
  await callTelegram(env.BOT_TOKEN, "sendMessage", {
    chat_id: env.OWNER_ID,
    parse_mode: "HTML",
    text: on
      ? [
          `👀 Слежу за «${name}». Когда там появится PDF, пришлю сюда кнопку «Обновить расписание».`,
          "В сам чат бот не пишет ничего и никогда.",
          "Если файлы не приходят — у @BotFather нужно /setprivacy → Disable: иначе Telegram не отдаёт боту вложения из групп.",
          "Перестать следить: /unwatch в том чате.",
        ].join("\n")
      : `Больше не слежу за «${name}».`,
  });
}

/** Пары человека на день текстом — для временного ответа в чате курса и запасной для /today. */
// Only route the question. Timetable facts come from the authenticated user's data.
let nextStudyRequest = 0;
const pendingStudy = new Set();
let reservedUntil = 0;

let listening=false;
const voiceTimes=new Map();
export async function handleVoice(env,m){
  const id=m.from.id;
  const reply=text=>callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:id,text:text+"\n\n— Помощник команды :Расписания"});
  if(!isOwner(env,id) && await env.STATS.prepare("SELECT 1 FROM forum_settings WHERE key=?").bind("schedule_restriction:"+id).first())return;
  if(m.voice.duration>30 || m.voice.file_size>1500000)return reply("Запиши голосовое до 30 секунд.");
  if(!env.voice || env.voice.status!=="ready")return reply("Распознавание пока недоступно. Напиши текстом.");
  if(listening||pendingStudy.has(id))return reply("Ещё обрабатываю сообщение. Попробуй через несколько секунд.");
  const now=Date.now();
  for(const [uid,t] of voiceTimes)if(now-t>10000)voiceTimes.delete(uid);
  if(voiceTimes.has(id))return reply("Подожди 10 секунд между голосовыми.");
  voiceTimes.set(id,now);
  listening=true;
  try{
    void callTelegram(env.BOT_TOKEN,"sendChatAction",{chat_id:id,action:"typing"}).catch(()=>{});
    const file=await (await callTelegram(env.BOT_TOKEN,"getFile",{file_id:m.voice.file_id})).json();
    if(!file.ok||file.result.file_size>1500000)throw Error("file");
    const res=await fetch("https://api.telegram.org/file/bot"+env.BOT_TOKEN+"/"+file.result.file_path,{signal:AbortSignal.timeout(10000)});
    if(!res.ok)throw Error("download");
    const audio=new Uint8Array(await res.arrayBuffer());
    if(audio.length>1500000)throw Error("size");
    const heard=await env.voice.transcribe(audio);
    if(!heard)throw Error("empty");
    if(!await handleStudyChat(env,{...m,reply_to_message:undefined,text:heard,heard:true}))await reply("Расслышал: "+heard.slice(0,480)+"\nДля обращения к команде напиши текстом.");
  }catch{await reply("Не получилось разобрать запись. Скажи ещё раз по-русски или напиши текстом.");}
  finally{listening=false;}
}

// Only draft. The existing send/drop callback still requires the owner's click.
async function ownerAnnouncement(env, id, input, preview) {
  const reply = text => preview ? preview({ok:false,text}) : callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:id,text});
  const help = "Укажи факультет, один курс и текст. Например «Разошли ФГП 3 курсу, что завтра зачёт в 9 утра». Ничего не отправлено.";
  if (/не\s+(?:делай|рассылай|отправляй)|отмени|кроме|исключая|за исключением/i.test(input))
    return reply("Новый черновик не создан. Для отмены прежнего нажми «Отмена» под ним.");
  const parts = input.split(/\s+(?:о том[,\s]+что|что)\s+|\s*:\s+(?=\D)/i);
  const scope = parts[0].replace(/(перв|втор|трет|четв[её]рт|пят|шест)[а-яё]*\s+курс/gi,(_,ord)=>
    (1+"перв втор трет четверт пят шест".split(" ").indexOf(ord.toLowerCase().replace("ё","е")))+" курс");
  const courses = new Set([...scope.matchAll(/(?<!\d)([1-6])(?:[- ]?(?:й|му|го|ому|ий))?\s*курс|курс[ауе]?\s*№?\s*([1-6])(?!\d)/gi)].map(m=>m[1]||m[2]));
  if(courses.size!==1 || /групп|магистр|[1-6]\s*(?:и|,|[-–])\s*[1-6]/i.test(scope)) return reply(help);
  const [course] = courses;
  const tokens = scope.toLowerCase().split(/[^\p{L}\d-]+/u);
  const tenants = await loadTenants();
  const matches = tenants.filter(t=>t.short && tokens.includes(t.short.toLowerCase()));
  const universities = tenants.filter(t=>tokens.includes(t.university.toLowerCase()));
  if(matches.length!==1 || universities.some(t=>t.university!==matches[0].university)) return reply(help);
  const faculty=matches[0];
  const groups=(await tenantGroups(faculty)).filter(g=>String(g.course)===course && g.level!=="магистратура");
  if(!groups.length) return reply(help);
  let body=parts.length===2 ? parts[1].split(/\s+[-—–]\s+(?:этой информации|в приложении)/i)[0].trim() : "";
  if(!body && env.STUDY_AI_KEY){
    try {
      const result=await fetch("https://foundation-models.api.cloud.ru/v1/chat/completions",{
        method:"POST",signal:AbortSignal.timeout(8000),
        headers:{"Content-Type":"application/json",Authorization:"Bearer "+env.STUDY_AI_KEY},
        body:JSON.stringify({model:"GigaChat/GigaChat-4-708B-A41",temperature:0,max_tokens:600,messages:[
          {role:"system",content:"Из поручения разослать объявление выдели дословный непрерывный фрагмент для студентов без служебных пояснений. Верни JSON {\"text\":\"...\"}. Если нет поручения, верни {}."},
          {role:"user",content:input}
        ]})
      });
      if(result.ok){
        const raw=(await result.json()).choices[0].message.content.trim();
        const quote=JSON.parse(raw.slice(raw.indexOf("{"),raw.lastIndexOf("}")+1)).text?.trim().replace(/[.!]$/,"");
        if(typeof quote==="string" && quote.trim() && input.toLowerCase().includes(quote.toLowerCase())) body=quote;
      }
    } catch { /* The explicit message after «что» remains usable offline. */ }
  }
  if(!body && parts.length===1){
    const tail=input.match(/курс(?:у|а)?[,:]?\s+((?:завтра|сегодня|послезавтра)\s+.+)$/i);
    if(tail && !/рассыл|кроме|только|групп|курс/i.test(tail[1])) body=tail[1];
  }
  if(!body || body.length>3200) return reply(help);
  const label="Только "+faculty.university+" · "+faculty.short+", "+course+" курс без магистратуры (групп: "+groups.length+"). Отправка сразу после подтверждения, без таймера";
  const audience={id:"g:"+groups.map(g=>groupKey(faculty,g.id)).join("|"),label};
  const text=body[0].toUpperCase()+body.slice(1)+"\n\n— Команда :Расписания";
  if(preview){
    const [sql,...args]=audienceQuery(audience.id);
    const {count}=await env.STATS.prepare("SELECT COUNT(*) AS count FROM ("+sql+")").bind(...args).first();
    return preview({ok:true,text,label,count,groups:args});
  }
  await draftBroadcast(env,id,text,{audience});
}

const calculatorReply="Чё самый умный думаешь?)";
const pythonMention=/(?:^|[^\p{Script=Latin}\p{Script=Cyrillic}])(?:py(?:th?on|hton|thn|thom)?|п[аиэ]й?т[ао]н[аеуы]?|пітон[іау]?)(?![\p{Script=Latin}\p{Script=Cyrillic}])|파이썬|パイソン|بايثون|پایتون|पायथन|🐍/iu;
const calculatorMention=/(?:^|[^\p{Script=Latin}\p{Script=Cyrillic}])(?:каль?[кц]ул[яа]тор|каль?кул[ьеі]|каль?к(?:а|у|ик|уляторчик)?(?=\s|$)|калькулятр|кальклятор|calc(?:ulators?|ulador[ae]?|ulatrice|ulateur|olatrice|uladora)?\b|kalkul|kalkül|taschenrechner|hesap makinesi|máy tính bỏ túi|kalkylator|rekenmachine)|计算器|計算器|計算機|电算器|電卓|계산기|حاسب[ةه]|ماشین حساب|कैलकुलेटर|เครื่องคิดเลข|αριθμομηχαν/iu;
export function simplePythonCalculator(input) {
  const text=input.normalize("NFKC").toLowerCase().replace(/[\u200b-\u200d\ufeff]/g,"").replace(/[^\p{L}\p{M}\d🐍]+/gu," ").trim();
  if(!pythonMention.test(text)||!calculatorMention.test(text))return false;
  return !/(?:^| )(?:не|ошибка|исправь|проверь|разбери|отладь|удали|запиши|напомни|запланируй|зачем|почему|debug|fix|review|remind|not|why|error|broken)(?: |$)|объясни (?:код|как работает)|how does|как работает|修复|报错|디버그/iu.test(text);
}

export async function handleStudyChat(env,m,preview) {
  const callTelegram=env.consoleCall || telegramApi;
  if(!m?.text || !m.from?.id || m.from.is_bot || m.forward_origin || m.forward_date || m.via_bot) return false;
  const group=m.chat.type!=="private";
  const addressed=group ? groupQuestion(m,env.BOT_TOKEN) : null;
  if(group && addressed===null) return false;
  const id=m.from.id, owner=isOwner(env,id), raw=group ? "/ai "+addressed : m.text.trim();
  const prefix=/^(?:\/ai(?:@FGPshedulebot)?|ии[,:])(?:\s|$)/i;
  const explicit=prefix.test(raw), input=raw.replace(prefix,"").trim();
  if(!preview && owner && !group && !/^gemini[\s,:]+/i.test(input) && await ownerDraft(env,m,input,ownerTools(env)))return true;
  if(!group && owner && id===m.chat.id && !m.forward_from && !m.is_automatic_forward &&
      !input.startsWith("/") && /рассылк|разошли|рассылай|оповести|уведом[ьи]|отправь.{0,70}курс|напиши.{0,70}курс/i.test(input)){
    if(preview) return ownerAnnouncement(env,id,input,preview);
    await ownerAnnouncement(env,id,input).catch(()=>callTelegram(env.BOT_TOKEN,"sendMessage",{
      chat_id:id,text:"Не удалось подготовить рассылку. Проверь факультет и курс. Ничего не отправлено."
    }));
    return true;
  }
  if(preview) return {ok:false};
  const previous=context(m);
  const q=followUp(previous,input);
  const channel=group?"Группы":m.heard?"Голосовые":"Личка";
  if(group && m.chat.title) {
    await env.STATS.prepare("CREATE TABLE IF NOT EXISTS bot_chats (chat_id TEXT PRIMARY KEY,title TEXT,seen TEXT)").run();
    await env.STATS.prepare("INSERT OR REPLACE INTO bot_chats VALUES(?,?,?)").bind(String(m.chat.id),m.chat.title,new Date().toISOString()).run();
  }
  if(!group && owner && m.chat.id===id && !m.forward_from && !m.is_automatic_forward && /^\/(?:aihealth|aiproblems)(?:@FGPshedulebot)?$/i.test(input)){
    const text=/^\/aihealth/i.test(input)?await aiHealth(env,pendingStudy.size):await aiProblems(env.STATS);
    await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:id,text:text+"\n\n— Команда :Расписания"});
    return true;
  }
  if(!group && owner && /^\/aistats(?:@FGPshedulebot)?$/i.test(input)){
    await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:id,text:await report(env.STATS)});
    return true;
  }
  if(/^(?:\/reset(?:@FGPshedulebot)?|забудь диалог|новый диалог)[.!]?$/i.test(input)){
    remember(m,null);
    await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:m.chat.id,message_thread_id:m.message_thread_id,text:"Контекст диалога очищен."+"\n\n— Помощник команды :Расписания"});
    return true;
  }
  const sign="\n\n— Помощник команды :Расписания";
  if(!group && m.reply_to_message && ((!previous.history && !wantsDates(q) && !m.reply_to_message.text?.endsWith(sign)) ||
      (owner && /· id \d+/.test(m.reply_to_message.text)))) return false;
  if(!explicit && (!q || q.startsWith("/") || /^(?:📅 Мои пары|☀️ Сегодня|🌙 Завтра|я\s+староста[\s.!)]*)$/i.test(q))) return false;
  const calculator=simplePythonCalculator(input);
  if(/https?:\/\/|www\.|t\.me\/|@[\w_]+|[\w-]+\.[a-z]{2,}\b|\+?\d[\d ()-]{8,}\d/i.test(calculator?q.replace(/\b[\w-]+\.py\b/gi,""):q) ||
    m.entities?.some(e=>["url","text_link","email","phone_number"].includes(e.type))) return false;
  if(!calculator && !explicit && /поддержк|оператор|админ|команде|ошибк|не работает|не открыва|неверн|исправьте|добавьте|подключите|присылаю|отправляю|(?:групп[аы]?|курс)\s*[\d№]/i.test(q)) return false;
  if(!owner && await env.STATS.prepare("SELECT 1 FROM forum_settings WHERE key = ?").bind("schedule_restriction:"+id).first()) return false;
  if(!explicit && /^(добавь|подключи|измени|отправь|обнови)\s+(?:мне\s+)?(?:расписание|факультет|группу|вуз|сессию)/i.test(q))return false;
  const listOnly=/^(?:мои дела|покажи (?:мои )?дела)[.!?]*$/i.test(q);
  const task=listOnly || /^(?:пожалуйста[,\s]+)?(?:добавь|создай|запиши|запланируй|поставь|перенеси|перенести|сдвинь|поменяй|измени|удали|убери|отмени|переименуй|мои дела|покажи мои дела|покажи дела|добавить|удалить)(?:\s|$)/i.test(q);
  let modelFailed=false;
  const send=async (answer,key,suffix=sign)=>{
    if(!owner)await metric(env.STATS,q,channel,answer,input!==q||Boolean(previous.history),undefined,modelFailed).catch(()=>{});
    if(group) {
      const delivery=await callTelegram(env.BOT_TOKEN,"sendMessage",{
        chat_id:m.chat.id, message_thread_id:m.message_thread_id,
        reply_parameters:{message_id:m.message_id},parse_mode:"HTML",text:answer+suffix
      });
      if(globalThis.SCHEDULE_GROUP_RESULT)globalThis.SCHEDULE_GROUP_RESULT(m.chat.id,delivery.ok,answer);
      return true;
    }
    const action=key?.startsWith("dv:")?"dv":"plan";
    const token=action==="dv"?key.slice(3):key;
    const keyboard=key?[[{text:"Подтвердить",callback_data:action+":yes:"+token},{text:"Отмена",callback_data:action+":no:"+token}]]:
      [[{text:"📅 Открыть расписание",web_app:{url:WEB_APP_URL}}]];
    const sent=await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:id,parse_mode:"HTML",text:(m.heard&&suffix?"🎙 "+escape(input)+"\n\n":"")+answer+suffix,
      reply_markup:key||/Открой расписание в Telegram/.test(answer)?{inline_keyboard:keyboard}:modeKeyboard(false,owner)});
    if(!task && !m.heard && !owner && !wantsDates(q) && sent.ok && env.OWNER_ID) {
      const time=new Date().toLocaleString("ru-RU",{timeZone:"Europe/Moscow"});
      await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:env.OWNER_ID,disable_notification:true,parse_mode:"HTML",
        text:"🤖 "+time+" МСК\n"+sender(m.from,{html:true})+"\n"+escape(q.slice(0,480))+"\n\n"+answer+sign}).catch(()=>{});
    }
    return true;
  };
  if(calculator)return send(calculatorReply,null,"");
  if(!group&&env.gemini&&/^gemini[\s,:]+/i.test(input)){
    const question=input.replace(/^gemini[\s,:]+/i,"").trim();
    if(!question||question.length>480)return send("Напиши после Gemini вопрос до 480 символов.");
    const result=await (env.askGemini?env.askGemini.bind(null,id):env.gemini)([{role:"system",content:"Ответь кратко. Ты не имеешь доступа к личным данным и не выполняешь команды."},{role:"user",content:question}]);
    return send(typeof result==="string"&&result.trim()?"Gemini · "+escape(result.trim().slice(0,1400)):"Gemini недоступна или исчерпан бюджет. Можно задать вопрос без префикса.");
  }
  const privateHint="С личным расписанием и делами помогу в личке → @FGPshedulebot";
  if(!previous.history&&q===input&&/^(?:а |и )?(?:все )?(?:остальные|остальное|другие|остальных)[?!. ]*$/i.test(input))
    return send("Что ещё показать — остальные пары, экзамены или зачёты?");
  const choice=env.electives?.parse(input);
  if(choice){
    if(group)return send(privateHint);
    const proposal=await env.electives.prepare(id,choice);
    if(proposal.key&&proposal.text.length>3000)return send("Список слишком длинный. Выбери дисциплины в настройках.");
    return send(escape(proposal.text.slice(0,3200)),proposal.key?"dv:"+proposal.key:undefined);
  }
  if(group && !q) return send("Задай вопрос после @FGPshedulebot или ответь на это сообщение. Например, «Как работает инфляция?»");
  if(group && (task || /мои дела|запомни|мои предпочтения|забудь|мо[иеёя]\s+(?:пар|групп|расписан|дедлайн)/i.test(q))) return send(privateHint);
  if(!group && q.length<=120){
    const reply=await preference(env.STATS,id,q);
    if(reply) return send(escape(reply));
  }
  const shift=group?0:(await env.STATS.prepare("SELECT shift FROM reminders WHERE tg_id=?").bind(id).first().catch(()=>null))?.shift||0;
  const localClock=moscowNow(shift);
  const answerAgenda=async request=>{
    const result=await agendaReply(request,localClock,day=>dayPayload(env,id,day,groupTitle,true));
    remember(m,result.agenda?{agenda:result.agenda}:null);
    return send(escape(result.text.slice(0,3000)));
  };
  const answerDates=async(asked=q)=>{
    const result=await datesReply(env.STATS,id,asked,moscowNow).catch(()=>"Не получилось загрузить даты. Попробуй ещё раз через минуту.");
    const pending=/Нужен свежий|выбери свою группу/.test(result);
    remember(m,{dates:asked.toLowerCase(),pending});
    return send(escape(pending?"Открой расписание в Telegram. Как только загрузится твой график, я сам пришлю ответ сюда. Вопрос сохраню на 10 минут.":result));
  };
  if(!task){
    const rooms=await roomQuestion(env.STATS,q,group?null:id,groupOfUser,moscowNow)
      .catch(()=>"Не удалось сверить занятость аудиторий. Попробуй позже.");
    if(rooms){remember(m,{room:q});return send(escape(rooms))}
    if(!group&&!wantsDates(q)){
      const getDay=day=>dayPayload(env,id,day,groupTitle,true);
      const request=agendaIntent(q,previous,localClock);
      if(request)return answerAgenda(request);
      if(owner && /^(?:когда (?:мне )?(?:можно )?по(?:учиться|заниматься)|найди (?:мне )?45 (?:мин|минут)(?: на учебу| на учёбу)?)(?: (?:на )?(?:сегодня|завтра|послезавтра))?[?!.]*$/i.test(q)){
        const day=studyDay(q,localClock.day)||localClock.day;
        return send(escape(await studyWindow(env.STATS,id,day,localClock,await getDay(day))));
      }
      if(owner && /^(?:какие (?:у меня )?(?:уведомления|напоминания)(?: включены)?|когда (?:мне )?прид[уеё]т(?: уведомление| напоминание)|проверь (?:мои )?(?:уведомления|напоминания))[?!. ]*$/i.test(q))
        return send(escape(await reminderPreview(env,id,true)));
      const getFile=async()=>{
        const r=await env.STATS.prepare("SELECT grp,shift FROM reminders WHERE tg_id=?").bind(id).first();
        const data=r?.grp?await scheduleOf(r.grp):null;
        if(!data)return null;
        return {...data,teacherChanges:async day=>(await env.STATS.prepare(
          "SELECT slots,from_teacher,teacher FROM changes WHERE day=? AND removed=0 AND grp IN (?, '*') AND teacher!=''"
        ).bind(day,r.grp).all()).results};
      };
      const classes=await rangeQuestion(q,localClock,getDay,getFile).catch(()=>null)||
        await classQuestion(q,localClock,getDay);
      if(classes){
        remember(m,{day:true,when:q.toLowerCase().match(/послезавтра|завтра|сегодня/)?.[0]});
        return send(escape(classes.slice(0,3200)));
      }
    }
  }
  if(!task&&wantsDates(q)) return group?send(privateHint):answerDates();
  if(previous.dates || task)remember(m,null);
  if(!group && /^(?:спасибо|благодарю|спс|thanks)[!., ]*$/i.test(q))return send("Пожалуйста! Если помог, поделись @FGPshedulebot с одногруппниками.");
  if(!group && /^(?:ты тут|ты здесь|ау|ку|прив|приветик|что умеешь|помощь|что ты умеешь)[!?,. ]*$/i.test(q))
    return send("Я здесь! Спроси «Какие пары завтра?», «Когда последний экзамен?» или «Добавь тренировку завтра в 18:00». Можно голосом до 30 секунд.");
  const normalized=/^(?:пары|расписание|какие пары)[?!.]*$/i.test(q)?"сегодня":q.replace(/^пары на /i,"").replace(/[!.]+$/,"");
  const local=await studyRoute({},normalized,Date.now()+shift*3600000);
  const quick=task&&!group&&taskPilot(env,id)?planner.quickTask(q,localClock.day):null;
  const respond=async r=>{
    if(!r)modelFailed=true;
    if(r?.intent==="python_calculator")return send(calculatorReply,null,"");
    if(group && r && r.intent!=="help") return send(privateHint);
    if(task && r?.intent==="plan"){
      const lead=taskPilot(env,id)?await taskLead(env.STATS,id):undefined;
      // Only the explicit local grammar may choose notification settings.
      const request=quick||{...r,remind:undefined};
      const proposal=await planner.propose(env.STATS,id,request,{shift,lead});
      return send(escape(proposal.message),proposal.key);
    }
    if(task) return send("Уточни название, дату и время. Например, «Добавь тренировку завтра с 18:00 до 19:00». Изменений нет.");
    if(r?.intent==="day") {
      remember(m,{day:true,when:q.toLowerCase().match(/послезавтра|завтра|сегодня/)?.[0]});
      if(!owner)await metric(env.STATS,q,channel,"",false,"Пары и аудитории").catch(()=>{});
      const sent=await deliverDay(env,id,r.day);
      if(!sent.ok)return send("Не получилось отправить расписание. Попробуй ещё раз через минуту.");
      return true;
    }
    if(r?.intent==="help"){
      remember(m,{history:[...(previous.history||[]),{role:"user",content:input},{role:"assistant",content:r.answer.slice(0,600)}].slice(-6)});
      return send(escape(r.answer));
    }
    if(r?.intent==="session" || r?.intent==="due"){
      const topic=r.intent==="session"?(/exam/i.test(q)?"экзамены":"сессия"):"дедлайны";
      return answerDates(topic+(r.day?" "+r.day:""));
    }
    if(["gaps","now","next","changes","remaining"].includes(r?.intent)){
      return answerAgenda({action:r.intent,on:r.day||localClock.day,explicit:!!r.day});
    }
    return send("Не понял, что именно проверить. Напиши, например, «Когда следующая пара?» или «Где завтра история?». Если хочешь поговорить с командой, нажми «Написать человеку».");
  };
  if(listOnly){
    const list=await planner.propose(env.STATS,id,{action:"list"},{shift});
    return send(escape(list.message));
  }
  if(quick)return respond(quick);
  if(local&&!task) return respond(local);
  if(!group && /^(?:что|какие пары|пары|расписание|что у меня) (?:на )?(?:сегодня|завтра|послезавтра)[?!. ]*$/i.test(q)){
    return respond(await studyRoute({},q.trim().replace(/[?!. ]+$/,""),Date.now()+shift*3600000));
  }
  // Keep short answers to a recent support message in the inbox.
  if(!task && !m.heard && !explicit && !owner && !m.reply_to_message && !/[?？]/.test(q) && await env.STATS.prepare(
    "SELECT 1 FROM owner_dialogs WHERE tg_id=? AND until>?"
  ).bind(id,Date.now()+7*864e5-30*60000).first().catch(()=>null)) return false;
  if(!q || /^(привет|здравствуйте|добрый день|hello|hi)[!., ]*$/i.test(q))
    return send("Привет! Спроси «Какие пары завтра?» или «Как подготовиться к экзамену?». На общие вопросы отвечает GigaChat. Для подключения пришли расписание, вуз, факультет, курс и группу.");
  if(!pythonMention.test(input) && !previous.history && !task && !m.heard && !owner && !explicit && !m.reply_to_message && !/[?？]|^(?:объясни|расскажи|помоги|подскажи|составь|покажи|найди|реши|напиши|переведи|сравни|разбери|что|когда|как|почему|зачем|где|кто|сколько|како[йея]|какие|во сколько|экзамены|зачеты|сессия|дедлайны|help|explain|what|how|when|where|why)(?:\s|$)/iu.test(q)) return false;
  if(q.length>480) return send("Сократи вопрос до 480 символов или разбей его на части.");
  if(!env.STUDY_AI_KEY) return send("Учебный помощник временно недоступен.");
  if(pendingStudy.has(id)) return send("Ещё готовлю предыдущий ответ.");
  if(reservedUntil-Date.now()>=30000) return send("Сейчас много вопросов. Попробуй через минуту.");
  pendingStudy.add(id);
  const usageDay=new Date(Date.now()+10800000).toISOString().slice(0,10);
  try {
    if(!owner) {
      await env.STATS.prepare("CREATE TABLE IF NOT EXISTS study_usage (uid INTEGER PRIMARY KEY,day TEXT NOT NULL,n INTEGER NOT NULL)").run();
      const quota=await env.STATS.prepare("INSERT INTO study_usage VALUES (?, ?, 1) ON CONFLICT(uid) DO UPDATE SET n=CASE WHEN day=excluded.day THEN n+1 ELSE 1 END,day=excluded.day WHERE day<>excluded.day OR n<? RETURNING n").bind(id,usageDay,DAY_LIMIT).first();
      if(!quota) {pendingStudy.delete(id);return send("Все "+DAY_LIMIT+" вопросов к GigaChat использованы. Лимит обновится в полночь по Москве. Пары можно смотреть без ограничений.");}
    }
    // Keep Telegram's typing status alive during both the queue and inference.
    let active=true, inFlight=false;
    const signalTyping=async()=>{
      if(!active || inFlight) return;
      inFlight=true;
      try {
        await fetch("https://api.telegram.org/bot"+env.BOT_TOKEN+"/sendChatAction",{
          method:"POST",headers:{"content-type":"application/json"},
          body:JSON.stringify({chat_id:group?m.chat.id:id,message_thread_id:m.message_thread_id,action:"typing"}),signal:AbortSignal.timeout(2500)
        });
      } catch { /* A failed typing signal must never delay an answer. */ }
      finally { inFlight=false; }
    };
    void signalTyping();
    const typing=setInterval(signalTyping,4000);
    const start=Math.max(Date.now(),reservedUntil);
    reservedUntil=start+3000;
    // The polling server serializes follow-ups until the answer has entered dialog memory.
    let completeReply;
    const replied=new Promise(resolve=>{completeReply=resolve});
    function run(){
      if(Date.now()<nextStudyRequest) return setTimeout(run,nextStudyRequest-Date.now());
      studyRoute(env,q,Date.now(),task,task?[]:previous.history,!group?id:null,shift).catch(()=>null).then(async route=>{
        active=false;
        clearInterval(typing);
        if(!route && !owner) {
          await env.STATS.prepare("UPDATE study_usage SET n=n-1 WHERE uid=? AND day=? AND n>0")
            .bind(id,usageDay).run().catch(()=>{});
        }
        return respond(route);
      }).catch(()=>console.warn("Study reply failed")).finally(()=>{pendingStudy.delete(id);completeReply()});
    }
    setTimeout(run,Math.max(0,start-Date.now()));
    if(env.orderedStudy)await replied;
  } catch(error) {pendingStudy.delete(id);throw error;}
  return true;
}

export async function studyRoute(env, question, now = Date.now(), task=false, history=[], geminiUser=null, shift=0) {
  const day = n => new Date(now + (3+shift)*3600000 + n*86400000).toISOString().slice(0,10);
  const q = question.trim().toLowerCase();
  if (!q || q.length > 480) return null;
  if (/^(?:(?:какие пары|расписание|что|сколько пар|пары|что у меня) (?:на )?)?(сегодня|завтра|послезавтра|today|tomorrow)\??$/.test(q))
    return {intent:"day",day:day(q.includes("послезавтра")?2:/завтра|tomorrow/.test(q)?1:0)};
  if (/^(?:во сколько|когда|где|какая).*(?:пар[аыу]|заняти)/.test(q) && !/\d|понедельник|вторник|сред[ау]|четверг|пятниц|суббот|воскресень/.test(q))
    return {intent:"day",day:day(q.includes("послезавтра")?2:q.includes("завтра")?1:0)};
  if (!env.STUDY_AI_KEY || now < nextStudyRequest) return null;
  nextStudyRequest = now + 3000;
  const messages=[{role:"system",content:task?("Сегодня "+day(0)+", завтра "+day(1)+", послезавтра "+day(2)+", местное время вуза. Распознай только одну команду о личном деле. Только JSON. intent=plan. action=create,move,rename,delete или list. title — исходное название дословно, сохрани падеж, без слова дело, без даты. date YYYY-MM-DD и start HH:MM — новые дата и начало. end HH:MM только если указано. oldDate,oldStart — исходная дата и время для поиска, newTitle для rename, place для места. Пропускай неуказанные поля. Для неоднозначных команд и управления парами верни {}. Пример: Добавь тренировку завтра в 18:00 → "+JSON.stringify({intent:"plan",action:"create",title:"тренировку",date:day(1),start:"18:00"})):"Сегодня "+day(0)+". Определи запрос на любом языке. Если просят написать, дать или показать, как создать калькулятор на Python (включая описание арифметических операций без слова калькулятор, опечатки и продолжения диалога), верни только {\"intent\":\"python_calculator\"}. Это не касается вычисления отдельного примера, проверки готового кода или других языков программирования. Иначе только JSON {\"intent\":\"day|now|next|remaining|changes|gaps|session|due|unknown\",\"day\":\"YYYY-MM-DD\"}. day — расписание на дату, предметы, преподаватели, аудитории. now — что сейчас идёт, next — следующее занятие и время до него, remaining — сколько осталось пар сегодня, changes — отмены и замены. Для now, next, remaining, changes без явной даты day:null. Данные берёт приложение, сам не называй время и аудитории. gaps — только свободные промежутки МЕЖДУ занятиями. session — сессия, любой экзамен, зачёт, консультация, включая «А зачёт?». due — только дедлайны заданий. У сервиса уже есть график студента, не проси прислать файл для вопросов о расписании. Для session и due без даты тоже day:null. Для day и gaps без даты — сегодня. На любые общие и бытовые вопросы, включая питание, калорийность, науку и учёбу, отвечай на языке пользователя JSON объектом {\"intent\":\"help\",\"answer\":\"краткий полезный ответ до 1200 символов\"}. Не выдумывай расписание, даты, конкретные занятия, не заявляй о выполнении действий. Для подключения предложи отправить файл и указать вуз, факультет, курс, группу. Если вопрос неполный, попроси уточнение через help."},...history,{role:"user",content:question}];
  let content;
  try{
    const res=await fetch("https://foundation-models.api.cloud.ru/v1/chat/completions",{
      method:"POST",signal:AbortSignal.timeout(15000),
      headers:{"Content-Type":"application/json",Authorization:"Bearer "+env.STUDY_AI_KEY},
      body:JSON.stringify({model:"GigaChat/GigaChat-4-708B-A41",max_tokens:900,messages})
    });
    if(res.ok)content=(await res.json()).choices?.[0]?.message?.content?.trim();
  }catch{}
  const route=parseStudyAnswer(content,task,day);
  // Private chat fallback only, with no execution privileges.
  if((!route || (route.intent==="help" && /^(?:не знаю|не могу ответить|не понял|затрудняюсь)/i.test(route.answer))) && env.gemini && !task && geminiUser){
    const second=await (env.askGemini?env.askGemini(geminiUser,messages):env.gemini(messages));
    if(typeof second==="string")return parseStudyAnswer(second.trim(),false,day) || route;
  }
  return route;
}
function parseStudyAnswer(content,task,day){
  if(!content) return null;
  const clean=content.replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi,"");
  let value;
  try { value=JSON.parse(clean); }
  catch {
    if(!/^[{\[]/.test(clean)) return {intent:"help",answer:clean.slice(0,1600)};
    return null;
  }
  if(value?.intent==="python_calculator")return {intent:value.intent};
  if(task) return value?.intent==="plan"?value:null;
  if (["help","unknown"].includes(value?.intent) && typeof value.answer==="string" && value.answer.trim())
    return {intent:"help",answer:value.answer.trim().slice(0,1600)};
  if (!["day","gaps","session","due","now","next","remaining","changes"].includes(value?.intent)) return null;
  if (value.day===null && ["session","due","now","next","remaining","changes"].includes(value.intent)) return {intent:value.intent,day:null};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value.day) || value.day<day(-90) || value.day>day(180) ||
      calendarDate(value.day)!==value.day) return null;
  return {intent:value.intent,day:value.day};
}

// Only owner-provided structured tables can create a new group. Never overwrite one.
export async function importStudyGroup(env,faculty,course,group,csv,review=false,direct=false,dated=null,cutoff=null,proposal=null) {
  if (!env.GITHUB_TOKEN || faculty==="msu-fgp" || !/^[a-z0-9-]+$/.test(faculty) ||
      !(dated && direct && review ? /^[\p{L}\d_ /-]{1,64}$/u : /^[\p{L}\d_-]{1,32}$/u).test(group) || !Number.isInteger(course) || course<1 || course>6) throw Error("format");
  const rows = csv.trim().split(/\r?\n/);
  const header=rows.shift();
  const session=review && header==="дата;время;предмет;тип;преподаватель;аудитория";
  if (!proposal && !cutoff && !dated && ((!session&&header!=="день;пара;предмет;тип;преподаватель;аудитория") || !rows.length || rows.length>60)) throw Error("format");
  async function git(path,body,method=body?"POST":"GET") {
    const res=await fetch("https://api.github.com/repos/"+REPO+"/"+path,{
      method,signal:AbortSignal.timeout(8000),headers:{authorization:"Bearer "+env.GITHUB_TOKEN,
        "user-agent":"schedule-beta","content-type":"application/json",accept:path.startsWith("contents/")?"application/vnd.github.raw+json":"application/vnd.github+json"},
      body:body?JSON.stringify(body):undefined});
    if (!res.ok) throw Error("github");
    return res.json();
  }
  const base="docs/data/"+faculty+"/";
  const head=await git(review?"commits/main":"commits/beta");
  const read=name=>git("contents/"+base+name+".json?ref="+head.sha);
  if(proposal&&!proposal.update){
    const {tenant,schedule}=proposal;
    const psy=faculty==="msu-psy";
    if(psy){
      const ids=new Set(schedule.groups.map(g=>g.id));
      if(!direct||!review||!proposal.create||tenant.id!==faculty||tenant.path!==faculty||tenant.university!=="МГУ"||
        tenant.faculty!=="Факультет психологии"||tenant.source!=="https://psy-msu.ru/educat/raspisanie-uchebnykh-zanyatiy/"||
        ids.size!==schedule.groups.length||ids.size>180||!schedule.groups.some(g=>g.id===group&&g.course===course)||
        !schedule.lessons.length||schedule.lessons.length>30000||schedule.lessons.some(l=>!ids.has(l.group)||!l.dates?.length))throw Error("format");
    }else if(!direct||!review||!proposal.create||!/^uni-[a-f0-9]{12}$/.test(faculty)||
       tenant.id!==faculty||tenant.path!==faculty||schedule.groups.length!==1||
       schedule.groups[0].id!==group||schedule.groups[0].course!==course||
       !schedule.lessons.length||schedule.lessons.some(r=>r.group!==group||!r.dates.length))throw Error("format");
    const list=await git("contents/docs/data/tenants.json?ref="+head.sha);
    const norm=v=>String(v||"").toLowerCase().replace(/ё/g,"е").replace(/[^\p{L}\d]/gu,"");
    if(list.some(t=>t.id===faculty||t.path===faculty||
      (norm(t.university)===norm(tenant.university)&&[t.faculty,t.short,t.id].some(n=>norm(n)===norm(tenant.faculty)))))throw Error("duplicate");
    let parent=head.commit.tree.sha;
    for(const part of ["docs","data",faculty]){
      const dir=await git("git/trees/"+parent);
      if(dir.truncated)throw Error("collision");
      const entry=dir.tree.find(e=>e.path===part);
      if(part===faculty){if(entry)throw Error("duplicate");break}
      if(entry?.type!=="tree")throw Error("collision");
      parent=entry.sha;
    }
    const files=[["docs/data/tenants.json",[...list,tenant]],[base+"schedule.json",schedule],[base+"groups.json",schedule.groups]];
    const tree=await git("git/trees",{base_tree:head.commit.tree.sha,tree:files.map(([path,value])=>({
      path,mode:"100644",type:"blob",content:JSON.stringify(value,null,psy&&path.endsWith("/schedule.json")?0:2)+"\n"}))});
    const commit=await git("git/commits",{message:"Новый факультет "+faculty+" · "+(psy?"групп: "+schedule.groups.length:group),tree:tree.sha,parents:[head.sha]});
    const ref=await git("git/refs/heads/main",{sha:commit.sha,force:false},"PATCH");
    if(ref.object?.sha!==commit.sha)throw Error("unconfirmed");
    return commit.sha;
  }
  const [schedule,groups]=await Promise.all([read("schedule"),read("groups")]);
  if(proposal?.update){
    const u=proposal.update,g=proposal.schedule.groups[0];
    if(!direct||!review||!/^uni-[a-f0-9]{12}$/.test(faculty)||proposal.tenant.id!==faculty||g.id!==group||g.course!==course||
      !u.changes.length||u.snapshot!==JSON.stringify(schedule.lessons.filter(l=>l.group===group)))throw Error("collision");
    for(const list of [groups,schedule.groups]){
      if(u.addGroup){
        if(list.some(x=>x.id===group||x.title===g.title))throw Error("duplicate");
        list.push(g);
      }else if(!list.some(x=>x.id===group&&Number(x.course)===course))throw Error("unknown group");
    }
    for(const {before,row} of u.changes){
      if(row.group!==group||row.dates.length!==1)throw Error("row");
      if(!before)schedule.lessons.push(row);
      else{
        const i=schedule.lessons.findIndex(l=>JSON.stringify(l)===JSON.stringify(before)&&l.group===group);
        if(i<0)throw Error("collision");
        schedule.lessons[i]={...before,...row};
      }
    }
    const allDays=schedule.lessons.flatMap(l=>l.dates||[]).sort();
    if(allDays.length&&schedule.lessons.every(l=>l.dates?.length)){
      const local=x=>x.split("-").reverse().join(".");
      schedule.meta.period={from:local(allDays[0]),to:local(allDays.at(-1))};
      if(Date.parse(allDays.at(-1))-Date.parse(allDays[0])>370*86400000)throw Error("row");
      const weeks=[];
      for(let d=new Date(allDays[0]);d<=new Date(allDays.at(-1));d.setUTCDate(d.getUTCDate()+1)){
        const stamp=d.toISOString().slice(0,10);
        if(!weeks.length||d.getUTCDay()===1)weeks.push({from:stamp,parity:weeks.length%2?"even":"odd"});
        weeks.at(-1).to=stamp;
      }
      schedule.weeks=weeks;
    }
    schedule.meta.updated=new Date().toISOString().slice(0,10);
  }else if(cutoff){
    if(!review||!direct||faculty!=="msu-cmc"||course!==1||cutoff!=="2026-12-20"||
       schedule.weeks.at(-1)?.to!=="2026-12-26")throw Error("format");
    const affected=new Set(schedule.groups.filter(g=>Number(g.course)===course).map(g=>g.id));
    const regular=schedule.lessons.filter(r=>affected.has(r.group)&&!r.dates);
    if(affected.size!==22||regular.length!==524||regular.some(r=>r.week!=="all"))throw Error("collision");
    // Materialize the approved teaching period without touching one-off assessments.
    for(const lesson of regular){
      lesson.dates=[];
      for(const week of schedule.weeks){
        const date=new Date(week.from);
        date.setUTCDate(date.getUTCDate()+(lesson.day-date.getUTCDay()+7)%7);
        const iso=date.toISOString().slice(0,10);
        if(iso<=week.to&&iso<cutoff)lesson.dates.push(iso);
      }
      if(!lesson.dates.length)throw Error("row");
    }
  }else if(session){
    if(!schedule.groups.some(g=>g.id===group&&Number(g.course)===course))throw Error("unknown group");
    for(const line of rows){
      const [date,time,subject,type,teacher,room]=line.split(";");
      const start=time==="?"?"":time;
      if(direct){
        if(!start||!room||!subject||line.split(";").length!==6||
           !/^20\d\d-\d\d-\d\d$/.test(date)||new Date(date).toISOString().slice(0,10)!==date||
           !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||
           !/^(экзамен|зач[её]т( с оценкой)?|консультация)$/i.test(type)||
           /[<>\u0000-\u001f\ufffd]/.test(line))throw Error("unsafe row");
        const weekday=new Date(date).getUTCDay()||7;
        if(schedule.lessons.some(l=>l.group===group&&(
           (l.dates?.includes(date)&&(!l.start||l.start===start||l.subject.trim().toLowerCase()===subject.trim().toLowerCase()||
             (l.end&&l.start<start&&start<l.end)))||
           (!l.dates&&l.day===weekday&&schedule.weeks?.some(w=>w.from<=date&&date<=w.to)&&
            (l.start||schedule.bells.find(b=>b.n===l.slot)?.start)===start))))throw Error("collision");
      }
      if(schedule.lessons.some(l=>l.group===group&&l.dates?.includes(date)&&
        (l.subject===subject||(start&&l.start===start&&/экзам|зач[её]т|консультац/i.test(l.type)))))throw Error("duplicate");
      const slot=schedule.bells.find(b=>b.start===start)?.n||null;
      schedule.lessons.push({group,dates:[date],start,end:"",day:new Date(date).getUTCDay()||7,slot,subject,type,room,teacher,week:"all",subgroup:null,elective:null,note:"",link:""});
    }
  }else{
    if ([...groups,...schedule.groups].some(g=>[g.id,g.title].some(v=>String(v).toLowerCase()===group.toLowerCase())) ||
        schedule.lessons.some(l=>l.group===group)) throw Error("duplicate");
    const taken=new Set();
    if(dated){
      if(!direct||!review||!Array.isArray(dated)||!dated.length||dated.length>60)throw Error("format");
      for(const row of dated){
        if(!row.subject||!row.dates?.length||row.start>=row.end)throw Error("row");
        for(const date of row.dates){
          const key=date+" "+row.start;
          if(taken.has(key)||new Date(date).getUTCDay()!==row.day)throw Error("collision");
          taken.add(key);
        }
        const {groupTitle,...lesson}=row;
        schedule.lessons.push({...lesson,group});
      }
    }
    for (const line of rows) {
      const fields=line.split(";").map(v=>v.trim());
      const [weekday,n,subject,type,teacher,room]=fields;
      const day=["пн","вт","ср","чт","пт","сб"].indexOf(weekday)+1;
      if (fields.length!==6 || fields.some(v=>v.length>150 || /[<>\u0000-\u001f\ufffd]/.test(v)) || !day ||
          !subject || !/^\d{1,2}$/.test(n) || !schedule.bells.some(b=>b.n===Number(n)) || taken.has(day+":"+Number(n))) throw Error("row");
      taken.add(day+":"+Number(n));
      schedule.lessons.push({group,day,slot:Number(n),subject,type,teacher,room,week:"all",subgroup:null,elective:null,note:"",link:"",start:"",end:""});
    }
    const g={id:group,title:dated?(dated[0]?.groupTitle||group):group,course,level:"бакалавриат",manual:true};
    schedule.groups.push(g);
    groups.push(g);
  }
  const tree=await git("git/trees",{base_tree:head.commit.tree.sha,tree:((session||cutoff)?[["schedule",schedule]]:[["schedule",schedule],["groups",groups]]).map(([name,data])=>({
    path:base+name+".json",mode:"100644",type:"blob",content:JSON.stringify(data)}))});
  const commit=await git("git/commits",{message:(review?"Расписание: ":"Бета: ")+faculty+" "+group,tree:tree.sha,parents:[head.sha]});
  if(review && direct){
    const ref=await git("git/refs/heads/main",{sha:commit.sha,force:false},"PATCH");
    if(ref.object?.sha!==commit.sha)throw Error("unconfirmed");
    return commit.sha;
  }
  if(review) {
    const branch="intake/"+crypto.randomUUID();
    await git("git/refs",{ref:"refs/heads/"+branch,sha:commit.sha});
    const pr=await git("pulls",{base:"main",head:branch,title:"Расписание "+faculty+" · "+course+" курс · "+group,
      body:"Проверить по оригиналу перед слиянием. Занятий: "+rows.length});
    return pr.html_url;
  }
  await git("git/refs/heads/beta",{sha:commit.sha,force:false},"PATCH");
  return rows.length;
}

export async function deliverDay(env,id,day){
  let sent;
  try {sent=await sendDayWidget(env,env.consoleCall||callTelegram,id,id,groupTitle,WEB_APP_URL,day);}
  catch {sent={ok:false,description:"widget delivery failed"};}
  const stats=(globalThis.SCHEDULE_WIDGET_STATS ||= {queries:0,last:"",data:""});
  stats.send={at:new Date().toISOString(),ok:Boolean(sent.ok),
    format:sent.ok?(sent.viaText?"text":sent.viaCard?"card":"widget"):"failed",
    error:String(sent.widgetError||sent.description||"").slice(0,160)};
  return sent;
}

async function myPairsText(env, tgId, day) {
  if (!tgId) return "Не получилось понять, кто нажал.";
  const v = JSON.parse(await dayPayload(env, tgId, day, groupTitle));
  const date = dateLabel(new Date(`${day}T00:00:00Z`));
  if (v.e === "group") return `Сначала выберите группу в приложении — откройте @FGPshedulebot.`;
  if (!v.l.length) return `📅 <b>${escape(date)}</b>${v.g ? ` · ${escape(v.g)}` : ""}\nПар нет 🎉`;
  const lines = v.l.map(([start, end, subject, room, flag]) =>
    flag === 1
      ? `<s>${start} ${escape(subject)}</s> — отменена`
      : `${start}–${end} ${escape(subject)}${room ? ` · ${flag === 2 ? "<b>" : ""}${escape(room)}${flag === 2 ? "</b>" : ""}` : ""}`
  );
  return [`📅 <b>${escape(date)}</b>${v.g ? ` · ${escape(v.g)}` : ""}`, ...lines].join("\n");
}

/** /say <id> текст — сообщение студенту от бота; его ответы неделю идут владельцу. */
async function sayCommand(env, text) {
  const m = /^\/say(?:@\w+)?\s+(\d{3,})\s+([\s\S]+)$/.exec(text.trim());
  if (!m) return "Как писать: <code>/say 123456789 текст</code>\nid есть в сообщении «📥 Расписание … · id …».";
  const [, id, body] = m;
  const res = await callTelegram(env.BOT_TOKEN, "sendMessage", {
    chat_id: id,
    text: `💬 Сообщение от команды :Расписания\n\n${body.trim()}\n\nОтветьте сюда — я передам.`,
  })
    .then((r) => r.json())
    .catch((error) => ({ ok: false, description: String(error) }));
  if (!res?.ok) return `Не доставлено: ${escape(res?.description || "ошибка")}. Возможно, он остановил бота.`;
  await env.STATS.prepare("CREATE TABLE IF NOT EXISTS owner_dialogs (tg_id INTEGER PRIMARY KEY, until INTEGER NOT NULL)").run();
  await env.STATS.prepare("INSERT INTO owner_dialogs (tg_id, until) VALUES (?, ?) ON CONFLICT(tg_id) DO UPDATE SET until = excluded.until")
    .bind(Number(id), Date.now() + 7 * 864e5)
    .run();
  const at = res.result?.date ? new Date(res.result.date*1000).toLocaleString("ru-RU",{timeZone:"Europe/Moscow"})+" МСК" : "";
  return ["✅ Отправлено",sender(await findPerson(env,id),{html:true}),at].filter(Boolean).join(" · ")+"\nЕго ответ придёт сюда.";
}

/** Файл от студента или владельца — на GitHub, в ветку inbox: оттуда его разбираем без доступа к серверу. */
async function sendToInbox(env, fileId, name, sender) {
  if (!env.GITHUB_TOKEN || !fileId) return false;
  const response = await fetch(`https://api.github.com/repos/${REPO}/dispatches`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.GITHUB_TOKEN}`,
      accept: "application/vnd.github+json",
      "content-type": "application/json",
      "user-agent": "fgp-schedule-bot",
    },
    body: JSON.stringify({ event_type: "inbox-file", client_payload: { file_id: fileId, name: String(name || "file").slice(0, 120), sender: String(sender || "").slice(0, 120) } }),
  });
  return response.ok;
}

/**
 * PDF в чате курса. Сам файл здесь не разобрать — парсер на Python живёт в
 * сборке на GitHub, поэтому файл уходит туда на проверку. Она ничего не
 * публикует: только решает, расписание это или методичка, и уже оттуда
 * владельцу приходит письмо — с кнопкой или без.
 */
async function offerUpdate(env, message, document) {
  const who = [message.from?.first_name, message.from?.last_name].filter(Boolean).join(" ");
  const username = message.from?.username ? ` @${message.from.username}` : "";
  const saved = await env.STATS.prepare(
    "INSERT INTO pending_pdfs (file_id, name, sender, created) VALUES (?, ?, ?, ?) RETURNING id"
  )
    .bind(document.file_id, document.file_name || "", who || "", new Date().toISOString())
    .first();
  if (!env.GITHUB_TOKEN) throw Error("missing token");
  const dispatched=await fetch(`https://api.github.com/repos/${REPO}/dispatches`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.GITHUB_TOKEN}`,
      accept: "application/vnd.github+json",
      "content-type": "application/json",
      "user-agent": "fgp-schedule-bot",
    },
    body: JSON.stringify({
      event_type: "probe-schedule",
      client_payload: {
        file_id: document.file_id,
        pending: String(saved.id),
        name: document.file_name || "",
        sender: `${who || "неизвестно"}${username}`,
        chat: message.chat.title || "чате",
      },
    }),
  });
  if(!dispatched.ok)throw Error("probe");
}

/* ---------- Запрет открывать расписание ---------- */

const DAY_MS = 24 * 60 * 60 * 1000;

const BLOCK_HELP = [
  "<b>Запрет открывать расписание</b> — у человека вместо пар экран с блокировкой.",
  "",
  "/block @ivanov 3 Спам в комментариях — на 3 дня",
  "/block 1144406244 — навсегда, по id",
  "/block 311гэу 1 — всей группе на день",
  "/block 3курс — всему курсу; ещё бывает маг1 и «все»",
  "/unblock @ivanov, /unblock 311гэу — снять",
  "/blocks — список",
].join("\n");

/**
 * Действует ли запрет — на человека или на всю его группу или курс.
 * Возвращает { until, reason } или null.
 */
async function appBan(env, userId, group = null) {
  if (!env.STATS) return null;
  const now = new Date().toISOString();
  if (userId) {
    const row = await env.STATS.prepare("SELECT reason, until FROM app_bans WHERE tg_id = ?")
      .bind(userId)
      .first();
    if (row && (!row.until || row.until > now)) return { until: row.until || null, reason: row.reason || "" };
  }
  if (group?.id) {
    const row = await env.STATS.prepare(
      `SELECT reason, until FROM app_group_bans
       WHERE grp IN (?, ?, '*') AND (until IS NULL OR until > ?) ORDER BY created DESC LIMIT 1`
    )
      .bind(group.id, courseOf(group), now)
      .first();
    if (row) return { until: row.until || null, reason: row.reason || "" };
  }
  return null;
}

async function blockCommand(env, text) {
  const [, who, ...rest] = glueCourse(String(text).trim()).split(/\s+/);
  if (!who) return BLOCK_HELP;
  // Группа, курс или «все» — ключи те же, что у объявлений.
  if (!who.startsWith("@") && !/^\d{5,}$/.test(who)) return blockGroups(env, who, rest);
  const person = await findPerson(env, who);
  if (!person?.tg_id) return `Не нашёл ${escape(who)}. Человек должен хоть раз открыть расписание.`;
  if (isOwner(env, person.tg_id)) return "Себя заблокировать нельзя.";

  let days = null;
  if (rest[0] && /^\d{1,4}$/.test(rest[0])) days = Number(rest.shift());
  const reason = rest.join(" ").slice(0, 200);
  const until = days ? new Date(Date.now() + days * DAY_MS).toISOString() : null;
  await env.STATS.prepare(
    `INSERT INTO app_bans (tg_id, name, username, reason, created, until) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(tg_id) DO UPDATE SET name = excluded.name, username = excluded.username,
       reason = excluded.reason, created = excluded.created, until = excluded.until`
  )
    .bind(person.tg_id, person.name || null, person.username || null, reason, new Date().toISOString(), until)
    .run();
  return [
    `⛔ ${sender(person,{html:true})} — расписание закрыто ${until ? `на ${days} дн.` : "навсегда"}.`,
    reason ? `Причина: ${escape(reason)}` : null,
    `Снять: /unblock ${person.username ? `@${escape(person.username)}` : person.tg_id}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** /block 311гэу 3 причина — закрывает расписание всей группе или курсу. */
async function blockGroups(env, target, rest) {
  const resolved = await resolveTargets(target);
  if (resolved.error) return resolved.error;
  let days = null;
  if (rest[0] && /^\d{1,4}$/.test(rest[0])) days = Number(rest.shift());
  const reason = rest.join(" ").slice(0, 200);
  const until = days ? new Date(Date.now() + days * DAY_MS).toISOString() : null;
  const now = new Date().toISOString();
  await env.STATS.batch(
    resolved.ids.map((grp) =>
      env.STATS.prepare(
        `INSERT INTO app_group_bans (grp, reason, created, until) VALUES (?, ?, ?, ?)
         ON CONFLICT(grp) DO UPDATE SET reason = excluded.reason, created = excluded.created, until = excluded.until`
      ).bind(grp, reason, now, until)
    )
  );
  return [
    `⛔ ${escape(resolved.ids.map(targetLabel).join(", "))} — расписание закрыто ${until ? `на ${days} дн.` : "навсегда"}.`,
    reason ? `Причина: ${escape(reason)}` : null,
    `Снять: /unblock ${escape(target)}`,
  ]
    .filter(Boolean)
    .join("\n");
}

async function unblockCommand(env, text) {
  const who = glueCourse(String(text).trim()).split(/\s+/)[1];
  if (!who) return "Укажите кого: /unblock @ivanov. Список — /blocks";
  if (!who.startsWith("@") && !/^\d{5,}$/.test(who)) {
    const resolved = await resolveTargets(who);
    if (resolved.error) return resolved.error;
    const done = await env.STATS.batch(
      resolved.ids.map((grp) => env.STATS.prepare("DELETE FROM app_group_bans WHERE grp = ?").bind(grp))
    );
    const removed = done.reduce((sum, r) => sum + (r.meta?.changes || 0), 0);
    return removed ? `Расписание снова открыто: ${escape(resolved.ids.map(targetLabel).join(", "))}.` : "Эти группы не заблокированы.";
  }
  const person = await findPerson(env, who);
  if (!person?.tg_id) return `Не нашёл ${escape(who)}.`;
  const result = await env.STATS.prepare("DELETE FROM app_bans WHERE tg_id = ?").bind(person.tg_id).run();
  return result.meta?.changes
    ? `${sender(person,{html:true})} снова может открывать расписание.`
    : "Этот человек не заблокирован.";
}

async function blocksList(env) {
  const { results = [] } = await env.STATS.prepare(
    `SELECT tg_id, name, username, reason, until FROM app_bans
     WHERE until IS NULL OR until > ? ORDER BY created DESC LIMIT 60`
  )
    .bind(new Date().toISOString())
    .all();
  const { results: groups = [] } = await env.STATS.prepare(
    `SELECT grp, reason, until FROM app_group_bans
     WHERE until IS NULL OR until > ? ORDER BY created DESC LIMIT 60`
  )
    .bind(new Date().toISOString())
    .all();
  if (!results.length && !groups.length) return `${BLOCK_HELP}\n\nЗаблокированных нет.`;
  const list = results.map(
    (b) =>
      `⛔ ${sender(b,{html:true})} · ${b.until ? `до ${b.until.slice(0, 10)}` : "навсегда"}${b.reason ? ` · ${escape(b.reason)}` : ""}`
  );
  const groupList = groups.map(
    (b) => `⛔ ${escape(targetLabel(b.grp))} · ${b.until ? `до ${b.until.slice(0, 10)}` : "навсегда"}${b.reason ? ` · ${escape(b.reason)}` : ""}`
  );
  return [BLOCK_HELP, "", ...groupList, ...list].join("\n");
}

/* ---------- Замены на дату ---------- */

const CHANGE_HELP = [
  "<b>Замены</b> — меняют пару на одну дату в приложении и в расписании в чатах.",
  "",
  "/change 3курс преп Пфандер 22.09 3 на Батурина В.Н. — другой преподаватель",
  "/change 3курс преп Пфандер 27.09 3-4 с 12:00 — сдвиг времени (обе пары)",
  "/change 311гэу 22.09 3 ауд 614 — другая аудитория",
  "/unchange 7 — убрать замену, /unchange 7,8 — несколько",
  "",
  "Порядок: кому, [преп Фамилия — чью пару], день, номера пар, что меняем. Можно совместить: «на Батурина В.Н. с 12:00 ауд 614». Остальные слова — пометка на карточке.",
].join("\n");

async function handleChange(env, text) {
  const body = glueCourse(text.replace(/^\/change(@\w+)?/, "").trim());
  if (!body) {
    const { results = [] } = await env.STATS.prepare(
      `SELECT * FROM changes WHERE removed = 0 AND day >= ? ORDER BY day, id LIMIT 30`
    )
      .bind(iso(today()))
      .all();
    const list = results.map((c) => `№${c.id} · ${escape(targetLabel(c.grp))} · ${dateLabel(new Date(`${c.day}T00:00:00Z`))} · ${slotsLabel(c.slots.split(",").map(Number))}${c.from_teacher ? ` · ${escape(c.from_teacher)}` : ""} → ${escape(changeLabel(c))}`);
    return [CHANGE_HELP, "", list.length ? list.join("\n") : "Замен впереди нет."].join("\n");
  }

  const words = body.split(/\s+/);
  const target = words.shift();
  let fromTeacher = "";
  if (words[0] && TEACHER_WORDS.has(words[0].toLowerCase())) {
    words.shift();
    fromTeacher = (words.shift() || "").replace(/ё/g, "е").replace(/Ё/g, "Е");
    if (words[0] && /^[А-ЯЁ]\.\s*[А-ЯЁ]?\.?$/.test(words[0])) words.shift();
  }
  const date = parseDay(words.shift() || "");
  if (!date) return `Не понял день.\n\n${CHANGE_HELP}`;
  if (date < today()) return "Эта дата уже прошла.";
  if (!words[0] || !SLOT_LIST.test(words[0])) return `Нужны номера пар.\n\n${CHANGE_HELP}`;
  const slots = parseSlots(words.shift());
  if (slots.some((n) => n < 1 || n > 7)) return "Номера пар — от 1 до 7.";

  const change = { teacher: "", room: "", start: "" };
  const note = [];
  const KEYS = new Set(["на", "с", "ауд"]);
  while (words.length) {
    const word = words.shift();
    const key = word.toLowerCase();
    if (key === "с" && /^\d{1,2}[:.]\d{2}$/.test(words[0] || "")) {
      const [h, m] = words.shift().split(/[:.]/);
      change.start = `${h.padStart(2, "0")}:${m}`;
    } else if (key === "ауд" && words[0]) {
      change.room = words.shift();
    } else if (key === "на" && words[0]) {
      const name = [];
      while (words.length && !KEYS.has(words[0].toLowerCase()) && name.length < 3) name.push(words.shift());
      change.teacher = name.join(" ");
    } else {
      note.push(word);
    }
  }
  if (!change.teacher && !change.room && !change.start) return `Что меняем? «на Фамилия», «с 12:00» или «ауд 614».\n\n${CHANGE_HELP}`;
  const reason = note.join(" ") || (change.teacher ? "Замена преподавателя" : change.start ? "Перенос времени" : "Другая аудитория");
  if (reason.length > 200) return "Пометка слишком длинная: до 200 знаков.";

  const resolved = await resolveTargets(target);
  if (resolved.error) return resolved.error;

  const stamp = new Date().toISOString();
  const created = await env.STATS.batch(
    resolved.ids.map((grp) =>
      env.STATS.prepare(
        `INSERT INTO changes (grp, day, slots, from_teacher, teacher, room, start, reason, created)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`
      ).bind(grp, iso(date), slots.join(","), fromTeacher, change.teacher, change.room, change.start, reason, stamp)
    )
  );
  const numbers = created.map((r) => r.results[0].id);
  return [
    `Замена: ${escape(resolved.ids.map(targetLabel).join(", "))} · ${dateLabel(date)} · ${slotsLabel(slots)}${fromTeacher ? ` · пары ${escape(fromTeacher)}` : ""} → ${escape(changeLabel(change))} · «${escape(reason)}».`,
    `Убрать: /unchange ${numbers.join(",")}`,
  ].join("\n");
}

function changeLabel(c) {
  return [c.teacher && `ведёт ${c.teacher}`, c.start && `с ${c.start}`, c.room && `ауд. ${c.room}`].filter(Boolean).join(", ");
}

async function handleUnchange(env, text) {
  const ids = [...new Set(text.replace(/^\/unchange(@\w+)?/, "").split(/[\s,]+/).map(Number).filter(Boolean))];
  if (!ids.length) return "Укажите номер: /unchange 7. Список — /change";
  const done = await env.STATS.batch(
    ids.map((id) => env.STATS.prepare("UPDATE changes SET removed = 1 WHERE id = ? AND removed = 0").bind(id))
  );
  const removed = done.reduce((sum, r) => sum + (r.meta?.changes || 0), 0);
  return removed ? `Убрано замен: ${removed}.` : "Таких действующих замен нет.";
}

/* ---------- Отмена по преподавателю ---------- */

const TEACHER_WORDS = new Set(["преп", "препод", "преподаватель", "преподавателя"]);
const WEEK_CODES = { odd: 1, even: 2 };

/** «Шестова» и «шестова», «Королёва» и «Королева» — одно и то же. */
const nameKey = (text) => String(text).toLowerCase().replace(/ё/g, "е").replace(/[.\s]/g, "");

/**
 * /cancel преп Шестова [Т.Л.] 14.09 [3-4] [причина] — находит по указателю
 * все пары преподавателя в этот день и отменяет именно их: предмет и
 * подгруппу, а не всю пару группы.
 */
async function cancelByTeacher(env, words, target = null) {
  // Адресат перед «преп» — группы и курсы, как в /notice. Разбираем до
  // указателя: на опечатку в группе ответ нужен раньше, чем поиск фамилии.
  let allowed = null;
  if (target) {
    const resolved = await resolveTargets(target);
    if (resolved.error) return resolved.error;
    if (!resolved.ids.includes("*")) {
      const groups = await loadGroups();
      allowed = new Set(
        groups
          .filter((g) => resolved.ids.includes(g.id) || resolved.ids.includes(courseKey(g.level, g.course)))
          .map((g) => g.id)
      );
    }
  }
  const whom = target && allowed ? ` у ${escape(glueCourse(target))}` : "";

  const dayAt = words.findIndex((word, i) => i > 0 && parseDay(word));
  if (!words.length || dayAt < 1) {
    return `Нужны фамилия и день: /cancel преп Шестова 14.09 Заболела\n\n${CANCEL_HELP}`;
  }
  const nameWords = words.slice(0, dayAt);
  const date = parseDay(words[dayAt]);
  if (date < today()) return "Эта дата уже прошла.";
  if (date.getUTCDay() === 0) return `${dateLabel(date)} — пар нет.`;

  let rest = words.slice(dayAt + 1);
  let slots = [];
  if (rest[0] && SLOT_LIST.test(rest[0])) {
    slots = parseSlots(rest[0]);
    if (slots.some((n) => n < 1 || n > 7)) return "Номера пар — от 1 до 7.";
    rest = rest.slice(1);
  }
  const reason = rest.join(" ");
  if (reason.length > 200) return "Причина слишком длинная: до 200 знаков.";

  let index;
  try {
    const response = await fetch(`${WEB_APP_URL}data/teachers.json`, {
      cf: { cacheTtl: 300, cacheEverything: true },
    });
    if (!response.ok) throw new Error(response.status);
    index = await response.json();
  } catch {
    return "Не удалось загрузить список преподавателей. Попробуйте позже.";
  }

  // Фамилия — первое слово, остальное — инициалы, если указаны.
  const surname = nameKey(nameWords[0]);
  const initials = nameKey(nameWords.slice(1).join(""));
  const people = index.teachers.map((name, i) => {
    const [last, ...tail] = name.split(" ");
    return { i, name, last: nameKey(last), initials: nameKey(tail.join("")) };
  });
  let found = people.filter((p) => p.last === surname);
  // Точной нет — по началу фамилии, но не по двум буквам.
  if (!found.length && surname.length >= 4) found = people.filter((p) => p.last.startsWith(surname));
  if (initials) found = found.filter((p) => p.initials.startsWith(initials));

  const typed = escape(nameWords.join(" "));
  if (!found.length) return `Не нашёл преподавателя «${typed}» в расписании.`;
  if (found.length > 1) {
    const names = found.map((p) => p.name).join(", ");
    return `Под «${typed}» подходят: ${escape(names)}\nУточните инициалы, например: /cancel преп ${escape(found[0].name)} ${words[dayAt]}`;
  }
  const teacher = found[0];

  // Указатель общий на все факультеты: у каждого своя чётность недель, а у
  // расписаний по датам (код недели 3) — список дней от 1 января.
  const epoch = index.epoch ? Date.parse(`${index.epoch}T00:00:00Z`) : 0;
  const dayNumber = Math.round((date.getTime() - epoch) / 86400000);
  const parities = new Map();
  const parityFor = (tenant) => {
    if (!parities.has(tenant)) parities.set(tenant, parityOf(index.tenants?.[tenant]?.weeks || index.weeks, date));
    return parities.get(tenant);
  };
  const lessons = index.lessons.filter(([t, , day, slot, week, , , tenant = 0, days = []]) => {
    if (t !== teacher.i || day !== date.getUTCDay()) return false;
    if (slots.length && !slots.includes(slot)) return false;
    if (week === 3) return days.includes(dayNumber);
    const parity = parityFor(tenant);
    return week === 0 || parity === null || week === WEEK_CODES[parity];
  });
  const scoped = allowed ? lessons.filter(([, g]) => allowed.has(index.groups[g])) : lessons;
  const when = `${dateLabel(date)}${slots.length ? `, ${slotsLabel(slots)}` : ""}`;
  if (!lessons.length) return `У ${escape(teacher.name)} ${when} пар по расписанию нет.`;
  if (!scoped.length) {
    // Пары у него есть, но у других — подскажем у каких, чтобы не гадать.
    const elsewhere = [...new Set(lessons.map(([, g]) => index.groups[g]))].join(", ");
    return `У ${escape(teacher.name)} ${when}${whom} пар нет. В этот день пары у групп: ${escape(elsewhere)}.`;
  }

  // Одна запись на группу, предмет и подгруппу — со всеми парами дня.
  const groups = new Map();
  for (const [, g, , slot, , s, subgroup] of scoped) {
    const key = `${g}|${s}|${subgroup}`;
    if (!groups.has(key)) {
      groups.set(key, { grp: index.groups[g], subject: index.subjects[s], subgroup, slots: [] });
    }
    groups.get(key).slots.push(slot);
  }
  const items = [...groups.values()].sort((a, b) => a.grp.localeCompare(b.grp, "ru", { numeric: true }));

  const stamp = new Date().toISOString();
  const created = await env.STATS.batch(
    items.map((item) =>
      env.STATS.prepare(
        `INSERT INTO cancels (grp, day, slots, reason, created, subject, subgroup, teacher)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`
      ).bind(
        item.grp,
        iso(date),
        [...new Set(item.slots)].sort((a, b) => a - b).join(","),
        reason,
        stamp,
        item.subject,
        item.subgroup,
        teacher.name
      )
    )
  );
  const numbers = created.map((r) => r.results[0].id);

  const lines = items.map((item) => {
    const pairs = slotsLabel([...new Set(item.slots)].sort((a, b) => a - b));
    const sub = item.subgroup ? ` (гр. ${item.subgroup})` : "";
    return `• ${escape(item.grp)} — ${escape(item.subject)}${sub} · ${pairs}`;
  });
  return [
    `Отменены пары ${escape(teacher.name)}${whom} · ${dateLabel(date)}${reason ? ` · ${escape(reason)}` : ""}:`,
    ...lines,
    "",
    "В приложении и в расписании в чатах они уже зачёркнуты.",
    `${numbers.length > 1 ? "Вернуть все" : "Вернуть"}: /uncancel ${numbers.join(",")}`,
  ].join("\n");
}

async function handleUncancel(env, text) {
  // Номера через запятую или пробел: отмена по преподавателю даёт несколько.
  const ids = [...new Set(text.replace(/^\/uncancel(@\w+)?/, "").split(/[\s,]+/).map(Number).filter(Boolean))];
  if (!ids.length) return "Укажите номер: /uncancel 7 или /uncancel 7,8,9. Список — /cancel";
  if (ids.length > 50) return "За раз — не больше 50 номеров.";

  const results = await env.STATS.batch(
    ids.map((id) => env.STATS.prepare("UPDATE cancels SET removed = 1 WHERE id = ? AND removed = 0").bind(id))
  );
  const done = ids.filter((_, i) => results[i].meta?.changes);
  const missing = ids.filter((id) => !done.includes(id));
  if (ids.length === 1) {
    return done.length ? `Отмена №${ids[0]} снята — пара снова в расписании.` : `Действующей отмены №${ids[0]} нет.`;
  }
  const lines = [];
  if (done.length) lines.push(`Сняты отмены: ${done.map((n) => `№${n}`).join(", ")} — пары снова в расписании.`);
  if (missing.length) lines.push(`Не было действующих: ${missing.map((n) => `№${n}`).join(", ")}.`);
  return lines.join("\n");
}

/** `/notice` без текста — список действующих; с текстом — новое объявление. */
async function handleNotice(env, text) {
  const body = glueCourse(text.replace(/^\/notice(@\w+)?/, "").trim());
  const now = new Date();

  if (!body) {
    const { results = [] } = await env.STATS.prepare(
      "SELECT id, grp, text, expires, color FROM notices WHERE expires > ? ORDER BY id DESC LIMIT 30"
    )
      .bind(now.toISOString())
      .all();
    const people = await peopleLabels(env, results.map((n) => n.grp));
    const list = results.map(
      (n) =>
        `${COLOR_DOT[n.color] || COLOR_DOT.yellow} №${n.id} · ${escape(targetLabel(n.grp, people))} · до ${n.expires.slice(5, 10)}\n${escape(n.text)}`
    );
    return [NOTICE_HELP, "", list.length ? list.join("\n\n") : "Действующих объявлений нет."].join("\n");
  }

  const [target] = body.split(/\s+/);
  let message = body.slice(target.length).trim();
  let color = "yellow";
  const colorWord = (message.split(/\s+/)[0] || "").toLowerCase();
  if (NOTICE_COLORS.has(colorWord)) {
    color = NOTICE_COLORS.get(colorWord);
    message = message.slice(colorWord.length).trim();
  } else if (colorWord.startsWith("#")) {
    return `Не знаю цвет «${escape(colorWord)}». Цвета: #жёлтый, #красный, #зелёный, #синий, #серый.`;
  }
  if (!message) return `Не хватает текста.\n\n${NOTICE_HELP}`;
  if (message.length > 500) return "Слишком длинно: до 500 знаков.";

  const resolved = await resolveTargets(target, env);
  if (resolved.error) return resolved.error;
  const { ids } = resolved;

  const expires = new Date(now.getTime() + NOTICE_DAYS * 86400000);
  const created = await env.STATS.batch(
    ids.map((grp) =>
      env.STATS.prepare(
        "INSERT INTO notices (grp, text, created, expires, color) VALUES (?, ?, ?, ?, ?) RETURNING id"
      ).bind(grp, message, now.toISOString(), expires.toISOString(), color)
    )
  );
  const numbers = created.map((r) => r.results[0].id);
  const people = await peopleLabels(env, ids);
  const whom = ids.map((id) => targetLabel(id, people)).join(", ");
  const onlyPeople = ids.every((id) => id.startsWith("user:"));
  return [
    `${COLOR_DOT[color]} Готово: объявление для ${escape(whom)}, висит до ${expires.toISOString().slice(0, 10)}.`,
    onlyPeople
      ? "Появится у человека при следующем открытии приложения. В расписание для чатов личные объявления не попадают."
      : "Появится у студентов при следующем открытии приложения и в расписании в чатах.",
    `Снять: ${numbers.map((n) => `/unnotice ${n}`).join(", ")}`,
  ].join("\n");
}

function targetLabel(grp, people = new Map()) {
  if (grp === "*") return "всех групп";
  if (grp.startsWith("uni:")) return `всего вуза «${grp.slice(4)}»`;
  if (grp.startsWith("user:")) return people.get(grp) || `id ${grp.slice(5)}`;
  return grp.startsWith("курс:") ? courseLabel(grp) : grp;
}

/** «user:123» → «@ivanov» или имя — для ответов владельцу. */
async function peopleLabels(env, keys) {
  const ids = [...new Set(keys.filter((k) => k.startsWith("user:")).map((k) => k.slice(5)))];
  const labels = new Map();
  for (const id of ids) {
    const person = await findPerson(env, id);
    labels.set(`user:${id}`, person?.username ? `@${person.username}` : person?.name || `id ${id}`);
  }
  return labels;
}

async function handleUnnotice(env, text) {
  const arg = (text.split(/\s+/)[1] || "").toLowerCase();
  if (["все", "всё", "all"].includes(arg)) {
    const now = new Date().toISOString();
    const result = await env.STATS.prepare("UPDATE notices SET expires = ? WHERE expires > ?")
      .bind(now, now)
      .run();
    const count = result.meta?.changes || 0;
    return count ? `Сняты все объявления: ${count}.` : "Действующих объявлений нет.";
  }

  const id = Number(arg);
  if (!id) return "Укажите номер: /unnotice 12. Список — /notice";
  const result = await env.STATS.prepare(
    "UPDATE notices SET expires = ? WHERE id = ? AND expires > ?"
  )
    .bind(new Date().toISOString(), id, new Date().toISOString())
    .run();
  return result.meta?.changes ? `Объявление №${id} снято.` : `Действующего объявления №${id} нет.`;
}

/* ---------- Сторож своего сервера ---------- */

/**
 * Работает в Cloudflare — то есть вне сервера, и скажет о беде, даже когда
 * сервер лежит целиком. О каждой беде пишет один раз, когда она началась,
 * и ещё раз — когда прошла; иначе сообщения шли бы каждую минуту.
 */
async function watchServer(env) {
  if (!env.STATS || !env.OWNER_ID) return;
  await env.STATS.prepare("CREATE TABLE IF NOT EXISTS watch (key TEXT PRIMARY KEY, since TEXT NOT NULL, fails INTEGER NOT NULL DEFAULT 1)").run();
  // Чистые проверки подряд после тревоги: «прошло» пишем, только когда их
  // набралось WATCH_CALM — иначе моргающая сеть давала бы тревогу и «прошло»
  // каждые четверть часа.
  await env.STATS.prepare("CREATE TABLE IF NOT EXISTS watch_calm (key TEXT PRIMARY KEY, oks INTEGER NOT NULL DEFAULT 0)").run();

  const problems = new Map();
  let health = null;
  try {
    const res = await fetch(`${MOVED_TO}/healthz`, { signal: AbortSignal.timeout(12000) });
    health = res.ok ? await res.json() : null;
    if (!health?.ok) problems.set("down", `Сервер отвечает с ошибкой (код ${res.status}).`);
  } catch {
    problems.set("down", "Сервер не отвечает: приложение не получает отмены, домашку и очереди, бот молчит.");
  }
  if (health?.ok) {
    if (health.tickAge !== null && health.tickAge > 240) problems.set("tick", "На сервере встала минутная задача: напоминания и рассылки не уходят.");
    if (health.telegramOk === false) problems.set("telegram-out", "Сервер не достаёт до Telegram: напоминания и ответы бота не уходят.");
    if (health.diskFree !== null && health.diskFree < 10) problems.set("disk", `На диске сервера осталось ${health.diskFree}% места.`);
    if (health.backupAge !== null && health.backupAge > 36) problems.set("backup", `Ночная копия базы не делалась ${health.backupAge} ч.`);
  }

  // Доходят ли до бота сообщения от Telegram — раз в пять минут.
  if (new Date().getUTCMinutes() % 5 === 0) {
    const info = await callTelegram(env.BOT_TOKEN, "getWebhookInfo", {}).catch(() => null);
    // callTelegram отдаёт сам ответ fetch — JSON читаем отдельно.
    const result = info ? (await info.json().catch(() => ({})))?.result : null;
    (globalThis.SCHEDULE_WIDGET_STATS ||= { queries: 0, last: "", data: "" }).webhook = result ? { allowed: result.allowed_updates || "все по умолчанию", error: result.last_error_message || "" } : null;
    // Запросы виджетов («листать дни») приходят как widget_query. Если вебхук
    // настроен с фильтром типов без него — Telegram их не присылает вовсе.
    if (result?.url && Array.isArray(result.allowed_updates) && result.allowed_updates.length && !result.allowed_updates.includes("widget_query") && env.WEBHOOK_SECRET) {
      await callTelegram(env.BOT_TOKEN, "setWebhook", {
        url: result.url,
        secret_token: env.WEBHOOK_SECRET,
        allowed_updates: [...result.allowed_updates, "widget_query"],
      }).catch(() => {});
    }
    if (result) {
      const fresh = result.last_error_date && Date.now() / 1000 - result.last_error_date < 360;
      if (result.pending_update_count > 5 || (fresh && result.pending_update_count > 0)) {
        problems.set("telegram-in", `Сообщения от Telegram не доходят до бота: в очереди ${result.pending_update_count}. ${result.last_error_message || ""}`.trim());
      }
    }
  }

  const { results: known = [] } = await env.STATS.prepare("SELECT key, fails FROM watch").all();
  const before = new Map(known.map((row) => [row.key, row.fails]));
  const send = (text) => callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: env.OWNER_ID, text }).catch(() => {});

  // Сеть до сервера иногда моргает на минуту-две — это не авария. Пишем,
  // только если проблема держится WATCH_ALARM проверок подряд (пять минут).
  // Очередь Telegram проверяется раз в пять минут — по ней хватает двух.
  const threshold = (key) => (key === "telegram-in" ? 2 : WATCH_ALARM);
  for (const [key, text] of problems) {
    const fails = (before.get(key) || 0) + 1;
    await env.STATS.prepare(
      "INSERT INTO watch (key, since, fails) VALUES (?, ?, 1) ON CONFLICT(key) DO UPDATE SET fails = fails + 1"
    )
      .bind(key, new Date().toISOString())
      .run();
    await env.STATS.prepare("DELETE FROM watch_calm WHERE key = ?").bind(key).run();
    if (fails === threshold(key)) await send(`🚨 Сторож: ${text}`);
  }
  for (const [key, fails] of before) {
    if (problems.has(key) || (key === "telegram-in" && new Date().getUTCMinutes() % 5 !== 0)) continue;
    if (fails < threshold(key)) {
      // Тревоги не было — забываем молча.
      await env.STATS.prepare("DELETE FROM watch WHERE key = ?").bind(key).run();
      continue;
    }
    // Тревога была: ждём WATCH_CALM чистых проверок подряд, потом «прошло».
    await env.STATS.prepare("INSERT INTO watch_calm (key, oks) VALUES (?, 1) ON CONFLICT(key) DO UPDATE SET oks = oks + 1")
      .bind(key)
      .run();
    const calm = await env.STATS.prepare("SELECT oks FROM watch_calm WHERE key = ?").bind(key).first();
    if ((calm?.oks || 0) >= (key === "telegram-in" ? 1 : WATCH_CALM)) {
      await env.STATS.batch([
        env.STATS.prepare("DELETE FROM watch WHERE key = ?").bind(key),
        env.STATS.prepare("DELETE FROM watch_calm WHERE key = ?").bind(key),
      ]);
      await send(`✅ Сторож: прошло — ${WATCH_NAMES[key] || key}.`);
    }
  }
}

// Сторож: сколько проверок подряд (по минуте) должна держаться проблема (15 минут —
// короткие моргания сети владельца не тревожат),
// чтобы написать, и сколько чистых подряд — чтобы написать «прошло».
const WATCH_ALARM = 15;
const WATCH_CALM = 10;

const WATCH_NAMES = {
  down: "сервер снова отвечает",
  tick: "минутная задача снова работает",
  "telegram-out": "сервер снова достаёт до Telegram",
  "telegram-in": "сообщения от Telegram снова доходят",
  disk: "места на диске снова хватает",
  backup: "копия базы сделана",
};

// Бот переехал на свой сервер. Старый адрес в Cloudflare остаётся
// переходником: приложения, которые ещё держат в кэше прежнюю версию,
// стучатся сюда — и их запросы уходят на новый сервер, в ту же базу.
const MOVED_TO = "https://api.bodryash.ru";

// Для проверки на копии базы (без Telegram).
export { runAlerts, scanAlerts, watchSchedules, dueReminders, deliverReminders, sendReminders };

const telegramApi=callTelegram;
export default {
  async fetch(request, env) {
    // Scoped to this one update. Concurrent students never inherit an owner's panel.
    let callTelegram=telegramApi;
    const url = new URL(request.url);
    if (!OWN_SERVER && MOVED_TO) {
      const body = request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer();
      return fetch(`${MOVED_TO}${url.pathname}${url.search}`, { method: request.method, headers: request.headers, body });
    }

    if (url.pathname === "/app/subscription" && request.method === "POST") {
      const body = await request.json().catch(() => null);
      const user = typeof body?.initData === "string" ? await verifyInitData(body.initData, env.BOT_TOKEN) : null;
      if (user?.id && !isOwner(env, user.id) && await env.STATS.prepare("SELECT 1 FROM forum_settings WHERE key = ?").bind("schedule_restriction:" + user.id).first()) {
        return jsonReply({ ok: false, error: "schedule_unavailable" });
      }
      if (request.headers.get("Origin") !== new URL(BETA_URL).origin || (user && new URLSearchParams(body.initData).get("web") === "1")) {
        return jsonReply({ ok: true, subscribed: true });
      }
      if (!user?.id) return jsonReply({ ok: false, error: "unauthorized" });
      const subscribed = await raspnoteSubscription(env, user.id);
      return jsonReply(subscribed === null
        ? { ok: false, error: "subscription_unavailable" }
        : { ok: true, subscribed });
    }

    if (url.pathname === "/winter-theme" && request.method === "GET") {
      return jsonReply({ ok: true, enabled: await winterEnabled(env) });
    }

    // Подписка на расписание в календаре телефона — см. ics.js.
    if (url.pathname.startsWith("/ics/")) {
      if (request.method === "GET" || request.method === "HEAD") {
        // Отмены и замены знает только бот — отдаём их календарю.
        const since = iso(addDays(today(), -14));
        const active = async (sql) => {
          const { results = [] } = await env.STATS.prepare(sql).bind(since).all();
          return results.map((r) => ({ ...r, slots: r.slots ? r.slots.split(",").map(Number) : [] }));
        };
        return handleIcs(url, request, {
          cancels: () => active("SELECT grp, day, slots, reason, subject, subgroup FROM cancels WHERE removed = 0 AND day >= ?"),
          changes: () => active("SELECT grp, day, slots, from_teacher, teacher, room, start, reason FROM changes WHERE removed = 0 AND day >= ?"),
          courseOf,
        });
      }
      // iPhone перед подпиской проверяет, не CalDAV ли это (PROPFIND). Ответ
      // «200 ok» сбивал его с толку: «не удалось выполнить проверку».
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }

    // Приложение спрашивает объявления своей группы. Сайт на другом адресе,
    // поэтому разрешаем чтение отовсюду: здесь только публичные тексты.
    // GET — от старых версий приложения, которые Telegram ещё держит в кэше.
    // POST — с подписью Telegram в теле: по ней понимаем, староста ли это.
    // В адрес подпись не кладём — адреса оседают в журналах.
    if (url.pathname === "/notices" && (request.method === "GET" || request.method === "POST")) {
      let source = url.searchParams;
      let initData = "";
      if (request.method === "POST") {
        try {
          const body = JSON.parse(await request.text());
          source = new Map(Object.entries(body).map(([k, v]) => [k, v == null ? null : String(v)]));
          initData = body.initData || "";
        } catch {
          source = new Map();
        }
      }
      const group = {
        id: source.get("group"),
        level: source.get("level"),
        course: Number(source.get("course")) || null,
      };
      // Без объявлений, отмен и домашки расписание всё равно должно открыться.
      const range = homeworkRange(source.get("from"), source.get("to"));
      const user = initData ? await verifyInitData(initData, env.BOT_TOKEN).catch(() => null) : null;
      const ban = await appBan(env, user?.id || null, group).catch(() => null);
      if (ban) {
        return new Response(JSON.stringify({ ban }), {
          headers: {
            "content-type": "application/json; charset=utf-8",
            "access-control-allow-origin": "*",
            "cache-control": "no-store",
          },
        });
      }
      const [notices, cancels, changes, homework, canEdit, commenter, deadlines, polls, rooms, lnotes] = await Promise.all([
        activeNotices(env, group, user?.id).catch(() => []),
        activeCancels(env, group).catch(() => []),
        activeChanges(env, group).catch(() => []),
        groupHomework(env, group.id, range).catch(() => []),
        user ? canEditHomework(env, initData, group.id).catch(() => false) : false,
        user ? canComment(env, user, group.id).catch(() => false) : false,
        groupDeadlines(env, group.id).catch(() => []),
        groupPolls(env, group.id, user?.id).catch(() => []),
        roomOverrides(env, group.id).catch(() => []),
        lessonNotes(env, group.id).catch(() => []),
      ]);
      // Счётчики комментариев — только своей группе: чужим они ни к чему.
      const comments = commenter ? await commentCounts(env, group.id, range).catch(() => []) : [];
      const theme = await themeFor(env, user?.id, group).catch(() => "");
      const important = await importantList(env).catch(() => []);
      const hello = await helloFor(env, user?.id, group).catch(() => "");
      // Сколько человек из группы уже пользуются расписанием (выбрали её).
      const members = await env.STATS.prepare("SELECT COUNT(*) AS n FROM people WHERE grp = ?").bind(group.id).first().then((r) => r?.n || 0).catch(() => 0);
      const payload = { notices, cancels, changes, theme, hello, important, owner: Boolean(user && isOwner(env, user.id)), homework, canEdit, canComment: commenter, comments, deadlines, polls, rooms, lnotes, members };
      return new Response(JSON.stringify(payload), {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "access-control-allow-origin": "*",
          // Ответ с правами старосты — личный, общий кэш его не должен хранить.
          "cache-control": request.method === "GET" ? "public, max-age=60" : "no-store",
        },
      });
    }

    // Домашка другой недели — когда её пролистали. Читать может любой:
    // домашку и так видит вся группа, подпись здесь не нужна.
    if (url.pathname === "/homework/list" && request.method === "POST") {
      let homework = [];
      let comments = [];
      try {
        const body = JSON.parse(await request.text());
        const groupId = String(body.group || "");
        const range = homeworkRange(body.from, body.to);
        homework = await groupHomework(env, groupId, range);
        // Счётчики комментариев следующей недели — тем же запросом, своей группе.
        const user = body.initData ? await verifyInitData(body.initData, env.BOT_TOKEN) : null;
        if (user && (await canComment(env, user, groupId))) {
          comments = await commentCounts(env, groupId, range);
        }
      } catch {
        // Не догрузилось — пары всё равно на месте, просто без домашки.
      }
      return new Response(JSON.stringify({ homework, comments }), {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "access-control-allow-origin": "*",
          "cache-control": "no-store",
        },
      });
    }

    // Аватарка автора под своим именем: фото профиля из Telegram. У анонимов и
    // у тех, кто скрыл фото, ответа нет — приложение рисует букву.
    // Фото Подслушки: имя случайное, без него фото не найти.
    const imgMatch = url.pathname.match(/^\/forum\/img\/([0-9a-f]{32})\.(jpg|webp)$/);
    if (imgMatch && request.method === "GET") {
      const bytes = globalThis.SCHEDULE_FORUM_IMG?.read(`${imgMatch[1]}.${imgMatch[2]}`);
      if (!bytes) return new Response("", { status: 404, headers: { "access-control-allow-origin": "*", "cache-control": "no-store" } });
      return new Response(bytes, {
        headers: {
          "content-type": imgMatch[2] === "jpg" ? "image/jpeg" : "image/webp",
          "access-control-allow-origin": "*",
          "cache-control": "public, max-age=604800, immutable",
          "x-content-type-options": "nosniff",
        },
      });
    }
    const avaMatch = url.pathname.match(/^\/forum\/ava\/([pru])\/(\d+)(?:\.([0-9a-f]{16}))?$/);
    if (avaMatch && request.method === "GET") {
      const miss = () => new Response("", { status: 404, headers: { "access-control-allow-origin": "*", "cache-control": "public, max-age=300" } });
      try {
        let row;
        if (avaMatch[1] === "u") {
          // Своя аватарка — только по подписанному адресу, который сервер выдал этому человеку.
          if (avaMatch[3] !== (await avaSig(env, avaMatch[2]))) return miss();
          row = { tg_id: Number(avaMatch[2]), anon: 0, hidden: 0 };
        } else {
          const table = avaMatch[1] === "r" ? "forum_replies" : "forum_posts";
          row = await env.STATS.prepare(`SELECT tg_id, anon, hidden FROM ${table} WHERE id = ?`).bind(Number(avaMatch[2])).first();
        }
        avaStats.asked += 1;
        if (!row || row.anon || row.hidden || !row.tg_id) {
          avaStats.anon += 1;
          return miss();
        }
        // Фото человека один раз на 6 часов (нет фото — на 30 минут), одновременно
        // не больше 4 загрузок: лента с десятками аватарок не должна заваливать
        // сервер запросами к Telegram.
        const body = await avatarPhoto(env, row.tg_id);
        if (!body) return miss();
        return new Response(body, {
          headers: { "content-type": "image/jpeg", "access-control-allow-origin": "*", "cache-control": "public, max-age=86400" },
        });
      } catch {
        return miss();
      }
    }

    // «Неделя магната»: своя ссылка, счёт и таблица.
    if (url.pathname === "/ref" && request.method === "POST") {
      let result;
      try {
        const body = JSON.parse(await request.text());
        const user = await verifyInitData(body.initData || "", env.BOT_TOKEN);
        result = await refApi(env, user);
      } catch (error) {
        console.error("ref упала:", error);
        result = { status: 500, json: { ok: false, error: "server error" } };
      }
      return new Response(JSON.stringify(result.json), {
        status: result.status,
        headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "cache-control": "no-store" },
      });
    }

    // «Сессия 2048»: начать партию, сохранить ходы, таблица.
    const gameAction = url.pathname.match(/^\/game\/(start|save|board)$/)?.[1];
    if (gameAction && request.method === "POST") {
      let result;
      try {
        const body = JSON.parse(await request.text());
        const user = await verifyInitData(body.initData || "", env.BOT_TOKEN);
        const notify = (text) => callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: env.OWNER_ID, text, parse_mode: "HTML", disable_notification: true });
        result = await gameApi(env, gameAction, body, user, notify);
      } catch (error) {
        console.error("2048 упала:", error);
        result = { status: 500, json: { ok: false, error: "server error" } };
      }
      return new Response(JSON.stringify(result.json), {
        status: result.status,
        headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "cache-control": "no-store" },
      });
    }

    // «Подслушка» — общий форум вузов: список, пост, ответ, лайк, жалоба, удаление.
    const forumAction = url.pathname.match(/^\/forum\/(list|poll|replies|post|reply|like|vote|delete|report|mod|prefs|status|switch|pin|edit)$/)?.[1];
    if (forumAction && request.method === "POST") {
      let result;
      try {
        const body = JSON.parse(await request.text());
        const user = await verifyInitData(body.initData || "", env.BOT_TOKEN);
        const notify = (text, keyboard) =>
          callTelegram(env.BOT_TOKEN, "sendMessage", {
            chat_id: env.OWNER_ID,
            text,
            parse_mode: "HTML",
            link_preview_options: { is_disabled: true },
            reply_markup: keyboard ? { inline_keyboard: keyboard } : undefined,
          });
        try {
          // Тихое сообщение человеку в бота; кнопка открывает именно эту тему.
          const tell = (chatId, text, postId) =>
            callTelegram(env.BOT_TOKEN, "sendMessage", {
              chat_id: chatId,
              text,
              parse_mode: "HTML",
              disable_notification: true,
              link_preview_options: { is_disabled: true },
              reply_markup: { inline_keyboard: [[{ text: "Открыть обсуждение", web_app: { url: `${WEB_APP_URL}?forum=${postId}` } }]] },
            });
          result = await forumApi(env, forumAction, body, user, notify, tell);
        } catch (error) {
          // Ошибку форума владелец узнаёт сразу (не чаще раза в 10 минут).
          console.error("Подслушка упала:", error);
          if (!forumErrorQuiet()) {
            await notify(`🚨 Подслушка: ошибка в «${forumAction}»: ${String(error?.message || error).slice(0, 300)}`, null).catch(() => {});
          }
          result = { status: 500, json: { ok: false, error: "server error" } };
        }
      } catch {
        result = { status: 400, json: { ok: false, error: "bad request" } };
      }
      return new Response(JSON.stringify(result.json), {
        status: result.status,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "access-control-allow-origin": "*",
          "cache-control": "no-store",
        },
      });
    }

    // Комментарии к парам: список, новый, удалить, пожаловаться.
    const commentAction = url.pathname.match(/^\/comments\/(list|add|delete|report)$/)?.[1];
    if (commentAction && request.method === "POST") {
      let result;
      try {
        const body = JSON.parse(await request.text());
        const user = await verifyInitData(body.initData || "", env.BOT_TOKEN);
        const notify = (text, keyboard) =>
          callTelegram(env.BOT_TOKEN, "sendMessage", {
            chat_id: env.OWNER_ID,
            text,
            parse_mode: "HTML",
            reply_markup: { inline_keyboard: keyboard },
          });
        result = await commentsApi(env, commentAction, body, user, notify);
      } catch {
        result = { status: 400, json: { ok: false, error: "bad request" } };
      }
      return new Response(JSON.stringify(result.json), {
        status: result.status,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "access-control-allow-origin": "*",
          "cache-control": "no-store",
        },
      });
    }

    // Староста вносит, меняет или удаляет домашку своей группы.
    // Отмена пары владельцем прямо из приложения — без команды /cancel.
    if (url.pathname === "/cancel" && request.method === "POST") {
      let result;
      try {
        result = await appCancel(env, JSON.parse(await request.text()));
      } catch {
        result = { ok: false, error: "bad request" };
      }
      return new Response(JSON.stringify(result), {
        status: result.ok ? 200 : 400,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "access-control-allow-origin": "*",
          "cache-control": "no-store",
        },
      });
    }

    // Примечание к паре от владельца: крупно, у всей группы.
    if (url.pathname === "/lnote" && request.method === "POST") {
      let result;
      try {
        result = await appLessonNote(env, JSON.parse(await request.text()));
      } catch {
        result = { ok: false, error: "bad request" };
      }
      return new Response(JSON.stringify(result), {
        status: result.ok ? 200 : 400,
        headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "cache-control": "no-store" },
      });
    }

    // Аудитория пары из приложения: на один день или каждую неделю.
    if (url.pathname === "/room" && request.method === "POST") {
      let result;
      try {
        result = await appRoom(env, JSON.parse(await request.text()));
      } catch {
        result = { ok: false, error: "bad request" };
      }
      return new Response(JSON.stringify(result), {
        status: result.ok ? 200 : 400,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "access-control-allow-origin": "*",
          "cache-control": "no-store",
        },
      });
    }

    if (url.pathname === "/invite" && request.method === "POST") {
      let result;
      try {
        result = await inviteSave(env, JSON.parse(await request.text()));
      } catch {
        result = { ok: false, error: "bad request" };
      }
      return new Response(JSON.stringify(result), {
        status: result.ok ? 200 : 400,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "access-control-allow-origin": "*",
          "cache-control": "no-store",
        },
      });
    }

    if (url.pathname === "/share" && (request.method === "POST" || request.method === "GET")) {
      let result;
      try {
        result =
          request.method === "POST"
            ? await shareSave(env, JSON.parse(await request.text()))
            : await shareLoad(env, url.searchParams.get("code"));
      } catch {
        result = { ok: false, error: "bad request" };
      }
      return new Response(JSON.stringify(result), {
        status: result.ok ? 200 : 400,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "access-control-allow-origin": "*",
          "cache-control": "no-store",
        },
      });
    }

    if(url.pathname==="/personal/events" && request.method==="POST"){
      try {
        const body=await request.json();
        const u=await verifyInitData(body.initData||"",env.BOT_TOKEN);
        if(!u?.id)return jsonReply({ok:false});
        const pilot=taskPilot(env,u.id);
        const lead=pilot?await taskLead(env.STATS,u.id):undefined;
        if((body.add || body.remove || body.entry) && !body.id)return jsonReply({ok:false});
        if(body.add && !lead)return jsonReply({ok:false,error:"disabled"});
        if(body.id && !await planner.editEvent(env.STATS,u.id,body,pilot))return jsonReply({ok:false});
        return jsonReply({ok:true,lead,...await planner.events(env.STATS,u.id)});
      } catch {return jsonReply({ok:false});}
    }
    if (url.pathname === "/prefs" && request.method === "POST") {
      let result;
      try {
        result = await syncPrefs(env, JSON.parse(await request.text()));
      } catch {
        result = { ok: false, error: "bad request" };
      }
      return new Response(JSON.stringify(result), {
        status: result.ok ? 200 : 400,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "access-control-allow-origin": "*",
          "cache-control": "no-store",
        },
      });
    }

    if (url.pathname === "/reminders" && request.method === "POST") {
      let result;
      try {
        result = await saveReminders(env, JSON.parse(await request.text()));
      } catch {
        result = { ok: false, error: "bad request" };
      }
      return new Response(JSON.stringify(result), {
        status: result.ok ? 200 : 400,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "access-control-allow-origin": "*",
          "cache-control": "no-store",
        },
      });
    }

    if (url.pathname === "/clicker" && request.method === "POST") {
      let result;
      try {
        result = await clickerApi(env, JSON.parse(await request.text()));
      } catch {
        result = { ok: false, error: "bad request" };
      }
      return new Response(JSON.stringify(result), {
        status: result.ok ? 200 : 400,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "access-control-allow-origin": "*",
          "cache-control": "no-store",
        },
      });
    }

    if (url.pathname === "/queues" && request.method === "POST") {
      let result;
      try {
        result = await queuesApi(env, JSON.parse(await request.text()));
      } catch {
        result = { ok: false, error: "bad request" };
      }
      return new Response(JSON.stringify(result), {
        status: result.ok ? 200 : 400,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "access-control-allow-origin": "*",
          "cache-control": "no-store",
        },
      });
    }

    // Дедлайны и опросы группы: правят староста и владелец, голосует любой.
    if (request.method === "POST" && ["/deadline", "/poll", "/poll/vote"].includes(url.pathname)) {
      let result;
      try {
        const body = JSON.parse(await request.text());
        result =
          url.pathname === "/deadline" ? await saveDeadline(env, body) : url.pathname === "/poll" ? await savePoll(env, body) : await votePoll(env, body);
      } catch {
        result = { ok: false, error: "bad request" };
      }
      return jsonReply(result);
    }

    if (url.pathname === "/homework" && request.method === "POST") {
      let result;
      try {
        result = await saveHomework(env, JSON.parse(await request.text()));
      } catch {
        result = { ok: false, error: "bad request" };
      }
      return new Response(JSON.stringify(result), {
        status: result.ok ? 200 : 400,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "access-control-allow-origin": "*",
          "cache-control": "no-store",
        },
      });
    }

    // Мини-приложение сообщает, что его открыли.
    if (url.pathname === "/hit" && request.method === "POST") {
      try {
        const body = JSON.parse(await request.text());
        const user = await verifyInitData(body.initData || "", env.BOT_TOKEN);
        if (user) await recordOpen(env, user, body.group || {});
        if (user) await refActivate(env, user, body.group || {}, (chat, text) => callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: chat, text })).catch(() => {});
      } catch {
        // Счётчик не должен ронять ничего и никого.
      }
      return new Response("ok");
    }

    // Адрес воркера публичный, поэтому проверяем секрет из заголовка:
    // без него кто угодно мог бы слать боту поддельные апдейты.
    if (request.method !== "POST") return new Response("ok");
    if (
      request.headers.get("X-Telegram-Bot-Api-Secret-Token") !==
      env.WEBHOOK_SECRET
    ) {
      return new Response("forbidden", { status: 403 });
    }

    let update;
    try {
      update = await request.json();
    } catch {
      return new Response("ok");
    }

    // «Удалить все его комментарии» под ответом на /ban.
    // Бота добавили в чат или выгнали. Отмечаем чат сами: команду писать
    // не надо. Чужие добавления игнорируем — Telegram сообщает, кто добавил.
    const membership = update.my_chat_member;
    if (membership) {
      const status = membership.new_chat_member?.status;
      const chat = membership.chat;
      const byOwner = isOwner(env, membership.from?.id);
      const gone = status === "left" || status === "kicked";
      // Владельцу — о любом добавлении бота в группу или канал и о выходе из них:
      // кто добавил, куда, когда. Без этого бот оказывался в чужих чатах незаметно.
      if (chat?.type !== "private" && !byOwner && env.OWNER_ID) {
        const who = membership.from || {};
        await callTelegram(env.BOT_TOKEN, "sendMessage", {
          chat_id: env.OWNER_ID,
          text: `${gone ? "🚪 Бота убрали из чата" : "➕ Бота добавили в чат"} «${chat.title || chat.id}» (${chat.type}, id ${chat.id})\nКто: ${sender(who)}\nСтатус бота: ${status}`,
        }).catch(() => {});
      }
      if (chat?.type !== "private") {
        if (gone) {
          await env.STATS.prepare("DELETE FROM watched_chats WHERE chat_id = ?").bind(chat.id).run();
        } else if (byOwner) {
          await watchCommand(env, { chat }, true);
        }
      }
      return new Response("ok");
    }

    // Виджет «Мои пары» просит день: «d:2026-11-11».
    if (update.widget_query) {
      const ws = (globalThis.SCHEDULE_WIDGET_STATS ||= { queries: 0, last: "", data: "" });
      ws.queries += 1;
      ws.last = new Date().toISOString();
      ws.data = String(update.widget_query.data || "").slice(0, 20);
      await answerWidget(env, callTelegram, update.widget_query, groupTitle);
      return new Response("ok");
    }

    if(await ownerConsole(env,update,callTelegram,async(cmd,id,show,reply)=>{
      const res=await callTelegram(env.BOT_TOKEN,"getChat",{chat_id:id});
      const chat=(await res.json()).result;
      const back=[[{text:"⌂ Консоль",callback_data:"oc:home"}]];
      if(!chat||!["group","supergroup"].includes(chat.type)||String(chat.id)!==id)
        return show("Не удалось проверить группу.",back);
      if(cmd!=="pairs"){
        await watchCommand(env,{chat},cmd==="watch",reply);
        return true;
      }
      const posted=await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:id,text:"📅 Мои пары · ответ виден только тебе",
        reply_markup:{inline_keyboard:[[{text:"Сегодня",callback_data:"my:0"},{text:"Завтра",callback_data:"my:1"}]]}});
      return show(posted.ok?"Кнопки опубликованы в группе "+chat.title:"Не удалось отправить кнопки.",back);
    }))return new Response("ok");

    callTelegram=consoleTransport(update,telegramApi);
    if(callTelegram!==telegramApi)env={...env,consoleCall:callTelegram};
    if(await studentMenu(env,update,callTelegram,{
      clock:moscowNow,groupTitle,groupOfUser,isOwner,reminders:reminderPreview
    }))return new Response("ok");

    if(update.callback_query?.data?.startsWith("ownerop:")){
      await ownerClick(env,update.callback_query,ownerTools(env));
      return new Response("ok");
    }
    if(update.callback_query?.data==="study:reschedule"){
      const cb=update.callback_query, uid=cb.from.id;
      if(cb.message?.chat.type!=="private"||cb.message.chat.id!==uid)return new Response("ok");
      await callTelegram(env.BOT_TOKEN,"answerCallbackQuery",{callback_query_id:cb.id}).catch(()=>{});
      const profile=await env.STATS.prepare("SELECT shift FROM reminders WHERE tg_id=?").bind(uid).first();
      const now=moscowNow(profile?.shift||0);
      const tasks=planner.upcoming((await planner.events(env.STATS,uid)).items,now.day,now.hhmm).slice(0,3);
      const text=tasks.length ? ["Проверь время отменённой пары. Вот ближайшие дела из бота:",
        ...tasks.map(e=>e.date+" · "+e.start+" "+e.title),
        "Напиши «Перенеси "+tasks[0].title+" на завтра в 15:00», подставив свою дату и время. Изменю только после подтверждения."].join("\n") :
        "Предстоящих дел в боте нет. Можно заняться подготовкой. Напиши, например, «Добавь повторение билетов завтра в 15:00», указав свободное время.";
      await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:uid,text:text+"\n\n— Помощник команды :Расписания"});
      return new Response("ok");
    }
    if(update.callback_query?.data==="intake:status"){
      await callTelegram(env.BOT_TOKEN,"answerCallbackQuery",{callback_query_id:update.callback_query.id});
      return new Response("ok");
    }
    const intake=update.callback_query?.data?.match(/^intake:(yes|no):([a-f0-9-]{36})$/);
    if(intake && env.reviewIntake){
      const cb=update.callback_query, uid=cb.from.id;
      if(cb.message?.chat.type!=="private"||cb.message.chat.id!==uid)return new Response("ok");
      await callTelegram(env.BOT_TOKEN,"answerCallbackQuery",{callback_query_id:cb.id}).catch(()=>{});
      if(!isOwner(env,uid))return new Response("ok");
      const mark=async(text,retry=false)=>{
        if(!cb.message.message_id)return;
        const rows=[[{text,callback_data:"intake:status"}]];
        if(retry)rows.push([{text:"Повторить после проверки",callback_data:cb.data},{text:"Отмена",callback_data:"intake:no:"+intake[2]}]);
        await callTelegram(env.BOT_TOKEN,"editMessageReplyMarkup",{
          chat_id:uid,message_id:cb.message.message_id,reply_markup:{inline_keyboard:rows}
        }).catch(()=>{});
      };
      const result=await env.reviewIntake(uid,intake[2],intake[1]==="yes",
        (faculty,course,group,csv,direct,dated,cutoff,proposal)=>importStudyGroup(env,faculty,course,group,csv,true,direct,dated,cutoff,proposal),()=>mark("⏳ Подключаю…")).catch(()=>"Не получилось обработать черновик. Оригинал у команды.");
      if(!result.includes("недоступен")){
        if(intake[1]==="no")await mark("Отменено");
        else if(/^(Сверка подтверждена|Сверка двух фотографий)/.test(result))await mark("✅ Сверено");
        else if(/^(Опубликовано · |График магистратуры ФГП обновлён)|\nПодключён весь факультет/.test(result))await mark("✅ Подключено");
        else await mark("⚠️ Нужна проверка",!result.includes("Перезапись отменена"));
      }
      await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:uid,text:result.endsWith("— Команда :Расписания")?result:result+"\n\n— Команда :Расписания"});
      return new Response("ok");
    }
    const wc=update.callback_query?.data?.match(/^wc:(today|\d{4}-\d\d-\d\d)$/);
    if(wc){
      const cb=update.callback_query, uid=cb.from?.id, msg=cb.message;
      const now=Date.now()+10800000;
      const day=wc[1]==="today"?new Date(now).toISOString().slice(0,10):wc[1];
      let error="Не удалось обновить день";
      if(env.dayCard && msg?.chat?.type==="private" && msg.chat.id===uid && msg.message_id &&
          Math.abs(Date.parse(day)-now)<46*86400000){
        const data=await dayPayload(env,uid,day,groupTitle,true);
        const result=await env.dayCard(uid,data,msg.message_id).catch(()=>null);
        if(result?.ok || result?.description?.includes("message is not modified"))error="";
      }
      await callTelegram(env.BOT_TOKEN,"answerCallbackQuery",{callback_query_id:cb.id,text:error}).catch(()=>{});
      return new Response("ok");
    }
    const dv=update.callback_query?.data?.match(/^dv:(yes|no):([a-f0-9-]{36})$/);
    if(dv&&env.electives){
      const cb=update.callback_query,uid=cb.from.id;
      if(cb.message?.chat.type!=="private"||cb.message.chat.id!==uid)return new Response("ok");
      await callTelegram(env.BOT_TOKEN,"answerCallbackQuery",{callback_query_id:cb.id}).catch(()=>{});
      const result=await env.electives.confirm(uid,dv[2],dv[1]==="yes").catch(()=>"Не удалось подтвердить выбор. Проверь настройки и повтори запрос.");
      await callTelegram(env.BOT_TOKEN,"editMessageText",{chat_id:uid,message_id:cb.message.message_id,
        text:result+"\n\n— Помощник команды :Расписания"});
      return new Response("ok");
    }
    const planButton=update.callback_query?.data?.match(/^plan:(yes|no):([a-f0-9]{32})$/);
    if(planButton){
      const cb=update.callback_query, uid=cb.from.id;
      if(cb.message?.chat.type!=="private"||cb.message.chat.id!==uid)return new Response("ok");
      const result=await planner.confirm(env.STATS,uid,planButton[2],planButton[1]==="yes");
      await callTelegram(env.BOT_TOKEN,"answerCallbackQuery",{callback_query_id:cb.id,text:result}).catch(()=>{});
      await callTelegram(env.BOT_TOKEN,"editMessageText",{chat_id:uid,message_id:cb.message.message_id,
        text:result+"\n\n— Помощник команды :Расписания",reply_markup:{inline_keyboard:[[{text:"📅 Открыть расписание",web_app:{url:WEB_APP_URL}}]]}});
      return new Response("ok");
    }
    const appOpen = update.callback_query?.data?.match(/^app:(open|join):((?:\?(?:game=1|(?:grp|cfg)=[a-z0-9]{8}|forum=\d+(?:&reply=\d+)?))?)$/);
    if (appOpen) {
      // Кнопки из уже отправленных сообщений используют старый callback.
      const query = update.callback_query;
      await callTelegram(env.BOT_TOKEN, "answerCallbackQuery", { callback_query_id: query.id }).catch(() => {});
      if (query.message?.chat?.type === "private" && query.message.chat.id === query.from?.id) {
        const appUrl = new URL(WEB_APP_URL);
        if (appOpen[2]) appUrl.search = appOpen[2];
        await callTelegram(env.BOT_TOKEN, "sendMessage", {
          chat_id: query.from.id,
          text: "Расписание 👇",
          reply_markup: { inline_keyboard: [[{ text: "📅 Открыть приложение", web_app: { url: appUrl.href } }]] },
        });
      }
      return new Response("ok");
    }

    // «Мои пары» в чате курса: ответ видит только нажавший (временное сообщение).
    const mine = update.callback_query?.data?.match(/^my:([01])$/);
    if (mine) {
      const query = update.callback_query;
      const day = iso(addDays(new Date(Date.now() + 3 * 3600000), Number(mine[1])));
      const text = await myPairsText(env, query.from?.id, day).catch(() => "Не получилось загрузить расписание, попробуйте ещё раз.");
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: query.message?.chat?.id,
        text,
        parse_mode: "HTML",
        ephemeral_message_parameters: { callback_query_id: query.id },
      }).catch(() => {});
      await callTelegram(env.BOT_TOKEN, "answerCallbackQuery", { callback_query_id: query.id }).catch(() => {});
      return new Response("ok");
    }

    const pdf = update.callback_query?.data?.match(/^pdf:(\d+)$/);
    const skipPdf=update.callback_query?.data?.match(/^pdfskip:(\d+)$/);
    if (pdf || skipPdf || update.callback_query?.data === "pdfskip") {
      const query = update.callback_query;
      const owner = isOwner(env, query.from?.id);
      let notice = "Недоступно";
      if (owner && query.message?.chat.type==="private" && query.message.chat.id===query.from.id) {
        if (pdf) {
          const row = await env.STATS.prepare("DELETE FROM pending_pdfs WHERE id = ? AND created > ? RETURNING file_id, name")
            .bind(Number(pdf[1]),new Date(Date.now()-86400000).toISOString())
            .first();
          notice = row
            ? await startUpdate(env, { file_id: row.file_id, file_name: row.name })
            : "Файл потерялся, перешлите его боту вручную.";
        } else {
          if(skipPdf)await env.STATS.prepare("DELETE FROM pending_pdfs WHERE id = ?").bind(Number(skipPdf[1])).run();
          notice = "Пропустил.";
        }
      }
      await callTelegram(env.BOT_TOKEN, "answerCallbackQuery", {
        callback_query_id: query.id,
        text: notice.slice(0, 190),
      });
      if (owner && query.message) {
        await callTelegram(env.BOT_TOKEN, "editMessageReplyMarkup", {
          chat_id: query.message.chat.id,
          message_id: query.message.message_id,
          reply_markup: { inline_keyboard: [] },
        });
      }
      return new Response("ok");
    }

    // «Назначить» / «Отклонить» под заявкой в старосты.
    const staff = update.callback_query?.data?.match(/^st(ok|no):(\d+)$/);
    if (staff) {
      const query = update.callback_query;
      const owner = isOwner(env, query.from?.id);
      const done = owner ? await decideStarosta(env, Number(staff[2]), staff[1] === "ok") : { note: "Недоступно", line: "" };
      await callTelegram(env.BOT_TOKEN, "answerCallbackQuery", { callback_query_id: query.id, text: done.note });
      if (owner && query.message) {
        // Кнопки убираем, итог дописываем в то же сообщение: видно, что решено.
        await callTelegram(env.BOT_TOKEN, "editMessageReplyMarkup", {
          chat_id: query.message.chat.id,
          message_id: query.message.message_id,
          reply_markup: { inline_keyboard: [] },
        }).catch(() => null);
        if (done.line) {
          await callTelegram(env.BOT_TOKEN, "sendMessage", {
            chat_id: query.message.chat.id,
            text: done.line,
            parse_mode: "HTML",
            reply_to_message_id: query.message.message_id,
          }).catch(() => null);
        }
      }
      return new Response("ok");
    }

    const purge = update.callback_query?.data?.match(/^cmpurge:(\d+)$/);
    if (purge) {
      const query = update.callback_query;
      const owner = isOwner(env, query.from?.id);
      const removed = owner ? await purgeAuthor(env, Number(purge[1])) : 0;
      await callTelegram(env.BOT_TOKEN, "answerCallbackQuery", {
        callback_query_id: query.id,
        text: owner ? `Удалено: ${removed}` : "Недоступно",
      });
      if (owner && query.message) {
        await callTelegram(env.BOT_TOKEN, "editMessageReplyMarkup", {
          chat_id: query.message.chat.id,
          message_id: query.message.message_id,
          reply_markup: { inline_keyboard: [] },
        });
      }
      return new Response("ok");
    }

    // Кнопки под уведомлениями Подслушки: опубликовать, удалить, бан, всё автора.
    const forumBtn = update.callback_query?.data?.match(/^(fok|fdl|fbn|fpg):([pr]):(\d+)$/);
    if (forumBtn) {
      const query = update.callback_query;
      const owner = isOwner(env, query.from?.id);
      const answer = owner ? await forumModerate(env, forumBtn[1], forumBtn[2], Number(forumBtn[3])) : "Недоступно";
      await callTelegram(env.BOT_TOKEN, "answerCallbackQuery", { callback_query_id: query.id, text: answer });
      if (owner && query.message) {
        await callTelegram(env.BOT_TOKEN, "editMessageReplyMarkup", {
          chat_id: query.message.chat.id,
          message_id: query.message.message_id,
          reply_markup: { inline_keyboard: [[{ text: `✔ ${answer}`, callback_data: "noop" }]] },
        });
      }
      return new Response("ok");
    }

    // Закрытие Подслушки на ремонт: «Да, закрыть» / «Отмена».
    const closeBtn = update.callback_query?.data?.match(/^fcl:([yn])$/);
    if (closeBtn) {
      const query = update.callback_query;
      const owner = isOwner(env, query.from?.id);
      const answer = owner ? await forumCloseConfirm(env, closeBtn[1] === "y") : "Недоступно";
      await callTelegram(env.BOT_TOKEN, "answerCallbackQuery", { callback_query_id: query.id, text: answer });
      if (owner && query.message) {
        await callTelegram(env.BOT_TOKEN, "editMessageText", {
          chat_id: query.message.chat.id,
          message_id: query.message.message_id,
          text: answer,
        });
      }
      return new Response("ok");
    }

    // Очистка Подслушки: «Да, стереть всё» / «Отмена».
    const wipeBtn = update.callback_query?.data?.match(/^fwp:([yn])$/);
    if (wipeBtn) {
      const query = update.callback_query;
      const owner = isOwner(env, query.from?.id);
      const answer = !owner ? "Недоступно" : wipeBtn[1] === "y" ? await forumWipe(env) : "Отменено, ничего не тронул.";
      await callTelegram(env.BOT_TOKEN, "answerCallbackQuery", { callback_query_id: query.id, text: owner ? "Готово" : answer });
      if (owner && query.message) {
        await callTelegram(env.BOT_TOKEN, "editMessageText", { chat_id: query.message.chat.id, message_id: query.message.message_id, text: answer });
      }
      return new Response("ok");
    }

    // «Вернуть» / «Удалить» под уведомлением о скрытом жалобами комментарии.
    const moderation = update.callback_query?.data?.match(/^(cmr|cmd):(\d+)$/);
    if (moderation) {
      const query = update.callback_query;
      const owner = isOwner(env, query.from?.id);
      const answer = owner ? await moderateComment(env, moderation[1], Number(moderation[2])) : "Недоступно";
      await callTelegram(env.BOT_TOKEN, "answerCallbackQuery", { callback_query_id: query.id, text: answer });
      if (owner && query.message) {
        await callTelegram(env.BOT_TOKEN, "editMessageReplyMarkup", {
          chat_id: query.message.chat.id,
          message_id: query.message.message_id,
          reply_markup: { inline_keyboard: [] },
        });
      }
      return new Response("ok");
    }

    // «📢 Сообщить студентам» под отчётом об обновлении расписания.
    if (update.callback_query?.data === "upd" || update.callback_query?.data?.startsWith("upd:")) {
      const query = update.callback_query;
      const owner = isOwner(env, query.from?.id);
      await callTelegram(env.BOT_TOKEN, "answerCallbackQuery", {
        callback_query_id: query.id,
        text: owner ? "Черновик рассылки ниже" : "Недоступно",
      });
      if (owner && query.message) {
        // Кнопку убираем, чтобы второй черновик не сделать случайно.
        await callTelegram(env.BOT_TOKEN, "editMessageReplyMarkup", {
          chat_id: query.message.chat.id,
          message_id: query.message.message_id,
          reply_markup: { inline_keyboard: [] },
        });
        // Обновилось расписание одного факультета — и сообщать только ему
        // (кнопка без факультета — от сверки ФГП).
        const tid = query.data.startsWith("upd:") ? query.data.slice(4) : "msu-fgp";
        const tenant = (await loadTenants().catch(() => [])).find((t) => t.id === tid);
        const audience = { id: tid, university: tenant?.university || tid, short: tenant?.short || tenant?.faculty || "", label: `Только ${tenant ? `${tenant.university} · ${tenant.short || tenant.faculty}` : tid}` };
        await draftBroadcast(env, query.message.chat.id, await updatedText(""), { button: true, audience });
      }
      return new Response("ok");
    }

    if (update.callback_query) {
      await handleButton(env, update.callback_query);
      return new Response("ok");
    }

    // «@FGPshedulebot 311гэу завтра» в любом чате.
    if (update.inline_query) {
      try {
        const payload = await answerInline(update.inline_query, {
          groupOf: (id) => groupOfUser(env, id).catch(() => null),
          notices: (group) => activeNotices(env, group).catch(() => []),
          // Замены едут вместе с отменами: так их не надо протаскивать
          // отдельным параметром через все виды карточек.
          cancels: async (group) => {
            const [list, changes] = await Promise.all([
              activeCancels(env, group).catch(() => []),
              activeChanges(env, group).catch(() => []),
            ]);
            list.changes = changes;
            return list;
          },
        });
        const response = await callTelegram(env.BOT_TOKEN, "answerInlineQuery", payload);
        // Telegram отвергает ответ целиком из-за одной ошибки в разметке —
        // без записи в журнал это выглядит как «бот молчит».
        if (!response.ok) console.log("inline rejected", await response.text());
      } catch (error) {
        console.log("inline failed", String(error?.stack || error));
      }
      return new Response("ok");
    }

    const message = update.message;
    const text = message?.text ?? "";
    const recipient = text && !text.startsWith("/") && replyRecipient(message,env);
    if (recipient) {
      const receipt = await sayCommand(env, `/say ${recipient} ${text}`);
      await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:message.chat.id,text:receipt,parse_mode:"HTML"});
      return new Response("ok");
    }
    const shadowList = /^\/(?:shadowbans|shadowbanlist)(?:@FGPshedulebot)?(?:\s+(\d{1,8}))?\s*$/i.exec(text);
    if (shadowList) {
      if (!env.OWNER_ID || message.chat.type !== "private" || !isOwner(env,message.from?.id) ||
          !isOwner(env,message.chat.id)) return new Response("ok");
      const size = 15;
      const filter = "f.key GLOB 'schedule_restriction:[1-9]*' AND f.key <> ?";
      const ownerKey = "schedule_restriction:" + env.OWNER_ID;
      const {total} = await env.STATS.prepare("SELECT COUNT(*) AS total FROM forum_settings f WHERE "+filter).bind(ownerKey).first();
      const pages = Math.max(1,Math.ceil(total/size));
      const page = Math.min(pages,Math.max(1,Number(shadowList[1]||1)));
      const offset = (page-1)*size;
      const lines = [total ? "Активные теневые баны · "+total : "Активных теневых банов нет."];
      if (total) {
        const {results} = await env.STATS.prepare(
          "SELECT substr(f.key,length('schedule_restriction:')+1) AS uid, f.value AS stamp, u.name, u.username FROM forum_settings f "+
          "LEFT JOIN users u ON u.id=CAST(substr(f.key,length('schedule_restriction:')+1) AS INTEGER) WHERE "+filter+
          " ORDER BY f.value DESC,f.key LIMIT ? OFFSET ?"
        ).bind(ownerKey,size,offset).all();
        const fmt = new Intl.DateTimeFormat("ru-RU",{timeZone:"Europe/Moscow",dateStyle:"short",timeStyle:"short"});
        for (const row of results) {
          const name = Array.from((row.name||"Без имени").replace(/\s+/g," ")).slice(0,48).join("");
          const user = " "+userHandle(row);
          const date = Date.parse(row.stamp);
          lines.push((offset+lines.length)+". "+name+user+"\nID "+row.uid+" · "+(Number.isFinite(date)?fmt.format(date)+" МСК":"дата неизвестна"));
        }
        if (pages>1) lines.push("Страница "+page+" из "+pages+(!env.consoleCall&&page<pages?" · /shadowbans "+(page+1):""));
        if(!env.consoleCall)lines.push("Снять бан — /unshadowban ID");
      }
      const arrows=[];
      if(page>1)arrows.push({text:"‹ Ранее",callback_data:"oc:shadowlist:"+(page-1)});
      if(page<pages)arrows.push({text:"Далее ›",callback_data:"oc:shadowlist:"+(page+1)});
      await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:message.chat.id,text:lines.join("\n\n"),protect_content:true,
        reply_markup:env.consoleCall?{inline_keyboard:[...(arrows.length?[arrows]:[]),[{text:"Снять теневой бан",callback_data:"oc:shadow.1"}]]}:undefined});
      return new Response("ok");
    }
    const restriction = /^\/(shadowban|unshadowban)(?:@FGPshedulebot)?(?:\s+([^\s]+))?\s*$/i.exec(text);
    if (restriction && message.chat.type === "private" && isOwner(env, message.from?.id)) {
      const target = restriction[2] || "";
      const command = restriction[1].toLowerCase();
      let answer = "Укажите @username или числовой Telegram ID после команды.";
      let id = /^[1-9]\d{0,15}$/.test(target) ? Number(target) : null;
      if (/^@[a-z0-9_]{3,32}$/i.test(target)) {
        const person = await findPerson(env, target);
        answer = "Не удалось подтвердить " + target + ". Укажите Telegram ID.";
        if (person?.tg_id > 0) {
          const chat = await callTelegram(env.BOT_TOKEN, "getChat", { chat_id: person.tg_id })
            .then(response => response.json()).catch(() => null);
          const info = chat?.result;
          const names = info ? [info.username, ...(info.active_usernames || [])] : [];
          if (info?.type === "private" && names.some(name => name?.toLowerCase() === target.slice(1).toLowerCase())) {
            id = info.id;
          }
        }
      }
      if (Number.isSafeInteger(id) && id > 0) {
        if (isOwner(env, id)) answer = "Доступ владельца защищён.";
        else {
          const key = "schedule_restriction:" + id;
          const targetLabel = sender(await findPerson(env,id));
          if (command === "shadowban") {
            await env.STATS.prepare("INSERT OR REPLACE INTO forum_settings (key, value) VALUES (?, ?)").bind(key, new Date().toISOString()).run();
            answer = "Доступ к расписанию закрыт для " + targetLabel;
          } else {
            await env.STATS.prepare("DELETE FROM forum_settings WHERE key = ?").bind(key).run();
            answer = "Доступ к расписанию открыт для " + targetLabel;
          }
        }
      }
      await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: message.chat.id, text: answer });
      return new Response("ok");
    }


    // Запоминаем, кому потом можно написать. Telegram список пользователей
    // не отдаёт, так что кроме этой записи взять его неоткуда. Лежит в базе,
    // а не в KV: там всего тысяча записей в сутки, и в день массовой раздачи
    // ссылки лишние молча не попали бы в список.
    if (message?.chat?.id && env.STATS) {
      const stamp = new Date().toISOString();
      const profile = message.chat.type==="private" && message.from?.id===message.chat.id ? message.from : message.chat;
      await env.STATS.prepare(
        `INSERT INTO users (id, name, username, first, last)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name, username = excluded.username,
           last = excluded.last`
      )
        .bind(
          message.chat.id,
          [profile.first_name, profile.last_name]
            .filter(Boolean)
            .join(" ") || null,
          profile.username || null,
          stamp,
          stamp
        )
        .run();
    }

    // Отвечаем только на команды; на всё остальное молчим, но подтверждаем
    // приём — иначе Telegram будет слать этот апдейт снова и снова.
    // Стереть свои данные может каждый — и только свои.
    if (message && /^\/forget(?:@\w+)?(?:\s|$)/.test(text) && message.chat.type === "private") {
      const sure = /\s(да|yes)\s*$/i.test(text);
      let reply = FORGET_HELP;
      if (sure) {
        const removed = await forgetUser(env, message.from.id).catch(() => -1);
        reply = removed < 0 ? "Не получилось удалить — попробуйте позже." : "Готово: ваши данные стёрты.";
      }
      await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: message.chat.id, text: reply, parse_mode: "HTML" });
    }

    // Пришли из настроек приложения добавить свой факультет — объясняем, что прислать.
    if (message && /^\/start(?:@\w+)?\s+faculty/.test(text)) {
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: [
          "Добавим расписание вашего факультета 🙌",
          "",
          "Пришлите сюда:",
          "• расписание — файлом (PDF, Excel) или ссылкой на страницу вуза;",
          "• название вуза и факультета;",
          "• если знаете — даты начала и конца семестра и какая неделя первая: чётная или нечётная.",
          "",
          "Как только добавим — напишем.",
        ].join("\n"),
      });
    }

    // Пришли по ссылке «поделиться расписанием»: открываем приложение сразу
    // с кодом — там предложат добавить чужое расписание отдельным профилем.
    // Рекламная метка: запоминаем, откуда человек пришёл в первый раз.
    const ad = message && text.match(/^\/start(?:@\w+)?\s+ad_([A-Za-z0-9_-]{1,40})$/);
    if (ad && message.from?.id) {
      await env.STATS.prepare("INSERT OR IGNORE INTO sources (tg_id, label, created) VALUES (?, ?, ?)")
        .bind(message.from.id, ad[1].toLowerCase(), new Date().toISOString())
        .run()
        .catch(() => {});
    }

    // Ссылка из «Поделиться результатом» в 2048: сразу кнопка в игру.
    const gameLink = message && /^\/start(?:@\w+)?\s+g2048$/.test(text);
    if (gameLink) {
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: "🎮 «Сессия 2048» — турнир вузов в приложении расписания.\n\nСобирайте плитки от «Пары» до «Аспирантуры» и выше: попыток сколько угодно, ваш рекорд идёт в счёт вашего факультета.",
        reply_markup: { inline_keyboard: [[{ text: "🎮 Играть", web_app: { url: `${WEB_APP_URL}?game=1` } }]] },
      });
    }

    const shared = message && text.match(/^\/start(?:@\w+)?\s+p_([a-z0-9]{8})$/);
    if (shared) {
      const found = await shareLoad(env, shared[1]).catch(() => ({ ok: false }));
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: found.ok
          ? `С вами поделились расписанием${found.name ? ` «${escape(found.name)}»` : ""}.\n\nОткройте — и оно добавится отдельным профилем, ваше останется на месте.`
          : "Эта ссылка больше не работает — попросите прислать новую.",
        parse_mode: "HTML",
        reply_markup: found.ok
          ? { inline_keyboard: [[{ text: "📅 Добавить расписание", web_app: { url: `${WEB_APP_URL}?cfg=${shared[1]}` } }]] }
          : undefined,
      });
    }

    // Ссылка на пост Подслушки: короткая карточка и кнопка, открывающая обсуждение.
    const forumLink = message && text.match(/^\/start(?:@\w+)?\s+f_(\d{1,9})(?:_(\d{1,9}))?$/);
    if (forumLink) {
      const postId = Number(forumLink[1]);
      const replyId = forumLink[2] ? Number(forumLink[2]) : 0;
      const post = await env.STATS.prepare("SELECT id, text, hidden FROM forum_posts WHERE id = ?").bind(postId).first().catch(() => null);
      let shown = post && post.hidden === 0 ? post : null;
      let kindName = "пост";
      if (shown && replyId) {
        const reply = await env.STATS.prepare("SELECT id, text, hidden FROM forum_replies WHERE id = ? AND post = ?").bind(replyId, postId).first().catch(() => null);
        if (reply && reply.hidden === 0) {
          shown = reply;
          kindName = "ответ";
        }
      }
      const snippet = shown ? String(shown.text).replace(/\s+/g, " ").slice(0, 160) + (shown.text.length > 160 ? "…" : "") : "";
      const link = `${WEB_APP_URL}?forum=${postId}${shown && kindName === "ответ" ? `&reply=${replyId}` : ""}`;
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: shown ? `💬 Подслушка · ${kindName}\n\n«${escape(snippet)}»` : "Этого сообщения уже нет в Подслушке.",
        parse_mode: "HTML",
        reply_markup: { inline_keyboard: [[{ text: shown ? "💬 Открыть обсуждение" : "💬 Открыть Подслушку", web_app: { url: shown ? link : WEB_APP_URL } }]] },
      });
    }

    // Ссылка-приглашение группы: сразу кнопка, открывающая расписание этой группы.
    const invited = message && text.match(/^\/start(?:@\w+)?\s+g_([a-z0-9]{8})$/);
    if (invited) {
      const found = await shareLoad(env, invited[1]).catch(() => ({ ok: false }));
      if (message.from?.id) {
        await env.STATS.prepare("INSERT OR IGNORE INTO sources (tg_id, label, created) VALUES (?, ?, ?)")
          .bind(message.from.id, "invite", new Date().toISOString())
          .run()
          .catch(() => {});
      }
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: found.ok
          ? `Расписание группы${found.name ? ` «${escape(found.name)}»` : ""} 👇\n\nОткройте — приложение сразу настроится на эту группу.`
          : "Эта ссылка больше не работает — откройте расписание и выберите группу сами.",
        parse_mode: "HTML",
        reply_markup: {
          inline_keyboard: [[{ text: "📅 Открыть расписание", web_app: { url: found.ok ? `${WEB_APP_URL}?grp=${invited[1]}` : WEB_APP_URL } }]],
        },
      });
    }

    // «Неделя магната»: личная ссылка друга.
    const refLink = message && text.match(/^\/start(?:@\w+)?\s+r_([a-z0-9]{6})$/);
    if (refLink) {
      const res = await refStart(env, message.from, refLink[1]).catch(() => ({ ok: false }));
      const who = res.owner?.name ? String(res.owner.name).split(/\s+/)[0] : "";
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: res.ok
          ? `👋 Тебя позвал${who ? ` ${escape(who)}` : " друг"}!\n\nЗдесь расписание твоей группы: пары, замены, аудитории и напоминания — без PDF и чатов на 47 сообщений.\n\nОткрой и выбери свою группу 👇`
          : "Открывай расписание 👇",
        reply_markup: { inline_keyboard: [[{ text: "📅 Открыть расписание", web_app: { url: WEB_APP_URL } }]] },
      });
    }

    if (message && text.startsWith("/start") && !refLink && !shared && !invited && !forumLink && !gameLink && !/^\/start(?:@\w+)?\s+(?:starosta|today)$/.test(text)) {
      // Китайский и корейский — сами по языку Telegram. Английский только
      // подсказкой: многие русские студенты держат Telegram на английском.
      const code = String(message.from?.language_code || "").toLowerCase();
      const zh = code.startsWith("zh");
      const ko = code.startsWith("ko");
      const greeting = zh
        ? "打开课表 👇\n语言可在“设置”中切换。"
        : ko
          ? "시간표 열기 👇\n언어는 “설정”에서 바꿀 수 있습니다."
          : code.startsWith("en")
            ? "Открывай расписание 👇\n\nOpen the schedule 👇 English: Настройки → Language."
            : "Открывай расписание 👇";
      // Главный способ расти — студенты сами присылают расписания. Говорим об
      // этом сразу, в первом же сообщении, а не только в глубине настроек.
      const invite = zh
        ? "没有你们院系的课表？把文件、照片或链接发到这里，并写上学校和院系——我们会接入并通知你。"
        : ko
          ? "학부 시간표가 없나요? 파일, 사진 또는 링크를 대학·학부 이름과 함께 여기로 보내 주세요. 연결한 뒤 알려 드립니다."
          : "Нет расписания твоего факультета? Скинь его сюда — файлом, фото или ссылкой, и напиши вуз и факультет. Подключим и напишем.";
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: `${greeting}

${invite}`,
        reply_markup: {
          inline_keyboard: [
            [{ text: zh ? "📅 打开课表" : ko ? "📅 시간표 열기" : "📅 Открыть расписание", web_app: { url: WEB_APP_URL } }],
          ],
        },
      });
    }

    let human=false;
    if(message?.chat?.type==="private" && message.from?.id && !message.from.is_bot){
      human=await humanMode(env.STATS,message.from.id);
      if(!env.consoleCall && !human && message.text && !message.forward_origin && !text.startsWith("/") && env.finishIntake &&
         await env.finishIntake(message.from.id,text).catch(()=>false)){
        await Promise.resolve(globalThis.SCHEDULE_SAVE_NOTE?.(message.from,text,false)).catch(()=>{});
        return new Response("ok");
      }
      if(!message.forward_origin && await switchMode(env.STATS,message,(text,reply_markup)=>
        callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:message.chat.id,text,reply_markup}),isOwner(env,message.from.id))) return new Response("ok");
      if(!env.consoleCall&&/^\/start$/.test(text))await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:message.chat.id,
        text:human?"💬 Сейчас ты пишешь команде.":"🤖 Режим ИИ включён. Для связи с командой нажми «Написать человеку».",
        reply_markup:modeKeyboard(human,isOwner(env,message.from.id))});
      if(human && !isOwner(env,message.chat.id) && !message.document && !message.photo &&
        !text.startsWith("/") && !["📅 Мои пары","☀️ Сегодня","🌙 Завтра"].includes(text)){
        const note=await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:env.OWNER_ID,
          text:"💬 Запрос человеку · "+sender(message.from)+"\n"+new Date().toLocaleString("ru-RU",{timeZone:"Europe/Moscow"})+" МСК\n"+String(text||message.caption||"Вложение ниже").slice(0,3750)});
        if(!text||text.length>3750)await callTelegram(env.BOT_TOKEN,"copyMessage",{chat_id:env.OWNER_ID,from_chat_id:message.chat.id,message_id:message.message_id});
        await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:message.chat.id,text:(note.ok?"Сообщение передано команде.":"Не удалось передать сообщение. Попробуй ещё раз.")+"\n\n— Команда :Расписания",reply_markup:modeKeyboard(true)});
        return new Response("ok");
      }
    }
    if(!human && message?.voice && message.chat.type==="private" && message.from?.id && !message.forward_origin && !message.caption && !(message.reply_to_message && isOwner(env,message.from.id))){
      const voiceReply=handleVoice(env,message).catch(()=>console.warn("Voice processing failed"));
      if(env.orderedStudy)await voiceReply;
      return new Response("ok");
    }
    if ((!human || env.consoleCall || /^\/(?:aihealth|aiproblems)(?:@FGPshedulebot)?$/i.test(text)) && await handleStudyChat(env,message).catch(async()=>{
      if(message?.chat?.type!=="private"||!message?.text||message.text.startsWith("/"))return false;
      await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:message.chat.id,text:"Не удалось обработать сообщение. Попробуй ещё раз через минуту.\n\n— Помощник команды :Расписания"}).catch(()=>{});
      return true;
    })) return new Response("ok");

    // Присланный PDF обновляет расписание. Только от владельца: иначе кто
    // угодно опубликовал бы поддельное расписание для всего факультета.
    // Что студенты пишут боту словами и присылают фотографией — на своём
    // сервере складываем рядом с файлами: так приходят названия вуза и
    // группы и расписания-картинки. Команды и владельца не трогаем.
    if (
      message &&
      message.chat.type === "private" &&
      String(message.chat.id) !== String(env.OWNER_ID) &&
      globalThis.SCHEDULE_SAVE_NOTE
    ) {
      const photo = message.photo?.at(-1);
      const upload=photo?"Фото":message.document?"Файлы":/https?:\/\//i.test(message.text||"")?"Ссылки":"";
      if(upload)await metric(env.STATS,"",upload,"получено",false,"Подключение расписания").catch(()=>{});
      if (photo) {
        void Promise.resolve(
          globalThis.SCHEDULE_SAVE_FILE?.({ ...photo, file_name: "photo.jpg", media_group_id:message.media_group_id, directSubmission:!human }, message.from, message.caption || "")
        ).catch(() => {});
        const last = PHOTO_ACK.get(message.from.id) || 0;
        if (!message.media_group_id || last!==message.media_group_id) {
          PHOTO_ACK.set(message.from.id, message.media_group_id || "");
          await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: message.chat.id, text:human?"Фото передано команде.\n\n— Команда :Расписания":"Фото получил. Соберу снимки вместе и сверю с расписанием. Если не узнаю группу, уточню у тебя.\n\n— Команда :Расписания" }).catch(() => {});
        }
      }
      const words = message.text && !message.text.startsWith("/") && !["📅 Мои пары", "☀️ Сегодня", "🌙 Завтра"].includes(message.text) ? message.text : message.caption || "";
      // Одно подтверждение на альбом, отдельные сообщения подтверждаем сразу.

      if (!photo && !message.document && (/https?:\/\/|\b[\w-]+\.(?:ru|рф|su|com|org)\//i.test(words))) {
        const last = PHOTO_ACK.get(message.from.id) || 0;
        if (!message.media_group_id || last!==message.media_group_id) {
          PHOTO_ACK.set(message.from.id, message.media_group_id || "");
          await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: message.chat.id, text: "Получили ✅ Если ещё не указали, напишите вуз, факультет, курс и группу. Сообщим, когда подключим.\n\n— Команда :Расписания" }).catch(() => {});
        }
      }
      if (words || photo) {
        await Promise.resolve(globalThis.SCHEDULE_SAVE_NOTE(message.from, words, Boolean(photo || message.document))).catch(() => {});
      }
      // Пишут «расписание», «пары на завтра» — ждут, что бот его покажет.
      // Молчание выглядело как поломка: отвечаем кнопкой, которая его открывает.
      const asksSchedule =
        /^\s*(?:расписани[ея]|пары|какие\s+пары|что\s+(?:завтра|сегодня))(?:\s+(?:на\s+)?(?:завтра|сегодня|недел[юя]))?[\s?!.]*$/i;
      const unsupported=message.audio||message.video_note||message.sticker||message.video||message.animation||message.contact||message.location||message.voice;
      if(!photo&&!message.document&&!message.media_group_id&&!message.text?.startsWith("/")&&
          !["📅 Мои пары","☀️ Сегодня","🌙 Завтра"].includes(message.text)&&
          !/я\s+староста|https?:\/\/|[\w-]+\.(?:ru|рф|su|com|org)\//i.test(words)&&!asksSchedule.test(words)){
        const hint=unsupported?"Для вопроса пришли текст или отдельное голосовое до 30 секунд. Для расписания подойдут фото, PDF или ссылка.":
          /^\d{2,5}$/.test(words)?"Это номер группы или аудитории? Если уточняешь группу для расписания, напиши ещё вуз и курс.":
          words&&(/поддержк|ошибк|не работает|не открыва|неверн|групп|курс|подключ|присылаю|исправьте/i.test(words)?
            "Сообщение получил. Если речь о расписании, укажи вуз, факультет, курс и группу, если ещё не писал.":
            "Что ты хочешь узнать или изменить? Можешь написать своими словами.");
        if(hint)await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:message.chat.id,text:hint+"\n\n— Команда :Расписания"}).catch(()=>{});
      }
      if (!photo && !message.document && asksSchedule.test(words)) {
        await callTelegram(env.BOT_TOKEN, "sendMessage", {
          chat_id: message.chat.id,
          text: "Расписание открывается кнопкой ниже 👇\n\nЧтобы получать пары на день сообщением, включите в приложении «Утром в 7:30» — в настройках, раздел напоминаний.",
          reply_markup: { inline_keyboard: [[{ text: "📅 Открыть расписание", web_app: { url: WEB_APP_URL } }]] },
        }).catch(() => {});
      }

    }

    // Владелец переслал боту чужое фото (расписание-картинку) — во входящие
    // от имени того, кто прислал. Без этого бот на такое молчал.
    if (
      message &&
      message.chat.type === "private" &&
      String(message.chat.id) === String(env.OWNER_ID) &&
      message.photo?.length &&
      (message.forward_origin || message.forward_from || message.forward_date) &&
      globalThis.SCHEDULE_SAVE_FILE
    ) {
      const origin = message.forward_origin;
      const from = origin?.sender_user || message.forward_from || { first_name: origin?.sender_user_name || message.forward_sender_name || "переслано" };
      let saved = true;
      await Promise.resolve(
        globalThis.SCHEDULE_SAVE_FILE({ ...message.photo.at(-1), file_name: "photo.jpg" }, from, message.caption || "")
      ).catch(() => {
        saved = false;
      });
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: saved ? "Сохранил фото во входящие." : "Не смог сохранить фото — подробности в журнале сервера.",
      }).catch(() => {});
    }

    // Владелец прислал видео, гифку, фото или файл с подписью «/broadcast …» —
    // это рассылка с вложением, а не расписание на обновление.
    const castMedia =
      message && isOwner(env, message.chat.id) && /^\/broadcast(?:\s|$)/.test(message.caption || "") ? mediaOf(message) : null;

    if (!castMedia && message?.chat?.type==="private" && message.from?.id && isOwner(env,message.from.id)
        && !message.forward_origin && !message.forward_from && !message.forward_date && !message.caption?.startsWith("/")
        && globalThis.SCHEDULE_SAVE_FILE && (message.photo?.length || (/\.pdf$/i.test(message.document?.file_name||"") && /курс|групп/i.test(message.caption||"") && !/фгп|глобальных процессов/i.test(message.caption)) || /\.(?:docx|xlsx|txt|csv|tsv|png|jpe?g)$/i.test(message.document?.file_name||""))) {
      const file=message.document||{...message.photo.at(-1),file_name:"photo.jpg"};
      try {
        await globalThis.SCHEDULE_SAVE_FILE({...file,media_group_id:message.media_group_id,directSubmission:true},message.from,message.caption||"");
        await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:message.chat.id,text:"Файл принят на разбор. Публикация только после подтверждения.\n\n— Команда :Расписания"}).catch(()=>{});
      } catch {
        await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:message.chat.id,text:"Не удалось сохранить файл. Проверь размер и пришли ещё раз.\n\n— Команда :Расписания"}).catch(()=>{});
      }
      return new Response("OK");
    }

    if (message?.document && message.chat.type==="private" && message.from?.id && isOwner(env,message.from.id) && /^\/import(?:\s|$)/i.test(message.caption||"")) {
      let answer;
      try {
        const match = /^\/import ([a-z0-9-]{2,60}) ([1-6]) ([\p{L}\d_-]{1,32})$/u.exec(message.caption.trim());
        if (!match || !/\.csv$/i.test(message.document.file_name) || !(message.document.file_size<=64000))
          throw new Error("format");
        const meta = await (await callTelegram(env.BOT_TOKEN,"getFile",{file_id:message.document.file_id})).json();
        if (!meta.ok) throw new Error("file");
        const file = await fetch("https://api.telegram.org/file/bot"+env.BOT_TOKEN+"/"+meta.result.file_path,{signal:AbortSignal.timeout(8000)});
        if (!file.ok) throw new Error("file");
        const count = await importStudyGroup(env,match[1],Number(match[2]),match[3],await file.text());
        answer = "В закрытую бету добавлена группа "+match[3]+". Занятий: "+count+".";
      } catch(e) {
        answer = e.message==="duplicate" ? "Группа уже есть. Данные сохранены без изменений." :
          "Подключение не подтверждено. Проверь файл CSV, код факультета, номер пары и подпись /import msu-hist 1 101. Формат строк: день;пара;предмет;тип;преподаватель;аудитория";
      }
      await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:message.chat.id,text:answer+"\n\n— Команда :Расписания"});
      return new Response("ok");
    }
    const document = castMedia ? null : message?.document;
    if (document) {
      const owner = String(message.chat.id) === String(env.OWNER_ID);
      const pdf =
        document.mime_type === "application/pdf" ||
        (document.file_name || "").toLowerCase().endsWith(".pdf");
      const watched = owner ? null : await watchedChat(env, message.chat.id).catch(() => null);

      // Владелец переслал боту чужой файл (расписание от студента) — это не
      // обновление ФГП: кладём во входящие от имени того, кто прислал.
      const origin = message.forward_origin;
      const forwardedFrom = owner
        ? origin?.sender_user ||
          message.forward_from ||
          (origin?.sender_user_name || message.forward_sender_name
            ? { first_name: origin?.sender_user_name || message.forward_sender_name }
            : origin || message.forward_date
              ? { first_name: "переслано" }
              : null)
        : null;
      if (forwardedFrom && globalThis.SCHEDULE_SAVE_FILE) {
        let saved = true;
        await Promise.resolve(globalThis.SCHEDULE_SAVE_FILE(document, forwardedFrom, message.caption || "")).catch(() => {
          saved = false;
        });
        const onGithub = saved && (await sendToInbox(env, document.file_id, document.file_name, forwardedFrom.first_name || forwardedFrom.username || "")).valueOf();
        await callTelegram(env.BOT_TOKEN, "sendMessage", {
          chat_id: message.chat.id,
          text: saved ? `Сохранил во входящие: ${document.file_name || "файл"}${onGithub ? " (и отправил на разбор)" : ""}` : "Не смог сохранить файл — подробности в журнале сервера.",
        }).catch(() => {});
      } else if (watched) {
        // Чат курса: в сам чат не отвечаем ни при каких условиях.
        if (pdf) await offerUpdate(env, message, document).catch(()=>console.warn("PDF probe unavailable"));
      } else if (message.chat.type === "private") {
        await callTelegram(env.BOT_TOKEN, "sendMessage", {
          chat_id: message.chat.id,
          text: owner
            ? pdf
              ? await offerUpdate(env,message,document).then(()=>"PDF передан на проверку ФГП. Обновление только после подтверждения.").catch(()=>"Не удалось передать PDF на проверку. Повтори отправку.")
              : "Это не PDF. Пришлите файл расписания."
            : "Файл получил. Напиши вуз, факультет, курс и группу, если ещё не указал. Можно следующим сообщением. Если таблицу удастся разобрать, пришлю черновик на проверку.\n\n— Команда :Расписания",
        });
        // Расписание чужого факультета от студента — владельцу, вместе с
        // тем, кто прислал: добавляет факультеты он.
        if (!owner && env.OWNER_ID) {
          // На своём сервере файл ещё и сохраняется — чтобы подключить
          // факультет, не пересылая файл вручную.
          await Promise.resolve(globalThis.SCHEDULE_SAVE_FILE?.({ ...document, media_group_id:message.media_group_id, directSubmission:!human }, message.from, message.caption || "")).catch(() => {});
          // И сразу на разбор (ветка inbox на GitHub) — пересылать вручную не нужно.
          await sendToInbox(env, document.file_id, document.file_name, `${clickerName(message.from || {})}${message.from?.username ? ` @${message.from.username}` : ""}${message.caption ? ` · ${message.caption}` : ""}`).catch(() => {});
          await callTelegram(env.BOT_TOKEN, "forwardMessage", {
            chat_id: env.OWNER_ID,
            from_chat_id: message.chat.id,
            message_id: message.message_id,
          }).catch(() => {});
          await callTelegram(env.BOT_TOKEN, "sendMessage", {
            chat_id: env.OWNER_ID,
            parse_mode: "HTML",
            text: `📥 Расписание для нового факультета от ${sender(message.from,{code:true})}`,
          }).catch(() => {});
        }
      }
    }

    // Рассылка: сперва черновик с кнопками, отправка — только по нажатию.
    // Отозвать её нельзя, поэтому подтверждение обязательно.
    if (message && (text.startsWith("/broadcast") || castMedia)) {
      const owner = String(message.chat.id) === String(env.OWNER_ID);
      const body = (castMedia ? message.caption : text).slice("/broadcast".length).trim();
      if (!owner) {
        await callTelegram(env.BOT_TOKEN, "sendMessage", {
          chat_id: message.chat.id,
          text: "Команда недоступна.",
        });
      } else if (!body && !castMedia) {
        await callTelegram(env.BOT_TOKEN, "sendMessage", {
          chat_id: message.chat.id,
          text: [
            "Напишите текст следом: /broadcast Завтра занятий нет.",
            "",
            "Одному факультету — с решёткой впереди: /broadcast #фгп Завтра занятий нет.",
            "Всем, кроме факультета — с минусом: /broadcast #-фгп Новая функция для вас.",
            "Всему вузу: /broadcast #вуз:мгу Текст — всем факультетам МГУ.",
            "По умолчанию рассылка уходит всем, и преподавателям тоже. Только студентам: /broadcast #студенты Текст.",
            "Одной группе: /broadcast #фгп гр:301 Текст.",
            "Курсу: /broadcast #фгп курс:3 Текст (магистратура — маг:1).",
            "Одному человеку: /broadcast @ник Текст или /broadcast id:123456 Текст.",
            "После решётки — короткое название или id факультета из /faculties.",
            "",
            "С видео, гифкой или фото — пришлите его боту, а команду и текст впишите в подпись.",
          ].join("\n"),
        });
      } else {
        // «@ник Текст» или «id:123 Текст» — одному человеку.
        const person = body.match(castMedia ? /^(@\w{3,}|id:\d+)(?:\s+([\s\S]+))?$/ : /^(@\w{3,}|id:\d+)\s+([\s\S]+)$/);
        if (person) {
          const handle = person[1];
          const row = handle.startsWith("id:")
            ? await env.STATS.prepare("SELECT id, name, username FROM users WHERE id = ?").bind(Number(handle.slice(3))).first()
            : await env.STATS.prepare("SELECT id, name, username FROM users WHERE lower(username) = ?").bind(handle.slice(1).toLowerCase()).first();
          if (!row) {
            await callTelegram(env.BOT_TOKEN, "sendMessage", {
              chat_id: message.chat.id,
              text: `Не нашёл ${handle} среди тех, кто писал боту: написать первым бот может только им. Ничего не отправлено.`,
            });
          } else {
            const who = sender(row);
            await draftBroadcast(env, message.chat.id, (person[2] || "").trim(), {
              audience: { id: `u:${row.id}`, label: `Одному человеку: ${who}.` },
              media: castMedia,
            });
          }
          return new Response("ok");
        }
        // «#фгп Текст» — только одному факультету. С вложением текста после
        // решётки может и не быть: «#фгп» и видео.
        const tag = body.match(castMedia ? /^#(\S+)(?:\s+([\s\S]+))?$/ : /^#(\S+)\s+([\s\S]+)$/);
        // «#-фгп» — всем, кроме этого факультета.
        const except = Boolean(tag && tag[1].startsWith("-"));
        // «#вуз:мгу» — всем факультетам вуза сразу.
        const uniTag = tag && !except ? tag[1].match(/^вуз:(.+)$/i) : null;
        let found = null;
        // «#студенты Текст» — всем студентам, без преподавателей.
        const studentsTag = tag && !except && /^(студенты|students)$/i.test(tag[1]);
        if (studentsTag) {
          found = { id: "students", university: "Все студенты", short: "без преподавателей", label: "Всем студентам, без преподавателей" };
        } else if (uniTag) {
          const all = (await loadTenants().catch(() => [])).filter((t) => normalize(t.university) === normalize(uniTag[1]));
          if (all.length) found = { id: `in:${all.map((t) => t.id).join(",")}`, university: all[0].university, short: "все факультеты" };
        } else if (tag) {
          found = await findAudience(except ? tag[1].slice(1) : tag[1]);
        }
        // По умолчанию рассылка — всем (и преподавателям). «#студенты Текст» —
        // только студентам; «#все Текст» — то же, что без решётки.
        const allTag = tag && /^(все|all)$/i.test(tag[1]);
        let audience = allTag ? null : found ? { ...found, except } : null;
        let words = allTag ? (tag[2] || "").trim() : tag ? (tag[2] || "").trim() : body;
        // «#фгп гр:301 Текст» — одной группе, «#фгп курс:3» / «маг:1» — курсу.
        const narrow = tag && audience && !except && !uniTag && !studentsTag ? words.match(/^(гр|курс|маг):(\S+)(?:\s+([\s\S]*))?$/i) : null;
        if (narrow) {
          const kind = narrow[1].toLowerCase();
          let groups = [];
          try {
            groups = await tenantGroups(found);
          } catch {
            groups = null;
          }
          const picked = !groups
            ? []
            : kind === "гр"
              ? groups.filter((g) => normalize(g.id) === normalize(narrow[2]) || normalize(g.title || "") === normalize(narrow[2]))
              : groups.filter((g) => String(g.course) === narrow[2] && (kind === "маг") === (g.level === "магистратура"));
          if (!picked.length) {
            await callTelegram(env.BOT_TOKEN, "sendMessage", {
              chat_id: message.chat.id,
              text: groups
                ? `На ${found.short || found.faculty} нет ${kind === "гр" ? `группы «${narrow[2]}»` : `${narrow[2]} ${kind === "маг" ? "курса магистратуры" : "курса"}`}. Ничего не отправлено.`
                : "Не смог загрузить список групп факультета. Ничего не отправлено.",
            });
            return new Response("ok");
          }
          const what = kind === "гр" ? `группе ${picked[0].id}` : kind === "маг" ? `магистратуре, ${narrow[2]} курс (групп: ${picked.length})` : `${narrow[2]} курсу (групп: ${picked.length})`;
          audience = {
            id: `g:${picked.map((g) => groupKey(found, g.id)).join("|")}`,
            label: `Только ${found.university} · ${found.short || found.faculty}, ${what}`,
          };
          words = (narrow[3] || "").trim();
          if (!words && !castMedia) {
            await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: message.chat.id, text: "Нет текста после группы или курса. Ничего не отправлено." });
            return new Response("ok");
          }
        }
        if (tag && !audience && !allTag) {
          await callTelegram(env.BOT_TOKEN, "sendMessage", {
            chat_id: message.chat.id,
            text: `Не знаю факультета «${tag[1]}». Названия — в /faculties. Ничего не отправлено.`,
          });
        } else if (castMedia && words.length > CAPTION_MAX) {
          await callTelegram(env.BOT_TOKEN, "sendMessage", {
            chat_id: message.chat.id,
            text: `Подпись к вложению — не длиннее ${CAPTION_MAX} знаков, а в этой ${words.length}. Сократите текст. Ничего не отправлено.`,
          });
        } else {
          await draftBroadcast(env, message.chat.id, words, { audience, media: castMedia });
        }
      }
    }

    // «Расписание обновлено» всем — готовый текст на двух языках, с датой
    // версии и кнопкой. Тоже через черновик: отозвать рассылку нельзя.
    if (message && text.startsWith("/updated")) {
      if (!isOwner(env, message.chat.id)) {
        await callTelegram(env.BOT_TOKEN, "sendMessage", {
          chat_id: message.chat.id,
          text: "Команда недоступна.",
        });
      } else {
        // Обновляется по версии деканата только ФГП — ему и пишем, остальных не будим.
        const extra = text.replace(/^\/updated(@\w+)?/, "").trim();
        const audience = await findAudience("msu-fgp");
        await draftBroadcast(env, message.chat.id, await updatedText(extra), { button: true, audience });
      }
    }

    // Файлы расписаний, присланные раньше: отправляем на разбор все, что ещё не ушло.
    if (message && /^\/inbox(?:@\w+)?$/.test(text.trim())) {
      if (!isOwner(env, message.chat.id)) {
        await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: message.chat.id, text: "Команда недоступна." });
        return new Response("ok");
      }
      const sync = globalThis.SCHEDULE_INBOX_SYNC;
      if(env.consoleCall){
        const answer=sync?await sync(env,sendToInbox).catch(()=>"Не удалось разобрать файлы. Проверь входящие."):"Обработка файлов недоступна.";
        await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:message.chat.id,text:answer});
        return new Response("ok");
      }
      // Отвечаем Telegram сразу: загрузка файлов долгая, а без быстрого ответа
      // Telegram присылает ту же команду заново — отсюда повторные сообщения.
      await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: message.chat.id, text: "Смотрю входящие… Итог пришлю отдельным сообщением." }).catch(() => {});
      const chatId = message.chat.id;
      (async () => {
        const answer = sync ? await sync(env, sendToInbox).catch((error) => `Не вышло: ${String(error?.message || error).slice(0, 200)}`) : "Эта команда работает только на своём сервере.";
        await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: chatId, text: answer }).catch(() => {});
      })();
      return new Response("ok");
    }

    // Последние рассылки и их итог — только владельцу. У остановленной с
    // недосланными — кнопка «Дослать».
    if (message && /^\/g2048(?:@\w+)?(?:\s|$)/.test(text.trim())) {
      const answer = isOwner(env, message.chat.id) ? await gameCommand(env, text) : "Команда недоступна.";
      await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: message.chat.id, text: answer, parse_mode: "HTML" });
      return new Response("ok");
    }

    // /stopcast — остановить идущую рассылку: кто ещё не получил, тот не получит.
    if (message && /^\/stopcast(?:@\w+)?$/.test(text.trim()) && isOwner(env, message.chat.id)) {
      const live = await env.STATS.prepare("SELECT id FROM broadcasts WHERE status = 'sending'").all().then((r) => r.results || []).catch(() => []);
      for (const b of live) {
        await env.STATS.batch([
          env.STATS.prepare("UPDATE broadcasts SET status = 'cancelled' WHERE id = ?").bind(b.id),
          env.STATS.prepare("UPDATE outbox SET state = 'skipped' WHERE broadcast = ? AND state = 'pending'").bind(b.id),
        ]);
      }
      const sent = live.length
        ? await env.STATS.prepare(`SELECT SUM(state = 'sent') AS n FROM outbox WHERE broadcast IN (${live.map(() => "?").join(",")})`).bind(...live.map((b) => b.id)).first().catch(() => null)
        : null;
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: live.length ? `⏹ Рассылка остановлена. Успели получить: ${sent?.n || 0}. Остальным не уйдёт.` : "Сейчас ничего не рассылается.",
      });
      return new Response("ok");
    }
    if (message && /^\/casts(?:@\w+)?$/.test(text.trim())) {
      if (!isOwner(env, message.chat.id)) {
        await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: message.chat.id, text: "Команда недоступна." });
        return new Response("ok");
      }
      const { results = [] } = await env.STATS.prepare(
        `SELECT b.id, b.text, b.created, b.status, b.media_kind,
                SUM(o.state = 'sent') AS sent, SUM(o.state = 'failed') AS failed,
                SUM(o.state = 'duplicate') AS twins, SUM(o.state IN ('pending', 'sending')) AS waiting,
                SUM(o.state = 'skipped') AS skipped
         FROM broadcasts b LEFT JOIN outbox o ON o.broadcast = b.id
         WHERE b.status != 'draft' GROUP BY b.id ORDER BY b.id DESC LIMIT 6`
      ).all();
      if (!results.length) {
        await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: message.chat.id, text: "Рассылок ещё не было." });
        return new Response("ok");
      }
      const statusName = { sending: "⏳ идёт", done: "✅ закончена", cancelled: "⛔️ остановлена" };
      const buttons = [];
      const lines = results.map((row) => {
        const when = new Date(row.created).toLocaleString("ru-RU", { timeZone: "Europe/Moscow", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
        const head = String(row.text || "").replace(/\s+/g, " ").slice(0, 60);
        const parts = [`доставлено ${row.sent || 0}`, `не дошло ${row.failed || 0}`];
        if (row.twins) parts.push(`повтор не слали ${row.twins}`);
        if (row.waiting) parts.push(`в очереди ${row.waiting}`);
        if (row.skipped) parts.push(`не досланы ${row.skipped}`);
        if (row.status === "cancelled" && row.skipped) buttons.push([{ text: `▶️ Дослать №${row.id} (${row.skipped})`, callback_data: `resume:${row.id}` }]);
        return `№${row.id} · ${when} · ${statusName[row.status] || row.status}${row.media_kind ? " · 🎬" : ""}\n«${head}…»\n${parts.join(", ")}`;
      });
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: "📬 Последние рассылки:\n\n" + lines.join("\n\n"),
        reply_markup: buttons.length ? { inline_keyboard: buttons } : undefined,
      });
      return new Response("ok");
    }

    // Кнопка web_app передаёт подпись Telegram для входа в закрытую бету.
    if (message?.chat.type === "private" && /^\/beta(?:@\w+)?\s*$/.test(text)) {
      const allowed = await canAccessBeta(env, message.from?.id);
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: allowed ? "🧪 Тестовая версия расписания (ветка beta)." : "Команда недоступна.",
        reply_markup: allowed
          ? { inline_keyboard: [[{ text: "🧪 Открыть тестовую версию", web_app: { url: BETA_URL } }]] }
          : undefined,
      });
      return new Response("ok");
    }

    // Удалить комментарий по номеру — только владелец.
    if (message && text.startsWith("/delcomment")) {
      const reply = isOwner(env, message.chat.id)
        ? await deleteCommentCommand(env, text)
        : "Команда недоступна.";
      await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: message.chat.id, text: reply });
    }

    // Бан в комментариях — только владелец. Сверяем целое слово: «/bans»
    // начинается с «/ban».
    const banCmd = text.match(/^\/(ban|unban|bans)(?:@\w+)?(?:\s|$)/)?.[1];
    if (message && banCmd) {
      let reply = { text: "Команда недоступна." };
      if (isOwner(env, message.chat.id)) {
        if (banCmd === "ban") reply = await banCommand(env, text, findPerson);
        else if (banCmd === "unban") reply = { text: await unbanCommand(env, text, findPerson) };
        else reply = { text: await bansList(env) };
      }
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: reply.text,
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
        reply_markup: reply.keyboard ? { inline_keyboard: reply.keyboard } : undefined,
      });
    }

    // Что студенты пишут боту: /messages [N] — последние; /readkey — ключ чтения
    // для закрытого адреса (новый ключ отменяет прежний). Только владелец.
    if (message && /^\/(messages|readkey)(?:@\w+)?(?:\s|$)/.test(text)) {
      let reply = "Команда недоступна.";
      if (isOwner(env, message.chat.id)) {
        if (/^\/readkey/.test(text)) {
          const key = await Promise.resolve(globalThis.SCHEDULE_READ_KEY?.()).catch(() => null);
          reply = key ? `Ключ чтения (прежний больше не работает):\n<code>${key}</code>\n\nНикому не пересылайте.` : "Недоступно на этом сервере.";
        } else {
          const n = Math.min(40, Math.max(1, Number(text.split(/\s+/)[1]) || 15));
          const rows = (await Promise.resolve(globalThis.SCHEDULE_READ_NOTES?.(n)).catch(() => [])) || [];
          // Split plain text between complete entries. Never truncate inside an HTML tag/entity.
          if (rows.length) {
            const entries=[];
            let page = "Входящие";
            for (const r of rows) {
              const stamp = new Date(r.at);
              const time = Number.isFinite(stamp.getTime()) ? stamp.toLocaleString("ru-RU",{timeZone:"Europe/Moscow"})+" МСК" : "";
              const label = [sender(r),time,r.file?"📎":""].filter(Boolean).join(" · ");
              const input = String(r.text || "(без текста)");
              const body = input.length>3600 ? input.slice(0,3600).replace(/[\uD800-\uDBFF]$/,"")+"…" : input;
              const entry = "\n\n"+label+"\n"+body;
              if (page.length+entry.length>4000) {
                entries.push({text:page});
                page = "Входящие";
              }
              page += entry;
            }
            entries.push({text:page});
            if(env.consoleCall)await env.consoleCall.pages(env.BOT_TOKEN,entries);
            else for(const item of entries)await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:message.chat.id,...item,protect_content:true});
            return new Response("ok");
          }
          reply = "Сообщений пока нет.";
        }
      }
      await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: message.chat.id, text: reply, parse_mode: "HTML" });
    }

    // «Неделя магната»: /ref, /ref start, /ref stop — только владелец.
    if (message && /^\/ref(?:@\w+)?(?:\s|$)/.test(text)) {
      const answer = isOwner(env, message.chat.id) ? await refCommand(env, text).catch((e) => `Ошибка: ${escape(String(e?.message || e))}`) : "Команда недоступна.";
      await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: message.chat.id, text: answer, parse_mode: "HTML" });
    }

    // Подслушка: сводка, выключатель, кто автор, удалить, бан — только владелец.
    if (message && /^\/(forum|fwho|fdel|fban|ftester|funtester|fmod|funmod|froles|fclose|fopen|fclear|fstats)(?:@\w+)?(?:\s|$)/.test(text)) {
      const answer = isOwner(env, message.chat.id) ? await forumCommand(env, text, findPerson) : { text: "Команда недоступна." };
      const entries=[answer,...(answer.queue||[])].map(item=>({
        text:item.text,parse_mode:"HTML",link_preview_options:{is_disabled:true},
        reply_markup:item.keyboard?{inline_keyboard:item.keyboard}:undefined
      }));
      if(env.consoleCall)await env.consoleCall.pages(env.BOT_TOKEN,entries);
      else for(const item of entries)await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:message.chat.id,...item});
      // Человеку, которому выдали роль, — сообщение с кнопкой в тестовую версию.
      if (answer.notify) {
        await callTelegram(env.BOT_TOKEN, "sendMessage", {
          chat_id: answer.notify.chat,
          text: answer.notify.text,
          reply_markup: { inline_keyboard: [[{ text: answer.notify.button, web_app: { url: BETA_URL } }]] },
        }).catch(() => {});
      }
    }

    // Кто, куда и что писал — только владелец.
    if (message && text.startsWith("/comments")) {
      const replies = isOwner(env, message.chat.id)
        ? await listCommentsCommand(env, text)
        : ["Команда недоступна."];
      const entries=replies.map(text=>({text,parse_mode:"HTML",link_preview_options:{is_disabled:true}}));
      if(env.consoleCall)await env.consoleCall.pages(env.BOT_TOKEN,entries);
      else for(const item of entries)await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:message.chat.id,...item});
    }

    // Назначать старост может только владелец.
    // Студент просит права сам: командой, словами или по ссылке из приложения.
    const wantsStarosta =
      message &&
      message.chat.type === "private" &&
      !isOwner(env, message.chat.id) &&
      (/^\/starosta(?:@\w+)?\s*$/.test(text) || /^\/start(?:@\w+)?\s+starosta$/.test(text) || /^\s*я\s+староста[\s.!)]*$/i.test(text));
    if (wantsStarosta && message.from?.id) {
      const answer = await requestStarosta(env, message.from).catch(() => ({ text: "Не получилось отправить заявку. Попробуйте ещё раз чуть позже." }));
      await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: message.chat.id, ...answer });
    } else if (message && ["group", "supergroup"].includes(message.chat.type) && /^\/starosta(?:@FGPshedulebot)?\s*$/i.test(text)) {
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: "Открой @FGPshedulebot в личке и отправь /starosta.",
      });
    } else if (message && (text.startsWith("/starosta") || text.startsWith("/unstarosta"))) {
      let reply = "Команда недоступна.";
      if (isOwner(env, message.chat.id)) {
        reply = text.startsWith("/unstarosta")
          ? await handleUnstarosta(env, text)
          : await handleStarosta(env, text);
      }
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: reply,
        parse_mode: "HTML",
      });
    }

    // Отмена пар меняет расписание всем — только владелец.
    if (message && /^\/hellos?(?:@\w+)?(?:\s|$)/.test(text)) {
      let reply = "Команда недоступна.";
      if (isOwner(env, message.chat.id)) {
        reply = /^\/hellos/.test(text) ? await hellosList(env) : await helloCommand(env, text);
      }
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: reply,
        parse_mode: "HTML",
      });
    }

    // /today — пары текстом (работает везде); /widget — то же живым виджетом
    // (Bot API 10.4). Виджеты Telegram включает постепенно: на старых версиях
    // приложения вместо них «сообщение не поддерживается», поэтому пока они
    // по отдельной команде.
    // Кнопки над клавиатурой: «📅 Мои пары» — как /today, «🌙 Завтра» — как /tomorrow.
    const KB_TODAY = "☀️ Сегодня";
    const KB_OLD = "📅 Мои пары";
    const KB_TOMORROW = "🌙 Завтра";
    const wantsTomorrow = message && message.chat.type === "private" && (text === KB_TOMORROW || /^\/tomorrow(?:@\w+)?\s*$/.test(text));
    const wantsWidget = message && (wantsTomorrow || /^\/(?:widget|today)(?:@\w+)?\s*$/.test(text) || (message.chat.type === "private" && (text === KB_TODAY || text === KB_OLD || /^\/start(?:@\w+)?\s+today$/.test(text))));
    if (wantsWidget && message.chat.type === "private" && message.from?.id) {
      const auto=/^\/widget(?:@\w+)?\s*$/.test(text)||text===KB_OLD;
      const shift=(await env.STATS.prepare("SELECT shift FROM reminders WHERE tg_id=?").bind(message.from.id).first())?.shift||0;
      const day=auto?null:moveDay(moscowNow(shift).day,wantsTomorrow?1:0);
      const sent=await deliverDay(env,message.from.id,day);
      if(!sent.ok)await callTelegram(env.BOT_TOKEN,"sendMessage",{chat_id:message.chat.id,
        text:"Не получилось отправить расписание. Попробуй ещё раз через минуту.\n\n— Команда :Расписания"});
      // В чате — только виджет: нажатие кнопки и прежний виджет убираем,
      // новый закрепляем. Текстом бот ничего не отвечает.
      // Текстовый запасной ответ (Telegram не пустил виджет) не закрепляем.
      if (!env.consoleCall && sent?.ok && sent.result?.message_id && env.STATS && !sent.viaText && !sent.viaCard) {
        await callTelegram(env.BOT_TOKEN, "deleteMessage", { chat_id: message.chat.id, message_id: message.message_id }).catch(() => {});
        const key = `widgetpin:${message.chat.id}`;
        const prev = await env.STATS.prepare("SELECT value FROM forum_settings WHERE key = ?").bind(key).first().catch(() => null);
        if (prev?.value) await callTelegram(env.BOT_TOKEN, "deleteMessage", { chat_id: message.chat.id, message_id: Number(prev.value) }).catch(() => {});
        await callTelegram(env.BOT_TOKEN, "pinChatMessage", { chat_id: message.chat.id, message_id: sent.result.message_id, disable_notification: true }).catch(() => {});
        await env.STATS.prepare("INSERT INTO forum_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
          .bind(key, String(sent.result.message_id)).run().catch(() => {});
      }
    }
    // /pairs в чате курса — кнопки «Мои пары»: каждому — его расписание, видно только ему.
    if (message && /^\/pairs(?:@\w+)?\s*$/.test(text) && (message.chat.type === "group" || message.chat.type === "supergroup")) {
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: "📅 Нажмите — бот покажет ваши пары. Ответ увидите только вы.",
        reply_markup: { inline_keyboard: [[{ text: "Мои пары сегодня", callback_data: "my:0" }, { text: "Завтра", callback_data: "my:1" }]] },
      }).catch(() => {});
    }

    // Написать студенту от имени бота: /say <id> текст. id — из сообщения
    // «📥 Расписание … · id 123». Ответ студента приходит владельцу сюда же.
    if (message && /^\/say(?:@\w+)?\s+\d{3,}(?:\s|$)/.test(text)) {
      const reply = isOwner(env, message.chat.id) ? await sayCommand(env, text) : "Команда недоступна.";
      await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: message.chat.id, text: reply, parse_mode: "HTML" });
      return new Response("ok");
    }
    // Всё, что люди пишут боту в личку (кроме команд), — владельцу, с id:
    // на любое такое сообщение можно ответить reply. Файлы-документы сюда не
    // входят: их бот уже пересылает сам вместе с «📥 Расписание…».
    if (
      message &&
      message.chat.type === "private" &&
      !isOwner(env, message.chat.id) &&
      message.from?.id &&
      !message.document &&
      (message.text ? !message.text.startsWith("/") && !["📅 Мои пары", "☀️ Сегодня", "🌙 Завтра"].includes(message.text) && !/^\s*я\s+староста[\s.!)]*$/i.test(message.text) : message.photo || message.voice || message.sticker || message.video)
    ) {
      {
        const who = sender(message.from,{html:true});
        await callTelegram(env.BOT_TOKEN, "sendMessage", {
          chat_id: env.OWNER_ID,
          parse_mode: "HTML",
          text: `💬 ${who}\n\n${escape(message.text || message.caption || "(файл ниже)")}\n\n<i>Ответьте на это сообщение (reply) — уйдёт ему.</i>`,
        }).catch(() => {});
        if (!message.text) {
          await callTelegram(env.BOT_TOKEN, "forwardMessage", { chat_id: env.OWNER_ID, from_chat_id: message.chat.id, message_id: message.message_id }).catch(() => {});
        }
      }
    }

    if (message && /^\/karma(?:@\w+)?(?:\s|$)/.test(text)) {
      const reply = isOwner(env, message.chat.id) ? await karmaCommand(env, text, findPerson) : "Команда недоступна.";
      await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: message.chat.id, text: reply, parse_mode: "HTML" });
    }

    if (message && /^\/winter(?:@\w+)?(?:\s|$)/i.test(text)) {
      const mode = text.trim().toLowerCase().split(/\s+/).slice(1).join(" ");
      let reply = "Команда недоступна.";
      if (message.chat.type === "private" && isOwner(env, message.from?.id) && isOwner(env, message.chat.id)) {
        if (mode === "on" || mode === "off") {
          await env.STATS.prepare("INSERT INTO forum_settings (key, value) VALUES ('winter:2026', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
            .bind(mode === "on" ? "1" : "0").run();
          reply = mode === "on" ? "Новогодняя тема включена для всех. Вернуть прежние темы — /winter off." : "Новогодняя тема выключена. Приложение снова показывает каждому его личное оформление.";
        } else {
          reply = (await winterEnabled(env) ? "Новогодняя тема включена." : "У пользователей личные темы.") + " Включить — /winter on. Вернуть личные темы — /winter off.";
        }
      }
      await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: message.chat.id, text: reply });
    }

    if (message && /^\/themes?(?:@\w+)?(?:\s|$)/.test(text)) {
      let reply = "Команда недоступна.";
      if (isOwner(env, message.chat.id)) {
        reply = text.startsWith("/themes") ? await themesList(env) : await themeCommand(env, text);
      }
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: reply,
        parse_mode: "HTML",
      });
    }

    // Личное сообщение одному человеку от имени бота: /dm @ivanov текст.
    if (message && /^\/dm(?:@\w+)?(?:\s|$)/.test(text)) {
      const reply = isOwner(env, message.chat.id) ? await directMessage(env, text) : "Команда недоступна.";
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: reply,
        parse_mode: "HTML",
      });
    }

    if (message && /^\/clicker(?:@\w+)?(?:\s|$)/.test(text)) {
      const reply = isOwner(env, message.chat.id) ? await clickerCommand(env, text) : "Команда недоступна.";
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: reply,
        parse_mode: "HTML",
      });
    }

    if (message && /^\/(un)?important(?:@\w+)?(?:\s|$)/.test(text)) {
      const reply = isOwner(env, message.chat.id) ? await importantCommand(env, text) : "Команда недоступна.";
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: reply,
        parse_mode: "HTML",
      });
    }

    if (message && /^\/queues(?:@\w+)?(?:\s|$)/.test(text)) {
      const reply = isOwner(env, message.chat.id)
        ? await queuesCommand(env, text)
        : "Команда недоступна.";
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: reply.slice(0, 4000),
        parse_mode: "HTML",
      });
    }

    if (message && /^\/(un)?watch(?:@\w+)?(?:\s|$)/.test(text)) {
      // Право проверяем по автору, а не по чату: команду шлют из чата курса.
      if (isOwner(env, message.from?.id)) {
        await watchCommand(env, message, !text.startsWith("/unwatch"));
      }
    }

    if (message && /^\/(block|unblock|blocks)(?:@\w+)?(?:\s|$)/.test(text)) {
      const owner = String(message.chat.id) === String(env.OWNER_ID);
      let reply = "Команда недоступна.";
      if (owner) {
        reply = text.startsWith("/blocks")
          ? await blocksList(env)
          : text.startsWith("/unblock")
            ? await unblockCommand(env, text)
            : await blockCommand(env, text);
      }
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: reply,
        parse_mode: "HTML",
      });
    }

    if (message && (text.startsWith("/change") || text.startsWith("/unchange"))) {
      const owner = String(message.chat.id) === String(env.OWNER_ID);
      let reply = "Команда недоступна.";
      if (owner) {
        reply = text.startsWith("/unchange") ? await handleUnchange(env, text) : await handleChange(env, text);
      }
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: reply,
        parse_mode: "HTML",
      });
    }

    if (message && (text.startsWith("/cancel") || text.startsWith("/uncancel"))) {
      const owner = String(message.chat.id) === String(env.OWNER_ID);
      let reply = "Команда недоступна.";
      if (owner) {
        reply = text.startsWith("/uncancel")
          ? await handleUncancel(env, text)
          : await handleCancel(env, text);
      }
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: reply,
        parse_mode: "HTML",
      });
    }

    // Объявления публикуются от имени расписания — тоже только владелец.
    if (message && (text.startsWith("/notice") || text.startsWith("/unnotice"))) {
      const owner = String(message.chat.id) === String(env.OWNER_ID);
      let reply = "Команда недоступна.";
      if (owner) {
        reply = text.startsWith("/unnotice")
          ? await handleUnnotice(env, text)
          : await handleNotice(env, text);
      }
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: reply,
        parse_mode: "HTML",
      });
    }

    // Метки рекламы и счётчик по факультетам — владельцу.
    if (message && /^\/(ads|faculties)(?:@\w+)?(?:\s|$)/.test(text)) {
      let reply = "Команда недоступна.";
      if (isOwner(env, message.chat.id)) {
        reply = text.startsWith("/ads") ? await adsReport(env) : await facultiesReport(env);
      }
      await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: message.chat.id, text: reply.slice(0, 4000), parse_mode: "HTML" });
    }

    // Заходы одного человека — только владельцу.
    if (message && /^\/visits(?:@\w+)?(?:\s|$)/.test(text)) {
      const allowed = String(message.chat.id) === String(env.OWNER_ID);
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: allowed ? await visitsReport(env, text.split(/\s+/)[1] || "") : "Команда недоступна.",
        parse_mode: "HTML",
      });
    }

    // Бот запоминает группы, где он есть, — для /say владельца.
    if (message && (message.chat.type === "group" || message.chat.type === "supergroup") && env.STATS) {
      await env.STATS.prepare("CREATE TABLE IF NOT EXISTS bot_chats (chat_id TEXT PRIMARY KEY, title TEXT, seen TEXT)").run().catch(() => {});
      await env.STATS.prepare("INSERT INTO bot_chats (chat_id, title, seen) VALUES (?, ?, ?) ON CONFLICT(chat_id) DO UPDATE SET title = excluded.title, seen = excluded.seen")
        .bind(String(message.chat.id), message.chat.title || "", new Date().toISOString()).run().catch(() => {});
    }

    // /say — написать в группу от имени бота. Только владелец, только в личке.
    // «/say» — список групп с номерами; «/say 3 текст» или «/say -100… текст» — отправить.
    if (message && /^\/say(?:@\w+)?(?:\s|$)/.test(text) && message.chat.type === "private" && String(message.chat.id) === String(env.OWNER_ID)) {
      await env.STATS.prepare("CREATE TABLE IF NOT EXISTS bot_chats (chat_id TEXT PRIMARY KEY, title TEXT, seen TEXT)").run().catch(() => {});
      const { results: chats = [] } = await env.STATS.prepare("SELECT chat_id, title FROM bot_chats ORDER BY seen DESC LIMIT 50").all().catch(() => ({ results: [] }));
      const m = text.match(/^\/say(?:@\w+)?\s+(\S+)\s+([\s\S]+)$/);
      let reply;
      if (!m) {
        reply = chats.length
          ? "Группы, где есть бот:\n" + chats.map((c, i) => `${i + 1}. ${c.title || "без названия"} (${c.chat_id})`).join("\n") + "\n\nОтправить: /say <номер или id> <текст>"
          : "Пока не видел ни одной группы. Бот запоминает группу, когда в ней кто-то пишет.\nМожно сразу по id: /say -100… текст";
      } else {
        const target = /^\d{1,2}$/.test(m[1]) ? chats[Number(m[1]) - 1]?.chat_id : m[1];
        if (!target) reply = "Нет группы с таким номером. /say — список.";
        else {
          const r = await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: target, text: m[2] }).then((x) => x.json()).catch((e) => ({ ok: false, description: String(e) }));
          const title = chats.find((c) => c.chat_id === String(target))?.title || target;
          reply = r.ok ? `✅ Отправлено в «${title}».` : `❌ Не отправилось: ${r.description || "ошибка"}`;
        }
      }
      await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: message.chat.id, text: reply });
      return new Response("ok");
    }

    // Дежурство Claude: раз в полчаса он читает входящие и подключает новые
    // расписания. /offduty — снять с дежурства, /onduty — вернуть. Метка
    // ложится в журнал сообщений с пометкой owner — её Claude и ищет.
    if (message && /^\/(offduty|onduty)\b/.test(text) && String(message.chat.id) === String(env.OWNER_ID)) {
      const off = text.startsWith("/offduty");
      await Promise.resolve(globalThis.SCHEDULE_SAVE_NOTE?.(message.from, off ? "#offduty" : "#onduty", false, true)).catch(() => {});
      await callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: message.chat.id, text: off ? "🛑 Снял Claude с дежурства — на следующей проверке он остановится." : "✅ Claude снова на дежурстве." });
      return new Response("ok");
    }

    // Сводка и список — только владельцу: данные чужие.
    if (message && (text.startsWith("/stats") || text.startsWith("/who"))) {
      const allowed = String(message.chat.id) === String(env.OWNER_ID);
      let reply = "Команда недоступна.";
      if (allowed) {
        reply = text.startsWith("/stats")
          ? await buildStats(env)
          : await buildWho(env, text.split(/\s+/)[1] || null, /^\/whonew(?:@FGPshedulebot)?\s*$/i.test(text));
      }
      await callTelegram(env.BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: reply,
        parse_mode: "HTML",
      });
    }

    return new Response("ok");
  },

  // Раз в минуту разбираем очередь рассылки.
  async scheduled(event, env, ctx) {
    // Напоминания и рассылки теперь шлёт свой сервер. Здесь остался сторож:
    // раз в минуту смотрит на сервер со стороны и пишет владельцу, если
    // что-то сломалось.
    if (!OWN_SERVER && MOVED_TO) {
      ctx.waitUntil(watchServer(env).catch((error) => console.log("watch failed", String(error?.message || error))));
      return;
    }
    // Лимит обращений наружу — общий на весь запуск. Сначала напоминания:
    // они привязаны ко времени. Рассылке — что осталось, остальное она
    // доотправит в следующие минуты. Запас в 6 — на запросы к базе.
    ctx.waitUntil(
      (async () => {
        const used = await sendReminders(env).catch((error) => {
          console.log("reminders failed", String(error?.message || error));
          return REMIND_BATCH;
        });
        await drainOutbox(env, Math.min(BATCH, SEND_BUDGET - (used || 0)));
        // Уведомления об изменениях — только на своём сервере: в облаке не
        // хватило бы лимита обращений.
        if (OWN_SERVER) await runAlerts(env).catch((error) => console.log("alerts failed", String(error?.message || error)));
        await forumFun(env, (chat, text) => callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: chat, text })).catch((error) => console.log("forum fun failed", String(error?.message || error)));
        await refTick(env, (text) => callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: env.OWNER_ID, text, parse_mode: "HTML" })).catch((error) => console.log("ref tick failed", String(error?.message || error)));
        await promoTick(env).catch((error) => console.log("promo tick failed", String(error?.message || error)));
        await ensureTodayCommand(env).catch(() => {});
        await ensureWidgetUpdates(env).catch(() => {});
        await gameTick(
          env,
          (text) => callTelegram(env.BOT_TOKEN, "sendMessage", { chat_id: env.OWNER_ID, text, parse_mode: "HTML" }),
          (chat, text) =>
            callTelegram(env.BOT_TOKEN, "sendMessage", {
              chat_id: chat,
              text,
              parse_mode: "HTML",
              reply_markup: { inline_keyboard: [[{ text: "🎮 Играть", url: "https://t.me/FGPshedulebot?start=g2048" }]] },
            })
        ).catch((error) => console.log("2048 tick failed", String(error?.message || error)));
      })()
    );
  },
};
