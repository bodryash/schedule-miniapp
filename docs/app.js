const tg = window.Telegram?.WebApp;

/* ---------- Язык ---------- */

// Язык выбирает index.html до загрузки: словарь (i18n.js) подключается
// только для нерусского, русским он не стоит ни байта.
const LANG = window.__lang || "ru";
const DICT = window.I18N?.[LANG] || {};
const LOCALE = { ru: "ru-RU", en: "en-GB", zh: "zh-CN", ko: "ko-KR" }[LANG] || "ru-RU";
const LANG_KEY = "schedule.lang";

// В старых WebView Telegram AbortController есть раньше AbortSignal.timeout.
// Одинаковое ограничение времени для запуска, обновления и Подслушки.
function requestTimeout(ms) {
  if (typeof AbortSignal !== "undefined" && AbortSignal.timeout) return AbortSignal.timeout(ms);
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
}

/** Перевод по русской строке-ключу; {n} подставляются. Нет перевода — русский. */
function t(text, vars) {
  const template = DICT[text] ?? text;
  return vars ? template.replace(/\{(\w+)\}/g, (_, key) => vars[key]) : template;
}

// Названия предметов: data/subjects.json, общий с ботом. Новый предмет без
// перевода показывается по-русски — ничего не ломается.
let SUBJECTS = {};

function tr(subject) {
  if (LANG === "ru" || !subject) return subject;
  if (SUBJECTS[subject]?.[LANG]) return SUBJECTS[subject][LANG];
  const draft = " · " + t("Проект");
  if (subject.endsWith(draft)) return tr(subject.slice(0, -draft.length)) + draft;
  const attempt = subject.match(/^(.+?)\s*[-–—]\s*(первая попытка|вторая попытка)$/i);
  if (attempt) return tr(attempt[1]) + " — " + t(attempt[2].toLowerCase());
  const taught = subject.match(/^(.+?)\s+\(((?:проф\.|доц\.|ст\.\s*пр|пр\.|преп\.|зав\.|акад\.)[^()]+)\)$/i);
  if (taught) return tr(taught[1]) + " (" + teacherTitle(taught[2]) + ")";
  const part = subject.match(/^(.+) \((письменная часть|устная часть)\)$/i);
  if (part) return tr(part[1]) + " (" + t(part[2].toLowerCase()) + ")";
  return t(subject);
}

function teacherTitle(field) {
  if (LANG === "ru" || !field) return field;
  return field.replace(/(^|,\s*)(ст\.\s*преп\.|зав\.\s*каф\.|доц\.|проф\.|преп\.|пр\.|акад\.)\s*/gi,
    (_, sep, rank) => sep + t(rank.toLowerCase().replace(/\s/g, "")) + " ");
}

const MONTHS_GENITIVE = [
  "января", "февраля", "марта", "апреля", "мая", "июня",
  "июля", "августа", "сентября", "октября", "ноября", "декабря",
];

/** Пометки из PDF: «с 16.09.2026 года; на английском языке». */
function trNote(note) {
  if (LANG === "ru") return note;
  return note
    .split("; ")
    .map((part) => {
      let match = part.match(/^с (\d{1,2}\.\d{2})\.\d{4}(?: года)?$/);
      if (match) return t("с {date}", { date: match[1] });
      match = part.match(/^с (\d{1,2}) ([а-я]+) \d{4} года$/);
      if (match && MONTHS_GENITIVE.includes(match[2])) {
        const month = String(MONTHS_GENITIVE.indexOf(match[2]) + 1).padStart(2, "0");
        return t("с {date}", { date: `${match[1].padStart(2, "0")}.${month}` });
      }
      match = part.match(/^(\d{2}\.\d{2})\.\d{4} разово отмена$/);
      if (match) return t("{date} — разовая отмена", { date: match[1] });
      return t(part);
    })
    .join("; ");
}

/** Статичные тексты из index.html: помечены data-i18n, ключ — сам текст. */
function translatePage() {
  document.title = t(":Расписание");
  if (LANG === "ru") return;
  for (const node of document.querySelectorAll("[data-i18n]")) {
    node.textContent = t(node.textContent.replace(/\s+/g, " ").trim());
  }
  for (const node of document.querySelectorAll("[placeholder]")) {
    node.placeholder = t(node.placeholder);
  }
  for (const node of document.querySelectorAll("[aria-label]")) {
    node.setAttribute("aria-label", t(node.getAttribute("aria-label")));
  }
  for (const node of document.querySelectorAll("optgroup[data-i18n-label]")) {
    node.label = t(node.label);
  }
}
const STORAGE_KEY = "schedule.prefs";

// Шрифт цифр — дело вкуса и к расписанию не относится: хранится отдельно
// от настроек группы и не сбрасывается при смене факультета.
const DIGITS = { modern: "Современный", tall: "Вытянутый", pixel: "Пиксельный", plain: "Обычный" };
// Два независимых выбора: цифры (числа дней, время пар) и шапка (день и дата).
const FONT_PICKS = [
  { attr: "digits", key: "schedule.digits", title: "Шрифт цифр", sample: () => "09:00" },
  { attr: "head", key: "schedule.head", title: "Шрифт шапки", sample: () => t("Суббота") },
];
function fontStyle(pick) {
  try {
    const saved = localStorage.getItem(pick.key);
    return Object.hasOwn(DIGITS, saved) ? saved : "modern";
  } catch {
    return "modern";
  }
}
for (const pick of FONT_PICKS) document.body.dataset[pick.attr] = fontStyle(pick);

// Светлая или тёмная тема. По умолчанию — как в Telegram; выбор человека
// сильнее и хранится на устройстве. Цвета заданы в index.html, чтобы
// заставка сразу была нужного цвета.
const SCHEME_KEY = "schedule.scheme";
const SCHEMES = { auto: "Как в Telegram", light: "Светлая", dark: "Тёмная" };
const SCHEME_BG = { light: "#ffffff", dark: "#16181d" };

function scheme() {
  try {
    const saved = localStorage.getItem(SCHEME_KEY);
    return saved === "light" || saved === "dark" ? saved : "auto";
  } catch {
    return "auto";
  }
}

function applyScheme(value = scheme()) {
  if (value === "auto") delete document.documentElement.dataset.scheme;
  else document.documentElement.dataset.scheme = value;
  // Шапка и фон самого окна Telegram — в тон, иначе вокруг останется рамка другого цвета.
  const telegram = window.Telegram?.WebApp;
  try {
    telegram?.setHeaderColor?.(value === "auto" ? "bg_color" : SCHEME_BG[value]);
    telegram?.setBackgroundColor?.(value === "auto" ? "bg_color" : SCHEME_BG[value]);
  } catch {
    // Старый клиент не умеет — останется рамка, расписанию это не мешает.
  }
}
applyScheme();

/**
 * Смена темы — плавным перетеканием, а не миганием: старый вид растворяется
 * в новом. Где браузер умеет View Transitions — снимком всего экрана, иначе
 * на полсекунды включаем переходы цветов у всех элементов.
 */
function smoothLook(change) {
  const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (still) return change();
  if (document.startViewTransition) {
    try {
      document.documentElement.classList.add("look-vt");
      const run = document.startViewTransition(change);
      run.finished.finally(() => document.documentElement.classList.remove("look-vt"));
      return;
    } catch {
      document.documentElement.classList.remove("look-vt");
    }
  }
  const root = document.documentElement;
  root.classList.add("look-fade");
  clearTimeout(smoothLook.timer);
  change();
  smoothLook.timer = setTimeout(() => root.classList.remove("look-fade"), 560);
}
// Где живёт бот: свой сервер в России. Прежний адрес в Cloudflare остался
// переходником для версий приложения, которые ещё лежат в кэше.
const API_URL = "https://api.bodryash.ru";
const HIT_URL = `${API_URL}/hit`;

/**
 * Сообщает воркеру, что расписание открыли: обезличенный счётчик, чтобы
 * понимать, каким курсам приложение нужно, а до кого ссылка не дошла.
 * Отправляем подписанный Telegram initData — иначе счётчик накрутит кто
 * угодно одной командой. Вне Telegram не считаем.
 */
function countOpen(group) {
  if (!tg?.initData) return;
  try {
    const body = JSON.stringify({ initData: tg.initData, group });
    navigator.sendBeacon(HIT_URL, new Blob([body], { type: "text/plain" }));
  } catch {
    // Счётчик не должен мешать расписанию работать.
  }
}

/* ---------- «Неделя магната»: конкурс приглашений ---------- */
const REF_URL = `${API_URL}/ref`;
let refState = null;

async function loadRef() {
  if (!tg?.initData) return;
  try {
    const res = await fetch(REF_URL, { method: "POST", body: JSON.stringify({ initData: tg.initData }) });
    const state = await res.json();
    refState = res.ok && state?.ok && typeof state.link==="string" && state.link ? state : null;
  } catch {
    refState = null;
  }
  renderRefBanner();
}

function refLeft(ends) {
  const ms = Math.max(0, ends - Date.now());
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  return d ? t("{d} д {h} ч", { d, h }) : t("{h} ч {m} мин", { h, m: Math.floor((ms % 3600000) / 60000) });
}

/** Плашка под датой — пока идёт неделя. */
function renderRefBanner() {
  let node = document.getElementById("pot-banner");
  if (!refState?.ok || !refState.live || !els.freedom) return node?.remove();
  if (!node) {
    node = el("button", "pot-banner");
    node.id = "pot-banner";
    node.type = "button";
    node.addEventListener("click", () => {
      haptic("medium");
      openRef();
    });
    (document.querySelector(".flag-ribbon") || els.freedom).after(node);
  }
  const coin = el("span", "pot-banner-coin");
  const img = el("img");
  img.src = "img/moneypot-8875.png";
  img.alt = "";
  coin.append(img);
  const body = el("span", "pot-banner-body");
  body.append(el("b", "", t("Выиграй NFT Money Pot #8875")), el("span", "", refState.count ? t("Вы привели: {n} · место {p}", { n: refState.count, p: refState.place || "—" }) : t("Неделя магната · позови друзей")));
  node.replaceChildren(coin, body, el("span", "pot-banner-left", refLeft(refState.ends)));
}

/** Из меню «⋯»: свежие цифры с сервера, потом окно. Ссылка есть и до старта конкурса. */
async function openRefFresh() {
  if (!tg?.initData) return toast(t("Откройте расписание в Telegram — там будет ваша ссылка"));
  await loadRef();
  if (refState?.ok) openRef();
  else toast(t("Не удалось получить ссылку — попробуйте ещё раз"));
}

/** Живая анимация подарка: lottie грузим только при открытии окна. */
let lottieLoad = null;
function playGift(box, still) {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  lottieLoad ||= new Promise((resolve, reject) => {
    if (window.lottie) return resolve(window.lottie);
    const script = document.createElement("script");
    script.src = "vendor/lottie_light-5.12.2.min.js";
    script.onload = () => resolve(window.lottie);
    script.onerror = reject;
    document.head.append(script);
  });
  lottieLoad
    .then((lottie) => {
      const anim = lottie.loadAnimation({ container: box, renderer: "svg", loop: true, autoplay: true, path: "img/moneypot-8875.json" });
      anim.addEventListener("DOMLoaded", () => still.remove());
    })
    .catch(() => {});
}

/** Монета с номером места — вместо эмодзи-медалей. */
function potBadge(n) {
  return el("span", `pot-badge pot-badge--${n}`, String(n));
}

function refShareText() {
  return t("Расписание нашей группы прямо в Telegram: пары, замены, аудитории и напоминания. Открывай 👇");
}

function openRef() {
  const st = refState;
  if (!st?.ok) return;
  document.getElementById("pot-sheet")?.remove();
  const back = el("div", "sheet-backdrop pot-backdrop");
  back.id = "pot-sheet";
  back.hidden = true;
  const sheet = el("div", "sheet pot-sheet");
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-modal", "true");
  // Конкурса нет (кончился или не начат) — просто своя ссылка, без подарка и призов.
  if (!st.live) {
    const x = el("button", "sheet-x", "×");
    x.type = "button";
    x.setAttribute("aria-label", t("Закрыть"));
    x.addEventListener("click", () => slideSheetAway(back));
    sheet.append(x, el("h2", "pot-title", t("Ссылка для друзей")), el("p", "pot-sub", t("Позови одногруппников — расписание группы у всех в Telegram: пары, замены и аудитории.")));
    const link = el("button", "pot-link", st.link.replace("https://", ""));
    link.type = "button";
    link.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(st.link);
        haptic("success");
        toast(t("Ссылка скопирована"));
      } catch {
        toast(st.link);
      }
    });
    const share = el("button", "pot-share", t("Отправить друзьям"));
    share.type = "button";
    share.addEventListener("click", () => {
      haptic("medium");
      const url = `https://t.me/share/url?url=${encodeURIComponent(st.link)}&text=${encodeURIComponent(refShareText())}`;
      if (tg?.openTelegramLink) tg.openTelegramLink(url);
      else window.open(url, "_blank");
    });
    sheet.append(link, share);
    back.append(sheet);
    back.addEventListener("click", (e) => {
      if (e.target === back) slideSheetAway(back);
    });
    document.body.append(back);
    requestAnimationFrame(() => presentSheet(back));
    return;
  }
  // Шапка: сам приз — NFT, живой (анимация подарка), парит и поворачивается.
  const hero = el("div", "pot-hero pot-nft");
  const stage = el("div", "pot-nft-stage");
  const gift = el("div", "pot-nft-gift");
  const still = el("img", "pot-nft-still");
  still.src = "img/moneypot-8875.png";
  still.alt = "Money Pot #8875";
  gift.append(still);
  stage.append(el("span", "pot-nft-glow"), gift);
  for (let i = 0; i < 8; i++) {
    const sp = el("span", "pot-nft-spark");
    sp.style.setProperty("--i", i);
    stage.append(sp);
  }
  const tag = el("button", "pot-nft-tag");
  tag.type = "button";
  tag.append(el("b", "", "Money Pot #8875"), el("span", "", t("NFT-подарок Telegram · посмотреть →")));
  tag.addEventListener("click", () => {
    haptic("light");
    const url = "https://t.me/nft/MoneyPot-8875";
    if (tg?.openTelegramLink) tg.openTelegramLink(url);
    else window.open(url, "_blank");
  });
  hero.append(el("span", "pot-nft-label", t("Главный приз")), stage, tag);
  playGift(gift, still);
  const x = el("button", "sheet-x", "×");
  x.type = "button";
  x.setAttribute("aria-label", t("Закрыть"));
  x.addEventListener("click", () => slideSheetAway(back));
  sheet.append(x, hero, el("h2", "pot-title", t("Неделя магната")));
  sheet.append(el("p", "pot-sub", st.live ? t("До конца — {left}. Кто приведёт больше всех друзей, тот и магнат.", { left: refLeft(st.ends) }) : st.ends ? t("Конкурс завершён — итоги скоро.") : t("Скоро старт! Ссылка уже ваша — делитесь заранее: засчитаются друзья, которые откроют расписание после старта.")));
  // Призы
  const prizes = el("div", "pot-prizes");
  const prize = (places, title, text, gold) => {
    const row = el("div", `pot-prize${gold ? " pot-prize--gold" : ""}`);
    const txt = el("div", "pot-prize-text");
    txt.append(el("b", "", title), el("span", "", text));
    const medals = el("span", "pot-prize-medal pot-badges");
    for (const n of places) medals.append(potBadge(n));
    row.append(medals, txt);
    return row;
  };
  prizes.append(
    prize([1], t("NFT Money Pot #8875"), t("сам подарок + тема «Магнат» и 💰 у имени в Подслушке"), true),
    prize([2, 3], t("2 и 3 место"), t("тема «Магнат» и знак у имени в Подслушке")),
  );
  sheet.append(prizes);
  // Своя ссылка
  const mine = el("div", "pot-mine");
  mine.append(el("div", "pot-mine-count", String(st.count || 0)), el("div", "pot-mine-label", st.count ? t("друзей привели · {p} место из {n}", { p: st.place || "—", n: st.players || 1 }) : t("друзей пока не привели")));
  sheet.append(mine);
  const link = el("button", "pot-link", st.link.replace("https://", ""));
  link.type = "button";
  link.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(st.link);
      haptic("success");
      toast(t("Ссылка скопирована"));
    } catch {
      toast(st.link);
    }
  });
  const share = el("button", "pot-share", t("Отправить друзьям"));
  share.type = "button";
  share.addEventListener("click", () => {
    haptic("medium");
    const url = `https://t.me/share/url?url=${encodeURIComponent(st.link)}&text=${encodeURIComponent(refShareText())}`;
    if (tg?.openTelegramLink) tg.openTelegramLink(url);
    else window.open(url, "_blank");
  });
  sheet.append(link, share);
  // Таблица
  if (st.top?.length) {
    const list = el("div", "pot-top");
    list.append(el("div", "pot-top-title", t("Топ магнатов")));
    for (const r of st.top) {
      const row = el("div", `pot-row${r.me ? " pot-row--me" : ""}`);
      const place = el("span", "pot-row-place");
      place.append(r.place <= 3 ? potBadge(r.place) : document.createTextNode(String(r.place)));
      row.append(place, el("span", "pot-row-name", r.me ? t("Вы") : r.name), el("span", "pot-row-n", String(r.count)));
      list.append(row);
    }
    sheet.append(list);
  }
  sheet.append(el("p", "pot-rules", t("Засчитывается друг, который впервые открыл расписание по вашей ссылке и выбрал свою группу. Накрутки не считаются.")));
  back.append(sheet);
  back.addEventListener("click", (e) => {
    if (e.target === back) slideSheetAway(back);
  });
  document.body.append(back);
  requestAnimationFrame(() => presentSheet(back));
}

/* ---------- Объявления ---------- */

// Объявления об изменениях публикует владелец командой /notice боту. Сайт
// статический, поэтому за ними ходим к воркеру.
const NOTICES_URL = `${API_URL}/notices`;
const DISMISSED_KEY = "schedule.dismissedNotices";

// cancels — отменённые пары (/cancel), приходят тем же запросом.
// homework — домашка группы, canEdit — открыл староста этой группы,
// weeks — недели, чья домашка уже загружена или грузится.
let notices = {
  group: null,
  list: [],
  cancels: [],
  changes: [],
  homework: [],
  canEdit: false,
  canComment: false,
  comments: new Map(),
  weeks: new Set(),
};

function readDismissed() {
  try {
    return JSON.parse(localStorage.getItem(DISMISSED_KEY) || "[]");
  } catch {
    return [];
  }
}

function dismissNotice(id) {
  try {
    const ids = [...readDismissed(), id].slice(-50);
    localStorage.setItem(DISMISSED_KEY, JSON.stringify(ids));
  } catch {
    // Не запомнили — плашка вернётся при следующем открытии, и только.
  }
}

/** Грузим один раз на группу: листание дней не должно дёргать сеть. */
async function loadNotices(group, retry = true) {
  const groupId = group.id;
  const signedIn = Boolean(tg?.initData);
  if (notices.group === groupId && (group.teacher || group.planner || notices.signedIn === signedIn)) return;
  // Режим преподавателя: групп много, объявления и отмены — у каждой свои.
  // В первой версии их не грузим, показываем чистое расписание.
  if (group.teacher || group.planner) {
    notices = { ...notices, group: groupId, pending: false, list: [], cancels: [], changes: [], homework: [], owner: false,
      canEdit: false, canComment: false, comments: new Map(), weeks: new Set([0, 1]) };
    sendReminderSettings();
    renderNotices(false);
    return;
  }
  // Домашку при открытии берём только на показанную неделю; вторую —
  // когда до неё долистают. Так запрос вдвое легче.
  notices = {
    group: groupId, signedIn, pending: signedIn,
    list: [],
    cancels: [],
    changes: [],
    homework: [],
    canEdit: false,
    // Комментарии: право писать и счётчики «день|предмет» → число.
    canComment: false,
    comments: new Map(),
    weeks: new Set([selectedWeek]),
  };
  const request = notices;
  renderNotices(false);
  try {
    // Курс и ступень — для объявлений на весь курс («/notice 3курс»).
    // Подпись Telegram — чтобы воркер узнал старосту; в теле, не в адресе.
    // Тело без content-type уходит как text/plain — без лишнего
    // предварительного запроса, который браузер шлёт для JSON.
    const res = await fetch(NOTICES_URL, {
      method: "POST",
      body: JSON.stringify({
        group: groupId,
        course: group.course,
        level: group.level,
        initData: tg?.initData || "",
        ...weekRange(selectedWeek),
      }),
    });
    if (!res.ok) throw new Error(String(res.status));
    const body = await res.json();
    if (notices !== request) return;
    // Заблокированному расписание не показываем совсем.
    if (body.ban) return showBanned(body.ban);
    notices.pending = false;
    notices.list = body.notices || [];
    notices.cancels = body.cancels || [];
    notices.changes = body.changes || [];
    notices.rooms = body.rooms || [];
    notices.lnotes = body.lnotes || [];
    notices.members = Number(body.members) || 0;
    showMembers();
    notices.owner = Boolean(body.owner);
    themeHint = null;
    applyTheme(body.theme || "");
    notices.important = body.important || [];
    saveHello(body.hello || "");
    notices.homework = body.homework || [];
    notices.canEdit = Boolean(body.canEdit);
    notices.canComment = Boolean(body.canComment);
    notices.deadlines = body.deadlines || [];
    if (tab === "deadlines") renderDeadlines();
    mergeCommentCounts(weekRange(selectedWeek), body.comments);
    const preparing = els.schedule.hidden && els.splash?.isConnected;
    renderNotices(!preparing);
    if (preparing) {
      sendReminderSettings();
      return; // Все правки применит первая отрисовка дня.
    }
    if (tab === "week") showWeek();
    // Замены меняют саму карточку (время, преподавателя), поверх её не
    // наложить — перерисовываем день, только если он задет.
    if (notices.changes.some((c) => c.day === isoDate(dateOfDay(selectedDay)))) {
      renderLessons(group, { quiet: true });
    }
    applyCancels();
    applyHomework();
    // Точки под датами — без отменённых пар, как и заставка.
    if (!els.schedule.hidden && notices.cancels.length) renderDays();
    // Отмены приехали — план для напоминаний надо пересобрать с ними.
    sendReminderSettings();
  } catch {
    if (notices !== request) return;
    notices.pending = false;
    els.lessons.querySelectorAll(".lesson-tools--pending").forEach(node => node.classList.remove("lesson-tools--pending"));
    notices.group = null;
    if (retry) setTimeout(() => {
      if (notices === request && activeGroup()?.id === groupId) loadNotices(group, false);
    }, 2000);
  }
}

function renderNotices(animate) {
  const dismissed = readDismissed();
  const nodes = notices.list
    .filter((n) => !dismissed.includes(n.id))
    .map((n) => {
      // Цвет задаёт владелец (/notice … #красный); неизвестный — обычный жёлтый.
      const color = ["yellow", "red", "green", "blue", "gray"].includes(n.color) ? n.color : "yellow";
      const node = el("div", `notice notice--${color}${animate ? " notice--enter" : ""}`);
      const close = el("button", "notice-close", "×");
      close.type = "button";
      close.setAttribute("aria-label", t("Скрыть объявление"));
      close.addEventListener("click", () => {
        haptic("light");
        dismissNotice(n.id);
        node.remove();
      });
      const body = el("div", "notice-text");
      // Личное — видит только этот человек; пусть это будет понятно.
      if (n.personal) body.append(el("span", "notice-personal", t("лично вам")));
      body.append(document.createTextNode(n.text));
      node.append(body, close);
      return node;
    });
  els.notices.replaceChildren(...nodes);
}

/**
 * Замена на показанный день (/change): другое время, преподаватель или
 * аудитория у одной пары. Возвращает изменённую копию занятия.
 */
function withChange(lesson, date = dateOfDay(selectedDay)) {
  const day = isoDate(date);
  // Аудитория поверх файла: разово по примечанию расписания («11.11 разово в
  // ауд. 440») и постоянная правка, сделанная в приложении.
  const fixed = (notices.rooms || []).find(
    (r) => r.weekday === lesson.day && r.slot === lesson.slot && (!r.subject || r.subject === lesson.subject) && (!r.subgroup || r.subgroup === lesson.subgroup)
  );
  const once = lesson.roomOn?.[day];
  if (fixed || once) {
    lesson = { ...lesson, room: once || fixed.room };
    if (once) lesson.note = [lesson.note, t("Разово в ауд. {r}", { r: once })].filter(Boolean).join(" · ");
  }
  const change = notices.changes.find(
    (c) =>
      c.day === day &&
      c.slots.includes(lesson.slot) &&
      (!c.subject || c.subject === lesson.subject) &&
      (!c.subgroup || c.subgroup === lesson.subgroup) &&
      (!c.from_teacher || lesson.teacher.includes(c.from_teacher))
  );
  if (!change) return lesson;
  const copy = { ...lesson };
  if (change.teacher) copy.teacher = change.teacher;
  if (change.room) copy.room = change.room;
  // Новое время — сдвиг всего блока: «3–4 пара с 12:00» сдвигает обе
  // пары на час, перемена между ними остаётся прежней.
  const bells = new Map(data.bells.map((b) => [b.n, b]));
  const first = bells.get(Math.min(...change.slots));
  const own = bells.get(lesson.slot);
  if (change.start && first && own) {
    const shift = minutes(change.start) - minutes(first.start);
    const at = (time) => {
      const m = minutes(time) + shift;
      return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    };
    copy.start = at(own.start);
    copy.end = at(own.end);
  }
  copy.note = [lesson.note, change.reason || t("Изменение")].filter(Boolean).join(" · ");
  return copy;
}

/**
 * Отмены в показанный день, задевающие пару и предмет. Отмена по номеру
 * пары (без предмета) задевает всё; без номеров — весь день.
 */
/**
 * Отмены из самого файла расписания («02.11 разово отмена» в примечании):
 * парсер кладёт их в lesson.cancelOn. Без id — вернуть их кнопкой нельзя,
 * они часть расписания, как у всех.
 */
let fileCancelsCache = { key: null, list: [] };
function allCancels() {
  const group = typeof activeGroup === "function" ? activeGroup() : null;
  const key = data && group ? `${group.id}` : "";
  if (fileCancelsCache.key !== key || fileCancelsCache.data !== data) {
    const list = [];
    for (const l of data && group ? lessonsOf(group.id) : []) {
      if (!l.cancelOn) continue;
      for (const day of l.cancelOn) list.push({ day, slots: [l.slot], subject: l.subject, subgroup: l.subgroup || 0, reason: t("Отмена по расписанию") });
    }
    fileCancelsCache = { key, data, list };
  }
  return fileCancelsCache.list.length ? [...notices.cancels, ...fileCancelsCache.list] : notices.cancels;
}

function cancelsFor(slot, subject) {
  const day = isoDate(dateOfDay(selectedDay));
  return allCancels().filter(
    (c) =>
      c.day === day &&
      (!c.slots.length || c.slots.includes(slot)) &&
      (!c.subject || c.subject === subject)
  );
}

/** Отменено ли занятие в конкретный день — без опоры на выбранный день. */
function lessonCancelOn(lesson, day) {
  return (
    allCancels().find(
      (c) =>
        c.day === day &&
        (!c.slots.length || c.slots.includes(lesson.slot)) &&
        (!c.subject || c.subject === lesson.subject) &&
        (!c.subgroup || c.subgroup === lesson.subgroup)
    ) || null
  );
}

/**
 * Отменено ли конкретное занятие. Отмена по преподавателю несёт подгруппу:
 * заболел преподаватель одной языковой подгруппы — у остальных пара идёт.
 */
function lessonCancel(lesson) {
  return (
    cancelsFor(lesson.slot, lesson.subject).find(
      (c) => !c.subgroup || c.subgroup === lesson.subgroup
    ) || null
  );
}

/**
 * Зачёркивает отменённые пары поверх готовых карточек, как refreshNow:
 * отмены приходят позже расписания, и перерисовка заново проиграла бы
 * появление списка.
 */
function applyCancels() {
  for (const card of els.lessons.querySelectorAll(".card")) {
    const subgroups = cardSubgroups(card);
    const slotsOfCard = cardSlots(card);

    // Склеенная карточка «1–6 пара»: отменены все пары — гаснет целиком,
    // часть — подписываем, какие именно.
    if (slotsOfCard.length > 1) {
      const cancelled = slotsOfCard
        .map((slot) => ({ slot, cancel: cancelsFor(slot, card.dataset.subject).find((c) => !c.subgroup) }))
        .filter((x) => x.cancel);
      const all = cancelled.length === slotsOfCard.length;
      card.classList.toggle("card--cancelled", all);
      const off = new Set(cancelled.map((x) => x.slot));
      for (const row of card.querySelectorAll(".segment")) {
        row.classList.toggle("segment--cancelled", off.has(Number(row.dataset.slot)));
      }
      let note = card.querySelector(".cancel-note");
      if (!cancelled.length) {
        note?.remove();
        continue;
      }
      if (!note) {
        note = el("div", "cancel-note");
        (card.querySelector(".card-body") || card).append(note);
      }
      const label = all
        ? t("Отменена")
        : t("Отменена: {slots} пара", { slots: cancelled.map((x) => x.slot).join(", ") });
      const reason = cancelled[0].cancel.reason;
      note.textContent = reason ? `${label} · ${reason}` : label;
      continue;
    }

    const matches = cancelsFor(Number(card.dataset.slot), card.dataset.subject);
    // Целиком — если отмена без подгруппы или отменены все подгруппы карточки.
    const whole =
      matches.find((c) => !c.subgroup) ||
      (subgroups.length && subgroups.every((n) => matches.some((c) => c.subgroup === n))
        ? matches[0]
        : null);
    // Иначе — только у части подгрупп: карточка не гаснет, но это видно.
    const partial = whole ? [] : matches.filter((c) => c.subgroup && subgroups.includes(c.subgroup));

    card.classList.toggle("card--cancelled", Boolean(whole));
    let note = card.querySelector(".cancel-note");
    if (!whole && !partial.length) {
      note?.remove();
      continue;
    }
    if (!note) {
      note = el("div", "cancel-note");
      (card.querySelector(".card-body") || card).append(note);
    }
    const cancel = whole || partial[0];
    const label = whole
      ? t("Отменена")
      : t("Отменена у {groups}", {
          groups: [...new Set(partial.map((c) => c.subgroup))]
            .sort((a, b) => a - b)
            .map((n) => t("гр. {n}", { n }))
            .join(", "),
        });
    note.textContent = cancel.reason ? `${label} · ${cancel.reason}` : label;
  }
  refreshNext();
  refreshNow();
}

/* ---------- Домашка ---------- */

const HOMEWORK_URL = `${API_URL}/homework`;

/** Понедельник–суббота недели ленты (0 — текущая) для запроса домашки. */
function weekRange(week) {
  return { from: isoDate(dateOfDay(1, week)), to: isoDate(dateOfDay(DAYS.length, week)) };
}

/** Догружает домашку недели, когда её пролистали. Каждую — один раз. */
async function ensureHomeworkWeek(week) {
  const groupId = notices.group;
  if (!groupId || groupId.startsWith("teacher:") || notices.weeks.has(week)) return;
  notices.weeks.add(week);
  try {
    const res = await fetch(`${HOMEWORK_URL}/list`, {
      method: "POST",
      // Подпись — только ради счётчиков комментариев своей группы.
      body: JSON.stringify({ group: groupId, initData: tg?.initData || "", ...weekRange(week) }),
    });
    if (!res.ok) throw new Error(res.status);
    const body = await res.json();
    if (notices.group !== groupId) return;
    const { from, to } = weekRange(week);
    notices.homework = notices.homework
      .filter((h) => h.day < from || h.day > to)
      .concat(body.homework || []);
    mergeCommentCounts({ from, to }, body.comments);
    applyHomework();
  } catch {
    // Не вышло — попробуем при следующем заходе на эту неделю.
    if (notices.group === groupId) notices.weeks.delete(week);
  }
}

/** Подгруппы карточки: у языковых пар в одной карточке их несколько. */
function cardSubgroups(card) {
  return (card.dataset.subgroups || "").split(",").filter(Boolean).map(Number);
}

/** Домашка к карточке в показанный день: всей группе или своим подгруппам. */
function homeworkFor(card) {
  const day = isoDate(dateOfDay(selectedDay));
  const subgroups = cardSubgroups(card);
  return notices.homework.filter(
    (h) =>
      h.day === day &&
      h.subject === card.dataset.subject &&
      (!h.subgroup || !subgroups.length || subgroups.includes(h.subgroup))
  );
}

/**
 * Домашка под парой — поверх готовых карточек, как отмены. Предмет,
 * который идёт двумя парами подряд, получает её только у первой: иначе
 * одно задание стояло бы дважды.
 */
function applyHomework() {
  applyImportant();
  lessonView?.refreshManagement();
  applyAbsenceButtons();
  applyMine();
  applyNotes();
  const seen = new Set();
  for (const card of els.lessons.querySelectorAll(".card")) {
    card.querySelector(".hw")?.remove();
    card.querySelector(".lesson-tools--pending")?.classList.remove("lesson-tools--pending");
    card.querySelector(".lesson-hw-tools")?.remove();
    card.querySelector(".owner-actions")?.remove();
    card.querySelector(".card-bignote")?.remove();
    const subject = card.dataset.subject;
    // Примечание владельца к паре — крупно, видят все.
    const bignote = lessonNoteFor(card);
    if (bignote) {
      const box = el("div", "card-bignote");
      box.append(el("span", "card-bignote-ico", "📌"), el("span", "", bignote.text));
      (card.querySelector(".card-body") || card).prepend(box);
    }
    // Отмена пары — у владельца и у старосты своей группы.
    if (subject && (notices.owner || notices.canEdit)) addOwnerButtons(card, lessonTools(card));
    if (!subject || seen.has(subject)) continue;
    seen.add(subject);

    // Не сдвигаем следующие пары, когда приходят права на комментарии.
    if (notices.pending && els.cmSheet) lessonTools(card).classList.add("lesson-tools--pending");
    const items = homeworkFor(card);
    if (!items.length && !notices.canEdit && !notices.canComment) continue;

    const block = el("div", "hw");
    for (const item of items) {
      const line = el("div", "hw-item");
      line.append(el("span", "hw-label", t("ДЗ")));
      const prefix = item.subgroup ? `${t("гр. {n}", { n: item.subgroup })}: ` : "";
      line.append(el("span", "hw-text", prefix + item.text));
      block.append(line);
    }

    // Кнопки под парой в один ряд: домашка у старосты, комментарии у группы.
    const actions = el("div", "card-actions");
    if (notices.canEdit && els.hwSheet) {
      const button = lessonIconButton(t(items.length ? "Изменить ДЗ" : "＋ ДЗ"), "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14");
      button.type = "button";
      button.addEventListener("click", () => openHomework(card));
      actions.append(button);
    }
    if (notices.canComment && els.cmSheet) {
      const count = notices.comments.get(commentKey(isoDate(dateOfDay(selectedDay)), subject)) || 0;
      const button = el("button", count ? "cm-open cm-open--has" : "cm-open", "");
      button.append(scheduleControlIcon("M21 11a8 8 0 0 1-8 8H9l-5 3 1-6a8 8 0 0 1 6-13h2a8 8 0 0 1 8 8Z"));
      if (count) button.append(String(count));
      button.type = "button";
      button.setAttribute("aria-label", t("Комментарии") + (count ? ` (${count})` : ""));
      button.addEventListener("click", () => openComments(card));
      actions.append(button);
    }
    if (actions.children.length) {
      actions.classList.add("lesson-hw-tools");
      lessonTools(card).append(actions);
    }
    if (block.children.length) (card.querySelector(".card-body") || card).append(block);
  }
}

/**
 * Клавиатура выезжает не мгновенно, и если подтягивать поле сразу, экран
 * дёргается: страница прыгает, пока телефон меняет высоту окна. Поэтому
 * ждём, пока окно перестанет меняться, и только потом один раз подводим
 * поле к нужному месту.
 */
function keepFieldVisible() {
  let timer = null;
  const settle = (node) => {
    clearTimeout(timer);
    // В окне снизу поле уже на месте: окно само держится над клавиатурой.
    // Лишняя прокрутка здесь и давала «кашу» — окно ехало вверх, клавиатура
    // выезжала, а следом ещё и содержимое подпрыгивало к середине.
    if (node.closest?.(".sheet")) return;
    timer = setTimeout(() => {
      if (document.activeElement !== node) return;
      node.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 350);
  };

  document.addEventListener("focusin", (event) => {
    const node = event.target;
    if (!node.matches?.("input, textarea")) return;
    // Телеграм умеет сам держать приложение развёрнутым — так экран не
    // складывается пополам, когда появляется клавиатура.
    tg?.expand?.();
    // Полоса разделов на время набора гаснет. С места она не сходит
    // никогда — см. pinTabs().
    document.body.classList.add("typing");
    settle(node);
    // Окно меняет высоту несколько раз подряд; подводим поле после последнего.
    const viewport = window.visualViewport;
    const onResize = () => settle(node);
    viewport?.addEventListener("resize", onResize);
    node.addEventListener(
      "blur",
      () => {
        clearTimeout(timer);
        document.body.classList.remove("typing");
        viewport?.removeEventListener("resize", onResize);
      },
      { once: true }
    );
  });
}

/** Пятый тап по дате — конфетти. Просто так. */
function initConfetti() {
  let taps = 0;
  let timer = null;
  els.dateLabel?.addEventListener("click", () => {
    taps += 1;
    clearTimeout(timer);
    timer = setTimeout(() => (taps = 0), 1500);
    if (taps < 5) return;
    taps = 0;
    showConfetti();
    haptic("success");
  });
}

function showConfetti() {
  const box = el("div", "confetti");
  // У чемпиона и салют золотой.
  const colors = document.body.classList.contains("champion")
    ? ["#ffd700", "#f5c542", "#e6b422", "#fff3b0", "#d4a017", "#ffcc4d"]
    : document.body.classList.contains("cska")
    ? ["#e4002b", "#0b3ea8", "#ff3b5c", "#2f6bff", "#ffffff", "#b80022"]
    : document.body.classList.contains("trump")
    ? ["#b22234", "#ffffff", "#3c3b6e", "#d4a017", "#ffd700", "#e0313b"]
    : document.body.classList.contains("putin")
    ? ["#ffffff", "#1c4fa8", "#d52b1e", "#ffffff", "#2f6fdc", "#e0313b"]
    : ["#ff2d87", "#ffd166", "#4c6ef5", "#2ea6ff", "#40c057", "#ff922b"];
  for (let i = 0; i < 40; i++) {
    const piece = el("i");
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.background = colors[i % colors.length];
    piece.style.animationDelay = `${Math.random() * 0.4}s`;
    piece.style.transform = `rotate(${Math.random() * 180}deg)`;
    box.append(piece);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 2600);
}

/* ---------- События факультета ---------- */

// Праздники, которых нет в расписании. За несколько дней в шапке горит
// плашка с отсчётом. Тем, чей это праздник, — огонёк на плитке дня и
// конфетти при первом открытии в сам день.
//
// Сейчас событий нет — расписание в штатном режиме. Посвящение 2026 прошло
// так (образец для следующего праздника):
//   {
//     id: "posvyat-2026",
//     date: "2026-10-02",
//     title: "Посвящение первокурсников",
//     place: "Красновидово",
//     icon: "🔥",
//     // До этого момента плашка — кликер с таблицей лидеров.
//     clicker: "2026-10-03T00:00:00+03:00",
//     // До этого дня плашка висит с итогами кликера.
//     until: "2026-10-05",
//     // Свои — те, чей это праздник.
//     ours: (group) => !group.teacher && group.level === "бакалавриат" && group.course === 1,
//   },
// Кликеру нужен и сервер: событие и срок — в CLICKER в worker/src/index.js.
const EVENTS = [];
// За сколько дней до события появляется плашка.
const EVENT_AHEAD = 3;
const EVENT_CELEBRATED_KEY = "schedule.eventsCelebrated";

function daysUntil(iso, now = new Date()) {
  // Полдень, а не полночь: переход на летнее время не съест сутки.
  return Math.round((new Date(`${iso}T12:00:00`) - new Date(`${isoDate(now)}T12:00:00`)) / 86400000);
}

function upcomingEvent() {
  for (const event of EVENTS) {
    // days < 0 — праздник прошёл, но плашка ещё висит с итогами.
    const days = daysUntil(event.date);
    const last = event.until ? daysUntil(event.until) : days;
    if (days <= EVENT_AHEAD && last >= 0) return { ...event, days };
  }
  return null;
}

function eventOn(iso) {
  return EVENTS.find((event) => event.date === iso) || null;
}

function storedList(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || "[]");
  } catch {
    return [];
  }
}

function storeInList(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify([...storedList(key), value].slice(-20)));
  } catch {
    // Без хранилища плашка просто покажется снова.
  }
}

/** Ёлки по нижнему краю плашки: дальний ряд светлее, ближний темнее. */
function forestSvg() {
  const row = (count, min, max, cls, shift) => {
    let d = "";
    for (let i = 0; i < count; i++) {
      const x = (i + 0.5) * (400 / count) + ((i * 37 + shift) % 11) - 5;
      const h = min + (((i * 53 + shift) % 17) / 16) * (max - min);
      const w = h * 0.34;
      const f = (n) => n.toFixed(1);
      d += `M${f(x - w)} 40L${f(x)} ${f(40 - h * 0.8)}L${f(x + w)} 40Z`;
      d += `M${f(x - w * 0.72)} ${f(40 - h * 0.42)}L${f(x)} ${f(40 - h)}L${f(x + w * 0.72)} ${f(40 - h * 0.42)}Z`;
    }
    return `<path class="${cls}" d="${d}"/>`;
  };
  return (
    `<svg class="event-forest" viewBox="0 0 400 40" preserveAspectRatio="xMidYMax slice">` +
    row(30, 12, 22, "event-trees-far", 3) +
    row(19, 16, 31, "event-trees", 0) +
    `</svg>`
  );
}

let eventBox = null;

function renderEvent() {
  const group = activeGroup();
  const event = group ? upcomingEvent() : null;
  const stamp = event ? `${event.id}:${event.days === 0 ? "day" : event.days > 0 ? "before" : "after"}` : "";
  // Итоги — это итоги кликера: преподавателям, которые не играли, они ни к чему.
  const relevant = Boolean(event) && (event.days >= 0 || (Boolean(event.clicker) && !group.teacher));
  // Плашка висит всегда: крестик закрывали случайно, пытаясь кликать, и
  // теряли кликер. Скрытые раньше плашки тоже возвращаются.
  const show = relevant;
  const ours = show && event.ours(group);
  if (!eventBox) {
    eventBox = el("div", "event-box");
    // Коробку вставляем сами: в старой закэшированной разметке её нет.
    (document.getElementById("remind-ask") || els.days).before(eventBox);
  }
  // Перерисовываем, только если что-то поменялось: showSchedule зовётся на
  // каждом листании дня, а искры и выезд не должны начинаться заново.
  const key = show ? `${stamp}:${event.days}:${ours}:${group.id}` : "";
  if (eventBox.dataset.key === key) return;
  eventBox.dataset.key = key;
  if (!show) return eventBox.replaceChildren();

  const card = el("div", `event${ours ? " event--ours" : ""}${event.days === 0 ? " event--today" : ""}`);
  const when =
    event.days < 0
      ? t("Итоги")
      : event.days === 0
      ? t("Сегодня")
      : event.days === 1
        ? t("Завтра")
        : event.days === 2
          ? t("Послезавтра")
          : t("Через {n} дн.", { n: event.days });
  const text = el("div", "event-text");
  text.append(el("span", "event-when", `${when} · ${t(event.place)}`), el("b", "event-title", t(event.title)));
  const sub =
    event.days < 0
      ? ours
        ? t("Добро пожаловать на ФГП! 🎓")
        : ""
      : ours
        ? event.days === 0
          ? t("Добро пожаловать на ФГП! Это твой день 🎉")
          : t("Это твой праздник — ждём тебя!")
        : group.teacher
          ? ""
          : t("Поздравь первокурсников 🙌");
  if (sub) text.append(el("span", "event-sub", sub));
  // Играют все студенты; преподавателям плашка — просто новость.
  const playing = Boolean(event.clicker) && !group.teacher;
  if (playing) text.append(clickerRow(event));

  const scene = el("div", "event-scene");
  scene.setAttribute("aria-hidden", "true");
  scene.innerHTML = forestSvg();
  const sparks = el("span", "event-sparks");
  for (let i = 0; i < 10; i++) {
    const spark = el("i");
    spark.style.setProperty("--dx", `${Math.round(Math.random() * 28 - 14)}px`);
    spark.style.setProperty("--delay", `${(i * 0.27 + Math.random() * 0.2).toFixed(2)}s`);
    sparks.append(spark);
  }
  const fire = el("span", "event-fire", event.icon);
  scene.append(sparks, fire);

  if (playing) {
    // Нажатие — по касанию, а не по «клику»: так засчитывается каждый палец
    // и нет задержки, которую браузер держит, ожидая двойного тапа.
    card.classList.add("event--clicker");
    card.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button")) return;
      clickerTap(e, card, fire);
    });
  } else {
    // Тап по плашке — салют. Просто чтобы было приятно.
    card.addEventListener("click", () => {
      haptic("success");
      showConfetti();
      fire.animate(
        [{ transform: "scale(1)" }, { transform: "scale(1.45) translateY(-3px)", offset: 0.4 }, { transform: "scale(1)" }],
        { duration: 520, easing: "cubic-bezier(0.3, 1.5, 0.5, 1)" }
      );
      burstSparks(card);
    });
  }

  card.append(scene, text);
  eventBox.replaceChildren(card);

  // Заставка ещё на экране — конфетти запустит она, когда уйдёт.
  const splash = els.splash;
  if (!splash || !splash.isConnected || splash.classList.contains("splash--gone")) celebrateEvent();
}

function burstSparks(card) {
  card.classList.remove("event--burst");
  void card.offsetWidth;
  card.classList.add("event--burst");
}

/* ---------- Кликер посвящения ---------- */

// Плашка праздника — ещё и кликер: кто нажмёт больше всех до конца, тот
// получает приз. Нажатия копятся здесь и уходят пачкой раз в несколько
// секунд: запрос на каждое нажатие съел бы дневной лимит бота за час.
const CLICKER_URL = `${API_URL}/clicker`;
// Пачка раз в 15 секунд: у бота 100 тысяч запросов и записей в базу на
// сутки на всё сразу, и при частых пачках сотни кликающих выбрали бы их к
// вечеру — встали бы и кликер, и напоминания, и отмены пар. Сервер может
// прислать интервал побольше, если запас начнёт кончаться.
const CLICKER_FLUSH = 15000;
const CLICKER_LOCAL = "schedule.clicker";
const NUMBER = new Intl.NumberFormat(LANG === "ru" ? "ru-RU" : LANG);
const clicker = {
  event: "",
  ends: 0,
  mine: 0,
  pending: 0,
  board: null,
  told: false,
  busy: false,
  timer: 0,
  view: "players",
  flush: CLICKER_FLUSH,
  pulse: null,
  bump: null,
};
let clickerNodes = null;
let clickerHooked = false;

function clickerEnded() {
  return Boolean(clicker.ends) && Date.now() >= clicker.ends;
}

function saveClickerLocal() {
  try {
    const { event, mine, pending, told } = clicker;
    localStorage.setItem(CLICKER_LOCAL, JSON.stringify({ event, mine, pending, told }));
  } catch {
    // Без хранилища счёт всё равно придёт с сервера.
  }
}

function readClickerLocal() {
  try {
    return JSON.parse(localStorage.getItem(CLICKER_LOCAL) || "{}") || {};
  } catch {
    return {};
  }
}

/** Строка под заголовком плашки: свои нажатия, место и кнопка таблицы. */
function clickerRow(event) {
  if (clicker.event !== event.id) {
    clicker.event = event.id;
    clicker.ends = Date.parse(event.clicker);
    const saved = readClickerLocal();
    if (saved.event === event.id) {
      clicker.mine = Number(saved.mine) || 0;
      // Не успевшие уйти нажатия прошлого раза отправим сейчас.
      clicker.pending = Number(saved.pending) || 0;
      clicker.told = Boolean(saved.told);
    }
  }
  const row = el("div", "event-clicker");
  const count = el("span", "event-count");
  const place = el("span", "event-place");
  const top = el("button", "event-top", `🏆 ${t("Топ")}`);
  top.type = "button";
  top.setAttribute("aria-label", t("Таблица лидеров"));
  top.addEventListener("click", (e) => {
    e.stopPropagation();
    openClickerSheet();
  });
  row.append(count, place, top);
  clickerNodes = { count, place };
  updateClickerRow();

  if (!clickerHooked) {
    clickerHooked = true;
    // Свернули приложение — досылаем пачку сразу, не дожидаясь таймера.
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden || !clicker.pending) return;
      clearTimeout(clicker.timer);
      clicker.timer = 0;
      clickerSync(true);
    });
  }
  clickerSync();
  return row;
}

function updateClickerRow(bump = false) {
  if (!clickerNodes) return;
  const { count, place } = clickerNodes;
  const board = clicker.board;
  if (clickerEnded()) {
    const champion = board?.top?.[0];
    count.textContent = !champion
      ? t("Кликер окончен")
      : champion.me
        ? t("👑 Первое место — твоё!")
        : `👑 ${champion.name}, ${champion.group}`;
    place.hidden = !champion;
    if (champion) place.textContent = NUMBER.format(champion.taps);
    return;
  }
  if (!clicker.mine) {
    count.textContent = t("👆 Жми — NFT лучшему");
    place.hidden = true;
    return;
  }
  count.replaceChildren(el("b", "", NUMBER.format(clicker.mine)), document.createTextNode(" 👆"));
  place.hidden = !board?.place;
  if (board?.place) place.textContent = `#${board.place}`;
  if (bump) {
    clicker.bump?.cancel();
    clicker.bump = count.animate([{ transform: "scale(1.12)" }, { transform: "none" }], {
      duration: 180,
      easing: "ease-out",
    });
  }
}

function clickerTap(e, card, fire) {
  if (e.button > 0) return;
  clicker.pulse?.cancel();
  clicker.pulse = fire.animate(
    [{ transform: "scale(1)" }, { transform: "scale(1.3) translateY(-2px)", offset: 0.35 }, { transform: "scale(1)" }],
    { duration: 280, easing: "ease-out" }
  );
  plusOne(card, e);
  if (clickerEnded()) {
    haptic("light");
    updateClickerRow();
    return;
  }
  clicker.mine += 1;
  clicker.pending += 1;
  haptic("light");
  updateClickerRow(true);
  // Каждая сотня — салют.
  if (clicker.mine % 100 === 0) {
    showConfetti();
    burstSparks(card);
    haptic("success");
  }
  if (!clicker.told) {
    clicker.told = true;
    toast(t("Кликер посвящения: кто нажмёт больше всех до полуночи с пятницы на субботу, получит NFT-подарок Light Sword #2776 и тему «Чемпион» 👑 В таблице лидеров видно имя из Telegram и группу."));
  }
  saveClickerLocal();
  if (tg?.initData) scheduleClickerFlush();
}

/** «+1» вылетает из-под пальца. */
function plusOne(card, e) {
  const rect = card.getBoundingClientRect();
  const node = el("span", "event-plus", "+1");
  node.style.left = `${e.clientX - rect.left}px`;
  node.style.top = `${e.clientY - rect.top}px`;
  node.style.setProperty("--dx", `${Math.round(Math.random() * 24 - 12)}px`);
  card.append(node);
  setTimeout(() => node.remove(), 700);
  const all = card.querySelectorAll(".event-plus");
  if (all.length > 12) all[0].remove();
}

function scheduleClickerFlush() {
  if (clicker.timer) return;
  clicker.timer = setTimeout(() => {
    clicker.timer = 0;
    clickerSync();
  }, clicker.flush);
}

/** Отправляет накопленные нажатия и забирает таблицу лидеров. */
async function clickerSync(keepalive = false) {
  const group = activeGroup();
  if (!tg?.initData || !group || group.teacher || !clicker.event || clicker.busy) return;
  clicker.busy = true;
  const taps = clicker.pending;
  clicker.pending = 0;
  let answered = false;
  try {
    const res = await fetch(CLICKER_URL, {
      method: "POST",
      keepalive,
      body: JSON.stringify({ initData: tg.initData, group: group.id, event: clicker.event, taps, board: true }),
    });
    answered = true;
    const body = await res.json();
    if (!body.ok) throw new Error(body.error || "error");
    if (body.ends) clicker.ends = body.ends;
    if (body.flush >= 4000 && body.flush <= 120000) clicker.flush = body.flush;
    // Сервер — источник правды: если пачку урезал предел скорости, счёт
    // честно станет меньше. Нажатия, сделанные пока шёл запрос, — сверху.
    if (typeof body.mine === "number") clicker.mine = body.mine + clicker.pending;
    if (body.board) clicker.board = body.board;
  } catch {
    // Не дошло — нажатия не теряем, уйдут со следующей пачкой. Если же
    // сервер ответил отказом, повторять бессмысленно.
    if (!answered) clicker.pending += taps;
  } finally {
    clicker.busy = false;
  }
  saveClickerLocal();
  updateClickerRow();
  if (clickerSheet && !clickerSheet.hidden) renderClickerSheet();
  if (clicker.pending && !clickerEnded()) scheduleClickerFlush();
}

/* Окно с таблицей лидеров. Собирается в коде: в закэшированной у Telegram
   старой разметке его нет. */
let clickerSheet = null;
let clickerPoll = 0;

function openClickerSheet() {
  if (!clickerSheet) {
    clickerSheet = el("div", "sheet-backdrop");
    clickerSheet.hidden = true;
    const sheet = el("div", "sheet sheet--abs sheet--clicker");
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    const top = el("div", "sheet-top");
    const head = el("div");
    head.append(el("h2", "", t("🏆 Кликер посвящения")), el("div", "clicker-note"));
    const close = el("button", "icon", "×");
    close.type = "button";
    close.setAttribute("aria-label", t("Закрыть"));
    close.addEventListener("click", closeClickerSheet);
    top.append(head, close);
    sheet.append(top, el("div", "clicker-body"));
    clickerSheet.append(sheet);
    clickerSheet.addEventListener("click", (e) => {
      if (e.target === clickerSheet) closeClickerSheet();
    });
    document.body.append(clickerSheet);
  }
  renderClickerSheet();
  presentSheet(clickerSheet);
  haptic("light");
  clickerSync();
  // Пока таблица открыта — обновляем её, чтобы было видно, как обгоняют.
  // Вдвое реже пачек: таблица сама по себе дорогая для лимитов.
  clearTimeout(clickerPoll);
  const poll = () => {
    clickerPoll = setTimeout(() => {
      if (clickerSheet.hidden) return;
      if (clicker.busy) renderClickerSheet();
      else clickerSync();
      poll();
    }, clicker.flush * 2);
  };
  poll();
}

function closeClickerSheet() {
  const sheet = clickerSheet;
  clearTimeout(clickerPoll);
  if (!sheet || sheet.hidden || sheet.classList.contains("sheet-backdrop--out")) return;
  haptic("light");
  slideSheetAway(sheet);
}

function clickerLine(place, title, sub, taps, me) {
  const row = el("div", me ? "clicker-row clicker-row--me" : "clicker-row");
  const who = el("span", "clicker-who");
  who.append(el("span", "clicker-name", title), el("span", "clicker-sub", sub));
  row.append(el("span", "clicker-place", place), who, el("b", "clicker-taps", NUMBER.format(taps)));
  return row;
}

// Главный приз — коллекционный подарок Telegram владельца бота. Картинка —
// с Fragment, где лежат все такие подарки; по нажатию подарок открывается
// в самом Telegram, со всеми его редкостями.
const CLICKER_NFT = {
  title: "Light Sword #2776",
  link: "https://t.me/nft/LightSword-2776",
  image: "https://nft.fragment.com/gift/lightsword-2776.medium.jpg",
};
const NEW_PRIZE_TEXT = "И тема «Чемпион» на месяц: золотое оформление и корона у названия группы — больше ни у кого такой нет. А имя победителя весь факультет увидит на этой плашке.";

function clickerNft() {
  const card = el("button", "clicker-nft");
  card.type = "button";
  const image = el("img", "clicker-nft-image");
  image.src = CLICKER_NFT.image;
  image.alt = "";
  image.loading = "lazy";
  // Картинка не загрузилась — остаётся меч-эмодзи на том же месте.
  image.addEventListener("error", () => image.replaceWith(el("span", "clicker-nft-image clicker-nft-image--none", "🗡")));
  const text = el("span", "clicker-nft-text");
  text.append(
    el("span", "clicker-nft-kicker", t("NFT-подарок Telegram")),
    el("span", "clicker-nft-title", CLICKER_NFT.title),
    el("span", "clicker-nft-traits", t("Jedi Princess 3% · фон Platinum 1,5% · символ Sea Horse 0,2%")),
    el("span", "clicker-nft-open", t("Посмотреть в Telegram ›"))
  );
  card.append(image, text);
  card.addEventListener("click", () => {
    haptic("light");
    if (tg?.openTelegramLink) tg.openTelegramLink(CLICKER_NFT.link);
    else window.open(CLICKER_NFT.link, "_blank");
  });
  return card;
}

function renderClickerSheet() {
  if (!clickerSheet) return;
  const left = clicker.ends - Date.now();
  clickerSheet.querySelector(".clicker-note").textContent =
    left > 0 ? t("До конца {time}", { time: humanLeft(left / 60000) }) : t("Кликер окончен — итоги");

  const nodes = [];
  const prize = el("div", "clicker-prize");
  prize.append(el("b", "", t("👑 Призы за первое место")), clickerNft(), el("p", "", t(NEW_PRIZE_TEXT)));
  nodes.push(prize);

  const board = clicker.board;
  if (!tg?.initData) nodes.push(el("p", "empty", t("Таблица работает только в Telegram")));
  else if (!board) nodes.push(el("p", "empty", t("Загружаем…")));
  else {
    const seg = el("div", "clicker-seg");
    for (const [id, label] of [
      ["players", t("Игроки")],
      ["groups", t("Группы")],
    ]) {
      const button = el("button", clicker.view === id ? "clicker-seg-on" : "", label);
      button.type = "button";
      button.addEventListener("click", () => {
        if (clicker.view === id) return;
        clicker.view = id;
        haptic("select");
        renderClickerSheet();
      });
      seg.append(button);
    }
    nodes.push(seg);

    const list = el("div", "clicker-list");
    const medal = (i) => ["🥇", "🥈", "🥉"][i] || String(i + 1);
    if (clicker.view === "players") {
      if (!board.top.length) list.append(el("p", "empty", t("Пока никто не кликал — будь первым!")));
      board.top.forEach((row, i) =>
        list.append(clickerLine(medal(i), row.name, row.me ? `${row.group} · ${t("это вы")}` : row.group, row.taps, row.me))
      );
      // Сам не в десятке — показываем своё место отдельной строкой снизу.
      if (board.place && !board.top.some((row) => row.me)) {
        list.append(el("div", "clicker-gap", "⋯"));
        list.append(clickerLine(String(board.place), t("Вы"), activeGroup()?.title || "", clicker.mine, true));
      }
    } else {
      board.groups.forEach((row, i) =>
        list.append(clickerLine(medal(i), row.group, t("игроков: {n}", { n: row.players }), row.taps, row.me))
      );
      const mine = board.myGroup;
      if (mine && !board.groups.some((row) => row.me)) {
        list.append(el("div", "clicker-gap", "⋯"));
        list.append(clickerLine(String(mine.place), mine.group, t("игроков: {n}", { n: mine.players }), mine.taps, true));
      }
    }
    nodes.push(list);
    nodes.push(
      el(
        "p",
        "clicker-total",
        t("Игроков: {players} · нажатий: {taps}", { players: NUMBER.format(board.players), taps: NUMBER.format(board.total) })
      )
    );
  }
  nodes.push(
    el(
      "p",
      "clicker-fine",
      t("В таблице видно имя из Telegram и группу. Больше 20 нажатий в секунду не засчитывается, а победителя проверяем вручную — автокликер не поможет.")
    )
  );
  clickerSheet.querySelector(".clicker-body").replaceChildren(...nodes);
}

/** В сам день своим — конфетти при первом открытии. Один раз. */
function celebrateEvent() {
  const group = activeGroup();
  const event = group ? upcomingEvent() : null;
  if (!event || event.days !== 0 || !event.ours(group)) return;
  if (storedList(EVENT_CELEBRATED_KEY).includes(event.id)) return;
  storeInList(EVENT_CELEBRATED_KEY, event.id);
  showConfetti();
  haptic("success");
}

/* ---------- Отсчёт до свободы ---------- */

/**
 * Строка под датой: сколько осталось до конца пары, до конца дня, до
 * выходных и до конца семестра. Считается по часам телефона и обновляется
 * вместе с подсветкой идущей пары.
 */
function refreshFreedom() {
  if (!els.freedom || !data) return;
  const now = new Date();
  const line = freedomLine(now);
  const box = els.freedom;
  const was = box.textContent;
  box.hidden = !line;
  if (!line || line === was) return refreshExamMode();
  // Смена смысла строки («до конца пары» → «до конца дня») — плавно: старая
  // уходит вверх и гаснет, новая поднимается. Ежеминутная смена цифр — без
  // анимации, иначе строка мигала бы каждую минуту.
  const kind = (text) => text.replace(/[\d\s:.,]+/g, " ").trim();
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (!was || kind(was) === kind(line) || reduce || !box.animate || box.offsetParent === null) {
    box.textContent = line;
    return refreshExamMode();
  }
  box.getAnimations().forEach((a) => a.cancel());
  box
    .animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-6px)" }], { duration: 180, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" })
    .finished.catch(() => {})
    .then(() => {
      box.textContent = line;
      box.getAnimations().forEach((a) => a.cancel());
      box.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 320, easing: "cubic-bezier(0.2, 0.9, 0.3, 1)" });
    });
  refreshExamMode();
}

function freedomLine(now) {
  // Без учёбы — ни «до конца пары», ни «до конца семестра».
  if (prefs.planner) return "";
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const today = isoDate(dateOfDay(selectedDay)) === isoDate(now);
  const weekday = ((now.getDay() + 6) % 7) + 1;

  if (today && visible.length) {
    const bells = new Map(data.bells.map((b) => [b.n, b]));
    const current = currentLesson();
    if (current) {
      // Пятница и это последняя пара — значит, считаем до выходных.
      const last = lastEndToday();
      const freedom = weekday >= 5 && last && minutes(last) - nowMinutes === Math.round(current.left);
      return freedom
        ? t("🎉 Выходные через {time}", { time: humanLeft(current.left) })
        : t("До конца пары {time}", { time: humanLeft(current.left) });
    }
    const end = lastEndToday();
    if (end && minutes(end) > nowMinutes) {
      // Преподавателю «учиться» не скажешь — ему эту строку не показываем.
      if (activeGroup()?.teacher) return "";
      return t("Сегодня учиться ещё {time}", { time: humanLeft(minutes(end) - nowMinutes) });
    }
  }

  // Пар на сегодня нет — считаем до конца семестра: это всегда приятно.
  const last = teachingPeriod().to;
  if (!last) return "";
  const left = Math.ceil((new Date(`${last}T23:59:59`) - now) / 86400000);
  if (left <= 0) return t("🏖 Семестр кончился");
  if (left <= 14) return t("😱 До конца занятий {days} дн., дальше сессия", { days: left });
  const weeks = Math.floor(left / 7);
  const days = left % 7;
  return weeks
    ? t("До конца семестра {weeks} нед. {days} дн.", { weeks, days })
    : t("До конца семестра {days} дн.", { days });
}

/**
 * Сессия: когда учебные недели кончились, интерфейс становится тревожным,
 * а отсчёт меняет смысл — считать до конца семестра уже поздно.
 */
function examMode() {
  if (prefs.planner) return false;
  const last = (data?.weeks || []).at(-1)?.to;
  if (!last) return false;
  const days = Math.ceil((new Date(`${last}T23:59:59`) - new Date()) / 86400000);
  // Две недели до конца занятий и весь январь — время сессии.
  return days <= 14;
}

function refreshExamMode() {
  document.body.classList.toggle("exams", examMode());
}

/* ---------- Напоминания ---------- */

const REMIND_URL = `${API_URL}/reminders`;

/**
 * План на две недели бот сам построить не может: языковая подгруппа,
 * военная кафедра и МФК известны только здесь. Поэтому при открытии
 * приложение присылает готовый список пар — из него и шлются напоминания.
 */
function reminderPlan() {
  const group = activeGroup();
  if (!group) return [];
  const bells = new Map(data.bells.map((b) => [b.n, b]));
  const plan = [];
  // Бот берёт не больше 240 пар — шлём ближние две недели, как раньше.
  for (let week = 0; week < NEAR_WEEKS; week++) {
    for (let day = 1; day <= DAYS.length; day++) {
      const date = dateOfDay(day, week);
      const iso = isoDate(date);
      if (iso < isoDate(new Date())) continue;
      for (const lesson of ownLessonsForDay(group, day, week)) {
        if (lessonCancelOn(lesson, iso)) continue;
        const time = timesOf(lesson, bells);
        if (!time) continue;
        // Название как на экране: «Мир Франции: история», а не «2-ой Французский язык».
        plan.push({ day: iso, start: time.start, end: time.end, subject: tr(shownSubject(lesson)), raw: lesson.subject, room: roomLabel(lesson.room || "") });
      }
    }
  }
  // Пары одного предмета подряд — один блок: напоминать надо о его начале,
  // но конец у него — конец последней пары. Раньше от блока оставалась
  // первая пара со своим временем, и бот писал про сдвоенную как про одну.
  const blocks = [];
  const open = new Map();
  for (const item of plan) {
    const id = `${item.day}|${item.subject}`;
    const last = open.get(id);
    // Подряд — значит, между концом одной и началом другой только перемена
    // или обед. Языки не склеиваем: в расписании это тоже отдельные пары.
    const gap = last ? minutes(item.start) - minutes(last.end) : Infinity;
    if (last && item.start === last.start) continue;
    if (last && gap >= 0 && gap <= 60 && !isLanguage(item.raw)) {
      last.end = item.end;
      if (item.room && !last.room.split(", ").includes(item.room)) {
        last.room = [last.room, item.room].filter(Boolean).join(", ");
      }
      continue;
    }
    const block = { ...item };
    open.set(id, block);
    blocks.push(block);
  }
  for (const block of blocks) delete block.raw;
  return blocks;
}

async function sendReminderSettings() {
  if (!tg?.initData) return;
  // Без списка МФК в план ушла бы безымянная строка вместо своих курсов.
  await loadMfk();
  const group = activeGroup();
  if (!group) return;
  const body = group.teacher || group.planner ? {
    // Switching out of student mode must also retire the old group's plan.
    initData: tg.initData, group: group.planner ? "planner" : "",
    morning: false, before: 0, wake: 0, changes: false, session: [], plan: []
  } : {
    initData: tg.initData,
    group: group.id,
    morning: Boolean(prefs?.remindMorning),
    before: prefs?.remindBefore ? 15 : 0,
    // «Пора выходить»: за время дороги до начала первой пары.
    wake: prefs?.remindWake ? wakeLead() : 0,
    // Отмены, замены и изменения на сайте вуза — по умолчанию включены.
    changes: prefs?.remindChanges !== false,
    session: sessionExams(true).map(({day,start,end,kind,subject,room}) => ({
      day,start,end,subject,room,
      kind: kind === t("Экзамен") ? "exam" : kind === t("Зачёт") ? "credit" : kind === t("Консультация") ? "consult" : "other"
    })),
    plan: prefs?.remindMorning || prefs?.remindBefore || prefs?.remindWake ? reminderPlan() : [],
  };
  fetch(REMIND_URL, { method: "POST", body: JSON.stringify(body) }).catch(() => {
    // Не дошло — отправим при следующем открытии.
  });
}

/**
 * Предложение включить напоминания — один раз, прямо в расписании.
 * В настройки за этим никто не пойдёт, а вещь полезная.
 */
/** Закрываем плавно: резко исчезающая карточка выглядит как сбой. */
function closeAsk(box) {
  box.classList.add("ask--gone");
  setTimeout(() => {
    box.hidden = true;
    box.classList.remove("ask--gone");
  }, 300);
}

function renderRemindAsk() {
  const box = els.remindAsk;
  if (!box) return;
  const off = !prefs?.remindMorning && !prefs?.remindBefore;
  // Напоминания — о парах; без учёбы их и предлагать нечего.
  const show = Boolean(tg?.initData) && off && !prefs?.remindAsked && !activeGroup()?.teacher && !prefs?.planner;
  box.hidden = !show;
  if (!show) return;

  box.replaceChildren();
  const text = el("div", "ask-text");
  text.append(el("div", "ask-title", t("Напоминать вам о парах?")));
  text.append(el("div", "ask-line", t("Утром список на день и за 15 минут до пары")));
  const buttons = el("div", "ask-actions");

  // Два напоминания разные по смыслу: утренний список планируют с вечера,
  // а «через 15 минут» нужно тем, кто уже в корпусе. Выбирают по отдельности.
  // По умолчанию ничего не выбрано: человек сам решает, что ему нужно.
  const pick = { morning: false, before: false };
  const chips = el("div", "ask-chips");
  for (const [key, label] of [["morning", t("Утром в 7:30")], ["before", t("За 15 минут")]]) {
    const chip = el("button", "chip", label);
    chip.type = "button";
    chip.addEventListener("click", () => {
      haptic("light");
      pick[key] = !pick[key];
      chip.classList.toggle("chip--on", pick[key]);
    });
    chips.append(chip);
  }
  text.append(chips);

  const yes = el("button", "primary ask-yes", t("Напоминать"));
  yes.type = "button";
  yes.addEventListener("click", () => {
    if (!pick.morning && !pick.before) {
      // Ничего не выбрано — это то же самое, что «не надо».
      prefs = { ...prefs, remindAsked: true };
      savePrefs(prefs);
      closeAsk(box);
      return;
    }
    prefs = { ...prefs, remindMorning: pick.morning, remindBefore: pick.before, remindAsked: true };
    savePrefs(prefs);
    fillReminders();
    sendReminderSettings();
    closeAsk(box);
    haptic("success");
  });

  const no = el("button", "ghost", t("Не надо"));
  no.type = "button";
  no.addEventListener("click", () => {
    // Спрашиваем один раз: дальше это делается в настройках.
    haptic("light");
    prefs = { ...prefs, remindAsked: true };
    savePrefs(prefs);
    closeAsk(box);
  });

  buttons.append(yes, no);
  box.append(text, buttons);
}

/** Сколько ехать до вуза — за столько до первой пары «Пора выходить». */
function wakeLead() {
  const lead = Number(prefs?.remindWakeLead);
  return [15, 20, 30, 40, 50, 60, 75, 90, 120].includes(lead) ? lead : 40;
}

function fillReminders() {
  if (!els.remindRow) return;
  // Без Telegram писать некому: настройку прячем целиком.
  els.remindRow.hidden = !tg?.initData;
  els.remindMorning.checked = Boolean(prefs?.remindMorning);
  els.remindBefore.checked = Boolean(prefs?.remindBefore);
  if (els.remindChanges) els.remindChanges.checked = prefs?.remindChanges !== false;
  if (els.remindWake) {
    els.remindWake.checked = Boolean(prefs?.remindWake);
    els.remindWakeLead.value = String(wakeLead());
    els.remindWakeRow.hidden = els.remindWakeHint.hidden = !els.remindWake.checked;
  }
}

function initReminders() {
  const save = () => {
    const morning = els.remindMorning.checked;
    const before = els.remindBefore.checked;
    const wake = Boolean(els.remindWake?.checked);
    prefs = {
      ...prefs,
      remindMorning: morning,
      remindBefore: before,
      remindWake: wake,
      remindChanges: els.remindChanges ? els.remindChanges.checked : prefs?.remindChanges,
      remindWakeLead: Number(els.remindWakeLead?.value) || 40,
      // Выключили всё — значит, вопрос снова открыт: предложение вернётся.
      remindAsked: morning || before || wake ? true : false,
    };
    savePrefs(prefs);
    if (els.remindWakeRow) els.remindWakeRow.hidden = els.remindWakeHint.hidden = !wake;
    sendReminderSettings();
  };
  els.remindMorning?.addEventListener("change", save);
  els.remindBefore?.addEventListener("change", save);
  els.remindChanges?.addEventListener("change", save);
  els.remindWake?.addEventListener("change", () => {
    haptic("light");
    save();
  });
  els.remindWakeLead?.addEventListener("change", save);
}

/* ---------- Особые темы оформления ---------- */

// Брутал выдаёт владелец командой /theme, гламур человек находит сам —
// словом «гламур» в поиске по МФК. Тема с сервера сильнее найденной.
const THEMES = { glam: "glam", brutal: "glam-noir", champion: "champion", volunteer: "volunteer", cska: "cska", nokia: "nokia", ocean: "tint-ocean", sunset: "tint-sunset", mint: "tint-mint", lavender: "tint-lavender", graphite: "tint-graphite", cherry: "tint-cherry", vice: "tint-vice", devil: "devil", msu: "msu", birthday: "birthday", halloween: "halloween", trump: "trump", putin: "putin", magnate: "magnate" };
const GLAM_KEY = "schedule.glam";
// Зелёную тему волонтёра человек может выключить сам и вернуть обратно.
// Остальные выданные темы так не умеют.
const VOLUNTEER_OFF_KEY = "schedule.volunteerOff";

function volunteerOff() {
  try {
    return localStorage.getItem(VOLUNTEER_OFF_KEY) === "1";
  } catch {
    return false;
  }
}

// Своя цветовая тема: человек выбирает сам в «Оформлении». Коллекционные
// (гламур, брутал, чемпион, ЦСКА, нокия, дьявол, волонтёр) так не выбрать —
// их выдают. МГУ — только тем, у кого факультет МГУ.
const COLOR_KEY = "schedule.colorTheme";
const MSU_THEME_KEY = "schedule.msuTheme";
// Оформление одно на всех — меняется только цвет акцента. МГУ — особая
// тема для тех, у кого факультет МГУ.
const COLOR_THEMES = [
  // Обычный — цвет меняется с чётностью недели (синий / оранжевый).
  ["plain", "Обычный", ["#2ea6ff", "#f0821e"]],
  ["ocean", "Бирюза", ["#0ea5e9", "#0ea5e9"]],
  ["mint", "Мята", ["#10b981", "#10b981"]],
  ["sunset", "Закат", ["#f97316", "#f97316"]],
  ["lavender", "Лаванда", ["#8b5cf6", "#8b5cf6"]],
  ["cherry", "Вишня", ["#e11d48", "#e11d48"]],
  ["msu", "МГУ", ["#c9a227", "#0b1733"]],
];
const COLOR_IDS = new Set(COLOR_THEMES.map(([id]) => id));

// Restore the personal color saved before the Vice City event.
try {
  if (localStorage.getItem(COLOR_KEY) === "vice") {
    const before = localStorage.getItem("schedule.colorBeforeVice");
    if (before && before !== "vice" && COLOR_IDS.has(before)) {
      localStorage.setItem(COLOR_KEY, before);
    } else {
      localStorage.removeItem(COLOR_KEY);
    }
  }
} catch {}

function colorTheme() {
  try {
    const saved = localStorage.getItem(COLOR_KEY);
    // Неон и графит убрали — у кого были, видят обычное оформление.
    if (saved) return COLOR_IDS.has(saved) && saved !== "vice" ? saved : "plain";
    // Раньше неон и МГУ включались отдельно — переносим их выбор.
    const neon = localStorage.getItem("schedule.neon");
    if (localStorage.getItem(MSU_THEME_KEY) === "1") return "msu";
  } catch {
    // Без памяти — как у всех.
  }
  return "plain";
}

function msuThemeOn() {
  return colorTheme() === "msu";
}

function inMsu() {
  return tenant()?.university === "МГУ";
}

function initMsuTheme() {
  // Тема МГУ теперь плиткой в «Оформлении» (fillLook).
}

function initVolunteer() {
  const box = document.getElementById("volunteer-theme");
  box?.addEventListener("change", () => {
    try {
      localStorage.setItem(VOLUNTEER_OFF_KEY, box.checked ? "" : "1");
    } catch {
      // Без хранилища выбор доживёт до перезапуска.
    }
    haptic("light");
    applyTheme();
  });
}

// A visual hint for the first frame only. Permissions always come from notices.
const lookUser = String(tg?.initDataUnsafe?.user?.id || "");
function readThemeHint() {
  if (!lookUser || !tg?.initData) return null;
  try {
    const look = JSON.parse(localStorage.getItem("schedule.look.snow"));
    if (!look || (look.uid != null && look.uid !== lookUser)) return null;
    if (look.uid == null) {
      // Upgrade the existing splash palette on the first launch of this build.
      const old = Object.keys(THEMES).find(key => look.cls?.includes(THEMES[key]));
      return old ? { grant: old } : null;
    }
    return look;
  } catch { return null; }
}
let themeHint = readThemeHint();
let grantedTheme = Object.prototype.hasOwnProperty.call(THEMES, themeHint?.grant) ? themeHint.grant : "";
function ownGlam() {
  try {
    // Раньше гламур хранился по-разному — любую непустую запись считаем «да».
    return Boolean(localStorage.getItem(GLAM_KEY));
  } catch {
    return false;
  }
}

function setOwnGlam(on) {
  try {
    localStorage.setItem(GLAM_KEY, on ? "glam" : "");
  } catch {
    // Приватный режим: гламур доживёт до перезапуска, и ладно.
  }
  applyTheme();
}

// Владелец примеряет темы у себя прямо в настройках. Выбор лежит только в его
// браузере и сильнее темы с сервера; «как выдано» возвращает обычный порядок.
const OWNER_THEME_KEY = "schedule.ownerTheme";
const THEME_TITLES = { 
  "": "Обычная", glam: "Гламур", brutal: "Брутал", champion: "Чемпион", volunteer: "Волонтёр", cska: "ЦСКА", nokia: "Нокия",
  ocean: "Океан", sunset: "Закат", mint: "Мята", lavender: "Лаванда", graphite: "Графит", cherry: "Вишня", devil: "Дьявол", msu: "МГУ", trump: "Трамп", putin: "Путин", magnate: "Магнат",
};

function ownerTheme() {
  try {
    return localStorage.getItem(OWNER_THEME_KEY);
  } catch {
    return null;
  }
}

function fillOwnerThemes() {
  const box = document.getElementById("owner-themes");
  const list = document.getElementById("owner-theme-list");
  if (!box || !list) return;
  box.hidden = !notices.owner;
  if (box.hidden) return;
  const current = ownerTheme();
  const chips = [["auto", "Как выдано"], ...Object.entries(THEME_TITLES)].map(([id, title]) => {
    const on = id === "auto" ? current === null : current === id;
    const chip = el("button", on ? "chip chip--on" : "chip", t(title));
    chip.type = "button";
    chip.addEventListener("click", () => {
      haptic("light");
      try {
        if (id === "auto") localStorage.removeItem(OWNER_THEME_KEY);
        else localStorage.setItem(OWNER_THEME_KEY, id);
      } catch {
        // Без хранилища примерка живёт до перезапуска.
      }
      smoothLook(() => {
        applyTheme();
        fillOwnerThemes();
      });
    });
    return chip;
  });
  list.replaceChildren(...chips);
}

/** «rgb(7, 8, 15)» или «#07080f» → «#07080f»; иначе пусто. */
function toHex(color) {
  const value = String(color).trim();
  if (/^#[0-9a-f]{6}$/i.test(value)) return value;
  if (/^#[0-9a-f]{3}$/i.test(value)) return "#" + [...value.slice(1)].map((c) => c + c).join("");
  const rgb = value.match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
  // color-mix() браузер отдаёт как color(srgb 0.1 0.5 0.9).
  const srgb = value.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/i);
  if (srgb) return "#" + srgb.slice(1, 4).map((n) => Math.round(Number(n) * 255).toString(16).padStart(2, "0")).join("");
  if (!rgb) return "";
  return "#" + rgb.slice(1, 4).map((n) => Number(n).toString(16).padStart(2, "0")).join("");
}

/* Вид с прошлого раза: классы темы и основные цвета. Заставка при
   следующем открытии берёт их до загрузки стилей (см. index.html). */
let lookTimer = 0;

function rememberLook(immediate = false) {
  clearTimeout(lookTimer);
  const apply = async () => {
    await window.__cssReady;
    // Цвет фона темы меряем у body без «прозрачности» (см. ниже).
    const root = document.documentElement;
    root.classList.remove("bg-root");
    const style = getComputedStyle(document.body);
    // То, что видно, когда страницу перетянули за край (пружина на iPhone), —
    // того же цвета, что расписание, а не цвета Telegram.
    const paint = style.backgroundColor && style.backgroundColor !== "rgba(0, 0, 0, 0)" ? style.backgroundColor : style.getPropertyValue("--bg").trim();
    if (paint) {
      // Красим html, а body делаем прозрачным: иначе фон body ложится
      // поверх неба, узора и свечения (они под ним, z-index меньше нуля).
      root.style.backgroundColor = paint;
      root.classList.add("bg-root");
      // :P над страницей — чёрный на светлом фоне, белый на тёмном.
      const rgb = (toHex(paint) || "#ffffff").slice(1).match(/../g).map((h) => parseInt(h, 16));
      const light = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] > 140;
      // Светлая или тёмная подложка — небо подбирает под неё свои краски,
      // чтобы шапка читалась и днём, и ночью.
      document.body.dataset.tone = light ? "light" : "dark";
      // Текст на плашке цвета акцента (выбранный день, аудитория): белый на
      // тёмном акценте, почти чёрный — на светлом (золото МГУ, мята, жёлтые).
      // Акцент бывает задан через color-mix — меряем его готовый цвет на пробнике.
      const probe = el("span");
      probe.style.cssText = "position:absolute;visibility:hidden;color:var(--accent)";
      document.body.append(probe);
      const accent = toHex(getComputedStyle(probe).color);
      probe.remove();
      if (accent) {
        const [ar, ag, ab] = accent.slice(1).match(/../g).map((h) => parseInt(h, 16) / 255);
        const lin = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        const L = 0.2126 * lin(ar) + 0.7152 * lin(ag) + 0.0722 * lin(ab);
        // Белый выигрывает, если контраст с белым не хуже, чем с чёрным.
        document.body.style.setProperty("--on-accent", 1.05 / (L + 0.05) >= (L + 0.05) / 0.05 ? "#ffffff" : "#14141a");
      }
      document.querySelector(".over-egg")?.classList.toggle("over-egg--light", !light);
      // В Telegram за верхним и нижним краем виден не html, а само окно
      // мини-приложения — красим и его, и шапку, в цвет расписания.
      const hex = toHex(paint);
      // Шапка Telegram — цвета белого блока с датой (он уходит под неё),
      // а не серого фона страницы, иначе на стыке видна граница.
      const blockProbe = el("span");
      blockProbe.style.cssText = "position:absolute;visibility:hidden;background:var(--bg)";
      document.body.append(blockProbe);
      const blockHex = toHex(getComputedStyle(blockProbe).backgroundColor);
      blockProbe.remove();
      if (hex) {
        try {
          tg?.setBackgroundColor?.(hex);
          window.__headColors = { block: blockHex || hex, page: hex };
          syncHeadColor(true);
          tg?.setBottomBarColor?.(hex);
        } catch {
          // Старый Telegram — красит сам.
        }
      }
    }
    const cls = [...Object.values(THEMES), "neon", "neon-day"].filter((c) => document.body.classList.contains(c));
    const pick = (name, fallback) => style.getPropertyValue(name).trim() || fallback;
    try {
      localStorage.setItem(
        "schedule.look.snow",
        JSON.stringify({
          cls,
          uid: lookUser,
          grant: grantedTheme,
          preview: notices.owner ? ownerTheme() : themeHint?.preview,
          bg: style.backgroundColor && style.backgroundColor !== "rgba(0, 0, 0, 0)" ? style.backgroundColor : pick("--bg", "#ffffff"),
          text: pick("--text", style.color),
          accent: pick("--accent", "#2ea6ff"),
        })
      );
    } catch {
      // Без памяти — в следующий раз заставка в цветах Telegram.
    }
  };
  if (immediate) return apply();
  lookTimer = setTimeout(apply, 300);
}

// Темы, привязанные к нику прямо в приложении: работают и без команды
// /theme у бота. Личный подарок сильнее темы с сервера: та бывает выдана
// на весь вуз («МГУ» всем студентам МГУ) и перекрывала бы его.
const GIFTED_THEMES = { shizoemerald: "trump", bblamee: "putin", shzo: "trump", hellyeah: "putin" };

// День рождения: тема «Именинник» сама включается каждый год в этот день
// (месяц-день) — по нику или по id Telegram.
const BIRTHDAYS = { hibernatuss: "11-02", 7997266327: "11-02" };

function giftedTheme() {
  const user = tg?.initDataUnsafe?.user || {};
  const nick = String(user.username || "").toLowerCase();
  const now = new Date();
  const today = `${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  if (BIRTHDAYS[nick] === today || BIRTHDAYS[user.id] === today) return "birthday";
  return GIFTED_THEMES[nick] || "";
}

/* Вайс-Сити: пальмы и закатное небо за расписанием — отдельный слой,
 * потому что body::before/::after у нас отключены. */
function viceScene() {
  const box = el("div", "vice-scene");
  box.setAttribute("aria-hidden", "true");
  // Пальма — готовой картинкой, а не сотней векторных фигур в DOM: браузер
  // рисует её один раз, прокрутка и анимации не пересчитывают листья.
  box.innerHTML = `<img class="vice-palm vice-palm--l" src="palm.svg" alt=""><img class="vice-palm vice-palm--r" src="palm.svg" alt="">`;

  return box;
}
function renderViceSky(on) {
  let sky = document.getElementById("vice-sky");
  const splash = els.splash?.isConnected ? els.splash : null;
  if (!on) {
    splash?.querySelector(".vice-scene")?.remove();
    splash?.querySelector(".vice-tag")?.remove();
    document.documentElement.classList.remove("vice-early");
    return sky?.remove();
  }
  // На заставке — тот же закат с пальмами: приложение открывается уже в Вайс-Сити.
  if (splash && !splash.querySelector(".vice-scene")) splash.append(viceScene());
  if (sky) return;
  sky = el("div", "vice-sky");
  sky.id = "vice-sky";
  sky.setAttribute("aria-hidden", "true");
  sky.append(viceScene());
  document.body.append(sky);
}

function applyTheme(granted = grantedTheme) {
  rememberLook();
  grantedTheme = giftedTheme() || granted || "";
  const preview = themeHint?.preview;
  const tried = notices.owner ? ownerTheme() :
    (preview != null && preview === ownerTheme() && (preview === "" || Object.prototype.hasOwnProperty.call(THEMES, preview)) ? preview : null);
  if (tried !== null) {
    document.body.classList.remove("neon", "neon-day", "donor-days");
    for (const cls of Object.values(THEMES)) document.body.classList.toggle(cls, THEMES[tried] === cls);
    renderChampion(tried === "champion");
    renderVolunteer(tried === "volunteer");
    renderCska(tried === "cska");
    renderFlagTheme("trump", tried === "trump");
    renderFlagTheme("putin", tried === "putin");
    renderFlagTheme("magnate", tried === "magnate");
    renderNokia(tried === "nokia");
    renderViceSky(tried === "vice");
    return;
  }
  const volunteer = grantedTheme === "volunteer";
  const row = document.getElementById("volunteer-row");
  const box = document.getElementById("volunteer-theme");
  if (row) row.hidden = !volunteer;
  if (box) box.checked = volunteer && !volunteerOff();
  const own = colorTheme();
  const worn = volunteer && volunteerOff() ? "" : grantedTheme;
  const ownName = own === "msu" ? (inMsu() ? "msu" : "") : THEMES[own] ? own : "";
  // 31 октября у всех Хеллоуин, выданная тема всё равно сильнее.
  // Красное оформление Дня донора выключено для всех: дни донора и плашка остаются.
  const donor = false;
  document.body.classList.toggle("donor-days", donor);
  const name = worn || (isHalloween() ? "halloween" : "") || (donor ? "cherry" : "") || ownName || (ownGlam() ? "glam" : "");
  // Неон — свои классы, не из THEMES; под выданной темой не включаем.
  document.body.classList.toggle("neon", !worn && own === "neon");
  document.body.classList.toggle("neon-day", !worn && own === "neon-day");
  for (const cls of Object.values(THEMES)) {
    document.body.classList.toggle(cls, THEMES[name] === cls);
  }
  renderChampion(name === "champion");
  renderVolunteer(name === "volunteer");
  renderCska(name === "cska");
  renderFlagTheme("trump", name === "trump");
  renderFlagTheme("putin", name === "putin");
  renderFlagTheme("magnate", name === "magnate");
  renderNokia(name === "nokia");
  renderViceSky(name === "vice");
  // Именинник: салют один раз за день, когда заставка ушла.
  if (name === "birthday") {
    const today = new Date().toDateString();
    let shown = "";
    try {
      shown = localStorage.getItem("schedule.birthdayConfetti") || "";
      localStorage.setItem("schedule.birthdayConfetti", today);
    } catch {
      // Без памяти — салют при каждом открытии, не страшно.
    }
    if (shown !== today) afterSplash(() => {
      showConfetti();
      haptic("success");
    });
  }
  if (name === "halloween") armScreamer();
}

/* ---------- Хеллоуин ---------- */

/** 31 октября; «?halloween» в адресе — посмотреть заранее. */
/** Этот день — день сдачи крови (и человек из МГУ). */
function isDonorDay(iso) {
  return DONOR_DAYS.includes(iso) && chosenMsu();
}

/** Над парами выбранного донорского дня — карточка «Сегодня День донора». */
function renderDonorDay() {
  let card = document.getElementById("donor-day");
  const date = dateOfDay(selectedDay, selectedWeek);
  const iso = isoDate(date);
  if (!isDonorDay(iso) || !els.lessons) return card?.remove();
  if (!card) {
    card = el("button", "donor-day");
    card.id = "donor-day";
    card.type = "button";
    card.addEventListener("click", () => {
      haptic("light");
      openDonor();
    });
    els.lessons.before(card);
  }
  const today = iso === isoDate(new Date());
  const left = DONOR_DAYS.filter((d) => d >= iso).length;
  const title = today ? t("Сегодня — День донора МГУ") : t("В этот день — День донора МГУ");
  const sub = `${t("Ломоносовский, 27к10")} · ${t("СНИЛС с собой")}${left > 1 ? ` · ${t("ещё дней акции")}: ${left - 1}` : ` · ${t("последний день")}`}`;
  const text = el("span", "donor-day-text");
  text.append(el("b", "", title), el("span", "", sub));
  card.replaceChildren(el("span", "donor-day-drop", "🩸"), text, el("span", "donor-day-arrow", "›"));
}

function donorSplashMark() {
  const mark = el("div", "splash-donor");
  mark.append(el("span", "splash-donor-drop", "🩸"), el("span", "splash-donor-text", t("День донора МГУ")));
  return mark;
}

/** День донора МГУ: студентам МГУ — красная тема и капля на заставке, до 17 ноября. */
function isDonorDays() {
  const today = isoDate(new Date());
  return today >= "2026-11-08" && today <= "2026-11-17" && chosenMsu() && !NO_DONOR.has(String(tg?.initDataUnsafe?.user?.username || "").toLowerCase());
}
// Попросили не включать им оформление Дня донора.
const NO_DONOR = new Set(["bblamee"]);

function isHalloween() {
  const now = new Date();
  return (now.getMonth() === 9 && now.getDate() === 31) || /[?&]halloween\b/.test(location.search);
}

const scream = { armed: false, timer: 0, heard: false };

// Звук можно только после касания — до него скример беззвучный.
document.addEventListener("pointerdown", () => (scream.heard = true), { once: true, capture: true });

/** Скример раз в день, сам, через полминуты. Преподавателей не пугаем. */
function armScreamer() {
  if (scream.armed || activeGroup()?.teacher) return;
  const today = new Date().toDateString();
  try {
    if (localStorage.getItem("schedule.screamer") === today && !/[?&]halloween\b/.test(location.search)) return;
  } catch {
    // Без памяти — пугаем каждый раз, это Хеллоуин.
  }
  scream.armed = true;
  scream.timer = setTimeout(fireScreamer, 25000 + Math.random() * 20000);
}

function fireScreamer() {
  if (!scream.armed || !document.body.classList.contains("halloween") || activeGroup()?.teacher) return;
  scream.armed = false;
  clearTimeout(scream.timer);
  try {
    localStorage.setItem("schedule.screamer", new Date().toDateString());
  } catch {
    // Не запомнили — не беда.
  }
  const box = el("div", "screamer");
  box.innerHTML = `<svg viewBox="0 0 200 200" aria-hidden="true">
    <defs><radialGradient id="scr-eye"><stop offset="0" stop-color="#fff6a0"/><stop offset=".45" stop-color="#ff3b00"/><stop offset="1" stop-color="#4a0000"/></radialGradient></defs>
    <ellipse cx="100" cy="108" rx="92" ry="80" fill="#e8630a"/>
    <path d="M28 108q0-70 72-80q72 10 72 80M60 34q-14 34-14 74M140 34q14 34 14 74" fill="none" stroke="#a63f00" stroke-width="4"/>
    <path d="M94 30q2-18 14-24" stroke="#3b5e1a" stroke-width="9" stroke-linecap="round" fill="none"/>
    <path d="M42 86l42 8-30 22zM158 86l-42 8 30 22z" fill="url(#scr-eye)"/>
    <path d="M30 128q70 70 140 0l-14 10-12-14-14 18-16-16-14 20-14-20-16 16-14-18-12 14z" fill="#1a0000"/>
    <path d="M30 128q70 70 140 0" fill="none" stroke="#ff3b00" stroke-width="2" opacity=".7"/>
  </svg><b>🎃 С Хеллоуином!</b>`;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) box.classList.add("screamer--calm");
  document.body.append(box);
  if (scream.heard) shriek();
  haptic("heavy");
  setTimeout(() => haptic("heavy"), 120);
  setTimeout(() => haptic("error"), 300);
  const close = () => {
    box.classList.add("screamer--out");
    setTimeout(() => box.remove(), 400);
  };
  box.addEventListener("click", close);
  setTimeout(close, 3200);
}

/** Визг без файлов: шум и пила, падающая вниз. */
function shriek() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    const t = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.5, t + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
    gain.connect(ctx.destination);
    const saw = ctx.createOscillator();
    saw.type = "sawtooth";
    saw.frequency.setValueAtTime(1400, t);
    saw.frequency.exponentialRampToValueAtTime(260, t + 1.2);
    const wobble = ctx.createOscillator();
    const depth = ctx.createGain();
    wobble.frequency.value = 38;
    depth.gain.value = 120;
    wobble.connect(depth).connect(saw.frequency);
    saw.connect(gain);
    const noise = ctx.createBufferSource();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 1.3, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * 0.35;
    noise.buffer = buffer;
    noise.connect(gain);
    [saw, wobble, noise].forEach((node) => {
      node.start(t);
      node.stop(t + 1.3);
    });
    setTimeout(() => ctx.close(), 1600);
  } catch {
    // Нет звука — хватит картинки.
  }
}

/* Тема «Нокия» — экран старого телефона: два цвета, пиксели, рамки. Под
   датой — строка состояния с антенной и батарейкой. */
function renderNokia(on) {
  let ribbon = document.querySelector(".nokia-ribbon");
  let bezel = document.querySelector(".nokia-bezel");
  if (!on) {
    bezel?.remove();
    return ribbon?.remove();
  }
  // Корпус из пожелтевшего пластика вокруг экрана.
  if (!bezel) document.body.append(el("div", "nokia-bezel"));
  if (ribbon || !els.freedom) return;
  ribbon = el("button", "nokia-ribbon");
  ribbon.type = "button";
  const signal = el("span", "nokia-signal");
  for (let bar = 0; bar < 4; bar += 1) signal.append(el("i"));
  const battery = el("span", "nokia-battery");
  for (let bar = 0; bar < 3; bar += 1) battery.append(el("i"));
  ribbon.append(signal, el("span", "", "3310"), battery);
  ribbon.addEventListener("click", () => haptic("heavy"));
  els.freedom.after(ribbon);
}

/* Пасхалка: кодовая фраза в поиске. Ни фразы, ни того, что она открывает,
   в коде нет — файл зашифрован самой фразой. */
const EGG = { size: 12, mark: 211, busy: false };

async function checkEgg(value) {
  const word = String(value || "").toLowerCase().replace(/[^a-zа-яё0-9]/g, "");
  if (word.length !== EGG.size || EGG.busy || !globalThis.crypto?.subtle) return;
  EGG.busy = true;
  try {
    const text = new TextEncoder();
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", text.encode(`${word.length}:${word}`)));
    if (hash[0] !== EGG.mark) return;
    const file = new Uint8Array(await (await fetch("icons/sprite.bin")).arrayBuffer());
    const base = await crypto.subtle.importKey("raw", text.encode(word), "PBKDF2", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey(
      { name: "PBKDF2", hash: "SHA-256", salt: file.slice(0, 16), iterations: 200000 },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"],
    );
    const code = new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: file.slice(16, 28) }, key, file.slice(28)));
    els.query.value = "";
    els.query.blur();
    runSearch();
    new Function("api", code)({ haptic, tg });
  } catch {
    // Не та фраза — молчим.
  } finally {
    EGG.busy = false;
  }
}

/* Тема «ЦСКА» — красно-синяя, выдаёт владелец. Лента под датой и салют в
   клубных цветах: при первом открытии за день и по нажатию на ленту. */
const CSKA_KEY = "schedule.cskaSalute";

function renderCska(on) {
  let ribbon = document.querySelector(".cska-ribbon");
  if (!on) return ribbon?.remove();
  if (!ribbon && els.freedom) {
    ribbon = el("button", "cska-ribbon");
    ribbon.type = "button";
    ribbon.append(el("span", "cska-star", "★"), el("span", "", t("Красно-синие")));
    ribbon.addEventListener("click", () => {
      haptic("success");
      showConfetti();
    });
    els.freedom.after(ribbon);
  }
  const today = isoDate(new Date());
  let last = "";
  try {
    last = localStorage.getItem(CSKA_KEY) || "";
    if (last === today) return;
    localStorage.setItem(CSKA_KEY, today);
  } catch {
    // Без хранилища салют будет при каждом открытии — не беда.
  }
  afterSplash(() => {
    showConfetti();
    haptic("success");
    if (!last) toast(t("★ Тема «ЦСКА» включена. Красно-синий — самый сильный!"));
  });
}

/* Темы «Трамп» и «Путин» — по нику, в подарок. Кроме флага на фоне —
   лента с лозунгом под датой, дождь из эмодзи при первом открытии за день
   и по нажатию на ленту, салют в цветах флага. */
const FLAG_THEMES = {
  trump: {
    icon: "🦅",
    text: "Make studying great again",
    rain: ["🇺🇸", "⭐", "🦅", "💵", "🇺🇸", "⭐"],
    hello: "🇺🇸 Тема «Трамп» включена. Let's make this week great again!",
  },
  magnate: {
    icon: "💰",
    text: "Магнат недели",
    rain: ["💰", "🪙", "💵", "💎", "🪙", "💰"],
    hello: "💰 Тема «Магнат» — за друзей, которых вы привели. Богатеем!",
  },
  putin: {
    icon: "🐻",
    text: "Всё идёт по плану",
    rain: ["🇷🇺", "❄️", "🐻", "⭐", "🇷🇺", "❄️"],
    hello: "🇷🇺 Тема «Путин» включена. Учёба идёт по плану!",
  },
};

/** Дождь из эмодзи сверху вниз — как листопад волонтёра. */
function showEmojiRain(kinds) {
  if (document.querySelector(".leaves")) return;
  const box = el("div", "leaves");
  for (let i = 0; i < 28; i++) {
    const drop = el("i", "", kinds[i % kinds.length]);
    drop.style.left = `${Math.random() * 96}%`;
    drop.style.fontSize = `${18 + Math.random() * 16}px`;
    drop.style.animationDelay = `${Math.random() * 0.9}s`;
    drop.style.animationDuration = `${2.4 + Math.random() * 1.6}s`;
    drop.style.setProperty("--sway", `${(Math.random() < 0.5 ? -1 : 1) * (20 + Math.random() * 40)}px`);
    box.append(drop);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 5200);
}

let previewedFlag = "";

function renderFlagTheme(name, on) {
  const theme = FLAG_THEMES[name];
  let ribbon = document.querySelector(`.flag-ribbon--${name}`);
  if (!on) {
    if (previewedFlag === name) previewedFlag = "";
    return ribbon?.remove();
  }
  const party = () => {
    haptic("success");
    showConfetti();
    showEmojiRain(theme.rain);
  };
  if (!ribbon && els.freedom) {
    ribbon = el("button", `flag-ribbon flag-ribbon--${name}`);
    ribbon.type = "button";
    ribbon.append(el("span", "flag-ribbon-icon", theme.icon), el("span", "", t(theme.text)));
    ribbon.addEventListener("click", party);
    els.freedom.after(ribbon);
  }
  // Владелец примеряет тему в настройках — показываем и приветствие, каждый раз.
  const preview = notices.owner && ownerTheme() === name;
  if (preview && previewedFlag !== name) {
    previewedFlag = name;
    return afterSplash(() => showHypeIntro(name, party));
  }
  if (!preview && previewedFlag === name) previewedFlag = "";
  const key = `schedule.${name}Salute`;
  const today = isoDate(new Date());
  let last = "";
  try {
    last = localStorage.getItem(key) || "";
    if (last === today) return;
    localStorage.setItem(key, today);
  } catch {
    // Без хранилища праздник при каждом открытии — не беда.
  }
  afterSplash(() => {
    // Хозяину подарка — торжественный выход: раз в день, на весь экран.
    if (giftedTheme() === name) return showHypeIntro(name, party);
    party();
    if (!last) toast(t(theme.hello));
  });
}

/** Приветствие владельцу подарочной темы: фото наплывом, вспышка, титр. */
const HYPE_INTRO = {
  trump: { kicker: "🇺🇸 BREAKING NEWS 🇺🇸", title: "WELCOME,\nMR. PRESIDENT", sub: "Make studying great again" },
  putin: { kicker: "🇷🇺 СРОЧНО 🇷🇺", title: "ДОБРО\nПОЖАЛОВАТЬ,\nГОСПОДИН ПРЕЗИДЕНТ", sub: "Учёба идёт по плану" },
};

function showHypeIntro(name, party) {
  const copy = HYPE_INTRO[name];
  const user = tg?.initDataUnsafe?.user || {};
  const box = el("div", `hype-intro hype-intro--${name}`);
  box.append(
    el("div", "hype-intro-photo"),
    el("div", "hype-intro-flash"),
    el("div", "hype-intro-kicker", t(copy.kicker)),
    el("div", "hype-intro-title", t(copy.title)),
    el("div", "hype-intro-sub", user.username ? `@${user.username} · ${t(copy.sub)}` : t(copy.sub)),
    el("div", "hype-intro-tap", t("нажмите, чтобы войти"))
  );
  let gone = false;
  const close = () => {
    if (gone) return;
    gone = true;
    box.classList.add("hype-intro--out");
    party();
    setTimeout(() => box.remove(), 520);
  };
  box.addEventListener("click", close);
  document.body.append(box);
  haptic("heavy");
  setTimeout(() => haptic("success"), 700);
  setTimeout(close, 4200);
}

/* Тема «Волонтёр» — спасибо тем, кто разносит расписание по своим. Кроме
   зелени — лента под датой и листопад: при первом открытии за день и по
   нажатию на ленту. */
const VOLUNTEER_KEY = "schedule.volunteerLeaves";

function renderVolunteer(on) {
  let ribbon = document.querySelector(".volunteer-ribbon");
  if (!on) return ribbon?.remove();
  if (!ribbon && els.freedom) {
    ribbon = el("button", "volunteer-ribbon");
    ribbon.type = "button";
    ribbon.append(el("span", "volunteer-leaf", "🌿"), el("span", "", t("Волонтёр расписания")));
    ribbon.addEventListener("click", () => {
      haptic("success");
      showLeaves();
    });
    els.freedom.after(ribbon);
  }
  const today = isoDate(new Date());
  let last = "";
  try {
    last = localStorage.getItem(VOLUNTEER_KEY) || "";
    if (last === today) return;
    localStorage.setItem(VOLUNTEER_KEY, today);
  } catch {
    // Без хранилища листопад будет при каждом открытии — не беда.
  }
  afterSplash(() => {
    showLeaves();
    haptic("success");
    if (!last) toast(t("🌿 Тема «Волонтёр» — спасибо, что рассказываешь о расписании!"));
  });
}

/** Листопад: листья летят сверху, качаясь, каждый со своей скоростью. */
function showLeaves() {
  if (reduceMotion() || document.querySelector(".leaves")) return;
  const box = el("div", "leaves");
  const kinds = ["🍃", "🌿", "🍀", "🍃", "🌱"];
  for (let i = 0; i < 10; i++) {
    const leaf = el("i", "", kinds[i % kinds.length]);
    leaf.style.left = `${Math.random() * 96}%`;
    leaf.style.fontSize = `${16 + Math.random() * 16}px`;
    leaf.style.animationDelay = `${Math.random() * 0.9}s`;
    leaf.style.animationDuration = `${2.4 + Math.random() * 1.6}s`;
    leaf.style.setProperty("--sway", `${(Math.random() < 0.5 ? -1 : 1) * (30 + Math.random() * 50)}px`);
    box.append(leaf);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 5200);
}

/* Тема «Чемпион» — приз победителю кликера. Кроме золота — лента под
   датой с бликом и салют при первом открытии за день: приз должен
   чувствоваться, а не просто перекрашивать кнопки. */
const CHAMPION_KEY = "schedule.championSalute";

function renderChampion(on) {
  let ribbon = document.querySelector(".champion-ribbon");
  if (!on) return ribbon?.remove();
  if (!ribbon && els.freedom) {
    ribbon = el("button", "champion-ribbon");
    ribbon.type = "button";
    ribbon.append(el("span", "champion-crown", "👑"), el("span", "", t("Чемпион кликера посвящения")));
    // Тап по ленте — салют. Чемпиону можно.
    ribbon.addEventListener("click", () => {
      haptic("success");
      showConfetti();
    });
    els.freedom.after(ribbon);
  }
  championSalute();
}

function championSalute() {
  const today = isoDate(new Date());
  let last = "";
  try {
    last = localStorage.getItem(CHAMPION_KEY) || "";
    if (last === today) return;
    localStorage.setItem(CHAMPION_KEY, today);
  } catch {
    // Без хранилища салют будет при каждом открытии — не беда.
  }
  afterSplash(() => {
    showConfetti();
    haptic("success");
    if (!last) toast(t("👑 Тема «Чемпион» — твой приз за кликер посвящения. Носи с гордостью!"));
  });
}

// Что показать, когда уйдёт заставка: под ней салюта не видно.
const afterSplashQueue = [];

function afterSplash(fn) {
  const splash = els.splash;
  if (!splash || !splash.isConnected || splash.classList.contains("splash--gone")) {
    setTimeout(fn, 300);
    return;
  }
  afterSplashQueue.push(fn);
}

// Пасхалка открыта: слово набрано или гламур уже включён.
let glamFound = false;

/** Слово «гламур» в поиске по МФК открывает строку с темой. */
function checkGlamWord() {
  if (!els.mfkFind) return;
  const word = searchKey(els.mfkFind.value).replace(/[^а-яa-z]/g, "");
  if (word === "гламур" || word === "glamour" || word === "glam") {
    glamFound = true;
    els.mfkFind.value = "";
    renderMfkPicker();
    haptic("success");
  }
}

/** Строка гламура в списке МФК — выглядит как ещё один «курс». */
function renderGlamPick() {
  const on = ownGlam();
  const chip = el("button", on ? "q-pick q-pick--on q-pick--glam" : "q-pick q-pick--glam");
  chip.type = "button";
  chip.append(el("span", "q-pick-name", t(on ? "💅 Гламур включён" : "💅 Гламур")));
  chip.append(el("span", "q-pick-who", on ? t("Нажмите, чтобы вернуть обычный вид") : t("Секретная тема оформления")));
  chip.addEventListener("click", () => {
    setOwnGlam(!ownGlam());
    if (ownGlam()) haptic("success");
    renderMfkPicker();
  });
  return chip;
}

/**
 * Сессия: когда учебные недели кончились, интерфейс становится тревожным,
 * а отсчёт меняет смысл — считать до конца семестра уже поздно.
 */
function examMode() {
  if (prefs.planner) return false;
  const last = (data?.weeks || []).at(-1)?.to;
  if (!last) return false;
  const days = Math.ceil((new Date(`${last}T23:59:59`) - new Date()) / 86400000);
  // Две недели до конца занятий и весь январь — время сессии.
  return days <= 14;
}

function refreshExamMode() {
  document.body.classList.toggle("exams", examMode());
}

/* ---------- Межфакультетские курсы ---------- */

// Список МФК из личного кабинета МГУ: в расписании ФГП стоит только строка
// «Межфакультетские учебные курсы МГУ», без названия курса и его времени.
let MFK_LIST = null;
let mfkRequest;

function loadMfk() {
  return mfkRequest ||= fetchMfk();
}

async function fetchMfk() {
  try {
    // Межфакультетские курсы — особенность МГУ, у других их нет. Каталог
    // общий на весь университет, поэтому лежит один, рядом с ФГП.
    const res = mfkAvailable() ? await fetch("data/mfk.json", { cache: "no-cache" }) : null;
    MFK_LIST = res?.ok ? await res.json() : [];
  } catch {
    MFK_LIST = [];
  }
  return MFK_LIST;
}

/** Выбор своих МФК — у всех факультетов МГУ: каталог курсов общий. */
function mfkAvailable() {
  return tenantHas("mfk") || tenant().university === "МГУ";
}

/**
 * Строка расписания, вместо которой встают выбранные МФК. У ФГП она одна,
 * остальные факультеты подписывают время под МФК по-своему.
 */
function isMfkLesson(subject) {
  return subject === MFK || isMfkSlot(subject);
}

/** Выбранные курсы — те, что человек отметил в настройках. */
function myMfk() {
  const chosen = new Set((prefs?.mfk || []).map(String));
  return (MFK_LIST || []).filter((course) => chosen.has(String(course.id)));
}

function renderMfkPicker() {
  if (!els.mfkList) return;
  const query = searchKey(els.mfkFind?.value || "");
  const chosen = new Set(prefs?.mfk || []);
  const list = MFK_LIST || [];
  // До первого запроса показываем только выбранные: полторы сотни курсов
  // в настройках никто листать не станет.
  const items = query
    ? list.filter(
        (c) => searchKey(c.title).includes(query) || searchKey(c.faculty).includes(query)
      )
    : list.filter((c) => chosen.has(c.id));

  const nodes = items.slice(0, 40).map((course) => {
    const chip = el("button", chosen.has(course.id) ? "q-pick q-pick--on" : "q-pick");
    chip.type = "button";
    chip.append(el("span", "q-pick-name", course.title));
    const when = course.start ? `${DAYS[(course.day || 3) - 1]}, ${course.start}–${course.end}` : "";
    chip.append(el("span", "q-pick-who", [course.faculty, when, course.where].filter(Boolean).join(" · ")));
    chip.addEventListener("click", () => {
      haptic("light");
      const next = new Set(prefs.mfk || []);
      next.has(course.id) ? next.delete(course.id) : next.add(course.id);
      prefs = { ...prefs, mfk: [...next] };
      savePrefs(prefs);
      renderMfkPicker();
      // Бот напоминает по присланному плану — выбор курса должен в него попасть.
      sendReminderSettings();
    });
    return chip;
  });

  // Гламур стоит первой строкой списка — как ещё один «курс».
  if (glamFound || ownGlam()) nodes.unshift(renderGlamPick());

  if (!nodes.length) {
    nodes.push(el("p", "hint", query ? t("Ничего не нашлось") : t("Ничего не выбрано — начните вводить название")));
  }
  els.mfkList.replaceChildren(...nodes);
}

/**
 * Занятия по выбранным МФК на показанный день. В расписании факультета МФК
 * стоит безымянной строкой, поэтому свои курсы подставляем вместо неё —
 * с настоящим временем и аудиторией из личного кабинета.
 */
/** «Четвертый учебный корпус В, ауд. 555» → плашка «555» и корпус в строке. */
function place(course) {
  const where = String(course.where || "");
  const match = where.match(/^(.*?),?\s*ауд\.?\s*(.+)$/i);
  if (!match) return { building: where, room: "" };
  return { building: match[1].trim(), room: match[2].trim() };
}

function mfkLessons(day) {
  const bells = data.bells || [];
  return myMfk()
    .filter((course) => course.day === day && course.start)
    .map((course) => {
      // Номер пары — та, в которую курс попадает по времени; нужен только для
      // порядка карточек, само время показываем своё.
      const begin = minutes(course.start);
      const bell =
        bells.find((b) => begin >= minutes(b.start) && begin < minutes(b.end)) ||
        bells.find((b) => minutes(b.start) >= begin) ||
        bells[bells.length - 1];
      return {
        group: activeGroup()?.id || "",
        day,
        slot: bell?.n || 5,
        subgroup: null,
        elective: null,
        week: "all",
        note: [course.faculty, place(course).building].filter(Boolean).join(" · "),
        link: "",
        start: course.start,
        end: course.end,
        type: "МФК",
        subject: course.title,
        room: place(course).room,
        teacher: "",
      };
    });
}

/* ---------- Очереди ---------- */

const QUEUES_URL = `${API_URL}/queues`;

// Ответ воркера целиком: очереди группы, места в них и мои права.
let queues = { loaded: false, manager: false, owner: false, me: null, list: [], spots: [] };

async function queuesCall(payload = {}) {
  const group = activeGroup();
  if (!group || group.teacher) return null;
  try {
    const res = await fetch(QUEUES_URL, {
      method: "POST",
      body: JSON.stringify({ initData: tg?.initData || "", group: group.id, ...payload }),
    });
    const body = await res.json();
    if (!body.ok) return body;
    queues = {
      loaded: true,
      manager: body.manager,
      owner: Boolean(body.owner),
      me: body.me,
      list: body.queues,
      spots: body.spots,
    };
    return body;
  } catch {
    return null;
  }
}

function showQueues() {
  const group = activeGroup();
  if (!group) return showPicker();
  els.queuesGroup.textContent = groupLabel(group);
  renderQueues();
  // Порядок меняется другими людьми — перечитываем при каждом открытии.
  queuesCall({ action: "list" }).then(() => {
    if (tab === "queues") renderQueues();
  });
}

function renderQueues() {
  const group = activeGroup();
  els.queueAdd.hidden = false;

  if (group?.teacher) {
    els.queuesBody.replaceChildren(el("p", "empty", t("Очереди есть только у групп")));
    return;
  }
  if (!tg?.initData) {
    // Без Telegram неизвестно, кто записывается, — записаться нельзя.
    els.queuesBody.replaceChildren(el("p", "empty", t("Очереди работают только в Telegram")));
    return;
  }
  if (!queues.loaded) {
    els.queuesBody.replaceChildren(el("p", "empty", t("Загружаем…")));
    return;
  }
  const addBtn = () => {
    const b = el("button", "dl-add q-add");
    b.type = "button";
    b.append(el("span", "", "＋"), el("span", "", t("Создать очередь")));
    b.addEventListener("click", openQueueSheet);
    return b;
  };
  if (!queues.list.length) {
    els.queuesBody.replaceChildren(el("p", "empty", t("Очередей пока нет")), addBtn());
    return;
  }

  // Удалённые — в самый низ: они уже не живые, но владелец должен их видеть.
  const ordered = [...queues.list].sort((a, b) => (a.deleted ? 1 : 0) - (b.deleted ? 1 : 0));
  const nodes = ordered.map((queue) => {
    const spots = queues.spots.filter((s) => s.queue === queue.id);
    const mine = spots.findIndex((s) => s.tg_id === queues.me);
    const card = el("article", `q-card${queue.closed ? " q-card--closed" : ""}${queue.deleted ? " q-card--deleted" : ""}`);

    const head = el("div", "q-head");
    head.append(el("div", "q-title", queue.title));
    const facts = [
      queue.subject ? tr(queue.subject) : null,
      queue.number ? t("Семинар {n}", { n: queue.number }) : null,
      queue.day ? SHORT_DATE.format(new Date(`${queue.day}T00:00:00`)) : null,
      t("записалось {n}", { n: spots.length }),
      queue.deleted ? t("удалена") : queue.closed ? t("запись закрыта") : null,
    ].filter(Boolean);
    head.append(el("div", "q-meta", facts.join(" · ")));
    card.append(head);

    const list = el("ol", "q-list");
    for (const [i, spot] of spots.entries()) {
      const row = el("li", spot.tg_id === queues.me ? "q-spot q-spot--me" : "q-spot");
      const place = spot.position || i + 1;
      // Золото, серебро, бронза: первые три места видно с одного взгляда.
      const medal = place <= 3 ? ` q-num--${["gold", "silver", "bronze"][place - 1]}` : "";
      row.append(el("span", `q-num${medal}`, `${place})`));
      row.append(el("span", "q-name", spot.name + (spot.note ? ` — ${spot.note}` : "")));
      // Порядок правит только владелец: иногда записавшиеся меняются местами
      // на словах, и список должен это уметь повторить.
      if (queues.owner) {
        const move = (shift) => {
          const order = spots.map((s) => s.tg_id);
          const to = i + shift;
          if (to < 0 || to >= order.length) return;
          [order[i], order[to]] = [order[to], order[i]];
          queueAction({ action: "order", queue: queue.id, order });
        };
        const up = el("button", "q-move", "↑");
        up.type = "button";
        up.addEventListener("click", () => move(-1));
        const down = el("button", "q-move", "↓");
        down.type = "button";
        down.addEventListener("click", () => move(1));
        row.append(up, down);
      }
      list.append(row);
    }
    if (spots.length) card.append(list);

    const actions = el("div", "card-actions");
    if (mine >= 0) {
      const out = el("button", "ghost", t("Выйти из очереди"));
      out.type = "button";
      out.addEventListener("click", () => queueAction({ action: "leave", queue: queue.id }));
      actions.append(out);
    } else if (!queue.closed && !queue.deleted) {
      const join = el("button", "primary q-join", t("Записаться"));
      join.type = "button";
      join.addEventListener("click", () => joinQueue(queue));
      actions.append(join);
    }
    if (queues.owner && queue.deleted) {
      // Убрать с глаз навсегда: в /queues очередь всё равно останется.
      const hide = el("button", "ghost", t("Скрыть"));
      hide.type = "button";
      hide.addEventListener("click", () => queueAction({ action: "hide", queue: queue.id }));
      actions.append(hide);
    }
    if (queues.owner && !queue.deleted) {
      const close = el("button", "ghost", queue.closed ? t("Открыть запись") : t("Закрыть запись"));
      close.type = "button";
      close.addEventListener("click", () => queueAction({ action: "close", queue: queue.id }));
      actions.append(close);
    }
    if ((queues.manager || queue.author === queues.me) && !queue.deleted) {
      const drop = el("button", "ghost", t("Удалить"));
      drop.type = "button";
      drop.addEventListener("click", () => {
        const ask = t("Удалить очередь вместе с записями?");
        if (tg?.showConfirm) tg.showConfirm(ask, (yes) => yes && queueAction({ action: "delete", queue: queue.id }));
        else if (confirm(ask)) queueAction({ action: "delete", queue: queue.id });
      });
      actions.append(drop);
    }
    card.append(actions);
    return card;
  });

  nodes.forEach((node, i) => node.style.setProperty("--i", i));
  els.queuesBody.replaceChildren(...nodes, addBtn());
}

const QUEUE_ERRORS = {
  taken: "Этот номер уже занят",
  full: "Мест больше нет",
  closed: "Запись закрыта",
  banned: "Доступ закрыт",
  forbidden: "Это может только староста",
  "too many": "Слишком много очередей, закройте старые",
};

async function queueAction(payload) {
  haptic("light");
  const body = await queuesCall(payload);
  if (body?.ok) haptic(payload.action === "delete" || payload.action === "leave" ? "warning" : "success");
  if (body && !body.ok) {
    haptic("error");
    const text = t(QUEUE_ERRORS[body.error] || "Не получилось, попробуйте ещё раз");
    tg?.showAlert ? tg.showAlert(text) : alert(text);
  }
  renderQueues();
}

// Очередь, в которую записываемся прямо сейчас.
let joining = null;

/**
 * Записываясь, человек сам выбирает номер: «хочу пятым». Занятые номера в
 * списке недоступны, а «любой свободный» ставит в конец.
 */
function joinQueue(queue) {
  if (!els.qnSheet) return queueAction({ action: "join", queue: queue.id, note: "" });
  joining = queue;
  els.qnQueue.textContent = queue.title;
  els.qnNote.value = "";
  els.qnError.hidden = true;

  const taken = new Set(
    queues.spots.filter((s) => s.queue === queue.id && s.position).map((s) => s.position)
  );
  const options = [new Option(t("любой свободный"), "0")];
  for (let n = 1; n <= 99; n++) {
    const option = new Option(taken.has(n) ? t("{n} — занято", { n }) : String(n), String(n));
    option.disabled = taken.has(n);
    options.push(option);
  }
  els.qnNumber.replaceChildren(...options);
  // Предлагаем первый свободный номер: чаще всего хотят именно его.
  let free = 1;
  while (taken.has(free)) free++;
  els.qnNumber.value = String(free <= 99 ? free : 0);
  presentSheet(els.qnSheet);
}

async function submitJoin() {
  if (!joining) return;
  const queue = joining;
  slideSheetAway(els.qnSheet);
  joining = null;
  await queueAction({
    action: "join",
    queue: queue.id,
    position: Number(els.qnNumber.value) || 0,
    note: els.qnNote.value.trim(),
  });
}

/**
 * Пары, к которым заводят очереди: семинары. На лекции не отвечают по
 * очереди, а языковых «лабораторных» у группы под сотню — выбирать замучаешься.
 */
function seminarSubjects() {
  const group = activeGroup();
  if (!group || group.teacher) return [];
  const found = new Map();
  for (const lesson of data.lessons) {
    if (lesson.group !== group.id || !matchesPrefs(lesson)) continue;
    if (lesson.type !== "семинар" && lesson.type !== "практика") continue;
    if (MILITARY.test(lesson.subject)) continue;
    if (!found.has(lesson.subject)) found.set(lesson.subject, { subject: lesson.subject, teachers: new Set() });
    for (const person of teachersOf(lesson.teacher)) found.get(lesson.subject).teachers.add(person.key);
  }
  return [...found.values()].sort((a, b) => tr(a.subject).localeCompare(tr(b.subject), "ru"));
}

/**
 * Ближайшие даты этой пары — по расписанию, а не произвольным календарём:
 * очередь заводят к конкретному семинару, и он бывает раз в неделю.
 */
function subjectDates(subject) {
  const group = activeGroup();
  const dates = [];
  if (!group || !subject) return dates;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  // До конца семестра: последняя неделя в расписании — последняя учебная.
  const last = (data.weeks || []).at(-1)?.to || "";
  // Семинары нумеруем от начала семестра, а не от сегодня: «семинар 7» —
  // это седьмой по счёту, как его называет преподаватель.
  const start = new Date(`${(data.weeks || [])[0]?.from || isoDate(today)}T00:00:00`);
  let number = 0;
  for (let cursor = new Date(start); isoDate(cursor) <= last; cursor.setDate(cursor.getDate() + 1)) {
    const date = new Date(cursor);
    const weekday = date.getDay();
    if (weekday === 0) continue;
    const parity = parityOfDate(date);
    // Считаем только семинары: у предмета бывают ещё лекции, и если брать
    // их тоже, «семинар 2» превращается в «семинар 4».
    const has = data.lessons.some(
      (l) =>
        l.group === group.id &&
        l.subject === subject &&
        (l.type === "семинар" || l.type === "практика") &&
        l.day === weekday &&
        onDate(l, parity, isoDate(date)) &&
        matchesPrefs(l)
    );
    if (!has) continue;
    number += 1;
    // Прошедшие пары не предлагаем, но номер за ними сохраняется.
    if (isoDate(date) >= isoDate(today)) dates.push({ date, number });
  }
  return dates;
}

/** Чётность недели, в которую попадает дата, — по календарю из расписания. */
function parityOfDate(date) {
  const monday = mondayOf(date);
  const from = isoDate(monday);
  const saturday = new Date(monday);
  saturday.setDate(saturday.getDate() + 5);
  const to = isoDate(saturday);
  const week = (data.weeks || []).find((w) => w.from <= to && from <= w.to);
  return week ? week.parity : null;
}

// Выбранная в окне пара.
let queueSubject = "";

function renderQueuePicker() {
  if (!els.qSubjects) return;
  const query = searchKey(els.qFind?.value || "");
  const items = seminarSubjects().filter(
    (item) =>
      !query ||
      searchKey(tr(item.subject)).includes(query) ||
      [...item.teachers].some((key) => searchKey(key).includes(query))
  );

  const nodes = items.map((item) => {
    const chip = el("button", item.subject === queueSubject ? "q-pick q-pick--on" : "q-pick");
    chip.type = "button";
    chip.append(el("span", "q-pick-name", tr(item.subject)));
    const who = [...item.teachers].map((key) => teacherFull(key) || key).join(", ");
    if (who) chip.append(el("span", "q-pick-who", who));
    chip.addEventListener("click", () => {
      haptic("select");
      queueSubject = item.subject === queueSubject ? "" : item.subject;
      renderQueuePicker();
      fillQueueDates();
    });
    return chip;
  });
  if (!nodes.length) nodes.push(el("p", "hint", t("Семинаров не нашлось")));
  els.qSubjects.replaceChildren(...nodes);
}

/** Даты — только те, когда эта пара есть. Без пары дат не предлагаем. */
function fillQueueDates() {
  if (!els.qDay) return;
  const dates = subjectDates(queueSubject);
  els.qDay.replaceChildren(
    new Option(t("без даты"), ""),
    // FULL_DATE уже пишет день недели — второй раз его не повторяем.
    ...dates.map(({ date, number }) =>
      new Option(`${t("Семинар {n}", { n: number })} · ${FULL_DATE.format(date)}`, `${isoDate(date)}|${number}`)
    )
  );
  els.qDay.parentElement.hidden = !dates.length;
  if (dates.length) els.qDay.value = `${isoDate(dates[0].date)}|${dates[0].number}`;
}

function openQueueSheet() {
  if (!els.qSheet) return;
  queueSubject = "";
  if (els.qFind) els.qFind.value = "";
  els.qName.value = "";
  els.qError.hidden = true;
  loadTeacherNames().then(renderQueuePicker);
  renderQueuePicker();
  fillQueueDates();
  presentSheet(els.qSheet);
}

async function createQueue() {
  const subject = queueSubject;
  // Название можно не писать: очередь к семинару назовётся сама.
  const title = els.qName.value.trim() || (subject ? t("Доклады: {subject}", { subject: tr(subject) }) : "");
  if (!title) {
    els.qError.textContent = t("Без названия очередь не создать");
    els.qError.hidden = false;
    return;
  }
  slideSheetAway(els.qSheet);
  const [day = "", number = ""] = (els.qDay.value || "").split("|");
  await queueAction({ action: "create", title, subject, day, number: Number(number) || 0 });
}

/* ---------- Неделя целиком ---------- */

/** Эта неделя ↔ следующая — перелистыванием, как дни. */
function switchWeek(week, fromShift = 0) {
  if (weekMode === "month") return false;
  if (week === selectedWeek || week < -WEEKS_BACK || week >= NEAR_WEEKS) return false;
  const direction = Math.sign(week - selectedWeek);
  haptic("select");
  selectedWeek = week;
  weekPush(direction, () => showWeek(), fromShift);
  return true;
}

/**
 * Смена недели — как лента: старая неделя целиком уезжает, новая въезжает
 * следом вплотную, одним движением, без наложения и проявления. Диапазон
 * дат в шапке при этом прокручивается, как табло.
 */
function weekPush(direction, render, fromShift = 0) {
  const box = els.weekBody;
  const parent = box?.parentElement;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  for (const old of parent?.querySelectorAll(":scope > .week-ghost") || []) old.remove();
  for (const a of box?.getAnimations() || []) a.cancel();
  if (!direction || !parent || reduce || !box.animate) return render();
  const width = box.offsetWidth || document.documentElement.clientWidth;
  const gap = width + 24;
  const height = box.offsetHeight;
  const ghost = el("div", "week-ghost");
  ghost.style.cssText = `position:absolute;left:${box.offsetLeft}px;top:${box.offsetTop}px;width:${width}px;pointer-events:none;z-index:1`;
  ghost.append(...box.childNodes);
  parent.append(ghost);
  box.style.minHeight = `${height}px`;
  box.classList.add("no-cascade");
  const range = document.getElementById("week-range");
  const before = range?.textContent;
  render();
  const ease = "cubic-bezier(.24,.7,.2,1)";
  const duration = 295;
  ghost
    .animate([{ transform: `translateX(${fromShift}px)` }, { transform: `translateX(${-direction * gap}px)` }], { duration, easing: ease, fill: "forwards" })
    .finished.catch(() => {})
    .finally(() => ghost.remove());
  const slide = box.animate([
    { transform: `translate3d(${direction * gap + fromShift}px,0,0)` },
    { transform: "translate3d(0,0,0)" }
  ], { duration, easing: ease });
  box._weekSlide = slide;
  slide.finished.catch(() => {}).finally(() => {
    if (box._weekSlide === slide) {
      box.style.minHeight = "";
      delete box._weekSlide;
    }
  });
  if (range && range.textContent !== before) {
    range.animate(
      [
        { transform: `translateY(${direction * 55}%)`, opacity: 0, filter: "blur(3px)" },
        { transform: "none", opacity: 1, filter: "none" },
      ],
      { duration, easing: ease }
    );
  }
}

/** Свайп по неделе листает недели. Вертикальная прокрутка не мешает. */
function initWeekSwipe() {
  const body = els.weekBody;
  if (!body) return;
  let start = null;
  let shift = 0;
  let dragging = false;
  let decided = false;
  body.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (lessonViewBusy()) return;
    start = { x: event.clientX, y: event.clientY, at: performance.now(), id: event.pointerId };
    shift = 0;
    dragging = false;
    decided = false;
    body.style.transition = "none";
  });
  body.addEventListener("pointermove", (event) => {
    if (!start || event.pointerId !== start.id) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!decided) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      decided = true;
      dragging = Math.abs(dx) > Math.abs(dy);
    }
    if (!dragging) return;
    // Дальше двух недель листать некуда — сопротивление на краю.
    // После «Следующей» дальше — «Месяц», из месяца назад — «Следующая».
    const edge = weekMode === "month" ? dx < 0 : (dx > 0 && selectedWeek <= -WEEKS_BACK);
    shift = edge ? dx * 0.25 : dx;
    body.style.transform = `translateX(${shift.toFixed(1)}px)`;
  });
  const finish = (event) => {
    if (!start || event.pointerId !== start.id) return;
    const was = start;
    start = null;
    if (!dragging) return;
    const velocity = Math.abs(shift) / Math.max(1, performance.now() - was.at);
    const far = Math.abs(shift) > body.clientWidth * SWIPE_DISTANCE;
    const target = selectedWeek + (shift < 0 ? 1 : -1);
    body.style.transition = "";
    if (far || velocity > SWIPE_VELOCITY) {
      // «Следующая» → свайп влево → «Месяц»; из «Месяца» свайп вправо → «Следующая».
      if (weekMode === "week" && shift < 0 && target >= NEAR_WEEKS) {
        body.style.transform = "";
        haptic("select");
        weekMode = "month";
        return morphWeek(true);
      }
      if (weekMode === "month" && shift > 0) {
        body.style.transform = "";
        haptic("select");
        weekMode = "week";
        selectedWeek = NEAR_WEEKS - 1;
        return morphWeek(false);
      }
    }
    if ((far || velocity > SWIPE_VELOCITY) && target >= -WEEKS_BACK && target < NEAR_WEEKS) {
      const from = shift;
      body.style.transform = "";
      switchWeek(target, from);
      return;
    }
    body.style.transition = "transform 260ms cubic-bezier(0.22, 0.8, 0.28, 1)";
    body.style.transform = "translateX(0)";
    body.addEventListener("transitionend", () => (body.style.transition = ""), { once: true });
  };
  body.addEventListener("pointerup", finish);
  body.addEventListener("pointercancel", finish);
}

/** Месяц ↔ неделя — плавно: старый вид тает, новый вырастает на его месте. */
function morphWeek(toMonth) {
  const body = els.weekBody;
  if (!body?.animate || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return showWeek();
  body.getAnimations().forEach((a) => a.cancel());
  const out = body.animate(
    [{ opacity: 1, transform: "none" }, { opacity: 0, filter: "blur(1.6px)", transform: `scale(${toMonth ? 0.975 : 1.02})` }],
    { duration: 150, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" }
  );
  out.onfinish = () => {
    showWeek();
    out.cancel();
    body.animate(
      [
        { opacity: .18, filter:"blur(1.65px)", transform: `translate3d(0,${toMonth ? 11 : -9}px,0) scale(${toMonth ? 1.012 : 0.99})` },
        { opacity: 1, transform: "none" },
      ],
      { duration: 320, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }
    );
  };
}

function showWeek() {
  const group = activeGroup();
  if (!group) return showPicker();
  els.weekGroup.textContent = groupLabel(group);
  const parity = weekParity(data.weeks, selectedWeek);
  document.body.dataset.parity = parity || "none";
  els.weekParity.textContent =
    parity === "odd" ? t("Нечётная неделя") : parity === "even" ? t("Чётная неделя") : t("Вне семестра");
  els.weekParity.hidden = Boolean(group.planner);
  els.weekRange.textContent = `${SHORT_DATE.format(dateOfDay(1, selectedWeek))} — ${SHORT_DATE.format(dateOfDay(6, selectedWeek))}`;

  // Переключатель: две недели и месяц вперёд — кнопки понятнее листания.
  const month = el("button", weekMode === "month" ? "day active" : "day");
  month.setAttribute("aria-pressed", String(weekMode === "month"));
  month.append(
    el("span", null, t("Месяц")),
    el("span", "day-date", t("Все даты"))
  );
  month.addEventListener("click", () => {
    if (weekMode === "month") return;
    haptic("select");
    weekMode = "month";
    morphWeek(true);
  });
  els.weekSwitch.replaceChildren(
    // Прошлая неделя — чтобы отметить пропуски задним числом; отлистали
    // дальше — кнопка показывает ту неделю.
    ...[Math.min(-1, selectedWeek), 0, 1].map((week) => {
      const button = el("button", weekMode === "week" && week === selectedWeek ? "day active" : "day");
      button.setAttribute("aria-pressed", String(weekMode === "week" && week === selectedWeek));
      button.append(
        el("span", null, week === 0 ? t("Эта неделя") : week === 1 ? t("Следующая неделя") : week === -1 ? t("Прошлая") : `${-week} ${t("нед. назад")}`),
        el("span", "day-date", `${SHORT_DATE.format(dateOfDay(1, week))}`)
      );
      button.addEventListener("click", () => {
        if (weekMode === "month") {
          haptic("select");
          weekMode = "week";
          selectedWeek = week;
          return morphWeek(false);
        }
        switchWeek(week);
      });
      return button;
    }),
    month
  );

  if (weekMode === "month") {
    els.weekParity.hidden = true;
    els.weekRange.textContent = t("Месяц");
    els.weekBody.replaceChildren(renderMonth(group));
    return;
  }

  // Неделя — одной сеткой: дни столбцами, пары строками.
  els.weekBody.replaceChildren(renderWeekGrid(group));
}

/* ---------- Блокировка ---------- */

let banTimer = null;

/** Рожица с крестиками вместо глаз и высунутым языком. */
function bannedFace() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 120 120");
  svg.setAttribute("class", "banned-face");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = [
    '<g stroke="currentColor" stroke-width="7" stroke-linecap="round">',
    '<line x1="30" y1="41" x2="46" y2="57" /><line x1="46" y1="41" x2="30" y2="57" />',
    '<line x1="62" y1="41" x2="78" y2="57" /><line x1="78" y1="41" x2="62" y2="57" />',
    "</g>",
    // Рот — настоящая буква P, повёрнутая в другую сторону.
    '<text x="60" y="88" text-anchor="middle" dominant-baseline="central" fill="currentColor"',
    ' font-family="Arial, Helvetica, sans-serif" font-size="52" font-weight="700"',
    ' transform="rotate(90 60 82)">P</text>',
  ].join("");
  return svg;
}

/** Экран вместо расписания: рожица, причина и сколько осталось. */
function showBanned(ban) {
  els.picker.hidden = true;
  els.schedule.hidden = true;
  els.search.hidden = true;
  els.free.hidden = true;
  document.getElementById("banned")?.remove();

  const screen = el("section", "banned");
  screen.id = "banned";
  screen.append(bannedFace());
  screen.append(el("div", "banned-title", t("Отказано в доступе")));
  if (ban.reason) screen.append(el("div", "banned-reason", ban.reason));
  const left = el("div", "banned-left");
  screen.append(left);
  document.body.append(screen);

  const tick = () => {
    if (!ban.until) {
      left.textContent = t("Навсегда");
      return;
    }
    const ms = new Date(ban.until) - new Date();
    if (ms <= 0) return location.reload();
    const days = Math.floor(ms / 86400000);
    const pad = (n) => String(n).padStart(2, "0");
    const rest = `${pad(Math.floor(ms / 3600000) % 24)}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}`;
    left.textContent = `${t("Осталось")}: ${days ? `${days} ${t("дн.")} ` : ""}${rest}`;
  };
  tick();
  clearInterval(banTimer);
  banTimer = setInterval(tick, 1000);
}

/* ---------- Важные пары ---------- */

const plainKey = (text) => String(text || "").toLowerCase().replace(/ё/g, "е");

/**
 * Пары, которые владелец пометил как важные (/important): преподаватель по
 * фамилии или предмет целиком. Красная полоса и метка — у всех студентов.
 */
function applyImportant() {
  const list = notices.important || [];
  for (const card of els.lessons.querySelectorAll(".card")) {
    const teachers = plainKey(card.dataset.teachers);
    const subject = plainKey(card.dataset.subject);
    const hit = list.some((row) =>
      row.kind === "subject"
        ? plainKey(row.value) === subject
        : new RegExp(`(^|[^а-яa-z])${plainKey(row.value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(teachers)
    );
    card.classList.toggle("card--important", hit);
    const head = card.querySelector(".time");
    const tag = head?.querySelector(".tag--important");
    if (hit && head && !tag) head.append(el("span", "tag tag--important", t("важно")));
    if (!hit) tag?.remove();
  }
}

/* ---------- Свои важные пары ---------- */

// Студент сам помечает важные ему предметы звёздочкой. Помечается пара, на
// которой нажали, и все следующие пары этого предмета — прошлые остаются
// как были. Хранится там же, где пропуски, — у него в Telegram.
const MINE_KEY = "mine";
let mine = { subjects: {}, told: false };
let mineLoaded = false;

async function loadMine() {
  if (mineLoaded) return mine;
  try {
    const parsed = JSON.parse((await cloudGet(MINE_KEY)) || "null");
    if (parsed && typeof parsed === "object") {
      mine = { subjects: parsed.subjects || {}, told: Boolean(parsed.told) };
    }
  } catch {
    // Испорченная запись — начинаем с чистого листа.
  }
  mineLoaded = true;
  return mine;
}

/** Отмечена ли эта пара: предмет в избранном с этой даты или раньше. */
function isMine(subject, date) {
  const from = mine.subjects[subject];
  return Boolean(from) && isoDate(date) >= from;
}

/**
 * Звёздочка на незвёздной паре — предмет в избранном с этого дня и дальше.
 * На звёздной — снимается со всего предмета: так проще, чем помнить, с
 * какой даты что отмечено.
 */
function toggleMine(subject, date) {
  if (isMine(subject, date)) delete mine.subjects[subject];
  else mine.subjects[subject] = isoDate(date);
  cloudSet(MINE_KEY, JSON.stringify(mine));
}

/** Короткая подсказка снизу — сама тает через несколько секунд. */
function toast(text) {
  document.querySelector(".toast")?.remove();
  const node = el("div", "toast", text);
  document.body.append(node);
  setTimeout(() => node.classList.add("toast--out"), 4200);
  setTimeout(() => node.remove(), 4600);
}

/** Звёздочка в строке номера пары: тап — важно для меня, ещё тап — снять. */
function applyMine() {
  const date = dateOfDay(selectedDay);
  for (const card of els.lessons.querySelectorAll(".card")) {
    card.querySelector(".mine-star")?.remove();
    const subject = card.dataset.subject;
    const head = card.querySelector(".time");
    if (!subject || !head) continue;
    const on = isMine(subject, date);
    card.classList.toggle("card--mine", on);
    const star = el("button", on ? "mine-star mine-star--on" : "mine-star", on ? "★" : "☆");
    star.type = "button";
    star.setAttribute("aria-label", t("Важно для меня"));
    star.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleMine(subject, date);
      const now = isMine(subject, date);
      haptic(now ? "success" : "light");
      // Звезда переключается у всех карточек этого предмета на экране.
      applyMine();
      const fresh = [...els.lessons.querySelectorAll(".card")]
        .filter((c) => c.dataset.subject === subject)
        .map((c) => c.querySelector(".mine-star"));
      for (const node of fresh) {
        node?.animate(
          [{ transform: "scale(0.6) rotate(-30deg)" }, { transform: "scale(1.35) rotate(12deg)", offset: 0.55 }, { transform: "none" }],
          { duration: 460, easing: "cubic-bezier(0.3, 1.5, 0.5, 1)" }
        );
      }
      // Как это работает — объясняем один раз, при первой звезде.
      if (now && !mine.told) {
        mine.told = true;
        cloudSet(MINE_KEY, JSON.stringify(mine));
        toast(t("★ Отмечены эта пара и все следующие пары этого предмета. Снять — нажмите на звезду у любой из них."));
      }
    });
    head.append(star);
  }
}

/* ---------- Личные заметки к паре ---------- */

// «Принести доклад», «сдать до пятницы» — к конкретной паре конкретного
// дня. Хранятся в облаке Telegram у самого студента, как пропуски: никто
// другой их не видит, боту они не уходят. Облако берёт не больше 4096
// знаков на запись, поэтому заметки лежат по неделям.
const NOTE_MAX = 300;
const NOTE_WEEK_MAX = 3800;
const noteWeeks = new Map();

function noteWeekKey(date) {
  const monday = new Date(date);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return `notes-${isoDate(monday)}`;
}

function noteId(date, slot, subject) {
  return `${isoDate(date)}|${slot}|${subject}`;
}

async function loadNotes() {
  for (let week = 0; week < WEEKS; week++) {
    const key = noteWeekKey(dateOfDay(1, week));
    if (noteWeeks.has(key)) continue;
    let items = {};
    try {
      const parsed = JSON.parse((await cloudGet(key)) || "{}");
      if (parsed && typeof parsed === "object") items = parsed;
    } catch {
      // Испорченная запись — начинаем неделю с чистого листа.
    }
    noteWeeks.set(key, items);
  }
}

function noteOf(date, slot, subject) {
  return noteWeeks.get(noteWeekKey(date))?.[noteId(date, slot, subject)] || "";
}

/** Сохраняет или стирает заметку. false — на неделю уже не лезет. */
function saveNote(date, slot, subject, text) {
  const key = noteWeekKey(date);
  const items = { ...(noteWeeks.get(key) || {}) };
  if (text) items[noteId(date, slot, subject)] = text;
  else delete items[noteId(date, slot, subject)];
  const value = JSON.stringify(items);
  if (value.length > NOTE_WEEK_MAX) return false;
  noteWeeks.set(key, items);
  cloudSet(key, value);
  return true;
}

/** Карандаш рядом со звездой и сама заметка под парой. */
function applyNotes() {
  const date = dateOfDay(selectedDay);
  for (const card of els.lessons.querySelectorAll(".card")) {
    card.querySelector(".note-pen")?.remove();
    card.querySelector(".my-note")?.remove();
    const subject = card.dataset.subject;
    const head = card.querySelector(".time");
    if (!subject || !head) continue;
    const slot = Number(card.dataset.slot);
    const text = noteOf(date, slot, subject);
    const open = (event) => {
      event.stopPropagation();
      openNote(card);
    };
    const pen = el("button", text ? "note-pen note-pen--on" : "note-pen", "✎");
    pen.type = "button";
    pen.setAttribute("aria-label", t("Заметка"));
    pen.addEventListener("click", open);
    // Перед звездой: она прижата к правому краю, карандаш встаёт слева от неё.
    const star = head.querySelector(".mine-star");
    if (star) star.before(pen);
    else head.append(pen);
    if (!text) continue;
    // Своё имя класса: «.note» — примечание из расписания, его не трогаем.
    const line = el("button", "my-note");
    line.type = "button";
    line.append(el("span", "note-icon", "📝"), el("span", "note-text", text));
    line.addEventListener("click", open);
    (card.querySelector(".card-body") || card).append(line);
  }
}

let noteSheet = null;
let noting = null;

function openNote(card) {
  if (!noteSheet) {
    // Окно с полем ввода встаёт сразу в верхней части экрана: под ним
    // остаётся место для клавиатуры, и она ничего не двигает.
    noteSheet = el("div", "sheet-backdrop sheet-backdrop--input");
    noteSheet.hidden = true;
    const sheet = el("div", "sheet sheet--note");
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    const area = el("textarea", "note-area");
    area.rows = 4;
    area.maxLength = NOTE_MAX;
    area.placeholder = t("Принести доклад, сдать до пятницы…");
    const save = el("button", "primary note-save", t("Сохранить"));
    save.type = "button";
    const actions = el("div", "form-actions");
    const remove = el("button", "ghost note-delete", t("Удалить"));
    const cancel = el("button", "ghost", t("Отмена"));
    remove.type = cancel.type = "button";
    actions.append(remove, cancel, save);
    sheet.append(
      el("div", "group-name note-when"),
      el("h2", "note-title"),
      area,
      el("p", "note-private", t("🔒 Заметку видите только вы: она хранится в вашем Telegram.")),
      el("p", "error note-error"),
      actions
    );
    noteSheet.append(sheet);
    const submit = (text) => {
      if (!noting) return;
      if (!saveNote(noting.date, noting.slot, noting.subject, text.trim())) {
        const error = noteSheet.querySelector(".note-error");
        error.textContent = t("На эту неделю заметок уже слишком много — сократите или удалите старые.");
        error.hidden = false;
        return;
      }
      haptic(text.trim() ? "success" : "light");
      closeNote();
      applyNotes();
      if (tab === "week") showWeek();
    };
    save.addEventListener("click", () => submit(area.value));
    remove.addEventListener("click", () => submit(""));
    cancel.addEventListener("click", closeNote);
    noteSheet.addEventListener("click", (event) => {
      if (event.target === noteSheet) closeNote();
    });
    document.body.append(noteSheet);
  }
  const date = dateOfDay(selectedDay);
  noting = { date, slot: Number(card.dataset.slot), subject: card.dataset.subject };
  const label = FULL_DATE.format(date);
  const slotLabel = card.querySelector(".slot")?.textContent || "";
  noteSheet.querySelector(".note-when").textContent = `${label[0].toUpperCase()}${label.slice(1)} · ${slotLabel}`;
  noteSheet.querySelector(".note-title").textContent = tr(noting.subject);
  const existing = noteOf(date, noting.slot, noting.subject);
  const area = noteSheet.querySelector(".note-area");
  area.value = existing;
  noteSheet.querySelector(".note-delete").hidden = !existing;
  noteSheet.querySelector(".note-error").hidden = true;
  presentSheet(noteSheet, {resetScroll:true});
  haptic("light");
  area.focus({ preventScroll: true });
}

function closeNote() {
  slideSheetAway(noteSheet);
  noting = null;
  document.activeElement?.blur?.();
}

/* ---------- Свои дела ---------- */

// Тренировка, работа, кружок — то, чего нет в расписании факультета, но что
// занимает время в том же дне. Человек добавляет сам; карточка встаёт среди
// пар по своему времени. По умолчанию остаётся на устройстве. Только явное
// включение напоминания переносит выбранное дело в личный список Telegram.
const OWN_KEY = "schedule.own";
const OWN_MAX = 60;
// Что за дело: значок виден в дне, неделе и месяце — план читается с одного
// взгляда. Старые дела без типа считаются «другим».
const OWN_KINDS = [
  ["sport", "🏃", "Спорт"],
  ["work", "💼", "Работа"],
  ["club", "🎨", "Кружок"],
  ["meet", "🤝", "Встреча"],
  ["study", "📚", "Учёба"],
  ["other", "📌", "Другое"],
];

// Цвет дела — свой у каждого типа, можно выбрать другой.
const OWN_COLORS = ["#2ec27e", "#3a7bff", "#8b5cf6", "#ff9f1c", "#1fb5c9", "#ff5a5f", "#ec4899", "#8e8e93"];
const OWN_KIND_COLOR = { sport: "#2ec27e", work: "#3a7bff", club: "#8b5cf6", meet: "#ff9f1c", study: "#1fb5c9", other: "#8e8e93" };

function ownColor(event) {
  return event?.color || OWN_KIND_COLOR[event?.kind] || OWN_KIND_COLOR.other;
}

/** Дело через полночь: конец раньше начала — значит, кончается на следующий день. */
function ownOvernight(event) {
  return minutes(event.end) <= minutes(event.start);
}

function ownIcon(event) {
  return (OWN_KINDS.find(([id]) => id === event?.kind) || OWN_KINDS[OWN_KINDS.length - 1])[1];
}

let botAgenda={items:[],rev:0};
let agendaRequest=0, agendaApplied=0;
async function syncBotAgenda(change={}) {
  if(!tg?.initData)return false;
  const request=++agendaRequest;
  try {
    const res=await fetch(API_URL+"/personal/events",{method:"POST",body:JSON.stringify({initData:tg.initData,...change}),signal:requestTimeout(8000)});
    const next=await res.json();
    if(!res.ok||!next.ok||!Array.isArray(next.items)||!Number.isInteger(next.rev))return false;
    if(next.rev>botAgenda.rev||(next.rev===botAgenda.rev&&request>agendaApplied)){
      const leadChanged=botAgenda.lead!==next.lead;
      const changed=(next.items.length>0 || botAgenda.items.length>0)
        && (next.rev!==botAgenda.rev || leadChanged);
      agendaApplied=request;
      botAgenda=next;
      if(leadChanged&&owning)showOwnReminder();
      if(!change.id && changed && data && activeGroup() && !owning && (tab==="schedule"||tab==="week"))refreshOwn();
    }
    return true;
  }catch{return false;}
}
function ownEvents() {
  const synced=new Set(botAgenda.items.map(e=>e.id));
  return localOwnEvents().filter(e=>!synced.has("bot-app-"+e.id)).concat(botAgenda.items);
}
function ownLeadLabel(n) {
  return dashboardCopy("За "+n+" мин",n+" min before","提前 "+n+" 分钟",n+"분 전");
}
function ownLead(event) {
  return String(event.id).startsWith("bot-") && botAgenda.lead && (event.remind??botAgenda.lead);
}
function showOwnReminder(reset=false) {
  if(!ownSheet||!owning)return;
  const select=ownSheet.querySelector(".own-remind");
  const row=select.closest(".own-alert");
  const note=ownSheet.querySelector(".note-private");
  const fromBot=String(owning.id).startsWith("bot-");
  const pilot=Number.isInteger(botAgenda.lead);
  const muted=pilot&&botAgenda.lead===0;
  row.hidden=!pilot;
  select.disabled=muted;
  const base=select.querySelector('[value="default"]');
  base.hidden=!fromBot||owning.event?.remind!=null;
  base.textContent=ownLeadLabel(botAgenda.lead);
  if(reset||!select.value)select.value=fromBot?String(owning.event?.remind??"default"):"0";
  if(muted)select.value="0";
  const syncing=pilot&&!muted&&select.value!=="0";
  row.classList.toggle("own-alert--on",syncing);
  ownSheet.querySelector(".own-weekly").hidden=fromBot&&!pilot;
  if(muted){
    note.textContent=dashboardCopy("Напоминания о делах выключены в боте. Включите их через /reminders.",
      "Task alerts are off. Enable them in the bot with /reminders.",
      "任务提醒已关闭。发送 /reminders 即可在机器人中开启。","알림이 꺼져 있어요. 봇에서 /reminders 로 켜세요.");
  }else if(fromBot || syncing){
    note.textContent=dashboardCopy(
      "Дело сохранится в боте. Только вы увидите его в личном чате и расписании.",
      "This event will be saved in the bot. Only you can see it in your private chat and schedule.",
      "该事项将保存到机器人中。只有你能在私聊和日程中查看。","일정은 봇에 저장되며 개인 채팅과 시간표에서 나만 볼 수 있어요.");
  }else{
    note.textContent=dashboardCopy("Дело останется на этом устройстве. Бот не будет о нём напоминать.",
      "Saved on this device only. The bot won't send a reminder.",
      "只保存在此设备上，机器人不会发送提醒。","이 기기에만 저장돼요. 봇 알림은 전송되지 않아요.");
  }
  if(fromBot&&owning.event?.weekly)note.textContent+=" "+dashboardCopy("Изменения касаются всех повторов.",
    "Changes apply to all occurrences.","更改适用于所有重复事项。","모든 반복 일정에 적용돼요.");
}
function localOwnEvents() {
  try {
    const list = JSON.parse(localStorage.getItem(OWN_KEY) || "[]");
    return Array.isArray(list) ? list.filter((e) => e && e.title && e.start && e.end) : [];
  } catch {
    return [];
  }
}

function saveOwnEvents(list) {
  list=list.filter(e=>!String(e.id).startsWith("bot-"));
  try {
    localStorage.setItem(OWN_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

/** Свои дела на дату: разовые — по числу, еженедельные — по дню недели. */
function ownEventsOn(date) {
  const iso = isoDate(date);
  const day = date.getDay() || 7;
  return ownEvents()
    .filter((e) => e.weekly
      ? iso >= e.date && new Date(e.date).getUTCDay() === date.getDay()
      : e.date ? e.date === iso : e.day === day)
    .sort((a, b) => minutes(a.start) - minutes(b.start));
}

let ownJustSaved = null;

function renderOwnCard(event) {
  // Не кнопка, а блок с ролью кнопки: внутри своя кнопка — корзина.
  const card = el("div", "own-card");
  // Только что сохранённое дело встаёт на место с лёгким «прыжком».
  if (event.id === ownJustSaved) {
    card.classList.add("own-card--new");
    ownJustSaved = null;
  }
  card.setAttribute("role", "button");
  card.tabIndex = 0;
  card.dataset.start = event.start;
  card.dataset.end = event.end;
  card.dataset.ownId = event.id;
  card.style.setProperty("--own-c", ownColor(event));
  const when = el("div", "card-when");
  const endLabel = el("span", "card-end", event.end);
  if (ownOvernight(event)) endLabel.append(el("sup", "own-next-day", "+1"));
  when.append(el("span", "card-start", event.start), el("span", "card-line"), endLabel);
  const body = el("div", "own-body");
  const head = el("div", "own-head");
  head.append(el("span", "own-tag", `${ownIcon(event)} ${t("своё")}`));
  if (!event.date || event.weekly) head.append(el("span", "own-repeat", t("каждую неделю")));
  const lead=ownLead(event);
  if(lead){
    const badge=el("span","own-alarm-chip");
    badge.title=dashboardCopy("Напоминание в Telegram","Telegram reminder","Telegram 提醒","텔레그램 알림");
    badge.innerHTML='<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 9a7 7 0 0 1 14 0c0 5 2 6 2 8H3c0-2 2-3 2-8m4 11a4 4 0 0 0 6 0"/></svg>';
    badge.append(document.createTextNode(ownLeadLabel(lead)));
    head.append(badge);
  }
  body.append(head, el("div", "subject", event.title));
  if (event.place) body.append(el("div", "own-place", event.place));
  // Корзина в углу. Первое нажатие только спрашивает: дело может быть
  // еженедельным, и случайный тап стёр бы его со всех недель разом.
  const bin = el("button", "own-bin");
  bin.type = "button";
  bin.setAttribute("aria-label", t("Удалить"));
  bin.innerHTML =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';
  const ask = el("span", "own-bin-ask", t("Удалить?"));
  bin.append(ask);
  let armed = 0;
  bin.addEventListener("click", async (click) => {
    click.stopPropagation();
    if (!bin.classList.contains("own-bin--ask")) {
      bin.classList.add("own-bin--ask");
      haptic("light");
      clearTimeout(armed);
      armed = setTimeout(() => bin.classList.remove("own-bin--ask"), 3000);
      return;
    }
    clearTimeout(armed);
    if(String(event.id).startsWith("bot-")){
      if(!await syncBotAgenda({id:event.id,rev:botAgenda.rev,remove:true})){
        await syncBotAgenda(); return window.alert(t("Не получилось сохранить. Попробуйте ещё раз."));
      }
    }else saveOwnEvents(ownEvents().filter((e) => e.id !== event.id));
    haptic("success");
    refreshOwn();
  });
  card.append(when, body, bin);
  card.addEventListener("click", () => openOwn(event));
  card.addEventListener("keydown", (key) => {
    if (key.target === card && (key.key === "Enter" || key.key === " ")) {
      key.preventDefault();
      openOwn(event);
    }
  });
  return card;
}

/** Лента дня 7:00–24:00 с отрезками своих дел — нажатие ведёт к делу. */
function renderOwnStrip(date) {
  const FROM = 7 * 60;
  const TO = 24 * 60;
  const box = el("div", "own-strip");
  const events = ownEventsOn(date);
  box.append(el("div", "own-strip-title", prefs.planner ? t("Ваш день · дел: {n}", { n: events.length }) : t("Пар нет · своих дел: {n}", { n: events.length })));
  const bar = el("div", "own-strip-bar");
  for (const event of events) {
    const a = Math.max(FROM, minutes(event.start));
    const b = ownOvernight(event) ? TO : Math.min(TO, minutes(event.end));
    if (b <= a) continue;
    const seg = el("button", "own-strip-seg");
    seg.type = "button";
    seg.dataset.ownId = event.id;
    seg.style.left = `${((a - FROM) / (TO - FROM)) * 100}%`;
    seg.style.width = `${Math.max(2, ((b - a) / (TO - FROM)) * 100)}%`;
    seg.style.setProperty("--own-c", ownColor(event));
    seg.setAttribute("aria-label", `${event.title}, ${event.start}`);
    seg.addEventListener("click", () => {
      haptic("light");
      els.lessons.querySelector(`.own-card[data-own-id="${event.id}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    bar.append(seg);
  }
  // Сейчас — вертикальная черта, если смотрим сегодняшний день.
  if (isoDate(date) === isoDate(new Date())) {
    const now = new Date();
    const m = now.getHours() * 60 + now.getMinutes();
    if (m >= FROM && m <= TO) {
      const mark = el("i", "own-strip-now");
      mark.style.left = `${((m - FROM) / (TO - FROM)) * 100}%`;
      bar.append(mark);
    }
  }
  const scale = el("div", "own-strip-scale");
  for (const h of [7, 10, 13, 16, 19, 22]) {
    const tick = el("span", null, `${h}:00`);
    tick.style.left = `${((h * 60 - FROM) / (TO - FROM)) * 100}%`;
    scale.append(tick);
  }
  box.append(bar, scale);
  return box;
}

function renderOwnAdd() {
  const button = el("button", "own-add");
  button.type = "button";
  const text = el("span", "own-add-text");
  text.append(el("span", "own-add-title", t("Своё дело")), el("span", "own-add-hint", t("Тренировка, работа, кружок…")));
  button.append(el("span", "own-add-plus", "+"), text);
  button.addEventListener("click", () => openOwn(null));
  return button;
}

/* Плашка «Вы староста?» — ведёт в бот, где заявка уходит владельцу на
   подтверждение. Её не видят преподаватели, уже назначенные старосты и те,
   кто закрыл её крестиком. */
const STAROSTA_ASK_KEY = "schedule.starostaAskOff";

function starostaAskHidden() {
  try {
    return localStorage.getItem(STAROSTA_ASK_KEY) === "1";
  } catch {
    return false;
  }
}

function renderStarostaAsk() {
  if (prefs.teacher || prefs.planner || notices.canEdit || !activeGroup() || starostaAskHidden()) return null;
  const card = el("div", "starosta-ask");
  const open = el("button", "starosta-ask-main");
  open.type = "button";
  const text = el("span", "starosta-ask-text");
  text.append(
    el("span", "starosta-ask-title", t("Вы староста?")),
    el("span", "starosta-ask-hint", t("Напишите нам — выдадим права: домашка и объявления для группы"))
  );
  open.append(el("span", "starosta-ask-icon", "🎓"), text);
  open.addEventListener("click", () => {
    haptic("light");
    // Плашку часто задевают случайно, листая день, — переспрашиваем.
    const group = activeGroup();
    const question = t("Вы староста группы {g}? Откроем бота, чтобы запросить права старосты.", { g: group?.title || "" });
    const go = () => {
      const link = `${BOT_LINK}?start=starosta`;
      if (tg?.openTelegramLink) tg.openTelegramLink(link);
      else window.open(link, "_blank", "noopener");
    };
    if (tg?.showConfirm && tg.isVersionAtLeast?.("6.2")) {
      tg.showConfirm(question, (ok) => {
        if (ok) go();
      });
    } else if (window.confirm(question)) {
      go();
    }
  });
  const close = el("button", "starosta-ask-close", "×");
  close.type = "button";
  close.setAttribute("aria-label", t("Скрыть"));
  close.addEventListener("click", () => {
    haptic("light");
    try {
      localStorage.setItem(STAROSTA_ASK_KEY, "1");
    } catch {
      // Без хранилища плашка вернётся после перезапуска — не беда.
    }
    card.remove();
  });
  card.append(open, close);
  return card;
}

/** Ставит свои дела между карточками пар — по времени начала. */
function placeOwn(nodes, date) {
  for (const event of ownEventsOn(date)) {
    const card = renderOwnCard(event);
    const at = nodes.findIndex(
      (node) => node.dataset?.start && minutes(node.dataset.start) > minutes(event.start)
    );
    if (at < 0) nodes.push(card);
    else nodes.splice(at, 0, card);
  }
}

/** Свои дела в неделе: строка с точкой вместо номера пары. */
function appendOwnRows(column, date, day) {
  for (const event of ownEventsOn(date)) {
    const row = el("button", "week-row week-row--own");
    row.type = "button";
    row.append(el("span", "week-slot", ownIcon(event)), el("span", "week-subject", event.title), el("span", "week-time", event.start));
    row.addEventListener("click", () => {
      selectedDay = day;
      openTab("schedule");
    });
    column.append(row);
  }
}

let ownSheet = null;
let owning = null;

/**
 * Когда начать новое дело: сегодня — со следующего получаса, но не
 * раньше конца пар; в другой день — после пар или в 19:00. Длится час.
 */
function ownDefaultTime(date) {
  const clock = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const group = activeGroup();
  let start = 19 * 60;
  if (group && !group.planner) {
    const bells = new Map(data.bells.map((b) => [b.n, b]));
    const day = date.getDay() || 7;
    const week = Math.round((mondayOf(date) - weekStart) / (7 * 86400000));
    const ends = ownLessonsForDay(group, day, week).map((l) => timesOf(l, bells)?.end).filter(Boolean).map(minutes);
    if (ends.length) start = Math.ceil((Math.max(...ends) + 15) / 30) * 30;
  }
  if (isoDate(date) === isoDate(new Date())) {
    const now = new Date();
    start = Math.max(start, Math.ceil((now.getHours() * 60 + now.getMinutes() + 15) / 30) * 30);
  }
  start = Math.min(start, 22 * 60 + 30);
  return [clock(start), clock(Math.min(start + 60, 23 * 60 + 59))];
}

function openOwn(event, forDate = null, interval = null) {
  if (!ownSheet) {
    ownSheet = el("div", "sheet-backdrop sheet-backdrop--input");
    ownSheet.hidden = true;
    const sheet = el("div", "sheet sheet--own");
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    // Выйти без сохранения — крестиком в углу, как в остальных окнах.
    const quit = el("button", "sheet-x own-x", "×");
    quit.type = "button";
    quit.setAttribute("aria-label", t("Закрыть"));
    quit.addEventListener("click", () => closeOwn());
    sheet.append(quit);
    const title = el("input", "own-title");
    title.type = "text";
    title.maxLength = 60;
    title.placeholder = t("Тренировка, работа, кружок…");
    const start = el("input", "own-start");
    const end = el("input", "own-end");
    start.type = end.type = "time";
    // Начало и конец — одной плашкой: два времени крупно, между ними
    // сколько это длится. Нажатие в любую половину открывает выбор времени.
    const times = el("div", "own-times");
    const from = el("label", "own-field");
    from.append(el("span", "own-field-name", t("Начало")), start);
    const to = el("label", "own-field");
    to.append(el("span", "own-field-name", t("Конец")), end);
    const length = el("span", "own-length");
    times.append(from, length, to);
    const measure = () => {
      // Конец раньше начала — дело идёт через полночь (21:00 → 03:58).
      let span = start.value && end.value ? minutes(end.value) - minutes(start.value) : 0;
      if (start.value && end.value && span < 0) span += 24 * 60;
      times.classList.toggle("own-times--bad", span <= 0);
      if (span <= 0) return (length.textContent = "→");
      const hours = Math.floor(span / 60);
      const rest = span % 60;
      length.textContent = [hours ? t("{n} ч", { n: hours }) : "", rest ? t("{n} мин", { n: rest }) : ""].filter(Boolean).join(" ");
      // Кончается на следующий день — говорим прямо.
      const overnight = minutes(end.value) <= minutes(start.value);
      times.classList.toggle("own-times--overnight", overnight);
      to.dataset.next = overnight ? t("завтра") : "";
    };
    start.addEventListener("input", measure);
    end.addEventListener("input", measure);
    times.measure = measure;
    // Длительность одной кнопкой: так быстрее, чем крутить второе время.
    const spans = el("div", "own-spans");
    for (const span of [30, 60, 90, 120, 180]) {
      const chip = el("button", "chip own-span", span < 60 ? t("{n} мин", { n: span }) : t("{n} ч", { n: span / 60 }));
      chip.type = "button";
      chip.addEventListener("click", () => {
        if (!start.value) return;
        haptic("select");
        // Через полночь — переносим на следующий день, а не упираемся в 23:59.
        const m = (minutes(start.value) + span) % (24 * 60);
        end.value = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
        measure();
      });
      spans.append(chip);
    }
    times.spans = spans;
    for (const field of [start, end]) {
      // На телефоне выбор времени открывается сам; на компьютере — по нажатию.
      field.addEventListener("click", () => {
        try {
          field.showPicker?.();
        } catch {
          // Не умеет или уже открыт.
        }
      });
    }
    const kinds = el("div", "own-kinds");
    for (const [id, icon, name] of OWN_KINDS) {
      const chip = el("button", "chip own-kind");
      chip.type = "button";
      chip.dataset.kind = id;
      chip.append(el("span", "own-kind-icon", icon), el("span", null, t(name)));
      chip.addEventListener("click", () => {
        haptic("select");
        for (const other of kinds.children) other.classList.toggle("chip--on", other === chip);
      });
      kinds.append(chip);
    }
    const colors = el("div", "own-colors");
    for (const color of OWN_COLORS) {
      const dot = el("button", "own-color");
      dot.type = "button";
      dot.dataset.color = color;
      dot.style.setProperty("--own-c", color);
      dot.setAttribute("aria-label", t("Цвет"));
      dot.addEventListener("click", () => {
        haptic("select");
        for (const other of colors.children) other.classList.toggle("own-color--on", other === dot);
      });
      colors.append(dot);
    }
    // Тип меняет цвет по умолчанию, пока цвет не выбрали руками.
    kinds.addEventListener("click", (click) => {
      const kind = click.target.closest(".own-kind")?.dataset.kind;
      if (!kind || colors.dataset.picked) return;
      for (const dot of colors.children) dot.classList.toggle("own-color--on", dot.dataset.color === OWN_KIND_COLOR[kind]);
    });
    colors.addEventListener("click", () => (colors.dataset.picked = "1"));
    title.setAttribute("aria-label", title.placeholder);
    const place = el("input", "own-where");
    place.type = "text";
    place.maxLength = 60;
    place.placeholder = t("Где (необязательно)");
    place.setAttribute("aria-label",place.placeholder);
    const weekly = el("label", "check own-weekly");
    const box = el("input", "own-weekly-box");
    box.type = "checkbox";
    weekly.append(box, el("span", "", t("Каждую неделю в этот день")));
    const alertRow=el("label","own-alert");
    alertRow.hidden=true;
    const reminder=el("select","own-remind");
    reminder.setAttribute("aria-describedby","own-privacy");
    for(const n of [0,"default",5,10,15,30,60]){
      const option=el("option","",n==="default"?"":n?ownLeadLabel(n):dashboardCopy("Выкл.","Off","关闭","끄기"));
      option.value=String(n);
      reminder.append(option);
    }
    const alertTitle=dashboardCopy("Напомнить в Telegram","Telegram reminder","Telegram 提醒","텔레그램 알림");
    alertRow.append(el("span","own-alert-title",alertTitle),reminder);
    reminder.addEventListener("change",()=>{showOwnReminder();haptic("light")});
    const privacy=el("p","note-private");
    privacy.id="own-privacy";
    privacy.setAttribute("aria-live","polite");
    const save = el("button", "primary own-save", t("Сохранить"));
    save.type = "button";
    const actions = el("div", "form-actions");
    const remove = el("button", "ghost own-delete", t("Удалить"));
    const cancel = el("button", "ghost", t("Отмена"));
    remove.type = cancel.type = "button";
    actions.append(remove, cancel, save);
    sheet.append(
      el("div", "group-name own-when"),
      el("h2", "own-heading"),
      title,
      kinds,
      colors,
      times,
      times.spans,
      place,
      weekly,
      alertRow,
      el("p", "error own-error"),
      actions,
      // Пояснение — в самом низу: кнопки должны быть видны без прокрутки.
      privacy
    );
    ownSheet.append(sheet);
    sheet.addEventListener("input",()=>sheet.querySelector(".own-error").hidden=true);
    const fail = (text) => {
      const error = ownSheet.querySelector(".own-error");
      error.textContent = text;
      error.hidden = false;
    };
    save.addEventListener("click", async () => {
      if (!owning) return;
      const name = title.value.trim();
      if (!name) { title.focus(); return fail(t("Напишите, что это за дело.")); }
      if (!start.value || !end.value || start.value === end.value) {
        return fail(t("Укажите, когда дело начинается и когда заканчивается."));
      }
      const list = ownEvents().filter((e) => e.id !== owning.id);
      if (list.length >= OWN_MAX) return fail(t("Своих дел уже слишком много — удалите ненужные."));
      const kind = kinds.querySelector(".chip--on")?.dataset.kind || "other";
      const color = colors.querySelector(".own-color--on")?.dataset.color || OWN_KIND_COLOR[kind];
      const entry = { id: owning.id, title: name, kind, color, start: start.value, end: end.value, place: place.value.trim() };
      const editing=owning;
      const fromBot=String(entry.id).startsWith("bot-");
      const add=!fromBot && !alertRow.hidden && !reminder.disabled && Number(reminder.value)>0;
      if(add||fromBot){
        if(editing.saving)return;
        entry.date=isoDate(editing.date);
        if(!alertRow.hidden){
          entry.weekly=box.checked;
          if(box.checked&&editing.event?.weekly)entry.date=editing.event.date;
          if(!reminder.disabled&&reminder.value!=="default")entry.remind=Number(reminder.value);
        }
        if(add)entry.id="bot-app-"+editing.id;
        if(!await applyBotChange(editing,{id:entry.id,rev:editing.rev,entry,add}))return;
        if(add)saveOwnEvents(localOwnEvents().filter(e=>e.id!==editing.id));
        if(owning!==editing){if(!owning&&["week","schedule"].includes(tab))refreshOwn();return;}
      }else{
        if(box.checked)entry.day=editing.date.getDay()||7;
        else entry.date=isoDate(editing.date);
        if(!saveOwnEvents([...list, entry]))return fail(t("Не получилось сохранить: в телефоне нет места для данных."));
      }
      haptic("success");
      ownJustSaved = entry.id;
      closeOwn();
      refreshOwn();
      revealOwn(entry.id);
    });
    async function applyBotChange(editing,change){
      editing.saving=true;
      save.disabled=remove.disabled=true;
      const ok=await syncBotAgenda(change);
      if(!ok)await syncBotAgenda();
      editing.saving=false;
      if(owning===editing){
        save.disabled=remove.disabled=false;
        if(!ok)fail(editing.rev!==botAgenda.rev
          ? dashboardCopy("Список изменился. Откройте дело заново.","The list changed. Reopen this event.","列表有更新，请重新打开此事项。","목록이 변경됐어요. 일정을 다시 여세요.")
          : t("Не получилось сохранить. Попробуйте ещё раз."));
      }
      return ok;
    }
    remove.addEventListener("click", async () => {
      if (!owning || owning.saving) return;
      const editing=owning;
      if(String(editing.id).startsWith("bot-")){
        if(!await applyBotChange(editing,{id:editing.id,rev:editing.rev,remove:true}))return;
        if(owning!==editing){if(!owning&&["week","schedule"].includes(tab))refreshOwn();return;}
      }else if(!saveOwnEvents(localOwnEvents().filter((e) => e.id !== editing.id)))return fail(t("Не получилось сохранить. Попробуйте ещё раз."));
      haptic("light");
      closeOwn();
      refreshOwn();
    });
    cancel.addEventListener("click", closeOwn);
    ownSheet.addEventListener("click", (click) => {
      if (click.target === ownSheet) closeOwn();
    });
    document.body.append(ownSheet);
  }
  const date = forDate || dateOfDay(selectedDay);
  owning = { rev:botAgenda.rev, event, id: event?.id || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, date };
  const kind = event?.kind || "other";
  for (const chip of ownSheet.querySelectorAll(".own-kind")) chip.classList.toggle("chip--on", chip.dataset.kind === kind);
  const colorBox = ownSheet.querySelector(".own-colors");
  if (event?.color) colorBox.dataset.picked = "1";
  else delete colorBox.dataset.picked;
  for (const dot of colorBox.children) dot.classList.toggle("own-color--on", dot.dataset.color === ownColor(event || { kind }));
  const label = FULL_DATE.format(date);
  ownSheet.querySelector(".own-when").textContent = label[0].toUpperCase() + label.slice(1);
  ownSheet.querySelector(".own-heading").textContent = event ? t("Своё дело") : dashboardCopy("Новое дело","New event","新日程","새 일정");
  ownSheet.querySelector(".own-title").value = event?.title || "";
  const [startDefault, endDefault] = event ? [event.start, event.end] : interval || ownDefaultTime(date);
  ownSheet.querySelector(".own-start").value = startDefault;
  ownSheet.querySelector(".own-end").value = endDefault;
  ownSheet.querySelector(".own-where").value = event?.place || "";
  ownSheet.querySelector(".own-times").measure();
  ownSheet.querySelector(".own-weekly-box").checked = event ? (!event.date || event.weekly===true) : !forDate;
  showOwnReminder(true);
  ownSheet.querySelectorAll(".form-actions button").forEach(button=>button.disabled=false);
  ownSheet.querySelector(".own-delete").hidden = !event;
  ownSheet.querySelector(".own-error").hidden = true;
  presentSheet(ownSheet, {resetScroll:true});
  haptic("light");
  // На телефоне сначала видны дата, повтор и кнопка сохранения.
  if (!event && matchMedia("(pointer: fine)").matches) ownSheet.querySelector(".own-title").focus({ preventScroll: true });
}

function closeOwn() {
  slideSheetAway(ownSheet);
  owning = null;
  document.activeElement?.blur?.();
}

/** Подводим экран к только что сохранённому делу и подсвечиваем его. */
function revealOwn(id) {
  setTimeout(() => {
    const card = els.lessons?.querySelector(`.own-card[data-own-id="${id}"]`);
    if (!card || els.schedule.hidden) return;
    card.scrollIntoView({ behavior: "smooth", block: "center" });
    card.classList.add("own-card--flash");
    setTimeout(() => card.classList.remove("own-card--flash"), 1600);
    els.lessons.querySelector(`.own-strip-seg[data-own-id="${id}"]`)?.classList.add("own-strip-seg--new");
  }, 120);
}

function refreshOwn() {
  if (tab === "week") showWeek();
  else showSchedule();
}

/* ---------- Мой семестр ---------- */

/**
 * Все пары семестра по своему расписанию: с подгруппами, языками и
 * военной кафедрой, как в настройках. Отмены и замены прошлых недель
 * приложение не знает, поэтому счёт — по расписанию, а не по журналу.
 */
function semesterLessons() {
  const group = activeGroup();
  const weeks = data.weeks || [];
  const out = [];
  if (!group || !weeks.length) return out;
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const todayIso = isoDate(now);
  const bells = new Map(data.bells.map((b) => [b.n, b]));
  // Index once per opening. Preferences, group changes and absence marks stay live.
  const days = Array.from({length:7}, () => []);
  for (const row of group.teacher ? rowsForTeacher(group.teacher) : lessonsOf(group.id)) {
    if (Number.isInteger(row.day) && days[row.day] &&
        (group.teacher || matchesPrefs(row))) days[row.day].push(row);
  }
  const cursor = new Date(`${weeks[0].from}T00:00:00`);
  const last = weeks.at(-1).to;
  for (; isoDate(cursor) <= last; cursor.setDate(cursor.getDate() + 1)) {
    const weekday = cursor.getDay();
    if (!weekday || !days[weekday].length) continue;
    const iso = isoDate(cursor);
    const parity = parityOfDate(cursor);
    const list = group.teacher
      ? teacherLessons(group.teacher, parity, weekday, iso, days[weekday])
      : days[weekday].filter(l => onDate(l, parity, iso));
    // Параллельные записи одной пары (подгруппы) — одна пара.
    const seen = new Set();
    for (const lesson of list) {
      const id = `${lesson.slot}|${lesson.subject}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const time = timesOf(lesson, bells);
      const done = iso < todayIso || (iso === todayIso && time && minutes(time.end) <= nowMinutes);
      out.push({ iso, weekday, slot: lesson.slot, subject: lesson.subject, note: lesson.note, teacher: lesson.teacher, type: lesson.type || "", done: Boolean(done) });
    }
  }
  return out;
}

function semesterStats() {
  const lessons = semesterLessons();
  // Две пары в одно время (дисциплины по выбору, если не выбрано) — один поход.
  const slots = new Map();
  for (const l of lessons) slots.set(`${l.iso}|${l.slot}`, l);
  const all = [...slots.values()];
  const done = all.filter((l) => l.done).length;
  // Пропуски из «Пропусков»: прошедшие отмеченные пары (отработанные — отдельно).
  const missedOf = (l) => {
    const mark = `${l.iso.slice(5).replace("-", "")}-${l.slot}`;
    if (!l.done || !(absences.marks?.[l.subject] || []).includes(mark)) return 0;
    return (absences.worked?.[l.subject] || []).includes(mark) ? 2 : 1;
  };
  let missed = 0;
  let worked = 0;
  for (const l of all) {
    const m = missedOf(l);
    if (m === 1) missed += 1;
    if (m === 2) worked += 1;
  }
  const bySubject = new Map();
  for (const l of lessons) {
    const name = shownSubject(l);
    const item = bySubject.get(name) || { subject: name, total: 0, done: 0, missed: 0 };
    item.total += 1;
    if (l.done) item.done += 1;
    if (missedOf(l)) item.missed += 1;
    bySubject.set(name, item);
  }
  const days = new Map();
  for (const l of all) {
    const day = days.get(l.iso) || { weekday: l.weekday, count: 0, first: 99, done: true };
    day.count += 1;
    day.first = Math.min(day.first, l.slot);
    day.done = day.done && l.done;
    days.set(l.iso, day);
  }
  const dayList = [...days.values()];
  const load = new Map();
  for (const day of dayList) {
    const item = load.get(day.weekday) || { sum: 0, n: 0 };
    item.sum += day.count;
    item.n += 1;
    load.set(day.weekday, item);
  }
  const heavy = [...load].map(([weekday, v]) => ({ weekday, avg: v.sum / v.n })).sort((a, b) => b.avg - a.avg)[0];
  return {
    total: all.length,
    done,
    missed,
    worked,
    subjects: [...bySubject.values()].sort((a, b) => b.total - a.total),
    daysLeft: dayList.filter((d) => !d.done).length,
    earlyLeft: dayList.filter((d) => !d.done && d.first === 1).length,
    lectures: all.filter((l) => l.type === "лекция").length,
    heavy,
  };
}

let semesterSheet = null;

function openSemester() {
  if (!data || !activeGroup()) return;
  if (!semesterSheet) {
    semesterSheet = el("div", "sheet-backdrop");
    semesterSheet.hidden = true;
    const sheet = el("div", "sheet sheet--abs sheet--semester");
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    const top = el("div", "sheet-top");
    const head = el("div");
    head.append(el("h2", "", t("Мой семестр")), el("div", "sem-note"));
    const close = el("button", "icon", "×");
    close.type = "button";
    close.setAttribute("aria-label", t("Закрыть"));
    close.addEventListener("click", closeSemester);
    top.append(head, close);
    sheet.append(top, el("div", "sem-body"));
    semesterSheet.append(sheet);
    semesterSheet.addEventListener("click", (event) => {
      if (event.target === semesterSheet) closeSemester();
    });
    document.body.append(semesterSheet);
  }
  renderSemester();
  presentSheet(semesterSheet, {resetScroll:true});
}

function closeSemester() {
  const sheet = semesterSheet;
  if (!sheet || sheet.hidden || sheet.classList.contains("sheet-backdrop--out")) return;
  haptic("light");
  slideSheetAway(sheet);
}

/** Полоса: пройденное — цветом темы, пропущенное — красным поверх, в конце пройденного. */
function semBar(done, total, missed = 0) {
  const bar = el("span", "sem-bar");
  const fill = el("span", "sem-bar-fill");
  fill.style.setProperty("--p", total ? (done - missed) / total : 0);
  bar.append(fill);
  if (missed) {
    const miss = el("span", "sem-bar-miss");
    miss.style.setProperty("--p", total ? missed / total : 0);
    bar.append(miss);
  }
  return bar;
}

function renderSemester() {
  const stats = semesterStats();
  const body = semesterSheet.querySelector(".sem-body");
  semesterSheet.querySelector(".sem-note").textContent = t("По вашему расписанию, без учёта отмен");
  if (!stats.total) {
    body.replaceChildren(el("p", "empty", t("Пар в этом семестре нет")));
    return;
  }
  const percent = Math.round((stats.done / stats.total) * 100);
  const hero = el("div", "sem-hero");
  hero.append(
    el("div", "sem-percent", `${percent}%`),
    el("div", "sem-hero-text", stats.missed ? t("семестра позади · красным — пропуски") : t("семестра позади")),
    semBar(stats.done, stats.total, stats.missed)
  );

  const tile = (value, label) => {
    const node = el("div", "sem-tile");
    node.append(el("b", "", String(value)), el("span", "", label));
    return node;
  };
  const hours = (n) => Math.round(n * 1.5);
  const tiles = el("div", "sem-tiles");
  tiles.append(
    tile(stats.done, t("пар позади")),
    tile(stats.total - stats.done, t("пар впереди")),
    tile(hours(stats.done), t("часов на парах")),
    tile(stats.daysLeft, t("учебных дней осталось")),
    tile(stats.missed, stats.worked ? t("пар пропущено · ещё {n} отработано", { n: stats.worked }) : t("пар пропущено")),
    tile(stats.done ? `${Math.round(((stats.done - stats.missed) / stats.done) * 100)}%` : "—", t("посещаемость"))
  );
  tiles.lastElementChild.previousElementSibling.classList.add("sem-tile--miss");

  const facts = el("div", "sem-facts");
  const fact = (icon, text) => {
    const node = el("div", "sem-fact");
    node.append(el("span", "sem-fact-icon", icon), el("span", "", text));
    return node;
  };
  if (stats.heavy) {
    facts.append(
      fact("🏋️", t("Самый тяжёлый день — {day}, в среднем пар: {n}", { day: new Intl.DateTimeFormat(LOCALE, { weekday: "long" }).format(new Date(2024, 0, stats.heavy.weekday)), n: stats.heavy.avg.toFixed(1).replace(".", ",") }))
    );
  }
  facts.append(fact("⏰", t("Подъёмов к первой паре осталось: {n}", { n: stats.earlyLeft })));
  facts.append(fact("🎓", t("Лекций {a}, семинаров и практик {b}", { a: stats.lectures, b: stats.total - stats.lectures })));

  const list = el("div", "sem-list");
  for (const item of stats.subjects) {
    const row = el("div", "sem-row");
    const headRow = el("div", "sem-row-head");
    const count = el("span", "sem-row-count", `${item.done} / ${item.total}`);
    if (item.missed) count.prepend(el("span", "sem-row-miss", t("−{n}", { n: item.missed })));
    headRow.append(el("span", "sem-row-name", tr(item.subject)), count);
    row.append(headRow, semBar(item.done, item.total, item.missed));
    list.append(row);
  }
  body.replaceChildren(hero, tiles, facts, el("h3", "sem-title", t("По предметам")), list);
}

/* ---------- Пропуски ---------- */

// Свой счётчик у каждого студента, в облаке Telegram: переживает смену
// телефона, и никто, кроме самого человека, его не видит. Вне Telegram —
// в памяти браузера. Отмечать можно любую пару — лекции тоже.
const ABS_KEY = "absences";
// Учёт пропусков включён всем по умолчанию: кнопка «пропустил?» под каждой
// прошедшей парой. Кто сам нажал «Перестать считать» — у того выключен.
let absences = { on: true, marks: {}, limits: {}, rules: {}, worked: {} };
let absLoaded = false;
// Строки с раскрытыми датами — чтобы после отметки список не схлопывался.
const openRows = new Set();

function cloudGet(key) {
  return new Promise((resolve) => {
    const cloud = tg?.CloudStorage;
    if (cloud?.getItem) {
      try {
        cloud.getItem(key, (error, value) => resolve(error ? null : value || null));
        return;
      } catch {
        // Старый клиент — падаем на память браузера.
      }
    }
    try {
      resolve(localStorage.getItem(`schedule.${key}`));
    } catch {
      resolve(null);
    }
  });
}

function cloudSet(key, value) {
  try {
    localStorage.setItem(`schedule.${key}`, value);
  } catch {
    // Приватный режим — останется только облако.
  }
  try {
    tg?.CloudStorage?.setItem?.(key, value, () => {});
  } catch {
    // Облака нет — хватит и памяти браузера.
  }
}

async function loadAbsences() {
  if (absLoaded) return absences;
  const raw = await cloudGet(ABS_KEY);
  try {
    const parsed = JSON.parse(raw || "null");
    if (parsed && typeof parsed === "object") {
      absences = { on: parsed.on !== false, marks: parsed.marks || {}, limits: parsed.limits || {}, rules: parsed.rules || {}, worked: parsed.worked || {} };
    }
  } catch {
    // Испорченная запись — начинаем с чистого листа.
  }
  absLoaded = true;
  return absences;
}

function saveAbsences() {
  // Облако Telegram держит до 4 КБ на ключ — хранить даты коротко:
  // «0928-3» — 28 сентября, третья пара.
  for (const [subject, list] of Object.entries(absences.rules || {})) if (!list?.length) delete absences.rules[subject];
  for (const [subject, list] of Object.entries(absences.worked || {})) if (!list?.length) delete absences.worked[subject];
  cloudSet(ABS_KEY, JSON.stringify(absences));
}

const absMark = (date, slot) => `${isoDate(date).slice(5).replace("-", "")}-${slot}`;

// Отметка «пропустил» — на любой паре: лекции, семинары, практики. Раньше
// была только у семинаров и практик, но пропуск лекции тоже хочется учесть.

function isAbsTracked() {
  return true;
}

/** Пропущена ли пара этого предмета в этот день. */
function isMissed(subject, date, slot) {
  return (absences.marks[subject] || []).includes(absMark(date, slot));
}

/** Пропуск отработан: остаётся в истории, но в лимит не идёт. */
function isWorked(subject, date, slot) {
  return (absences.worked?.[subject] || []).includes(absMark(date, slot));
}

function toggleWorked(subject, date, slot) {
  const mark = absMark(date, slot);
  const list = new Set((absences.worked ||= {})[subject] || []);
  if (list.has(mark)) list.delete(mark);
  else list.add(mark);
  absences.worked[subject] = [...list];
  saveAbsences();
}

/** Лимит и условия — личные, у каждого свои. */
function absLimitOf(subject) {
  return { limit: absences.limits[subject] ?? null };
}
function absRulesOf(subject) {
  return { rules: absences.rules?.[subject] || [] };
}

function toggleMissed(subject, date, slot) {
  const mark = absMark(date, slot);
  const list = new Set(absences.marks[subject] || []);
  if (list.has(mark)) list.delete(mark);
  else list.add(mark);
  absences.marks[subject] = [...list];
  if (!absences.marks[subject].length) delete absences.marks[subject];
  if (!list.has(mark) && absences.worked?.[subject]) absences.worked[subject] = absences.worked[subject].filter((m) => m !== mark);
  saveAbsences();
}

/**
 * Кнопка под каждой парой: у прошедших — «пропустил?», у будущих — «пропущу?»
 * (план, учитывается в лимите).
 */
function lessonTools(card) {
  const body = card.querySelector(".card-body") || card;
  let tools = body.querySelector(".lesson-tools");
  if (!tools) {
    tools = el("div", "lesson-tools");
    body.append(tools);
  }
  return tools;
}

function paintAbsenceIcon(button, label, missed, worked = false) {
  button.title = label;
  button.setAttribute("aria-label", label);
  button.setAttribute("aria-pressed", String(missed));
  const icon = scheduleControlIcon(worked ? "M4 12l5 5L20 6" :
    "M14 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M16 8l6 6 M22 8l-6 6");
  icon.setAttribute("aria-hidden", "true");
  button.replaceChildren(icon);
}

function applyAbsenceButtons() {
  for (const card of els.lessons.querySelectorAll(".card")) card.querySelector(".abs-pair, .abs-toggle")?.remove();
  if (!absences.on) return;
  const date = dateOfDay(selectedDay);
  const now = new Date();
  const today = isoDate(date) === isoDate(now);
  for (const card of els.lessons.querySelectorAll(".card")) {
    // Свои дела — не пары: у них нет предмета, пропуск к ним не относится.
    if (!card.dataset.slot || !card.dataset.subject || !isAbsTracked(card.dataset.type) || card.classList.contains("card--cancelled")) continue;
    // Пропуски считаем по названию на экране («Мир Франции: история»), а не по исходному.
    // Будущие пары — тоже: пропуск можно запланировать заранее, он учтётся
    // в лимите как «в планах».
    const ahead = isoDate(date) > isoDate(now) || (today && card.dataset.start && minutes(card.dataset.start) > now.getHours() * 60 + now.getMinutes());
    const subject = card.dataset.absSubject || card.dataset.subject;
    const slot = Number(card.dataset.slot);
    const missed = isMissed(subject, date, slot);
    const label = (on) => (on ? (ahead ? t("пропущу ✕") : t("пропуск ✕")) : ahead ? t("пропущу?") : t("пропустил?"));
    const button = el("button", missed ? "abs-toggle abs-toggle--on" : "abs-toggle");
    paintAbsenceIcon(button, label(missed), missed);
    button.type = "button";
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleMissed(subject, date, slot);
      const now = isMissed(subject, date, slot);
      haptic(now ? "warning" : "light");
      // На месте, а не перерисовкой: так цвет перетекает, а кнопка
      // коротко пружинит под пальцем.
      button.classList.toggle("abs-toggle--on", now);
      paintAbsenceIcon(button, label(now), now);
      button.animate(
        [{ transform: "scale(0.9)" }, { transform: "scale(1.06)", offset: 0.6 }, { transform: "scale(1)" }],
        { duration: 320, easing: "cubic-bezier(0.3, 1.5, 0.5, 1)" }
      );
    });
    const box = el("div", "abs-pair");
    box.append(button);
    // Прошедший пропуск можно отметить отработанным: в лимит он не идёт.
    if (!ahead) {
      const work = el("button", "abs-work", isWorked(subject, date, slot) ? t("отработан ✓") : t("отработал?"));
      work.type = "button";
      work.hidden = !missed;
      work.classList.toggle("abs-work--on", isWorked(subject, date, slot));
      work.addEventListener("click", (event) => {
        event.stopPropagation();
        toggleWorked(subject, date, slot);
        const on = isWorked(subject, date, slot);
        haptic(on ? "success" : "light");
        work.classList.toggle("abs-work--on", on);
        work.textContent = on ? t("отработан ✓") : t("отработал?");
      });
      button.addEventListener("click", () => {
        const on = isMissed(subject, date, slot);
        work.hidden = !on;
        if (!on) {
          work.classList.remove("abs-work--on");
          work.textContent = t("отработал?");
        }
      });
      box.append(work);
    }
    lessonTools(card).prepend(box);
  }
}

/**
 * Все семинары предмета до конца семестра: прошедшие — чтобы отметить
 * пропуск задним числом, будущие — чтобы спланировать его заранее.
 */
function semesterSeminars(subject) {
  const group = activeGroup();
  const weeks = data.weeks || [];
  const out = [];
  if (!group || !weeks.length) return out;
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const bells = new Map(data.bells.map((b) => [b.n, b]));
  const cursor = new Date(`${weeks[0].from}T00:00:00`);
  const lastDay = weeks.at(-1).to;
  for (; isoDate(cursor) <= lastDay; cursor.setDate(cursor.getDate() + 1)) {
    const weekday = cursor.getDay();
    if (weekday === 0) continue;
    const parity = parityOfDate(cursor);
    const slots = [
      ...new Set(
        data.lessons
          .filter(
            (l) =>
              l.group === group.id &&
              shownSubject(l) === subject &&
              isAbsTracked(l.type) &&
              l.day === weekday &&
              onDate(l, parity, isoDate(cursor)) &&
              matchesPrefs(l)
          )
          .map((l) => l.slot)
      ),
    ].sort((a, b) => a - b);
    for (const slot of slots) {
      // Сегодняшний, который ещё не начался, — уже будущий.
      const start = bells.get(slot)?.start;
      const upcoming =
        isoDate(cursor) > isoDate(now) ||
        (isoDate(cursor) === isoDate(now) && start && minutes(start) > nowMinutes);
      out.push({ date: new Date(cursor), slot, upcoming: Boolean(upcoming) });
    }
  }
  return out;
}

/** Семинары предмета за семестр: сколько всего и сколько уже прошло. */
function seminarCount(subject) {
  const group = activeGroup();
  const weeks = data.weeks || [];
  if (!group || !weeks.length) return { total: 0, past: 0 };
  const todayIso = isoDate(new Date());
  let total = 0;
  let past = 0;
  const cursor = new Date(`${weeks[0].from}T00:00:00`);
  const last = weeks.at(-1).to;
  for (; isoDate(cursor) <= last; cursor.setDate(cursor.getDate() + 1)) {
    const weekday = cursor.getDay();
    if (weekday === 0) continue;
    const parity = parityOfDate(cursor);
    const slots = new Set(
      data.lessons
        .filter(
          (l) =>
            l.group === group.id &&
            shownSubject(l) === subject &&
            isAbsTracked(l.type) &&
            l.day === weekday &&
            onDate(l, parity, isoDate(cursor)) &&
            matchesPrefs(l)
        )
        .map((l) => l.slot)
    );
    total += slots.size;
    if (isoDate(cursor) <= todayIso) past += slots.size;
  }
  return { total, past };
}

/** Предметы, по которым считаем: семинары и практики своей группы. */
function absenceSubjects() {
  const group = activeGroup();
  if (!group || group.teacher) return [];
  const set = new Set(
    data.lessons
      .filter((l) => l.group === group.id && isAbsTracked(l.type) && matchesPrefs(l) && !MILITARY.test(l.subject))
      // По названию на экране: «Мир Франции» — отдельный предмет, а не «2-ой Французский язык».
      .map((l) => shownSubject(l))
  );
  return [...set].sort((a, b) => tr(a).localeCompare(tr(b), "ru"));
}

async function openAbsences() {
  if (!els.absSheet) return;
  await loadAbsences();
  renderAbsences();
  presentSheet(els.absSheet);
  haptic("light");
}

/** Закрываем с анимацией: окно уезжает вниз, затемнение тает. */
function closeAbsences() {
  const sheet = els.absSheet;
  if (!sheet || sheet.hidden || sheet.classList.contains("sheet-backdrop--out")) return;
  haptic("light");
  slideSheetAway(sheet);
  applyAbsenceButtons();
}

/** Состояние предмета: сколько пропущено, сколько можно, какого цвета строка. */
/** Отметка «0928-3» — уже прошедший семинар или ещё впереди. */
function markIsAhead(mark) {
  const today = isoDate(new Date()).slice(5).replace("-", "");
  return mark.slice(0, 4) > today;
}

function absState(subject) {
  const { total, past } = seminarCount(subject);
  const worked = new Set(absences.worked?.[subject] || []);
  const all = absences.marks[subject] || [];
  // Отработанные — в истории, но не в лимите.
  const marks = all.filter((m) => !worked.has(m));
  const planned = marks.filter(markIsAhead).length;
  const missed = marks.length - planned;
  const workedN = all.length - marks.length;
  const { limit } = absLimitOf(subject);
  const left = limit == null ? null : limit - missed - planned;
  const state = left == null ? "none" : left <= 0 ? (left < 0 ? "over" : "stop") : left === 1 ? "warn" : "ok";
  const plan = planned ? ` · ${t("в планах {n}", { n: planned })}` : "";
  const status =
    (left == null
      ? t("пропущено {n} · прошло {past} из {total}", { n: missed, past, total })
      : left < 0
        ? t("перебор на {n} — пора остановиться", { n: -left })
        : left === 0
          ? t("хватит — лимит исчерпан")
          : t("можно ещё {n} · прошло {past} из {total}", { n: left, past, total })) +
    plan +
    (workedN ? ` · ${t("отработано {n}", { n: workedN })}` : "");
  return { total, missed, planned, limit, state, status, rule: ruleState(subject, missed + planned) };
}

/**
 * Условия к лимиту, которые человек задаёт сам: «до 2 пропусков — оценка 4»,
 * «до 4 — оценка 3». Показываем, на что он идёт сейчас и сколько ещё можно
 * пропустить, чтобы не съехать ниже.
 */
function ruleState(subject, used) {
  const { rules: list } = absRulesOf(subject);
  const rules = list.filter((r) => r.n != null).sort((a, b) => a.n - b.n);
  if (!rules.length) return "";
  const src = "";
  const hit = rules.find((r) => used <= r.n);
  if (!hit) return t("все условия превышены") + src;
  const left = hit.n - used;
  const what = hit.label ? `«${hit.label}»` : t("до {n} пропусков", { n: hit.n });
  return (left ? t("сейчас: {what} · можно ещё {n}", { what, n: left }) : t("сейчас: {what} · больше пропускать нельзя", { what })) + src;
}

/** Число меняется с толчком — видно, что отметка засчиталась. */
function bump(node, text) {
  if (!node || node.textContent === text) return;
  node.textContent = text;
  node.animate(
    [
      { transform: "scale(0.7)", opacity: 0.4 },
      { transform: "scale(1.18)", opacity: 1, offset: 0.55 },
      { transform: "scale(1)" },
    ],
    { duration: 420, easing: "cubic-bezier(0.3, 1.5, 0.5, 1)" }
  );
}

/**
 * Обновить строку предмета на месте. Раньше экран пересобирался целиком,
 * и цвет не мог плавно смениться — элемент каждый раз рождался заново.
 */
function refreshAbsRow(row) {
  const subject = row.dataset.subject;
  const info = absState(subject);
  for (const name of ["none", "ok", "warn", "stop", "over"]) {
    row.classList.toggle(`abs-row--${name}`, info.state === name);
  }
  bump(row.querySelector(".abs-count"), String(info.missed + info.planned));
  const status = row.querySelector(".abs-status");
  if (status.textContent !== info.status) {
    status.textContent = info.status;
    status.animate([{ opacity: 0, transform: "translateY(3px)" }, { opacity: 1, transform: "none" }], {
      duration: 260,
      easing: "ease-out",
    });
  }
  bump(row.querySelector(".abs-limit-value"), info.limit == null ? "—" : String(info.limit));
  const ruleNow = row.querySelector(".abs-rule-now");
  if (ruleNow) {
    ruleNow.textContent = info.rule;
    ruleNow.hidden = !info.rule;
  }
  for (const chip of row.querySelectorAll(".abs-date")) {
    const date = new Date(chip.dataset.date);
    chip.classList.toggle("abs-date--on", isMissed(subject, date, Number(chip.dataset.slot)));
    chip.classList.toggle("abs-date--worked", isWorked(subject, date, Number(chip.dataset.slot)));
  }
}

function buildAbsRow(subject, index) {
  const row = el("div", "abs-row");
  row.dataset.subject = subject;
  row.style.setProperty("--i", index);

  const head = el("div", "abs-head");
  head.append(el("div", "abs-name", withFlag(tr(subject))), el("div", "abs-count", "0"));
  row.append(head, el("div", "abs-status"));

  // Лимит — степпером: − число +. Пусто — лимит не задан.
  const controls = el("div", "abs-limit");
  const minus = el("button", "abs-step", "−");
  const value = el("span", "abs-limit-value", "—");
  const plus = el("button", "abs-step", "+");
  minus.type = plus.type = "button";
  const change = (delta) => {
    const { total } = seminarCount(subject);
    const current = absLimitOf(subject).limit;
    let next = current == null ? (delta > 0 ? Math.max(1, Math.round(total / 4)) : null) : current + delta;
    if (next != null && next < 0) next = null;
    if (next == null) delete absences.limits[subject];
    else absences.limits[subject] = Math.min(next, Math.max(total, 1));
    saveAbsences();
    haptic("select");
    refreshAbsRow(row);
  };
  minus.addEventListener("click", () => change(-1));
  plus.addEventListener("click", () => change(1));
  controls.append(el("span", "abs-limit-label", t("лимит")), minus, value, plus);
  row.append(controls);

  // Условия: «до N пропусков → оценка 4». Сколько угодно строк.
  const rulesBox = el("div", "abs-rules");
  const ruleNote = el("div", "abs-rule-now");
  const drawRules = () => {
    const list = absences.rules[subject] || [];
    const rows = list.map((rule, i) => {
      const line = el("div", "abs-rule");
      const less = el("button", "abs-step", "−");
      const num = el("span", "abs-limit-value", String(rule.n));
      const more = el("button", "abs-step", "+");
      less.type = more.type = "button";
      const step = (d) => {
        rule.n = Math.max(0, rule.n + d);
        num.textContent = String(rule.n);
        saveAbsences();
        haptic("select");
        refreshAbsRow(row);
      };
      less.addEventListener("click", () => step(-1));
      more.addEventListener("click", () => step(1));
      const input = el("input", "abs-rule-label");
      input.type = "text";
      input.maxLength = 24;
      input.placeholder = t("например, оценка 4");
      input.value = rule.label || "";
      input.addEventListener("input", () => {
        rule.label = input.value.trim();
        saveAbsences();
        refreshAbsRow(row);
      });
      const drop = el("button", "abs-rule-x", "×");
      drop.type = "button";
      drop.setAttribute("aria-label", t("Убрать условие"));
      drop.addEventListener("click", () => {
        list.splice(i, 1);
        if (!list.length) delete absences.rules[subject];
        saveAbsences();
        haptic("light");
        drawRules();
        refreshAbsRow(row);
      });
      line.append(el("span", "abs-rule-pre", t("до")), less, num, more, el("span", "abs-rule-mid", "→"), input, drop);
      return line;
    });
    const add = el("button", "abs-rule-add", t("+ Добавить условие"));
    add.type = "button";
    add.addEventListener("click", () => {
      const last = list.at(-1);
      list.push({ n: last ? last.n + 2 : absences.limits[subject] ?? 2, label: "" });
      absences.rules[subject] = list;
      saveAbsences();
      haptic("select");
      drawRules();
      refreshAbsRow(row);
      rulesBox.querySelectorAll(".abs-rule-label").item(list.length - 1)?.focus();
    });
    rulesBox.replaceChildren(...rows, add);
  };
  drawRules();
  row.append(ruleNote, rulesBox);

  // Отметить задним числом: расписание показывает только эту и следующую
  // неделю, и пропуск позапрошлой иначе было бы негде поставить. Даты
  // раскрываются плавно — высота растёт, а не прыгает.
  const held = semesterSeminars(subject);
  if (held.length) {
    const toggle = el("button", "abs-dates-toggle", t("все даты"));
    toggle.type = "button";
    controls.append(toggle);

    const fold = el("div", "abs-fold");
    const dates = el("div", "abs-dates");
    const several = new Set(held.map((p) => isoDate(p.date))).size < held.length;
    for (const { date, slot, upcoming } of held) {
      const label = several ? `${SHORT_DATE.format(date)} · ${slot}` : SHORT_DATE.format(date);
      const chip = el("button", upcoming ? "abs-date abs-date--ahead" : "abs-date", label);
      chip.type = "button";
      chip.dataset.date = date.toISOString();
      chip.dataset.slot = slot;
      // Нажатия по кругу: нет → пропуск → отработан (у прошедших) → нет.
      chip.addEventListener("click", () => {
        if (isMissed(subject, date, slot) && !upcoming && !isWorked(subject, date, slot)) {
          toggleWorked(subject, date, slot);
          haptic("success");
        } else {
          toggleMissed(subject, date, slot);
          haptic(isMissed(subject, date, slot) ? "warning" : "light");
        }
        refreshAbsRow(row);
        applyAbsenceButtons();
      });
      dates.append(chip);
    }
    fold.append(dates);
    row.append(fold);

    const open = openRows.has(subject);
    row.classList.toggle("abs-row--open", open);
    toggle.textContent = open ? t("скрыть даты") : t("все даты");
    toggle.addEventListener("click", () => {
      const now = !row.classList.contains("abs-row--open");
      if (now) openRows.add(subject);
      else openRows.delete(subject);
      row.classList.toggle("abs-row--open", now);
      toggle.textContent = now ? t("скрыть даты") : t("все даты");
      haptic("select");
    });
  }

  refreshAbsRow(row);
  // Первый показ — без толчков цифр: они для изменений, а не для появления.
  for (const running of row.querySelectorAll(".abs-count, .abs-limit-value, .abs-status")) {
    for (const animation of running.getAnimations()) animation.cancel();
  }
  return row;
}

/** Пропуски — личное: об этом напоминаем прямо в окне, коротко. */
function privacyNote() {
  const note = el("div", "abs-private");
  note.append(
    el("span", "abs-private-icon", "🔒"),
    el(
      "div",
      "abs-private-text",
      t("Это видите только вы. Пропуски хранятся в вашем Telegram и никому не передаются — ни старосте, ни преподавателю, ни боту.")
    )
  );
  return note;
}

function renderAbsences() {
  const body = els.absBody;
  const group = activeGroup();
  if (group?.teacher) {
    els.absNote.textContent = "";
    body.replaceChildren(el("p", "hint", t("Счётчик пропусков — для студентов.")));
    return;
  }

  if (!absences.on) {
    els.absNote.textContent = t("Личный счётчик пропусков");
    const intro = el("div", "abs-intro");
    intro.append(
      el("div", "abs-intro-title", t("Сколько ещё можно пропустить?")),
      el("p", null, t("Отмечайте пропущенные пары — приложение посчитает, сколько осталось до лимита, и подсветит, когда хватит.")),
      el("p", "abs-intro-hint", t("Под каждой парой появится кнопка: у прошедших — «пропустил?», у будущих — «пропущу?». Лимит для каждого предмета задаёте сами."))
    );
    const start = el("button", "primary abs-start", t("Начать считать"));
    start.type = "button";
    start.addEventListener("click", () => {
      absences.on = true;
      saveAbsences();
      haptic("success");
      renderAbsences();
      applyAbsenceButtons();
    });
    intro.append(start);
    body.replaceChildren(privacyNote(), intro);
    return;
  }

  els.absNote.textContent = t("Семинары и практики до конца семестра · будущие даты — план");
  const rows = absenceSubjects().map((subject, i) => buildAbsRow(subject, i));
  if (!rows.length) rows.push(el("p", "hint", t("У группы нет пар.")));

  const stop = el("button", "ghost abs-stop", t("Перестать считать"));
  stop.type = "button";
  stop.addEventListener("click", () => {
    haptic("medium");
    const ask = t("Выключить счётчик? Отметки сохранятся — их можно вернуть, включив снова.");
    const off = () => {
      absences.on = false;
      saveAbsences();
      haptic("warning");
      renderAbsences();
      applyAbsenceButtons();
    };
    if (tg?.showConfirm) tg.showConfirm(ask, (yes) => yes && off());
    else if (confirm(ask)) off();
  });

  body.replaceChildren(privacyNote(), ...rows, stop);
}

/* ---------- Отмена пар владельцем ---------- */

const CANCEL_URL = `${API_URL}/cancel`;

function lessonIconButton(label, path, slot) {
  const button = el("button", "hw-edit lesson-tool");
  button.title = label;
  button.setAttribute("aria-label", label);
  button.append(scheduleControlIcon(path));
  if (slot != null) button.append(el("span", "", String(slot)));
  return button;
}

/** Отмены пары slot этого предмета — их и вернёт кнопка «Вернуть». */
function slotCancels(slot, subject) {
  return [...new Set(cancelsFor(slot, subject).map((c) => c.id).filter(Boolean))];
}

/**
 * Владелец отменяет и возвращает пары прямо здесь, без /cancel. У каждой
 * пары своя кнопка — и у склеенного блока, и у одинаковых карточек подряд.
 */
function addOwnerButtons(card, container = card.querySelector(".card-body") || card) {
  const compact = card === container || card.contains(container);
  const control = (label, path, slot) => compact
    ? lessonIconButton(label, path, slot)
    : (() => {
        const button = el("button", "lesson-command");
        button.append(scheduleControlIcon(path), el("span", "", label));
        return button;
      })();
  const slots = cardSlots(card);
  if (!slots.length) return;
  const row = el("div", "card-actions owner-actions");
  for (const slot of slots) {
    const own = slotCancels(slot, card.dataset.subject);
    const label = slots.length > 1
      ? t(own.length ? "Вернуть {n} пару" : "Отменить {n} пару", { n: slot })
      : t(own.length ? "Вернуть пару" : "Отменить пару");
    const button = control(label, own.length
      ? "M4 10h10a6 6 0 0 1 0 12h-3 M10 4l-6 6 6 6"
      : "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M6 6l12 12",
      slots.length > 1 ? slot : null);
    button.type = "button";
    button.addEventListener("click", () => (own.length ? restoreLesson(own) : cancelLesson(card, [slot])));
    row.append(button);
  }
  if (notices.owner) {
    const noteBtn = control(t("Примечание"), "M4 4h16v11l-5 5H4z M14 20v-6h6 M8 8h8 M8 11h4");
    noteBtn.type = "button";
    noteBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      openRoomSheet(card, slots, "note");
    });
    row.append(noteBtn);
  }
  const roomBtn = control(t("Аудитория"), "M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0 M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0");
  roomBtn.type = "button";
  roomBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    openRoomSheet(card, slots);
  });
  row.append(roomBtn);
  container.append(row);
}

/* ---------- Аудитория пары из приложения ---------- */

const ROOM_URL = `${API_URL}/room`;
let roomSheet = null;

/** Примечание владельца к паре на показанный день: разовое важнее постоянного. */
function lessonNoteFor(card) {
  const day = isoDate(dateOfDay(selectedDay));
  const slot = Number(card.dataset.slot);
  const subject = card.dataset.subject || "";
  const list = (notices.lnotes || []).filter(
    (n) => n.slot === slot && (!n.subject || n.subject === subject) && (n.day ? n.day === day : n.weekday === selectedDay)
  );
  return list.find((n) => n.day) || list[0] || null;
}

/** Окно «Аудитория» или «Примечание»: значение и на когда — только этот день или каждую неделю. */
function openRoomSheet(card, slots, kind = "room") {
  const group = groupById(prefs.group);
  if (!group) return;
  haptic("light");
  if (!roomSheet) {
    roomSheet = el("div", "sheet-backdrop");
    roomSheet.hidden = true;
    roomSheet.addEventListener("click", (event) => {
      if (event.target === roomSheet) slideSheetAway(roomSheet);
    });
    document.body.append(roomSheet);
  }
  const sheet = el("div", "sheet room-sheet");
  sheet.setAttribute("role", "dialog");
  const isNote = kind === "note";
  const current = isNote ? lessonNoteFor(card)?.text || "" : card.querySelector(".room-badge")?.textContent.replace(/^ауд\.?\s*/i, "").trim() || "";
  const date = dateOfDay(selectedDay);
  const subject = card.dataset.subject || "";
  const input = el("input", "room-input");
  input.type = "text";
  input.value = current;
  input.placeholder = isNote ? t("Например: принести паспорт, контрольная") : t("Например, 509 или П6 1 ГУМ");
  input.maxLength = isNote ? 160 : 40;
  input.autocomplete = "off";
  const send = async (scope) => {
    const room = input.value.trim();
    if (scope !== "reset" && !room) return input.focus();
    haptic("medium");
    try {
      const res = await fetch(isNote ? `${API_URL}/lnote` : ROOM_URL, {
        method: "POST",
        body: JSON.stringify({ initData: tg?.initData || "", group: group.id, subject, slots, day: isoDate(date), room, text: room, scope }),
      });
      if (!res.ok) throw new Error();
    } catch {
      tg?.showAlert ? tg.showAlert(t("Не получилось, попробуйте ещё раз")) : alert(t("Не получилось, попробуйте ещё раз"));
      return;
    }
    slideSheetAway(roomSheet);
    toast(
      isNote
        ? scope === "reset" ? t("Примечание снято") : t("Примечание сохранено — его видят все")
        : scope === "reset" ? t("Аудитория — как в расписании") : t("Аудитория {r} сохранена", { r: room })
    );
    notices.group = null;
    await loadNotices(group);
  };
  const once = el("button", "primary", t("Только {d}", { d: date.toLocaleDateString(LANG === "ru" ? "ru-RU" : "en-GB", { day: "numeric", month: "long" }) }));
  once.type = "button";
  once.addEventListener("click", () => send("day"));
  const always = el("button", "secondary", t("Каждую неделю"));
  always.type = "button";
  always.addEventListener("click", () => send("always"));
  const reset = el("button", "ghost", isNote ? t("Убрать примечание") : t("Вернуть как в расписании"));
  reset.type = "button";
  reset.addEventListener("click", () => send("reset"));
  sheet.append(
    el("h2", "", isNote ? t("Примечание к паре") : t("Аудитория")),
    el("p", "hint", `${subject} · ${slots.map((n) => t("{n} пара", { n })).join(", ")}`),
    input,
    once,
    always,
    reset
  );
  roomSheet.replaceChildren(sheet);
  presentSheet(roomSheet);
  // Фокус в том же касании — клавиатура выезжает сразу.
  input.focus({ preventScroll: true });
  input.select?.();
}

function askScope(group) {
  return new Promise((resolve) => {
    const text = t("Отменить эту пару?");
    if (tg?.showPopup) {
      try {
        tg.showPopup(
          {
            message: text,
            buttons: [
              { id: "group", type: "default", text: t("Только {g}", { g: group.title }) },
              { id: "course", type: "default", text: t("Весь курс") },
              { type: "cancel" },
            ],
          },
          (id) => resolve(id === "group" || id === "course" ? id : null)
        );
        return;
      } catch {
        // Старый Telegram без попапов — обычный вопрос ниже.
      }
    }
    resolve(confirm(text) ? "group" : null);
  });
}

async function sendCancel(body) {
  haptic("medium");
  try {
    const res = await fetch(CANCEL_URL, {
      method: "POST",
      body: JSON.stringify({ initData: tg?.initData || "", ...body }),
    });
    if (!res.ok) throw new Error();
  } catch {
    tg?.showAlert ? tg.showAlert(t("Не получилось, попробуйте ещё раз")) : alert(t("Не получилось, попробуйте ещё раз"));
    return;
  }
  // Перечитываем отмены — карточки зачеркнутся как у всех.
  const group = groupById(prefs.group);
  notices.group = null;
  await loadNotices(group);
}

/** Староста отменяет только у своей группы — спрашиваем просто «да или нет». */
function askConfirm(group) {
  const text = t("Отменить эту пару у группы {g}? Группа получит уведомление.", { g: group.title });
  return new Promise((resolve) => {
    if (tg?.showConfirm && tg.isVersionAtLeast?.("6.2")) {
      tg.showConfirm(text, (ok) => resolve(ok ? "group" : null));
      return;
    }
    resolve(confirm(text) ? "group" : null);
  });
}

async function cancelLesson(card, slots) {
  const group = groupById(prefs.group);
  const scope = notices.owner ? await askScope(group) : await askConfirm(group);
  if (!scope) return;
  await sendCancel({
    action: "cancel",
    scope,
    group: group.id,
    course: group.course,
    level: group.level,
    day: isoDate(dateOfDay(selectedDay)),
    slots,
    subject: card.dataset.subject,
  });
}

function restoreLesson(ids) {
  return sendCancel({ action: "restore", ids, group: groupById(prefs.group)?.id });
}

/* ---------- Комментарии ---------- */

const COMMENTS_URL = `${API_URL}/comments`;
const COMMENT_MAX = 300;

const commentKey = (day, subject) => `${day}|${subject}`;

/** Открыто ли окно снизу. Окон может не быть в закэшированном index.html. */
function sheetOpen() {
  return Boolean(document.querySelector(".sheet-backdrop:not([hidden]), #flash:not([hidden]), #photo-view:not([hidden])"));
}

/** Счётчики недели приходят целиком — заменяем её дни, остальные не трогаем. */
function mergeCommentCounts({ from, to }, list) {
  for (const key of [...notices.comments.keys()]) {
    const day = key.slice(0, 10);
    if (day >= from && day <= to) notices.comments.delete(key);
  }
  for (const item of list || []) notices.comments.set(commentKey(item.day, item.subject), item.count);
}

let commenting = null;

async function commentsRequest(action, payload) {
  const res = await fetch(`${COMMENTS_URL}/${action}`, {
    method: "POST",
    body: JSON.stringify({ initData: tg?.initData || "", ...payload }),
  });
  const body = await res.json().catch(() => ({}));
  // Состояние бана приходит и с успешным ответом, и с отказом.
  if ("banned" in body) applyCommentBan(body.banned);
  if (!res.ok || !body.ok) throw new Error(body.error || String(res.status));
  return body.comments || [];
}

/**
 * Забаненный читает, но не пишет: прячем поле ввода и говорим до какого
 * числа. Плашки может не быть в закэшированном index.html — тогда просто
 * прячем поле.
 */
function applyCommentBan(ban) {
  const compose = els.cmSheet?.querySelector(".cm-compose");
  const note = document.getElementById("cm-banned");
  const blocked = Boolean(ban);
  if (compose) compose.hidden = blocked;
  els.cmSend.hidden = blocked;
  if (!note) return;
  note.hidden = !blocked;
  if (!blocked) return;
  const until = ban.until
    ? t("Вы не можете оставлять комментарии до {date}.", {
        date: new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "long" }).format(new Date(ban.until)),
      })
    : t("Вам запрещено оставлять комментарии.");
  note.textContent = ban.reason ? `${until} ${t("Причина: {reason}", { reason: ban.reason })}` : until;
}

const COMMENT_ERRORS = {
  "user limit": "На сегодня хватит: не больше 10 комментариев в день.",
  "group limit": "Группа сегодня уже написала 300 комментариев. Продолжим завтра.",
  "too long": "Слишком длинно: до 300 знаков.",
  unauthorized: "Комментарии работают только в Telegram.",
};

function commentError(error) {
  // Про бан уже сказала плашка вместо поля ввода.
  if (error.message === "banned") return;
  els.cmError.textContent = t(COMMENT_ERRORS[error.message] || "Не получилось. Попробуйте ещё раз.");
  els.cmError.hidden = false;
}

function openComments(card) {
  commenting = {
    group: notices.group,
    subject: card.dataset.subject,
    day: isoDate(dateOfDay(selectedDay)),
  };
  const label = FULL_DATE.format(dateOfDay(selectedDay));
  els.cmTitle.textContent = tr(commenting.subject);
  els.cmDate.textContent = label[0].toUpperCase() + label.slice(1);
  els.cmList.replaceChildren(el("p", "hint", t("Загружаю…")));
  els.cmText.value = "";
  els.cmError.hidden = true;
  // Поле ввода — до ответа бота; бан, если есть, спрячет его.
  applyCommentBan(null);
  updateCommentCounter();
  presentSheet(els.cmSheet);
  loadComments();
}

function closeComments() {
  slideSheetAway(els.cmSheet);
  commenting = null;
}

async function loadComments() {
  if (!commenting) return;
  const current = commenting;
  els.cmRefresh.disabled = true;
  try {
    const list = await commentsRequest("list", current);
    if (commenting === current) renderComments(list);
  } catch (error) {
    if (commenting === current) {
      els.cmList.replaceChildren();
      commentError(error);
    }
  } finally {
    els.cmRefresh.disabled = false;
  }
}

const COMMENT_TIME = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function renderComments(list) {
  // Счётчик под парой — по фактическому списку, без лишнего запроса.
  notices.comments.set(commentKey(commenting.day, commenting.subject), list.length);
  applyHomework();

  if (!list.length) {
    els.cmList.replaceChildren(el("p", "hint", t("Пока никто не писал. Напишите первым.")));
    return;
  }
  els.cmList.replaceChildren(
    ...list.map((comment) => {
      const item = el("div", comment.mine ? "cm-item cm-item--mine" : "cm-item");
      const head = el("div", "cm-head");
      head.append(
        el("span", "cm-name", comment.name),
        el("span", "cm-time", COMMENT_TIME.format(new Date(comment.created)))
      );
      if (comment.canDelete) head.append(commentAction(t("Удалить"), "delete", comment.id));
      if (!comment.mine) head.append(commentAction(t("Пожаловаться"), "report", comment.id));
      item.append(head, el("div", "cm-text", comment.text));
      return item;
    })
  );
  els.cmList.scrollTop = els.cmList.scrollHeight;
}

function commentAction(label, action, id) {
  const button = el("button", `cm-action cm-action--${action}`, label);
  button.type = "button";
  button.addEventListener("click", async () => {
    if (action === "delete" && !confirm(t("Удалить комментарий?"))) return;
    if (action === "report" && !confirm(t("Пожаловаться на комментарий? После трёх жалоб он скроется."))) return;
    button.disabled = true;
    els.cmError.hidden = true;
    const current = commenting;
    try {
      const list = await commentsRequest(action, { id });
      if (commenting === current) renderComments(list);
      if (action === "report") {
        els.cmError.textContent = t("Жалоба отправлена.");
        els.cmError.hidden = false;
      }
    } catch (error) {
      button.disabled = false;
      commentError(error);
    }
  });
  return button;
}

async function sendComment() {
  const text = els.cmText.value.trim();
  if (!commenting || !text) return;
  const current = commenting;
  els.cmSend.disabled = true;
  els.cmError.hidden = true;
  try {
    const list = await commentsRequest("add", { ...current, text });
    if (commenting !== current) return;
    els.cmText.value = "";
    updateCommentCounter();
    renderComments(list);
  } catch (error) {
    haptic("error");
    commentError(error);
  } finally {
    els.cmSend.disabled = false;
  }
}

function updateCommentCounter() {
  const left = COMMENT_MAX - els.cmText.value.length;
  els.cmCounter.textContent = String(left);
  els.cmCounter.classList.toggle("cm-counter--low", left < 30);
}

let editing = null;

function openHomework(card) {
  const subgroups = cardSubgroups(card);
  editing = { subject: card.dataset.subject, day: isoDate(dateOfDay(selectedDay)) };

  const label = FULL_DATE.format(dateOfDay(selectedDay));
  els.hwTitle.textContent = tr(editing.subject);
  els.hwDate.textContent = label[0].toUpperCase() + label.slice(1);

  // Подгруппу спрашиваем, только когда в карточке их несколько.
  els.hwSubgroupRow.hidden = subgroups.length < 2;
  els.hwSubgroup.replaceChildren(
    new Option(t("вся группа"), "0"),
    ...subgroups.map((n) => new Option(t("гр. {n}", { n }), String(n)))
  );
  els.hwSubgroup.value = "0";
  fillHomeworkText();

  els.hwError.hidden = true;
  presentSheet(els.hwSheet);
  els.hwText.focus();
}

function fillHomeworkText() {
  const subgroup = Number(els.hwSubgroup.value) || 0;
  const existing = notices.homework.find(
    (h) => h.day === editing.day && h.subject === editing.subject && (h.subgroup || 0) === subgroup
  );
  els.hwText.value = existing?.text || "";
  els.hwDelete.hidden = !existing;
}

function closeHomework() {
  slideSheetAway(els.hwSheet);
  editing = null;
}

/** Пустой текст удаляет задание — так же ведёт себя и кнопка «Удалить». */
async function submitHomework(text) {
  if (!editing) return;
  els.hwSave.disabled = els.hwDelete.disabled = true;
  els.hwError.hidden = true;
  try {
    const res = await fetch(HOMEWORK_URL, {
      method: "POST",
      body: JSON.stringify({
        initData: tg?.initData || "",
        group: notices.group,
        subject: editing.subject,
        subgroup: Number(els.hwSubgroup.value) || 0,
        day: editing.day,
        text,
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.ok) throw new Error(body.error || res.status);
    // Бот возвращает только сохранённый день — заменяем его, остальное не трогаем.
    notices.homework = notices.homework
      .filter((h) => h.day !== body.day)
      .concat(body.homework || []);
    haptic("success");
    closeHomework();
    applyHomework();
  } catch {
    els.hwError.textContent = t("Не удалось сохранить. Попробуйте ещё раз.");
    els.hwError.hidden = false;
  } finally {
    els.hwSave.disabled = els.hwDelete.disabled = false;
  }
}

const DAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((day) => t(day));

// Основной язык: английский либо русский для иностранцев. Одновременно их
// не бывает, поэтому в опросе это один вопрос. Название зависит от курса.
const MAIN_LANGS = [
  "Английский язык",
  "Профессиональный английский язык",
  "Русский язык как иностранный",
  "Профессиональный русский язык",
];
// Второй и третий языки подписаны порядковым номером. Это разные предметы:
// третий берут вдобавок ко второму, а не вместо него.
const LANG2 = /^2-ой\s/;
const LANG3 = /^3-ий\s/;

// Флаг у каждого языка — чтобы свой находился в списке и в расписании с
// одного взгляда. Суахили — язык Танзании, арабский — Саудовской Аравии.
const LANGUAGE_FLAGS = [
  [/английск/i, "🇬🇧"],
  [/арабск/i, "🇸🇦"],
  [/испанск/i, "🇪🇸"],
  [/итальянск/i, "🇮🇹"],
  [/китайск/i, "🇨🇳"],
  [/корейск/i, "🇰🇷"],
  [/немецк/i, "🇩🇪"],
  [/русск/i, "🇷🇺"],
  [/суахили/i, "🇹🇿"],
  [/турецк/i, "🇹🇷"],
  [/французск/i, "🇫🇷"],
  [/японск/i, "🇯🇵"],
];

// На сессии языки встречаются списком, с номером подгруппы или с аудиторией перед названием.
const LANGUAGE_WORD = "(?:[а-яё]+(?:ский|цкий)|суахили)";
const LANGUAGE_COURSE = new RegExp(
  "^((?:ауд\\.\\s*[^()]+?\\s*[-–—]\\s*|(?:(\\d+)\\s*(?:гр|пг)\\.?\\s*[-–—]\\s*))?" +
  "(?:(профессиональный|2-ой|3-ий|второй|третий)\\s+)?)" +
  "(" + LANGUAGE_WORD + "(?:(?:\\s*[,/]\\s*|\\s+и\\s+)" + LANGUAGE_WORD + ")*)" +
  "(?:\\s+(языки?))?(?:\\s+как\\s+(второй иностранный|третий иностранный|иностранный))?" +
  "(?=\\s*(?:$|\\(|[·,;:—–-]\\s*(?:экзамен|зач[её]т|консультация)))", "i"
);

const languageRosters = new WeakMap();
function languageTeachers(group, subject, subgroup) {
  let courses = languageRosters.get(data.lessons);
  if (!courses) {
    courses = new Map();
    languageRosters.set(data.lessons, courses);
  }
  const key = JSON.stringify([group, subject, subgroup]);
  if (!courses.has(key)) {
    const people = new Set();
    for (const lesson of lessonsOf(group)) {
      if (lesson.subject !== subject || datedAssessment(lesson)) continue;
      if (subgroup != null && String(lesson.subgroup) !== String(subgroup)) continue;
      for (const person of teachersOf(lesson.teacher)) people.add(person.key);
    }
    courses.set(key, people);
  }
  return courses.get(key);
}

function studentLanguageLesson(lesson) {
  const subject = lesson.subject.replace(/\s+языки,\s*суахили/i, ", суахили языки");
  const match = LANGUAGE_COURSE.exec(subject);
  if (!match) {
    if (LANG2.test(lesson.subject) && (prefs.lang2 !== lesson.subject ||
        (lesson.subgroup != null && prefs.lang2Group != null && String(lesson.subgroup) !== String(prefs.lang2Group)))) return null;
    if (LANG3.test(lesson.subject) && prefs.lang3 !== lesson.subject) return null;
    return lesson;
  }
  const [whole, prefix, numberedGroup, level, list, noun, qualifier] = match;
  const names = list.toLowerCase().split(/\s*[,/]\s*|\s+и\s+/);
  if (!noun && !names.every((name) => LANGUAGE_FLAGS.some(([pattern]) => pattern.test(name)))) return lesson;

  const explicitRole = /^(?:второй|2-ой)/i.test(qualifier || level) ? "lang2"
    : /^(?:третий|3-ий)/i.test(qualifier || level) ? "lang3"
    : level || qualifier ? "main" : null;
  const pick = prefs.pick?.group === lesson.group ? prefs.pick : null;
  const subgroup = lesson.subgroup ?? numberedGroup;
  const teacherParts = (lesson.teacher || "").split(/,\s*/).filter(Boolean);
  const keepTeachers = new Set();
  const kept = names.filter((name) => {
    const role = explicitRole || (names.length === 1 && (/^(английский|русский)$/.test(name) || prefs.main?.toLowerCase().includes(name)) ? "main"
      : prefs.lang3?.toLowerCase().includes(name) ? "lang3" : "lang2");
    let course = prefs[role];
    if (!course && role !== "lang3" && pick?.subjects?.length) {
      const picked = pick.subjects.filter((s) => LANGUAGE_COURSE.test(s));
      if (picked.length) {
        course = picked.find((s) => s.toLowerCase().includes(name));
        if (!course) return false;
      }
    }
    if (!course) return false;
    if (course && !course.toLowerCase().includes(name)) return false;
    const myGroup = role === "main" ? prefs.mainGroup : role === "lang2" ? prefs.lang2Group : null;
    if (myGroup != null && subgroup != null && String(myGroup) !== String(subgroup)) return false;
    const chosen = pick?.teachers?.[course || lesson.subject];
    if (!teacherParts.length) return true;
    const roster = course && (datedAssessment(lesson) || (myGroup != null && subgroup == null))
      ? languageTeachers(lesson.group, course, myGroup) : null;
    const chosenKeys = chosen && teachersOf(chosen).map((person) => person.key);
    if (!roster?.size && !chosenKeys?.length) {
      teacherParts.forEach((part) => keepTeachers.add(part));
      return true;
    }
    const mine = teacherParts.filter((part) => teachersOf(part).some(({key}) =>
      (!roster?.size || roster.has(key)) && (!chosenKeys?.length || chosenKeys.includes(key))));
    mine.forEach((part) => keepTeachers.add(part));
    return mine.length > 0;
  });
  if (!kept.length) return null;
  const teacher = teacherParts.filter((part) => keepTeachers.has(part)).join(", ");
  if (kept.length === names.length && teacherParts.length === keepTeachers.size) return lesson;
  let languageTitle = lesson.subject;
  if (kept.length !== names.length) {
    const labels = kept.join(", ");
    const title = prefix ? labels : labels[0].toUpperCase() + labels.slice(1);
    languageTitle = prefix + title + (noun ? kept.length === 1 ? " язык" : " языки" : "")
      + (qualifier ? " как " + qualifier : "") + subject.slice(whole.length);
  }
  return { ...lesson, languageTitle, teacher };
}

/** «🇪🇸 2-ой Испанский язык» — флаг только у языков, название переводится. */
function withFlag(subject) {
  const label = tr(subject);
  if (!/язык/i.test(subject)) return label;
  const flag = LANGUAGE_FLAGS.find(([pattern]) => pattern.test(subject))?.[1];
  return flag ? `${flag} ${label}` : label;
}

// Военная кафедра — факультатив, на который ходят не все. «Военно-
// политическое измерение…» — обычная дисциплина по выбору, её не трогаем.
const MILITARY = /^Военная подготовка/;
// Физкультура: «Физическая культура», «Элективные курсы по физической культуре», «Физкультура».
const PE = /физическ\S* культур|физкультур|^физ-?ра/i;
// Русский для иностранных студентов, записанный отдельной парой в общем
// расписании группы (как у ВШССН). Остальным он не нужен — по умолчанию скрыт.
const RKI = /^Иностранный язык \(русский язык\)$/;
// Время под МФК в расписании группы. Факультеты подписывают его по-разному:
// «Межфакультетские учебные курсы МГУ», «МФК», «факульт.МФК»… У ФГП вместо
// него встают курсы, выбранные из кабинета, — там своя настройка.
const MFK_SLOT = /^межфакультетск|^мфк(?![а-яё])|факул[а-яё]*\.?\s*мфк/i;

function isMfkSlot(subject) {
  return tenantId() !== "msu-fgp" && MFK_SLOT.test(subject);
}

const FULL_DATE = new Intl.DateTimeFormat(LOCALE, {
  weekday: "long",
  day: "numeric",
  month: "long",
});
const MONTH_NAME = new Intl.DateTimeFormat(LOCALE, { month: "long" });
const FULL_DAY = new Intl.DateTimeFormat(LOCALE, { weekday: "long" });
const SHORT_DATE = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "numeric",
});

const ELECTIVE = "по выбору";
const MFK = "Межфакультетские учебные курсы МГУ";

const ANY = "";

const els = {
  picker: document.getElementById("picker"),
  schedule: document.getElementById("schedule"),
  course: document.getElementById("course"),
  group: document.getElementById("group"),
  mainRow: document.getElementById("main-row"),
  main: document.getElementById("main"),
  mainGroupRow: document.getElementById("main-group-row"),
  mainGroup: document.getElementById("main-group"),
  lang2Row: document.getElementById("lang2-row"),
  lang2: document.getElementById("lang2"),
  lang2GroupRow: document.getElementById("lang2-group-row"),
  lang2Group: document.getElementById("lang2-group"),
  lang3Row: document.getElementById("lang3-row"),
  lang3: document.getElementById("lang3"),
  militaryRow: document.getElementById("military-row"),
  rkiRow: document.getElementById("rki-row"),
  mfkSlotRow: document.getElementById("mfkslot-row"),
  mfkSlot: document.getElementById("mfkslot"),
  rki: document.getElementById("rki"),
  military: document.getElementById("military"),
  peRow: document.getElementById("pe-row"),
  pe: document.getElementById("pe"),
  electivesRow: document.getElementById("electives-row"),
  electives: document.getElementById("electives"),
  pairsRow: document.getElementById("pairs-row"),
  pairs: document.getElementById("pairs"),
  save: document.getElementById("save"),
  lang: document.getElementById("lang"),
  home: document.getElementById("home"),
  homeHint: document.getElementById("home-hint"),
  homeIos: document.getElementById("home-ios"),
  homeCopy: document.getElementById("home-copy"),
  change: document.getElementById("change"),
  close: document.getElementById("close"),
  currentGroup: document.getElementById("current-group"),
  dateLabel: document.getElementById("date-label"),
  weekLabel: document.getElementById("week-label"),
  days: document.getElementById("days"),
  notices: document.getElementById("notices"),
  next: document.getElementById("next"),
  lessons: document.getElementById("lessons"),
  find: document.getElementById("find"),
  search: document.getElementById("search"),
  searchClose: document.getElementById("search-close"),
  query: document.getElementById("query"),
  searchHint: document.getElementById("search-hint"),
  results: document.getElementById("results"),
  rooms: document.getElementById("rooms"),
  free: document.getElementById("free"),
  freeClose: document.getElementById("free-close"),
  freeDate: document.getElementById("free-date"),
  freeSlots: document.getElementById("free-slots"),
  freeHint: document.getElementById("free-hint"),
  freeList: document.getElementById("free-list"),
  error: document.getElementById("error"),
  hwSheet: document.getElementById("hw-sheet"),
  hwTitle: document.getElementById("hw-title"),
  hwDate: document.getElementById("hw-date"),
  hwSubgroupRow: document.getElementById("hw-subgroup-row"),
  hwSubgroup: document.getElementById("hw-subgroup"),
  hwText: document.getElementById("hw-text"),
  hwError: document.getElementById("hw-error"),
  hwSave: document.getElementById("hw-save"),
  hwDelete: document.getElementById("hw-delete"),
  hwCancel: document.getElementById("hw-cancel"),
  cmSheet: document.getElementById("cm-sheet"),
  cmTitle: document.getElementById("cm-title"),
  cmDate: document.getElementById("cm-date"),
  cmList: document.getElementById("cm-list"),
  cmText: document.getElementById("cm-text"),
  cmCounter: document.getElementById("cm-counter"),
  cmError: document.getElementById("cm-error"),
  cmSend: document.getElementById("cm-send"),
  cmRefresh: document.getElementById("cm-refresh"),
  cmClose: document.getElementById("cm-close"),
  // Может не быть в закэшированном index.html — тогда режима просто нет.
  role: document.getElementById("role"),
  freedom: document.getElementById("freedom"),
  remindAsk: document.getElementById("remind-ask"),
  remindRow: document.getElementById("remind-row"),
  remindMorning: document.getElementById("remind-morning"),
  remindChanges: document.getElementById("remind-changes"),
  remindBefore: document.getElementById("remind-before"),
  remindWake: document.getElementById("remind-wake"),
  remindWakeRow: document.getElementById("remind-wake-row"),
  remindWakeLead: document.getElementById("remind-wake-lead"),
  remindWakeHint: document.getElementById("remind-wake-hint"),
  mfkRow: document.getElementById("mfk-row"),
  mfkFind: document.getElementById("mfk-find"),
  mfkList: document.getElementById("mfk-list"),
  splash: document.getElementById("splash"),
  menu: document.getElementById("menu"),
  absSheet: document.getElementById("abs-sheet"),
  absBody: document.getElementById("abs-body"),
  absNote: document.getElementById("abs-note"),
  absClose: document.getElementById("abs-close"),
  menuPop: document.getElementById("menu-pop"),
  splashDay: document.getElementById("splash-day"),
  splashTrack: document.getElementById("splash-track"),
  splashFill: document.getElementById("splash-fill"),
  splashComet: document.getElementById("splash-comet"),
  splashTimes: document.getElementById("splash-times"),
  month: document.getElementById("month"),
  tabs: document.getElementById("tabs"),
  tabsDrop: document.getElementById("tabs-drop"),
  queues: document.getElementById("queues"),
  queuesBody: document.getElementById("queues-body"),
  queuesGroup: document.getElementById("queues-group"),
  queueAdd: document.getElementById("queue-add"),
  qSheet: document.getElementById("q-sheet"),
  qFind: document.getElementById("q-find"),
  qSubjects: document.getElementById("q-subjects"),
  qnSheet: document.getElementById("qn-sheet"),
  qnQueue: document.getElementById("qn-queue"),
  qnNumber: document.getElementById("qn-number"),
  qnNote: document.getElementById("qn-note"),
  qnError: document.getElementById("qn-error"),
  qnSave: document.getElementById("qn-save"),
  qnCancel: document.getElementById("qn-cancel"),
  qName: document.getElementById("q-name"),
  qDay: document.getElementById("q-day"),
  qError: document.getElementById("q-error"),
  qSave: document.getElementById("q-save"),
  qCancel: document.getElementById("q-cancel"),
  week: document.getElementById("week"),
  weekBody: document.getElementById("week-body"),
  weekSwitch: document.getElementById("week-switch"),
  weekGroup: document.getElementById("week-group"),
  weekParity: document.getElementById("week-parity"),
  weekRange: document.getElementById("week-range"),
  searchTabs: document.getElementById("search-tabs"),
  teacher: document.getElementById("teacher"),
  teacherRow: document.getElementById("teacher-row"),
  studentFields: document.getElementById("student-fields") || {},
};

let data = null;
let prefs = null;

// Воскресенье — в полосе дней тоже: пар нет, но свои дела бывают. В
// воскресенье открываемся на нём, а не на понедельнике следующей недели.
const baseDate = new Date();

const weekStart = mondayOf(baseDate);

// Показываем текущую неделю и следующую: расписание на послезавтра нужно
// чаще, чем на месяц вперёд, а листать две недели можно одной полосой.
// Полоса дней на главном экране — пять недель вперёд: планировать можно
// до месяца. Напоминания и вкладка «Неделя» — по-прежнему на две недели.
const WEEKS = 5;
const NEAR_WEEKS = 2;

let selectedDay = ((baseDate.getDay() + 6) % 7) + 1;
let selectedWeek = 0;

// Дни двух недель как одна лента: по ней и листаем.
let drumWeeks = WEEKS;

function dayIndex() {
  return selectedWeek * DAYS.length + selectedDay - 1;
}

function setDayIndex(index) {
  selectedWeek = Math.floor(index / DAYS.length);
  // Прошлые недели — отрицательный номер: остаток берём «по кругу».
  selectedDay = (((index % DAYS.length) + DAYS.length) % DAYS.length) + 1;
}

// Сколько недель можно отлистать назад — чтобы отметить пропуски задним числом.
const WEEKS_BACK = 6;

/** Понедельник недели, в которую попадает дата. */
function mondayOf(date) {
  const monday = new Date(date);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return monday;
}

/** Дата дня недели (1 = понедельник); week 0 — текущая, 1 — следующая. */
function dateOfDay(day, week = selectedWeek) {
  const date = new Date(weekStart);
  date.setDate(date.getDate() + week * 7 + day - 1);
  return date;
}

/** ISO-дата по местному времени: toISOString() сдвинул бы день по UTC. */
function isoDate(date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${String(date.getDate()).padStart(2, "0")}`;
}

/**
 * Чётность недели берём из календаря в примечании к расписанию, а не считаем
 * по формуле: первая неделя семестра укорочена, и любая арифметика соврёт.
 * Вне семестра чётности нет — показываем все пары.
 */
function weekParity(weeks, week = selectedWeek) {
  // Чётность — свойство недели, а не дня: считаем по пересечению с
  // Пн–Сб, иначе понедельник 31.08 выпал бы из семестра, начатого 02.09.
  const from = isoDate(dateOfDay(1, week));
  const to = isoDate(dateOfDay(6, week));
  const found = (weeks || []).find((w) => w.from <= to && from <= w.to);
  return found ? found.parity : null;
}

function fail(message) {
  // Ошибку не прячем за заставкой.
  dropSplash();
  els.error.textContent = message;
  const retry = el("button", "primary", t("Попробовать снова"));
  retry.type = "button";
  retry.addEventListener("click", () => location.reload());
  els.error.append(retry);
  els.error.setAttribute("role", "alert");
  els.error.hidden = false;
}

/** Значения из JSON вставляем только как текст — никакого innerHTML. */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

/* ---------- Вузы и факультеты ---------- */

// Каждый факультет — отдельная папка с расписанием (data/<папка>/). ФГП
// МГУ, с которого всё началось, лежит прямо в data/ и остаётся выбором по
// умолчанию: у тех, кто уже пользуется, ничего не меняется.
//
// Номера групп в разных вузах совпадают («101» есть везде), а бот хранит
// отмены, домашку и очереди по номеру группы. Поэтому у всех, кроме ФГП,
// к номеру при загрузке приписывается факультет: «spbu-law/101». Так и
// приложение, и бот различают группы, не зная друг о друге ничего нового.
const DEFAULT_TENANT = "msu-fgp";
const TENANTS_KEY = "schedule.tenants";
let TENANTS = [{ id: DEFAULT_TENANT, university: "МГУ", faculty: "Факультет глобальных процессов", path: "", features: ["mfk", "emails"], short: "ФГП" }];

/**
 * Человек сам выбрал факультет МГУ и группу (или преподавателя). Без выбора
 * tenantId() по умолчанию — МГУ, и МГУ-шное (день донора) видели все новички
 * других вузов.
 */
function chosenMsu() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") || {};
    return String(saved.tenant || DEFAULT_TENANT).startsWith("msu") && Boolean(saved.group || saved.teacher);
  } catch {
    return false;
  }
}

let storedPrefs, storedTenant;
function tenantId() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY) || "{}";
    if (stored !== storedPrefs) {
      storedTenant = JSON.parse(stored)?.tenant || DEFAULT_TENANT;
      storedPrefs = stored;
    }
    return storedTenant;
  } catch {
    return DEFAULT_TENANT;
  }
}

function tenant() {
  const id = tenantId();
  return TENANTS.find((item) => item.id === id) || TENANTS[0];
}

/** Есть ли у факультета возможность: МФК и «слово недели» — не у всех. */
function tenantHas(feature) {
  return (tenant().features || []).includes(feature);
}

/** Путь к файлу данных своего факультета. */
function dataFile(name) {
  const path = tenant().path || "";
  return `data/${path ? `${path}/` : ""}${name}`;
}

/**
 * Смена факультета — это перезапуск приложения с другим расписанием. Голая
 * перезагрузка выглядела как зависание: экран замирал, потом мигал. Теперь
 * поверх выезжает плашка «куда переключаемся», за ней подгружается новое
 * расписание, и только потом страница перезапускается — уже на заставку
 * того же цвета, без белой вспышки.
 */
async function switchTenant(next, { fromSettings = false } = {}) {
  if (!next) return;
  // Из настроек — после перезапуска сразу к выбору группы, а не к
  // приветствию «кто вы» с самого начала.
  if (fromSettings) {
    try {
      localStorage.setItem(AFTER_SWITCH_KEY, "1");
    } catch {}
  }
  // Сменили факультет руками — это уже не тот профиль, что был выбран:
  // отвязываемся, чтобы не переписать его чужим факультетом.
  await restartWith(next.faculty, next.university, next, () => savePrefs({ tenant: next.id }));
}

async function restartWith(title, sub, next, apply) {
  haptic("select");
  const cover = el("div", "switch");
  const box = el("div", "switch-box");
  const ring = el("span", "switch-ring");
  box.append(
    ring,
    el("div", "switch-note", t("Переключаем расписание")),
    el("div", "switch-name", title),
    el("div", "switch-uni", sub)
  );
  cover.append(box);
  document.body.append(cover);
  requestAnimationFrame(() => cover.classList.add("switch--on"));

  apply();
  // Расписание нового факультета успеет лечь в кэш, пока видна плашка:
  // после перезапуска оно откроется сразу. Сеть молчит — не ждём дольше 3 с.
  //
  // Самое долгое при перезапуске — не расписание, а сама страница: пока она
  // и скрипт Telegram не придут из сети, экран пустой и чёрный. Поэтому всё
  // это забираем заранее, под плашкой, и переходим по тому же адресу, что
  // только что скачали: страница встаёт из кэша, а не из сети. Обычная
  // перезагрузка так не умеет — она перепроверяет каждый файл заново.
  const url = new URL(location.href);
  url.searchParams.set("s", Date.now().toString(36));
  // Код «поделились расписанием» уже сработал — второй раз не предлагаем.
  url.searchParams.delete("cfg");
  url.searchParams.delete("grp");
  const quiet = (request) => request.catch(() => null);
  const folder = `data/${next.path ? `${next.path}/` : ""}`;
  const warm = Promise.all([
    quiet(fetch(url.href)),
    quiet(fetch("https://telegram.org/js/telegram-web-app.js", { mode: "no-cors" })),
    quiet(fetch(`${folder}schedule.json`, { cache: "no-cache" })),
    quiet(fetch("data/tenants.json", { cache: "no-cache" })),
  ]);
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  await Promise.all([pause(900), Promise.race([warm, pause(6000)])]);
  haptic("success");
  cover.classList.add("switch--done");
  await pause(260);
  location.replace(url.href);
}

/**
 * Список вузов: сначала тот, что запомнили с прошлого раза, — чтобы не
 * ждать сеть перед расписанием; свежий подтягиваем следом.
 */
async function startupJson(file, timeout) {
  const requests = window.__startData;
  const started = requests?.get(file);
  if (started) {
    requests.delete(file);
    const data = await started;
    if (data) return data;
  }
  const response = await fetch(file, { cache: "no-cache", signal: requestTimeout(timeout) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function loadTenants() {
  const apply = (list) => {
    if (Array.isArray(list) && list.length && list.every((item) => item?.id)) TENANTS = list;
  };
  let cached = false;
  try {
    const saved = JSON.parse(localStorage.getItem(TENANTS_KEY) || "null");
    if (saved) {
      apply(saved);
      cached = true;
    }
  } catch {
    // Испорченная запись — возьмём из сети.
  }
  const fresh = startupJson("data/tenants.json", 5000)
    .then((list) => {
      if (!list) return;
      apply(list);
      try {
        localStorage.setItem(TENANTS_KEY, JSON.stringify(list));
      } catch {
        // Не запомнилось — в следующий раз спросим снова.
      }
    })
    .catch(() => {});
  // Ждём сеть, только если выбранного факультета в памяти нет.
  const chosen = tenantId();
  if (!cached || !TENANTS.some(item => item.id === chosen)) await fresh;
}

/** Приписывает факультет к номерам групп — всем, кроме ФГП. */
function scopeData(schedule) {
  const id = tenant().id;
  if (id === DEFAULT_TENANT) return schedule;
  const scoped = (group) => `${id}/${group}`;
  for (const group of schedule.groups || []) group.id = scoped(group.id);
  for (const lesson of schedule.lessons || []) lesson.group = scoped(lesson.group);
  return schedule;
}

/** Выбор вуза и факультета на экране настроек — когда их больше одного. */
function fillTenants() {
  let row = document.getElementById("tenant-row");
  if (!row) {
    row = el("label");
    row.id = "tenant-row";
    const select = el("select");
    select.id = "tenant";
    // Подсказка для тех, чьего факультета ещё нет: как его добавить.
    const hint = el("div", "tenant-hint");
    hint.id = "tenant-hint";
    hint.hidden = true;
    const send = el("a", "tenant-send", t("Прислать расписание боту"));
    send.href = "https://t.me/FGPshedulebot?start=faculty";
    send.addEventListener("click", (event) => {
      if (!tg?.openTelegramLink) return;
      event.preventDefault();
      tg.openTelegramLink(send.href);
    });
    hint.append(
      el("p", "", t("Расписания вашего факультета пока нет. Пришлите его боту — файлом или ссылкой, с названием вуза и факультета. Добавим и сообщим.")),
      send
    );
    // Сначала вуз, потом факультет: одним списком на сотню строк свой
    // факультет приходилось выискивать пролистыванием.
    const uni = el("select");
    uni.id = "tenant-uni";
    uni.addEventListener("change", () => {
      haptic("light");
      hint.hidden = uni.value !== "";
      // Сам вуз ничего не переключает: расписание грузится, только когда
      // человек нажал на факультет — даже если он в вузе один.
      fillFaculties(uni.value);
    });
    select.addEventListener("change", () => {
      if (select.value === "") {
        hint.hidden = false;
        haptic("light");
        return;
      }
      hint.hidden = true;
      if (select.value === tenant().id) return;
      // Другой факультет — другое расписание целиком: проще начать с
      // чистого листа, чем менять данные под работающим приложением.
      switchTenant(TENANTS.find((item) => item.id === select.value), { fromSettings: true });
    });
    const uniRow = el("label");
    uniRow.id = "tenant-uni-row";
    uniRow.append(el("span", "", t("Вуз")), uni);
    row.append(el("span", "", t("Факультет")), select);
    const anchor = document.getElementById("student-fields") || els.course.closest("label");
    anchor.before(uniRow, row, hint);
  }
  const uni = document.getElementById("tenant-uni");
  const names = [...new Set(TENANTS.map((item) => item.university))];
  // Свой вуз — первым, остальные по алфавиту.
  const own = tenant().university;
  names.sort((x, y) => (y === own) - (x === own) || x.localeCompare(y, "ru"));
  uni.replaceChildren(
    ...names.map((name) => new Option(`${name} · ${TENANTS.filter((item) => item.university === name).length}`, name)),
    new Option(t("Моего вуза нет в списке…"), "")
  );
  uni.value = tenant().university;
  fillFaculties(tenant().university);
  document.getElementById("tenant-hint").hidden = true;
  renderConsent();
}

/** Факультеты выбранного вуза — во второй список. */
function fillFaculties(university) {
  const select = document.getElementById("tenant");
  const row = document.getElementById("tenant-row");
  if (!select || !row) return;
  const list = TENANTS.filter((item) => item.university === university);
  row.hidden = !list.length;
  const options = list
    .slice()
    .sort((x, y) => (x.short || x.faculty).localeCompare(y.short || y.faculty, "ru"))
    // Сначала сокращение — по нему факультет и ищут глазами: «МЭО», «ФГП».
    .map((item) => new Option(item.short ? `${item.short} — ${item.faculty}` : item.faculty, item.id));
  const current = list.some((item) => item.id === tenant().id);
  if (!current && list.length) {
    const ask = new Option(t("— выберите факультет —"), "?");
    ask.disabled = true;
    options.unshift(ask);
  }
  select.replaceChildren(...options, new Option(t("Моего факультета нет в списке…"), ""));
  select.value = current ? tenant().id : list.length ? "?" : "";
}

/** Согласие на обработку данных — под кнопкой «Сохранить», со ссылкой на политику. */
function renderConsent() {
  if (document.getElementById("consent") || !els.save) return;
  const note = el("p", "consent");
  note.id = "consent";
  const link = el("a", "", t("политикой обработки данных"));
  link.href = "privacy.html";
  link.target = "_blank";
  link.rel = "noopener";
  note.append(t("Нажимая «Сохранить», вы соглашаетесь с"), " ", link, ". ", t("Стереть свои данные можно командой /forget в боте."));
  els.save.after(note);
}

/**
 * Идёт ли пара в этот день. Обычная пара повторяется по неделям: каждую,
 * по чётным или по нечётным. Но во многих вузах расписание составлено по
 * датам — «28.09–19.10», «09.11, 23.11» — и каждую неделю пары разные.
 * У такой пары есть список дат (dates), и решает только он.
 */
// The last week may include days after the faculty's final day of classes.
// One-off dates (exams, consultations, rescheduled lessons) are independent.
let termSource, termBounds;
function teachingPeriod() {
  if (termSource === data && termBounds) return termBounds;
  const weeks = (data?.weeks || []).filter(w => w?.from && w.to);
  const dateKey = value => {
    const day = String(value || "").trim().replace(/^(\d{2})\.(\d{2})\.(\d{4})$/, "$3-$2-$1");
    const ms = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(day) : NaN;
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === day ? day : "";
  };
  termSource = data;
  termBounds = {
    from: dateKey(data?.meta?.period?.from) || weeks[0]?.from || "",
    to: dateKey(data?.meta?.period?.to) || weeks.at(-1)?.to || "", weeks
  };
  return termBounds;
}

function outsideClasses(iso) {
  const { from, to, weeks } = teachingPeriod();
  return Boolean((from && iso < from) || (to && iso > to) ||
    (weeks.length && !weeks.some(w => w.from <= iso && iso <= w.to)));
}

function onDate(lesson, parity, iso) {
  if (lesson.dates) return lesson.dates.includes(iso);
  return !outsideClasses(iso) && (lesson.week === "all" || parity === null || lesson.week === parity);
}

function readPrefs() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}

function savePrefs(value) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Приватный режим — настройки просто не переживут перезапуск.
  }
  // Выбранный профиль живёт вместе с настройками: поменяли язык или
  // подгруппу — в профиле то же самое.
  const store = readProfiles();
  const current = store.list.find((profile) => profile.id === store.active);
  const same = (p) => p.prefs && (p.prefs.tenant || DEFAULT_TENANT) === (value.tenant || DEFAULT_TENANT) && (p.prefs.group || "") === (value.group || "") && (p.prefs.teacher || "") === (value.teacher || "");
  if (current && same(current)) {
    current.prefs = value;
    writeProfiles(store);
    return;
  }
  // Каждая выбранная группа (или преподаватель) — сразу профиль: к ней можно
  // вернуться в одно касание, не выбирая заново вуз, факультет и курс.
  if (!value.group && !value.teacher) {
    if (current) writeProfiles({ ...store, active: null });
    return;
  }
  const known = store.list.find(same);
  if (known) {
    known.prefs = value;
    store.active = known.id;
  } else {
    const t0 = TENANTS.find((item) => item.id === (value.tenant || DEFAULT_TENANT));
    const title = value.teacher ? String(value.teacher).split(" ")[0] : String(value.group).replace(/^.*\//, "");
    const name = `${title}${t0?.short ? ` · ${t0.short}` : ""}`.slice(0, 24);
    const id = Date.now().toString(36);
    store.list.push({ id, name, prefs: value, auto: true });
    // Не больше восьми: лишним вытесняем самый старый автоматический.
    while (store.list.length > PROFILES_MAX) {
      const drop = store.list.findIndex((p) => p.auto && p.id !== id);
      store.list.splice(drop >= 0 ? drop : 0, 1);
    }
    store.active = id;
  }
  writeProfiles(store);
}

/* ---------- Профили расписания ---------- */

/**
 * Профиль — это настройки под своим именем: «Моя группа», «Группа друга»,
 * «Второй вуз». Переключение между ними — одно касание вместо того, чтобы
 * каждый раз заново выбирать вуз, курс, группу и языки.
 */
const PROFILES_KEY = "schedule.profiles";
const PROFILES_MAX = 8;

function readProfiles() {
  try {
    const store = JSON.parse(localStorage.getItem(PROFILES_KEY));
    if (store && Array.isArray(store.list)) return store;
  } catch {
    // Испорченная запись — начинаем с пустого списка.
  }
  return { list: [], active: null };
}

function writeProfiles(store) {
  try {
    localStorage.setItem(PROFILES_KEY, JSON.stringify(store));
  } catch {
    // Приватный режим — профили не сохранятся.
  }
}

function switchProfile(profile) {
  const next = TENANTS.find((item) => item.id === profile.prefs?.tenant) || TENANTS[0];
  restartWith(profile.name, [next.university, next.faculty].filter(Boolean).join(" · "), next, () => {
    writeProfiles({ ...readProfiles(), active: profile.id });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profile.prefs || {}));
    } catch {
      // Не записалось — после перезапуска останется прежнее расписание.
    }
  });
}

const SHARE_URL = `${API_URL}/share`;
const BOT_LINK = "https://t.me/FGPshedulebot";

/** Настройки без личного: напоминания у каждого свои. */
function shareablePrefs(value) {
  const { remindMorning, remindBefore, remindAsked, remindWake, remindWakeLead, ...rest } = value || {};
  return rest;
}

/**
 * Поделиться расписанием: настройки уходят боту, тот даёт короткий код, и в
 * Telegram открывается обычное «переслать» со ссылкой. Друг нажимает — и
 * получает это расписание отдельным профилем.
 */
async function shareSchedule(button) {
  if (button.disabled) return;
  button.disabled = true;
  haptic("light");
  const store = readProfiles();
  const current = store.list.find((profile) => profile.id === store.active);
  const name = current?.name || activeGroup()?.title || "";
  try {
    const res = await fetch(SHARE_URL, {
      method: "POST",
      body: JSON.stringify({ initData: tg.initData, name, prefs: shareablePrefs(readPrefs()) }),
    });
    const body = await res.json();
    if (!body.ok) throw new Error(body.error);
    const link = `${BOT_LINK}?start=p_${body.code}`;
    const text = t("Моё расписание — открой, и оно добавится к твоему");
    const share = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
    if (tg?.openTelegramLink) tg.openTelegramLink(share);
    else window.open(share, "_blank", "noopener");
    haptic("success");
  } catch {
    haptic("error");
    tg?.showAlert?.(t("Не получилось создать ссылку. Попробуйте ещё раз."));
  }
  button.disabled = false;
}

const INVITE_URL = `${API_URL}/invite`;

/**
 * Позвать группу: ссылка на расписание этой группы. Кто откроет — сразу
 * получит её расписание, ничего не выбирая. Ссылка у всей группы одна.
 */
async function inviteGroup(button) {
  if (button.disabled) return;
  const group = activeGroup();
  if (!group || prefs.teacher) return;
  button.disabled = true;
  haptic("light");
  try {
    const res = await fetch(INVITE_URL, {
      method: "POST",
      body: JSON.stringify({ tenant: tenantId(), group: group.id, name: group.title }),
    });
    const body = await res.json();
    if (!body.ok) throw new Error(body.error);
    const link = `${BOT_LINK}?start=g_${body.code}`;
    const text = t("Расписание группы {name} — открой, и оно сразу настроится 📅", { name: group.title });
    const share = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
    if (tg?.openTelegramLink) tg.openTelegramLink(share);
    else window.open(share, "_blank", "noopener");
    haptic("success");
  } catch {
    haptic("error");
    tg?.showAlert?.(t("Не получилось создать ссылку. Попробуйте ещё раз."));
  }
  button.disabled = false;
}

/**
 * Открыли по ссылке-приглашению группы. Новичку сразу ставим эту группу;
 * у кого уже своя — предлагаем добавить её отдельным профилем.
 */
async function acceptInvite() {
  const code = new URLSearchParams(location.search).get("grp");
  if (!/^[a-z0-9]{8}$/.test(code || "")) return;
  let body = null;
  try {
    body = await (await fetch(`${SHARE_URL}?code=${code}`)).json();
  } catch {
    return;
  }
  const wanted = body?.ok && body.prefs;
  if (!wanted?.tenant || !wanted.group) return;
  const mine = readPrefs();
  if (mine.tenant === wanted.tenant && mine.group === wanted.group) return;
  const next = TENANTS.find((item) => item.id === wanted.tenant);
  if (!next) return;
  const name = String(body.name || "").slice(0, 40);
  if (!activeGroup()) {
    await restartWith(name || next.faculty, `${next.university} · ${next.short || next.faculty}`, next, () =>
      savePrefs({ ...mine, tenant: wanted.tenant, group: wanted.group, teacher: undefined })
    );
    return;
  }
  const store = readProfiles();
  if (store.list.length >= PROFILES_MAX) return;
  const add = () => {
    const fresh = readProfiles();
    if (!fresh.active && fresh.list.length < PROFILES_MAX - 1) {
      fresh.list.push({ id: `${Date.now().toString(36)}m`, name: t("Моё расписание"), prefs: readPrefs() });
    }
    const profile = { id: Date.now().toString(36), name: name || t("Группа"), prefs: { tenant: wanted.tenant, group: wanted.group } };
    fresh.list.push(profile);
    writeProfiles(fresh);
    switchProfile(profile);
  };
  const question = t("Добавить расписание группы «{name}» отдельным профилем?", { name: name || next.faculty });
  if (tg?.showConfirm) tg.showConfirm(question, (yes) => yes && add());
  else if (window.confirm(question)) add();
}

/** Открыли по ссылке друга: предлагаем добавить его расписание профилем. */
async function acceptShared() {
  const code = new URLSearchParams(location.search).get("cfg");
  if (!/^[a-z0-9]{8}$/.test(code || "")) return;
  let body = null;
  try {
    body = await (await fetch(`${SHARE_URL}?code=${code}`)).json();
  } catch {
    return;
  }
  if (!body?.ok || !body.prefs) return;
  const store = readProfiles();
  if (store.list.length >= PROFILES_MAX) {
    tg?.showAlert?.(t("Профилей уже максимум — удалите один в настройках и откройте ссылку снова."));
    return;
  }
  const name = String(body.name || "").slice(0, 24) || t("Расписание друга");
  const add = () => {
    const fresh = readProfiles();
    // Своё расписание не должно пропасть: если оно ещё не профиль — делаем.
    if (!fresh.active && activeGroup() && fresh.list.length < PROFILES_MAX - 1) {
      fresh.list.push({ id: `${Date.now().toString(36)}m`, name: t("Моё расписание"), prefs: readPrefs() });
    }
    const profile = { id: Date.now().toString(36), name, prefs: body.prefs };
    fresh.list.push(profile);
    writeProfiles(fresh);
    switchProfile(profile);
  };
  const question = t("Добавить расписание «{name}» отдельным профилем?", { name });
  if (tg?.showConfirm) tg.showConfirm(question, (yes) => yes && add());
  else if (window.confirm(question)) add();
}

/** Выбор шрифта цифр: три плитки с живым примером времени. */
function fillDigits() {
  if (!els.picker) return;
  let box = document.getElementById("digits");
  if (!box) {
    box = el("div", "profiles digits");
    box.id = "digits";
    (document.getElementById("profiles") || els.picker.querySelector(".bar")).after(box);
  }
  const nodes = [];
  for (const pick of FONT_PICKS) {
    const row = el("div", "profiles-row");
    for (const [id, title] of Object.entries(DIGITS)) {
      const chip = el("button", id === fontStyle(pick) ? "chip chip--on digits-chip" : "chip digits-chip");
      chip.type = "button";
      chip.dataset[pick.attr] = id;
      chip.append(el("span", "digits-sample", pick.sample()), el("span", "digits-title", id === "modern" ? dashboardCopy(title, "Modern", "现代", "모던") : t(title)));
      chip.addEventListener("click", () => {
        haptic("light");
        try {
          localStorage.setItem(pick.key, id);
        } catch {
          // Не сохранилось — выбор проживёт до закрытия.
        }
        document.body.dataset[pick.attr] = id;
        fillDigits();
        pickDayFonts();
        refitDate();
      });
      row.append(chip);
    }
    const title = el("div", "profiles-title", t(pick.title));
    if (nodes.length) title.classList.add("profiles-title--next");
    nodes.push(title, row);
  }
  // Тема: как в Telegram, светлая или тёмная.
  const themes = el("div", "profiles-row");
  for (const [id, name] of Object.entries(SCHEMES)) {
    const chip = el("button", id === scheme() ? "chip chip--on digits-chip scheme-chip" : "chip digits-chip scheme-chip");
    chip.type = "button";
    chip.dataset.scheme = id;
    chip.append(el("span", "scheme-dot"), el("span", "digits-title", t(name)));
    chip.addEventListener("click", () => {
      haptic("light");
      try {
        if (id === "auto") localStorage.removeItem(SCHEME_KEY);
        else localStorage.setItem(SCHEME_KEY, id);
      } catch {
        // Не сохранилось — выбор проживёт до закрытия.
      }
      smoothLook(() => {
        applyScheme(id);
        rememberLook();
        fillDigits();
      });
    });
    themes.append(chip);
  }
  const themeTitle = el("div", "profiles-title profiles-title--next", t("Светлая или тёмная"));
  nodes.push(themeTitle, themes);

  // Цветовые темы — плитками с образцом цвета.
  const colors = el("div", "look-themes");
  const current = colorTheme();
  for (const [id, name, [a, b]] of COLOR_THEMES) {
    if (id === "msu" && !inMsu()) continue;
    const chip = el("button", id === current ? "look-theme look-theme--on" : "look-theme");
    chip.type = "button";
    chip.setAttribute("aria-pressed", String(id === current));
    const swatch = el("span", "look-swatch");
    swatch.style.background = `linear-gradient(135deg, ${a} 0 50%, ${b} 50% 100%)`;
    chip.append(swatch, el("span", "look-name", t(name)));
    chip.addEventListener("click", () => {
      haptic(id ? "success" : "light");
      try {
        localStorage.setItem(COLOR_KEY, id);
        // Примерка темы владельцем (блок «Темы — видите только вы») сильнее
        // любого выбора, и плитки у него «не работали». Выбрал плитку — примерку
        // снимаем.
        localStorage.removeItem(OWNER_THEME_KEY);
      } catch {
        // Не сохранилось — выбор проживёт до закрытия.
      }
      smoothLook(() => {
        applyTheme();
        fillDigits();
        fillOwnerThemes();
      });
    });
    colors.append(chip);
  }
  nodes.push(el("div", "profiles-title profiles-title--next", t("Цвет акцента")), colors);

  // Эффекты: объём и свет. «Авто» сам решает по телефону.
  const fxMode = (() => {
    try {
      return localStorage.getItem("schedule.fx") || "auto";
    } catch {
      return "auto";
    }
  })();
  const fxRow = el("div", "look-fx");
  for (const [id, label] of [["auto", t("Авто")], ["on", t("Максимум")], ["off", t("Выкл")]]) {
    const chip = el("button", id === fxMode ? "chip chip--on" : "chip", label);
    chip.type = "button";
    chip.addEventListener("click", () => {
      haptic("select");
      loadFx();
      const apply = () => window.FX?.set(id);
      if (window.FX) apply();
      else {
        try {
          localStorage.setItem("schedule.fx", id === "auto" ? "" : id);
        } catch {
          // Без памяти — до перезапуска.
        }
        document.documentElement.dataset.fx = id === "off" ? "off" : "css";
      }
      for (const c of fxRow.children) c.classList.toggle("chip--on", c === chip);
    });
    fxRow.append(chip);
  }
  nodes.push(
    el("div", "profiles-title profiles-title--next", t("Эффекты")),
    fxRow,
    el("p", "hint", t("Объём и мягкий свет. «Авто» включает шейдер только на мощных телефонах и сам отключает, если начнёт подлагивать."))
  );
  if (grantedTheme && !(grantedTheme === "volunteer" && volunteerOff())) {
    nodes.push(el("p", "hint", t("Сейчас надета выданная тема — она сильнее. Выбранная включится, когда её снимут.")));
  }

  // Фон, вид карточек и галочки — из старого блока «Оформление», сюда же.
  const rest = document.getElementById("decor-row");
  if (rest) {
    const extra = el("div", "look-extra");
    for (const node of [...rest.children]) {
      if (node.tagName !== "LEGEND") extra.append(node);
    }
    rest.remove();
    box.dataset.extra = "1";
    box._extra = extra;
  }
  if (box._extra) nodes.push(box._extra);
  box.replaceChildren(el("div", "look-head", t("Оформление")), ...nodes);
}

/** Блок профилей вверху настроек. edit: { id } — открыто поле названия. */
function fillProfiles(edit = null) {
  if (!els.picker) return;
  let box = document.getElementById("profiles");
  if (!box) {
    box = el("div", "profiles");
    box.id = "profiles";
    els.picker.querySelector(".bar").after(box);
  }
  const store = readProfiles();
  const configured = Boolean(activeGroup());
  // Пока нечего ни сохранять, ни переключать — блок не нужен.
  box.hidden = !configured && !store.list.length;
  if (box.hidden) return;

  const nodes = [el("div", "profiles-title", t("Профили"))];
  const row = el("div", "profiles-row");
  for (const profile of store.list) {
    const on = profile.id === store.active;
    const chip = el("button", on ? "chip chip--on" : "chip", profile.name);
    chip.type = "button";
    chip.addEventListener("click", () => {
      haptic("light");
      // Свой профиль — правим название, чужой — переключаемся на него.
      if (on) fillProfiles(edit?.id === profile.id ? null : { id: profile.id });
      else switchProfile(profile);
    });
    row.append(chip);
  }
  if (configured && store.list.length < PROFILES_MAX) {
    const add = el("button", "chip chip--add", t(store.list.length ? "＋ Новый профиль" : "＋ Сохранить как профиль"));
    add.type = "button";
    add.addEventListener("click", () => {
      haptic("light");
      fillProfiles(edit && !edit.id ? null : { id: null });
    });
    row.append(add);
  }
  if (configured && tg?.initData) {
    const share = el("button", "chip chip--share", t("↗ Поделиться"));
    share.type = "button";
    share.addEventListener("click", () => shareSchedule(share));
    row.append(share);
    if (!prefs.teacher) {
      const invite = el("button", "chip chip--share", t("👥 Позвать группу"));
      invite.type = "button";
      invite.addEventListener("click", () => inviteGroup(invite));
      row.append(invite);
    }
  }
  nodes.push(row);

  if (edit) {
    const current = store.list.find((profile) => profile.id === edit.id);
    const form = el("div", "profiles-form");
    const input = el("input", "profiles-name");
    input.type = "text";
    input.maxLength = 24;
    input.placeholder = t("Название профиля");
    input.value = current ? current.name : store.list.length ? "" : activeGroup()?.title || "";
    const save = el("button", "profiles-save", t("Сохранить"));
    save.type = "button";
    const commit = () => {
      const name = input.value.trim().slice(0, 24);
      if (!name) return input.focus();
      const fresh = readProfiles();
      if (current) {
        const target = fresh.list.find((profile) => profile.id === current.id);
        if (target) target.name = name;
      } else {
        // Текущая группа уже сохранена сама — просто даём ей имя.
        const now = readPrefs();
        const known = fresh.list.find((p) => p.prefs && (p.prefs.tenant || DEFAULT_TENANT) === (now.tenant || DEFAULT_TENANT) && (p.prefs.group || "") === (now.group || "") && (p.prefs.teacher || "") === (now.teacher || ""));
        if (known) {
          known.name = name;
          delete known.auto;
          fresh.active = known.id;
        } else {
          const id = Date.now().toString(36);
          fresh.list.push({ id, name, prefs: now });
          fresh.active = id;
        }
      }
      writeProfiles(fresh);
      haptic("success");
      fillProfiles();
    };
    save.addEventListener("click", commit);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") commit();
    });
    form.append(input, save);
    if (current) {
      const remove = el("button", "profiles-remove", t("Удалить"));
      remove.type = "button";
      remove.addEventListener("click", () => {
        const fresh = readProfiles();
        // Удаляется только имя: само расписание остаётся на экране как было.
        writeProfiles({ list: fresh.list.filter((profile) => profile.id !== current.id), active: null });
        haptic("light");
        fillProfiles();
      });
      form.append(remove);
    }
    nodes.push(form);
    requestAnimationFrame(() => input.focus());
  } else if (!store.list.length) {
    nodes.push(el("p", "hint", t("Сохраните эти настройки под именем — и переключайтесь между своей группой, группой друга или другим вузом в одно касание.")));
  } else if (store.active) {
    nodes.push(el("p", "hint", t("Нажмите на выбранный профиль, чтобы переименовать или удалить. Новый профиль — копия текущих настроек: назовите его и смените вуз или группу ниже.")));
  }
  box.replaceChildren(...nodes);
}

function groupById(id) {
  return data.groups.find((g) => g.id === id) || null;
}

const PLANNER_GROUP = { id: "planner", title: "Мои дела", planner: true, course: null, level: "свои дела" };

/** Подпись в шапке: «Группа 311гэу», фамилия преподавателя или «Мои дела». */
function groupLabel(group) {
  if (group.planner) return t("Мои дела");
  return group.teacher ? group.title : t("Группа {g}", { g: group.title });
}

/**
 * Что показываем: группу студента или расписание преподавателя. У
 * преподавателя «группа» ненастоящая — ключ «Фамилия И.О.» из PDF.
 */
function activeGroup() {
  // Настройки ещё не загружены (салют и другие отложенные задачи могут
  // сработать раньше) — группы пока нет.
  if (!prefs) return null;
  // Только свои дела: человек нигде не учится. Пар нет, вуз не нужен —
  // приложение работает как личный ежедневник.
  if (prefs.planner) return PLANNER_GROUP;
  if (prefs.teacher) {
    return { id: `teacher:${prefs.teacher}`, title: prefs.teacherName || prefs.teacher, teacher: prefs.teacher };
  }
  return groupById(prefs.group);
}

/**
 * Как записать заход преподавателя. Раньше режим преподавателя вообще не
 * отмечался при открытии, и такого человека нельзя было найти в /who.
 */
function teacherVisit(key) {
  return { id: `преп:${key}`, course: null, level: "преподаватель" };
}

/** Все преподаватели из расписания: ключ «Фамилия И.О.», по алфавиту. */
function allTeachers() {
  const keys = new Set();
  for (const lesson of data.lessons) for (const person of teachersOf(lesson.teacher)) keys.add(person.key);
  return [...keys].sort((a, b) => a.localeCompare(b, "ru"));
}

/* ---------- Преподаватель на нескольких факультетах ----------
 * Многие ведут пары на двух-трёх факультетах вуза. Указатель
 * data/teacher-map.json (собирает tools/teacher_map.py) говорит, на каких
 * ещё факультетах встречается фамилия, — подгружаем только их расписания и
 * добавляем пары с подписью факультета. Звонки и чётность у факультетов
 * свои, поэтому у чужих пар сразу проставлены время и даты.
 */
let foreignFor = "";

async function loadForeignTeacher() {
  const key = prefs.teacher;
  if (!key || foreignFor === key || !data) return;
  foreignFor = key;
  data.lessons = data.lessons.filter((l) => !l.foreign);
  const here = tenant();
  let added = 0;
  try {
    const res = await fetch("data/teacher-map.json", { cache: "no-cache" });
    const map = res.ok ? await res.json() : {};
    const ids = (map[here.university]?.[key] || []).filter((id) => id !== here.id);
    for (const id of ids) {
      const other = TENANTS.find((item) => item.id === id);
      if (!other) continue;
      const got = await fetch(`data/${other.path ? `${other.path}/` : ""}schedule.json`, { cache: "no-cache" });
      if (!got.ok || foreignFor !== key) continue;
      const lessons = foreignLessons(await got.json(), other, key);
      data.lessons.push(...lessons);
      added += lessons.length;
    }
  } catch (error) {
    console.error(error);
  }
  if (added && prefs.teacher === key && !els.schedule.hidden) showSchedule();
}

function foreignLessons(schedule, other, key) {
  const bells = new Map((schedule.bells || []).map((b) => [b.n, b]));
  const titles = new Map((schedule.groups || []).map((g) => [g.id, g.title]));
  const short = other.short || other.faculty;
  const out = [];
  for (const lesson of schedule.lessons || []) {
    if (!teachersOf(lesson.teacher).some((p) => p.key === key)) continue;
    const bell = bells.get(lesson.slot);
    const start = lesson.start || bell?.start;
    const end = lesson.end || bell?.end;
    if (!start || !end) continue;
    out.push({
      ...lesson,
      group: `${other.id}/${lesson.group}`,
      groupLabel: `${short} · ${titles.get(lesson.group) || lesson.group}`,
      start,
      end,
      slot: nearestSlot(start, end),
      dates: lesson.dates || weekDates(schedule.weeks, lesson.day, lesson.week),
      foreign: other.id,
    });
  }
  return out;
}

/** Своя пара, с которой чужая совпадает по времени больше всего. */
function nearestSlot(start, end) {
  const from = minutes(start);
  const to = minutes(end);
  let best = data.bells[0];
  let score = -Infinity;
  for (const bell of data.bells) {
    const overlap = Math.min(to, minutes(bell.end)) - Math.max(from, minutes(bell.start));
    const value = overlap > 0 ? overlap : -Math.abs(minutes(bell.start) - from);
    if (value > score) [best, score] = [bell, value];
  }
  return best.n;
}

/** Даты дня недели в неделях нужной чётности по календарю чужого факультета. */
function weekDates(weeks, day, parity) {
  const out = [];
  for (const week of weeks || []) {
    if (parity && parity !== "all" && week.parity !== parity) continue;
    const date = mondayOf(new Date(`${week.from}T12:00:00`));
    date.setDate(date.getDate() + day - 1);
    const value = isoDate(date);
    if (value >= week.from && value <= week.to) out.push(value);
  }
  return out;
}

/* ---------- Сессия ----------
 * Экзамены, зачёты и консультации — те же занятия расписания, только с
 * датами и особым видом («экзамен», «семинар+зачет», «консультации перед
 * экзаменом»). Собираем ближайшие и показываем отдельным окном, а за две
 * недели до первого экзамена — плашкой над расписанием.
 */
const EXAM_BANNER_DAYS = 14;
let examSheet = null;
let examBox = null;

// Печатные формы вузов используют и полные виды, и «консэкз», «зач.» и «экз».
function assessmentKind(text) {
  if (/консультац|^конс(?:экз)?[.]?$/.test(text)) return t("Консультация");
  if (/защит/.test(text)) return t("Защита");
  if (/экзам|^экз[.]?$/.test(text)) return t("Экзамен");
  if (/зач[её]т|^зач[.]?$/.test(text)) return t("Зачёт");
  if (/аттестац/.test(text)) return t("Аттестация");
  return "";
}

function examKind(lesson) {
  const type = (lesson.type || "").trim().toLowerCase();
  if (/консультаци[ия] (?:текущ|по кр)/.test(type)) return "";
  const kind = assessmentKind(type);
  if (kind) return kind;
  // В обычных парах «Защита информации» и «Аттестация объектов» — названия дисциплин.
  // Признаём только самостоятельную пометку или явно названную защиту работы.
  const tags = (lesson.subject || "").toLowerCase().split(/[,(;:—–]/);
  for (const piece of tags) {
    const tag = piece.trim().replace(/[).]+$/, "");
    if (/^(?:экзамен|зач[её]т(?: с оценкой)?|консультация(?: перед экзаменом)?|(?:(?:итоговая |государственная |промежуточная )+)?аттестация)$/.test(tag)
        || /^защита (?:вкр|практики|(?:производственной|учебной) практики|курсовой|диплома)(?: |$)/.test(tag)) {
      return assessmentKind(tag);
    }
  }
  return "";
}

const SESSION_ELECTIVE = /^(?:(?:(?:дисциплина|курс)\s+)?по выбору|дв)\s*[·:—–-]\s*/i;
const SESSION_MFK = /^(?:мфк|межфакультетский курс)\s*[·:—–-]\s*/i;

function sessionCourseKey(subject) {
  return subject.toLowerCase().replace(/ё/g, "е")
    .replace(SESSION_ELECTIVE, "").replace(SESSION_MFK, "")
    .replace(/^(?:экзамен|зачет|консультация)\s*[:·—–-]\s*/i, "")
    .replace(/\s*\((?:акад\.|проф\.|доц\.|ст\.\s*пр|пр\.|преп\.|экзамен|зачет|консультация).*/i, "")
    .replace(/\s*[,·:—–-]\s*(?:экзамен|зачет|консультация)\s*$/i, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

const sessionElectivesByData = new WeakMap();
function groupSessionElectives(groupId) {
  let groups = sessionElectivesByData.get(data.lessons);
  if (!groups) {
    groups = new Map();
    for (const lesson of data.lessons) {
      if (lesson.elective !== ELECTIVE) continue;
      if (!groups.has(lesson.group)) groups.set(lesson.group, new Set());
      groups.get(lesson.group).add(sessionCourseKey(lesson.subject));
    }
    sessionElectivesByData.set(data.lessons, groups);
  }
  return groups.get(groupId);
}

const sessionMfkByCatalog = new WeakMap();
function selectedSessionCourse(lesson, groupId) {
  const subject = lesson.subject || "";
  const key = sessionCourseKey(subject);
  if (lesson.mfkId != null) return (prefs.mfk || []).some((id) => String(id) === String(lesson.mfkId));
  if (mfkAvailable()) {
    let catalog = MFK_LIST && sessionMfkByCatalog.get(MFK_LIST);
    if (MFK_LIST && !catalog) {
      catalog = new Map();
      for (const course of MFK_LIST) {
        const title = sessionCourseKey(course.title);
        if (!catalog.has(title)) catalog.set(title, []);
        catalog.get(title).push(course.id);
      }
      sessionMfkByCatalog.set(MFK_LIST, catalog);
    }
    const ids = catalog?.get(key);
    if ((ids && datedAssessment(lesson)) || SESSION_MFK.test(subject) || MFK_SLOT.test(subject) || /мфк/i.test(lesson.type || "")) {
      return Boolean(ids?.some((id) => (prefs.mfk || []).some((mine) => String(mine) === String(id))));
    }
  }
  if (MFK_SLOT.test(subject) || /мфк/i.test(lesson.type || "")) {
    return (prefs.electives || []).includes(subject);
  }
  if (lesson.elective === ELECTIVE || SESSION_ELECTIVE.test(subject) || groupSessionElectives(groupId)?.has(key)) {
    return (prefs.electives || []).some((name) => sessionCourseKey(name) === key);
  }
  return true;
}

// Дата общая для курса, но опубликованное время относится только к указанному преподавателю.
function sessionWithTeacherTime(lesson) {
  const announced = new Set(teachersOf(lesson.teacher).map((person) => person.key));
  const roster = languageTeachers(lesson.group, lesson.subject, prefs.mainGroup);
  const choice = prefs.pick?.group === lesson.group && prefs.pick.teachers?.[lesson.subject];
  const assigned = choice ? teachersOf(choice).map((person) => person.key) : [...roster];
  const knowsTime = prefs.mainGroup != null || choice
    ? assigned.some((key) => announced.has(key) && (!roster.size || roster.has(key)))
    : assigned.length > 0 && assigned.every((key) => announced.has(key));
  if (knowsTime) return studentLanguageLesson(lesson);
  return studentLanguageLesson({ ...lesson, slot: null, start: "", end: "", room: "", teacher: "" });
}

function projectSessionLessons(group, day) {
  if (group.teacher || group.planner || tenantId() !== "msu-fgp") return [];
  const projected = (window.fgpWinterSession || [])
    .filter((event) => (!day || event.day === day) && event.groups.includes(group.id) && selectedSessionCourse(event, group.id))
    .map((event) => {
      const bell = event.start && (data.bells.find((b) => minutes(b.end) > minutes(event.start)) || data.bells.at(-1));
      const full = event.subject.replace(SESSION_ELECTIVE, "");
      const details = /^(.*?)\s+\(((?:проф\.|доц\.|ст\.\s*пр|пр\.|преп\.|акад\.)[^()]*)\)(?:\s*[-–—]\s*ауд\.\s*(.+))?$/.exec(full);
      const lesson = {
        group: group.id, subgroup: event.subgroup, subject: details ? details[1] : full, type: event.kind,
        elective: SESSION_ELECTIVE.test(event.subject) ? ELECTIVE : null,
        dates: [event.day], start: event.start || "", end: event.end || "", slot: event.start ? bell?.n || 1 : null,
        room: event.room || details?.[3] || "", teacher: event.teacher || details?.[2] || "", sessionProject: true, sessionFinal: !!event.confirmed,
      };
      return event.timeForListedTeacherOnly ? sessionWithTeacherTime(lesson) : studentLanguageLesson(lesson);
    }).filter(Boolean);
  if (!projected.some((entry) => !entry.start)) return projected;
  const timed = projected.filter((entry) => entry.start).concat(
    lessonsOf(group.id).filter((entry) => datedAssessment(entry) && (entry.start || entry.slot) && matchesPrefs(entry))
  );
  return projected.filter((entry) => entry.start || !timed.some((other) =>
    other.dates.includes(entry.dates[0]) && !lessonCancelOn(other, entry.dates[0]) &&
    examKind(other) === examKind(entry) && sessionCourseKey(other.subject) === sessionCourseKey(entry.subject)));
}

function datedAssessment(lesson) {
  return lesson.dates?.length ? examKind(lesson) : "";
}

// Ключ исходной строки одинаков в графике и в расписании дня, даже после замены аудитории.
function sessionTargetKey(lesson) {
  return JSON.stringify([lesson.slot, lesson.subject, lesson.type, lesson.start, lesson.end, lesson.room,
    prefs.teacher ? null : lesson.teacher]);
}

/** События сессии из расписания выбранной группы или преподавателя. */
function sessionExams(includePast = false) {
  const group = activeGroup();
  if (!group || !data) return [];
  const now = new Date();
  const today = isoDate(now);
  const clock = now.getHours() * 60 + now.getMinutes();
  const bells = new Map(data.bells.map((b) => [b.n, b]));
  const own = group.teacher
    ? rowsForTeacher(group.teacher)
    : lessonsOf(group.id).filter((l) => l.dates?.length && matchesPrefs(l, false));
  const seen = new Set();
  const out = [];
  for (const lesson of [...own, ...projectSessionLessons(group)]) {
    const kind = datedAssessment(lesson);
    if (!kind) continue;
    for (const day of lesson.dates) {
      const changed = lesson.sessionProject ? lesson : withChange(lesson, new Date(day + "T12:00:00"));
      const effective = group.teacher || lesson.sessionProject ? changed : studentLanguageLesson(changed);
      if (!effective) continue;
      const time = timesOf(effective, bells);
      const past = day < today || (day === today && Boolean(time?.end) && minutes(time.end) <= clock);
      if ((!includePast && past) || lessonCancelOn(lesson, day)) continue;
      const key = [day, time?.start, time?.end, lesson.subject, kind, lesson.room, lesson.teacher].join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ day, past, target: sessionTargetKey(lesson), start: time?.start || "", end: time?.end || "", subject: (effective.languageTitle || lesson.subject) + (lesson.sessionProject && !lesson.sessionFinal ? " · " + t("Проект") : ""), kind, room: effective.room || "", teacher: effective.teacher || "" });
    }
  }
  return out.sort((a, b) => (a.day + a.start).localeCompare(b.day + b.start));
}

function daysTill(day) {
  return daysUntil(day);
}

function tillLabel(n) {
  if (n === 0) return t("сегодня");
  if (n === 1) return t("завтра");
  if (LANG !== "ru") return t("через {n} дн.", { n });
  const tens = n % 100;
  const ones = n % 10;
  const word = tens >= 11 && tens <= 14 ? "дней" : ones === 1 ? "день" : ones >= 2 && ones <= 4 ? "дня" : "дней";
  return `через ${n} ${word}`;
}

/** Плашка над расписанием: ближайший экзамен в пределах двух недель. */
function renderExamBanner() {
  if (!examBox) {
    examBox = el("div", "exam-box");
    (document.getElementById("remind-ask") || els.days).before(examBox);
  }
  if (prefs.planner) {
    examBox.replaceChildren();
    return;
  }
  const next = sessionExams().find((e) => e.kind !== t("Консультация"));
  const days = next ? daysTill(next.day) : null;
  // The selected day already contains the full event card. The red countdown
  // remains a shortcut to the session sheet on every day.
  if (!next || days > EXAM_BANNER_DAYS || (next.day === isoDate(dateOfDay(selectedDay)) && !prefs.teacher)) {
    examBox.replaceChildren();
    return;
  }
  const card = el("button", `exam-banner${days <= 3 ? " exam-banner--soon" : ""}`);
  card.type = "button";
  const date = el("time", "exam-date", SHORT_DATE.format(new Date(next.day + "T12:00:00")));
  date.dateTime = next.day;
  card.append(
    date,
    el("span", "exam-text", `${next.kind} · ${tr(next.subject)}`),
    el("span", "exam-till", tillLabel(days))
  );
  card.addEventListener("click", () => {
    haptic("light");
    openExams();
  });
  if (!examBox.firstElementChild?.isEqualNode(card)) examBox.replaceChildren(card);
}

function openExams() {
  if (!data) return;
  if (!examSheet) {
    examSheet = el("div", "sheet-backdrop session-backdrop");
    examSheet.hidden = true;
    const sheet = el("div", "sheet sheet--abs sheet--exams");
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    const top = el("div", "sheet-top");
    const close = el("button", "icon", "×");
    close.type = "button";
    close.setAttribute("aria-label", t("Закрыть"));
    close.addEventListener("click", () => closeExams());
    const title = el("h2", "", t("Сессия"));
    title.id = "session-title";
    sheet.setAttribute("aria-labelledby", title.id);
    top.append(title, close);
    sheet.append(top, el("div", "exam-body"));
    examSheet.append(sheet);
    examSheet.addEventListener("click", (event) => {
      if (event.target === examSheet) closeExams();
    });
    examSheet.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeExams();
    });
    document.body.append(examSheet);
  }
  renderExams();
  presentSheet(examSheet, {resetScroll:true});
  // Wait until the first layout rather than forcing a reflow as the list mounts.
  const back = examSheet;
  requestAnimationFrame(() => {
    if (sheetRuns.get(back)?.phase === "closing" || back.hidden || document.activeElement !== document.body) return;
    back.querySelector(".sheet-top button")?.focus({ preventScroll:true });
  });
}

function closeExams(afterClose) {
  if (!examSheet || examSheet.hidden || examSheet.classList.contains("sheet-backdrop--out")) return;
  haptic("light");
  slideSheetAway(examSheet, afterClose);
}

function focusSessionTarget(key, scroll) {
  const target = Array.from(els.lessons.querySelectorAll("[data-session-target]"))
    .find((node) => node.dataset.sessionTarget === key);
  if (!target) return;
  const details = target.closest("details");
  if (details) details.open = true;
  target.tabIndex = -1;
  target.focus({ preventScroll: true });
  if (scroll) {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduce ? "instant" : "smooth", block: "center" });
  }
}

function sessionCard(exam, featured) {
  const date = new Date(`${exam.day}T12:00:00`);
  const card = el("button", featured ? "session-feature" : "session-event");
  card.type = "button";
  if (featured) {
    const tile = el("span", "session-date-tile");
    tile.append(el("span", "", date.toLocaleDateString(LOCALE, { month: "short" })), el("b", "", String(date.getDate())));
    card.append(tile);
  }
  const detail = el("span", "session-detail");
  detail.append(el("span", "session-kind", featured ? `${exam.kind} · ${tillLabel(daysTill(exam.day))}` : exam.kind), el("strong", "session-subject", tr(exam.subject)));
  const timing = [featured && FULL_DAY.format(date), [exam.start, exam.end].filter(Boolean).join("–") || "?"].filter(Boolean).join(" · ");
  if (timing) detail.append(el("span", "session-time", timing));
  const location = [exam.room, teacherTitle(exam.teacher)].filter(Boolean).join(" · ");
  if (location) detail.append(el("span", "session-location", location));
  card.append(detail);
  const arrow = el("span", "session-arrow", "›");
  arrow.setAttribute("aria-hidden", "true");
  card.append(arrow);
  card.title = t("Открыть день");
  card.addEventListener("click", () => {
    const day = ((date.getDay() + 6) % 7) + 1;
    const week = weekOfDate(date);
    if (exam.past) {
      closeExams();
      openMonthDay(activeGroup(), day, week);
      return;
    }
    closeExams(() => {
      selectedWeek = week;
      selectedDay = day;
      openTab("schedule", { scrollToTop: false });
      focusSessionTarget(exam.target, true);
    });
  });
  return card;
}

async function openExamMaterials(body) {
  const back = el("button", "session-send", t("Назад к сессии"));
  back.type = "button";
  back.onclick = renderExams;
  const list = el("div", "session-materials");
  body.replaceChildren(back, el("h3", "session-day-name", t("Регламенты и билеты")), list);
  list.append(el("p", "session-empty-copy", t("Загрузка…")));
  try {
    const response = await fetch(new URL("data/fgp-exam-materials.json", document.baseURI));
    if (!response.ok) throw new Error();
    const subjects = await response.json();
    list.replaceChildren();
    if (!subjects.length) list.append(el("p", "session-empty-copy", t("Материалы 3-го курса пока не добавлены.")));
    for (const subject of subjects) {
      list.append(el("h4", "session-day-name", subject.name));
      for (const item of subject.documents) {
        const details = el("details", "session-material");
        details.append(el("summary", "session-send", item.title));
        for (const paragraph of item.paragraphs) details.append(el("p", "session-empty-copy", paragraph));
        if (item.file) {
          const link = el("a", "session-send", t("Открыть оригинал"));
          link.href = item.file;
          link.target = "_blank";
          link.rel = "noopener";
          details.append(link);
        }
        list.append(details);
      }
    }
  } catch {
    list.replaceChildren(el("p", "session-empty-copy", t("Не удалось загрузить материалы.")));
    const retry = el("button", "session-send", t("Попробовать снова"));
    retry.onclick = () => openExamMaterials(body);
    list.append(retry);
  }
}

function scheduleControlIcon(path) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "22");
  svg.setAttribute("height", "22");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = '<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" d="' + path + '"/>';
  return svg;
}

function renderExams() {
  const body = examSheet.querySelector(".exam-body");
  body.replaceChildren();
  const exams = sessionExams(true);
  const group = activeGroup();
  if (group) body.append(el("div", "session-group", group.title || group.id));
  if (tenantId() === "msu-fgp" && Number(group?.course) === 3) {
    const materials = el("button", "exam-guide");
    materials.append(scheduleControlIcon("M5 3h10l4 4v14H5z M14 3v5h5 M9 12h6 M9 16h4"),
      el("span", "", t("Регламенты и билеты")), scheduleControlIcon("M9 6l6 6-6 6"));
    materials.type = "button";
    materials.addEventListener("click", () => openExamMaterials(body));
    materials.hidden = true;
    body.append(materials);
    fetch(new URL("data/fgp-exam-materials.json", document.baseURI), { signal: requestTimeout(5000) })
      .then(response => response.ok ? response.json() : [])
      .then(subjects => {
        if (subjects.some(subject => subject.documents?.length)) materials.hidden = false;
      }).catch(() => {});
  }
  if (!exams.length) {
    body.append(el("h3", "session-empty-title", t("Экзаменов в расписании пока нет")),
      el("p", "session-empty-copy", t("Когда вуз выложит расписание сессии, экзамены и зачёты появятся здесь сами. Если ваш факультет присылает сессию файлом — пришлите его боту.")));
    const send = el("a", "session-send", t("Прислать расписание боту"));
    send.href = "https://t.me/FGPshedulebot?start=faculty";
    send.addEventListener("click", (event) => {
      if (!tg?.openTelegramLink) return;
      event.preventDefault();
      tg.openTelegramLink(send.href);
    });
    body.append(send);
    return;
  }
  const upcoming = exams.filter((e) => !e.past);
  const past = exams.filter((e) => e.past).sort((a, b) => b.day.localeCompare(a.day) || a.start.localeCompare(b.start));
  const tabs = el("div", "session-switch");
  const agenda = el("div", "session-agenda");
  const panels = [el("div", "session-panel"), el("div", "session-panel")];
  agenda.append(...panels);
  body.append(tabs, agenda);

  function fill(panel, history) {
    const list = history ? past : upcoming;
    if (!list.length) {
      panel.append(el("p", "session-empty-copy", t(history ? "Ещё нет прошедших событий" : "Предстоящих событий пока нет")));
      return;
    }
    const exams = list.filter((event) => event.kind === t("Экзамен"));
    const other = list.filter((event) => event.kind !== t("Экзамен"));
    for (const [label, events] of [[t("Зачёты и другие события"), other], [t("Экзамены"), exams]]) {
      if (!events.length) continue;
      const heading = el("h3", "exam-heading", label);
      if (events === exams && other.length) heading.classList.add("exam-heading--split");
      panel.append(heading);
      let section, lastDay;
      for (const event of events) {
        if (lastDay !== event.day) {
          lastDay = event.day;
          section = el("section", "session-day");
          section.append(el("h4", "session-day-name", FULL_DATE.format(new Date(`${event.day}T12:00:00`))));
          panel.append(section);
        }
        section.append(sessionCard(event, !history && event === list[0]));
      }
    }
  }

  fill(panels[0], false);
  fill(panels[1], true);

  let selected = -1;
  function show(history) {
    const index = Number(history);
    if (index === selected) return;
    tabs.classList.toggle("session-switch--history", history);
    panels.forEach((panel, i) => {
      tabs.children[i].setAttribute("aria-pressed", String(i === index));
      panel.inert = i !== index;
    });
    selected = index;
  }
  for (const [label, list] of [[t("Предстоящие"), upcoming], [t("Прошедшие"), past]]) {
    const button = el("button", "", label);
    button.type = "button";
    button.append(el("span", "", String(list.length)));
    button.addEventListener("click", () => show(list === past));
    tabs.append(button);
  }
  show(false);
}

/* ---------- Где аудитория ----------
 * Нажатие на плашку аудитории — окно с корпусом и кнопкой «Открыть в
 * Яндекс Картах». Корпус угадываем по записи аудитории («ГЗ», «1 ГУМ»,
 * «химфак», «Шуваловский корп»), иначе ведём к зданию факультета: оно
 * у большинства и есть место занятий.
 */
const BUILDINGS = [
  [/шувалов|4\s*гум/i, "Шуваловский корпус МГУ"],
  [/1\s*гум/i, "Первый гуманитарный корпус МГУ"],
  [/2\s*гум/i, "Второй гуманитарный корпус МГУ"],
  [/3\s*гум/i, "Третий гуманитарный корпус МГУ"],
  [/(^|[^а-яё])гз([^а-яё]|$)|главн[а-яё]* здани/i, "Главное здание МГУ"],
  [/химфак|^бха$/i, "Химический факультет МГУ"],
  [/^бба$/i, "Биологический факультет МГУ"],
  [/почвовед/i, "Факультет почвоведения МГУ"],
  [/спортбаз|с\/база|спорткомплекс/i, "Спортивный комплекс МГУ"],
];

let mapSheet = null;

/** Корпус аудитории: по её записи, а нет — здание факультета. */
function buildingOf(room) {
  const text = String(room || "");
  const here = tenant();
  const msu = here.university === "МГУ";
  for (const [pattern, name] of BUILDINGS) {
    if (pattern.test(text) && (msu || !/МГУ/.test(name))) return { name, guessed: true };
  }
  // Мехмат и геофак занимают этажи Главного здания: «1624» — 16-й этаж ГЗ.
  if (["msu-mm", "msu-geo"].includes(here.id) && /^\d{4}$/.test(text.trim())) return { name: "Главное здание МГУ", guessed: true };
  // Корпус в скобках: «Е-250 (Шуваловский корп)», «599-Л (ф-т Почвоведения)».
  const inside = text.match(/\(([^)]*(корп|ф-т|факультет|здани)[^)]*)\)/i);
  if (inside) return { name: `${here.university} ${inside[1]}`, guessed: true };
  return { name: `${here.university} ${here.faculty}`, guessed: false };
}

function openRoomMap(room) {
  if (!room || REMOTE_ROOMS.includes(String(room).toLowerCase())) return;
  if (!mapSheet) {
    mapSheet = el("div", "sheet-backdrop");
    mapSheet.hidden = true;
    const sheet = el("div", "sheet sheet--abs sheet--map");
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    const top = el("div", "sheet-top");
    const close = el("button", "icon", "×");
    close.type = "button";
    close.setAttribute("aria-label", t("Закрыть"));
    close.addEventListener("click", closeRoomMap);
    top.append(el("h2", "map-title"), close);
    sheet.append(top, el("div", "map-body"));
    mapSheet.append(sheet);
    mapSheet.addEventListener("click", (event) => {
      if (event.target === mapSheet) closeRoomMap();
    });
    document.body.append(mapSheet);
  }
  const place = buildingOf(room);
  mapSheet.querySelector(".map-title").textContent = roomLabel(room);
  const open = el("button", "cal-btn", t("Открыть в Яндекс Картах"));
  open.type = "button";
  open.addEventListener("click", () => {
    haptic("light");
    openOutside(`https://yandex.ru/maps/?text=${encodeURIComponent(place.name)}`);
  });
  mapSheet.querySelector(".map-body").replaceChildren(
    el("p", "map-where", place.name),
    open,
    el("p", "hint", place.guessed
      ? t("Корпус определён по записи аудитории в расписании. Внутри здания ищите по номеру.")
      : t("Показываем здание факультета. Если пара в другом корпусе, он обычно указан рядом с номером аудитории."))
  );
  presentSheet(mapSheet);
}

function closeRoomMap() {
  const sheet = mapSheet;
  if (!sheet || sheet.hidden || sheet.classList.contains("sheet-backdrop--out")) return;
  haptic("light");
  slideSheetAway(sheet);
}

/* ---------- Живое оформление ----------
 * Небо по времени суток за шапкой, сезонные детали на свободных днях и
 * гирлянда в декабре. Всё — лёгкие слои на CSS, без постоянных вычислений,
 * и выключается одной галочкой в настройках. При «уменьшить движение»
 * сезонные частицы не показываем вовсе.
 */
const DECOR_KEY = "schedule.decor";
let skyLayer = null;
let seasonLayer = null;

function decorOn() {
  // Фон — только сплошной светлый или тёмный: неба, облаков и сезонных
  // деталей больше нет. Цветовые темы меняют лишь оттенок акцента.
  return false;
}

function daypart(date = new Date()) {
  const h = date.getHours();
  if (h >= 5 && h < 11) return "morning";
  if (h >= 11 && h < 17) return "day";
  if (h >= 17 && h < 21) return "evening";
  return "night";
}

/* ---------- Небо по времени суток ----------
 * Настоящая сцена, а не пятно цвета: небо в несколько слоёв, солнце или
 * луна идут по дуге по часам, облака медленно плывут, ночью мерцают звёзды,
 * на закате у горизонта тёплое зарево.
 */
function buildSky(layer) {
  const stars = el("div", "sky-stars");
  // Звёзды — одни и те же у всех: сид от числа, а не случайно на каждый запуск.
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 46; i++) {
    const star = el("i");
    star.style.left = `${(rnd() * 100).toFixed(1)}%`;
    star.style.top = `${(rnd() * 70).toFixed(1)}%`;
    star.style.setProperty("--s", `${(1 + rnd() * 1.8).toFixed(1)}px`);
    star.style.setProperty("--d", `${(2 + rnd() * 4).toFixed(1)}s`);
    star.style.animationDelay = `${(-rnd() * 6).toFixed(1)}s`;
    stars.append(star);
  }
  const clouds = el("div", "sky-clouds");
  for (let i = 1; i <= 4; i++) clouds.append(el("span", `sky-cloud sky-cloud--${i}`));
  layer.append(el("div", "sky-grad"), el("div", "sky-glow"), stars, el("div", "sky-body"), clouds, el("div", "sky-haze"));
}

/** Солнце днём и луна ночью — по дуге слева направо, по часам. */
function placeSky() {
  if (!skyLayer) return;
  const now = new Date();
  const h = now.getHours() + now.getMinutes() / 60;
  // Солнце: 6:00 восход слева — 20:00 закат справа; луна: 20:00 — 6:00.
  const day = h >= 6 && h < 20;
  const part = day ? (h - 6) / 14 : ((h - 20 + 24) % 24) / 10;
  const x = 8 + part * 84;
  const y = 62 - Math.sin(part * Math.PI) * 48;
  skyLayer.style.setProperty("--sun-x", `${x.toFixed(1)}%`);
  skyLayer.style.setProperty("--sun-y", `${y.toFixed(1)}%`);
}

function season(date = new Date()) {
  const m = date.getMonth();
  if (m >= 8 && m <= 10) return "autumn";
  if (m === 11 || m <= 1) return "winter";
  if (m >= 2 && m <= 4) return "spring";
  return "summer";
}

/* ---------- Цвета предметов ----------
 * Человек сам красит предметы: полоска цвета на карточке, расписание
 * читается с одного взгляда. Хранится только в телефоне.
 */
const SUBJECT_COLORS_KEY = "schedule.subjectColors";
const SUBJECT_PALETTE = ["#ff5a5f", "#ff9f1c", "#ffd60a", "#2ec27e", "#1fb5c9", "#3a7bff", "#8b5cf6", "#ec4899"];

function subjectColors() {
  try {
    return JSON.parse(localStorage.getItem(SUBJECT_COLORS_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

function subjectColor(subject) {
  return subjectColors()[subject] || "";
}

function setSubjectColor(subject, color) {
  const all = subjectColors();
  if (color) all[subject] = color;
  else delete all[subject];
  try {
    localStorage.setItem(SUBJECT_COLORS_KEY, JSON.stringify(all));
  } catch {
    // Без памяти — до перезапуска.
  }
  // Перекрашиваем карточки этого предмета на экране без перерисовки дня.
  for (const card of document.querySelectorAll(".card")) {
    if (card.dataset.subject !== subject) continue;
    paintSubject(card);
  }
}

function paintSubject(card) {
  const color = subjectColor(card.dataset.subject);
  card.classList.toggle("card--colored", Boolean(color));
  if (color) card.style.setProperty("--subject-color", color);
  else card.style.removeProperty("--subject-color");
}

/** Ряд кружков-цветов в окне пары. */
function subjectColorPicker(subject) {
  const row = el("div", "color-row");
  const current = subjectColor(subject);
  const make = (color) => {
    const dot = el("button", `color-dot${color === current ? " color-dot--on" : ""}${color ? "" : " color-dot--none"}`);
    dot.type = "button";
    dot.setAttribute("aria-label", color ? t("Цвет") : t("Без цвета"));
    if (color) dot.style.setProperty("--dot", color);
    dot.addEventListener("click", () => {
      haptic("select");
      setSubjectColor(subject, color);
      for (const node of row.children) node.classList.toggle("color-dot--on", node === dot);
      if (lessonView?.head) paintSubject(lessonView.head);
    });
    return dot;
  };
  row.append(make(""), ...SUBJECT_PALETTE.map(make));
  return row;
}

/* ---------- Вид карточек ---------- */
const CARDS_KEY = "schedule.cards";

function applyCardsStyle() {
  let style = "";
  try {
    // Виды карточек убраны: оформление одно на всех.
    style = "";
    // Стопку «как в Wallet» убрали — кто её выбрал, видит обычные карточки.
    if (style === "stack") style = "";
  } catch {
    style = "";
  }
  document.body.dataset.cards = style;
  const pick = document.getElementById("cards-pick");
  if (pick && pick.value !== style) pick.value = style;
}

/* ---------- Параллакс ----------
 * Фон чуть смещается при наклоне телефона. На iPhone нужен разрешение на
 * датчик движения — спрашиваем при включении галочки (по нажатию).
 */
const PARALLAX_KEY = "schedule.parallax";
let parallaxBound = false;
let parallaxFrame = 0;

function parallaxOn() {
  // Параллакс убран вместе с фонами на выбор.
  if (true) return false;
  try {
    return localStorage.getItem(PARALLAX_KEY) === "on";
  } catch {
    return false;
  }
}

function onTilt(event) {
  if (!parallaxOn()) return;
  const x = Math.max(-1, Math.min(1, (event.gamma || 0) / 30));
  const y = Math.max(-1, Math.min(1, ((event.beta || 0) - 45) / 30));
  if (parallaxFrame) return;
  parallaxFrame = requestAnimationFrame(() => {
    parallaxFrame = 0;
    document.body.style.setProperty("--tilt-x", `${(-x * 14).toFixed(1)}px`);
    document.body.style.setProperty("--tilt-y", `${(-y * 14).toFixed(1)}px`);
  });
}

async function enableParallax(ask) {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!parallaxOn() || calm) {
    document.body.style.removeProperty("--tilt-x");
    document.body.style.removeProperty("--tilt-y");
    return;
  }
  // iPhone: разрешение на датчик — только по нажатию пользователя.
  if (ask && typeof DeviceOrientationEvent?.requestPermission === "function") {
    try {
      const answer = await DeviceOrientationEvent.requestPermission();
      if (answer !== "granted") return;
    } catch {
      return;
    }
  }
  if (!parallaxBound) {
    parallaxBound = true;
    window.addEventListener("deviceorientation", onTilt, { passive: true });
  }
}

function initCustomLook() {
  applyCardsStyle();
  document.getElementById("cards-pick")?.addEventListener("change", (event) => {
    haptic("select");
    try {
      localStorage.setItem(CARDS_KEY, event.target.value);
    } catch {
      // Без памяти — до перезапуска.
    }
    applyCardsStyle();
  });
  const tilt = document.getElementById("parallax");
  if (tilt) {
    tilt.checked = parallaxOn();
    tilt.addEventListener("change", () => {
      try {
        localStorage.setItem(PARALLAX_KEY, tilt.checked ? "on" : "off");
      } catch {
        // Без памяти — до перезапуска.
      }
      enableParallax(true);
    });
  }
  enableParallax(false);
}

/* ---------- Неделя сеткой ----------
 * Все шесть дней сразу, как бумажное расписание: строки — пары, столбцы —
 * дни. Цвет клетки — цвет предмета (свой или по названию). Тап — день.
 */
const GRID_PALETTE = ["#3a7bff", "#8b5cf6", "#2ec27e", "#ff9f1c", "#ec4899", "#1fb5c9", "#ff5a5f", "#6366f1", "#14b8a6", "#f59e0b"];

function gridColor(subject) {
  const own = subjectColor(subject);
  if (own) return own;
  let hash = 0;
  for (const ch of subject) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return GRID_PALETTE[hash % GRID_PALETTE.length];
}

// В узкой недельной сетке одно сокращение на строку. Полное название
// остаётся в подсказке, доступном имени и расписании по нажатию.
function weekWords(name) {
  const words = name.replace(/[«»"(),:]/g, " ").split(/\s+/)
    .filter((w) => w && !/^(и|в|с|на|для|по|к|of|the|and|in|for|to)$/i.test(w));
  return (words.length ? words : [name]).slice(0, 3).map((w) => {
    if (/^[\p{Script=Han}\p{Script=Hangul}]+$/u.test(w)) return w.slice(0, 3);
    return w.length > 4 ? w.slice(0, 3) + "." : w;
  });
}

/** Неделя без пар — дни списком, в каждом свои дела и кнопка «добавить». */
function renderPlannerWeek() {
  const box = el("div", "pweek");
  const todayIso = isoDate(new Date());
  for (let day = 1; day <= 7; day++) {
    const date = dateOfDay(day, selectedWeek);
    const column = el("div", isoDate(date) === todayIso ? "pweek-day pweek-day--today" : "pweek-day");
    const head = el("div", "pweek-head");
    head.append(el("b", null, DAYS[day - 1]), el("span", null, SHORT_DATE.format(date)));
    const add = el("button", "pweek-add", "＋");
    add.type = "button";
    add.setAttribute("aria-label", t("Добавить дело"));
    add.addEventListener("click", () => openOwn(null, date));
    head.append(add);
    column.append(head);
    if (!ownEventsOn(date).length) column.append(el("div", "pweek-free", t("свободно")));
    appendOwnRows(column, date, day);
    box.append(column);
  }
  return box;
}

function renderWeekGrid(group) {
  if (group.planner) return renderPlannerWeek();
  const now = new Date();
  const todayIso = isoDate(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  // Свой старт у экзамена, МФК или переноса важнее обычного звонка.
  // Объединяем только одновременные занятия. «?» остаётся отдельной строкой.
  const starts = new Set();
  const days = [];
  for (let day = 1; day <= 7; day++) {
    const date = dateOfDay(day, selectedWeek);
    const lessons = lessonsWithTimes(group, day, selectedWeek).filter((l) => !l.cancelled);
    if (day === 7 && !lessons.length) break;
    for (const item of lessons) starts.add(item.start);
    days.push({ day, date, lessons });
  }
  const grid = el("div", "wgrid");
  if (!starts.size) {
    grid.append(el("div", "week-empty", t("Пар нет")));
    return grid;
  }
  grid.style.setProperty("--week-days", String(days.length));
  if (days.length === 7) els.weekRange.textContent = `${SHORT_DATE.format(days[0].date)} — ${SHORT_DATE.format(days[6].date)}`;
  grid.append(el("div", "wgrid-corner"));
  for (const { day, date } of days) {
    const head = el("div", isoDate(date) === todayIso ? "wgrid-day wgrid-day--today" : "wgrid-day");
    head.append(el("b", null, DAYS[day - 1].slice(0, 2)), el("span", null, String(date.getDate())));
    grid.append(head);
  }
  for (const start of [...starts].sort((a, b) => (a ? minutes(a) : -1) - (b ? minutes(b) : -1))) {
    grid.append(el("div", "wgrid-time", start || "?"));
    for (const { day, date, lessons } of days) {
      const here = lessons.filter((l) => l.start === start);
      if (!here.length) {
        grid.append(el("div", "wgrid-cell wgrid-cell--empty"));
        continue;
      }
      const first = here[0].lesson;
      const cell = el("button", "wgrid-cell");
      cell.type = "button";
      const assessment = here.some(({ lesson }) => {
        const kind = datedAssessment(lesson);
        return kind && kind !== t("Консультация");
      });
      cell.classList.toggle("wgrid-cell--assessment", assessment);
      cell.style.setProperty("--c", assessment ? "var(--exam-ink)" : gridColor(first.subject));
      if (start && isoDate(date) === todayIso && minutes(start) <= nowMin && here.some(({ end }) => end && nowMin < minutes(end))) {
        cell.classList.add("wgrid-cell--now");
      }
      const details = here.map(({ lesson }) => [datedAssessment(lesson), tr(shownSubject(lesson)), roomLabel(lesson.room)].filter(Boolean).join(" · "));
      cell.title = [FULL_DATE.format(date), start || "?", ...details].join(" · ");
      cell.setAttribute("aria-label", cell.title);
      const name = tr(first.languageTitle || first.subject);
      const short = el("b", "wgrid-short");
      for (const word of weekWords(name)) short.append(el("span", null, word));
      cell.append(short, el("b", "wgrid-long", name));
      if (here.length > 1) cell.append(el("span", "wgrid-count", "+" + (here.length - 1)));
      if (first.room) cell.append(el("span", "wgrid-room", first.room.replace(/^ауд\.?\s*/i, "")));
      if (first.week === "odd" || first.week === "even") cell.classList.add("wgrid-cell--parity");
      cell.addEventListener("click", () => {
        selectedDay = day;
        openTab("schedule");
      });
      grid.append(cell);
    }
  }
  return grid;
}

/* ---------- Месяц вперёд ----------
 * Пять недель одной сеткой: в каждом дне — когда пары начинаются и
 * кончаются, сколько их и какие свои дела. Видно свободные дни и вечера,
 * под них удобно планировать. Нажатие на день — подробности и свободное
 * время, оттуда же добавляется своё дело на эту дату.
 */
const MONTH_WEEKS = 5;
let weekMode = "week";
// Какой календарный месяц открыт в «Месяце»: 0 — текущий, −1 — прошлый.
// Листаем весь семестр — отмечать пропуски задним числом.
let monthShift = 0;

/** Номер недели (от текущей) для даты: dateOfDay(день, неделя) = дата. */
function weekOfDate(date) {
  // Сравниваем календарные дни. При переходе на летнее время неделя
  // между двумя понедельниками может длиться меньше 168 часов.
  const utcDay = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.floor((utcDay(date) - utcDay(weekStart)) / (7 * 86400000));
}

/** Границы семестра в месяцах (год*12+месяц), с запасом на текущий. */
function semesterMonths() {
  const now = new Date();
  const cur = now.getFullYear() * 12 + now.getMonth();
  const weeks = data?.weeks || [];
  const ym = (iso) => {
    const d = new Date(`${iso}T12:00:00`);
    return d.getFullYear() * 12 + d.getMonth();
  };
  const from = weeks.length ? Math.min(cur, ym(weeks[0].from)) : cur - 3;
  const to = weeks.length ? Math.max(cur + 1, ym(weeks.at(-1).to)) : cur + 1;
  return { cur, from, to };
}

/** Пары дня без отменённых — со временем начала и конца. */
function lessonsWithTimes(group, day, week) {
  const bells = new Map(data.bells.map((b) => [b.n, b]));
  const iso = isoDate(dateOfDay(day, week));
  const semesterEnd = teachingPeriod().to;
  return ownLessonsForDay(group, day, week)
    .filter((lesson) => !semesterEnd || iso <= semesterEnd || lesson.dates?.includes(iso))
    .map((lesson) => {
    const time = timesOf(lesson, bells);
    return { lesson, start: time?.start || "", end: time?.end || "", cancelled: Boolean(lessonCancelOn(lesson, iso)) };
  });
}

/** Свободные промежутки дня от часа и дольше, с 8:00 до 22:00. */
function freeWindows(busy) {
  // До занятия с неизвестным окончанием свободны только часы до его
  // начала. Если неизвестно даже начало, свободное окно не гарантируем.
  if (busy.some((b) => !b.start)) return [];
  const spans = busy
    .map((b) => [minutes(b.start), !b.end || minutes(b.end) <= minutes(b.start) ? 24 * 60 : minutes(b.end)])
    .sort((a, b) => a[0] - b[0]);
  const out = [];
  let from = 8 * 60;
  for (const [start, end] of spans) {
    const until = Math.min(start, 22 * 60);
    if (until - from >= 60) out.push([from, until]);
    from = Math.max(from, end);
  }
  if (22 * 60 - from >= 60) out.push([from, 22 * 60]);
  const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  return out.map(([a, b]) => `${clock(a)}–${clock(b)}`);
}

function renderMonth(group) {
  const box = el("div", "month-view");
  const todayIso = isoDate(new Date());
  const range = semesterMonths();
  monthShift = Math.max(range.from - range.cur, Math.min(range.to - range.cur, monthShift));
  const shown = range.cur + monthShift;
  const first = new Date(Math.floor(shown / 12), shown % 12, 1);
  const last = new Date(Math.floor(shown / 12), (shown % 12) + 1, 0);
  // Шапка: «‹ Октябрь 2026 ›» — листаем месяцы семестра.
  const nav = el("div", "month-nav");
  const prev = el("button", "month-nav-btn", "‹");
  const next = el("button", "month-nav-btn", "›");
  prev.type = next.type = "button";
  prev.setAttribute("aria-label", t("Предыдущий месяц"));
  next.setAttribute("aria-label", t("Следующий месяц"));
  prev.disabled = shown <= range.from;
  next.disabled = shown >= range.to;
  const title = first.toLocaleDateString(LOCALE, { month: "long", year: "numeric" }).replace(/\s*г\.?$/, "");
  const go = (step) => {
    haptic("select");
    monthShift += step;
    const updated = renderMonth(group);
    els.weekBody.replaceChildren(updated);
    const buttons = updated.querySelectorAll(".month-nav-btn");
    const active = buttons[step < 0 ? 0 : 1];
    (active.disabled ? buttons[step < 0 ? 1 : 0] : active).focus({ preventScroll: true });
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      updated.querySelector(".mgrid").animate([
        { opacity: 0.44, transform: `translate3d(${step * 14}px,0,0)`, filter:"blur(1.65px)" },
        { opacity: 1, transform: "translate3d(0,0,0)", filter:"blur(0px)" },
      ], { duration: 310, easing: glideEase });
    }
  };
  prev.addEventListener("click", () => go(-1));
  next.addEventListener("click", () => go(1));
  nav.append(prev, el("b", "month-nav-title", title[0].toUpperCase() + title.slice(1)), next);
  let study = 0;
  let free = 0;
  let own = 0;
  const grid = el("div", "mgrid");
  for (let day = 1; day <= 7; day++) grid.append(el("div", "mgrid-head", DAYS[day - 1].slice(0, 2)));
  const firstWeek = weekOfDate(first);
  const lastWeek = weekOfDate(last);
  for (let week = firstWeek; week <= lastWeek; week++) {
    for (let day = 1; day <= 7; day++) {
      const date = dateOfDay(day, week);
      const iso = isoDate(date);
      const outside = date.getMonth() !== first.getMonth();
      const past = iso < todayIso;
      const lessons = lessonsWithTimes(group, day, week).filter((l) => !l.cancelled);
      const events = ownEventsOn(date);
      const slots = new Set(lessons.map((l) => l.lesson.slot));
      const cell = el("button", "mgrid-cell");
      cell.type = "button";
      const assessments = lessons.map(({ lesson }) => datedAssessment(lesson)).filter((kind) => kind && kind !== t("Консультация"));
      if (assessments.length) cell.classList.add("mgrid-cell--assessment");
      const label = [FULL_DATE.format(date), ...new Set(assessments)];
      if (iso === todayIso) cell.setAttribute("aria-current", "date");
      if (past) cell.classList.add("mgrid-cell--past");
      if (iso === todayIso) cell.classList.add("mgrid-cell--today");
      // Без учёбы «свободный» — день без своих дел, а не без пар.
      if (group.planner ? !ownEventsOn(date).length : !slots.size) cell.classList.add("mgrid-cell--off");
      if (day >= 6) cell.classList.add("mgrid-cell--weekend");
      // Дни соседних месяцев — бледно, чтобы месяц читался целиком.
      if (outside) cell.classList.add("mgrid-cell--outside");
      // Отмечены пропуски — красная точка в углу.
      if (lessons.some((l) => isMissed(shownSubject(l.lesson), date, l.lesson.slot))) cell.classList.add("mgrid-cell--missed");
      const num = String(date.getDate());
      cell.append(el("span", "mgrid-num", num));
      const holiday = eventOn(iso);
      if (holiday && holiday.ours(group)) cell.append(el("span", "mgrid-holiday", holiday.icon));
      else if (isDonorDay(iso)) {
        cell.classList.add("mgrid-cell--donor");
        cell.append(el("span", "mgrid-holiday", "🩸"));
      }
      if (slots.size) {
        const starts = lessons.map((l) => l.start).filter(Boolean).sort();
        const ends = lessons.map((l) => l.end).filter(Boolean).sort();
        const time = el("span", "mgrid-time");
        if (starts.length) {
          const lastEnd = ends.at(-1);
          const range = lastEnd && lastEnd > starts.at(-1) && lessons.every((item) => item.end);
          time.append(el("span", null, starts[0]));
          if (range) time.append(el("span", null, lastEnd));
          label.push(range ? starts[0] + "–" + lastEnd : starts[0]);
        } else {
          time.textContent = "?";
          label.push(t("Время уточняется"));
        }
        cell.append(time);
        const dots = el("span", "mgrid-dots");
        for (let i = 0; i < Math.min(slots.size, 6); i++) dots.append(el("i"));
        cell.append(dots);
        if (!outside) study++;
      } else if (!outside) {
        free++;
      }
      if (events.length) {
        label.push(t("Своих дел: {n}", { n: events.length }));
        cell.append(el("span", "mgrid-own", ownIcon(events[0]) + (events.length > 1 ? "+" + (events.length - 1) : "")));
        if (!outside) own += events.length;
      }
      cell.setAttribute("aria-label", label.join(" · "));
      cell.addEventListener("click", () => {
        haptic("light");
        openMonthDay(group, day, week);
      });
      grid.append(cell);
    }
  }
  const summary = el("div", "month-summary");
  const stat = (label, number) => {
    const item = el("span");
    item.append(el("b", null, String(number)), document.createTextNode(label));
    return item;
  };
  if (!group.planner) summary.append(stat(t("Дни учёбы"), study), stat(t("Без пар"), free));
  summary.append(stat(t("Свои дела"), own));
  const hint = el("p", "month-hint", group.planner
    ? t("Нажмите на день — покажем свободное время и добавим своё дело.")
    : t("Нажмите на день — там можно отметить пропуск, посмотреть свободное время и добавить своё дело."));
  box.append(nav, summary, grid, hint);
  return box;
}

let monthSheet = null;

function openMonthDay(group, day, week) {
  if (!monthSheet) {
    monthSheet = el("div", "sheet-backdrop");
    monthSheet.hidden = true;
    monthSheet.addEventListener("click", (click) => {
      if (click.target === monthSheet) slideSheetAway(monthSheet);
    });
    document.body.append(monthSheet);
  }
  const date = dateOfDay(day, week);
  const sheet = el("div", "sheet sheet--month-day");
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-modal", "true");
  const label = FULL_DATE.format(date);
  sheet.append(el("div", "group-name", label[0].toUpperCase() + label.slice(1)));

  const lessons = lessonsWithTimes(group, day, week);
  const live = lessons.filter((l) => !l.cancelled);
  const slots = new Set(live.map((l) => l.lesson.slot));
  const ownCount = ownEventsOn(date).length;
  sheet.append(el("h2", null, group.planner
    ? (ownCount ? t("Дел: {n}", { n: ownCount }) : t("Свободный день"))
    : slots.size ? t("Пар: {n}", { n: slots.size }) : t("Пар нет — день свободен")));

  const list = el("div", "mday-list");
  const nowMs = Date.now();
  for (const item of lessons) {
    const row = el("div", item.cancelled ? "mday-row mday-row--cancelled" : "mday-row");
    const assessment = datedAssessment(item.lesson);
    if (!item.cancelled && assessment && assessment !== t("Консультация")) row.classList.add("mday-row--credit");
    const subject = shownSubject(item.lesson);
    row.append(
      el("span", "mday-time", [item.start, item.end].filter(Boolean).join("–") || (assessment ? "?" : "")),
      el("span", "mday-subject", [assessment, tr(subject)].filter(Boolean).join(" · ")),
      el("span", "mday-room", item.cancelled ? t("отменена") : (item.lesson.room || "").replace(/^ауд\.?\s*/i, ""))
    );
    // Пропуск — прямо здесь: по кругу «нет → пропуск → отработан → нет».
    if (!item.cancelled && item.lesson.slot != null && !group.planner && !MILITARY.test(item.lesson.subject)) {
      const slot = item.lesson.slot;
      const ahead = new Date(`${isoDate(date)}T${item.start || "23:59"}:00`).getTime() > nowMs;
      const btn = el("button", "mday-abs");
      btn.type = "button";
      const paint = () => {
        const missed = isMissed(subject, date, slot);
        const worked = missed && isWorked(subject, date, slot);
        btn.className = `mday-abs${missed ? " mday-abs--on" : ""}${worked ? " mday-abs--worked" : ""}`;
        paintAbsenceIcon(btn, worked ? t("отработан ✓") : missed ? (ahead ? t("пропущу ✕") : t("пропуск ✕")) : ahead ? t("пропущу?") : t("пропустил?"), missed, worked);
      };
      btn.addEventListener("click", () => {
        if (isMissed(subject, date, slot) && !ahead && !isWorked(subject, date, slot)) {
          toggleWorked(subject, date, slot);
          haptic("success");
        } else {
          toggleMissed(subject, date, slot);
          haptic(isMissed(subject, date, slot) ? "warning" : "light");
        }
        paint();
        applyAbsenceButtons();
        if (weekMode === "month") els.weekBody.replaceChildren(renderMonth(group));
      });
      paint();
      row.classList.add("mday-row--abs");
      const rail = el("div", "mday-rail");
      rail.append(row.firstElementChild, btn);
      row.prepend(rail);
    }
    list.append(row);
  }
  const events = ownEventsOn(date);
  for (const event of events) {
    const row = el("button", "mday-row mday-row--own");
    row.type = "button";
    row.append(
      el("span", "mday-time", `${event.start}–${event.end}`),
      el("span", "mday-subject", `${ownIcon(event)} ${event.title}`),
      el("span", "mday-room", event.date ? "" : t("каждую неделю"))
    );
    row.addEventListener("click", () => {
      slideSheetAway(monthSheet);
      openOwn(event, date);
    });
    list.append(row);
  }
  if (list.children.length) sheet.append(list);

  const windows = freeWindows([...live, ...events]);
  const freeBox = el("div", "mday-free");
  freeBox.append(el("span", "mday-free-title", t("Свободно")));
  if (windows.length) for (const w of windows) freeBox.append(el("span", "mday-free-slot", w));
  const uncertain = live.some((l) => !l.start || !l.end);
  if (uncertain) freeBox.append(el("span", "mday-free-none", t("Время уточняется")));
  else if (!windows.length) freeBox.append(el("span", "mday-free-none", t("весь день занят")));
  sheet.append(freeBox);

  const add = el("button", "primary", t("+ Своё дело на этот день"));
  add.type = "button";
  add.addEventListener("click", () => {
    slideSheetAway(monthSheet);
    openOwn(null, date);
  });
  const actions = el("div", "sheet-actions");
  if (week < drumWeeks && week >= -WEEKS_BACK) {
    const go = el("button", "ghost", t("Открыть день"));
    go.type = "button";
    go.addEventListener("click", () => {
      slideSheetAway(monthSheet);
      weekMode = "week";
      selectedWeek = week;
      selectedDay = day;
      openTab("schedule");
    });
    actions.append(go);
  }
  const close = el("button", "ghost", t("Закрыть"));
  close.type = "button";
  close.addEventListener("click", () => (slideSheetAway(monthSheet)));
  actions.append(close);
  sheet.append(add, actions);
  monthSheet.replaceChildren(sheet);
  presentSheet(monthSheet);
}

/* Зазоры при перетягивании (пружина iPhone). За страницей лежит фон —
   узор, небо, сетка — и в зазоре он торчал обрывком. Закрываем зазоры
   сплошным цветом расписания; в верхнем при сильном рывке выглядывает :P. */
let overBottom = null;

/* Прокрутка расписания: крупная дата съёживается и уезжает, а сверху
   проявляется тонкая полоска с датой и лентой дня. Нижняя панель при
   листании вниз сворачивается в пилюлю, при листании вверх — раскрывается. */
function initScrollChrome() {
  const mini = el("button", "minihead");
  mini.type = "button";
  const miniDate = el("span", "minihead-date");
  const miniRibbon = el("span", "minihead-ribbon");
  mini.append(miniDate, miniRibbon);
  document.body.append(mini);
  mini.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));

  const syncMini = () => {
    const date = document.getElementById("date-label");
    const ribbon = document.getElementById("ribbon");
    miniDate.textContent = (date?.querySelector(".date-new") || date)?.textContent.trim() || "";
    miniRibbon.replaceChildren(...(ribbon && !ribbon.hidden ? [ribbon.cloneNode(true)] : []));
    miniRibbon.firstChild?.removeAttribute("id");
  };
  const watched = ["date-label", "ribbon"].map((id) => document.getElementById(id)).filter(Boolean);
  const observer = new MutationObserver(syncMini);
  for (const node of watched) observer.observe(node, { childList: true, subtree: true, characterData: true, attributes: true });
  syncMini();

  let frame = 0;
  let lastK = -1;
  const update = () => {
    frame = 0;
    const page = document.scrollingElement || document.documentElement;
    const y = Math.max(0, page.scrollTop);
    const onSchedule = !document.getElementById("schedule")?.hidden;
    const date = document.getElementById("date-label");
    const k = onSchedule ? Math.min(1, y / 90) : 0;
    // Пишем стиль, только когда он меняется: дальше 90 px — ни одной записи.
    if (date && k !== lastK) {
      lastK = k;
      date.style.transform = k ? `translateY(${k * 6}px) scale(${1 - k * 0.22})` : "";
    }
    document.body.classList.toggle("head-compact", onSchedule && y > 96);

  };
  window.addEventListener("scroll", () => {
    if (!frame) frame = requestAnimationFrame(update);
  }, { passive: true });
  PC_WIDE?.addEventListener("change", update);
  frame = requestAnimationFrame(update);
}

function initOverscroll() {
  // За краем страницы, пока её тянут, проглядывает фон (узор, небо). Закрываем
  // зазоры сплошным цветом. Пружину iPhone рисует сама система, а прокрутка
  // приходит в код с опозданием — поэтому верхняя заливка лежит ПОД страницей
  // и с большим запасом заходит под неё: отстала на кадр — всё равно закрыто,
  // а надписи шапки остаются поверх. :P — в самом зазоре, при сильном рывке.
  const overTop = el("div", "over over--top");
  const egg = el("span", "over-egg", ":P");
  overBottom = el("div", "over over--bottom");
  overBottom.append(egg);
  document.body.append(overTop, overBottom);
  const update = () => {
    const page = document.scrollingElement || document.documentElement;
    const top = Math.max(0, -page.scrollTop);
    const bottom = Math.max(0, page.scrollTop + window.innerHeight - page.scrollHeight);
    overTop.style.height = top ? `${top + 100 + 260}px` : "0";
    // :P — над нижней панелью, когда страницу сильно тянут вверх.
    overBottom.classList.toggle("over--egg", bottom > 130);
    overBottom.style.height = bottom ? `${bottom + 260}px` : "0";
  };
  window.addEventListener("scroll", update, { passive: true });
  // Пока палец на экране и пружина доигрывает — сверяемся каждый кадр.
  let until = 0;
  const loop = () => {
    update();
    if (performance.now() < until) requestAnimationFrame(loop);
  };
  const kick = () => {
    const idle = performance.now() >= until;
    until = performance.now() + 1200;
    if (idle) requestAnimationFrame(loop);
  };
  document.addEventListener("touchstart", kick, { passive: true });
  document.addEventListener("touchmove", kick, { passive: true });
  document.addEventListener("touchend", kick, { passive: true });
}

/* ---------- Неоновая ночь ---------- */
const NEON_KEY = "schedule.neon";

// Неон — одна из цветовых тем (COLOR_THEMES), классы ставит applyTheme.
function initNeon() {
  applyTheme();
}

/* ---------- Лента дня ----------
 * Под датой — тонкая полоса дня: пары отрезками, точка «сейчас» бежит по
 * ней. Прошедшие пары бледнеют, идущая подсвечена.
 */
function renderRibbon() {
  const box = document.getElementById("ribbon");
  if (!box || !data) return;
  const bells = new Map(data.bells.map((b) => [b.n, b]));
  const spans = new Map();
  // Пары именно выбранного дня: список «visible» в выходной не обновляется
  // и хранил пары прошлого дня — лента показывала их и в выходные.
  const group = activeGroup();
  const date = isoDate(dateOfDay(selectedDay, selectedWeek));
  const examChips = new Map();
  const dayLessons = group ? ownLessonsForDay(group, selectedDay, selectedWeek) : [];
  for (const lesson of dayLessons) {
    if (lessonCancelOn(lesson, date)) continue;
    const time = timesOf(lesson, bells);
    const assessment = datedAssessment(lesson);
    if (assessment) examChips.set([assessment, time?.start || "?"].join(" · "), assessment === t("Консультация") ? "warn" : "assessment");
    if (!time?.end) continue;
    const start = minutes(time.start);
    const end = minutes(time.end);
    const known = spans.get(start);
    if (!known || end > known.end) spans.set(start, { start, end });
  }
  // Параллельные и пересекающиеся пары (языки по подгруппам, РКИ 8:00–10:40
  // поверх английского 9:00–10:30) сливаем в один отрезок — иначе они
  // рисовались друг на друге.
  const list = [];
  for (const span of [...spans.values()].sort((a, b) => a.start - b.start)) {
    const last = list[list.length - 1];
    if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
    else list.push({ ...span });
  }
  // Под датой — строка плашек: главная (что сейчас) синяя, остальные спокойные.
  // Полосу дня и строку «до конца семестра» заменяет целиком.
  const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(Math.round(m % 60)).padStart(2, "0")}`;
  const chip = (text, kind) => el("span", `chip${kind ? ` chip--${kind}` : ""}`, text);
  const live = (text) => {
    const c = chip("", "on");
    c.append(el("span", "chip-dot"), document.createTextNode(text));
    return c;
  };
  const pairs = classCount;
  const chips = [];
  const hasAssessment = examChips.size > 0;
  const [nextEvent] = sessionExams();
  if (nextEvent) {
    const at = nextEvent.start || "?";
    const same = nextEvent.day === date && examChips.delete(nextEvent.kind + " · " + at);
    const label = nextEvent.kind + " " + tillLabel(daysTill(nextEvent.day)) + (same ? " · " + at : "");
    const countdown = el("button", "chip chip--assessment session-shortcut", label);
    countdown.type = "button";
    countdown.title = tr(nextEvent.subject);
    countdown.setAttribute("aria-label", label + " · " + countdown.title + " · " + t("Сессия"));
    countdown.addEventListener("click", () => { haptic("light"); openExams(); });
    chips.push(countdown);
  }
  for (const [label,kind] of examChips) chips.push(chip(label, kind));
  const today = isoDate(dateOfDay(selectedDay, selectedWeek)) === isoDate(new Date());
  // Неделя семестра и сессия — для дней без пар и после пар.
  const weeks = data.weeks || [];
  const wIndex = weeks.findIndex((w) => date >= w.from && date <= w.to);
  const term = teachingPeriod();
  const daysLeft = term.to ? Math.ceil((new Date(`${term.to}T23:59:59`) - new Date()) / 86400000) : null;
  const semester = () => {
    if (daysLeft !== null && daysLeft <= 0) {
      if (!outsideClasses(date) || els.weekLabel.hidden) chips.push(chip(t("Семестр кончился"), "calm"));
      return;
    }
    if (!nextEvent && daysLeft !== null && daysLeft <= 14) return chips.push(chip(t("Сессия через {d} дн.", { d: daysLeft }), "warn"));
    if (wIndex >= 0) chips.push(chip(t("Неделя {k} из {n}", { k: wIndex + 1, n: weeks.length })));
  };
  if (!list.length) {
    if (prefs.planner) {
      box.hidden = true;
      return;
    }
    if (!hasAssessment) chips.push(chip(selectedDay === 7 || selectedDay > 6 ? t("Выходной") : t("Пар нет"), "calm"));
    semester();
  } else {
    const from = list[0].start;
    const to = Math.max(...list.map((x) => x.end));
    const clock = new Date();
    const now = clock.getHours() * 60 + clock.getMinutes() + clock.getSeconds() / 60;
    const k = list.findIndex((x) => now >= x.start && now < x.end);
    if (today && k >= 0) {
      const left = humanLeft(list[k].end - now);
      chips.push(live(k === list.length - 1 ? t("Последняя · ещё {left}", { left }) : t("Идёт · ещё {left}", { left })));
      const count = t("{k} из {n}", { k: [...spans.keys()].filter((st) => st <= now).length || k + 1, n: spans.size });
      chips.push(chip(k < list.length - 1 ? count + " · " + t("до {time}", { time: hhmm(to) }) : count));
      if (k === list.length - 1 && selectedDay >= 5) chips.push(chip(t("потом выходные"), "calm"));
    } else if (today && now >= from && now < to) {
      const nextSpan = list.find((x) => x.start > now);
      chips.push(live(t("Перерыв · ещё {left}", { left: humanLeft(nextSpan.start - now) })));
      const count = t("{k} из {n}", { k: [...spans.keys()].filter((st) => st < nextSpan.start).length + 1, n: spans.size });
      chips.push(chip(count + " · " + t("до {time}", { time: hhmm(to) })));
    } else if (today && now >= to && !dayLessons.some((lesson) => datedAssessment(lesson) && !timesOf(lesson, bells)?.end && !lessonCancelOn(lesson, date))) {
      chips.push(chip(t("Пары закончились"), "calm"));
      semester();
    } else {
      if (today && now < from && from - now <= 180) chips.push(live(t("через {left}", { left: humanLeft(from - now) })));
      chips.push(chip(`${pairs(spans.size)} · ${hhmm(from)}–${hhmm(to)}`));
    }
  }
  // Справа — кнопка прогресса семестра: кольцо с долей пройденного, нажатие
  // открывает «Мой семестр».
  if (weeks.length && !prefs.planner) {
    const start = new Date(`${term.from}T00:00:00`);
    const end = new Date(`${term.to}T23:59:59`);
    const share = Math.min(1, Math.max(0, (Date.now() - start) / (end - start)));
    const actions = document.querySelector("#schedule .bar-actions");
    const btn = actions?.querySelector(".sem-ring") || el("button", "sem-ring");
    btn.type = "button";
    btn.style.setProperty("--p", String(share));
    btn.setAttribute("aria-label", t("Прогресс семестра: {p}%", { p: Math.round(share * 100) }));
    if (!btn.firstChild) {
      btn.append(el("span", "sem-ring-num"));
      btn.addEventListener("click", () => {
        haptic("light");
        openSemester();
      });
      if (actions) actions.prepend(btn);
      else chips.push(btn);
    }
    const percent = Math.round(share * 100) + "%";
    if (btn.firstChild.textContent !== percent) btn.firstChild.textContent = percent;
  } else {
    document.querySelector("#schedule .bar-actions .sem-ring")?.remove();
  }
  // Сохраняем плашки при повторном рендере, чтобы CSS-анимация не запускалась заново.
  const unchanged = box.childNodes.length === chips.length &&
    chips.every((chip, index) => chip.isEqualNode(box.childNodes[index]));
  if (!unchanged) box.replaceChildren(...chips);
  box.classList.add("ribbon--chips");
  box.hidden = false;
}

/* ---------- Карточка «Сейчас» ----------
 * Сверху дня — крупно то, что важно в эту минуту: идущая пара с таймером до
 * конца или ближайшая — с таймером до начала. Нажатие открывает пару.
 */
function renderNowCard() {
  const box = document.getElementById("nowcard");
  if (!box || !data) return;
  const running = currentLesson();
  const upcoming = running ? null : nextLesson();
  const cards = [...els.lessons.querySelectorAll("article.card")];
  let card = null;
  let mode = "";
  let left = 0;
  let part = 0;
  if (running) {
    card = cards.find((c) => c.classList.contains("card--now")) || null;
    mode = "now";
    left = running.left;
    part = Math.min(1, running.elapsed / Math.max(1, running.total));
  } else if (upcoming && upcoming.left <= 120) {
    card = cards.find((c) => c.dataset.start && minutes(c.dataset.start) === upcoming.start) || null;
    mode = "next";
    left = upcoming.left;
  }
  if (!card) {
    box.hidden = true;
    els.next.classList.remove("next--covered");
    return;
  }
  const subject = card.querySelector(".subject")?.textContent.trim() || "";
  const room = [...(card.querySelector(".room-badge")?.childNodes || [])]
    .map((n) => n.textContent.trim()).filter(Boolean).join(" ");
  const leftText = humanLeft(left);
  const label = mode === "now" ? t("Идёт сейчас") : t("Дальше");
  const until = mode === "now" ? t("до конца") : t("до начала");
  const key = `${mode}|${subject}|${room}|${leftText}|${Math.round(part * 100)}`;
  if (box.dataset.key !== key) {
    box.dataset.key = key;
    const head = el("div", "nowcard-head");
    head.append(el("span", "nowcard-label", label), el("span", "nowcard-room", room));
    const timer = el("div", "nowcard-timer");
    timer.append(el("b", !/\d/.test(leftText) ? "timer-words" : leftText.length > 6 ? "timer-long" : null, leftText), el("span", null, until));
    const nodes = [head, el("div", "nowcard-subject", subject), timer];
    if (mode === "now") {
      const bar = el("div", "nowcard-bar");
      const fill = el("i");
      fill.style.width = `${(part * 100).toFixed(1)}%`;
      bar.append(fill);
      nodes.push(bar);
    }
    box.replaceChildren(...nodes);
    box.classList.toggle("nowcard--next", mode === "next");
  }
  box.classList.toggle("nowcard--assessment", card.classList.contains("card--assessment"));
  box._card = card;
  box.hidden = false;
  // Строка «через N мин» под днями дублирует карточку — прячем, пока она есть.
  els.next.classList.add("next--covered");
}

/* ---------- Карточки: учить выражения к экзамену ----------
 * Колоды: готовые (data/decks/*.json) и свои — из загруженного .docx/.txt,
 * разбираются прямо в телефоне и хранятся только в нём. Строка файла
 * «1. expression — перевод» становится карточкой. Прогресс — в телефоне.
 */
const FLASH_MINE_KEY = "schedule.decks";
let flash = { decks: [], deck: null, queue: [], known: new Set(), flipped: false, reverse: false, builtin: [] };

function flashEl(id) {
  return document.getElementById(id);
}

function myDecks() {
  return readLocal(FLASH_MINE_KEY, []);
}

function knownKey(deckId) {
  return `schedule.cardsKnown.${deckId}`;
}

function favKey(deckId) {
  return `schedule.cardsFav.${deckId}`;
}

/** Строки «1. a — b», «a — b», «a - b», «a<таб>b» → карточки. */
function parseCards(lines) {
  const cards = [];
  for (const raw of lines) {
    const line = raw.replace(/^\s*\d+[.)]\s*/, "").trim();
    if (!line) continue;
    const m = line.match(/^(.+?)\s+[—–-]\s+(.+)$/) || line.match(/^(.+?)\t+(.+)$/);
    if (m) cards.push({ front: m[1].trim(), back: m[2].trim().replace(/\.$/, "") });
  }
  return cards;
}

/** .docx и .xlsx — это zip: достаём нужный xml без сторонних библиотек. */
async function zipXml(buffer, wanted) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  // Конец центрального каталога — с конца файла.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 66000); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("not zip");
  let ptr = view.getUint32(eocd + 16, true);
  const count = view.getUint16(eocd + 10, true);
  for (let n = 0; n < count; n++) {
    const method = view.getUint16(ptr + 10, true);
    const size = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const local = view.getUint32(ptr + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    if (name === wanted) {
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const data = bytes.subarray(start, start + size);
      let xml;
      if (method === 0) xml = new TextDecoder().decode(data);
      else {
        const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
        xml = await new Response(stream).text();
      }
      return new DOMParser().parseFromString(xml, "application/xml");
    }
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

async function docxText(buffer) {
  const doc = await zipXml(buffer, "word/document.xml");
  if (!doc) throw new Error("no document");
  const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  return [...doc.getElementsByTagNameNS(W, "p")].map((p) =>
    [...p.getElementsByTagNameNS(W, "*")].map((node) => (node.localName === "t" ? node.textContent : node.localName === "tab" ? "\t" : "")).join("")
  );
}

/** Первый лист .xlsx: каждая строка таблицы — ячейки через таб («слово<таб>перевод»). */
async function xlsxText(buffer) {
  const sheet = await zipXml(buffer, "xl/worksheets/sheet1.xml");
  if (!sheet) throw new Error("no sheet");
  const shared = await zipXml(buffer, "xl/sharedStrings.xml");
  const strings = shared ? [...shared.getElementsByTagName("si")].map((si) => [...si.getElementsByTagName("t")].map((t) => t.textContent).join("")) : [];
  return [...sheet.getElementsByTagName("row")].map((row) =>
    [...row.getElementsByTagName("c")]
      .map((c) => {
        const type = c.getAttribute("t");
        if (type === "inlineStr") return [...c.getElementsByTagName("t")].map((t) => t.textContent).join("");
        const v = c.getElementsByTagName("v")[0]?.textContent ?? "";
        return type === "s" ? strings[+v] ?? "" : v;
      })
      .filter((cell) => cell.trim())
      .join("\t")
  );
}

/** PDF: текст по строкам через pdf.js, библиотека грузится только при первом PDF. */
async function pdfText(buffer) {
  if (!window.pdfjsLib) {
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  }
  const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
  const lines = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const content = await (await pdf.getPage(n)).getTextContent();
    // Кусочки текста на одной высоте — одна строка.
    const rows = new Map();
    for (const item of content.items) {
      if (!item.str) continue;
      const y = Math.round(item.transform[5] / 2) * 2;
      if (!rows.has(y)) rows.set(y, []);
      rows.get(y).push(item);
    }
    for (const y of [...rows.keys()].sort((a, b) => b - a)) {
      lines.push(rows.get(y).sort((a, b) => a.transform[4] - b.transform[4]).map((i) => i.str).join(" ").replace(/\s+/g, " "));
    }
  }
  return lines;
}

/** Скриншоты: распознаём текст прямо в телефоне (tesseract.js), картинки никуда не уходят. */
async function imageText(images) {
  if (!window.Tesseract) {
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
  }
  const worker = await window.Tesseract.createWorker(["eng", "rus"]);
  const lines = [];
  try {
    for (const image of images) {
      const { data } = await worker.recognize(image);
      // OCR часто читает тире как «-», «–» или «_» — приводим к одному виду.
      lines.push(...data.text.split("\n").map((line) => line.replace(/\s[-–_~]{1,2}\s/, " — ").trim()));
    }
  } finally {
    await worker.terminate();
  }
  return lines;
}

async function loadBuiltinDecks(ids) {
  const out = [];
  for (const id of ids || []) {
    try {
      const res = await fetch(`data/decks/${id}.json?v=${window.__v || ""}`);
      if (res.ok) out.push(await res.json());
    } catch {
      // нет сети — без готовой колоды
    }
  }
  return out;
}

let flashClosing;
let flashRequest = 0;
async function openFlash(ids = []) {
  const request = ++flashRequest;
  const decks = await loadBuiltinDecks(ids);
  if (request !== flashRequest) return;
  flash.builtin = decks;
  const box = flashEl("flash");
  clearTimeout(flashClosing);
  box.classList.remove("flash--out");
  box.hidden = false;
  showDeckList();
  flashEl("flash-close").focus({ preventScroll: true });
}

function closeFlash() {
  const box = flashEl("flash");
  if (box.hidden || box.classList.contains("flash--out")) return;
  flashRequest++;
  flash.deck = null;
  const finish = () => {
    box.hidden = true;
    box.classList.remove("flash--out");
  };
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return finish();
  box.classList.add("flash--out");
  flashClosing = setTimeout(finish, 260);
}

function showDeckList() {
  flash.deck = null;
  flashEl("flash-title").textContent = t("Карточки");
  flashEl("flash-back").style.visibility = "hidden";
  const body = flashEl("flash-body");
  body.scrollTop = 0;
  const decks = [...flash.builtin.map((d) => ({ ...d, builtin: true })), ...myDecks()];
  const list = el("div", "deck-list");
  for (const deck of decks) {
    const known = readLocal(knownKey(deck.id), []).length;
    const item = el("button", "deck");
    item.type = "button";
    const share = deck.cards.length ? known / deck.cards.length : 0;
    const ring = el("span", "deck-ring");
    ring.style.setProperty("--p", share.toFixed(3));
    ring.append(el("b", null, `${Math.round(share * 100)}%`));
    const text = el("span", "deck-text");
    text.append(el("b", null, deck.title), el("span", null, `${t("выучено {k} из {n}", { k: known, n: deck.cards.length })}${deck.builtin ? "" : " · " + t("мой файл")}`));
    item.append(ring, text);
    item.addEventListener("click", () => startDeck(deck));
    list.append(item);
    const favs = readLocal(favKey(deck.id), []).filter((i) => i < deck.cards.length);
    if (favs.length) {
      const fav = el("button", "deck-fav");
      fav.type = "button";
      fav.append(el("span", null, "★"), el("span", null, t("Только избранные · {n}", { n: favs.length })));
      fav.addEventListener("click", () => startDeck(deck, true));
      list.append(fav);
    }
    if (!deck.builtin) {
      const remove = el("button", "deck-remove", "×");
      remove.type = "button";
      remove.setAttribute("aria-label", t("Удалить"));
      remove.addEventListener("click", (event) => {
        event.stopPropagation();
        writeLocal(FLASH_MINE_KEY, myDecks().filter((d) => d.id !== deck.id));
        showDeckList();
      });
      item.append(remove);
    }
  }
  const upload = el("button", "deck-upload");
  upload.type = "button";
  upload.append(el("span", null, "＋"), el("span", null, t("Загрузить файл или скрины (.docx, .xlsx, .pdf, .txt, фото)")));
  upload.addEventListener("click", () => flashEl("flash-file").click());
  const hint = el("p", "hint", t("Каждая строка вида «expression — перевод» станет карточкой. Файл остаётся только в вашем телефоне."));
  body.replaceChildren(list, upload, hint);
  const sheet = flash.builtin.find(deck => deck.source?.startsWith("https://docs.google.com/spreadsheets/"));
  if (sheet) {
    const link = el("a", "deck-upload", "Google Sheets ↗");
    link.href = sheet.source;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    list.after(link);
  }
}

function startDeck(deck, favOnly = false) {
  flashNextAt = 0;
  flash.deck = deck;
  flash.favOnly = favOnly;
  flash.fav = new Set(readLocal(favKey(deck.id), []));
  flash.known = new Set(readLocal(knownKey(deck.id), []));
  // В избранном прогоняем все отмеченные, даже уже выученные.
  const order = favOnly ? [...flash.fav].filter((i) => i < deck.cards.length) : deck.cards.map((_, i) => i).filter((i) => !flash.known.has(i));
  flash.total = order.length;
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  flash.queue = order;
  flash.flipped = false;
  flashEl("flash-title").textContent = favOnly ? `★ ${deck.title}` : deck.title;
  flashEl("flash-back").style.visibility = "visible";
  haptic("light");
  showCard();
}

function showCard() {
  const deck = flash.deck;
  const body = flashEl("flash-body");
  const total = flash.favOnly ? flash.total : deck.cards.length;
  const passed = flash.favOnly ? total - new Set(flash.queue).size : flash.known.size;
  const progress = el("div", "flash-progress");
  const fill = el("i");
  fill.style.width = `${total ? (passed / total) * 100 : 0}%`;
  progress.append(fill);
  const stats = el("div", "flash-stats");
  stats.append(el("span", null, t(flash.favOnly ? "избранных пройдено {k} из {n}" : "выучено {k} из {n}", { k: passed, n: total })), el("span", null, t("осталось {n}", { n: flash.queue.length })));

  if (!flash.queue.length) {
    const done = el("div", "flash-done");
    done.append(el("div", "flash-done-icon", "🎉"), el("h3", null, t(flash.favOnly ? "Избранные пройдены!" : "Все карточки выучены!")), el("p", "hint", t("Отличная подготовка. Можно пройти ещё раз для закрепления.")));
    const again = el("button", "primary", t("Пройти заново"));
    again.type = "button";
    again.addEventListener("click", () => {
      if (!flash.favOnly) writeLocal(knownKey(deck.id), []);
      startDeck(deck, flash.favOnly);
    });
    done.append(again);
    body.replaceChildren(progress, stats, done);
    haptic("success");
    return;
  }

  const index = flash.queue[0];
  const card = deck.cards[index];
  const front = flash.reverse ? card.back : card.front;
  const back = flash.reverse ? card.front : card.back;
  const scene = el("div", "flash-scene");
  const inner = el("div", `flash-card${flash.flipped ? " flash-card--flipped" : ""}`);
  const faceA = el("div", "flash-face flash-face--front");
  faceA.append(el("span", "flash-lang", flash.reverse ? "RU" : "EN"), el("div", "flash-word", front), el("span", "flash-tip", t("нажмите, чтобы перевернуть")));
  const faceB = el("div", "flash-face flash-face--back");
  faceB.append(el("span", "flash-lang", flash.reverse ? "EN" : "RU"), el("div", "flash-word flash-word--small", front), el("div", "flash-answer", back));
  inner.append(faceA, faceB);
  const star = el("button", `flash-star${flash.fav.has(index) ? " flash-star--on" : ""}`, flash.fav.has(index) ? "★" : "☆");
  star.type = "button";
  star.setAttribute("aria-label", t("В избранное"));
  star.setAttribute("aria-pressed", String(flash.fav.has(index)));
  star.addEventListener("pointerdown", (e) => e.stopPropagation());
  star.addEventListener("click", (e) => {
    e.stopPropagation();
    if (flash.fav.has(index)) flash.fav.delete(index);
    else flash.fav.add(index);
    writeLocal(favKey(deck.id), [...flash.fav]);
    const on = flash.fav.has(index);
    star.textContent = on ? "★" : "☆";
    star.classList.toggle("flash-star--on", on);
    star.setAttribute("aria-pressed", String(on));
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      star.animate([{ transform: "scale(1)" }, { transform: "scale(1.35)" }, { transform: "scale(1)" }], { duration: 260, easing: "ease-out" });
    }
    haptic(on ? "success" : "light");
  });
  scene.append(inner, star);
  inner.setAttribute("role", "button");
  inner.tabIndex = 0;
  inner.setAttribute("aria-label", flash.flipped ? front + " · " + back : front);
  let drag = null;
  let suppressTap = false;
  const flip = () => {
    if (inner.dataset.answered || !flash.deck) return;
    flash.flipped = !flash.flipped;
    inner.classList.toggle("flash-card--flipped", flash.flipped);
    inner.setAttribute("aria-label", flash.flipped ? front + " · " + back : front);
    haptic("select");
  };
  scene.addEventListener("click", () => { if (!suppressTap) flip(); });
  inner.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    if (!event.repeat) flip();
  });
  // Карточка следует за пальцем без задержки CSS-переворота. Двигается
  // вся сцена, поэтому при коротком свайпе оборот не меняется.
  inner.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary || e.button !== 0 || inner.dataset.answered || performance.now() < flashNextAt) return;
    suppressTap = false;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    inner.setPointerCapture?.(e.pointerId);
    scene.style.transition = "none";
  });
  inner.addEventListener("pointermove", (e) => {
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    if (!suppressTap && (Math.abs(dx) < 8 || Math.abs(dx) <= Math.abs(e.clientY - drag.y))) return;
    suppressTap = true;
    scene.style.transform = `translateX(${dx}px) rotate(${dx / 22}deg)`;
  });
  const stopDrag = (e) => {
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    drag = null;
    if (e.type === "pointerup" && suppressTap && Math.abs(dx) >= Math.min(scene.clientWidth * 0.28, 90)) {
      answer(dx > 0, inner, Math.sign(dx));
    } else {
      scene.style.transition = "transform 180ms ease-out";
      scene.style.transform = "";
    }
  };
  inner.addEventListener("pointerup", stopDrag);
  inner.addEventListener("pointercancel", stopDrag);
  inner.addEventListener("lostpointercapture", e => {
    if (e.target === inner) stopDrag(e);
  });

  const buttons = el("div", "flash-buttons");
  const again = el("button", "flash-btn flash-btn--again", t("Следующая"));
  again.type = "button";
  again.addEventListener("click", () => answer(false, inner, -1));
  const know = el("button", "flash-btn flash-btn--know", t("Знаю"));
  know.type = "button";
  know.addEventListener("click", () => answer(true, inner, 1));
  buttons.append(again, know);

  const swap = el("button", "flash-swap", flash.reverse ? t("RU → EN · сменить") : t("EN → RU · сменить"));
  swap.type = "button";
  swap.addEventListener("click", () => {
    flash.reverse = !flash.reverse;
    flash.flipped = false;
    showCard();
  });
  body.replaceChildren(progress, stats, scene, buttons, swap);
  body.scrollTop = 0;
}

let flashNextAt = 0;
function answer(known, inner, dir) {
  // Пока предыдущая карточка уезжает, повторный тап не должен списать следующую.
  if (inner.dataset.answered || !inner.isConnected || !flash.deck || !flash.queue.length) return;
  if (performance.now() < flashNextAt) return;
  flashNextAt = performance.now() + 180;
  inner.dataset.answered = "1";
  const index = flash.queue.shift();
  if (known) {
    flash.known.add(index);
    writeLocal(knownKey(flash.deck.id), [...flash.known]);
    if (flash.favOnly) flash.queue = flash.queue.filter((i) => i !== index);
    haptic("success");
  } else {
    // Трудную карточку вернём через несколько других.
    flash.queue.splice(Math.min(flash.queue.length, 4 + Math.floor(Math.random() * 3)), 0, index);
    haptic("light");
  }
  flash.flipped = false;
  const next = () => {
    // Успели открыть другую колоду, поменять направление или выйти.
    if (inner.isConnected && flash.deck) showCard();
  };
  const scene = inner.parentNode;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !scene.animate) return next();
  scene.animate(
    [{ transform: scene.style.transform || "none", opacity: 1 },
     { transform: `translateX(${dir * 110}%) rotate(${dir * 14}deg)`, opacity: 0 }],
    { duration: 210, easing: "ease-in" }
  ).finished.then(next, next);
}

function initFlash() {
  const box = flashEl("flash");
  if (!box) return;
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-labelledby", "flash-title");
  document.addEventListener("keydown", (event) => {
    if (box.hidden || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Escape") {
      if (flash.deck) showDeckList();
      else closeFlash();
    } else if (flash.deck && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      const inner = box.querySelector(".flash-card");
      const right = event.key === "ArrowRight";
      if (inner && !event.repeat) answer(right, inner, right ? 1 : -1);
    } else return;
    event.preventDefault();
  });
  flashEl("flash-close")?.addEventListener("click", closeFlash);
  flashEl("flash-back")?.addEventListener("click", showDeckList);
  flashEl("flash-file")?.addEventListener("change", async (event) => {
    const files = [...(event.target.files || [])];
    event.target.value = "";
    const file = files[0];
    if (!file) return;
    const images = files.filter((f) => f.type.startsWith("image/"));
    const button = document.querySelector(".deck-upload span:last-child");
    try {
      if (images.length && button) button.textContent = t("Распознаю текст на скринах…");
      const lines = images.length
        ? await imageText(images)
        : /\.docx$/i.test(file.name)
        ? await docxText(await file.arrayBuffer())
        : /\.xlsx$/i.test(file.name)
          ? await xlsxText(await file.arrayBuffer())
        : /\.pdf$/i.test(file.name)
          ? await pdfText(await file.arrayBuffer())
          : (await file.text()).split(/\r?\n/);
      const cards = parseCards(lines);
      if (!cards.length) throw new Error("empty");
      const title = images.length ? t("Скрины · {d}", { d: new Date().toLocaleDateString(LOCALE, { day: "numeric", month: "long" }) }) : file.name.replace(/\.(docx|xlsx|txt|pdf)$/i, "");
      const deck = { id: `my-${Date.now()}`, title, cards };
      writeLocal(FLASH_MINE_KEY, [...myDecks(), deck]);
      haptic("success");
      showDeckList();
    } catch {
      showDeckList();
      tg?.showAlert?.(t("Не нашёл в файле карточек. Нужны строки вида «expression — перевод»."));
    }
  });
}

/* ---------- Особые дни: экзамен вместо обычных пар ----------
 * Вместо нескольких пар одного предмета — одна большая плашка (мидтерм,
 * контрольная). Группы — по курсу факультета, предмет — по началу названия.
 */
const SPECIALS = [
  { tenant: "msu-fgp", course: 3, date: "2026-12-15", subject: /английский/i, title: "Midterm", kind: "Английский язык", part: "Лексика · LSP", icon: "🎤", decks: ["fgp-dec15-lsp2", "fgp-dec15-economics", "fgp-dec15-lsp1", "fgp-dec15-lsp10"] },
  { tenant: "msu-fgp", course: 3, date: "2026-10-27", subject: /английский/i, title: "Midterm", kind: "Английский язык", part: "Устная часть", icon: "🎤", decks: ["fgp-lsp-10", "fgp-lsp-1"] },
  { tenant: "msu-fgp", course: 3, date: "2026-10-28", subject: /английский/i, title: "Midterm", kind: "Английский язык", part: "Письменная часть · изложение", icon: "✍️" },
];

function applySpecials() {
  const group = activeGroup();
  if (!group || group.teacher || !els.lessons) return;
  const day = isoDate(dateOfDay(selectedDay));
  const rule = SPECIALS.find((r) => r.tenant === tenant().id && Number(group.course) === r.course && r.date === day);
  if (!rule || els.lessons.querySelector(".special")) return;
  const cards = [...els.lessons.querySelectorAll(":scope > article.card")].filter((c) => rule.subject.test(c.dataset.subject || ""));
  if (!cards.length) return;
  const start = cards.map((c) => c.dataset.start).filter(Boolean).sort()[0] || "";
  const end = cards.map((c) => c.dataset.end).filter(Boolean).sort().at(-1) || "";
  const box = el("div", "special");
  const head = el("div", "special-head");
  head.append(el("span", "special-badge", t(rule.kind)), el("span", "special-time", start && end ? `${start} – ${end}` : ""));
  const title = el("div", "special-title");
  title.append(el("span", "special-icon", rule.icon), el("span", null, rule.title));
  box.append(head, title, el("div", "special-part", t(rule.part)), el("div", "special-luck", t("Удачи! 🍀")));
  if (rule.decks) {
    const study = el("button", "special-study", t("🃏 Учить выражения"));
    study.type = "button";
    study.addEventListener("click", (event) => {
      event.stopPropagation();
      haptic("light");
      openFlash(rule.decks);
    });
    box.append(study);
    box.addEventListener("click", () => openFlash(rule.decks));
    box.classList.add("special--tap");
  }
  for (let i = 0; i < 6; i++) box.append(el("i", `special-spark special-spark--${i + 1}`));
  cards[0].before(box);
  for (const card of cards) {
    // Перемена между скрытыми парами тоже не нужна.
    const next = card.nextElementSibling;
    if (next?.classList.contains("gap") && cards.includes(next.nextElementSibling)) next.remove();
    card.remove();
  }
}

function initNowCard() {
  // Сменили день (в том числе на выходной, где пар нет и список не
  // перерисовывается обычным путём) — лента и карточка тоже обновляются.
  new MutationObserver(() => {
    applySpecials();
    renderRibbon();
    renderNowCard();
  }).observe(els.lessons, { childList: true });
  const box = document.getElementById("nowcard");
  box?.addEventListener("keydown", e => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (!e.repeat) box.click();
    }
  });
  box?.addEventListener("click", () => {
    const card = box._card;
    if (!card || !document.body.contains(card)) return;
    haptic("light");
    openLessonView(card);
  });
}

/* ---------- Дедлайны ----------
 * Общие дедлайны группы (вносит староста, хранятся на сервере) и личные
 * (только в этом телефоне). «Сдано» — личная отметка, тоже в телефоне.
 */
const DEADLINE_URL = `${API_URL}/deadline`;
let dlEditing = null;

function personalKey() {
  return `schedule.deadlines.${activeGroup()?.id || ""}`;
}

function readLocal(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}

function writeLocal(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Без памяти — до перезапуска.
  }
}

function allDeadlines() {
  const group = (notices.deadlines || []).map((d) => repeatDeadline({ ...d, key: `g${d.id}`, shared: true }));
  const mine = readLocal(personalKey(), []).map((d) => repeatDeadline({ ...d, key: `p${d.id}`, shared: false }));
  return [...group, ...mine];
}

/**
 * Еженедельный дедлайн: срок — ближайший в этой неделе или дальше (прошедший
 * держим до конца дня). «Сдано» — только для этой недели: ключ с датой срока.
 */
function repeatDeadline(d) {
  if (d.every !== "week") return d;
  const [day, time] = String(d.due).split("T");
  const at = new Date(`${day}T12:00:00`);
  const today = new Date(new Date().toDateString());
  while (at < today) at.setDate(at.getDate() + 7);
  const next = isoDate(at);
  return { ...d, due: time ? `${next}T${time}` : next, key: `${d.key}@${next}`, firstDue: d.due };
}

function dueDate(due) {
  const [day, time] = String(due).split("T");
  return new Date(`${day}T${time || "23:59"}:00`);
}

function dueLabel(due) {
  const at = dueDate(due);
  const now = new Date();
  const days = Math.round((new Date(at.toDateString()) - new Date(now.toDateString())) / 86400000);
  const time = String(due).includes("T") ? ` ${String(due).slice(11, 16)}` : "";
  if (at < now) return { text: t("просрочено"), cls: "dl-when--late" };
  if (days === 0) return { text: t("сегодня") + time, cls: "dl-when--soon" };
  if (days === 1) return { text: t("завтра") + time, cls: "dl-when--soon" };
  if (days < 7) return { text: t("через {n} дн.", { n: days }) + time, cls: "" };
  return { text: SHORT_DATE.format(at) + time, cls: "" };
}

function renderDeadlines() {
  const body = document.getElementById("dl-body");
  if (!body) return;
  const group = activeGroup();
  document.getElementById("dl-group").textContent = group ? groupLabel(group) : "";
  const done = new Set(readLocal("schedule.deadlinesDone", []));
  const list = allDeadlines().sort((a, b) => {
    const da = done.has(a.key);
    const db = done.has(b.key);
    if (da !== db) return da ? 1 : -1;
    return dueDate(a.due) - dueDate(b.due);
  });
  if (!list.length) {
    const empty = el("div", "dl-empty");
    empty.append(
      el("div", "dl-empty-icon", "📌"),
      el("p", null, t("Дедлайнов пока нет")),
      el("p", "hint", prefs.planner ? t("Срок, который нельзя пропустить: оплатить, отправить, записаться. Добавьте кнопкой ниже.") : notices.canEdit ? t("Добавьте свой или общий для группы — кнопкой ниже.") : t("Добавьте свой — кнопкой ниже. Общие для группы вносит староста."))
    );
    body.replaceChildren(empty);
    return;
  }
  body.replaceChildren(
    ...list.map((d) => {
      const isDone = done.has(d.key);
      const row = el("div", `dl-item${isDone ? " dl-item--done" : ""}`);
      const check = el("button", "dl-check", isDone ? "✓" : "");
      check.type = "button";
      check.setAttribute("aria-label", t("Сдано"));
      check.addEventListener("click", (event) => {
        event.stopPropagation();
        haptic(isDone ? "light" : "success");
        if (isDone) done.delete(d.key);
        else done.add(d.key);
        writeLocal("schedule.deadlinesDone", [...done]);
        renderDeadlines();
      });
      const text = el("div", "dl-text");
      text.append(el("div", "dl-title", d.title));
      const meta = [d.every === "week" ? `↻ ${t("каждую неделю")}` : "", d.subject ? tr(d.subject) : "", d.shared ? t("для группы") : t("личное")].filter(Boolean).join(" · ");
      text.append(el("div", "dl-meta", meta));
      const when = dueLabel(d.due);
      row.append(check, text, el("div", `dl-when ${isDone ? "" : when.cls}`, isDone ? t("сдано") : when.text));
      if (!d.shared || notices.canEdit) {
        row.addEventListener("click", () => openDeadline(d));
      }
      return row;
    })
  );
}

function groupSubjects() {
  const group = activeGroup();
  if (!group || !data) return [];
  return [...new Set(lessonsOf(group.id).map((l) => l.subject))].sort((a, b) => a.localeCompare(b, "ru"));
}

function openDeadline(item = null) {
  dlEditing = item;
  const sheet = document.getElementById("dl-sheet");
  document.getElementById("dl-title-head").textContent = item ? t("Дедлайн") : t("Новый дедлайн");
  document.getElementById("dl-title").value = item?.title || "";
  const subject = document.getElementById("dl-subject");
  subject.replaceChildren(new Option(t("— без предмета —"), ""), ...groupSubjects().map((s) => new Option(tr(s), s)));
  subject.value = item?.subject || "";
  // Без учёбы — ни предметов, ни «курсовых» в подсказке.
  const planner = Boolean(prefs.planner);
  subject.hidden = planner;
  subject.previousElementSibling.hidden = planner;
  document.getElementById("dl-title").placeholder = planner
    ? t("Что сделать? Оплатить, отправить, записаться…")
    : t("Что сдать? Курсовая, реферат, контрольная…");
  const [day, time] = String(item?.due || "").split("T");
  const tomorrow = new Date(Date.now() + 86400000);
  document.getElementById("dl-date").value = day || isoDate(tomorrow);
  document.getElementById("dl-time").value = time || "";
  const groupRow = document.getElementById("dl-group-row");
  groupRow.hidden = !notices.canEdit || Boolean(item);
  document.getElementById("dl-for-group").checked = Boolean(item?.shared);
  const weekly = document.getElementById("dl-weekly");
  if (weekly) weekly.checked = item?.every === "week";
  document.getElementById("dl-delete").hidden = !item;
  document.getElementById("dl-error").hidden = true;
  syncDeadlineSheet();
  presentSheet(sheet, {resetScroll:true});
  const field=document.getElementById("dl-title");
  field.setAttribute("aria-label",field.placeholder);
  if(matchMedia("(pointer:fine)").matches)field.focus({preventScroll:true});
}

/** Подпись под заголовком и выбранная кнопка срока — по текущим полям. */
function syncDeadlineSheet() {
  const shared = dlEditing ? dlEditing.shared : document.getElementById("dl-for-group").checked;
  document.getElementById("dl-sub").textContent = shared ? t("Для группы — увидят все") : t("Личный — видите только вы");
  const value = document.getElementById("dl-date").value;
  for (const chip of document.querySelectorAll("#dl-chips .dl-chip")) {
    const day = isoDate(new Date(Date.now() + Number(chip.dataset.days) * 86400000));
    chip.classList.toggle("dl-chip--on", day === value);
    chip.setAttribute("aria-pressed",String(day===value));
  }
}

function closeDeadline() {
  slideSheetAway(document.getElementById("dl-sheet"));
}

async function sendDeadline(payload) {
  const group = activeGroup();
  const res = await fetch(DEADLINE_URL, {
    method: "POST",
    body: JSON.stringify({ initData: tg?.initData || "", group: group.id, ...payload }),
  });
  const body = await res.json().catch(() => ({}));
  if (!body.ok) throw new Error(body.error || "error");
  notices.deadlines = body.deadlines || [];
}

async function saveDeadlineForm(remove = false) {
  const error = document.getElementById("dl-error");
  const buttons=["dl-save","dl-delete"].map(id=>document.getElementById(id));
  if(buttons[0].disabled)return;
  const title = document.getElementById("dl-title").value.trim();
  const subject = document.getElementById("dl-subject").value;
  const day = document.getElementById("dl-date").value;
  const time = document.getElementById("dl-time").value;
  const due = time ? `${day}T${time}` : day;
  const shared = dlEditing ? dlEditing.shared : document.getElementById("dl-for-group").checked;
  const every = document.getElementById("dl-weekly")?.checked ? "week" : "";
  if (!remove && (!title || !day)) {
    document.getElementById(!title?"dl-title":"dl-date").focus();
    error.textContent = t("Напишите, что сдать, и выберите срок.");
    error.hidden = false;
    return;
  }
  try {
    if (shared) {
      buttons.forEach(button=>button.disabled=true);
      await sendDeadline(remove ? { remove: dlEditing.id } : { id: dlEditing?.id, title, subject, due, every });
    } else {
      const list = readLocal(personalKey(), []);
      const rest = list.filter((d) => d.id !== dlEditing?.id);
      if (!remove) rest.push({ id: dlEditing?.id || Date.now(), title, subject, due, ...(every ? { every } : {}) });
      writeLocal(personalKey(), rest);
    }
  } catch {
    error.textContent = t("Не получилось сохранить — проверьте интернет.");
    error.hidden = false;
    return;
  } finally {
    buttons.forEach(button=>button.disabled=false);
  }
  haptic("success");
  closeDeadline();
  renderDeadlines();
  renderPcAside();
}

function showDeadlines() {
  renderDeadlines();
}

function initDeadlines() {
  const form=document.getElementById("dl-sheet");
  form.addEventListener("input",()=>document.getElementById("dl-error").hidden=true);
  form.addEventListener("keydown",e=>{
    if(e.isComposing)return;
    if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)){
      e.preventDefault();
      document.getElementById("dl-save").click();
    }
  });
  document.getElementById("dl-add")?.addEventListener("click", () => openDeadline());
  document.getElementById("dl-cancel")?.addEventListener("click", closeDeadline);
  document.getElementById("dl-x")?.addEventListener("click", closeDeadline);
  document.getElementById("dl-save")?.addEventListener("click", () => saveDeadlineForm(false));
  document.getElementById("dl-delete")?.addEventListener("click", () => saveDeadlineForm(true));
  document.getElementById("dl-sheet")?.addEventListener("click", (event) => {
    if (event.target.id === "dl-sheet") closeDeadline();
  });
  for (const chip of document.querySelectorAll("#dl-chips .dl-chip")) {
    chip.addEventListener("click", () => {
      haptic("select");
      document.getElementById("dl-date").value = isoDate(new Date(Date.now() + Number(chip.dataset.days) * 86400000));
      syncDeadlineSheet();
    });
  }
  document.getElementById("dl-date")?.addEventListener("change", syncDeadlineSheet);
  document.getElementById("dl-for-group")?.addEventListener("change", syncDeadlineSheet);
}

/* ---------- Фото доски ----------
 * Фото привязаны к паре и дате и хранятся только в этом телефоне (IndexedDB).
 * На сервер ничего не уходит.
 */
const PHOTO_DB = "schedule-photos";
let photoViewing = null;

function photoDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(PHOTO_DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("photos", { keyPath: "id", autoIncrement: true }).createIndex("lesson", "lesson");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function photoStore(mode) {
  const db = await photoDb();
  return db.transaction("photos", mode).objectStore("photos");
}

async function photosFor(lesson) {
  try {
    const store = await photoStore("readonly");
    return await new Promise((resolve) => {
      const req = store.index("lesson").getAll(lesson);
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

/** Ужимаем фото до 1600 px по длинной стороне — память телефона не резиновая. */
function shrinkPhoto(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob((blob) => resolve(blob || file), "image/jpeg", 0.82);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

function boardPhotos(card) {
  const lesson = `${activeGroup()?.id || ""}|${card.dataset.subject}|${isoDate(dateOfDay(selectedDay))}`;
  const box = el("div", "board");
  const strip = el("div", "board-strip");
  const input = el("input");
  input.type = "file";
  input.accept = "image/*";
  input.hidden = true;
  const add = el("button", "lv-action", t("📷 Добавить фото"));
  add.type = "button";
  add.addEventListener("click", () => input.click());
  const fill = async () => {
    const photos = await photosFor(lesson);
    strip.replaceChildren(
      ...photos.map((p) => {
        const url = URL.createObjectURL(p.blob);
        const thumb = el("button", "board-thumb");
        thumb.type = "button";
        thumb.style.backgroundImage = `url(${url})`;
        thumb.addEventListener("click", () => openPhoto(p, url, fill));
        return thumb;
      })
    );
    strip.hidden = !photos.length;
  };
  input.addEventListener("change", async () => {
    for (const file of input.files || []) {
      const blob = await shrinkPhoto(file);
      try {
        const store = await photoStore("readwrite");
        store.add({ lesson, blob, added: Date.now() });
      } catch {
        // Без хранилища (приватный режим) — фото не сохранится.
      }
    }
    input.value = "";
    haptic("success");
    setTimeout(fill, 150);
  });
  box.append(strip, add, input, el("p", "hint", t("Фото хранятся только в вашем телефоне.")));
  fill();
  return box;
}

function openPhoto(photo, url, refresh) {
  photoViewing = { photo, refresh };
  document.getElementById("photo-img").src = url;
  document.getElementById("photo-view").hidden = false;
}

function initPhotos() {
  document.getElementById("photo-close")?.addEventListener("click", () => {
    document.getElementById("photo-view").hidden = true;
  });
  document.getElementById("photo-delete")?.addEventListener("click", async () => {
    if (!photoViewing) return;
    try {
      const store = await photoStore("readwrite");
      store.delete(photoViewing.photo.id);
    } catch {
      // нечего удалять
    }
    document.getElementById("photo-view").hidden = true;
    setTimeout(() => photoViewing?.refresh(), 150);
  });
}

/* ---------- Фон на выбор ----------
 * Живой градиент, узор или небо по времени суток на весь экран. Выбор
 * хранится только в памяти телефона. Слой фона лежит под содержимым и
 * не мешает темам: у них свои цвета карточек и акцента.
 */
const BG_KEY = "schedule.bg";
let bgLayer = null;

function bgChoice() {
  try {
    return localStorage.getItem(BG_KEY) || "";
  } catch {
    return "";
  }
}

function applyBackground() {
  // Фоны на выбор убраны: оформление одно — живой градиент в тон акцента,
  // как обои у iPhone. Небо по времени суток — галочкой, поверх.
  // Живого градиента тоже больше нет — фон сплошной.
  const choice = "";
  document.body.dataset.bg = "";
  document.body.dataset.bgVariant = "";
  if (choice && !bgLayer) {
    bgLayer = el("div", "bg-layer");
    bgLayer.setAttribute("aria-hidden", "true");
    // Три пятна — для живого градиента; узорам и небу они не мешают.
    for (let i = 1; i <= 3; i++) bgLayer.append(el("span", `bg-blob bg-blob--${i}`));
    document.body.prepend(bgLayer);
  }
  const pick = document.getElementById("bg-pick");
  if (pick && pick.value !== choice) pick.value = choice;
}

function applyDecor() {
  const on = decorOn();
  document.body.dataset.decor = on ? "on" : "off";
  if (!skyLayer) {
    skyLayer = el("div", "daysky");
    skyLayer.setAttribute("aria-hidden", "true");
    buildSky(skyLayer);
    document.body.prepend(skyLayer);
  }
  document.body.dataset.daypart = daypart();
  placeSky();
  renderSeason();
}

/** Частицы сезона — только на свободном дне и только если не просили тишины. */
function renderSeason() {
  const free = Boolean(els.lessons?.querySelector(".free-day"));
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const kind = season();
  const show = !calm && (kind === "winter" || (decorOn() && free && kind !== "summer"));
  if (!show) {
    seasonLayer?.remove();
    seasonLayer = null;
    return;
  }
  if (seasonLayer?.dataset.kind === kind) return;
  seasonLayer?.remove();
  seasonLayer = el("div", `season season--${kind}`);
  seasonLayer.dataset.kind = kind;
  seasonLayer.setAttribute("aria-hidden", "true");
  const glyphs = { autumn: ["🍂", "🍁", "🍂"], winter: ["❄", "❅", "❆"], spring: ["🌸", "🌼", "🌸"] }[kind];
  for (let i = 0; i < 9; i++) {
    const bit = el("span", "season-bit", glyphs[i % glyphs.length]);
    bit.style.left = `${(i * 37 + 7) % 96}%`;
    bit.style.setProperty("--d", `${kind === "winter" ? -(i * 3.7 + 1) : (i * 1.7) % 9}s`);
    bit.style.setProperty("--t", `${11 + (i % 4) * 2.5}s`);
    bit.style.setProperty("--s", `${0.75 + (i % 3) * 0.2}`);
    bit.style.setProperty("--x", `${(i % 2 ? 1 : -1) * (18 + (i % 3) * 10)}px`);
    seasonLayer.append(bit);
  }
  document.body.append(seasonLayer);
}

/* ---------- Карточка пары раскрывается ----------
 * Контейнерный переход, как в iOS. Всё движение — только сдвиги, масштаб
 * и прозрачность: их iPhone проигрывает видеочипом, без перерисовки
 * экрана в каждом кадре.
 *  - фон окна — пустая подложка: растёт из карточки масштабом, углы
 *    пересчитываются под масштаб и не сплющиваются;
 *  - сама карточка (её копия) едет только сдвигом — шрифты и переносы
 *    не меняются, прыгать нечему;
 *  - подробности проявляются, когда окно уже раскрылось.
 * На время полёта карточка — в отдельном слое поверх всего; в покое она
 * переезжает в окно на то же место, пиксель в пиксель.
 */
let lessonView = null;

/** Открыта карточка пары или ещё идёт анимация её закрытия. */
function lessonViewBusy() {
  return Boolean(lessonView || document.querySelector(".lv-group"));
}
let lessonCard = null;
const VIEW_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
// Раскрытие — с лёгкой пружиной на финише, как в iOS; закрытие — мягкое,
// без отскока: окно втягивается обратно в карточку.
const OPEN_EASE = "cubic-bezier(.18,.76,.23,1)";
const OPEN_MS = 385;
const CLOSE_MS = 295;
const PANEL_RADIUS = 26;

/** Прямоугольник окна: отступы от краёв экрана. */
function panelRect() {
  const top = Math.max(48, Math.round(innerHeight * 0.08));
  const bottom = Math.round(innerHeight * 0.06);
  // Компьютер: окно пары — посередине, шириной с колонку, а не во весь экран.
  if (window.matchMedia?.("(min-width: 1100px) and (hover: hover) and (pointer: fine)").matches) {
    // Ровно по колонке с парами: карточка остаётся на своём месте.
    const col = els.lessons?.getBoundingClientRect();
    if (col?.width) return { left: Math.round(col.left) - 24, top, width: Math.round(col.width) + 48, height: innerHeight - top - bottom };
    const width = Math.min(720, innerWidth - 120);
    return { left: Math.round((innerWidth - width) / 2), top, width, height: innerHeight - top - bottom };
  }
  return { left: 12, top, width: innerWidth - 24, height: innerHeight - top - bottom };
}

/** Масштаб и сдвиг подложки, чтобы она совпала с прямоугольником rect. */
function surfaceFrame(rect, panel, radius) {
  const sx = rect.width / panel.width;
  const sy = rect.height / panel.height;
  return {
    transform: `translate(${rect.left - panel.left}px, ${rect.top - panel.top}px) scale(${sx}, ${sy})`,
    // Углы — в масштабе подложки, чтобы после масштаба остались круглыми.
    borderRadius: `${radius / sx}px / ${radius / sy}px`,
  };
}

function viewSection(title, ...children) {
  const box = el("section", "lv-section");
  box.append(el("h3", "lv-section-title", title), ...children.filter(Boolean));
  return box;
}

/** Дождаться конца анимации; если сигнал не придёт — подстраховка с запасом. */
function whenDone(animation, ms, fn) {
  let fired = false;
  const run = () => {
    if (fired) return;
    fired = true;
    fn();
  };
  animation?.finished?.then(run, run);
  setTimeout(run, ms + 600);
}

function openLessonView(card) {
  const subject = card.dataset.subject;
  if (!subject || lessonView) return;
  const slots = cardSlots(card);
  const entries = visible.filter((l) => l.subject === subject && (slots.includes(l.slot) || (!slots.length && l.slot == null)));
  if (!entries.length) return;
  lessonCard = card;
  const r = card.getBoundingClientRect();
  const panel = panelRect();
  const radius = parseFloat(getComputedStyle(card).borderTopLeftRadius) || 18;

  const dim = el("div", "lv-dim");
  const group = el("div", "lv-group");
  const surface = el("div", "lv-surface");
  const scroller = el("div", "lv-scroll");
  scroller.setAttribute("role", "dialog");
  scroller.setAttribute("aria-modal", "true");
  for (const node of [surface, scroller]) {
    Object.assign(node.style, {
      left: `${panel.left}px`,
      top: `${panel.top}px`,
      width: `${panel.width}px`,
      height: `${panel.height}px`,
    });
  }

  const bar = el("div", "lv-bar");
  const back = el("button", "lv-back", `‹ ${t("Назад")}`);
  back.type = "button";
  back.addEventListener("click", closeLessonView);
  bar.append(back);

  // Шапка подробностей не копирует кнопки из расписания.
  const slot = el("div", "lv-slot");
  const head = el("div", "lv-head lesson-summary");
  const title = card.querySelector(".subject")?.textContent || tr(subject);
  scroller.setAttribute("aria-label", title);
  const start = card.querySelector(".card-start")?.textContent || card.dataset.start;
  const end = card.querySelector(".card-end")?.textContent || card.dataset.end;
  const kind = datedAssessment(entries[0]);
  if (kind) head.classList.add("di-exam");
  const clock = [start, end].filter(Boolean).join(" – ");
  const summary = [kind || card.querySelector(".slot")?.textContent, clock].filter(Boolean).join(" · ");
  head.append(el("div", "ls-time", summary), el("h2", "", title));
  const info = [...new Set(entries.map(e => e.room).filter(Boolean))].map(roomLabel);
  if (card.classList.contains("card--cancelled")) info.unshift(t("отменена"));
  if (info.length) head.append(el("div", "ls-room", info.join(" · ")));
  const notice = card.querySelector(".card-bignote")?.textContent;
  if (notice) head.append(el("div", "lv-text", notice));
  const detailWidth = panel.width - 32;
  head.style.width = detailWidth + "px";

  const sections = [];
  const manage = el("details", "lesson-manage");
  const toggle = el("summary", "", dashboardCopy("Управление парой", "Manage class", "课程管理", "수업 관리"));
  const controls = el("div", "lv-management");
  manage.append(toggle, controls);
  controls.addEventListener("click", (event) => {
    if (event.target.closest("button")) closeLessonView(true);
  }, true);
  const refreshManagement = () => {
    controls.replaceChildren();
    if (notices.owner || notices.canEdit) addOwnerButtons(card, controls);
    manage.hidden = !controls.childElementCount;
  };
  refreshManagement();
  sections.push(manage);

  // Домашка — первой: за ней чаще всего и открывают пару.
  const items = homeworkFor(card);
  const hw = el("div", "lv-hw");
  if (items.length) {
    for (const item of items) {
      const line = el("div", "lv-hw-item");
      const prefix = item.subgroup ? `${t("гр. {n}", { n: item.subgroup })}: ` : "";
      line.textContent = prefix + item.text;
      hw.append(line);
    }
  } else {
    hw.append(el("div", "lv-empty", t("Домашки пока нет")));
  }
  let hwButton = null;
  if (notices.canEdit && els.hwSheet) {
    hwButton = el("button", "lv-action", items.length ? t("Изменить ДЗ") : t("＋ ДЗ"));
    hwButton.type = "button";
    hwButton.addEventListener("click", () => {
      closeLessonView(true);
      openHomework(card);
    });
  }
  sections.push(viewSection(t("Домашка"), hw, hwButton));

  if (notices.canComment && els.cmSheet) {
    const count = notices.comments.get(commentKey(isoDate(dateOfDay(selectedDay)), subject)) || 0;
    const open = el("button", "lv-action", count ? t("Открыть комментарии ({n})", { n: count }) : t("Написать комментарий"));
    open.type = "button";
    open.addEventListener("click", () => {
      closeLessonView(true);
      openComments(card);
    });
    sections.push(viewSection(t("Комментарии группы"), open));
  }

  const people = [...new Map(entries.flatMap((l) => teachersOf(l.teacher)).map((x) => [x.key, x])).values()];
  if (people.length) {
    const list = el("div", "lv-list");
    for (const person of people) {
      const line = el("div", "lv-person");
      line.append(el("div", "lv-strong", teacherFull(person.key) || person.key));
      if (person.title) line.append(el("div", "lv-muted", person.title));
      const email = TEACHER_EMAILS[person.key];
      if (email) {
        const link = el("a", "lv-link", email);
        link.href = `mailto:${email}`;
        line.append(link);
      }
      list.append(line);
    }
    sections.push(viewSection(people.length > 1 ? t("Преподаватели") : t("Преподаватель"), list));
  }

  const rooms = [...new Set(entries.map((l) => l.room).filter(Boolean))];
  if (rooms.length) {
    const list = el("div", "lv-list");
    for (const room of rooms) {
      const line = el("div", "lv-room");
      line.append(el("span", "lv-strong", roomLabel(room)));
      if (!REMOTE_ROOMS.includes(room.toLowerCase())) {
        const map = el("button", "lv-chip", t("Где это"));
        map.type = "button";
        map.addEventListener("click", () => {
          closeLessonView(true);
          openRoomMap(room);
        });
        line.append(map);
      }
      list.append(line);
    }
    sections.push(viewSection(t("Аудитория"), list));
  }

  const subs = [...new Set(entries.map((l) => l.subgroup).filter(Boolean))];
  if (subs.length) sections.push(viewSection(t("Подгруппы"), el("div", "lv-text", subs.join(", "))));
  const notes = [...new Set(entries.map((l) => l.note).filter(Boolean))];
  if (notes.length) sections.push(viewSection(t("Примечание"), el("div", "lv-text", notes.map(trNote).join("; "))));

  const mine = noteOf(dateOfDay(selectedDay), Number(card.dataset.slot), subject);
  const pen = el("button", "lv-action lv-action--soft", mine ? t("Изменить заметку") : t("Добавить заметку"));
  pen.type = "button";
  pen.addEventListener("click", () => {
    closeLessonView(true);
    openNote(card);
  });
  sections.splice(2, 0, viewSection(t("Моя заметка"), mine ? el("div", "lv-text", mine) : null, pen));
  // «Важно для меня» — теперь только здесь, со звёздочек на карточках убрали.
  const day = dateOfDay(selectedDay);
  const star = el("button", "lv-action lv-action--soft", isMine(subject, day) ? t("★ Важно для меня — снять") : t("☆ Отметить как важное"));
  star.type = "button";
  star.addEventListener("click", () => {
    toggleMine(subject, day);
    const on = isMine(subject, day);
    haptic(on ? "success" : "light");
    star.textContent = on ? t("★ Важно для меня — снять") : t("☆ Отметить как важное");
    applyMine();
  });
  const paintStar = () => {
    const on = isMine(subject, day);
    star.setAttribute("aria-label", star.textContent);
    star.title = star.textContent;
    star.setAttribute("aria-pressed", String(on));
    star.replaceChildren(scheduleControlIcon("M12 2l3 6.5 7 .9-5 5 1.2 7L12 18l-6.2 3.4 1.2-7-5-5 7-.9z"));
  };
  star.className = "ls-star";
  star.addEventListener("click", paintStar);
  paintStar();
  bar.append(el("span", "ls-date", FULL_DATE.format(day)), star);
  sections.push(viewSection(t("Фото доски"), boardPhotos(card)));
  sections.push(viewSection(t("Цвет предмета"), subjectColorPicker(subject)));

  const rest = el("div", "lv-sections");

  for (const section of sections) {
    const action = section.querySelector(":scope > .lv-action");
    if (action && !section.querySelector(".lv-hw-item,.lv-text")) {
      section.classList.add("ls-with-action");
      const heading = section.querySelector(".lv-section-title");
      if (section.querySelector(".lv-empty")) section.querySelector(".lv-hw").hidden = true;
      if (!section.querySelector(".lv-hw")) heading.hidden = true;
      action.append(scheduleControlIcon("M9 6l6 6-6 6"));
    }
  }
  rest.append(...sections);
  scroller.append(bar, slot);
  group.append(surface, scroller);
  document.body.append(dim, group);
  // Измеряем шапку после переноса длинного названия.
  slot.style.marginLeft = "16px";
  slot.style.width = head.style.width;
  slot.append(head);
  // Measure just the header before mounting the sections and changing body styles.
  const calm = reduceMotion() || !head.animate;
  const s = !calm && slot.getBoundingClientRect();
  scroller.append(rest);
  lessonView = { refreshManagement, dim, group, surface, scroller, head, slot, chrome: [bar, rest], panel, radius };
  document.body.classList.add("lesson-open");
  dim.addEventListener("click", closeLessonView);
  dragToClose(lessonView);

  // Системная «назад» в Telegram закрывает подробности, а свайп вниз не
  // сворачивает приложение, пока окно открыто.
  if (tg?.BackButton) {
    tg.BackButton.onClick(closeLessonView);
    tg.BackButton.show();
  }
  try {
    tg?.disableVerticalSwipes?.();
  } catch {
    // Старый Telegram без этой возможности.
  }

  if (calm) {
    slot.style.height = "auto";
    return;
  }

  // Шапка летит в отдельном слое поверх окна от места карточки
  // до места в окне.
  slot.style.height = s.height + "px";
  Object.assign(head.style, { position: "fixed", left: `${s.left}px`, top: `${s.top}px`, margin: "0", zIndex: "1002" });
  document.body.append(head);
  card.style.visibility = "hidden";

  const timing = { duration: OPEN_MS, easing: OPEN_EASE };
  const fly = head.animate(
    [
      { transform: `translate3d(${r.left - s.left}px, ${r.top - s.top}px, 0)`, opacity: .6, filter: "blur(1.8px)" },
      { transform: "translate3d(0,0,0)", opacity: 1, filter: "blur(0px)" }
    ],
    timing
  );
  const from = surfaceFrame(r, panel, radius);
  surface.animate([from, { transform: "none", borderRadius: `${PANEL_RADIUS}px` }], timing);
  // Стеклянная карточка не «защёлкивается» в залитое окно: подложка
  // проявляется поверх неё за первую треть полёта.
  surface.animate([{ opacity: 0 }, { opacity: 1 }], { duration: OPEN_MS * 0.35, easing: "ease-out", fill: "backwards" });
  dim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: OPEN_MS * 0.7, easing: "ease-out" });
  for (const [i, part] of [bar, rest].entries()) {
    // The long scroll surface stays on the compositor. Only the small toolbar softens.
    part.animate([
      { opacity: 0, transform: "translate3d(0,14px,0)", ...(part === bar ? {filter:"blur(1.8px)"} : {}) },
      { opacity: 1, transform: "translate3d(0,0,0)", ...(part === bar ? {filter:"blur(0px)"} : {}) }
    ], {
      duration: 300,
      delay: 52 + i * 36,
      easing: glideEase,
      fill: "backwards",
    });
  }
  whenDone(fly, OPEN_MS, () => {
    // В покое карточка — внутри окна, на том же месте: листается вместе с ним.
    if (lessonView?.head !== head || head.parentNode !== document.body) return;
    Object.assign(head.style, { position: "", left: "", top: "", margin: "", zIndex: "" });
    slot.append(head);
    slot.style.height = "auto";
    card.style.visibility = "";
  });
}

/**
 * Свайп вниз закрывает окно, как на iPhone: из самого верха окно едет за
 * пальцем, затемнение светлеет. Отпустили далеко или резко — окно
 * сворачивается обратно в карточку, чуть-чуть — мягко возвращается.
 */
function dragToClose(view) {
  const { scroller, group, dim } = view;
  let startX, startY, startTime, shift = 0, frame = 0;
  let armed = false, dragging = false;
  let rebound, fade;
  const draw = () => {
    frame = 0;
    if (lessonView !== view) return;
    group.style.transform = `translate3d(0,${shift}px,0)`;
    dim.style.opacity = String(Math.max(.15, 1 - shift / 420));
  };
  function release(event) {
    armed = false;
    cancelAnimationFrame(frame);
    frame = 0;
    if (!dragging || lessonView !== view) return;
    dragging = false;
    const speed = shift / Math.max(1, performance.now() - startTime);
    if (event.type === "touchend" && (shift > 110 || (shift > 30 && speed > .55))) {
      closeLessonView();
      return;
    }
    if (group.style.transform && !reduceMotion() && group.animate) {
      const timing = {duration: 260, easing: glideEase};
      fade = dim.animate([{ opacity: dim.style.opacity }, { opacity: 1 }], timing);
      rebound = group.animate([{ transform: group.style.transform }, { transform: "translate3d(0,0,0)" }], timing);
    }
    group.style.transform = "";
    dim.style.opacity = "";
  }
  scroller.addEventListener("touchstart", event => {
    if (event.touches.length !== 1) return release(event);
    armed = lessonView === view && scroller.scrollTop <= 0 &&
      !event.target.closest("input,textarea,select,[contenteditable=true]");
    dragging = false;
    shift = 0;
    startY = event.touches[0].clientY;
    startX = event.touches[0].clientX;
    startTime = performance.now();
  }, { passive: true });
  scroller.addEventListener("touchmove", event => {
    if (!armed || lessonView !== view) return;
    if (event.touches.length !== 1) return release(event);
    const dy = event.touches[0].clientY - startY;
    if (!dragging) {
      const dx = Math.abs(event.touches[0].clientX - startX);
      if (dy < 0 || scroller.scrollTop > 0 || (dx > 4 && dx > dy)) {
        armed = false;
        return;
      }
      if (dy <= 0 || dx > dy) return;
      dragging = true;
      rebound?.cancel();
      fade?.cancel();
    }
    if (event.cancelable) event.preventDefault();
    shift = Math.max(0, dy * .75);
    if (!frame) frame = requestAnimationFrame(draw);
  }, { passive: false });
  scroller.addEventListener("touchend", release);
  scroller.addEventListener("touchcancel", release);
}

function closeLessonView(instant = false) {
  const view = lessonView;
  if (!view) return;
  // Место карточки — самым первым делом, до любых изменений.
  const card = lessonCard && document.body.contains(lessonCard) ? lessonCard : null;
  const r = card?.getBoundingClientRect();
  lessonView = null;
  if (tg?.BackButton) {
    tg.BackButton.offClick(closeLessonView);
    tg.BackButton.hide();
  }
  syncOverlaySwipes();
  const { dim, group, surface, scroller, head, panel, radius } = view;
  const finish = () => {
    if (card) card.style.visibility = "";
    if (!lessonView) document.body.classList.remove("lesson-open");
    dim.remove();
    group.remove();
    head.remove();
  };
  if (instant === true || !card || !r || !r.height || reduceMotion() || !head.animate) {
    finish();
    return;
  }
  haptic("light");
  // Start at the visible frame, including an interrupted opening or swipe.
  const bounds = surface.getBoundingClientRect();
  const fade = Number(getComputedStyle(dim).opacity);
  const sheetOpacity = Number(getComputedStyle(surface).opacity);
  const scrollBounds = scroller.getBoundingClientRect();
  const detached = head.parentNode === document.body;
  const floating = detached && head.getBoundingClientRect();
  const alpha = detached && getComputedStyle(head).opacity;
  for (const node of [group, dim, surface, scroller, head]) {
    node.getAnimations().forEach(animation => animation.cancel());
  }
  group.style.transform = "";
  group.style.pointerEvents = "none";
  dim.style.pointerEvents = "none";
  scroller.style.pointerEvents = "none";
  group.inert = true;
  card.style.visibility = "";
  const timing = { duration: CLOSE_MS, easing: "cubic-bezier(.24,.64,.25,1)", fill: "forwards" };
  const fly = surface.animate([
    { ...surfaceFrame(bounds, panel, PANEL_RADIUS), opacity: sheetOpacity },
    { ...surfaceFrame(r, panel, radius), opacity: 0 }
  ], timing);
  const offset = scrollBounds.top - panel.top;
  const travel = (r.top + r.height / 2 - scrollBounds.top - scrollBounds.height / 2) * .16;
  scroller.animate([
    { transform: `translateY(${offset}px)`, opacity: 1 },
    { transform: `translateY(${offset + travel}px) scale(.965)`, opacity: 0 }
  ], { ...timing, duration: 205 });
  head.animate([{filter:"blur(0px)"}, {filter:"blur(2px)"}], {...timing, duration:190});
  if (detached) {
    Object.assign(head.style, { left: floating.left + "px", top: floating.top + "px" });
    head.animate([{ opacity: alpha }, { opacity: 0 }], { ...timing, duration: 150 });
  }
  dim.animate([{ opacity: fade }, { opacity: 0 }], timing);
  whenDone(fly, CLOSE_MS, finish);
}

/* ---------- Заготовки, пока грузится расписание ---------- */
function renderSkeleton() {
  if (!els.lessons || els.lessons.children.length) return;
  const nodes = [];
  for (let i = 0; i < 3; i++) {
    const card = el("div", "skeleton");
    card.append(el("span", "skeleton-time"), el("span", "skeleton-lines"));
    nodes.push(card);
  }
  els.lessons.replaceChildren(...nodes);
}

/** Прогресс идущей пары кольцом рядом с «осталось». */
function setNowRing(badge, part) {
  let ring = badge.querySelector(".now-ring");
  if (!ring) {
    ring = el("span", "now-ring");
    badge.querySelector(".now-left")?.before(ring);
  }
  ring.style.setProperty("--p", Math.min(1, Math.max(0, part)).toFixed(3));
}

/* ---------- Подписка в календаре телефона ---------- */

let calendarSheet = null;

/** Ссылка на расписание группы в формате календаря — с выбранными языками и курсами. */
function calendarUrl() {
  // Преподаватель — его пары на всех факультетах вуза, как в приложении.
  if (prefs.teacher) return `${API_URL}/ics/${tenantId()}/teacher/${encodeURIComponent(prefs.teacher)}.ics`;
  const group = groupById(prefs.group);
  if (!group) return "";
  const id = tenantId();
  const raw = id === DEFAULT_TENANT ? group.id : group.id.slice(id.length + 1);
  const keep = {};
  for (const name of ["main", "mainGroup", "lang2", "lang2Group", "lang3", "military", "pe", "rki", "mfkSlot"]) {
    if (prefs[name] != null && prefs[name] !== "") keep[name] = prefs[name];
  }
  if (prefs.electives?.length) keep.electives = prefs.electives;
  if (mfkAvailable() && prefs.mfk?.length) keep.mfk = prefs.mfk;
  const json = JSON.stringify(keep);
  const query = json === "{}" ? "" : `?f=${btoa(String.fromCharCode(...new TextEncoder().encode(json))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
  return `${API_URL}/ics/${id}/${encodeURIComponent(raw)}.ics${query}`;
}

function openOutside(url) {
  if (tg?.openLink) tg.openLink(url);
  else window.open(url, "_blank");
}

function openCalendar() {
  if (!data) return;
  if (!calendarSheet) {
    calendarSheet = el("div", "sheet-backdrop");
    calendarSheet.hidden = true;
    const sheet = el("div", "sheet sheet--abs sheet--calendar");
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    const top = el("div", "sheet-top");
    const close = el("button", "icon", "×");
    close.type = "button";
    close.setAttribute("aria-label", t("Закрыть"));
    close.addEventListener("click", closeCalendar);
    top.append(el("h2", "", PC_WIDE?.matches ? t("В мой календарь") : t("В календарь телефона")), close);
    sheet.append(top, el("div", "cal-body"));
    calendarSheet.append(sheet);
    calendarSheet.addEventListener("click", (event) => {
      if (event.target === calendarSheet) closeCalendar();
    });
    document.body.append(calendarSheet);
  }
  renderCalendar();
  presentSheet(calendarSheet);
}

function closeCalendar() {
  const sheet = calendarSheet;
  if (!sheet || sheet.hidden || sheet.classList.contains("sheet-backdrop--out")) return;
  haptic("light");
  slideSheetAway(sheet);
}

function renderCalendar() {
  const body = calendarSheet.querySelector(".cal-body");
  const url = calendarUrl();
  if (!url) {
    body.replaceChildren(el("p", "hint", t("Календарь пока собирается только для группы студента. Выберите группу в настройках.")));
    return;
  }
  const button = (label, action) => {
    const node = el("button", "cal-btn", label);
    node.type = "button";
    node.addEventListener("click", () => {
      haptic("light");
      action(node);
    });
    return node;
  };
  const google = button(t("Google Календарь (Android)"), () =>
    openOutside(`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(url.replace(/^https:/, "webcal:"))}`)
  );
  // Telegram открывает только http(s) — сервер перенаправит на webcal://,
  // и iPhone сам предложит подписаться.
  const apple = button(t("iPhone и Mac"), () => openOutside(`${url}${url.includes("?") ? "&" : "?"}open=1`));
  const copy = button(t("Скопировать ссылку"), async (node) => {
    let done = false;
    try {
      await navigator.clipboard.writeText(url);
      done = true;
    } catch {
      const field = document.createElement("textarea");
      field.value = url;
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.append(field);
      field.select();
      try {
        done = document.execCommand("copy");
      } catch {
        done = false;
      }
      field.remove();
    }
    const was = node.dataset.label || node.textContent;
    node.dataset.label = was;
    node.textContent = done ? t("Ссылка скопирована") : url;
    if (done) setTimeout(() => (node.textContent = was), 2500);
  });
  copy.classList.add("cal-btn--plain");
  body.replaceChildren(
    el("p", "", t("Пары появятся в обычном календаре — рядом с остальными делами и в его виджете на главном экране. Календарь сам обновляет их несколько раз в день.")),
    google,
    apple,
    copy,
    el("p", "hint", t("Яндекс, Outlook и другие: «Добавить календарь по ссылке» — вставьте скопированную ссылку. Учтены ваши языки, курсы по выбору и МФК, а отмены и замены появляются в календаре сами.")),
    el("p", "hint", prefs.teacher
      ? t("В ссылке только факультет и фамилия из расписания — без Telegram.")
      : t("В ссылке только факультет, группа и выбранные предметы — без имени и Telegram."))
  );
}

// Повторное чтение той же группы для 35 дат не должно 35 раз обходить
// все факультетские пары. Кэшируем только исходные строки: настройки,
// отмены и замены применяются заново для каждого дня.
const lessonIndex = new WeakMap();
function indexedLessons() {
  const rows = data.lessons;
  let index = lessonIndex.get(rows);
  // У преподавателя массив пополняется при загрузке других факультетов.
  if (!index || index.size !== rows.length) {
    index = { size: rows.length, groups: new Map(), teachers: new Map() };
    lessonIndex.set(rows, index);
  }
  return index;
}

function lessonsOf(groupId) {
  const { groups } = indexedLessons();
  if (!groups.has(groupId)) groups.set(groupId, data.lessons.filter((l) => l.group === groupId));
  return groups.get(groupId);
}

function rowsForTeacher(key) {
  const index = indexedLessons();
  if (!index.byTeacherReady) {
    // A row can name several lecturers. Parse each distinct field just once
    // for the whole search, even when showing every lecturer in a group.
    const parsed = new Map();
    for (const row of data.lessons) {
      if (!parsed.has(row.teacher)) parsed.set(row.teacher, new Set(teachersOf(row.teacher).map(p => p.key)));
      for (const id of parsed.get(row.teacher)) {
        if (!index.teachers.has(id)) index.teachers.set(id, []);
        index.teachers.get(id).push(row);
      }
    }
    index.byTeacherReady = true;
  }
  return index.teachers.get(key) || [];
}

function subgroupsOf(groupId, subject) {
  return [
    ...new Set(
      lessonsOf(groupId)
        .filter((l) => l.subject === subject && l.subgroup)
        .map((l) => l.subgroup)
    ),
  ].sort((a, b) => a - b);
}

/* ---------- Экран настройки ---------- */

/** «1 курс» бакалавриата и магистратуры — разные вещи, поэтому ключ общий. */
function courseKey(group) {
  return `${group.level}|${group.course}`;
}

function courseTitle(group) {
  return group.level === "магистратура"
    ? t("{n} курс магистратуры", { n: group.course })
    : t("{n} курс", { n: group.course });
}

function fillCourses() {
  const seen = new Map();
  for (const group of data.groups) {
    if (!seen.has(courseKey(group))) seen.set(courseKey(group), group);
  }
  els.course.replaceChildren(
    ...[...seen].map(([key, group]) => new Option(courseTitle(group), key))
  );

  const saved = prefs.group && groupById(prefs.group);
  if (saved) els.course.value = courseKey(saved);
  fillGroups();
}

function fillGroups() {
  const key = els.course.value;
  const groups = data.groups.filter((g) => courseKey(g) === key);
  els.group.replaceChildren(...groups.map((g) => new Option(g.title, g.id)));
  if (prefs.group && groups.some((g) => g.id === prefs.group)) {
    els.group.value = prefs.group;
  }
  fillLanguages();
}

function fillLanguages() {
  const groupId = els.group.value;
  const subjects = [...new Set(lessonsOf(groupId).map((l) => l.subject))];

  // Основной язык: студент ходит либо на английский, либо на русский.
  const mains = subjects.filter((name) => {
    if (MAIN_LANGS.includes(name)) return true;
    const match = LANGUAGE_COURSE.exec(name);
    return match && !match[2] && !match[3] && !match[6] && match[0] === name &&
      LANGUAGE_FLAGS.some(([pattern]) => pattern.test(match[4])) && !/[,/]/.test(match[4]);
  });
  els.mainRow.hidden = mains.length === 0;
  if (mains.length) {
    els.main.replaceChildren(
      new Option(t("не выбран"), ANY),
      ...mains.map((s) => new Option(withFlag(s), s))
    );
    els.main.value = mains.includes(prefs.main) ? prefs.main : ANY;
  }
  fillMainSubgroups();

  const second = subjects.filter((s) => LANG2.test(s)).sort();
  els.lang2Row.hidden = second.length === 0;
  if (second.length) {
    els.lang2.replaceChildren(
      new Option(t("не выбран"), ANY),
      ...second.map((s) => new Option(withFlag(s), s))
    );
    els.lang2.value = second.includes(prefs.lang2) ? prefs.lang2 : ANY;
  }

  // Третий язык берут вдобавок ко второму, поэтому спрашиваем отдельно.
  // По умолчанию его не показываем: ходят на него единицы.
  const third = subjects.filter((s) => LANG3.test(s)).sort();
  els.lang3Row.hidden = third.length === 0;
  if (third.length) {
    els.lang3.replaceChildren(
      new Option(t("не хожу"), ANY),
      ...third.map((s) => new Option(withFlag(s), s))
    );
    els.lang3.value = third.includes(prefs.lang3) ? prefs.lang3 : ANY;
  }

  // Военную кафедру спрашиваем только там, где она есть в расписании.
  if (els.militaryRow) {
    els.militaryRow.hidden = !subjects.some((s) => MILITARY.test(s));
    els.military.value = prefs.military === "yes" ? "yes" : "no";
  }
  // Физкультуру — тоже только там, где она есть в расписании.
  if (els.peRow) {
    els.peRow.hidden = !subjects.some((s) => PE.test(s));
    els.pe.value = prefs.pe === "no" ? "no" : "";
  }
  if (els.rkiRow) {
    els.rkiRow.hidden = !subjects.some((s) => RKI.test(s));
    els.rki.value = prefs.rki === "yes" ? "yes" : "";
  }
  if (els.mfkSlotRow) {
    els.mfkSlotRow.hidden = !subjects.some((s) => isMfkSlot(s));
    els.mfkSlot.value = prefs.mfkSlot === "no" ? "no" : "";
  }

  fillLang2Subgroups();
  fillElectives();
  fillPairs();
}

/* ---------- Мои пары ----------
   У многих факультетов в одно время у группы стоит несколько карточек: язык
   у разных преподавателей, курсы по выбору. В данных это никак не помечено,
   поэтому находим такие места сами и даём выбрать своё. У ФГП свои настройки
   (язык, подгруппа, дисциплины по выбору) — его не трогаем. */

/** Пара уже разобрана другими настройками — её в «Мои пары» не берём. */
function pairHandled(lesson) {
  return Boolean(lesson.elective || lesson.subgroup || LANG2.test(lesson.subject) || LANG3.test(lesson.subject) || MILITARY.test(lesson.subject));
}

function overlaps(a, b) {
  if (a.day !== b.day || a.slot !== b.slot) return false;
  if (a.week !== "all" && b.week !== "all" && a.week !== b.week) return false;
  if (a.dates?.length && b.dates?.length) {
    const mine = new Set(a.dates);
    return b.dates.some((day) => mine.has(day));
  }
  return true;
}

let parallelCache = { key: "", sets: [] };

/** Наборы пар группы, идущих в одно время (больше одной карточки). */
function parallelSets(groupId) {
  const key = `${tenantId()}|${groupId}|${data.lessons.length}`;
  if (parallelCache.key === key) return parallelCache.sets;
  let sets = [];
  if (tenantId() !== "msu-fgp") {
    const list = lessonsOf(groupId).filter((l) => !pairHandled(l));
    const parent = list.map((_, i) => i);
    const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        if (overlaps(list[i], list[j])) parent[find(i)] = find(j);
      }
    }
    const groups = new Map();
    list.forEach((lesson, i) => {
      const root = find(i);
      if (!groups.has(root)) groups.set(root, []);
      groups.get(root).push(lesson);
    });
    sets = [...groups.values()].filter((set) => set.length > 1);
  }
  parallelCache = { key, sets };
  return sets;
}

/** Что можно выбрать: предметы, идущие в одно время, и преподаватели одного предмета. */
function pairChoices(groupId) {
  const subjects = new Set();
  const teachers = new Map();
  for (const set of parallelSets(groupId)) {
    const names = new Set(set.map((l) => l.subject));
    if (names.size > 1) names.forEach((name) => subjects.add(name));
    for (const name of names) {
      const who = new Set(set.filter((l) => l.subject === name && l.teacher).map((l) => l.teacher));
      if (who.size > 1) {
        if (!teachers.has(name)) teachers.set(name, new Set());
        who.forEach((person) => teachers.get(name).add(person));
      }
    }
  }
  return { subjects: [...subjects].sort(), teachers };
}

let hiddenCache = { key: "", hidden: new Set() };

/** Пары, которые студент скрыл выбором в «Моих парах». */
function pairsHidden() {
  const group = prefs?.group;
  const pick = prefs?.pick?.group === group ? prefs.pick : null;
  const key = `${tenantId()}|${group}|${data?.lessons?.length}|${JSON.stringify(pick)}`;
  if (hiddenCache.key === key) return hiddenCache.hidden;
  const hidden = new Set();
  if (pick && group) {
    const wanted = new Set(pick.subjects || []);
    const teachers = pick.teachers || {};
    for (const set of parallelSets(group)) {
      let keep = set;
      if (wanted.size && new Set(set.map((l) => l.subject)).size > 1) {
        const mine = keep.filter((l) => wanted.has(l.subject));
        if (mine.length) keep = mine;
      }
      for (const [subject, teacher] of Object.entries(teachers)) {
        if (keep.some((l) => l.subject === subject && l.teacher === teacher)) {
          keep = keep.filter((l) => l.subject !== subject || l.teacher === teacher);
        }
      }
      const kept = new Set(keep);
      set.forEach((lesson) => kept.has(lesson) || hidden.add(lesson));
    }
  }
  hiddenCache = { key, hidden };
  return hidden;
}

function fillPairs() {
  if (!els.pairsRow) return;
  const groupId = els.group.value;
  const { subjects, teachers } = pairChoices(groupId);
  els.pairsRow.hidden = !subjects.length && !teachers.size;
  if (els.pairsRow.hidden) return;
  const pick = prefs.pick?.group === groupId ? prefs.pick : {};
  const chosen = new Set(pick.subjects || []);
  const nodes = [];
  if (subjects.length) {
    nodes.push(el("p", "hint", t("Предметы в одно время — отметьте свои:")));
    for (const subject of subjects) {
      const row = el("label", "check");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.value = subject;
      box.dataset.pick = "subject";
      box.checked = chosen.has(subject);
      row.append(box, el("span", null, tr(subject)));
      nodes.push(row);
    }
  }
  for (const [subject, who] of [...teachers].sort((a, b) => a[0].localeCompare(b[0], "ru"))) {
    const label = el("label", "pick-teacher");
    label.append(el("span", null, `${tr(subject)} — ${t("ваш преподаватель")}`));
    const select = document.createElement("select");
    select.dataset.pick = "teacher";
    select.dataset.subject = subject;
    select.append(new Option(t("показывать всех"), ""), ...[...who].sort().map((name) => new Option(name, name)));
    select.value = pick.teachers?.[subject] && who.has(pick.teachers[subject]) ? pick.teachers[subject] : "";
    label.append(select);
    nodes.push(label);
  }
  els.pairs.replaceChildren(...nodes);
}

function readPick() {
  if (!els.pairsRow || els.pairsRow.hidden) return null;
  const subjects = [...els.pairs.querySelectorAll('input[data-pick="subject"]:checked')].map((box) => box.value);
  const teachers = {};
  els.pairs.querySelectorAll('select[data-pick="teacher"]').forEach((select) => {
    if (select.value) teachers[select.dataset.subject] = select.value;
  });
  if (!subjects.length && !Object.keys(teachers).length) return null;
  return { group: els.group.value, subjects, teachers };
}

function fillElectives() {
  const subjects = [
    ...new Set(
      lessonsOf(els.group.value)
        .filter((l) => l.elective === ELECTIVE || SESSION_ELECTIVE.test(l.subject) ||
          (!mfkAvailable() && (SESSION_MFK.test(l.subject) || /мфк/i.test(l.type || ""))))
        .map((l) => l.subject)
    ),
  ].sort();

  if (tenantId() === "msu-fgp") {
    const seen = new Set(subjects.map(sessionCourseKey));
    for (const event of window.fgpWinterSession || []) {
      if (!event.groups.includes(els.group.value) || !SESSION_ELECTIVE.test(event.subject)) continue;
      const key = sessionCourseKey(event.subject);
      if (seen.has(key)) continue;
      seen.add(key);
      subjects.push(event.subject.replace(SESSION_ELECTIVE, "").replace(/\s*\((?:акад\.|проф\.|доц\.|ст\.\s*пр|пр\.|преп\.).*/i, "").trim());
    }
    subjects.sort();
  }
  els.electivesRow.hidden = subjects.length === 0;
  if (!subjects.length) return;

  // Настройки предыдущей группы к новой не относятся.
  const chosen = new Set(
    (prefs.electives || []).filter((s) => subjects.includes(s))
  );

  els.electives.replaceChildren(
    ...subjects.map((subject) => {
      const row = el("label", "check");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.value = subject;
      box.checked = chosen.has(subject);
      row.append(box, el("span", null, tr(subject)));
      return row;
    })
  );
}

function fillMainSubgroups() {
  const subject = els.mainRow.hidden ? "" : els.main.value;
  const subgroups = subject ? subgroupsOf(els.group.value, subject) : [];
  // Спрашивать подгруппу, когда она одна, незачем.
  els.mainGroupRow.hidden = subgroups.length < 2;
  if (subgroups.length >= 2) {
    els.mainGroup.replaceChildren(
      new Option(t("показывать все"), ANY),
      ...subgroups.map((n) => new Option(t("гр. {n}", { n }), String(n)))
    );
    els.mainGroup.value = prefs.mainGroup != null ? String(prefs.mainGroup) : ANY;
  }
}

function fillLang2Subgroups() {
  const subject = els.lang2.value;
  const subgroups = subject ? subgroupsOf(els.group.value, subject) : [];
  // Спрашивать подгруппу, когда она одна, незачем.
  els.lang2GroupRow.hidden = subgroups.length < 2;
  if (subgroups.length >= 2) {
    // Рядом с номером — свои преподаватели подгруппы: «гр. 2 — Денисова».
    // По одному номеру не понять, какая подгруппа твоя.
    const own = (n) => {
      const names = new Set();
      const mine = lessonsOf(els.group.value).filter((l) => l.subject === subject);
      for (const l of mine) {
        if (l.subgroup !== n || !l.teacher) continue;
        const shared = mine.some((o) => o !== l && o.day === l.day && o.slot === l.slot && o.teacher === l.teacher && o.subgroup !== n);
        if (!shared) names.add(String(l.teacher).split(" ")[0]);
      }
      return [...names].slice(0, 2).join(", ");
    };
    els.lang2Group.replaceChildren(
      new Option(t("показывать все"), ANY),
      ...subgroups.map((n) => {
        const who = own(n);
        return new Option(who ? `${t("гр. {n}", { n })} — ${who}` : t("гр. {n}", { n }), String(n));
      })
    );
    els.lang2Group.value = prefs.lang2Group != null ? String(prefs.lang2Group) : ANY;
  }
}

function collectPrefs() {
  const main = els.mainRow.hidden ? "" : els.main.value;
  const lang2 = els.lang2Row.hidden ? "" : els.lang2.value;
  return {
    group: els.group.value,
    main: main || null,
    mainGroup:
      els.mainGroupRow.hidden || !els.mainGroup.value
        ? null
        : Number(els.mainGroup.value),
    lang2: lang2 || null,
    lang2Group:
      els.lang2GroupRow.hidden || !els.lang2Group.value
        ? null
        : Number(els.lang2Group.value),
    lang3: (els.lang3Row.hidden ? "" : els.lang3.value) || null,
    military: els.militaryRow && !els.militaryRow.hidden && els.military.value === "yes" ? "yes" : "no",
    pe: els.peRow && !els.peRow.hidden && els.pe.value === "no" ? "no" : null,
    rki: els.rkiRow && !els.rkiRow.hidden && els.rki.value === "yes" ? "yes" : null,
    mfkSlot: els.mfkSlotRow && !els.mfkSlotRow.hidden && els.mfkSlot.value === "no" ? "no" : null,
    electives: [...els.electives.querySelectorAll("input:checked")].map(
      (box) => box.value
    ),
    pick: readPick(),
    // МФК и напоминания отмечают прямо в списке, без кнопки «Сохранить».
    mfk: prefs?.mfk || [],
    remindMorning: Boolean(prefs?.remindMorning),
    remindBefore: Boolean(prefs?.remindBefore),
    remindChanges: prefs?.remindChanges,
    remindWake: Boolean(prefs?.remindWake),
    remindWakeLead: wakeLead(),
    remindAsked: Boolean(prefs?.remindAsked),
  };
}

/** Студент или преподаватель: у преподавателя вместо группы — фамилия. */
function fillRole() {
  if (!els.role) return;
  // Режим ежедневника — отдельный переключатель; здесь — кем был до него.
  const back = prefs.planner ? prefs.study || {} : prefs;
  els.role.value = back.teacher ? "teacher" : "student";
  loadTeacherNames().then(() => {
    const keys = allTeachers();
    els.teacher.replaceChildren(
      ...keys.map((key) => new Option(teacherFull(key) ? `${key} — ${teacherFull(key)}` : key, key))
    );
    if (prefs.teacher && keys.includes(prefs.teacher)) els.teacher.value = prefs.teacher;
  });
  applyRole();
}

function applyRole() {
  const teacher = els.role?.value === "teacher";
  const planner = els.role?.value === "planner";
  els.studentFields.hidden = teacher || planner;
  if (els.teacherRow) els.teacherRow.hidden = !teacher;
  // Без учёбы вуз не нужен: прячем выбор факультета.
  for (const id of ["tenant-row", "tenant-uni-row"]) {
    const row = document.getElementById(id);
    if (row) row.hidden = planner;
  }
}

/**
 * Режим ежедневника: только свои дела, без вуза, группы и пар. Включается
 * отдельным переключателем и не трогает выбор вуза — группа и преподаватель
 * откладываются в prefs.study и возвращаются, когда режим выключают.
 */
/** Куда нажали последний раз: из этой точки раскрывается смена режима. */
let lastPress = { x: innerWidth / 2, y: innerHeight / 2 };
document.addEventListener("pointerdown", (event) => {
  lastPress = { x: event.clientX, y: event.clientY };
}, { capture: true, passive: true });

let modeSwitching = false;

/**
 * Смена режима «расписание ⇄ ежедневник»: цвет раскрывается кругом из точки
 * нажатия и накрывает экран, под ним режим меняется, на плашке всплывает
 * название режима — и она тает, открывая уже новый экран.
 */
function setPlannerMode(on) {
  if (Boolean(prefs.planner) === on || modeSwitching) return;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (calm || !document.body.animate) return applyPlannerMode(on);
  modeSwitching = true;
  haptic("select");
  const { x, y } = lastPress;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 24;
  const veil = el("div", "mode-veil");
  veil.setAttribute("aria-hidden", "true");
  const card = el("div", "mode-veil-card");
  card.append(el("div", "mode-veil-icon", on ? "📓" : "📅"), el("div", "mode-veil-title", on ? t("Ежедневник") : t("Расписание")));
  veil.append(card);
  document.body.append(veil);
  const grow = veil.animate(
    [{ clipPath: `circle(0px at ${x}px ${y}px)` }, { clipPath: `circle(${radius}px at ${x}px ${y}px)` }],
    { duration: 460, easing: "cubic-bezier(0.55, 0, 0.1, 1)", fill: "forwards" }
  );
  card.animate(
    [{ opacity: 0, transform: "translateY(14px) scale(0.92)" }, { opacity: 1, transform: "none" }],
    { duration: 420, delay: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" }
  );
  grow.finished.then(() => {
    applyPlannerMode(on);
    haptic("success");
    setTimeout(() => {
      const gone = veil.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: "ease-out", fill: "forwards" });
      card.animate([{ transform: "none" }, { transform: "scale(1.06)" }], { duration: 420, easing: "ease-out", fill: "forwards" });
      gone.finished.then(() => {
        veil.remove();
        modeSwitching = false;
      });
    }, 420);
  }).catch(() => {
    veil.remove();
    modeSwitching = false;
  });
}

function applyPlannerMode(on) {
  if (on) {
    const study = { group: prefs.group, teacher: prefs.teacher, teacherName: prefs.teacherName, mfk: prefs.mfk || [] };
    prefs = { ...prefs, planner: true, study, group: undefined, teacher: undefined, teacherName: undefined, mfk: [] };
  } else {
    const study = prefs.study || {};
    prefs = { ...prefs, ...study, planner: undefined, study: undefined };
  }
  savePrefs(prefs);
  notices.group = null;
  fillRole();
  const group = activeGroup();
  if (on) countOpen({ id: "свои дела", course: null, level: "свои дела" });
  else if (group?.teacher) countOpen(teacherVisit(group.teacher));
  else if (group) countOpen({ id: group.id, course: group.course, level: group.level });
  sendReminderSettings();
  refreshFreedom();
  renderPlannerMode();
  // Выключили, а группы ещё не было: сразу к выбору вуза и группы.
  if (!on && !group && settingsNav.built) openSettingsPage("study");
  else if (settingsNav.built) openSettingsPage(settingsNav.open || "");
  // Новый режим — с чистого листа: сегодняшний день, экран собирается заново
  // и подгружает своё (дела или пары), а не остаётся от прошлого режима.
  const menu = document.getElementById("menu-pop");
  if (menu) menu.hidden = true;
  els.menu?.setAttribute("aria-expanded", "false");
  const modeRowSwitch = document.querySelector("#menu-pop .menu-mode .mode-switch");
  modeRowSwitch?.setAttribute("aria-checked", String(Boolean(prefs.planner)));
  if (prefs.planner || group) {
    selectedWeek = 0;
    selectedDay = ((new Date().getDay() + 6) % 7) + 1;
    tab = "";
    openTab("schedule");
  } else if (!settingsNav.built) {
    showPicker();
    openSettingsPage("study");
  }
}

function renderPlannerMode() {
  const box = settingsNav.mode;
  if (!box) return;
  const on = Boolean(prefs.planner);
  box.classList.toggle("settings-mode--on", on);
  const sub = box.querySelector(".settings-row-sub");
  if (sub) sub.textContent = on ? t("Включён: только свои дела, неделя и месяц") : t("Только свои дела — без вуза, группы и пар");
  box.querySelector(".mode-switch")?.setAttribute("aria-checked", String(on));
  // В ежедневнике всё применяется сразу — «Сохранить» с согласием на
  // обработку данных о группе там ни к чему.
  els.picker?.classList.toggle("picker--planner", on);
}

/* ---------- Первый запуск: настройка по шагам ----------
 * Новичку — не лента из десятка списков, а экраны по одному вопросу:
 * кто вы → вуз → факультет → курс → группа. Большие кнопки, листание
 * вперёд и назад (кнопкой или свайпом вправо). Под капотом — те же поля
 * обычной настройки, поэтому сохранение и всё остальное не меняется.
 * Смена факультета перезапускает приложение — шаг, на котором остановились,
 * запоминаем и продолжаем с него.
 */
const ONBOARD_STEP_KEY = "schedule.onboardStep";
const ONBOARD_UNI_KEY = "schedule.onboardUni";
const onboard = { box: null, stack: [], skipped: false, uni: "" };

const AFTER_SWITCH_KEY = "schedule.afterSwitch";

function onboardingWanted() {
  try {
    if (localStorage.getItem(AFTER_SWITCH_KEY)) {
      localStorage.removeItem(AFTER_SWITCH_KEY);
      onboard.skipped = true;
      return false;
    }
  } catch {}
  return !onboard.skipped && !prefs.group && !prefs.teacher && !prefs.planner;
}

function openOnboarding() {
  if (!onboard.box) {
    const box = el("section", "onboard");
    box.id = "onboard";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    // Свайп вправо — шаг назад, как в обычных приложениях.
    let x0 = null;
    box.addEventListener("touchstart", (e) => (x0 = e.touches[0].clientX), { passive: true });
    box.addEventListener("touchend", (e) => {
      if (x0 !== null && e.changedTouches[0].clientX - x0 > 70) onboardBack();
      x0 = null;
    });
    document.body.append(box);
    onboard.box = box;
  }
  let step = "who";
  try {
    step = localStorage.getItem(ONBOARD_STEP_KEY) || "who";
    onboard.uni = localStorage.getItem(ONBOARD_UNI_KEY) || "";
    localStorage.removeItem(ONBOARD_STEP_KEY);
  } catch {
    // Без памяти — с первого шага.
  }
  onboard.stack = step === "who" ? [] : ["who", "uni", "faculty"].slice(0, step === "course" ? 3 : 1);
  onboard.box.hidden = false;
  document.body.classList.add("onboarding");
  onboardShow(step, 1);
}

function closeOnboarding() {
  if (onboard.box) onboard.box.hidden = true;
  document.body.classList.remove("onboarding");
}

function onboardGo(step) {
  haptic("select");
  onboard.stack.push(onboard.current);
  onboardShow(step, 1);
}

function onboardBack() {
  if (!onboard.stack.length) return;
  haptic("light");
  onboardShow(onboard.stack.pop(), -1);
}

function onboardOption(icon, title, hint, onPick, extra = "") {
  const button = el("button", `onboard-option ${extra}`.trim());
  button.type = "button";
  if (icon) {
    const symbols = {
      "🎓": "M2 9l10-5 10 5-10 5L2 9zm4 2v6q6 4 12 0v-6m3-1v6",
      "👩‍🏫": "M4 10V4h17v12h-7m-1-7h4M9 14a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM1.5 21q1-3 4.5-3t4.5 3M10 17l4-4",
      "🗓": "M7 3v4m10-4v4M6 5h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3V8q0-3 3-3ZM3 10h18m-13 5 2.5 2.5L16 13",
      "➕": "M5 12h14m-7-7v14"
    };
    const mark = el("span", "onboard-option-icon");
    mark.setAttribute("aria-hidden", "true");
    mark.append(symbols[icon] ? scheduleControlIcon(symbols[icon]) : icon);
    button.append(mark);
  }
  const text = el("span", "onboard-option-text");
  text.append(el("b", null, title));
  if (hint) text.append(el("span", null, hint));
  button.append(text);
  button.addEventListener("click", onPick);
  return button;
}

function onboardFinish(role) {
  if (role === "planner") {
    closeOnboarding();
    setPlannerMode(true);
    openTab("schedule");
    return;
  }
  els.role.value = role;
  applyRole();
  closeOnboarding();
  els.save.click();
}

function onboardShow(step, direction) {
  onboard.current = step;
  const steps = ["who", "uni", "faculty", "course", "group"];
  const page = el("div", direction > 0 ? "onboard-page" : "onboard-page onboard-page--prev");
  const top = el("div", "onboard-top");
  const back = el("button", "onboard-back", "←");
  back.type = "button";
  back.setAttribute("aria-label", t("Назад"));
  back.hidden = !onboard.stack.length;
  back.addEventListener("click", onboardBack);
  const dots = el("div", "onboard-dots");
  const at = Math.max(0, steps.indexOf(step));
  for (let i = 0; i < steps.length; i++) dots.append(el("i", i <= at ? "on" : ""));
  top.append(back, dots);
  page.append(top);
  const body = el("div", "onboard-body");
  const head = (title, sub) => {
    body.append(el("h1", "onboard-title", title));
    if (sub) body.append(el("p", "onboard-sub", sub));
  };
  const list = el("div", "onboard-list");

  if (step === "who") {
    head(t("Привет! 👋"), t("Расписание пар, свои дела и напоминания — в одном месте. Кто вы?"));
    list.append(
      onboardOption("🎓", t("Студент"), t("Покажем пары вашей группы"), () => onboardGo("uni")),
      onboardOption("👩‍🏫", t("Преподаватель"), t("Все ваши пары по группам"), () => onboardGo("teacher")),
      onboardOption("🗓", t("Только свои дела"), t("Не учусь — нужен ежедневник: дела, неделя, месяц"), () => onboardFinish("planner"))
    );
  } else if (step === "uni") {
    head(t("Где вы учитесь?"), t("Выберите вуз"));
    const names = [...new Set(TENANTS.map((item) => item.university))].sort((x, y) => x.localeCompare(y, "ru"));
    for (const name of names) {
      const count = TENANTS.filter((item) => item.university === name).length;
      list.append(onboardOption("", name, count > 1 ? t("Факультетов: {n}", { n: count }) : "", () => {
        onboard.uni = name;
        onboardGo("faculty");
      }));
    }
    list.append(onboardOption("➕", t("Моего вуза нет"), t("Пришлите расписание боту — добавим"), () => onboardGo("missing"), "onboard-option--muted"));
  } else if (step === "faculty") {
    head(t("Факультет"), onboard.uni);
    for (const item of TENANTS.filter((x) => x.university === onboard.uni)) {
      list.append(onboardOption("", item.short || item.faculty, item.short ? item.faculty : "", () => {
        if (item.id === tenant().id) return onboardGo("course");
        // Другой факультет — приложение перезапустится с его расписанием;
        // после перезапуска продолжим с выбора курса.
        try {
          localStorage.setItem(ONBOARD_STEP_KEY, "course");
          localStorage.setItem(ONBOARD_UNI_KEY, onboard.uni);
        } catch {
          // Без памяти начнём сначала — не беда.
        }
        switchTenant(item);
      }));
    }
    list.append(onboardOption("➕", t("Моего факультета нет"), t("Пришлите расписание боту — добавим"), () => onboardGo("missing"), "onboard-option--muted"));
  } else if (step === "course") {
    head(t("Курс"), tenant().short || tenant().faculty);
    for (const option of els.course.options) {
      list.append(onboardOption("", option.text, "", () => {
        els.course.value = option.value;
        els.course.dispatchEvent(new Event("change"));
        onboardGo("group");
      }));
    }
  } else if (step === "group") {
    head(t("Группа"), els.course.selectedOptions[0]?.text || "");
    list.classList.add("onboard-list--grid");
    for (const option of els.group.options) {
      list.append(onboardOption("", option.text, "", () => {
        els.group.value = option.value;
        els.group.dispatchEvent(new Event("change"));
        onboardFinish("student");
        toast(t("Готово! Языки и подгруппы можно уточнить в настройках ⚙️"));
      }, "onboard-option--small"));
    }
  } else if (step === "teacher") {
    head(t("Кто вы?"), t("Начните вводить фамилию"));
    const find = el("input", "onboard-find");
    find.type = "search";
    find.placeholder = t("Фамилия");
    body.append(find);
    const fill = () => {
      const q = find.value.trim().toLowerCase();
      const keys = allTeachers().filter((k) => !q || k.toLowerCase().includes(q)).slice(0, 40);
      list.replaceChildren(
        ...keys.map((key) => onboardOption("", key, teacherFull(key) || "", () => {
          els.teacher.value = key;
          onboardFinish("teacher");
        }))
      );
    };
    find.addEventListener("input", fill);
    loadTeacherNames().then(fill);
  } else if (step === "missing") {
    head(t("Добавим ваш вуз"), t("Пришлите боту расписание — файлом, фото или ссылкой — и напишите вуз, факультет и группу. Мы добавим и сообщим."));
    list.append(
      onboardOption("📨", t("Прислать расписание боту"), "", () => {
        const link = "https://t.me/FGPshedulebot?start=faculty";
        if (tg?.openTelegramLink) tg.openTelegramLink(link);
        else window.open(link, "_blank", "noopener");
      }),
      onboardOption("🗓", t("Пока пользоваться как ежедневником"), t("Свои дела, неделя и месяц"), () => onboardFinish("planner"), "onboard-option--muted")
    );
  }

  body.append(list);
  const more = el("button", "onboard-more", t("Подробные настройки"));
  more.type = "button";
  more.addEventListener("click", () => {
    onboard.skipped = true;
    closeOnboarding();
  });
  body.append(more);
  page.append(body);

  onboard.box.replaceChildren(page);
  const title = body.querySelector("h1");
  if (title) {
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  }
}

let pickerClosing;

function closePicker() {
  if (pickerClosing || els.picker.hidden) return;
  const destination = tab === "picker" ? "today" : tab;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !els.picker.animate) {
    openTab(destination);
    return;
  }
  const animation = els.picker.animate(
    [{ opacity: 1, translate: "0 0" }, { opacity: 0, translate: "0 8px" }],
    { duration: 180, easing: "ease-in-out", fill: "forwards" }
  );
  pickerClosing = animation;
  animation.finished.then(() => {
    if (!els.picker.hidden) openTab(destination);
  }, () => {}).finally(() => {
    animation.cancel();
    if (pickerClosing === animation) pickerClosing = null;
  });
}

function showPicker() {
  pickerClosing?.cancel();
  pickerClosing = null;
  els.schedule.hidden = true;
  els.week.hidden = true;
  if (els.queues) els.queues.hidden = true;
  document.getElementById("deadlines").hidden = true;
  els.search.hidden = true;
  els.free.hidden = true;
  if (els.tabs) els.tabs.hidden = true;
  // Возвращаться некуда, пока группа не выбрана хотя бы раз.
  els.close.hidden = !activeGroup();
  fillProfiles();
  fillDigits();
  fillOwnerThemes();
  fillTenants();
  // Межфакультетские курсы — только там, где они есть.
  if (els.mfkRow) els.mfkRow.style.display = mfkAvailable() ? "" : "none";
  fillCourses();
  fillRole();
  fillReminders();
  loadMfk().then(renderMfkPicker);
  renderMfkPicker();
  buildSettingsNav();
  els.picker.hidden = false;
  // Первый запуск — по шагам, а не лентой настроек.
  if (onboardingWanted()) openOnboarding();
}

/* ---------- Настройки разделами ----------
 * Раньше — лента на три экрана. Теперь главный экран — список разделов,
 * как в настройках телефона: «Учёба», «Оформление», «Напоминания»… Раздел
 * открывается отдельным экраном. Поля внутри — те же, что были (их просто
 * переносим), поэтому сохранение и вся логика прежние.
 */
const settingsNav = { built: false, nav: null, pages: {}, open: "" };

function settingsPart(selector) {
  return selector.startsWith("#") ? document.getElementById(selector.slice(1)) : null;
}

function buildSettingsNav() {
  const picker = els.picker;
  if (!picker) return;
  if (!settingsNav.built) {
    settingsNav.built = true;
    const sections = [
      // Не «Учёба»: здесь выбирают, что показывать, — группу, преподавателя
      // или только свои дела. Учиться при этом не обязательно.
      ["study", "🗓", "Расписание", [els.role?.closest("label"), "#teacher-row", "#tenant-uni-row", "#tenant-row", "#tenant-hint", "#student-fields", "#electives-row"]],
      ["courses", "📚", "Мои курсы (МФК)", ["#mfk-row", "#pairs-row"]],
      ["look", "🎨", "Оформление", ["#digits"]],
      ["remind", "🔔", "Напоминания", ["#remind-row"]],
      ["themes", "⭐", "Темы", ["#owner-themes", "#volunteer-row"]],
      ["profiles", "👥", "Профили", ["#profiles"]],
      ["lang", "🌐", "Язык · Language", [els.lang?.closest("label")]],
      ["home", "📲", "На главный экран", ["#home", "#home-hint", "#home-ios"]],
    ];
    const nav = el("div", "settings-nav");
    const anchor = picker.querySelector("header.bar");
    for (const [id, icon, title, parts] of sections) {
      const page = el("div", "settings-page");
      page.hidden = true;
      page.dataset.section = id;
      const back = el("button", "settings-back", `‹ ${t("Настройки")}`);
      back.type = "button";
      back.addEventListener("click", () => openSettingsPage(""));
      page.append(back, el("h2", "settings-page-title", t(title)));
      for (const part of parts) {
        const node = typeof part === "string" ? settingsPart(part) : part;
        if (node) page.append(node);
      }
      // Сезонный фон убран — его галочка больше не нужна.
      page.querySelector(".look-extra")?.remove();
      const row = el("button", "settings-row");
      row.type = "button";
      row.dataset.section = id;
      const text = el("span", "settings-row-text");
      text.append(el("b", null, t(title)), el("span", "settings-row-sub"));
      row.append(el("span", "settings-row-icon", icon), text, el("span", "settings-row-chev", "›"));
      row.addEventListener("click", () => {
        haptic("light");
        openSettingsPage(id);
      });
      nav.append(row);
      settingsNav.pages[id] = page;
      anchor.after(page);
    }
    anchor.after(nav);
    settingsNav.nav = nav;
    // Режим ежедневника — отдельной карточкой над разделами: он не про вуз.
    const mode = el("div", "settings-mode");
    const toggle = el("button", "mode-switch");
    toggle.type = "button";
    toggle.setAttribute("role", "switch");
    toggle.append(el("i"));
    const modeText = el("span", "settings-row-text");
    modeText.append(el("b", null, t("Режим ежедневника")), el("span", "settings-row-sub", t("Только свои дела — без вуза, группы и пар")));
    mode.append(el("span", "settings-row-icon", "📒"), modeText, toggle);
    mode.addEventListener("click", () => setPlannerMode(!prefs.planner));
    nav.before(mode);
    settingsNav.mode = mode;
    renderPlannerMode();
  }
  // Настройки всегда открываются со списка разделов, а не там, где
  // остановились в прошлый раз.
  openSettingsPage("");
}

/** Есть ли в разделе что-то видимое — пустые разделы в списке не показываем. */
function settingsPageHasContent(page) {
  return [...page.children].slice(2).some((node) => !node.hidden && node.style.display !== "none");
}

function settingsSummary(id) {
  const group = activeGroup();
  if (id === "study") return group ? `${groupLabel(group)} · ${tenant().short || tenant().faculty}` : t("Выберите группу");
  if (id === "look") return [{ auto: t("Как в Telegram"), light: t("Светлая"), dark: t("Тёмная") }[scheme()], t(COLOR_THEMES.find(([c]) => c === colorTheme())?.[1] || "")].filter(Boolean).join(" · ");
  if (id === "lang") return els.lang?.selectedOptions[0]?.text || "";
  if (id === "remind") return prefs.remindMorning || prefs.remindBefore ? t("Включены") : t("Выключены");
  return "";
}

function openSettingsPage(id) {
  // Reset scroll before switching the visible subtree. Avoid a second layout
  // of the full settings form, especially when navigating back to its list.
  if (!els.picker.hidden) {
    if (els.picker.scrollTop) els.picker.scrollTop = 0;
    if (window.scrollY) window.scrollTo(0, 0);
  }
  settingsNav.open = id;
  const student = !prefs.teacher && !prefs.planner && els.role?.value !== "teacher" && els.role?.value !== "planner";
  for (const [key, page] of Object.entries(settingsNav.pages)) page.hidden = key !== id;
  settingsNav.nav.hidden = Boolean(id);
  if (settingsNav.mode) settingsNav.mode.hidden = Boolean(id);
  renderPlannerMode();
  const title = els.picker.querySelector("header.bar h1");
  if (title) title.textContent = t("Настройки");
  for (const row of settingsNav.nav.children) {
    const key = row.dataset.section;
    const page = settingsNav.pages[key];
    // В режиме ежедневника выбирать вуз и курсы незачем — разделов нет.
    row.hidden = !settingsPageHasContent(page) || (key === "courses" && !student) || (prefs.planner && (key === "study" || key === "courses"));
    row.querySelector(".settings-row-sub").textContent = settingsSummary(key);
  }
}

/* ---------- Разделы ---------- */

// Какой раздел открыт: today | schedule | week | search. Разделы
// переключает полоса снизу, свободные аудитории остаются внутри расписания.
let tab = "schedule";

const TAB_ORDER = ["schedule", "week", "deadlines", "search", "queues"];

/**
 * Подложка выбранного раздела переезжает к нему, а не появляется на новом
 * месте: так глаз видит, куда ушёл выбор. Ширину берём у самой кнопки —
 * у подписей разная длина, и одинаковая капля смотрелась бы кривой.
 */
/**
 * Нижняя полоса прибита к своему месту на экране. Обычно такие полосы
 * держатся за нижний край окна — и подпрыгивают, когда клавиатура этот край
 * поднимает, а потом съезжают обратно. Мы один раз меряем, где полоса стоит
 * при полном экране, и дальше держим её по расстоянию от верха: клавиатура
 * выезжает поверх, полоса не двигается ни вверх, ни вниз.
 * Перемеряем, только если экран по-настоящему изменился: повернули телефон
 * или окно стало выше, чем было.
 */
const tabsPin = { width: 0, height: 0 };
let tabsFrame = 0;
let tabsStill = false;
let tabsReleaseFrame = 0;

// A waist between two round ends. Keep the same path commands in every
// keyframe so WebKit and Chromium can interpolate without a per-frame JS loop.
function liquidContour(l, r, h, radius, neck) {
  const a = l+radius, b = r-radius, mid = (a+b)/2, k = (b-a)*.24;
  const c = radius*.448;
  return `path("M ${l} ${radius} C ${l} ${c} ${l+c} 0 ${a} 0 C ${a+k} 0 ${mid-k} ${neck} ${mid} ${neck} C ${mid+k} ${neck} ${b-k} 0 ${b} 0 C ${r-c} 0 ${r} ${c} ${r} ${radius} V ${h-radius} C ${r} ${h-c} ${r-c} ${h} ${b} ${h} C ${b-k} ${h} ${mid+k} ${h-neck} ${mid} ${h-neck} C ${mid-k} ${h-neck} ${a+k} ${h} ${a} ${h} C ${l+c} ${h} ${l} ${h-c} ${l} ${h-radius} Z")`;
}

let tabPose, stopTabFlow;
function flowTab(bar, drop, from, to) {
  const h = to.h;
  if (!h || !drop.animate || reduceMotion() || !window.CSS?.supports("clip-path", 'path("M0 0H1V1Z")')) return;
  const flow = el("span", "tab-flow");
  flow.setAttribute("aria-hidden","true");
  const shape = (l,r,n) => liquidContour(l,r,h,Math.min((r-l)/2,h/2),h*n);
  const [a,b] = from.x < to.x ? [from,to] : [to,from];
  const l=a.x, r=b.x+b.w, reach=Math.min(r-l,Math.max(a.w,b.w)+h*1.38);
  const mid=(l+r)/2;
  const frames = [
    shape(l,l+a.w,0),
    shape(l,l+a.w+(reach-a.w)*.48,.045),
    shape(l+(mid-reach/2-l)*.36,l+reach+(mid-reach/2-l)*.36,.18),
    shape(mid-reach/2,mid+reach/2,.29),
    shape(r-reach-(r-mid-reach/2)*.36,r-(r-mid-reach/2)*.36,.18),
    shape(r-b.w-(reach-b.w)*.48,r,.045),
    shape(b.x,r,0)
  ];
  if (a!==from) frames.reverse();
  bar.append(flow);
  const motions = [];
  const clear = stopTabFlow = () => {
    if (stopTabFlow !== clear) return;
    stopTabFlow = null;
    flow.remove();
    drop.style.visibility = "";
    for (const animation of motions) animation.cancel();
  };
  try {
    const timing = {duration:282, easing:"cubic-bezier(.34,.04,.26,1)"};
    const move = flow.animate({clipPath:frames}, {...timing, fill:"both"});
    motions.push(move);
    drop.style.visibility = "hidden";
    // Keep the previous caption in the moving surface while its button shrinks.
    if (from.caption) {
      const text = el("span", "tab-trace", from.caption.text);
      text.style.left = from.caption.x + "px";
      text.style.fontSize = from.caption.size;
      flow.append(text);
      motions.push(text.animate([{opacity:1},{opacity:0, transform:"scale(.94)"}],
        {duration:83,easing:"ease-in",fill:"forwards"}));
    }
    for (const [icon,x] of to.icons) {
      const delta = from.icons.get(icon) - x;
      if (delta) motions.push(icon.animate([{translate:delta+"px 0"},{translate:"0 0"}],
        {duration:190,easing:"cubic-bezier(.28,.66,.24,1)"}));
      // Keep the entering glyph visible against the bar until the fill arrives.
      const muted = "color-mix(in srgb,var(--text) 55%,var(--bg))";
      const bright = "var(--accent-text,#fff)";
      const entering = icon.parentElement === to.button;
      if (entering || icon.parentElement === from.button) {
        const far = Math.abs(from.x-to.x) > reach*.65;
        const delay = entering ? (far ? 125 : 49) : (far ? 44 : 102);
        motions.push((icon.querySelector("svg") || icon).animate({color:entering ? [muted,bright] : [bright,muted]},
          {duration:60,delay,fill:"both"}));
      }
    }
    const label = to.button.querySelector("span:not(.tab-icon)");
    if (label) motions.push(label.animate([{opacity:0,translate:"0 2px"},{opacity:1,translate:"0 0"}],
      {delay:Math.abs(from.x-to.x) > reach*.65 ? 122 : 97,duration:134,easing:"ease-out",fill:"backwards"}));
    move.finished.then(clear,clear);
  } catch { clear(); }
}

// One measurement pass for visibility, font changes, resize and tab selection.
// Keep the last full viewport height when a keyboard slides in.
function pinTabs() {
  tabsFrame = 0;
  const bar = els.tabs;
  const drop = els.tabsDrop;
  if (!bar || bar.hidden) return;
  const desktop = PC_WIDE?.matches;
  const mobile = !desktop && window.matchMedia("(max-width: 899px)").matches;
  const button = bar.querySelector(".tab.tab--on");
  const width = !desktop && window.innerWidth;
  const height = !desktop && window.innerHeight;
  const measure = !desktop && !document.body.classList.contains("typing") &&
    (width !== tabsPin.width || height > tabsPin.height);
  if (desktop || measure) document.body.classList.remove("tabs-pinned");

  const box = measure || mobile ? bar.getBoundingClientRect() : null;
  const r = mobile && button && drop ? button.getBoundingClientRect() : null;
  const left = r?.width && r.left - box.left - bar.clientLeft;
  const name = r?.width && button.querySelector("span:not(.tab-icon)");
  const pose = r?.width && {
    button, x:left, w:r.width, h:drop.offsetHeight,
    caption:name?.offsetWidth && {text:name.textContent, size:getComputedStyle(name).fontSize,
      x:name.offsetLeft + (name.offsetParent === bar ? 0 : left)},
    icons:new Map([...bar.querySelectorAll(".tab .tab-icon")].map(icon =>
      [icon, icon.offsetLeft + (icon.offsetParent === bar ? 0 : icon.parentElement.offsetLeft)]))
  };
  if (desktop) {
    tabsPin.width = tabsPin.height = 0;
  } else if (measure && box.height && box.top >= height * .5) {
    tabsPin.width = width;
    tabsPin.height = height;
    bar.style.setProperty("--tabs-top", Math.round(box.top) + "px");
    document.body.classList.add("tabs-pinned");
  } else if (measure) {
    tabsPin.width = tabsPin.height = 0; // Hidden during onboarding. Retry when visible.
  }

  const previous = tabPose;
  tabPose = pose;
  const switching = previous && pose && previous.button !== button && !tabsStill && !measure;
  if (!pose || switching || tabsStill || measure) stopTabFlow?.();
  if (!drop) return;
  drop.classList.toggle("tabs-drop--on", !!button);
  if (!button) return;
  if (tabsStill) {
    tabsStill = false;
    drop.classList.add("tabs-drop--still");
    cancelAnimationFrame(tabsReleaseFrame);
    tabsReleaseFrame = requestAnimationFrame(() => drop.classList.remove("tabs-drop--still"));
  }
  if (r?.width) {
    drop.style.setProperty("--x", left + "px");
    drop.style.setProperty("--w", r.width + "px");
    if (switching) flowTab(bar,drop,previous,pose);
  } else if (!desktop) {
    const buttons = [...bar.querySelectorAll(".tab")].filter(b => !b.hidden);
    drop.style.setProperty("--i", buttons.indexOf(button));
    drop.style.setProperty("--n", buttons.length);
  }
}

function scheduleTabs(animate = true) {
  if (!animate) tabsStill = true;
  if (!tabsFrame) tabsFrame = requestAnimationFrame(pinTabs);
}

if (window.ResizeObserver && els.tabs) {
  const observer = new ResizeObserver(() => scheduleTabs());
  observer.observe(els.tabs);
  for (const button of els.tabs.querySelectorAll(".tab")) observer.observe(button);
}
window.addEventListener("orientationchange", () => scheduleTabs(false));

function openTab(name, { scrollToTop = true } = {}) {
  // Раздел въезжает с той стороны, где он стоит в полосе снизу: так видно,
  // что переключение — это шаг вбок, а не новый экран поверх старого.
  const from = TAB_ORDER.indexOf(name) - TAB_ORDER.indexOf(tab);
  if (name !== tab) haptic("select");
  tab = name;
  for (const button of els.tabs?.querySelectorAll(".tab") || []) {
    button.classList.toggle("tab--on", button.dataset.tab === name);
  }
  // Меряем на следующем кадре, когда новый раздел уже показан: у одних
  // разделов есть полоса прокрутки, у других нет, и от этого вся панель
  // меняет ширину на несколько пикселей — капля вставала бы мимо.
  const firstShow = els.tabs?.hidden;
  scheduleTabs(!firstShow);
  els.free.hidden = true;
  els.picker.hidden = true;
  const forumBox = document.getElementById("forum");
  if (forumBox) forumBox.hidden = true;
  els.week.hidden = name !== "week";
  if (els.queues) els.queues.hidden = name !== "queues";
  document.getElementById("deadlines").hidden = name !== "deadlines";
  els.schedule.hidden = name !== "schedule";
  els.search.hidden = name !== "search";
  if (els.tabs) els.tabs.hidden = false;
  if (scrollToTop && !firstShow) window.scrollTo(0, 0);
  const screen = { schedule: els.schedule, week: els.week, queues: els.queues, search: els.search, deadlines: document.getElementById("deadlines") }[name];
  // A hidden section restarts its CSS transition when it is shown again.
  // Clear the previous section instead of forcing a synchronous layout.
  for (const old of document.querySelectorAll("section.screen-slide")) old.classList.remove("screen-slide");
  if (screen && from && !reduceMotion()) {
    screen.style.setProperty("--slide-from", `${from > 0 ? 13 : -13}px`);
    screen.classList.add("screen-slide");
  }
  if (name !== "week") document.body.dataset.parity = weekParity(data.weeks) || "none";
  if (name === "week") showWeek();
  if (name === "queues") showQueues();
  if (name === "deadlines") showDeadlines();
  if (name === "schedule") showSchedule();
  if (name === "search") showSearch();
}

/** Пары дня с учётом настроек и замен — общая основа всех разделов. */
/**
 * Компьютер: справа от расписания дня — следующий учебный день и ближайшие
 * дедлайны. На телефоне этой колонки нет (CSS прячет её на узком экране).
 */
const PC_WIDE = window.matchMedia?.("(min-width: 1100px) and (hover: hover) and (pointer: fine)");
function renderPcAside() {
  const host = els.schedule;
  let aside = document.getElementById("pc-aside");
  const group = activeGroup();
  if (!PC_WIDE?.matches || !host || !group || !data) return aside?.remove();
  pcDaySummary(group);
  if (!aside) {
    aside = el("aside", "pc-aside");
    aside.id = "pc-aside";
    host.append(aside);
  }
  const blocks = [];
  // Следующий день с парами после выбранного (до двух недель вперёд).
  if (!group.planner) {
    const bells = new Map((data.bells || []).map((b) => [b.n, b]));
    let found = null;
    for (let step = 1; step <= 14 && !found; step++) {
      const index = selectedDay - 1 + step;
      const week = selectedWeek + Math.floor(index / 7);
      const day = (index % 7) + 1;
      const list = ownLessonsForDay(group, day, week).filter((l) => !lessonCancelOn(l, isoDate(dateOfDay(day, week))));
      if (list.length) found = { day, week, list };
    }
    if (found) {
      const box = el("section", "pc-card");
      const date = dateOfDay(found.day, found.week);
      box.append(el("div", "pc-kicker", t("Следующий день")), el("h3", "pc-title", FULL_DATE.format(date)));
      const seen = new Set();
      for (const lesson of found.list) {
        const time = timesOf(lesson, bells);
        const key = `${lesson.slot}|${lesson.subject}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const row = el("div", "pc-row");
        row.append(el("span", "pc-time", time?.start || (datedAssessment(lesson) ? "?" : "")), el("span", "pc-subj", tr(shownSubject(lesson))), el("span", "pc-room", lesson.room || ""));
        box.append(row);
      }
      box.addEventListener("click", () => {
        haptic("select");
        selectedWeek = found.week;
        selectedDay = found.day;
        showSchedule();
      });
      box.classList.add("pc-card--link");
      box.tabIndex = 0;
      box.setAttribute("role", "button");
      box.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          if (!e.repeat) box.click();
        }
      });
      blocks.push(box);
    }
  }
  // Ближайшие несданные дедлайны.
  const done = new Set(readLocal("schedule.deadlinesDone", []));
  const due = allDeadlines()
    .filter((d) => !done.has(d.key))
    .sort((a, b) => dueDate(a.due) - dueDate(b.due))
    .slice(0, 4);
  // Неделя одним взглядом: сколько пар, самый тяжёлый день, выходные.
  if (!group.planner) {
    const names = LANG === "ru" ? ["пн", "вт", "ср", "чт", "пт", "сб"] : DAYS.slice(0, 6);
    const counts = names.map((_, i) => new Set(ownLessonsForDay(group, i + 1, selectedWeek).map((l) => l.slot)).size);
    const total = counts.reduce((a, b) => a + b, 0);
    const max = Math.max(1, ...counts);
    const box = el("section", "pc-card pc-week");
    box.append(el("div", "pc-kicker", selectedWeek ? t("Та неделя") : t("Эта неделя")));
    box.append(el("h3", "pc-title", classCount(total)));
    const bars = el("div", "pc-bars");
    counts.forEach((c, i) => {
      const col = el("button", "pc-bar" + (i + 1 === selectedDay ? " pc-bar--on" : ""));
      col.type = "button";
      const fill = el("i");
      fill.style.height = `${Math.round((c / max) * 78)}px`;
      col.append(el("b", "", String(c || "")), fill, el("span", "", names[i]));
      col.title = `${names[i]}: ${c}`;
      col.addEventListener("click", () => {
        setDayIndex(selectedWeek * DAYS.length + i);
        showSchedule();
      });
      bars.append(col);
    });
    box.append(bars);
    const free = names.filter((_, i) => !counts[i]);
    const top = Math.max(...counts);
    const full = ["понедельник", "вторник", "среду", "четверг", "пятницу", "субботу"];
    const heavy = counts.indexOf(top);
    const lines = [];
    const peakDays = names.filter((_, i) => counts[i] === top);
    if (total && peakDays.length > 1) {
      const days = peakDays.join(LANG === "zh" ? "、" : ", ");
      lines.push(t("Максимум за день — {count} ({days})", { count: classCount(top), days }));
    } else if (total) {
      const day = LANG === "ru" ? full[heavy] : FULL_DAY.format(dateOfDay(heavy + 1, selectedWeek));
      lines.push(t("Больше всего пар в") + (LANG === "ru" ? " " : LANG === "zh" ? "：" : ": ") + day + " — " + classCount(top));
    }
    else lines.push(t("На этой неделе пар нет"));
    if (total && free.length) lines.push(`${t("Свободны")}${LANG === "zh" ? "：" : ": "}${free.join(LANG === "zh" ? "、" : ", ")}`);
    box.append(el("p", "pc-note", lines.join(" · ")));
    blocks.push(box);
  }
  const dl = el("section", "pc-card");
  dl.append(el("div", "pc-kicker", t("Дедлайны")));
  if (due.length) {
    const list = el("div", "pc-dl-list");
    for (const d of due) {
      const when = dueLabel(d.due);
      const at = dueDate(d.due);
      const row = el("button", `pc-dl ${when.cls}`);
      row.type = "button";
      const cal = el("span", "pc-dl-date");
      cal.append(el("b", "", String(at.getDate())), el("small", "", at.toLocaleDateString(LOCALE || "ru-RU", { month: "short" }).replace(".", "")));
      const text = el("span", "pc-dl-text");
      text.append(el("b", "", d.title || d.subject || ""));
      const meta = [when.text, d.every === "week" ? `↻ ${t("каждую неделю")}` : "", d.subject && d.title ? tr(d.subject) : ""].filter(Boolean).join(" · ");
      text.append(el("small", "", meta));
      row.append(cal, text);
      if (!d.shared || notices.canEdit) row.addEventListener("click", () => openDeadline(d));
      else row.addEventListener("click", () => openTab("deadlines"));
      list.append(row);
    }
    dl.append(list);
  } else dl.append(el("p", "pc-empty", t("Ничего не горит")));
  const add = el("button", "pc-dl-add", `+ ${t("Дедлайн")}`);
  add.type = "button";
  add.addEventListener("click", () => openDeadline());
  dl.append(add);
  const all = el("button", "pc-more", t("Все дедлайны →"));
  all.type = "button";
  all.addEventListener("click", () => openTab("deadlines"));
  dl.append(all);
  blocks.push(dl);
  aside.replaceChildren(...blocks);
}
PC_WIDE?.addEventListener?.("change", () => renderPcAside());
window.addEventListener("resize", () => {
  if (PC_WIDE?.matches && !document.getElementById("pc-aside")) renderPcAside();
});

function lessonsForDay(group, day, week) {
  const parity = weekParity(data.weeks, week);
  const date = dateOfDay(day, week);
  const iso = isoDate(date);
  const list = group.teacher
    ? teacherLessons(group.teacher, parity, day, iso)
    : lessonsOf(group.id).filter((l) => l.day === day && onDate(l, parity, iso) && matchesPrefs(l, false));
  const changed = list.map((lesson) => {
    const effective = withChange(lesson, date);
    return datedAssessment(lesson) ? { ...effective, sessionTarget: sessionTargetKey(lesson) } : effective;
  });
  const personal = group.teacher ? changed : changed.map(studentLanguageLesson).filter(Boolean);
  return personal.sort((a, b) => a.slot - b.slot);
}

/**
 * Пары дня так, как их видит сам человек: вместо безымянной строки
 * «Межфакультетские учебные курсы МГУ» — его собственные курсы со своим
 * временем. Раньше подстановка жила только на экране дня, и неделя,
 * напоминания и «Когда пересечься» про выбранные МФК не знали.
 */
function ownLessonsForDay(group, day, week) {
  const list = lessonsForDay(group, day, week);
  const iso = isoDate(dateOfDay(day, week));
  const mine = group.teacher || outsideClasses(iso) ? [] : mfkLessons(day);
  const lessons = mine.length
    ? [...list.filter((lesson) => !isMfkLesson(lesson.subject) || datedAssessment(lesson)), ...mine]
    : list;
  const combined = lessons.concat(projectSessionLessons(group, iso));
  const assessments = combined.filter((lesson) => datedAssessment(lesson) && !lessonCancelOn(lesson, iso));
  if (!assessments.length) return combined.sort((a, b) => a.slot - b.slot);
  const bells = new Map(data.bells.map((bell) => [bell.n, bell]));
  const priority = assessments.filter((lesson) => datedAssessment(lesson) !== t("Консультация"))
    .map((lesson) => timesOf(lesson, bells)).filter((time) => time?.start);
  return combined.filter((lesson) => {
    if (datedAssessment(lesson)) return true;
    const time = timesOf(lesson, bells);
    if (!time?.start) return true;
    return !priority.some((exam) => {
      const examStart = minutes(exam.start);
      const start = minutes(time.start);
      if (start === examStart) return true;
      return time.end && examStart < minutes(time.end) && (exam.end ? start < minutes(exam.end) : start < examStart);
    });
  }).sort((a, b) => a.slot - b.slot || (timesOf(a, bells)?.start || "").localeCompare(timesOf(b, bells)?.start || ""));
}

/* ---------- Экран расписания ---------- */

// Куда перелистнули: дата в шапке уезжает в ту же сторону, что и страница.
let pendingLabel = 0;

/**
 * Дата меняется как на табло: старая уезжает в сторону листания и гаснет,
 * новая выезжает следом. Поверх друг друга они не стоят ни кадра.
 */
/**
 * Дата всегда в одну строку: «Среда, 30 сентября» помещалась, а
 * «Понедельник, 28 сентября» переносилась — шапка меняла высоту, и при
 * листании прыгал весь экран. Длинную дату чуть уменьшаем, чтобы влезла.
 */
// Шапка использует выбранный шрифт с font-display: swap. Фиксируем только ширину цифр.
function dayFonts() {
  const { head, digits } = document.body.dataset;
  const title = head === "modern" ? "Manrope" : head === "tall" ? "Oswald" : head === "pixel" ? "Pixelify Sans" : "";
  const numbers = digits === "modern" ? "Manrope" : digits === "tall" ? "Bebas Neue" : digits === "pixel" ? "Pixelify Sans" : "";
  return [
    [els.dateLabel, "font-family", title && '600 32px "' + title + '"', FULL_DATE.format(dateOfDay(selectedDay))],
    [els.schedule, "--digits", numbers && '400 24px "' + numbers + '"', "01:23"]
  ];
}

function prepareDayFonts() {
  if (!document.fonts?.load) return;
  return Promise.all(dayFonts().map(([, , face, text]) =>
    face && document.fonts.load(face, text).catch(() => {})
  ));
}

function pickDayFonts() {
  if (!document.fonts?.check) return;
  for (const [node, prop, face, text] of dayFonts()) {
    if (!node || node === els.dateLabel) continue;
    if (face && !document.fonts.check(face, text)) {
      node.style.setProperty(prop, "system-ui, -apple-system, sans-serif");
    } else {
      node.style.removeProperty(prop);
    }
  }
}

function fitDateLabel(text) {
  const label = els.dateLabel;
  label.style.fontSize = "";
  const probe = el("span", "date-probe", text);
  label.append(probe);
  const room = label.clientWidth;
  const need = probe.scrollWidth;
  probe.remove();
  if (!room || need <= room) return;
  const base = parseFloat(getComputedStyle(label).fontSize);
  label.style.setProperty("font-size",Math.max(17, Math.floor((base * room) / need))+"px",
    document.body.dataset.head==="modern" ? "important" : "");
}

/** Шрифт шапки сменился или догрузился — ширина даты уже другая. */
function refitDate() {
  const text = els.dateLabel?.dataset.target || els.dateLabel?.textContent;
  if (text) fitDateLabel(text);
}
document.fonts?.ready.then(refitDate);
document.fonts?.addEventListener?.("loadingdone", refitDate);

let ribbonMotion;
function animateDayHeaderIn(node, direction) {
  return node.animate(
    [
      { transform: `translate3d(${18 * direction}px,0,0)`, opacity: .05, filter: "blur(2.8px)" },
      { transform: "translateX(0)", opacity: 1, filter: "blur(0)" },
    ],
    { duration: 245, delay: 38, easing: glideEase, fill: "backwards" }
  );
}

function setDateLabel(text, direction) {
  const label = els.dateLabel;
  // Откуда уезжаем — дата, к которой ехали, а не текст целиком: при быстром
  // листании в шапке ещё стоят обе надписи прошлого перехода, и склеенный
  // из них текст давал три даты разом.
  const from = label.dataset.target || label.textContent;
  if (from === text) return;
  const previousSize = direction && from && document.body.dataset.head==="modern" ? getComputedStyle(label).fontSize : null;
  pickDayFonts();
  label.dataset.target = text;
  fitDateLabel(text);
  // Прошлый переход не доиграл — обрываем его, чтобы надписи не копились.
  for (const child of label.children) {
    for (const running of child.getAnimations()) running.cancel();
  }
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (!direction || reduce || !from) {
    label.textContent = text;
    return;
  }
  const old = el("span", "date-old", from);
  if(previousSize)old.style.setProperty("font-size",previousSize,"important");
  const fresh = el("span", "date-new", text);
  label.replaceChildren(old, fresh);
  const shift = 15 * direction;
  old.animate(
    [
      { transform: "translateX(0)", opacity: 1, filter: "blur(0)" },
      { transform: `translate3d(${-shift}px,0,0)`, opacity: 0, filter: "blur(2.3px)" },
    ],
    { duration: 138, easing: "cubic-bezier(.35,.12,.7,.75)", fill: "forwards" }
  );
  animateDayHeaderIn(fresh, direction)
    .finished.catch(() => {})
    .finally(() => {
      if (label.contains(fresh)) label.textContent = text;
    });
  // Страховка: если анимация почему-то не доиграла (вкладка в фоне, браузер
  // экономит), через полсекунды в шапке всё равно остаётся одна дата.
  setTimeout(() => {
    if (label.contains(fresh)) label.textContent = text;
  }, 520);
}

function showSchedule() {
  const digest=document.querySelector(".day-digest");
  if(digest&&digest.dataset.group!==String(activeGroup()?.id))digest.remove();
  const group = activeGroup();
  if (!group) return showPicker();

  els.picker.hidden = true;
  els.schedule.hidden = false;
  els.currentGroup.textContent = groupLabel(group);

  const label = FULL_DATE.format(dateOfDay(selectedDay));
  const direction = pendingLabel;
  setDateLabel(label[0].toUpperCase() + label.slice(1), direction);
  renderDonorBanner();
  renderDonorDay();
  pendingLabel = 0;
  const parity = outsideClasses(isoDate(dateOfDay(selectedDay,selectedWeek))) ? null : weekParity(data.weeks);
  // Голубой интерфейс — нечётная неделя, оранжевый — чётная.
  document.body.dataset.parity = parity || "none";
  els.weekLabel.textContent =
    parity === "odd"
      ? t("Нечётная неделя")
      : parity === "even"
        ? t("Чётная неделя")
        : t("Вне семестра");
  // Без учёбы чётность недели ни к чему.
  els.weekLabel.hidden = Boolean(group?.planner);

  // При переходе внутри недели факты о днях не меняются. Обновляем
  // только выбор, сохраняя полосу, её прокрутку и активное нажатие.
  if (!direction || !selectVisibleDay()) renderDays();
  renderPcAside();
  renderRemindAsk();
  renderEvent();
  renderExamBanner();
  renderLessons(group);
  if (direction && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    renderRibbon();
    const ribbon = document.getElementById("ribbon");
    if (ribbon) {
      ribbonMotion?.cancel();
      if (!ribbon.hidden) ribbonMotion = animateDayHeaderIn(ribbon, direction);
    }
  }
  renderSeason();
  loadNotes().then(applyNotes);
  loadNotices(group);
  ensureHomeworkWeek(selectedWeek);
}

// Подложка выбранного дня. Живёт дольше самих кнопок: полоса дней
// перерисовывается при каждом переходе, а капля должна доехать, а не
// родиться заново на новом месте.
const dayDrop = el("span", "days-drop");
dayDrop.setAttribute("aria-hidden", "true");
// Внутри капли — копии тех же плиток, но цветом выбранного дня. Капля едет
// над полосой и показывает из них только то, что под ней, поэтому цифра
// перекрашивается ровно по её краю. Раньше капля ехала под плитками: цифра
// белела раньше, чем капля доезжала, и на миг пропадала на светлом фоне.
const dayDropInner = el("span", "days-drop-inner");
dayDrop.append(dayDropInner);
dayDrop.inert = true;
let dayDropPlaced = false;
let daysShown = false;
let lastDayIndex = -1;

// Stretch the coloured surface between adjacent dates. The two labels stay
// fixed in the strip; only a two-tile clip moves, without an SVG blur pass.
let liquidDay = null;
function flowDay(old, active, x, y, w, h) {
  if (!old || !dayDrop.animate || reduceMotion() || !window.CSS?.supports("clip-path", 'path("M0 0H1V1Z")')) return;
  const from = old.offsetLeft;
  const d = Math.abs(from - x);
  if (!w || !h || old.offsetTop !== y || d < w || d > w * 1.5) return;
  const recolor = old.classList.contains("day--assessment") !== active.classList.contains("day--assessment");
  const left = Math.min(from, x);
  const layer = dayDrop.cloneNode(false);
  layer.classList.add("days-drop--still", "day-flow");
  layer.inert = true;
  layer.style.cssText = `width:${w+d}px;height:${h}px;transform:translate3d(${left}px,${y}px,0)`;
  const inner = dayDropInner.cloneNode(false);
  inner.style.transform = `translate3d(${-left}px,${-y}px,0)`;
  for (const tile of [old,active]) {
    const copy = dayDropInner.querySelector(`[data-index="${tile.dataset.index}"]`)?.cloneNode(true);
    if (!copy) return;
    inner.append(copy);
  }
  layer.append(inner);
  const radius = Math.min(w/2, h/2, w < 38 ? 12 : 15);
  const shape = (l,r,neck) => liquidContour(l,r,h,radius,neck);
  const frames = [shape(0,w,0),shape(0,w+d*.28,h*.035),shape(0,w+d*.80,h*.17),
    shape(0,w+d,h*.30),shape(d*.20,w+d,h*.17),shape(d*.72,w+d,h*.035),shape(d,w+d,0)];
  if (x < from) frames.reverse();
  els.days.append(layer);
  try {
    const timing = {duration:263,easing:"cubic-bezier(.34,.04,.26,1)",fill:"both"};
    if (recolor) {
      // Resolve the previous theme outside the assessment tile's local accent.
      const tint = el("i");
      const accent = old.classList.contains("day--assessment") ? "#bb233b" :
        getComputedStyle(els.days).getPropertyValue("--accent");
      tint.style.cssText = "position:absolute;inset:0";
      tint.style.background = accent;
      layer.prepend(tint);
      tint.animate([{opacity:1},{opacity:0}], timing);
    }
    const anim = layer.animate({clipPath:frames}, timing);
    dayDrop.classList.add("days-drop--still");
    dayDrop.style.visibility = "hidden";
    const clear = liquidDay = () => {
      if (liquidDay !== clear) return;
      liquidDay = null;
      layer.remove();
      dayDrop.style.visibility = "";
      dayDrop.classList.remove("days-drop--still");
    };
    anim.onfinish = anim.oncancel = clear;
  } catch { layer.remove(); }
}

function placeDayDrop(rebuild = true, old = null) {
  liquidDay?.();
  const active = els.days.querySelector(":scope > .day.active");
  if (!active) return;
  dayDrop.classList.toggle("days-drop--assessment", active.classList.contains("day--assessment"));
  // Первый раз ставим без движения — иначе капля выезжала бы из угла.
  if (!dayDropPlaced) dayDrop.classList.add("days-drop--still");
  const x = active.offsetLeft, y = active.offsetTop;
  const w = active.offsetWidth, h = active.offsetHeight;
  // Read all day positions before changing the moving indicator.
  if (rebuild) {
    const ghosts = [...els.days.querySelectorAll(":scope > .day")].map((tile) => {
      const ghost = tile.cloneNode(true);
      // Копия — не выбранный день: искать его должны только среди настоящих.
      ghost.classList.remove("active");
      ghost.tabIndex = -1;
      ghost.style.left = `${tile.offsetLeft}px`;
      ghost.style.top = `${tile.offsetTop}px`;
      ghost.style.width = `${tile.offsetWidth}px`;
      ghost.style.height = `${tile.offsetHeight}px`;
      return ghost;
    });
    dayDropInner.replaceChildren(...ghosts);
  }
  if (!rebuild) flowDay(old,active,x,y,w,h);
  dayDrop.style.width = w + "px";
  dayDrop.style.height = h + "px";
  dayDrop.style.transform = `translate(${x}px, ${y}px)`;
  // Содержимое едет навстречу ровно на столько же: копии остаются над
  // своими плитками, пока сама капля скользит.
  dayDropInner.style.transform = `translate(${-x}px, ${-y}px)`;
  if (!dayDropPlaced) {
    dayDropPlaced = true;
    requestAnimationFrame(() => dayDrop.classList.remove("days-drop--still"));
  }
}

/** Сколько пар в этот день — для точек под числом. Считаем по карточкам. */
function dayLoad(day, week) {
  const group = activeGroup();
  if (!group) return 0;
  if (group.planner) return ownEventsOn(dateOfDay(day, week)).length;
  return dayBlocks(group, day, week).length;
}

/**
 * Карточка в конце дня: пары кончились, но день ещё сегодняшний. Показывает,
 * когда и с чего начнётся следующий учебный день.
 */
function renderDayEnd() {
  const group = activeGroup();
  if (!group) return null;
  const today = new Date();
  // Ищем ближайший день с парами — на этой неделе или на следующей.
  for (let shift = 1; shift <= 12; shift++) {
    const index = dayIndex() + shift;
    if (index >= (DAYS.length * drumWeeks)) break;
    const week = Math.floor(index / DAYS.length);
    const day = (index % DAYS.length) + 1;
    const lessons = ownLessonsForDay(group, day, week).filter(
      (lesson) => !lessonCancelOn(lesson, isoDate(dateOfDay(day, week)))
    );
    if (!lessons.length) continue;
    const bells = new Map(data.bells.map((b) => [b.n, b]));
    const first = lessons
      .map((lesson) => timesOf(lesson, bells))
      .filter(Boolean)
      .sort((a, b) => minutes(a.start) - minutes(b.start))[0];
    const date = dateOfDay(day, week);
    // Карточка — кнопка: касание уводит на тот самый следующий учебный день.
    const card = el("button", "dayend");
    card.type = "button";
    const mark = el("span", "dayend-mark");
    mark.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    const text = el("span", "dayend-text");
    text.append(el("div", "dayend-title", t("На сегодня всё")));
    text.append(
      el(
        "div",
        "dayend-next",
        t("Дальше — {day}, {date}, с {time}", {
          day: FULL_DAY.format(date),
          date: SHORT_DATE.format(date),
          time: first ? first.start : "?",
        })
      )
    );
    const go = el("span", "dayend-go");
    go.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
    card.append(mark, text, go);
    card.addEventListener("click", () => {
      haptic("select");
      selectedDay = day;
      selectedWeek = week;
      enterFrom = 1;
      pendingLabel = 1;
      showSchedule();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    return card;
  }
  return null;
}

function selectVisibleDay() {
  const week = Math.floor(lastDayIndex / DAYS.length);
  if (!daysShown || week !== selectedWeek) return false;
  const next = els.days.querySelector(`:scope > .day[data-index="${dayIndex()}"]`);
  const old = els.days.querySelector(":scope > .day.active");
  if (!old || !next) return false;
  old.classList.remove("active", "day--pop");
  old.setAttribute("aria-pressed", "false");
  next.classList.add("active", "day--pop");
  next.setAttribute("aria-pressed", "true");
  const visible = dayDropInner.querySelector(".day--pop");
  visible?.classList.remove("day--pop");
  dayDropInner.querySelector(`[data-index="${dayIndex()}"]`)?.classList.add("day--pop");
  lastDayIndex = dayIndex();
  placeDayDrop(false, old);
  if (els.month) {
    const month = MONTH_NAME.format(dateOfDay(selectedDay));
    els.month.textContent = month[0].toUpperCase() + month.slice(1);
  }
  keepSelectedVisible();
  return true;
}

function renderDays() {
  const nodes = [];
  const todayIso = isoDate(new Date());
  const group = activeGroup();
  const exams = new Map();
  for (const event of sessionExams(true)) {
    if (event.kind === t("Консультация")) continue;
    if (!exams.has(event.day)) exams.set(event.day, []);
    exams.get(event.day).push(event);
  }
  const last = [...exams.keys()].at(-1);
  drumWeeks = last ? Math.max(WEEKS, weekOfDate(new Date(last + "T12:00:00")) + 1) : WEEKS;

  // Отлистали в прошлое — лента начинается с той недели, чтобы день был виден.
  const firstWeek = selectedWeek < 0 ? selectedWeek : Math.max(0, selectedWeek - WEEKS + 1);
  const stop = Math.max(selectedWeek + 1, Math.min(drumWeeks, Math.max(0, selectedWeek) + WEEKS));
  for (let week = firstWeek; week < stop; week++) {
    if (week > firstWeek) nodes.push(el("span", "days-split"));

    for (let day = 1; day <= DAYS.length; day++) {
      const active = day === selectedDay && week === selectedWeek;
      const date = dateOfDay(day, week);

      const btn = el("button", active ? "day active" : "day");
      btn.dataset.week = week;
      btn.dataset.index = week * DAYS.length + day - 1;
      btn.setAttribute("aria-pressed", String(active));
      btn.setAttribute("aria-label", FULL_DATE.format(date));
      if (day === 1) btn.classList.add("day--week-start");
      if (isoDate(date) === todayIso) btn.classList.add("day--today");
      // День праздника — огонёк в углу плитки, у тех, чей это праздник.
      const holiday = group && eventOn(isoDate(date));
      if (holiday && holiday.ours(group)) {
        btn.classList.add("day--event");
        btn.dataset.icon = holiday.icon;
      } else if (isDonorDay(isoDate(date))) {
        btn.classList.add("day--event", "day--donor");
        btn.dataset.icon = "🩸";
      }
      btn.append(el("span", "day-name", DAYS[day - 1]), el("span", "day-num", String(date.getDate())));
      // Отдельной строки с месяцем над днями нет (он есть в дате шапки) —
      // над плиткой первого числа маленькая метка месяца: «дек».
      if (date.getDate() === 1) btn.append(el("span", "day-month", date.toLocaleDateString(LOCALE || "ru-RU", { month: "short" }).replace(".", "")));
      // Точки под числом — ровно столько, сколько пар в этот день, как на
      // заставке. Раньше больше четырёх не рисовали, и в пятипарный день
      // точки под датой и на заставке расходились.
      const count = dayLoad(day, week);
      // День без пар — выходной или свободный: вместо точек тонкая черта,
      // плитка приглушена. Видно сразу, но не спорит с учебными днями.
      const events = exams.get(isoDate(date));
      if (events) {
        btn.classList.add("day--assessment");
        btn.title = events.map((event) => [event.start, event.kind, tr(event.subject)].filter(Boolean).join(" · ")).join("\n");
        btn.setAttribute("aria-label", FULL_DATE.format(date) + ". " + btn.title);
      }
      if (!count && !events) btn.classList.add("day--off");
      const dots = el("span", "day-dots");
      for (let i = 0; i < Math.min(count, 7); i++) {
        const dot = el("i");
        // Номер точки — для очереди, в которой они загораются.
        dot.style.setProperty("--d", i);
        dots.append(dot);
      }
      btn.append(dots);
      btn.addEventListener("click", () => {
        const direction = Math.sign(week * DAYS.length + day - 1 - dayIndex());
        if (!direction) return;
        haptic("select");
        selectedDay = day;
        selectedWeek = week;
        enterFrom = direction;
        pendingLabel = direction;
        showSchedule();
      });
      nodes.push(btn);
    }
  }

  els.days.replaceChildren(dayDrop, ...nodes);
  // На новом выбранном дне точки пар вспыхивают по очереди. Первый показ —
  // плитки выезжают лесенкой.
  const index = dayIndex();
  const changed = index !== lastDayIndex;
  const active = els.days.querySelector(":scope > .day.active");
  if (!daysShown) {
    els.days.classList.add("days--intro");
    nodes.filter((node) => node.classList?.contains("day")).forEach((node, i) => node.style.setProperty("--i", i));
    daysShown = true;
  } else if (active && index !== lastDayIndex) {
    els.days.classList.remove("days--intro");
    active.classList.add("day--pop");
  }
  lastDayIndex = index;
  placeDayDrop();
  if (els.month) {
    const month = MONTH_NAME.format(dateOfDay(selectedDay));
    els.month.textContent = month[0].toUpperCase() + month.slice(1);
  }
  // День не менялся (пришли отмены, полосу перерисовали) — полосу не
  // трогаем: её могли пролистать руками.
  if (changed || !daysScrolled) keepSelectedVisible();
}

/**
 * Полоса — две страницы по неделе. Внутри недели она стоит на месте и едет
 * только капля; к другой неделе полоса перелистывается целиком. Раньше
 * выбранный день каждый раз подводился к центру, и вся строка ехала при
 * любом тапе — вместе с каплей это выглядело дёргано.
 */
function keepSelectedVisible() {
  const strip = els.days;
  const active = strip.querySelector(":scope > .day.active");
  const first = strip.querySelector(`:scope > .day--week-start[data-week="${selectedWeek}"]`) || active;
  if (!active) return;
  const pad = parseFloat(getComputedStyle(strip).paddingLeft) || 0;
  const max = Math.max(0, strip.scrollWidth - strip.clientWidth);
  let left = Math.min(max, Math.max(0, first.offsetLeft - pad));
  // Узкий экран, неделя не влезла: выбранный день важнее начала недели.
  // Справа — свой отступ полосы: он больше, чтобы день помещался со свечением.
  const right = active.offsetLeft + active.offsetWidth + (parseFloat(getComputedStyle(strip).paddingRight) || pad);
  if (right > left + strip.clientWidth) left = Math.min(max, right - strip.clientWidth);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const behavior = reduce || !daysScrolled ? "auto" : "smooth";
  daysScrolled = true;
  if (Math.abs(strip.scrollLeft - left) < 1) return;
  strip.scrollTo({ left, behavior });
}

let daysScrolled = false;

/** Отсеивает языковые пары чужих подгрупп по настройкам студента. */
function matchesPrefs(lesson, checkLanguage = true) {
  if (prefs.military !== "yes" && MILITARY.test(lesson.subject)) return false;
  if (prefs.pe === "no" && PE.test(lesson.subject)) return false;
  if (prefs.rki !== "yes" && RKI.test(lesson.subject)) return false;
  if (prefs.mfkSlot === "no" && isMfkSlot(lesson.subject)) return false;
  if (prefs.pick && pairsHidden().has(lesson)) return false;

  if (!selectedSessionCourse(lesson, lesson.group)) return false;

  return !checkLanguage || Boolean(studentLanguageLesson(lesson));
}

/** Языковой предмет: основной, второй, третий или профессиональный язык. */
function isLanguage(subject) {
  return MAIN_LANGS.includes(subject) || LANG2.test(subject) || LANG3.test(subject) || /язык/i.test(subject);
}

/**
 * Подпись занятия для склейки соседних пар: всё, что видно на карточке,
 * кроме номера пары. Пары со своим временем не склеиваются — null.
 */
function lessonSignature(entries) {
  if (entries.some((e) => e.start || e.end || datedAssessment(e))) return null;
  return JSON.stringify(
    entries
      .map((e) => [e.subgroup, e.type, e.room, e.teacher, e.week, e.elective, e.note, e.link])
      .sort()
  );
}

/** Номера пар карточки: у склеенной их несколько. */
function cardSlots(card) {
  return (card.dataset.slots || card.dataset.slot || "").split(",").filter(Boolean).map(Number);
}

// Свободный день: вместо сухого «Пар нет» — фраза, своя на каждую дату.
// Листаешь туда-обратно — она не меняется, в другой день — другая.
// Подписи свободного дня — без привязки к вузу: приложением пользуются
// студенты разных городов. Своя подборка для воскресенья.
const FREE_DAYS = [
  ["😴", "Пар нет", "Будильник сегодня можно не ставить"],
  ["☕", "Пар нет", "Кофе без спешки — лучшее начало дня"],
  ["📚", "Пар нет", "Хороший день, чтобы закрыть хвосты"],
  ["🎮", "Пар нет", "Официально можно отдохнуть"],
  ["🍕", "Пар нет", "Повод собраться с друзьями"],
  ["🧘", "Пар нет", "Выдохните — день свободен"],
  ["🌙", "Пар нет", "Можно выспаться за всю неделю"],
  ["🎧", "Пар нет", "Время для своих дел и любимой музыки"],
  ["🌴", "Пар нет", "Вайс-Сити сам себя не исследует — GTA VI ждёт"],
  ["🚗", "Пар нет", "Идеальный день прокатиться по Леониде в GTA VI"],
  ["🏋️", "Пар нет", "Пар нет, а день ног никто не отменял"],
  ["🎸", "Пар нет", "Самое время разобрать на гитаре тот самый рифф"],
  ["🃏", "Пар нет", "Сегодня пары только в покере"],
];

const SUNDAYS = [
  ["☀️", "Воскресенье", "Пар нет — день целиком ваш"],
  ["🛌", "Воскресенье", "Выспаться и никуда не спешить"],
  ["🍳", "Воскресенье", "Поздний завтрак — законная традиция"],
  ["🚶", "Воскресенье", "Погулять, пока неделя не началась"],
  ["🎬", "Воскресенье", "Фильм, сериал или книга — выбирайте"],
  ["🌴", "Воскресенье", "Пары подождут, а Вайс-Сити — нет. GTA VI?"],
  ["🏋️", "Воскресенье", "Воскресный план — в зал, а потом в душ и за пиццей"],
  ["🎸", "Воскресенье", "Гитара уже неделю ждёт своего соло"],
  ["♠️", "Воскресенье", "Собирайте друзей на покер — фишки с вас"],
];

/** Значок, заголовок и подпись свободного дня; у одной даты — всегда одни. */
const PLANNER_FREE = [
  ["🗓", "Свободный день", "Добавьте дело кнопкой ниже"],
  ["☕", "Свободный день", "Ничего не запланировано — можно выдохнуть"],
  ["✨", "Свободный день", "Самое время что-нибудь запланировать"],
  ["🎧", "Свободный день", "Время для себя"],
];

function freeDayPhrase(date) {
  const holiday = window.WinterRecap?.phrase(date);
  if (holiday) return holiday;
  const list = prefs.planner ? PLANNER_FREE : date.getDay() === 0 ? SUNDAYS : FREE_DAYS;
  const [emoji, title, caption] = list[(date.getDate() * 7 + date.getMonth()) % list.length];
  return [emoji, t(title), t(caption)];
}

function renderFreeDay() {
  const node = el("div", "empty free-day");
  // Пока висит заставка, сцена стоит невидимой и не играет: соберётся
  // один раз, когда заставка уйдёт (иначе она мелькала дважды).
  if (els.splash?.isConnected && !els.splash.classList.contains("splash--gone")) node.classList.add("free-day--pre");
  const date = dateOfDay(selectedDay);
  const [emoji, title, line] = freeDayPhrase(date);
  // Значок, подпись и действие входят вместе с небольшим сдвигом во времени.
  const stage = el("div", "free-day-stage");
  stage.append(el("span", "free-day-halo"));
  stage.append(el("div", "free-day-emoji", emoji));
  node.append(stage, el("div", "free-day-title", title));
  const caption = el("div", "free-day-caption");
  if (line) caption.append(el("div", "free-day-line", line));
  const add = el("button", "free-day-add");
  add.type = "button";
  const plus = el("span", "free-day-add-plus");
  // Плюс нарисован, а не символом: у «+» в шрифтах разная посадка, на iPhone он съезжал.
  plus.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1.5v9M1.5 6h9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  add.append(plus, document.createTextNode(t("Добавить своё дело")));
  add.addEventListener("click", () => openOwn(null, date));
  caption.append(add);
  node.append(caption);
  return node;
}

/**
 * Пары преподавателя в показанный день. Одну лекцию он читает сразу
 * нескольким группам — это одна пара, группы перечисляем в пометке.
 */
function teacherLessons(key, parity, day = selectedDay, iso = isoDate(dateOfDay(day)), rows = rowsForTeacher(key)) {
  const merged = new Map();
  for (const l of rows) {
    if (l.day !== day || !onDate(l, parity, iso)) continue;
    const id = [l.slot, l.subject, l.type, l.room, l.week, l.start, l.end, l.foreign || ""].join("|");
    if (!merged.has(id)) merged.set(id, { ...l, subgroup: null, groups: [] });
    merged.get(id).groups.push(l.groupLabel || groupById(l.group)?.title || l.group);
  }
  return [...merged.values()].map((l) => {
    const groups = [...new Set(l.groups)].sort((a, b) => a.localeCompare(b, "ru", { numeric: true }));
    // Группы другого факультета подписаны «Мехмат · 521» — факультет один раз.
    const byFaculty = new Map();
    for (const name of groups) {
      const [faculty, title] = name.includes(" · ") ? name.split(" · ") : ["", name];
      if (!byFaculty.has(faculty)) byFaculty.set(faculty, []);
      byFaculty.get(faculty).push(title);
    }
    const list = [...byFaculty].map(([faculty, titles]) => (faculty ? `${faculty} · ` : "") + titles.join(", ")).join("; ");
    const label = groups.length === 1 ? t("Группа {g}", { g: list }) : t("Группы: {list}", { list });
    return { ...l, note: [label, l.note].filter(Boolean).join(" · ") };
  });
}

function showScheduleDigest(group){
  if(!group||group.teacher||group.planner||activeGroup()?.id!==group.id||
     notices.group!==group.id||notices.pending||prefs.mfk?.length&&!MFK_LIST)return;
  const key="schedule.digest.1."+JSON.stringify([tg?.initDataUnsafe?.user?.id||"web",prefs.tenant,group.id]);
  const filter=JSON.stringify([prefs.pick,prefs.electives,prefs.main,prefs.mainGroup,prefs.lang2,prefs.lang2Group,prefs.lang3,prefs.military,prefs.mfk,prefs.mfkSlot,prefs.pe,prefs.rki,prefs.study]);
  const days={},diff=[],copy=dashboardCopy;
  const first=(baseDate.getDay()+6)%7;
  for(let n=first;n<first+14;n++){
    const d=n%7+1,w=Math.floor(n/7),date=isoDate(dateOfDay(d,w));
    days[date]=lessonsWithTimes(group,d,w).filter(x=>!x.cancelled).map(({lesson:l,start,end})=>({
      subject:l.subject,start,end,room:l.room||"",teacher:l.teacher||""
    }));
  }
  const prev=JSON.parse(localStorage.getItem(key)||"null");
  if(prev?.filter===filter)for(const [date,list] of Object.entries(days)){
    if(!prev.days[date])continue;
    const old=prev.days[date].slice(),added=[];
    for(const entry of list){
      const i=old.findIndex(x=>JSON.stringify(x)===JSON.stringify(entry));
      if(i>=0)old.splice(i,1);else added.push(entry);
    }
    for(const item of added){
      const i=old.findIndex(x=>x.subject===item.subject);
      diff.push([date,i<0?null:old.splice(i,1)[0],item]);
    }
    for(const item of old)diff.push([date,item,null]);
  }
  localStorage.setItem(key,JSON.stringify({filter,days}));
  if(!diff.length)return;
  const panel=el("details","day-digest"),head=el("summary","");
  head.append(el("strong","",copy("Что изменилось","What changed","日程变化","변경 사항")),el("b","",String(diff.length)),el("span","","⌄"));
  panel.dataset.group=group.id;
  panel.append(head);
  for(const [date,before,after] of diff){
    const line=el("div",""),item=after||before;
    const label=new Date(date+"T12:00").toLocaleDateString(LOCALE,{day:"numeric",month:"short"});
    line.append(el("strong","",label+" · "+tr(item.subject)));
    const time=x=>[x.start,x.end].filter(Boolean).join("–");
    const describe=x=>[time(x),x.room,x.teacher].filter(Boolean).join(" · ");
    const changes=[];
    if(before&&after){
      for(const [field,read] of [[copy("Время","Time","时间","시간"),time],[copy("Аудитория","Room","教室","강의실"),x=>x.room],[copy("Преподаватель","Teacher","教师","교수"),x=>x.teacher]]){
        if(read(before)!==read(after))changes.push(field+" · "+(read(before)||"?")+" → "+(read(after)||"?"));
      }
    }else changes.push([after?copy("Добавлено","Added","新增","추가"):copy("Снято с расписания","Removed","已移除","일정에서 제외"),describe(item)].filter(Boolean).join(" · "));
    for(const text of changes)line.append(el("span","",text));
    panel.append(line);
  }
  els.lessons.before(panel);
  panel.ontoggle=()=>haptic("select");
}

// A local preview only. No sample ever reaches visible, the sync payload or reminders.
function canPreviewClasses() {
  return location.hostname === "beta.bodryash.ru" &&
    String(tg?.initDataUnsafe?.user?.id || window.__webLogin?.id) === "1144406244";
}
const previewKey = "schedule.owner.preview";
let previewClasses = false;
try { previewClasses = canPreviewClasses() && sessionStorage.getItem(previewKey) === "1"; } catch {}
function demoLabel() {
  return ({
    ru:["Тестовые пары","Вернуть расписание"],
    en:["Sample classes","My schedule"],
    zh:["示例课程","返回课表"],
    ko:["예시 수업","내 시간표"]
  }[LANG] || ["Sample classes","My schedule"])[previewClasses ? 1 : 0];
}
function toggleClassPreview() {
  if (!canPreviewClasses()) return;
  previewClasses = !previewClasses;
  try { sessionStorage.setItem(previewKey,previewClasses ? "1" : "0"); } catch {}
  location.reload();
}
function previewDay() {
  const labels = {ru:["Пример","Повторить"],en:["Preview","Replay"],zh:["预览","重播"],ko:["미리보기","다시 보기"]}[LANG];
  const bar = el("div","preview-actions");
  const exit = el("button","",demoLabel());
  exit.onclick = toggleClassPreview;
  const replay = el("button","",labels[1]);
  replay.onclick = () => revealSchedule();
  bar.append(el("strong","",labels[0]),replay,exit);
  const rows = [
    ["09:00","10:30","Английский язык","610","семинар"],
    ["10:45","12:15","Международное право","328Б","лекция"],
    ["13:00","14:30","Испанский язык","112Б","семинар"],
    ["14:45","16:15","История России","635","лекция"]
  ];
  const cards = rows.map(([start,end,subject,room,type],i) => {
    const entry = {start,end,subject,room,type,slot:i+1};
    const card = renderCard([entry],new Map());
    // Real lesson controls and “now” highlights use these data attributes.
    for (const key of Object.keys(card.dataset)) delete card.dataset[key];
    const button = el("button","preview-open");
    button.type = "button";
    button.setAttribute("aria-label",shownSubject(entry));
    button.onclick = e => {
      e.stopPropagation();
      const back = el("div","sheet-backdrop");
      back.hidden = true;
      const pane = el("div","sheet");
      pane.setAttribute("role","dialog");
      pane.setAttribute("aria-modal","true");
      const top = el("div","sheet-top");
      const close = el("button","icon","×");
      close.setAttribute("aria-label",t("Закрыть"));
      top.append(el("h2","",labels[0]),close);
      pane.append(top,el("h3","",shownSubject(entry)),el("p","",start+" – "+end+" · "+t("ауд.")+" "+room));
      back.append(pane);
      document.body.append(back);
      close.onclick = () => slideSheetAway(back,()=>back.remove());
      back.onclick = e => { if (e.target === back) close.click(); };
      back.onkeydown = e => { if (e.key === "Escape") close.click(); };
      presentSheet(back);
      close.focus({preventScroll:true});
    };
    card.querySelector(".room-badge")?.removeAttribute("role");
    card.append(button);
    return card;
  });
  return [bar,...cards];
}

function renderLessons(group, { quiet = false } = {}) {
  window.WinterRecap?.mount(group);
  const bells = new Map(data.bells.map((b) => [b.n, b]));
  const list = ownLessonsForDay(group, selectedDay, selectedWeek);
  visible = list;

  if (previewClasses && canPreviewClasses()) {
    els.lessons.classList.add("no-cascade");
    els.lessons.replaceChildren(...previewDay());
    enterFrom = 0;
    return;
  }

  if (list.length === 0) {
    // Keep the same short, directional motion on empty and full days.
    els.lessons.style.setProperty("--day-shift", `${enterFrom * 22}px`);
    els.lessons.classList.toggle("is-swap", Boolean(enterFrom));
    els.lessons.classList.toggle("no-cascade", quiet || openingSchedule || Boolean(els.splash?.isConnected));
    enterFrom = 0;
    // Пар нет, но свои дела в этот день могут быть — они под картинкой дня.
    const own = [];
    placeOwn(own, dateOfDay(selectedDay));
    // Есть свои дела — вместо большой картинки «свободный день» показываем
    // ленту дня: видно, где в сутках стоит каждое дело.
    // Тот же свободный день уже на экране — оставляем его узел: повторная
    // отрисовка (пришли замены, обновились данные) иначе заново играла
    // появление, и надпись со значком мигали.
    const dayKey = isoDate(dateOfDay(selectedDay));
    const prev = els.lessons.querySelector(":scope > .free-day");
    const head = own.length ? renderOwnStrip(dateOfDay(selectedDay)) : prev?.dataset.day === dayKey ? prev : renderFreeDay();
    if (head.classList.contains("free-day")) head.dataset.day = dayKey;
    els.lessons.replaceChildren(head, ...own, ...(own.length ? [renderOwnAdd()] : []), ...[renderStarostaAsk()].filter(Boolean));
    refreshNext();
    return;
  }

  // События без времени стоят перед сеткой звонков, отдельно от нумерованных пар.
  const nodes = [];
  const bySlot = new Map();
  for (const lesson of list) {
    if (lesson.slot == null) {
      nodes.push(renderCard([lesson], bells));
      continue;
    }
    if (!bySlot.has(lesson.slot)) bySlot.set(lesson.slot, new Map());
    const buckets = bySlot.get(lesson.slot);
    const kind = datedAssessment(lesson);
    const key = kind ? [lesson.subject, kind, lesson.start, lesson.end].join("|") : lesson.subject;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(lesson);
  }

  const slots = [...bySlot.keys()].sort((a, b) => a - b);

  // Одно и то же несколько пар подряд — одна карточка «1–6 пара». Военная
  // кафедра на весь день иначе занимала полтора экрана одинаковых карточек.
  // Пары со своим временем не склеиваем: диапазон звонков соврал бы.
  const runs = [];
  const open = new Map();
  for (const slot of slots) {
    for (const [subject, entries] of bySlot.get(slot)) {
      // Языки не склеиваем: у них десятки подгрупп и своих аудиторий, и
      // блок «1–2 пара» прятал, что это две отдельные пары.
      const signature = isLanguage(subject) ? null : lessonSignature(entries);
      const run = open.get(subject);
      if (signature && run && run.signature === signature && run.slots.at(-1) === slot - 1) {
        run.slots.push(slot);
      } else {
        const fresh = { entries, signature, slots: [slot] };
        open.set(subject, fresh);
        runs.push(fresh);
      }
    }
  }

  for (let slot = slots[0]; slot <= slots[slots.length - 1]; slot++) {
    if (bySlot.has(slot)) {
      for (const run of runs) {
        if (run.slots[0] !== slot) continue;
        const card = renderCard(run.entries, bells, run.slots);
        // Перемена — тонкой строкой между соседними парами: видно, где можно
        // выдохнуть, а где бежать в другой корпус.
        const prev = [...nodes].reverse().find((node) => node.classList?.contains("card"));
        const gap = prev && breakBetween(prev, card);
        if (gap && nodes.at(-1) === prev) nodes.push(gap);
        nodes.push(card);
      }
    } else {
      // Свободная пара между занятыми — показываем как окно, чтобы её было
      // видно прямо в расписании, а не считать по времени.
      nodes.push(renderWindow(slot, bells.get(slot)));
    }
  }

  placeOwn(nodes, dateOfDay(selectedDay));

  // Пришли листанием — новый день въезжает с той стороны, откуда его тянули.
  const from = enterFrom * 27;
  els.lessons.style.setProperty("--day-shift", `${from}px`);
  enterFrom = 0;
  els.lessons.classList.toggle("no-cascade", !from && (quiet || openingSchedule || els.splash?.isConnected));
  // Листали — пары проявляются из размытия, как дата в шапке.
  els.lessons.classList.toggle("is-swap", from !== 0);
  nodes.forEach((node, i) => {
    node.style.setProperty("--i", i);
    // Глубина: чем ниже карточка, тем дальше она «стоит» и тем длиннее путь.
    node.style.setProperty("--from-x", `${Math.round(from * (1 + Math.min(i, 4) * 0.04))}px`);
  });

  // Кнопка своего дела — сразу после пар, перед «на сегодня всё».
  nodes.push(renderOwnAdd());
  const ask = renderStarostaAsk();
  if (ask) nodes.push(ask);

  // Сегодня и всё уже прошло — в конце списка карточка «на сегодня всё».
  const now = new Date();
  const overToday =
    isoDate(dateOfDay(selectedDay)) === isoDate(now) &&
    lastEndToday() &&
    minutes(lastEndToday()) <= now.getHours() * 60 + now.getMinutes();
  if (overToday) {
    const card = renderDayEnd();
    if (card) nodes.push(card);
  }

  const focusedTarget = document.activeElement?.dataset.sessionTarget;
  els.lessons.replaceChildren(...nodes);
  if (focusedTarget) focusSessionTarget(focusedTarget, false);
  applyCancels();
  applyHomework();
  refreshFreedom();
  // Текущая пара уже открывается по нажатию «Сейчас». Самопрокрутка
  // до её карточки при входе уводила с экрана заголовок и весь календарь.
}

/* ---------- Ярлык на главном экране ---------- */

/**
 * Позволяет вынести расписание на рабочий стол телефона: тогда оно
 * открывается одним касанием, минуя Telegram и чат с ботом.
 *
 * Кнопку показываем, только если клиент это умеет и ярлыка ещё нет —
 * предлагать то, что не сработает или уже сделано, незачем.
 */
/**
 * Копирует адрес приложения в буфер. Внутри Telegram обычный
 * `navigator.clipboard` доступен не всегда, поэтому есть запасной путь
 * через скрытое поле — иначе кнопка молча ничего бы не делала.
 */
async function copyAddress(button) {
  const address = location.origin + location.pathname;
  let done = false;

  try {
    await navigator.clipboard.writeText(address);
    done = true;
  } catch {
    const field = document.createElement("textarea");
    field.value = address;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.append(field);
    field.select();
    try {
      done = document.execCommand("copy");
    } catch {
      done = false;
    }
    field.remove();
  }

  const was = button.dataset.label || button.textContent.trim();
  button.dataset.label = was;

  if (done) {
    button.textContent = t("Адрес скопирован");
    setTimeout(() => (button.textContent = was), 2500);
    return;
  }

  // Скопировать не вышло — оставляем адрес на виду, чтобы его можно было
  // выделить руками. Прятать его обратно значило бы оставить ни с чем.
  button.textContent = address;
  button.classList.add("secondary--plain");
}

function initHomeScreen() {
  // Уже на рабочем столе — предлагать нечего.
  if (window.matchMedia("(display-mode: standalone)").matches) return;

  // На айфоне Telegram ярлык создать не может: iOS не даёт приложениям их
  // добавлять. Зато это умеет Safari — показываем, как.
  if (tg?.platform === "ios") {
    els.homeIos.hidden = false;
    els.homeCopy.addEventListener("click", () => copyAddress(els.homeCopy));
    return;
  }

  // Библиотека Telegram объявляет метод даже в старых клиентах и бросает
  // ошибку при вызове, поэтому спрашиваем версию, а не наличие функции.
  if (!tg?.isVersionAtLeast?.("8.0")) return;

  const show = (visible) => {
    els.home.hidden = !visible;
    els.homeHint.hidden = !visible;
  };

  try {
    tg.checkHomeScreenStatus((status) =>
      show(status === "missed" || status === "unknown")
    );
  } catch {
    return;
  }

  els.home.addEventListener("click", () => {
    try {
      tg.addToHomeScreen();
    } catch {
      // Клиент передумал — кнопка просто останется на месте.
    }
  });

  tg.onEvent?.("homeScreenAdded", () => show(false));
}

/* ---------- Поиск ---------- */

const SEARCH_LIMIT = 80;

function showSearch() {
  els.schedule.hidden = true;
  els.picker.hidden = true;
  els.search.hidden = false;
  // Имена преподавателей нужны только поиску — грузим при первом открытии.
  // Рисуем один раз, когда имена уже есть: иначе карточки сначала встают
  // с инициалами, а потом перерисовываются и подпрыгивают.
  if (TEACHER_NAMES) return runSearch();
  els.results.replaceChildren();
  let drawn = false;
  const draw = () => {
    if (drawn || els.search.hidden) return;
    drawn = true;
    runSearch();
  };
  loadTeacherNames().then(draw);
  setTimeout(draw, 900);
}

/* Карточки своих преподавателей, пока поиск пуст, медленно плывут вверх
   по кругу. Коснулись — остановились и листаются пальцем; отпустили —
   через пару секунд поплыли снова. */
const DRIFT_SPEED = 0.016; // px в мс
let driftFrame = 0;

function mountDrift(cards) {
  cancelAnimationFrame(driftFrame);
  const box = el("div", "drift");
  const track = el("div", "drift-track");
  track.append(...cards);
  box.append(track);
  els.results.replaceChildren(box);
  // Список преподавателей больше сам не плывёт — обычный список.
  return;
  // Компьютер: обычный список во всю высоту, без «плавающего» окошка с обрезанными краями.
  if (window.matchMedia?.("(min-width: 1100px) and (hover: hover) and (pointer: fine)").matches) return;
  requestAnimationFrame(() => {
    if (!box.isConnected) return;
    const tabs = document.querySelector(".tabs");
    const bottom = tabs && !tabs.hidden ? tabs.getBoundingClientRect().top : window.innerHeight;
    const height = Math.max(260, Math.round(bottom - box.getBoundingClientRect().top - 10));
    if (track.scrollHeight <= height + 24) return;
    // Пока не трогают — список плывёт сдвигом (без прокрутки, только
    // видеокарта). Коснулись — плавание выключается насовсем, и дальше это
    // обычная страница с родной прокруткой: никаких лагов и скачков.
    box.style.height = `${height}px`;
    box.classList.add("drift--on");
    const first = track.children.length;
    for (const card of cards) {
      const copy = card.cloneNode(true);
      copy.setAttribute("aria-hidden", "true");
      track.append(copy);
    }
    const loop = track.children[first].offsetTop - track.children[0].offsetTop;
    let pos = 0;
    let last = performance.now();
    const startAt = last + 1200;
    let stopped = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(driftFrame);
      const shift = pos % loop;
      // Копии больше не нужны; список — на своё место в странице.
      while (track.children.length > first) track.lastElementChild.remove();
      track.style.transform = "";
      box.classList.remove("drift--on");
      box.style.height = "";
      window.scrollBy(0, shift);
    };
    for (const type of ["touchstart", "pointerdown", "wheel"]) box.addEventListener(type, stop, { passive: true, once: true });
    els.query.addEventListener("focus", stop, { once: true });
    const step = (now) => {
      if (stopped || !box.isConnected || els.search.hidden) return;
      const dt = Math.min(64, now - last);
      last = now;
      if (now > startAt) {
        pos += dt * DRIFT_SPEED;
        if (pos >= loop) pos -= loop;
        track.style.transform = `translate3d(0, ${-pos.toFixed(2)}px, 0)`;
      }
      driftFrame = requestAnimationFrame(step);
    };
    driftFrame = requestAnimationFrame(step);
  });
}

function closeSearch() {
  openTab("schedule");
}

/** Ищем по преподавателю, аудитории, предмету и номеру группы разом. */
/* ---------- Преподаватели в поиске ---------- */

// Полные имена — из списка сотрудников факультета в «ИСТИНЕ» МГУ: в PDF
// только инициалы. Кого там нет (часто — языковые кафедры других
// факультетов), остаётся с инициалами; дописать можно в teacher_names.json.
let TEACHER_NAMES = null;
// Почты — собрали студенты, по ключу «Фамилия И.О.»: teacher_emails.json.
let TEACHER_EMAILS = {};

async function loadTeacherNames() {
  if (TEACHER_NAMES) return;
  const get = (file) =>
    fetch(file, { cache: "no-cache" })
      .then((res) => (res.ok ? res.json() : {}))
      .catch(() => ({}));
  [TEACHER_NAMES, TEACHER_EMAILS] = await Promise.all([
    (tenantId() === DEFAULT_TENANT || tenantHas("teacherNames")) ? get(dataFile("teacher_names.json")) : {},
    tenantHas("emails") ? get(dataFile("teacher_emails.json")) : Promise.resolve({}),
  ]);
}

// Должность в PDF сокращена и пишется по-разному: «ст.пр.», «ст. пр.».
const TEACHER_TITLES = [
  [/^зав\.?\s*каф/i, "заведующий кафедрой"],
  [/^с\.\s*н\.\s*с/i, "старший научный сотрудник"],
  [/^н\.\s*с/i, "научный сотрудник"],
  [/^ст\.?\s*пр/i, "старший преподаватель"],
  [/^проф/i, "профессор"],
  [/^доц/i, "доцент"],
  [/^акад/i, "академик"],
  [/^асс/i, "ассистент"],
  [/^пр/i, "преподаватель"],
];

/**
 * «зав.каф. Гвозданный В.А., проф. Агафонова Н.В.» → люди с должностями.
 * То же, что tools/teachers_index.py: одно написание на человека.
 */
// Полные имена, прочитанные прямо из расписания: «Ложкин Сергей Андреевич».
const PARSED_NAMES = {};

/** Полное имя по ключу «Фамилия И.О.»: из справочника ФГП или из самого расписания. */
function teacherFull(key) {
  return TEACHER_NAMES?.[key] || PARSED_NAMES[key] || null;
}

// Не люди: «Преподаватели ВУЦ», «!Вакансия».
const NOT_A_PERSON = /^(преподавател|вакансия|кафедра|сотрудник)/i;
const SURNAME = "[А-ЯЁ][а-яё]+(?:-[А-ЯЁ][а-яё]+)?";
const NAME_SHORT = new RegExp(`^(${SURNAME})\\s*(?:([А-ЯЁ])\\.?\\s*(?:([А-ЯЁ])\\.?)?)?$`);
const NAME_FULL = new RegExp(`^(${SURNAME})\\s+([А-ЯЁ])[а-яё]+(?:\\s+([А-ЯЁ])[а-яё]+)?$`);
const NAME_FIRST = new RegExp(`^([А-ЯЁ])\\.\\s*(?:([А-ЯЁ])\\.\\s*)?(${SURNAME})$`);

/**
 * Три записи одного человека: «Гена Е.И.», «Гена Евгений Иванович» и
 * «Е.И.Гена» — у всех ключ «Гена Е.И.».
 */
function parseName(text) {
  if (NOT_A_PERSON.test(text)) return null;
  let m = text.match(NAME_SHORT);
  if (m) return { surname: m[1], initials: [m[2], m[3]].filter(Boolean), full: null };
  m = text.match(NAME_FULL);
  if (m) return { surname: m[1], initials: [m[2], m[3]].filter(Boolean), full: text.replace(/\s+/g, " ") };
  m = text.match(NAME_FIRST);
  if (m) return { surname: m[3], initials: [m[1], m[2]].filter(Boolean), full: null };
  return null;
}

function teachersOf(field) {
  const people = [];
  for (let part of String(field || "").split(/,\s*/)) {
    part = part.replace(/^\d{3}[А-ЯЁ]?\b\s*/, "").trim();
    const titled = part.match(/^((?:[а-яё]{1,6}\.*\s*)+)(?=[А-ЯЁA-Z])/);
    const titleRaw = titled ? titled[1].trim() : "";
    // Номер аудитории, приписанный после имени: «И. В. Максимова 453».
    const rest = (titled ? part.slice(titled[0].length) : part).replace(/\s+\d+\S*$/, "");
    const person = parseName(rest);
    if (!person) continue;
    const initials = person.initials.map((c) => `${c}.`).join("");
    const key = initials ? `${person.surname} ${initials}` : person.surname;
    if (person.full && !PARSED_NAMES[key]) PARSED_NAMES[key] = person.full;
    const title = TEACHER_TITLES.find(([pattern]) => pattern.test(titleRaw))?.[1] || null;
    people.push({ key, surname: person.surname, title, full: teacherFull(key) });
  }
  return people;
}

const searchKey = (text) => String(text).toLowerCase().replace(/ё/g, "е");

/** «12 пар», «3 пары» — по-русски склоняем, у переводов своё. */
function classCount(n) {
  if (LANG === "en") return n + (n === 1 ? " class" : " classes");
  if (LANG === "zh") return n + " 节课";
  if (LANG === "ko") return "수업 " + n + "개";
  const last = n % 10, teen = n % 100;
  return n + " " + (teen >= 11 && teen <= 14 ? "пар" : last === 1 ? "пара" : last >= 2 && last <= 4 ? "пары" : "пар");
}

function lessonsCount(n) {
  if (LANG === "en" && n === 1) return "1 class in the schedule";
  if (LANG !== "ru") return t("{n} пар в расписании", { n });
  const tens = n % 100;
  const ones = n % 10;
  const word = tens >= 11 && tens <= 14 ? "пар" : ones === 1 ? "пара" : ones >= 2 && ones <= 4 ? "пары" : "пар";
  return `${n} ${word} в расписании`;
}

/**
 * Преподаватели, подходящие под запрос: по началу фамилии или по имени и
 * отчеству. Короче трёх букв не ищем — «Ив» совпало бы с половиной списка.
 */
function matchTeachers(query) {
  const q = searchKey(query);
  if (q.length < 3) return [];
  const found = new Map();
  for (const lesson of data.lessons) {
    for (const person of teachersOf(lesson.teacher)) {
      const hit =
        searchKey(person.surname).startsWith(q) ||
        searchKey(person.key).startsWith(q) ||
        (person.full && searchKey(person.full).includes(q));
      if (!hit) continue;
      if (!found.has(person.key)) {
        found.set(person.key, { ...person, titles: new Map(), lessons: new Set(), subjects: new Set(), groups: new Set() });
      }
      const entry = found.get(person.key);
      if (person.title) entry.titles.set(person.title, (entry.titles.get(person.title) || 0) + 1);
      entry.lessons.add([lesson.day, lesson.slot, lesson.week, lesson.subject].join("|"));
      entry.subjects.add(lesson.subject);
      entry.groups.add(lesson.group);
    }
  }
  return [...found.values()].sort((a, b) => b.lessons.size - a.lessons.size);
}

function renderTeacherCard(teacher) {
  const card = el("article", "teacher-card");
  card.append(el("div", "teacher-avatar", teacher.surname[0]));
  const body = el("div", "teacher-body");
  body.append(el("div", "teacher-name", teacher.full || teacher.key));
  // Самая частая должность: в разных строках PDF её пишут по-разному.
  const title = [...teacher.titles].sort((a, b) => b[1] - a[1])[0]?.[0];
  const facts = [title ? t(title) : null, lessonsCount(teacher.lessons.size)].filter(Boolean);
  body.append(el("div", "teacher-meta", facts.join(" · ")));
  const where = teacherNow(teacher.key);
  if (where) body.append(el("div", where.now ? "teacher-now teacher-now--on" : "teacher-now", where.text.replace(/^🟢\s*/, "")));
  const subjects = el("div", "teacher-subjects");
  for (const subject of [...teacher.subjects].slice(0, 6)) subjects.append(el("span", "tag", tr(subject)));
  body.append(subjects);
  body.append(el("div", "groups", [...teacher.groups].sort().join(", ")));
  const email = TEACHER_EMAILS[teacher.key];
  if (email) {
    const link = el("a", "teacher-email", email);
    link.href = `mailto:${email}`;
    body.append(link);
  }
  card.append(body);
  return card;
}

/**
 * Где преподаватель сейчас или когда его ближайшая пара — чтобы поймать
 * с зачёткой. По расписанию: отмены и замены у чужих групп приложение не
 * знает, поэтому это «должен быть», а не «точно там».
 */
function teacherNow(key) {
  const bells = new Map(data.bells.map((b) => [b.n, b]));
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const rows = rowsForTeacher(key);
  for (let shift = 0; shift < 14; shift++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + shift);
    const weekday = date.getDay();
    if (weekday === 0) continue;
    // The preview uses only the first room and time, never the merged group labels.
    const parity = parityOfDate(date), iso = isoDate(date);
    const lessons = rows.filter(row => row.day === weekday && onDate(row, parity, iso))
      .map((lesson) => ({ lesson, time: timesOf(lesson, bells) }))
      .filter((item) => item.time)
      .sort((a, b) => minutes(a.time.start) - minutes(b.time.start));
    for (const { lesson, time } of lessons) {
      const place = roomLabel(lesson.room || "");
      if (shift === 0) {
        if (minutes(time.end) <= nowMinutes) continue;
        if (minutes(time.start) <= nowMinutes) {
          return { now: true, text: t("🟢 Сейчас: {place}, до {end}", { place: place || tr(lesson.subject), end: time.end }) };
        }
        return { now: false, text: t("Сегодня в {start} — {place}", { start: time.start, place: place || tr(lesson.subject) }) };
      }
      const day = shift === 1 ? t("Завтра") : SHORT_DATE.format(date);
      return { now: false, text: t("{day} в {start} — {place}", { day, start: time.start, place: place || tr(lesson.subject) }) };
    }
  }
  return null;
}

const CREATOR_WORDS = ["бодрин", "бодрин федор", "федор михайлович", "создатель", "bodryash"];

function renderCreatorCard() {
  const card = el("article", "teacher-card");
  card.append(el("div", "teacher-avatar", "Б"));
  const body = el("div", "teacher-body");
  body.append(el("div", "teacher-name", t("Бодрин Фёдор Михайлович")));
  body.append(el("div", "teacher-meta", t("создатель расписания · 0 пар, зато все остальные ✨")));
  const link = el("a", "teacher-email", "✉️ hello@bodryash.ru");
  link.href = "mailto:hello@bodryash.ru";
  body.append(link);
  card.append(body);
  return card;
}

// Вкладки поиска: all | teacher | room | subject.
let searchKind = "all";

/** Преподаватели своей группы — то, что показываем до первого запроса. */
function renderMyTeachers() {
  const group = activeGroup();
  if (!group || group.teacher) return [];
  const keys = new Map();
  for (const lesson of data.lessons) {
    if (lesson.group !== group.id || !matchesPrefs(lesson)) continue;
    for (const person of teachersOf(lesson.teacher)) {
      if (!keys.has(person.key)) {
        keys.set(person.key, { ...person, titles: new Map(), lessons: new Set(), subjects: new Set(), groups: new Set() });
      }
      const entry = keys.get(person.key);
      if (person.title) entry.titles.set(person.title, (entry.titles.get(person.title) || 0) + 1);
      entry.lessons.add([lesson.day, lesson.slot, lesson.week, lesson.subject].join("|"));
      entry.subjects.add(lesson.subject);
      entry.groups.add(lesson.group);
    }
  }
  return [...keys.values()].sort((a, b) => b.lessons.size - a.lessons.size);
}

/** Аудитории или предметы своей группы: что и сколько раз встречается. */
function groupFacts(kind) {
  const group = activeGroup();
  if (!group) return [];
  const counts = new Map();
  const add = (lesson) => {
    const key = kind === "room" ? lesson.room : lesson.subject;
    if (!key) return;
    if (!counts.has(key)) counts.set(key, { key, lessons: 0, extra: new Set(), teachers: new Set() });
    const item = counts.get(key);
    item.lessons += 1;
    item.extra.add(kind === "room" ? lesson.subject : lesson.room);
    for (const person of teachersOf(lesson.teacher)) if (person.surname) item.teachers.add(person.surname);
  };
  for (const lesson of data.lessons) {
    const mine = group.teacher
      ? teachersOf(lesson.teacher).some((p) => p.key === group.teacher)
      : lesson.group === group.id && matchesPrefs(lesson);
    if (!mine) continue;
    // Общая строка МФК, если человек отметил свои курсы, — это его курсы:
    // каждый отдельным предметом (добавляем ниже), а не одна строка на все.
    if (kind !== "room" && !group.teacher && isMfkLesson(lesson.subject) && myMfk().length) continue;
    add(lesson);
  }
  if (kind !== "room" && !group.teacher) for (let day = 1; day <= 7; day++) mfkLessons(day).forEach(add);
  return [...counts.values()].sort((a, b) => b.lessons - a.lessons);
}

function renderFactCard(item) {
  const card = el("article", "teacher-card");
  const title = searchKind === "room" ? roomLabel(item.key) : tr(item.key);
  // У аудитории на кружке номер, а не буква «а» из слова «ауд.».
  card.append(el("div", "teacher-avatar", searchKind === "room" ? String(item.key).slice(0, 3) : String(title)[0]));
  const body = el("div", "teacher-body");
  body.append(el("div", "teacher-name", withFlag(title)));
  body.append(el("div", "teacher-meta", lessonsCount(item.lessons)));
  // У предмета — кто его ведёт: фамилии преподавателей.
  if (searchKind !== "room" && item.teachers?.size) {
    const names = [...item.teachers];
    body.append(el("div", "teacher-who", names.slice(0, 4).join(", ") + (names.length > 4 ? ` +${names.length - 4}` : "")));
  }
  const tags = el("div", "teacher-subjects");
  for (const extra of [...item.extra].filter(Boolean).slice(0, 6)) {
    tags.append(el("span", "tag", searchKind === "room" ? tr(extra) : roomLabel(extra)));
  }
  body.append(tags);
  card.append(body);
  return card;
}

/** Поиск по своим делам — для режима «Только свои дела»: пар там нет. */
function runOwnSearch(query) {
  els.searchTabs.hidden = true;
  els.query.placeholder = t("Название или место");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const found = ownEvents()
    .filter((e) => !query || [e.title, e.place].some((v) => String(v || "").toLowerCase().includes(query)))
    .sort((a, b) => (a.date || "9") .localeCompare(b.date || "9") || minutes(a.start) - minutes(b.start));
  els.searchHint.textContent = found.length
    ? query ? t("Найдено: {n}", { n: found.length }) : t("Все ваши дела")
    : query ? t("Ничего не нашлось") : t("Своих дел пока нет — добавьте на главном экране");
  els.results.replaceChildren(
    ...found.map((event) => {
      const row = el("button", "own-found");
      row.type = "button";
      const day=event.weekly ? (new Date(event.date).getUTCDay()||7) : event.day;
      const when = event.date && !event.weekly
        ? SHORT_DATE.format(new Date(`${event.date}T00:00`))
        : t("каждую неделю, {d}", { d: DAYS[(day || 1) - 1] });
      const text = el("span", "own-found-text");
      text.append(el("b", null, event.title), el("span", null, [when, `${event.start}–${event.end}`, event.place].filter(Boolean).join(" · ")));
      row.append(el("span", "own-found-icon", ownIcon(event)), text);
      row.addEventListener("click", () => {
        haptic("light");
        const date = event.date ? new Date(`${event.date}T00:00`) : dateOfDay(event.day || 1, 0);
        openOwn(event, date);
      });
      return row;
    })
  );
}

function runSearch() {
  const query = els.query.value.trim().toLowerCase();
  if (prefs.planner) return runOwnSearch(query);
  els.searchTabs.hidden = false;
  els.query.placeholder = ({en:"Name, room or subject",ko:"교수명, 강의실, 과목",zh:"教师、教室或课程"})[LANG] || "Имя, аудитория, предмет";
  if (query.length < 2) {
    // Пустой поиск — не пустой экран: показываем то, что выбрано вкладкой.
    if (searchKind === "room" || searchKind === "subject") {
      const items = groupFacts(searchKind);
      els.results.replaceChildren(...items.map(renderFactCard));
      els.searchHint.textContent = items.length
        ? searchKind === "room"
          ? t("Аудитории вашей группы")
          : t("Предметы вашей группы")
        : t("Например: Шестова, 614, микроэкономика");
      return;
    }
    const mine = renderMyTeachers();
    mountDrift(mine.map(renderTeacherCard));
    els.searchHint.textContent = mine.length
      ? t("Преподаватели вашей группы")
      : t("Например: Шестова, 614, микроэкономика");
    return;
  }

  // Переведённое название тоже ищем: китаец наберёт «经济», а не «экономика».
  // И по имени-отчеству преподавателя: «Татьяна Львовна» найдёт Шестову.
  const teachers = searchKind === "room" || searchKind === "subject" ? [] : matchTeachers(query);
  const byName = new Set(teachers.filter((x) => x.full).map((x) => x.key));
  const fields = {
    all: (l) => [l.teacher, l.room, l.subject, tr(l.subject), l.group],
    teacher: (l) => [l.teacher],
    room: (l) => [l.room],
    subject: (l) => [l.subject, tr(l.subject)],
  }[searchKind];
  const found = data.lessons.filter(
    (l) =>
      fields(l).some((field) => (field || "").toLowerCase().includes(query)) ||
      (searchKind !== "room" &&
        searchKind !== "subject" &&
        byName.size &&
        teachersOf(l.teacher).some((person) => byName.has(person.key)))
  );

  // Одну лекцию читают сразу нескольким группам. Показывать её шесть раз
  // подряд бессмысленно — сводим в строку и перечисляем группы.
  const merged = new Map();
  for (const lesson of found) {
    const key = [
      lesson.day,
      lesson.slot,
      lesson.week,
      lesson.subject,
      lesson.teacher,
      lesson.room,
    ].join("|");
    if (!merged.has(key)) merged.set(key, { lesson, groups: [] });
    merged.get(key).groups.push(lesson.group);
  }

  const rows = [...merged.values()].sort(
    (a, b) => a.lesson.day - b.lesson.day || a.lesson.slot - b.lesson.slot
  );

  // Пасхалка: автор расписания находится поиском, хоть пар и не ведёт.
  const creator = CREATOR_WORDS.some((w) => w.startsWith(searchKey(query)) && query.length >= 3)
    ? renderCreatorCard()
    : null;

  if (!rows.length) {
    els.results.replaceChildren(...(creator ? [creator] : []));
    const noTeachers = searchKind !== "room" && searchKind !== "subject" && !data.lessons.some((l) => l.teacher);
    els.searchHint.textContent = creator
      ? ""
      : noTeachers
        ? t("Ничего не нашлось. В расписании вашего вуза не указаны преподаватели — ищите по предмету или аудитории.")
        : t("Ничего не нашлось");
    return;
  }

  const shown = rows.slice(0, SEARCH_LIMIT);
  els.searchHint.textContent =
    rows.length > SEARCH_LIMIT
      ? t("Найдено {n}, показаны первые {limit}", { n: rows.length, limit: SEARCH_LIMIT })
      : t("Найдено {n}", { n: rows.length });

  const bells = new Map(data.bells.map((b) => [b.n, b]));
  // Нашёлся преподаватель — сначала его карточка, потом пары. Больше трёх
  // карточек не показываем: при коротком запросе это уже не поиск человека.
  const people = teachers.length <= 3 ? teachers.map(renderTeacherCard) : [];
  const cascade = (nodes) => {
    nodes.forEach((node, i) => node.style.setProperty("--i", i));
    return nodes;
  };
  els.results.replaceChildren(
    ...cascade(creator ? [creator] : []),
    ...cascade(people),
    ...shown.map(({ lesson, groups }) => {
      const bell = timesOf(lesson, bells);
      const row = el("article", "card");

      const head = el("div", "time");
      head.append(
        el("span", "slot", lesson.slot ? t("{day}, {n} пара", { day: DAYS[lesson.day - 1], n: lesson.slot }) : [DAYS[lesson.day - 1], lesson.start].filter(Boolean).join(" · "))
      );
      if (bell) head.append(el("span", null, `${bell.start} – ${bell.end}`));
      if (lesson.week !== "all") {
        head.append(el("span", "tag", t(lesson.week === "odd" ? "нечётная" : "чётная")));
      }

      const body = el("div", "card-body");
      body.append(head, el("div", "subject", withFlag(lesson.subject)));
      body.append(metaLine(lesson, "", false));
      const foot = el("div", "result-foot");
      foot.append(el("div", "groups", [...new Set(groups)].join(", ")));
      if (lesson.room) foot.append(roomBadge(lesson.room));
      body.append(foot);
      row.append(body);
      return row;
    })
  );
}

/* ---------- Свободные аудитории ---------- */

// Считаем только аудитории своего корпуса. «638Б ЮФ» и «558 ВШССН» —
// аудитории других факультетов: по расписанию ФГП они «свободны» почти
// всегда, а на деле заняты своими. Военная кафедра, спортбаза, дистант и
// виртуальные — не место, где можно сесть.
const OWN_ROOM = /^\d{3}[А-ЯЁ]?$/;

let freeSlot = null;
let freeDate = null;

function clock(total) {
  const h = String(Math.floor(total / 60)).padStart(2, "0");
  return `${h}:${String(total % 60).padStart(2, "0")}`;
}

// На других факультетах аудитории записаны по-своему: «П-14», «Е232»,
// «В4/3601», «зал 5». Берём всё, где есть номер, кроме мест, где не сядешь,
// и тех, что встречаются в расписании пару раз — это чужие корпуса.
const NOT_A_ROOM = /вирт|дист|онлайн|online|эиос|с\/база|спорт|воен|кафедр|^каф|др\.?\s*фак|б\/а|в\.з\.|д\.а\.|ленинские|клиник/i;

function ownRoom(room) {
  if (tenantId() === DEFAULT_TENANT) return OWN_ROOM.test(room);
  return /\d/.test(room) && room.length <= 16 && !/[,;]/.test(room) && !NOT_A_ROOM.test(room);
}

function roomsOfBuilding() {
  const counts = new Map();
  for (const lesson of data.lessons) {
    const room = (lesson.room || "").trim();
    if (ownRoom(room)) counts.set(room, (counts.get(room) || 0) + 1);
  }
  const rare = tenantId() === DEFAULT_TENANT ? 0 : 2;
  return [...counts]
    .filter(([, n]) => n > rare)
    .map(([room]) => room)
    .sort((a, b) => a.localeCompare(b, "ru", { numeric: true }));
}

/** Заголовок блока: у ФГП этаж, у остальных — корпус по буквам перед номером. */
function roomBlock(room) {
  if (tenantId() === DEFAULT_TENANT) return t("{n} этаж", { n: room[0] });
  const prefix = room.split(/\d/)[0].replace(/[\s\-/.]+$/, "");
  if (prefix) return prefix;
  // «512» — пятый этаж, «1624» — шестнадцатый (высотки МГУ).
  const digits = room.match(/^(\d{3,4})(?!\d)/);
  if (digits) return t("{n} этаж", { n: digits[1].slice(0, digits[1].length - 2) });
  return t("Аудитории");
}

/**
 * Когда каждая аудитория занята в этот день. По времени, а не по номеру
 * пары: у части занятий своё время, и «12:00–13:30» задевает сразу две
 * соседние пары. Занятия всех групп, а не только своей.
 */
function busyIntervals(date) {
  const day = date.getDay() || 7;
  const iso = isoDate(date);
  const parity = weekParity(data.weeks, weekOfDate(date));
  const bells = new Map(data.bells.map((b) => [b.n, b]));
  const busy = new Map();
  for (const lesson of data.lessons) {
    if (lesson.day !== day) continue;
    if (!onDate(lesson, parity, iso) || lessonCancelOn(lesson, iso)) continue;
    const room = (lesson.room || "").trim();
    if (!ownRoom(room)) continue;
    const time = timesOf(lesson, bells);
    if (!time) continue;
    if (!busy.has(room)) busy.set(room, []);
    busy.get(room).push([minutes(time.start), minutes(time.end)]);
  }
  return busy;
}

/** По умолчанию — идущая пара или ближайшая следующая, если смотрим сегодня. */
function defaultFreeSlot() {
  const bells = data.bells;
  if (isoDate(freeDate) !== isoDate(new Date())) return bells[0].n;
  const now = new Date();
  const current = now.getHours() * 60 + now.getMinutes();
  const bell = bells.find((b) => current < minutes(b.end));
  return (bell || bells[bells.length - 1]).n;
}

function showFree() {
  els.schedule.hidden = true;
  els.search.hidden = true;
  els.picker.hidden = true;
  els.free.hidden = false;
  freeDate = dateOfDay(selectedDay, selectedWeek);
  freeSlot = defaultFreeSlot();
  renderFree();
  window.scrollTo(0, 0);
}

function closeFree() {
  els.free.hidden = true;
  showSchedule();
}

function renderFree() {
  const bells = data.bells;
  const bell = bells.find((b) => b.n === freeSlot) || bells[0];

  const label = FULL_DATE.format(freeDate);
  const picker = el("label", "room-picker");
  const shortDate = freeDate.toLocaleDateString(LOCALE, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const dateInput = el("input");
  dateInput.lang = LANG;
  picker.append(el("span", "", shortDate), dateInput);
  dateInput.type = "date";
  dateInput.value = isoDate(freeDate);
  dateInput.setAttribute("aria-label", label);
  dateInput.addEventListener("change", () => {
    if (!dateInput.value) { dateInput.value = isoDate(freeDate); return; }
    freeDate = new Date(`${dateInput.value}T12:00:00`);
    freeSlot = defaultFreeSlot();
    renderFree();
    els.freeDate.querySelector("input")?.focus();
  });
  const dateButtons = [-1, 1].map((step) => {
    const button = el("button", "room-step");
    button.append(scheduleControlIcon(step < 0 ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"));
    button.type = "button";
    button.setAttribute("aria-label", t(step < 0 ? "Предыдущий день" : "Следующий день"));
    button.addEventListener("click", () => {
      freeDate.setDate(freeDate.getDate() + step);
      freeSlot = defaultFreeSlot();
      renderFree();
      els.freeDate.querySelectorAll("button")[step < 0 ? 0 : 1]?.focus();
    });
    return button;
  });
  els.freeDate.replaceChildren(dateButtons[0], picker, dateButtons[1]);

  els.freeSlots.replaceChildren(
    ...bells.map((b) => {
      const button = el("button", b.n === bell.n ? "day active" : "day");
      button.type = "button";
      button.append(el("span", null, t("{n} пара", { n: b.n })), el("span", "day-date", b.start));
      button.addEventListener("click", () => {
        freeSlot = b.n;
        renderFree();
      });
      return button;
    })
  );

  // Поздние пары за правым краем полосы — подводим выбранную к центру.
  els.freeSlots.querySelector(".active")?.scrollIntoView({ inline: "center", block: "nearest" });

  const all = roomsOfBuilding();
  const busy = busyIntervals(freeDate);
  const from = minutes(bell.start);
  const to = minutes(bell.end);

  const free = [];
  for (const room of all) {
    const spans = busy.get(room) || [];
    if (spans.some(([start, end]) => start < to && end > from)) continue;
    // До какого времени свободна: до ближайшего занятия после этой пары.
    const later = spans.filter(([start]) => start >= to).map(([start]) => start);
    free.push({ room, until: later.length ? Math.min(...later) : null });
  }

  els.freeHint.textContent = t("Свободно {free} из {all} · {start} – {end}", {
    free: free.length,
    all: all.length,
    start: bell.start,
    end: bell.end,
  });
  // У других факультетов в здании бывают свои пары — мы видим только свои.
  if (tenantId() !== DEFAULT_TENANT) {
    els.freeHint.textContent += ` · ${t("по расписанию вашего факультета")}`;
  }
  // Итог меняется вместе с парой. Сам элемент не пересоздаётся, поэтому
  // CSS-анимация сработала бы один раз при открытии — запускаем явно.
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    els.freeHint.animate([{ opacity: 0.35 }, { opacity: 1 }], {
      duration: 180,
      easing: "cubic-bezier(0.23, 1, 0.32, 1)",
    });
  }

  if (!free.length) {
    els.freeList.replaceChildren(el("p", "empty", t("Все аудитории заняты")));
    return;
  }

  // Группируем по этажу — по первой цифре номера (у других факультетов — по корпусу).
  const floors = new Map();
  for (const item of free) {
    const floor = roomBlock(item.room);
    if (!floors.has(floor)) floors.set(floor, []);
    floors.get(floor).push(item);
  }

  // Сквозной порядок появления: этажи и плитки въезжают каскадом сверху вниз.
  let order = 0;

  els.freeList.replaceChildren(
    ...[...floors].map(([floor, items]) => {
      const block = el("div", "floor");
      const heading = el("h2", null, floor);
      heading.style.setProperty("--i", order++);
      block.append(heading);
      const grid = el("div", "free-grid");
      for (const item of items) {
        const tile = el("div", "free-room");
        tile.style.setProperty("--i", order++);
        tile.append(
          el("span", "free-num", item.room),
          el(
            "span",
            "free-until",
            item.until === null ? t("до конца дня") : t("до {time}", { time: clock(item.until) })
          )
        );
        grid.append(tile);
      }
      block.append(grid);
      return block;
    })
  );
}

/* ---------- Листание дней ---------- */


const SWIPE_DISTANCE = 0.22; // доля ширины экрана
const SWIPE_VELOCITY = 0.35; // px/мс — быстрый флик засчитываем без дистанции
const TAP_ZONE = 0.22; // доля ширины: касание у края листает, как в сторис
const TAP_SLOP = 8; // px — больше этого уже не касание, а жест

/**
 * Виброотклик Telegram. select — лёгкий щелчок при выборе (день, вкладка),
 * light/medium/heavy — нажатие кнопки, success/error/warning — итог
 * действия. Вне Telegram и на старых версиях молча ничего не делает.
 */
function haptic(kind = "select") {
  const feedback = tg?.HapticFeedback;
  if (!feedback) return;
  try {
    if (kind === "select") feedback.selectionChanged();
    else if (kind === "success" || kind === "error" || kind === "warning") feedback.notificationOccurred(kind);
    else feedback.impactOccurred(kind);
  } catch {
    // Старый клиент без вибрации — ничего страшного.
  }
}

/**
 * Подслушка грузится, только когда её открывают: forum.js и forum.css весят
 * десятки килобайт, и тем, кто форумом не пользуется, они не нужны.
 */
let forumAssets = null;
if (!tg?.initData) document.getElementById("forum-btn")?.setAttribute("hidden", "");

/**
 * Сайт на компьютере: внизу левого меню — вход через Telegram или «вы вошли».
 * В самом Telegram не показываем: там человек и так известен.
 */
/** Компьютер: «Настройки» в левом меню вместо мобильной кнопки «⋯» сверху. */
/**
 * Компьютер: своё меню «Ещё» — отдельный элемент, не мобильное «⋯». Пункты
 * берём из мобильного меню и нажимаем их там же: действия те же, а открытие и
 * закрытие — только здесь. Закрывается кнопкой, кликом мимо и Esc; работает
 * на любой вкладке.
 */
let pcMore = null;
let pcMoreBtn = null;
// Re-target a menu from its displayed frame, including during a quick
// close/reopen. Only the current motion may hide the menu when it finishes.
const popMotions = new WeakMap();
function moveMenu(panel, trigger, open, instant = false) {
  const previous = popMotions.get(panel);
  const desktop = panel === pcMore;
  const closed = {opacity:0,transform:desktop ? "translate3d(-8px,0,0) scale(.97)" : "translate3d(0,-7px,0) scale(.97)"};
  const shown = {opacity:1,transform:"translate3d(0,0,0) scale(1)"};
  let from = open ? closed : shown;
  if (previous) {
    const style = getComputedStyle(panel);
    from = {opacity:Number(style.opacity),transform:style.transform};
    popMotions.delete(panel);
    previous.cancel();
  }
  trigger?.setAttribute("aria-expanded",String(open));
  panel.inert = !open;
  if (instant || reduceMotion() || !panel.animate || document.hidden) {
    panel.hidden = !open;
    return;
  }
  panel.hidden = false;
  const motion = panel.animate([from,open ? shown : closed],{
    duration:open ? 205 : 135, easing:open ? "cubic-bezier(.21,.77,.23,1)" : "ease-in", fill:"both"
  });
  // Start on this document frame even when the compositor is still busy
  // finishing a cancelled animation on the same layer.
  if (document.timeline?.currentTime != null) motion.startTime = document.timeline.currentTime;
  popMotions.set(panel,motion);
  const done = () => {
    if (popMotions.get(panel) !== motion) return;
    popMotions.delete(panel);
    panel.hidden = !open;
    motion.cancel();
  };
  motion.finished.then(done,done);
}
function closePcMore() {
  if (!pcMore || pcMore.hidden || pcMore.inert) return;
  pcMoreBtn?.classList.remove("web-settings--on");
  moveMenu(pcMore,pcMoreBtn,false);
}
function openPcMore() {
  if (pcMore && !pcMore.hidden) {
    if (pcMore.inert) moveMenu(pcMore,pcMoreBtn,true);
    pcMoreBtn.classList.add("web-settings--on");
    return;
  }
  const src = els.menuPop;
  if (!src) return;
  if (!pcMore) {
    pcMore = el("div", "pc-more-pop");
    pcMore.hidden = true;
    pcMore.setAttribute("role", "menu");
    document.body.append(pcMore);
  }
  // Ежедневник — переключатель вверху.
  const rows = [];
  const mode = el("button", "pc-more-row pc-more-mode");
  mode.type = "button";
  const sw = el("i", `pc-more-switch${prefs.planner ? " is-on" : ""}`);
  mode.append(el("span", "pc-more-ic", "🗓"), el("span", "pc-more-label", t("Режим ежедневника")), sw);
  mode.addEventListener("click", () => {
    closePcMore();
    setPlannerMode(!prefs.planner);
  });
  rows.push(mode, el("div", "pc-more-sep"));
  for (const item of src.querySelectorAll("[data-menu]")) {
    if (item.hidden || item.classList.contains("menu-off")) continue;
    const kind = item.dataset.menu;
    const spans = item.querySelectorAll(":scope > span");
    const icon = spans[0]?.textContent.trim() || "";
    let label = (spans[1] || item).textContent.trim();
    if (kind === "calendar") label = t("В мой календарь");
    const row = el("button", "pc-more-row");
    row.type = "button";
    if (icon) row.append(el("span", "pc-more-ic", icon));
    row.append(el("span", "pc-more-label", label));
    row.addEventListener("click", () => {
      closePcMore();
      // То же действие, что и в мобильном меню.
      item.click();
      src.hidden = true;
    });
    rows.push(row);
  }
  pcMore.replaceChildren(...rows);
  const r = pcMoreBtn.getBoundingClientRect();
  pcMore.style.left = `${Math.round(r.right + 12)}px`;
  const bottom = Math.max(16, Math.round(innerHeight - r.bottom));
  // Не выше окна: при крупном масштабе места над кнопкой мало — тогда меню
  // опускаем к низу экрана и даём ему прокручиваться внутри.
  const room = innerHeight - bottom - 16;
  const fit = room >= 360 ? bottom : 16;
  pcMore.style.bottom = `${fit}px`;
  pcMore.style.maxHeight = `${innerHeight - fit - 16}px`;
  moveMenu(pcMore,pcMoreBtn,true);
  pcMoreBtn.classList.add("web-settings--on");
}
document.addEventListener(
  "pointerdown",
  (event) => {
    if (!pcMore || pcMore.hidden) return;
    if (pcMore.contains(event.target) || pcMoreBtn?.contains(event.target)) return;
    closePcMore();
  },
  true
);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closePcMore();
});

function webSettingsButton() {
  const btn = el("button", "web-settings");
  pcMoreBtn = btn;
  btn.type = "button";
  btn.innerHTML = '<svg class="web-settings-icon" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>';
  btn.append(el("span", "", t("Ещё")));
  btn.addEventListener("click", (event) => {
    event.stopPropagation();
    if (pcMore && !pcMore.hidden && !pcMore.inert) closePcMore();
    else openPcMore();
  });
  return btn;
}

/** Компьютер: Подслушка — пунктом левого меню. Без входа подсказываем войти. */
function webForumButton() {
  const btn = el("button", "web-settings web-forum");
  btn.type = "button";
  btn.innerHTML = '<svg class="web-settings-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>';
  btn.append(el("span", "", t("Подслушка")));
  btn.addEventListener("click", () => {
    const forum = document.getElementById("forum-btn");
    if (!tg?.initData || !forum) return toast(t("Войдите через Telegram внизу слева — и Подслушка откроется"));
    forum.click();
  });
  return btn;
}

/** Компьютер: на заставке под «Добрый день» — сколько сегодня пар. */
function pcDaySummary(group) {
  // matchMedia напрямую: заставка рисуется раньше, чем объявлен PC_WIDE.
  if (!window.matchMedia?.("(min-width: 900px)").matches) return;
  try {
    if (!group || group.planner || !data) return;
  } catch {
    return; // данные ещё не объявлены — допишем, когда загрузятся
  }
  const box = els.splash?.isConnected && els.splash.querySelector(".splash-hello");
  if (!box || box.querySelector(".splash-today--in")) return;
  const now = new Date();
  const day = ((now.getDay() + 6) % 7) + 1;
  let text;
  if (day === 7) text = t("Сегодня пар нет — отдыхай");
  else {
    const list = ownLessonsForDay(group, day, 0);
    const slots = new Set(list.map((l) => l.slot)).size;
    const bells = new Map((data.bells || []).map((b) => [b.n, b]));
    if (!slots) text = t("Сегодня пар нет — отдыхай");
    else {
      const first = timesOf(list.reduce((x, y) => (x.slot <= y.slot ? x : y)), bells);
      text = `${t("Сегодня")} ${classCount(slots)}${first?.start ? ` · ${t("с")} ${first.start}` : ""}`;
    }
  }
  let line = box.querySelector(".splash-today");
  if (!line) box.append((line = el("div", "splash-hello-wish splash-today")));
  line.textContent = text;
  line.style.removeProperty("opacity");
  requestAnimationFrame(() => line.classList.add("splash-today--in"));
}

function initWebLogin() {
  // Название в меню слева (видно только на компьютере): знак :P и «:Расписание».
  if (els.tabs && !els.tabs.querySelector(".web-brand")) {
    const brand = el("a", "web-brand");
    brand.href = "/?app=1";
    brand.append(el("span", "web-brand-mark", ":P"), el("b", "", t(":Расписание")));
    els.tabs.prepend(brand);

  }
  const inTelegram = Boolean(tg?.initData) && !window.__webLogin;
  if (inTelegram || !els.tabs) return;
  const actions=document.querySelector("#schedule .bar-actions");
  if(actions && !actions.querySelector(".lang-trigger")) actions.prepend(window.languagePicker(true));
  const settingsBar = document.querySelector("#picker header.bar");
  if (settingsBar && !settingsBar.querySelector(".lang-trigger")) settingsBar.querySelector("h1").after(window.languagePicker(true));
  const box = el("div", "web-login");
  const login = window.__webLogin;
  if (login) {
    // Аватарка из Telegram (её отдаёт кнопка входа); нет фото — первая буква.
    const me = el("div", "web-login-me");
    const ava = el("span", "web-login-ava", ([...String(login.first_name || "?")][0] || "?").toUpperCase());
    if (login.photo_url) {
      const img = new Image();
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      img.onload = () => ava.replaceChildren(img);
      img.src = login.photo_url;
    }
    const who = el("span", "web-login-text");
    who.append(el("b", "web-login-who", login.first_name || ""), el("small", "", login.username ? `@${login.username}` : ""));
    me.append(ava, who);
    box.append(me);
    const out = el("button", "web-login-out", t("Выйти"));
    out.type = "button";
    out.addEventListener("click", () => {
      try {
        localStorage.removeItem("schedule.weblogin");
      } catch {
        // не страшно
      }
      location.reload();
    });
    box.append(out);
  } else {
    box.append(el("p", "web-login-hint", t("Войдите, чтобы работали Подслушка, напоминания и всё личное")));
    window.onTelegramAuth = (user) => {
      try {
        localStorage.setItem("schedule.weblogin", JSON.stringify(user));
      } catch {
        // без памяти вход не сохранится
      }
      location.reload();
    };
    const widget = document.createElement("script");
    widget.async = true;
    widget.src = "https://telegram.org/js/telegram-widget.js?22";
    widget.dataset.telegramLogin = "FGPshedulebot";
    widget.dataset.size = "medium";
    widget.dataset.radius = "12";
    widget.dataset.onauth = "onTelegramAuth(user)";
    widget.dataset.requestAccess = "write";
    box.append(widget);
  }
  const about = el("a", "web-about", t("Об этом приложении"));
  about.href = "about/";
  els.tabs.append(webSettingsButton(), webForumButton(), about, box);
}
initWebLogin();
// Кнопка Подслушки «дышит», пока её сегодня не открывали: мягко привлекает
// внимание, но не мешает тем, кто уже заходил.
const FORUM_SEEN_KEY = "schedule.forumSeen";
(() => {
  const btn = document.getElementById("forum-btn");
  if (!btn || btn.hidden) return;
  let seen = "";
  try {
    seen = localStorage.getItem(FORUM_SEEN_KEY) || "";
  } catch {
    // Без памяти — дышит каждый раз.
  }
  if (seen !== isoDate(new Date())) btn.classList.add("forum-btn--breathe");
})();
document.getElementById("forum-btn")?.addEventListener("click", (event) => {
  event.currentTarget.classList.remove("forum-btn--breathe");
  try {
    localStorage.setItem(FORUM_SEEN_KEY, isoDate(new Date()));
  } catch {
    // Не запомнилось — завтра снова подышит, не страшно.
  }
});
document.getElementById("forum-btn")?.addEventListener("click", () => {
  haptic("medium");
  openForum();
});

/**
 * Аварийный выключатель Подслушки, не зависящий от бота: флаг лежит файлом
 * на GitHub Pages и на самом сервере. Любой, кто ответил первым, решает.
 * Нет сети — считаем, что открыто: выключатель только закрывает, не мешает.
 */
const FORUM_FLAG_URLS = ["https://bodryash.github.io/schedule-miniapp/forum-status.json", "forum-status.json"];
async function forumKill() {
  const within = (promise) => promise.then((res) => (res.ok ? res.json() : null)).catch(() => null);
  // AbortSignal.timeout есть не во всех Telegram (старые iOS): без него
  // форум вообще не открывался — делаем таймер сами.
  const timeout = () => requestTimeout(2500);
  const flags = await Promise.all([
    ...FORUM_FLAG_URLS.map((url) => within(fetch(`${url}?t=${Date.now()}`, { cache: "no-store", signal: timeout() }))),
    // Сервер знает и про /fclose, и про кнопку владельца в приложении; заодно скажет, владелец ли это.
    within(fetch(`${API_URL}/forum/status`, { method: "POST", body: JSON.stringify({ initData: tg?.initData || "" }), signal: timeout() })),
  ]);
  const found = flags.filter(Boolean);
  const closed = found.find((f) => f.off);
  const owner = found.some((f) => f.owner);
  // Владелец проходит всегда: иначе он не смог бы открыть форум обратно.
  return closed && !owner ? closed : null;
}
window.forumKill = forumKill;
window.forumKillNotice = (flag) =>
  toast(`🛠 ${t("Подслушка закрыта на ремонт.")} ${flag?.message ? flag.message : t("Скоро вернёмся.")}`);

// Load static assets independently from the access check. Never prefetch posts.
function prepareForum() {
  if (forumAssets) return forumAssets;
  const v = encodeURIComponent(window.__v || Date.now());
  const load = (tag, src) => new Promise((resolve, reject) => {
    const asset = document.createElement(tag);
    if (tag === "link") {
      asset.rel = "stylesheet";
      asset.href = src;
    } else asset.src = src;
    asset.onload = resolve;
    asset.onerror = () => { asset.remove(); reject(new Error(src)); };
    document.head.append(asset);
  });
  forumAssets = Promise.all([
    document.querySelector('link[href^="forum.css?ny=6&"]') ? null : load("link", "forum.css?ny=6&v="+v),
    window.showForum ? null : load("script", "forum.js?lang=8&v="+v)
  ]).then(() => true, error => {
    forumAssets = null;
    console.error("Подслушка не загрузилась:", error);
    return false;
  });
  return forumAssets;
}

function forumSkeletonRows() {
  const rows = [];
  for (let i = 0; i < 5; i++) {
    const s = document.createElement("div");
    s.className = "fm-skel";
    s.innerHTML = "<i></i><div><b></b><u></u><u></u><u></u></div>";
    rows.push(s);
  }
  return rows;
}

// If even the forum assets are still downloading, show the same anonymous
// placeholders. Cancel must never reopen the feed when a slow request finishes.
let forumBoot;
async function openForum(opts) {
  if (!tg?.initData || forumBoot) return;
  const status = forumKill().catch(() => null);
  const boot = forumBoot = {};
  const cancel = () => {
    boot.dialog?.remove();
    if (forumBoot === boot) forumBoot = null;
  };
  const timer = setTimeout(() => {
    if (forumBoot !== boot || document.hidden || !window.HTMLDialogElement?.prototype.showModal) return;
    const dialog = el("dialog","forum-boot");
    const back = el("button","", "‹");
    back.type = "button";
    back.setAttribute("aria-label",t("Закрыть"));
    back.onclick = cancel;
    dialog.oncancel = cancel;
    let start;
    dialog.onpointerdown = e => { start = [e.clientX,e.clientY]; };
    dialog.onpointerup = e => {
      if (start && e.clientX - start[0] > Math.max(72,Math.abs(e.clientY-start[1])*1.4)) cancel();
    };
    const title = document.getElementById("forum-btn")?.querySelector("span")?.textContent || t("Подслушка");
    dialog.setAttribute("aria-label",title);
    const shell = el("div","fm-placeholders");
    shell.setAttribute("aria-hidden","true");
    shell.append(...forumSkeletonRows());
    dialog.append(back, el("strong","",title),shell);
    document.body.append(dialog);
    boot.dialog = dialog;
    dialog.showModal();
  },120);
  const ready = await prepareForum();
  clearTimeout(timer);
  if (forumBoot !== boot) return;
  cancel();
  if (!ready) return toast(t("Не получилось. Попробуйте чуть позже."));
  return window.showForum(boot.dialog ? {...opts,instant:true} : opts, status);
}

/** Слой материалов: объём и свет (fx.js). Сам выбирает уровень по телефону. */
let fxLoaded = false;
function loadFx() {
  if (fxLoaded) return;
  fxLoaded = true;
  const js = document.createElement("script");
  js.src = `fx.js?rev=2&v=${window.__v || Date.now()}`;
  js.async = true;
  document.head.append(js);
}

/** «Сессия 2048» — грузится, только когда её открывают (game.js, game.css). */
let gameAssets = null;
function openGame() {
  if (!tg?.initData) return;
  if (typeof window.showGame === "function") return window.showGame();
  gameAssets ||= new Promise((resolve, reject) => {
    const v = window.__v || Date.now();
    let left = 2;
    const done = () => (--left === 0 ? resolve() : null);
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = `game.css?v=${v}`;
    css.onload = done;
    css.onerror = reject;
    const js = document.createElement("script");
    js.src = `game.js?panel=2&v=${v}`;
    js.onload = done;
    js.onerror = reject;
    document.head.append(css, js);
  }).catch((error) => {
    gameAssets = null;
    console.error("Игра не загрузилась:", error);
  });
  return gameAssets.then(() => window.showGame?.());
}
window.openGame = openGame;

/** Меню «⋯» в шапке: свободные аудитории и настройки. */
/* ---------- Нижние окна и системный свайп Telegram ----------
 * Само перетаскивание окон — в addSheetGrab (ниже, у механики окон). Здесь
 * только одно: пока окно открыто, свайп вниз не должен сворачивать всё
 * мини-приложение — иначе Telegram забирает жест у окна.
 */
// Вызываем только при смене режима. Перерисовка пары, счётчика или
// снежинки не должна включать жест сворачивания поверх карточек.
function syncOverlaySwipes() {
  const body = document.body.classList;
  const open = sheetOpen() || lessonView || body.contains("g2-open") || body.contains("fm-open");
  try {
    if (open) tg?.disableVerticalSwipes?.();
    else tg?.enableVerticalSwipes?.();
  } catch {
    // Старый Telegram без управления жестами.
  }
}

/** Профили — верхней строкой в меню: переключиться в одно нажатие. */
function renderMenuProfiles(pop) {
  pop.querySelector(".menu-profiles")?.remove();
  const store = readProfiles();
  const box = el("div", "menu-profiles");
  for (const profile of store.list) {
    const on = profile.id === store.active;
    const chip = el("button", on ? "menu-profile menu-profile--on" : "menu-profile", profile.name);
    chip.type = "button";
    chip.addEventListener("click", (event) => {
      event.stopPropagation();
      pop.hidden = true;
      if (!on) {
        haptic("select");
        switchProfile(profile);
      }
    });
    box.append(chip);
  }
  const add = el("button", "menu-profile menu-profile--add", store.list.length ? "＋" : t("＋ Профиль"));
  add.type = "button";
  add.setAttribute("aria-label", t("Сохранить как профиль"));
  add.addEventListener("click", (event) => {
    event.stopPropagation();
    pop.hidden = true;
    haptic("light");
    showPicker();
    openSettingsPage("profiles");
  });
  box.append(add);
  pop.prepend(box);
}

function initMenu() {
  const pop = els.menuPop;
  if (!els.menu || !pop) return;
  if (canPreviewClasses() && !pop.querySelector('[data-menu="preview"]')) {
    const preview = el("button");
    preview.type = "button";
    preview.dataset.menu = "preview";
    preview.append(el("span","","▶"),el("span","",demoLabel()));
    pop.prepend(preview);
  }
  const hide = () => moveMenu(pop,els.menu,false,true);
  const close = () => {
    if (!pop.hidden && !pop.inert) moveMenu(pop,els.menu,false);
  };
  els.menu.addEventListener("click", (event) => {
    event.stopPropagation();
    haptic("light");
    if (!pop.hidden && pop.inert) return moveMenu(pop,els.menu,true);
    if (pop.hidden) {
      // The trigger and popover share the schedule's positioning context.
      // Resolve its anchor before building the rows or displaying the menu.
      const parent = pop.parentElement;
      let x = 0, y = 0;
      for (let node = els.menu; node && node !== parent; node = node.offsetParent) {
        x += node.offsetLeft;
        y += node.offsetTop;
      }
      const center = x + els.menu.offsetWidth / 2;
      const distance = parent.clientWidth - center;
      pop.style.right = Math.max(0, distance - 24) + "px";
      pop.style.top = (y + els.menu.offsetHeight + 10) + "px";
      pop.style.setProperty("--nose-x", Math.min(distance,24) + "px");
      renderMenuProfiles(pop);
      // «Мои курсы (МФК)» — сразу в раздел настроек, без хождения по списку.
      if (!pop.querySelector('[data-menu="courses"]')) {
        const item = el("button");
        item.type = "button";
        item.dataset.menu = "courses";
        item.append(el("span", "", "📚"), el("span", "", t("Мои курсы (МФК)")));
        pop.querySelector('[data-menu="settings"]')?.before(item);
      }
      pop.querySelector('[data-menu="courses"]').hidden = !mfkAvailable() || Boolean(activeGroup()?.teacher);
      // Ежедневник — отдельный переключатель вверху меню, не плитка.
      let modeRow = pop.querySelector(".menu-mode");
      if (!modeRow) {
        modeRow = el("div", "menu-mode");
        const sw = el("button", "mode-switch");
        sw.type = "button";
        sw.setAttribute("role", "switch");
        sw.append(el("i"));
        modeRow.append(el("span", "menu-mode-text", t("Режим ежедневника")), sw);
        modeRow.addEventListener("click", (event) => {
          event.stopPropagation();
          setPlannerMode(!prefs.planner);
          sw.setAttribute("aria-checked", String(Boolean(prefs.planner)));
          close();
        });
        pop.prepend(modeRow);
      }
      modeRow.querySelector(".mode-switch").setAttribute("aria-checked", String(Boolean(prefs.planner)));
      // Без группы звать некого, аудиторий и очередей нет.
      for (const item of pop.querySelectorAll("[data-menu]")) {
        const groupOnly = ["invite", "rooms", "queues", "poll", "absences", "exams", "meet", "semester", "courses"].includes(item.dataset.menu);
        if (groupOnly) item.classList.toggle("menu-off", Boolean(prefs.planner));
      }
      moveMenu(pop,els.menu,true);
    } else close();
  });
  pop.addEventListener("click", (event) => {
    const item = event.target.closest("[data-menu]");
    if (!item) return;
    haptic("select");
    hide();
    if (item.dataset.menu === "invite") inviteGroup(item);
    if (item.dataset.menu === "preview") return toggleClassPreview();
    if (item.dataset.menu === "ref") openRefFresh();
    if (item.dataset.menu === "rooms") showFree();
    if (item.dataset.menu === "queues") openTab("queues");
    if (item.dataset.menu === "courses") {
      showPicker();
      openSettingsPage("courses");
    }
    if (item.dataset.menu === "calendar") openCalendar();
    if (item.dataset.menu === "exams") openExams();
    if (item.dataset.menu === "settings") showPicker();
    if (item.dataset.menu === "absences") openAbsences();
    if (item.dataset.menu === "semester") openSemester();
  });
  if (!pop.querySelector('[data-menu="exams"]')) {
    const item = el("button");
    item.type = "button";
    item.dataset.menu = "exams";
    item.append(el("span", "", "🎓"), el("span", "", t("Сессия")));
    const semester = pop.querySelector('[data-menu="semester"]') || pop.querySelector('[data-menu="settings"]');
    if (semester) semester.before(item);
    else pop.append(item);
  }
  // Пункт календаря добавляем сами: в закэшированной старой разметке его нет.
  if (!pop.querySelector('[data-menu="calendar"]')) {
    const item = el("button");
    item.type = "button";
    item.dataset.menu = "calendar";
    item.append(el("span", "", "📅"), el("span", "", PC_WIDE?.matches ? t("В мой календарь") : t("В календарь телефона")));
    const rooms = pop.querySelector('[data-menu="rooms"]');
    if (rooms) rooms.before(item);
    else pop.append(item);
  }
  // Пункт добавляем сами: в закэшированной старой разметке его нет.
  if (!pop.querySelector('[data-menu="semester"]')) {
    const item = el("button");
    item.type = "button";
    item.dataset.menu = "semester";
    item.append(el("span", "", "📊"), el("span", "", t("Мой семестр")));
    const settings = pop.querySelector('[data-menu="settings"]');
    if (settings) settings.before(item);
    else pop.append(item);
  }
  // Строка отсчёта под датой — тоже вход в статистику семестра.
  els.freedom?.addEventListener("click", () => {
    haptic("light");
    openSemester();
  });
  // Пока меню открыто, всё позади него не отвечает: касание мимо меню только
  // закрывает его и дальше не идёт — не открывает пару, не листает день,
  // не прокручивает страницу. Ловим на самом раннем этапе (capture).
  // «Ещё» в левом меню (компьютер) — сама переключает меню, её нажатие не глушим.
  const outside = (event) =>
    !pop.hidden && !pop.inert && !pop.contains(event.target) && !els.menu.contains(event.target) && !event.target.closest?.(".web-settings:not(.web-forum)");
  const swallow = (event) => {
    if (!outside(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    // Касание глушим целиком — значит, и «клика» после него не будет:
    // закрываем меню сами, когда палец поднят.
    if (event.type === "touchend" || event.type === "mouseup") close();
  };
  for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend", "dblclick"]) {
    document.addEventListener(type, swallow, { capture: true, passive: false });
  }
  document.addEventListener("touchmove", (event) => {
    if (!pop.hidden && !pop.inert && !pop.contains(event.target)) event.preventDefault();
  }, { capture: true, passive: false });
  document.addEventListener("wheel", (event) => {
    if (!pop.hidden && !pop.inert && !pop.contains(event.target)) event.preventDefault();
  }, { capture: true, passive: false });
  document.addEventListener("click", (event) => {
    if (!outside(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    close();
  }, true);
}

/**
 * Смена содержимого как перелистывание страницы: старое уезжает в одну
 * сторону, новое въезжает с другой, вплотную. Раньше список стирался и
 * карточки проявлялись заново — на глаз это читалось как моргание.
 *
 * fromShift — где был палец: если день тянули свайпом, страница
 * продолжает движение с того места, а не прыгает в начало.
 */
function slideSwap(container, direction, render, fromShift = 0) {
  const parent = container.parentElement;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  // Прошлый переход ещё не доиграл — снимаем его, иначе два призрака
  // наложатся и картинка задёргается при быстром листании.
  for (const old of parent?.querySelectorAll(":scope > .slide-ghost") || []) old.remove();
  for (const running of container.getAnimations()) running.cancel();
  if (!direction || !parent || reduce) {
    container.classList.add("no-cascade");
    render();
    return;
  }

  const width = container.offsetWidth || document.documentElement.clientWidth;
  const height = container.offsetHeight;
  // Старую страницу не перерисовываем, а переносим как есть в «призрака»
  // поверх того же места.
  const ghost = el("div", "slide-ghost");
  ghost.style.left = `${container.offsetLeft}px`;
  ghost.style.top = `${container.offsetTop}px`;
  ghost.style.width = `${width}px`;
  ghost.style.transform = `translateX(${fromShift}px)`;
  ghost.append(...container.childNodes);
  parent.append(ghost);

  // Высоту держим, пока идёт переход: иначе короткий день резко поднимет
  // низ страницы, прокрутка прыгнет — это и читалось как рывок.
  container.style.minHeight = `${height}px`;
  container.classList.add("no-cascade");
  render();

  // Новая страница стоит невидимой на старте, пока браузер не отрисовал её.
  // Анимацию запускаем через кадр: сборка дня тяжёлая, и если стартовать в
  // тот же кадр, первые кадры движения теряются — отсюда и рваность.
  const step = Math.min(72, width * 0.18);
  container.style.opacity = "0";
  container.style.transform = `translateX(${direction * step}px)`;

  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      container.style.opacity = "";
      container.style.transform = "";
      // «Проявление через»: старая страница быстро гаснет, чуть уходя в
      // сторону движения, новая плавно наплывает следом. Перекрытие короткое,
      // поэтому ни двух страниц разом, ни пустого экрана.
      ghost
        .animate(
          [
            { transform: `translateX(${fromShift}px)`, opacity: 1 },
            { transform: `translateX(${fromShift - direction * step}px)`, opacity: 0 },
          ],
          { duration: 130, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" }
        )
        .finished.catch(() => {})
        .finally(() => ghost.remove());
      container
        .animate(
          [
            { transform: `translateX(${direction * step}px)`, opacity: 0 },
            { transform: "translateX(0)", opacity: 1 },
          ],
          // Календарь: сетки недель плотные, наложение двух читалось как
          // мигание — новая неделя появляется, когда старая уже ушла.
          { duration: 280, delay: container.closest("#week") ? 130 : 70, easing: "cubic-bezier(0.2, 0.9, 0.3, 1)", fill: "backwards" }
        )
        .finished.catch(() => {})
        .finally(() => (container.style.minHeight = ""));
    })
  );
}

// Куда «уезжает» новый день при появлении: -1 — пришли справа, 1 — слева.
let enterFrom = 0;

/** Переход на соседний день: карточки въезжают с той стороны, куда листали. */
function goToDay(direction) {
  const next = dayIndex() + direction;
  if (next < -WEEKS_BACK * DAYS.length || next >= (DAYS.length * drumWeeks)) return false;
  setDayIndex(next);
  enterFrom = direction;
  pendingLabel = direction;
  haptic("select");
  showSchedule();
  return true;
}

// Компьютер: стрелки ← → листают дни расписания (не когда печатают и не в окнах).
document.addEventListener("keydown", (event) => {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  if (els.schedule?.hidden || event.target.closest?.("input, textarea, select, [contenteditable]")) return;
  if (event.defaultPrevented || sheetOpen() || lessonViewBusy() || document.body.classList.contains("fm-open") || document.body.classList.contains("g2-open")) return;
  if (goToDay(event.key === "ArrowRight" ? 1 : -1)) event.preventDefault();
});

// Когда последний раз листали дни: следом браузер шлёт «нажатие» на пару.
let daySwipedAt = 0;
function initSwipe() {
  // Слушаем документ, а не блок расписания: у body есть отступ, и крайние
  // пиксели экрана блоку не принадлежат — именно туда и приходится
  // касание у края. Заодно решается случай пустого дня, где тянуть не за что.
  const strip = els.lessons;
  let pointer = null;
  let startX = 0;
  let startY = 0;
  let startTarget = null;
  let startedAt = 0;
  let shift = 0;
  let dragging = false;
  let decided = false;

  const release = () => {
    strip.style.transition = "";
    strip.style.transform = "";
    strip.style.opacity = "";
  };

  document.addEventListener("pointerdown", (event) => {
    if (els.schedule.hidden) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    // Полоса дней листается сама по себе, кнопки должны нажиматься.
    // Окно домашки лежит поверх расписания: печать в нём не должна листать дни.
    // Плашка праздника — кликер: тап у её края листал день, как в сторис.
    // Открыто окно — листать дни под ним нельзя, куда бы ни попал палец.
    if (document.body.classList.contains("sheet-open") || document.body.classList.contains("fm-open") || document.body.classList.contains("g2-open")) return;
    if (event.target.closest?.(".days, button, .sheet, .event, [role=button], a, input, textarea, select")) return;
    if (sheetOpen()) return;
    // Развёрнута пара (или ещё закрывается) — дни не листаются.
    if (lessonViewBusy()) return;
    pointer = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    startTarget = event.target;
    startedAt = performance.now();
    shift = 0;
    dragging = false;
    decided = false;
    strip.style.transition = "none";
  });

  document.addEventListener("pointermove", (event) => {
    if (event.pointerId !== pointer) return;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;

    // Пока непонятно, листают или прокручивают, не перехватываем: иначе
    // вертикальная прокрутка расписания сломается.
    if (!decided) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      decided = true;
      dragging = Math.abs(dx) > Math.abs(dy);
    }
    if (!dragging) return;
    daySwipedAt = performance.now();

    // За краем ленты сопротивление растёт, но упора нет — так понятнее,
    // что дальше ничего нет, чем если бы палец просто упёрся в стену.
    const index = dayIndex();
    const atEdge =
      (dx > 0 && index <= -WEEKS_BACK * DAYS.length) || (dx < 0 && index === (DAYS.length * drumWeeks) - 1);
    shift = atEdge ? dx * 0.25 : dx;

    strip.style.transform = `translate3d(${shift.toFixed(1)}px,0,0)`;
    strip.style.opacity = String(1 - Math.min(Math.abs(shift) / 500, 0.35));
  });

  const finish = (event) => {
    if (event.pointerId !== pointer) return;
    pointer = null;
    if (event.type === "pointercancel" || sheetOpen() || lessonViewBusy()) {
      dragging = false;
      release();
      return;
    }

    if (!dragging) {
      // Палец не поехал — это касание. У края экрана листаем, как в сторис.
      const moved =
        Math.abs(event.clientX - startX) > TAP_SLOP ||
        Math.abs(event.clientY - startY) > TAP_SLOP;
      // Смотрим, на чём нажали, а не где отпустили: палец мог сместиться.
      const onControl = startTarget?.closest("summary, a, input, select, .link");
      if (!moved && !onControl) {
        const width = document.documentElement.clientWidth;
        const zone = width * TAP_ZONE;
        if (startX < zone || startX > width - zone) daySwipedAt = performance.now();
        if (startX < zone) goToDay(-1);
        else if (startX > width - zone) goToDay(1);
      }
      release();
      return;
    }
    dragging = false;
    daySwipedAt = performance.now();

    const velocity = Math.abs(shift) / Math.max(1, performance.now() - startedAt);
    const far = Math.abs(shift) > strip.clientWidth * SWIPE_DISTANCE;
    const direction = shift < 0 ? 1 : -1;

    const next = dayIndex() + direction;
    if ((far || velocity > SWIPE_VELOCITY) && next >= -WEEKS_BACK * DAYS.length && next < (DAYS.length * drumWeeks)) {
      release();
      goToDay(direction);
      return;
    }

    // Не дотянули — возвращаем на место.
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return release();
    strip.style.transition =
      "transform 240ms var(--ease-out), opacity 240ms var(--ease-out)";
    strip.style.transform = "translateX(0)";
    strip.style.opacity = "1";
    strip.addEventListener("transitionend", release, { once: true });
  };

  document.addEventListener("pointerup", finish);
  document.addEventListener("pointercancel", finish);
}


/** Минуты с полуночи для строки «09:00». */
function minutes(time) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/**
 * Время пары. Часть занятий идёт не по сетке звонков и несёт своё время —
 * показывать для них звонок было бы враньём.
 */
function timesOf(lesson, bells) {
  if (lesson.start && lesson.end) return lesson;
  if (lesson.start && datedAssessment(lesson)) return { start: lesson.start, end: "" };
  return bells.get(lesson.slot) || null;
}

/**
 * Какая пара идёт по часам телефона и насколько она прошла.
 * Только для сегодняшнего дня — в чужом дне «сейчас» не существует.
 */
function currentLesson(belongs = () => true) {
  if (!data || isoDate(dateOfDay(selectedDay)) !== isoDate(new Date())) return null;

  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;

  // Идём по парам этой группы, а не по звонкам: звонок звенит для всех, но
  // пары в это время может не быть, а у части занятий время своё.
  const bells = new Map(data.bells.map((b) => [b.n, b]));
  for (const lesson of visible) {
    if (!belongs(lesson)) continue;
    const time = timesOf(lesson, bells);
    if (!time || lessonCancel(lesson)) continue;
    const start = minutes(time.start);
    const end = minutes(time.end);
    if (nowMinutes >= start && nowMinutes < end) {
      return {
        slot: lesson.slot,
        elapsed: nowMinutes - start,
        total: end - start,
        left: end - nowMinutes,
      };
    }
  }
  return null;
}

/** «47 мин», «1 ч 5 мин» — сколько осталось до конца пары. */
function humanLeft(value) {
  const left = Math.max(0, Math.round(value));
  if (left < 1) return t("меньше минуты");
  const hours = Math.floor(left / 60);
  const rest = left % 60;
  if (hours && rest) return t("{h} ч {m} мин", { h: hours, m: rest });
  if (hours) return t("{h} ч", { h: hours });
  return t("{m} мин", { m: rest });
}

// Пары показанного дня после фильтров — нужны и для «дальше», и для «сейчас».
let visible = [];

/** Ближайшая пара сегодня, которая ещё не началась. */
/**
 * Та же пара шла номером раньше — значит, это продолжение, а не новая.
 * Отменённая предыдущая не в счёт: после неё пара начинается заново.
 */
function continuesPrevious(lesson) {
  if (lesson.start) return false;
  // Продолжение пропускаем, только пока предыдущая пара того же блока ещё
  // идёт. В перемене внутри блока следующая пара — и есть ближайшая, иначе
  // строка писала бы «Пары закончились» посреди дня.
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const bells = new Map(data.bells.map((b) => [b.n, b]));
  const same = (l, slot) =>
    l.slot === slot &&
    !l.start &&
    l.subject === lesson.subject &&
    l.room === lesson.room &&
    l.teacher === lesson.teacher &&
    (l.subgroup || 0) === (lesson.subgroup || 0) &&
    !lessonCancel(l);

  // Идём назад по цепочке одинаковых пар: 6-я — продолжение, если идёт 4-я,
  // а 5-я ещё впереди. Закончившаяся пара рвёт цепочку: значит, сейчас
  // перемена, и ближайшая пара — настоящая «следующая».
  for (let slot = lesson.slot - 1; slot >= 1; slot--) {
    const prev = visible.find((l) => same(l, slot));
    if (!prev) return false;
    const time = timesOf(prev, bells);
    if (!time) return false;
    if (nowMinutes >= minutes(time.end)) return false;
    if (nowMinutes >= minutes(time.start)) return true;
  }
  return false;
}

/** Когда кончаются сегодняшние пары — самое позднее окончание неотменённой. */
function lastEndToday() {
  const bells = new Map(data.bells.map((b) => [b.n, b]));
  let last = null;
  let lastStartWithoutEnd = "";
  for (const lesson of visible) {
    const time = timesOf(lesson, bells);
    if (!time || lessonCancel(lesson)) continue;
    if (!time.end) {
      if (time.start > lastStartWithoutEnd) lastStartWithoutEnd = time.start;
    } else if (!last || minutes(time.end) > minutes(last)) last = time.end;
  }
  return last && last > lastStartWithoutEnd ? last : null;
}

function nextLesson() {
  if (isoDate(dateOfDay(selectedDay)) !== isoDate(new Date())) return null;

  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const bells = new Map(data.bells.map((b) => [b.n, b]));

  let best = null;
  for (const lesson of visible) {
    const time = timesOf(lesson, bells);
    if (!time || lessonCancel(lesson)) continue;
    const start = minutes(time.start);
    if (start <= nowMinutes) continue;
    // Продолжение той же склеенной карточки («1–6 пара») — не «следующая пара».
    if (continuesPrevious(lesson)) continue;
    if (!best || start < best.start) best = { lesson, start };
  }
  return best && { ...best, left: best.start - nowMinutes };
}

/** Строка «дальше» под днями: что и через сколько. */
function refreshNext() {
  const today = isoDate(dateOfDay(selectedDay)) === isoDate(new Date());
  if (!today || !visible.length) {
    els.next.hidden = true;
    return;
  }

  els.next.hidden = false;
  if (visible.every((lesson) => lessonCancel(lesson))) {
    els.next.textContent = t("Все пары на сегодня отменены");
    return;
  }

  const upcoming = nextLesson();

  if (!upcoming) {
    if (!currentLesson()) {
      // Экзамен без окончания нельзя считать завершённым по его началу.
      const bells = new Map(data.bells.map((b) => [b.n, b]));
      if (visible.some((l) => datedAssessment(l) && !lessonCancel(l) && !timesOf(l, bells)?.end)) {
        els.next.hidden = true;
        return;
      }
      els.next.textContent = t("Пары закончились");
      return;
    }
    // Новых пар нет, но идущий блок ещё не кончился («1–6 пара»): это не
    // «последняя пара», а пары до такого-то времени.
    const now = new Date();
    const end = lastEndToday();
    const current = currentLesson();
    const blockContinues = end && minutes(end) > now.getHours() * 60 + now.getMinutes() + current.left;
    els.next.textContent = blockContinues
      ? t("Пары до {time}", { time: end })
      : t("Это последняя пара");
    return;
  }

  const where = upcoming.lesson.room ? `, ${roomLabel(upcoming.lesson.room)}` : "";
  els.next.replaceChildren(
    el("span", "next-when", t("через {time}", { time: humanLeft(upcoming.left) })),
    el("span", null, `${tr(upcoming.lesson.subject)}${where}`)
  );
}

/**
 * Подсвечивает идущую пару. Работает поверх готовых карточек, а не через
 * перерисовку: иначе список заново проигрывал бы появление каждую минуту.
 */
/** Линия между началом и концом пары: сколько уже прошло. */
function refreshLines() {
  const today = isoDate(dateOfDay(selectedDay)) === isoDate(new Date());
  const clock = new Date();
  const now = clock.getHours() * 60 + clock.getMinutes() + clock.getSeconds() / 60;
  for (const card of els.lessons.querySelectorAll(".card")) {
    const fill = card.querySelector(".card-line-fill");
    if (!fill) continue;
    const start = card.dataset.start && minutes(card.dataset.start);
    const end = card.dataset.end && minutes(card.dataset.end);
    let part = 0;
    if (today && start != null && end > start && !card.classList.contains("card--cancelled")) {
      part = Math.min(1, Math.max(0, (now - start) / (end - start)));
    }
    // Высотой, а не масштабом: на конце заливки стоит точка, и масштаб
    // сплющил бы её вместе с полосой.
    fill.style.height = `${(part * 100).toFixed(2)}%`;
    card.classList.toggle("card--past", today && part >= 1);
    card.classList.toggle("card--running", today && part > 0 && part < 1);
  }
  // Все пары сегодня позади — «на сегодня всё» превращается в закат.
  const cards = [...els.lessons.querySelectorAll(".card[data-start]")];
  const over = today && cards.length > 0 && cards.every((card) => card.classList.contains("card--past") || card.classList.contains("card--cancelled"));
  els.lessons.classList.toggle("day-over", over);
  const title = els.lessons.querySelector(".dayend-title");
  if (title) {
    if (!title.dataset.idle) title.dataset.idle = title.textContent;
    title.textContent = over ? t("Пары закончились — хорошего вечера") : title.dataset.idle;
  }
  if (over && !els.lessons.querySelector(".dayend-sun")) {
    els.lessons.querySelector(".dayend-mark")?.append(el("span", "dayend-sun"));
  }
}

function refreshNow() {
  refreshLines();
  if (skyLayer) {
    document.body.dataset.daypart = daypart();
    placeSky();
  }
  const today = isoDate(dateOfDay(selectedDay)) === isoDate(new Date());
  const clockNow = new Date();
  const nowMinutes = clockNow.getHours() * 60 + clockNow.getMinutes() + clockNow.getSeconds() / 60;

  // Перемена или обед между карточками, которые идут прямо сейчас: строка
  // оживает — точка пульсирует, линии заполняются по ходу перемены.
  for (const gap of els.lessons.querySelectorAll(".gap")) {
    const from = gap.dataset.from ? minutes(gap.dataset.from) : null;
    const to = gap.dataset.to ? minutes(gap.dataset.to) : null;
    const inside = today && from != null && nowMinutes >= from && nowMinutes < to;
    const text = gap.querySelector(".gap-text");
    if (text && !text.dataset.idle) text.dataset.idle = text.textContent;
    gap.classList.toggle("gap--now", inside);
    if (!inside) {
      if (text) text.textContent = text.dataset.idle;
      gap.style.removeProperty("--gap-done");
      continue;
    }
    const left = Math.max(1, Math.ceil(to - nowMinutes));
    const long = gap.classList.contains("gap--long");
    text.textContent = t(long ? "☕ обед · ещё {n} мин" : "идёт перемена · ещё {n} мин", { n: left });
    gap.style.setProperty("--gap-done", String(Math.min(1, (nowMinutes - from) / (to - from))));
  }

  // Окно, которое идёт сейчас: дышит, как текущая пара, заполняется по ходу
  // и показывает, сколько осталось до следующей пары.
  for (const win of els.lessons.querySelectorAll(".window")) {
    const from = win.dataset.from ? minutes(win.dataset.from) : null;
    const to = win.dataset.to ? minutes(win.dataset.to) : null;
    const inside = today && from != null && nowMinutes >= from && nowMinutes < to;
    const label = win.querySelector(".window-label");
    win.classList.toggle("window--now", inside);
    if (!inside) {
      if (label) label.textContent = t("ОКНО");
      win.style.removeProperty("--win-done");
      continue;
    }
    const left = Math.max(1, Math.ceil(to - nowMinutes));
    if (label) label.textContent = t("окно · ещё {n} мин", { n: left });
    win.style.setProperty("--win-done", String(Math.min(1, (nowMinutes - from) / (to - from))));
  }

  for (const card of els.lessons.querySelectorAll(".card")) {
    // Идёт ли пара именно этой карточки — по её собственному времени. Номер
    // пары у всей группы общий, а время бывает своё: русский 12:15–14:45 идёт
    // в большую перемену, когда 3 пара военки ещё не началась.
    const slots = cardSlots(card);
    const current = currentLesson(
      (lesson) => lesson.subject === card.dataset.subject && slots.includes(lesson.slot)
    );
    let isNow = Boolean(current);

    // Внутри склеенной карточки: какая из пар идёт, или сейчас перемена.
    let pause = null;
    for (const row of card.querySelectorAll(".segment")) {
      row.classList.toggle("segment--now", Boolean(isNow && Number(row.dataset.slot) === current.slot));
    }
    for (const row of card.querySelectorAll(".segment-break")) {
      const inside =
        today &&
        !card.classList.contains("card--cancelled") &&
        nowMinutes >= minutes(row.dataset.from) &&
        nowMinutes < minutes(row.dataset.to);
      row.classList.toggle("segment-break--now", inside);
      if (inside) pause = row;
    }
    if (pause) isNow = true;
    card.classList.toggle("card--now", Boolean(isNow));

    let badge = card.querySelector(".now");
    if (!isNow) {
      badge?.remove();
      continue;
    }

    if (pause) {
      if (!badge) {
        badge = el("div", "now");
        badge.append(el("span", "now-dot"), el("span", "now-label"), el("span", "now-left"));
        (card.querySelector(".card-body") || card).append(badge);
      }
      badge.querySelector(".now-label").textContent = t("идёт перемена");
      badge.querySelector(".now-left").textContent = t("до {time}", { time: pause.dataset.to });
      continue;
    }

    if (!badge) {
      badge = el("div", "now");
      badge.append(
        el("span", "now-dot"),
        el("span", "now-label"),
        el("span", "now-left")
      );
      // Именно в тело карточки: сама карточка — горизонтальный ряд, и
      // строка, добавленная в неё, встала бы третьей колонкой рядом с
      // плашкой аудитории.
      (card.querySelector(".card-body") || card).append(badge);
    }
    badge.querySelector(".now-label").textContent = t("идёт сейчас");
    // Коротко: длинное «осталось меньше минуты» налезало на номер пары.
    badge.querySelector(".now-left").textContent = current.left < 1 ? t("ещё <1 мин") : t("ещё {time}", { time: humanLeft(current.left) });
    setNowRing(badge, current.total ? current.elapsed / current.total : 0);
  }
  renderRibbon();
  renderNowCard();
}

/**
 * Строка перемены между двумя карточками. Нет смысла рисовать её, если
 * пары идут в одно время (разные предметы параллельно) или время неизвестно.
 */
function breakBetween(prev, next) {
  const end = prev.dataset.end;
  const start = next.dataset.start;
  if (!end || !start) return null;
  const gap = minutes(start) - minutes(end);
  if (gap <= 0) return null;
  const long = gap >= LONG_BREAK;
  const node = el("div", long ? "gap gap--long" : "gap");
  // Время перемены — чтобы оживить строку, когда перемена идёт сейчас.
  node.dataset.from = end;
  node.dataset.to = start;
  node.append(
    el("span", "gap-line"),
    el("span", "gap-dot"),
    el("span", "gap-text", t(long ? "обед · {n} мин" : "перемена · {n} мин", { n: gap })),
    el("span", "gap-line")
  );
  if (long) addPlanButton(node, end, start);
  return node;
}

function addPlanButton(node, from, to) {
  if (!from || !to || !(minutes(to) > minutes(from))) return;
  const date = dateOfDay(selectedDay);
  if (ownEventsOn(date).some(e => minutes(e.start) < minutes(to) && minutes(e.end) > minutes(from))) return;
  const label = dashboardCopy("Запланировать дело", "Plan an activity", "添加日程", "일정 추가");
  const add = el("button", "interval-add", "+");
  add.type = "button";
  add.title = label;
  add.setAttribute("aria-label", label + " · " + from + "–" + to);
  add.addEventListener("click", e => {
    e.stopPropagation();
    haptic("light");
    openOwn(null, date, [from,to]);
  });
  if (node.lastElementChild?.classList.contains("gap-line")) node.lastElementChild.before(add);
  else node.append(add);
}

function renderWindow(slot, bell) {
  const node = el("div", "window");
  node.append(el("span", "window-slot", t("{n} пара", { n: slot })));
  node.append(el("span", "window-label", t("ОКНО")));
  if (bell) {
    node.append(el("span", "window-time", `${bell.start} – ${bell.end}`));
    // Время окна — чтобы оживить его, когда оно идёт сейчас.
    node.dataset.from = bell.start;
    node.dataset.to = bell.end;
    addPlanButton(node, bell.start, bell.end);
  }
  return node;
}

// «дистант» и «вирт» — не аудитории, приписывать к ним «ауд.» незачем.
const REMOTE_ROOMS = ["дистант", "дистанционно", "онлайн", "вирт"];

function roomLabel(room) {
  if (!room) return "";
  if (REMOTE_ROOMS.includes(room.toLowerCase())) return t(room);
  // «В.каф.», «с/база» — не номера: в переводе это слова, «ауд.» к ним не пишем.
  const named = t(room);
  return named !== room ? named : t("ауд. {room}", { room });
}

function describe(lesson) {
  return [t(lesson.type), teacherTitle(lesson.teacher), roomLabel(lesson.room)]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Строка под названием. Аудиторию сюда не пишем, когда она вынесена в
 * отдельную плашку справа — иначе она стояла бы дважды.
 */
/** «доц. Арсанова Т.Е.» → «доц. Арсанова Татьяна Евгеньевна», если имя известно. */
function fullTeacherLine(field) {
  if (!field || !TEACHER_NAMES) return field;
  return String(field)
    .split(/,\s*/)
    .map((part) => {
      const person = teachersOf(part)[0];
      const full = person && teacherFull(person.key);
      if (!full) return part;
      const at = part.search(/[А-ЯЁ]/);
      return at < 0 ? part : part.slice(0, at) + full;
    })
    .join(", ");
}

function metaLine(lesson, prefix = "", withRoom = true) {
  const line = el("div", "meta");
  const before = [prefix, t(lesson.type), teacherTitle(lesson.teacher)].filter(Boolean).join(" · ");
  if (before) line.append(document.createTextNode(before));

  const room = withRoom ? roomLabel(lesson.room) : "";
  if (room) {
    if (before) line.append(document.createTextNode(" · "));
    line.append(el("span", "room", room));
  }
  return line;
}

/**
 * Аудитория отдельной плашкой справа. Когда бегут на пару, глазами ищут
 * именно её, а в общей серой строке она терялась. Вынесенная вправо, она
 * ещё и читается колонкой при пролистывании дня.
 */
function roomBadge(room) {
  const badge = el("div", "room-badge");
  const named = t(room);
  if (REMOTE_ROOMS.includes(room.toLowerCase()) || named !== room) {
    badge.classList.add("room-badge--remote");
    badge.textContent = named;
  } else {
    if (room.length <= 5) {
      badge.classList.add("room-watermark");
      badge.dataset.length = String(room.length);
    }
    badge.append(el("span", "room-badge-label", t("ауд.")), el("span", null, room));
  }
  // Длинные имена вроде «П6 1 ГУМ» набираем мельче, чтобы плашка не росла.
  if (named.length > 5) badge.classList.add("room-badge--long");
  return badge;
}

// Большая перемена — обеденная: её стоит выделить, по ней планируют день.
const LONG_BREAK = 30;

/** Пары склеенной карточки и перемены между ними. */
function renderSegments(slots, bells) {
  const list = el("div", "segments");
  slots.forEach((slot, i) => {
    const bell = bells.get(slot);
    if (!bell) return;
    if (i > 0) {
      const prev = bells.get(slots[i - 1]);
      const gap = prev ? minutes(bell.start) - minutes(prev.end) : 0;
      if (gap > 0) {
        const pause = el("div", gap >= LONG_BREAK ? "segment-break segment-break--long" : "segment-break");
        pause.dataset.from = prev.end;
        pause.dataset.to = bell.start;
        pause.append(
          el(
            "span",
            null,
            gap >= LONG_BREAK
              ? t("большая перемена · {m} мин", { m: gap })
              : t("перемена · {m} мин", { m: gap })
          )
        );
        list.append(pause);
      }
    }
    const row = el("div", "segment");
    row.dataset.slot = slot;
    row.append(
      el("span", "segment-slot", t("{n} пара", { n: slot })),
      el("span", "segment-time", `${bell.start} – ${bell.end}`)
    );
    list.append(row);
  });
  return list;
}

/** «2 подгруппы», «5 подгрупп» — по-русски склоняем, у переводов своё. */
function subgroupsLabel(n) {
  if (LANG !== "ru") return t("{n} подгрупп — показать", { n });
  const tens = n % 100;
  const ones = n % 10;
  const word = tens >= 11 && tens <= 14 ? "подгрупп" : ones === 1 ? "подгруппа" : ones >= 2 && ones <= 4 ? "подгруппы" : "подгрупп";
  return `${n} ${word} — показать`;
}

// Пары в стилистике «Локомотива» — по просьбе 3 курса ФГП.
const LOKO_SUBJECTS = new Set(["Деловой протокол и этикет"]);

// Что за пара «МИР», по преподавателю. Со слов студента ФИЯР: у французского
// Бунтман ведёт литературу, Ратникова — историю. Остальных дописываем по мере
// того, как студенты подтверждают (испанский, китайский, итальянский, немецкий).
const MIR_BY_TEACHER = {
  "msu-ffl": {
    "Бунтман Н.В.": "литература",
    "Ратникова Е.И.": "история",
    // Испанский — со слов того же студента: одна пара история, другая культура.
    "Коваленко А.С.": "история",
    "Кузьмина Е.В.": "культура",
  },
};

/**
 * Настоящее название пары второго языка (ФИЯР). В расписании все они —
 * «2-ой Французский язык», а на деле это разные предметы: «МИР» (у каждого
 * языка свой: литература, история…) и практика речи. Студенты просили видеть
 * в названии, что именно идёт, и считать их отдельно в итогах семестра.
 * Исходное название не меняем — по нему работает выбор языка и подгруппы.
 */
const MIR_WORLDS = {
  Французский: "Мир Франции",
  Испанский: "Мир Испании",
  Итальянский: "Мир Италии",
  Немецкий: "Мир Германии",
  Китайский: "Мир Китая",
  Английский: "Мир англоязычных стран",
};

function shownSubject(lesson) {
  if (lesson.languageTitle) return lesson.languageTitle;
  const lang = /^2-ой (\S+) язык$/.exec(lesson.subject || "");
  if (!lang) return lesson.subject;
  if (lesson.note === "МИР") {
    const byTeacher = MIR_BY_TEACHER[tenantId()] || {};
    const hit = Object.keys(byTeacher).find((name) => String(lesson.teacher || "").includes(name));
    // «МИР» — не языковая пара, а свой предмет: «Мир Франции: литература».
    const world = MIR_WORLDS[lang[1]] || `Мир языка (${lang[1].toLowerCase()})`;
    return hit ? `${world}: ${byTeacher[hit]}` : world;
  }
  if (lesson.note === "теория и практика речевого общения") return `${lang[1]} язык: практика речи`;
  return lesson.subject;
}

// Пометки, которые на деле — вид пары (ФИЯР): показываем меткой, а не серой строкой.
const NOTE_KINDS = {
  "МИР": "Мир языка",
  "теория и практика речевого общения": "Практика речи",
};

function renderCard(entries, bells, slots = [entries[0].slot]) {
  const first = entries[0];
  const bell = timesOf(first, bells);
  const lastBell = bells.get(slots[slots.length - 1]);
  const assessment = datedAssessment(first);

  // Дисциплины по выбору и межфакультетские курсы выделены цветом: их
  // посещают не все, и в общем списке их надо отличать с одного взгляда.
  let kind = "";
  if (LOKO_SUBJECTS.has(first.subject) && tenantId() === DEFAULT_TENANT) kind = " card--loko";
  else if (isMfkLesson(first.subject)) kind = " card--mfk";
  else if (first.elective === ELECTIVE) kind = " card--elective";
  else if (first.elective) kind = " card--optional";
  const card = el("article", `card${kind}`);
  if (assessment && assessment !== t("Консультация")) card.classList.add("card--assessment");
  if (assessment && entries.length === 1) card.dataset.sessionTarget = first.sessionTarget || sessionTargetKey(first);
  if (first.slot != null) card.dataset.slot = first.slot;
  card.dataset.slots = slots.join(",");
  card.dataset.subject = first.subject;
  card.dataset.absSubject = shownSubject(first);
  paintSubject(card);
  card.dataset.subgroups = [...new Set(entries.map((e) => e.subgroup).filter(Boolean))].join(",");
  card.dataset.teachers = entries.map((e) => e.teacher || "").join(" | ");
  card.dataset.type = first.type || "";

  const head = el("div", "time");
  const range = slots.length > 1;
  if (assessment || first.slot) head.append(
    el(
      "span",
      "slot",
      assessment || (range
        ? t("{from}–{to} пара", { from: slots[0], to: slots[slots.length - 1] })
        : t("{n} пара", { n: first.slot }))
    )
  );
  // Время — отдельной колонкой слева, как в таймлайне: начало крупно,
  // конец под ним. Так день читается сверху вниз по часам.
  // Колонка слева: начало наверху, конец внизу, между ними линия — она же
  // полоса прогресса, пока пара идёт.
  const when = el("div", "card-when");
  if (bell) {
    const end = range && lastBell ? lastBell.end : bell.end;
    const line = el("span", "card-line");
    line.append(el("span", "card-line-fill"));
    when.append(el("span", "card-start", bell.start));
    if (end) when.append(line, el("span", "card-end", end));
    card.dataset.start = bell.start;
    card.dataset.end = end;
  } else if (assessment) {
    when.append(el("span", "card-start", "?"));
  }
  if (isMfkLesson(first.subject)) head.append(el("span", "tag", t("МФК")));
  else if (first.elective) head.append(el("span", "tag", t(first.elective)));
  // «2-ой Французский язык» бывает разной парой: практика речи или курс «МИР».
  // В расписании ФИЯР это различает только пометка, и под одинаковым названием
  // пары путали. Выносим её цветной меткой рядом с номером пары.
  // Вид пары уже в названии (shownSubject) — метку не дублируем.
  let kindTag = shownSubject(first) !== first.subject ? "" : NOTE_KINDS[first.note];
  // «МИР» у каждого языка свой («культура и история»): по преподавателю видно, что именно.
  if (kindTag && first.note === "МИР") {
    const byTeacher = MIR_BY_TEACHER[tenantId()] || {};
    const hit = Object.keys(byTeacher).find((name) => String(first.teacher || "").includes(name));
    if (hit) kindTag = `Мир: ${byTeacher[hit]}`;
  }
  if (kindTag) head.append(el("span", "tag tag--kind", t(kindTag)));
  // Аудитория выносится вправо отдельной плашкой — но только когда она одна
  // на всю карточку. У подгрупп аудитории разные, и в списке они остаются.
  const single = entries.length === 1;
  const body = el("div", "card-body");
  body.append(head, el("div", "subject", withFlag(shownSubject(first))));

  if (single) {
    // В карточке — полное имя преподавателя, если оно известно: «доц.
    // Арсанова Татьяна Евгеньевна» говорит больше, чем инициалы.
    body.append(metaLine({ ...first, type: first.sessionProject && !first.sessionFinal ? "Проект" : assessment ? "" : first.type, teacher: fullTeacherLine(first.teacher) }, "", false));
  } else {
    const details = el("details", "subgroups");
    details.append(el("summary", null, subgroupsLabel(entries.length)));
    for (const entry of entries) {
      const row = metaLine(entry, entry.subgroup ? t("гр. {n}", { n: entry.subgroup }) : "");
      if (assessment) row.dataset.sessionTarget = entry.sessionTarget || sessionTargetKey(entry);
      details.append(row);
    }
    body.append(details);
  }

  // Склеенная карточка: пары по отдельности и перемены между ними. Без этого
  // «1–6 пара · 09:00–19:40» выглядело бы как одно занятие на десять часов.
  if (range) {
    card.classList.add("card--range");
    body.append(renderSegments(slots, bells));
  }

  const notes = [...new Set(entries.map((e) => e.note).filter((n) => n && !NOTE_KINDS[n]))];
  if (notes.length) body.append(el("div", "note", notes.map(trNote).join("; ")));

  // Занятие на удалёнке — ссылка на встречу прямо в карточке.
  const link = entries.find((e) => e.link)?.link;
  if (link) {
    const button = el("button", "link", t("Подключиться"));
    button.type = "button";
    button.addEventListener("click", () => {
      if (tg?.openLink) tg.openLink(link);
      else window.open(link, "_blank", "noopener");
    });
    body.append(button);
  }

  card.append(when, body);
  // Аудитория — маленькой плашкой в правом нижнем углу, на одной линии со
  // временем конца пары: низ карточки читается как «до скольких и где».
  if (single && first.room) {
    card.classList.add("card--room");
    const badge = roomBadge(first.room);
    // Нажатие на аудиторию — где это на карте.
    if (!badge.classList.contains("room-badge--remote")) {
      badge.setAttribute("role", "button");
      badge.addEventListener("click", (event) => {
        event.stopPropagation();
        haptic("light");
        openRoomMap(first.room);
      });
    }
    card.append(badge);
  }
  return card;
}

/* ---------- Обновление версии ---------- */

// Ярлык на экране айфона iOS не перезагружает: при возврате показывает
// страницу из памяти, и студент сидит на старой версии, пока не выгрузит
// приложение. Поэтому сверяем дату index.html на сервере с датой той
// страницы, что загружена сейчас, и перезагружаемся сами. Запрос идёт к
// GitHub Pages — нагрузки на бота нет.
const UPDATE_CHECK_INTERVAL = 5 * 60_000;
const RELOADED_KEY = "schedule.reloadedFor";
const CODE_DATE_KEY = "schedule.codeDate";
let lastUpdateCheck = 0;

async function serverPageDate(path = location.pathname) {
  try {
    const res = await fetch(path, { method: "HEAD", cache: "no-store", signal: requestTimeout(4500) });
    const header = res.ok && res.headers.get("last-modified");
    return header ? Date.parse(header) : null;
  } catch {
    return null;
  }
}

async function checkForUpdate(startup = false) {
  // Вне сайта (локальный файл) и чаще раза в пять минут не проверяем.
  if (!location.protocol.startsWith("http")) return;
  const now = Date.now();
  if (now - lastUpdateCheck < UPDATE_CHECK_INTERVAL) return;
  lastUpdateCheck = now;

  // Код и стили обновляются чаще разметки: index.html мог не меняться, а
  // app.js — уже новый. Дата кода с прошлой проверки лежит в памяти, и по ней
  // же index.html ставит метку в адрес файлов: сменилась — качаем заново.
  const [page, code, css] = await Promise.all([serverPageDate(), serverPageDate("app.js"), serverPageDate("style.css")]);
  const codeDate = Math.max(code || 0, css || 0);
  let knownCode = 0;
  try {
    knownCode = Number(localStorage.getItem(CODE_DATE_KEY)) || 0;
    if (codeDate && !knownCode) localStorage.setItem(CODE_DATE_KEY, String(codeDate));
  } catch {}
  // Never navigate away while the first screen is mounting. The next
  // launch uses the new cache key, while resume can still refresh a stale tab.
  if (startup) {
    try {
      if (codeDate && codeDate > knownCode) localStorage.setItem(CODE_DATE_KEY, String(codeDate));
    } catch {}
    return;
  }
  const codeNewer = Boolean(codeDate && knownCode && codeDate > knownCode + 2000);
  // Дата загруженной страницы. Без заголовка браузер ставит «сейчас» —
  // тогда сервер окажется старше, и мы ничего не сделаем: безопасно.
  const loaded = Date.parse(document.lastModified);
  const pageNewer = Boolean(page && loaded && page > loaded + 2000);
  if (!pageNewer && !codeNewer) return;
  const server = Math.max(page || 0, codeDate);

  // Если после перезагрузки кэш опять отдал старое, второй раз не пробуем:
  // иначе страница перезагружалась бы бесконечно.
  try {
    if (sessionStorage.getItem(RELOADED_KEY) === String(server)) return;
    sessionStorage.setItem(RELOADED_KEY, String(server));
  } catch {
    return;
  }
  // Не перезагружаем посреди ввода домашки или настроек — проверим позже.
  if (sheetOpen() || !els.picker.hidden) {
    lastUpdateCheck = 0;
    try {
      sessionStorage.removeItem(RELOADED_KEY);
    } catch {}
    return;
  }
  try {
    if (codeDate) localStorage.setItem(CODE_DATE_KEY, String(codeDate));
  } catch {}
  // Свежая страница мимо кэша: метка в адресе, как у app.js и style.css.
  const url = new URL(location.href);
  url.searchParams.set("v", String(server));
  location.replace(url);
}

/* ---------- Приветствие на заставке ---------- */

// Над датой — пара тёплых слов по времени суток.
// Владелец может написать человеку или группе своё (/hello у бота): оно
// приходит вместе с объявлениями и запоминается, чтобы в следующий раз
// появиться с первого кадра, не дожидаясь сети.
const HELLO_KEY = "schedule.hello";
const HELLO_WISHES = [
  "Пусть пары пролетят незаметно",
  "Лёгкого дня и добрых преподавателей",
  "Пусть сегодня всё получится",
  "Сил, кофе и хорошего настроения",
  "Пусть спросят то, что вы знаете",
  "Хорошего дня — он будет что надо",
  "Пусть в столовой не будет очереди",
];

// Преподавателю студенческие пожелания не годятся: «добрых преподавателей»
// и «пусть спросят то, что вы знаете» — не про него.
const HELLO_TEACHER = [
  "Пусть аудитория будет внимательной",
  "Лёгких пар и сильных вопросов",
  "Пусть все придут подготовленными",
  "Сил, кофе и хорошего настроения",
  "Пусть проектор заработает с первого раза",
  "Хорошего дня — он будет что надо",
];

/** Режим преподавателя — из сохранённых настроек: приложение их ещё не разобрало. */
function helloTeacher() {
  try {
    return Boolean(JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}")?.teacher);
  } catch {
    return false;
  }
}

function helloName() {
  return String(tg?.initDataUnsafe?.user?.first_name || "").trim().slice(0, 24);
}

function helloLines() {
  const name = helloName();
  let custom = "";
  try {
    custom = localStorage.getItem(HELLO_KEY) || "";
  } catch {
    // Без памяти — обычное приветствие.
  }
  if (custom) {
    // Имени может не быть (открыли вне Telegram) — тогда убираем и осиротевшие
    // запятые: «{имя}, удачи!» становится «Удачи!», а не «, удачи!».
    let filled = custom.replace(/{имя}|{name}/gi, name).replace(/ +([,!.?])/g, "$1");
    if (!name) filled = filled.replace(/^[\s,]+/, "").replace(/,\s*([!.?])/g, "$1");
    filled = filled.trim();
    return { title: filled.charAt(0).toUpperCase() + filled.slice(1), wish: "", custom: true };
  }
  if (isHalloween()) return { title: t("С Хэллоуином!"), wish: "", custom: false };
  const now = new Date();
  const hour = now.getHours();
  const hi = hour >= 5 && hour < 11 ? "Доброе утро" : hour >= 11 && hour < 17 ? "Добрый день" : hour >= 17 && hour < 23 ? "Добрый вечер" : "Доброй ночи";
  // Пожелание своё на каждый день, а не на каждое открытие.
  const wish =
    hour >= 20 || hour < 5
      ? "Отдыхайте — завтра всё успеется"
      : (() => {
          const list = helloTeacher() ? HELLO_TEACHER : HELLO_WISHES;
          return list[(now.getDate() * 5 + now.getMonth()) % list.length];
        })();
  // Без имени: в Telegram там часто ник, а не имя, и «Доброе утро, xX_fox_Xx!»
  // звучит странно. Имя остаётся только в надписи владельца — через {имя}.
  return { title: `${t(hi)}!`, wish: t(wish), custom: false };
}

/** Слова выезжают по одному — надпись как будто произносится. */
function renderHello() {
  const splash = els.splash;
  if (!splash || !splash.isConnected) return;
  let box = splash.querySelector(".splash-hello");
  if (!box) {
    box = el("div", "splash-hello");
    splash.prepend(box);
  }
  // Пожелание на заставке не показываем — сверяем только заголовок: тот же,
  // что уже нарисовала страница, не перерисовываем (слова не мигнут заново).
  const { title, custom, subtitle } = helloLines();
  const key = subtitle ? [title, subtitle].join("\n") : title;
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  box.classList.toggle("splash-hello--custom", custom);
  let index = 0;
  const words = (text, cls) => {
    const line = el("div", cls);
    for (const word of text.split(/\s+/).filter(Boolean)) {
      const span = el("span", "", word);
      span.style.setProperty("--w", index++);
      line.append(span, " ");
    }
    return line;
  };
  // На заставке — только приветствие и дата, без пожелания.
  box.replaceChildren(words(title, "splash-hello-title"));
  if (subtitle) box.append(el("div", "splash-exam-sub", subtitle));
  // Место под «Сегодня N пар» — сразу: когда текст придёт, ничего не сдвинется.
  if (window.matchMedia?.("(min-width: 900px)").matches) box.append(el("div", "splash-hello-wish splash-today", "\u00a0"));
  try {
    pcDaySummary(activeGroup());
  } catch {
    // рано — renderPcAside допишет позже
  }
  if (isHalloween() && !custom) box.prepend(halloweenArt());
}

/** Тыква со свечой и мыши вокруг — рисунок на заставку 31 октября. */
function halloweenArt() {
  const art = el("div", "hw-art");
  art.innerHTML = `<svg viewBox="0 0 160 120" aria-hidden="true">
    <defs><radialGradient id="hw-glow"><stop offset="0" stop-color="#fff3a0"/><stop offset=".5" stop-color="#ffb000"/><stop offset="1" stop-color="#ff5a00" stop-opacity="0"/></radialGradient></defs>
    <g class="hw-bat hw-bat--1"><path d="M0 0q6-8 12 0q4-6 8 0q4-6 8 0q6-8 12 0q-8 2-12 8q-4-4-8 0q-4-4-8 0q-4-6-12-8z" fill="#2a1240"/></g>
    <g class="hw-bat hw-bat--2"><path d="M0 0q6-8 12 0q4-6 8 0q4-6 8 0q6-8 12 0q-8 2-12 8q-4-4-8 0q-4-4-8 0q-4-6-12-8z" fill="#2a1240"/></g>
    <ellipse cx="80" cy="78" rx="44" ry="36" fill="#f07114"/>
    <path d="M44 78q0-30 36-34q36 4 36 34M64 47q-8 14-8 31M96 47q8 14 8 31" fill="none" stroke="#b44b00" stroke-width="2.5"/>
    <path d="M77 46q1-12 9-16" stroke="#3b5e1a" stroke-width="5" stroke-linecap="round" fill="none"/>
    <g class="hw-flame" fill="url(#hw-glow)">
      <path d="M58 70l12 3-9 7z"/><path d="M102 70l-12 3 9 7z"/>
      <path d="M58 90q22 16 44 0l-6 4-5-5-6 6-5-6-5 6-6-6-5 5z"/>
    </g>
  </svg>`;
  return art;
}

/** Надпись от владельца пришла — запоминаем; если заставка ещё на экране, меняем сразу. */
function saveHello(text) {
  try {
    if (text) localStorage.setItem(HELLO_KEY, text);
    else localStorage.removeItem(HELLO_KEY);
  } catch {
    // Не запомнилось — покажем в этот раз, если успеем.
  }
  renderHello();
}

renderHello();

/* ---------- Заставка: день собирается из точек ---------- */

const SPLASH_MIN = 0;

function dayBlocks(group, day, week, details = false) {
  const date = dateOfDay(day, week);
  const bells = new Map(data.bells.map((b) => [b.n, b]));
  let list = ownLessonsForDay(group, day, week);
  list = list.filter((lesson) => !lessonCancelOn(lesson, isoDate(date))).sort((a, b) => a.slot - b.slot);

  const bySlot = new Map();
  for (const lesson of list) {
    if (!bySlot.has(lesson.slot)) bySlot.set(lesson.slot, new Map());
    const buckets = bySlot.get(lesson.slot);
    const kind = datedAssessment(lesson);
    const key = kind ? [lesson.subject, kind, lesson.start, lesson.end].join("|") : lesson.subject;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(lesson);
  }

  // Та же склейка, что у карточек в renderLessons.
  const runs = [];
  const open = new Map();
  for (const slot of [...bySlot.keys()].sort((a, b) => a - b)) {
    for (const [subject, entries] of bySlot.get(slot)) {
      const signature = isLanguage(subject) ? null : lessonSignature(entries);
      const run = open.get(subject);
      if (signature && run && run.signature === signature && run.slots.at(-1) === slot - 1) {
        run.slots.push(slot);
      } else {
        const fresh = { entries, signature, slots: [slot] };
        open.set(subject, fresh);
        runs.push(fresh);
      }
    }
  }

  // Время блока — как на карточке: начало первой пары, конец последней.
  const byStart = new Map();
  for (const run of runs) {
    const time = timesOf(run.entries[0], bells);
    if (!time) continue;
    const last = run.slots.length > 1 ? bells.get(run.slots.at(-1)) : null;
    const block = { start: time.start, end: last ? last.end : time.end };
    if (details) {
      block.lesson = run.entries[0];
      block.room = [...new Set(run.entries.map(l => l.room).filter(Boolean))].join(", ");
    }
    const known = byStart.get(block.start);
    if (!known || (block.end && (!known.end || minutes(block.end) > minutes(known.end)))) byStart.set(block.start, block);
  }
  return [...byStart.values()].sort((a, b) => minutes(a.start) - minutes(b.start));
}

/**
 * Заставка собирает ровно тот день, на котором откроется расписание. Раньше
 * вечером она показывала завтрашний, а под ней открывался сегодняшний — и
 * точек было не столько, сколько пар на экране.
 */
function dashboardCopy(ru, en, zh, ko) {
  return ({ en, zh, ko })[LANG] || ru;
}

function dropSplash() {
  const splash = els.splash;
  if (!splash?.isConnected) return;
  splash.remove();
  els.lessons?.querySelectorAll(".free-day--pre").forEach(node => node.classList.replace("free-day--pre", "free-day--landed"));
  setTimeout(() => {
    if (!els.schedule.hidden) celebrateEvent();
    afterSplashQueue.splice(0).forEach(fn => fn());
  }, 350);
}

// Keep the first pose readable. Only move pre-painted layers during entry.
let openingSchedule = false;
const reducedMotionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
const reduceMotion = () => !!reducedMotionQuery?.matches;
const glideEase = "cubic-bezier(.2,.76,.22,1)";
function revealSchedule() {
  const page = els.schedule;
  if (openingSchedule || page.hidden || !page.animate || reduceMotion()) return;
  if (document.hidden || tg?.isActive === false) {
    const resume = () => {
      if (document.hidden || tg?.isActive === false) return;
      document.removeEventListener("visibilitychange", resume);
      tg?.offEvent?.("activated", resume);
      revealSchedule();
    };
    document.addEventListener("visibilitychange", resume);
    tg?.onEvent?.("activated", resume);
    return;
  }

  // Content stays in place. Only compact controls and the light have an entrance.
  const effects = [];
  const inputs = ["pointerdown","wheel","keydown","pagehide"];
  let wash, glow, secondPulse, frame, done = false;
  function finish() {
    if (done) return;
    done = true;
    openingSchedule = false;
    clearTimeout(guard);
    clearTimeout(secondPulse);
    cancelAnimationFrame(frame);
    for (const event of inputs) window.removeEventListener(event, finish, true);
    wash?.remove();
    glow?.remove();
    for (const effect of effects) effect.cancel();
  }
  const guard = setTimeout(finish,1500);
  openingSchedule = true;
  try {
    for (const event of inputs) window.addEventListener(event, finish, {capture:true, passive:true});
    const themed = Object.values(THEMES).some(cls => document.body.classList.contains(cls)) ||
      document.body.matches(".neon,.neon-day");
    if (!themed && document.documentElement.classList.contains("bg-root") && document.body.dataset.tone === "light") {
      wash = el("div","launch-wash");
      wash.setAttribute("aria-hidden","true");
      document.body.prepend(wash);
      effects.push(wash.animate([{opacity:.86},{opacity:0}], {
        duration:490, easing:"cubic-bezier(.29,.05,.27,1)", fill:"forwards"
      }));
    }
    const grain = page.querySelector(".paper-grain");
    if (grain) {
      glow = el("span","launch-light");
      grain.append(glow);
      effects.push(glow.animate([
        {opacity:.55,transform:"translate3d(-30%,4%,0)"},
        {opacity:.9,transform:"translate3d(9%,0,0)",offset:.35},
        {opacity:0,transform:"translate3d(62%,-8%,0)"}
      ], {duration:425, easing:"cubic-bezier(.26,.48,.35,1)", fill:"forwards"}));
      grain.querySelectorAll("i").forEach((band,i) => {
        effects.push(band.animate([{opacity:.08},{opacity:1}], {
          delay:i*65, duration:285, easing:"ease-out", fill:"backwards"
        }));
      });
    }
    const bloom = (target, delay, size, opacity, base = "") => {
      if (!target || !target.isConnected) return;
      // Independent CSS scale also scales a pre-existing translation. Keep
      // the date rail offset FIRST so the bounce stays centred on the tile.
      const pose = k => base + " scale(" + k + ")";
      effects.push(target.animate([
        {opacity, transform:pose(size), easing:"cubic-bezier(.18,.62,.36,1)"},
        {opacity:1, transform:pose(1.045), offset:.6, easing:"ease-in-out"},
        {opacity:1, transform:pose(1)}
      ], {delay, duration:288, fill:"backwards"}));
    };
    if (dayDropPlaced) bloom(dayDrop, 0, .85, .91, dayDrop.style.transform);
    bloom(page.querySelector(".sem-ring"), 16, .42, .14);
    bloom(page.querySelector("#menu svg"), 44, .36, .2);
    [...page.querySelectorAll("#ribbon:not([hidden]) > *")].slice(0,3)
      .forEach((chip,i) => bloom(chip, 42 + 33*i, .84, .55));
    const free = page.querySelector("#lessons .free-day");
    if (free) {
      bloom(free.querySelector(".free-day-stage"), 20, .34, .04);
      bloom(free.querySelector(".free-day-title"), 84, .85, .06);
      bloom(free.querySelector(".free-day-line"), 128, .92, .08);
      bloom(free.querySelector(".free-day-add"), 176, .78, .1);
    }
    bloom(page.querySelector("#week-label"), 26, .77, .42);
    bloom(page.querySelector(".nowcard-timer"), 78, .72, .51);
    [...page.querySelectorAll("#lessons .card-when")].slice(0,previewClasses ? 4 : 2)
      .forEach((time,i) => bloom(time, 90 + i*37, .82, .55));
    bloom(page.querySelector(".own-add-plus"), 149, .32, .12);
    [...page.querySelectorAll("#lessons .card-body .subject")].slice(0,previewClasses ? 4 : 2)
      .forEach((subject,i) => bloom(subject, 104 + i*38, .94, .28));
    if (!PC_WIDE?.matches) {
      document.querySelectorAll("#tabs .tab .tab-icon svg").forEach((icon,i) =>
        bloom(icon, 98 + i*20, .55, .32));
      bloom(document.querySelector("#forum-fab .forum-fab-p"), 178, .44, .15);
    }
    if (!effects.length) return finish();
    // Start decorative motion after the first render, without holding back
    // any content or gestures while a cold graphics context is initialized.
    for (const effect of effects) {
      effect.pause();
      effect.currentTime = 0;
    }
    let paints = 0;
    const play = () => {
      if (done || document.hidden || page.hidden || tg?.isActive === false) return finish();
      if (++paints < 3) {
        frame = requestAnimationFrame(play);
        return;
      }
      for (const effect of effects) effect.play();
      const time = performance.now();
      haptic("light");
      secondPulse = setTimeout(() => {
        if (!done && performance.now()-time < 180 && !document.hidden && !page.hidden && tg?.isActive !== false) haptic("light");
      },92);
    };
    frame = requestAnimationFrame(play);
    Promise.all(effects.map(a => a.finished.catch(() => {}))).then(finish);
  } catch {
    finish();
  }
}

function finishSplash() {
  els.lessons?.classList.add("no-cascade");
  els.days?.classList.remove("days--intro");
  dropSplash();
  revealSchedule();
}

/* ---------- Окна снизу: плавный уход для всех ---------- */

// One transition per panel. Its dimmer animates separately, so a long form
// is never composited twice or hidden and brought back just to animate out.
const sheetRuns = new WeakMap();
const wideSheetQuery = matchMedia("(min-width:900px)");
const panelRest = { transform:"translate3d(0,0,0)", opacity:1 };
function installSheet(back) {
  const pane = back?.querySelector(":scope > .sheet");
  if (!pane) return null;
  const previous = sheetRuns.get(back);
  if (previous?.pane === pane && previous.shade.isConnected) {
    addSheetGrab(back);
    return previous;
  }
  if (previous) {
    stopSheet(previous);
    previous.shade.remove();
  }
  back.classList.add("sheet-motion");
  const shade = el("div", "sheet-shade");
  shade.setAttribute("aria-hidden", "true");
  back.append(shade);
  const state = {pane, shade, back, phase:"hidden"};
  sheetRuns.set(back, state);
  addSheetGrab(back);
  return state;
}

// Keep one interruptible timeline per dialog. Capture a matrix only if a
// gesture or a second action actually interrupts a running animation.
function stopSheet(state) {
  const run = state.run;
  state.run = null;
  if (!run) return;
  clearTimeout(run.timeout);
  for (const animation of run.animations) animation.cancel();
}
function sheetFrame(state) {
  if (state.phase === "open") return {...panelRest, shade:1};
  if (state.phase === "dragging" && state.dragPose) return state.dragPose;
  const style = getComputedStyle(state.pane);
  return {
    transform:style.transform === "none" ? panelRest.transform : style.transform,
    opacity:Number(style.opacity),
    shade:Number(getComputedStyle(state.shade).opacity)
  };
}
function completeSheet(state, leaving, after) {
  const {pane,back} = state;
  stopSheet(state);
  state.phase = leaving ? "hidden" : "open";
  if (!leaving) {
    keepSheetFieldVisible();
    return;
  }
  if (state.resetScroll && pane.scrollTop) pane.scrollTop = 0;
  back.hidden = true;
  back.classList.remove("sheet-backdrop--out");
  back.style.removeProperty("--exit-height");
  back.style.removeProperty("--exit-top");
  lockBehindSheets();
  if (typeof after === "function") after();
}

// The entrance has a short, fixed travel independent of content height.
// A 90vh semester sheet should not move ten times faster than a small menu.
function settleSheet(state, action, after) {
  const {pane,back,shade,phase} = state;
  const exiting = action === "closing";
  const fresh = phase === "hidden";
  const pulled = phase === "dragging";
  const centered = wideSheetQuery.matches || back.classList.contains("sheet-backdrop--input");
  const travel = centered ? 24 : 84;
  const speed = Math.max(0,state.speed || 0);
  const at = y => "translate3d(0," + y + "px,0)";
  const from = fresh ? {transform:at(travel), opacity:.005, shade:.005} : sheetFrame(state);
  stopSheet(state);
  state.phase = action;
  state.speed = 0;
  state.dragPose = null;
  pane.style.transform = pane.style.opacity = shade.style.opacity = "";
  back.classList.toggle("sheet-backdrop--out",exiting);
  if (reduceMotion() || !pane.animate || document.hidden) {
    completeSheet(state,exiting,after);
    return;
  }

  const run = state.run = {animations:[]};
  const finish = () => {
    if (state.run === run) completeSheet(state,exiting,after);
  };
  const duration = exiting ? (pulled ? Math.max(145,240 - speed*42) : 198)
    : fresh ? (centered ? 255 : 320) : 230;
  const start = {transform:from.transform,opacity:from.opacity};
  let frames;
  if (exiting) {
    // Keep velocity on a flick. On a tap, dissolve down from the actual
    // presentation position, including when opening hasn't finished yet.
    const dest = pulled ? "translate3d(0,calc(100% + 24px),0)" : at(travel + 12);
    frames = [
      {...start,easing:pulled ? "cubic-bezier(.14,.4,.36,1)" : "cubic-bezier(.38,.04,.68,.94)"},
      {transform:dest,opacity:0}
    ];
  } else if (fresh) {
    frames = [
      {...start,easing:"cubic-bezier(.26,.1,.48,.77)"},
      {offset:.42,transform:at(travel*.27),opacity:.965,easing:"cubic-bezier(.28,.48,.5,1)"},
      panelRest
    ];
  } else {
    frames = [{...start,easing:"cubic-bezier(.18,.7,.26,1)"},panelRest];
  }
  try {
    // Both animations share the document timeline. No per-frame layout,
    // JS interpolation, nested heading animations or live background blur.
    const motion = pane.animate(frames,{duration,fill:"both"});
    run.animations.push(motion);
    run.animations.push(shade.animate([{opacity:from.shade},{opacity:exiting?0:1}],{
      duration:exiting ? duration : 213, fill:"both", easing:"cubic-bezier(.28,.18,.36,1)"
    }));
    motion.finished.then(finish,finish);
    run.timeout = setTimeout(finish,duration+450);
  } catch { finish(); }
}

function presentSheet(back, {resetScroll = false} = {}) {
  if (!back) return;
  // Read the background position while the new form is still hidden.
  const scroll = back.hidden && !document.body.classList.contains("sheet-open") ? window.scrollY : undefined;
  const state = installSheet(back);
  back.hidden = false;
  if (state) {
    state.resetScroll = resetScroll;
    if (state.resetScroll && state.phase !== "hidden") state.pane.scrollTop = 0;
  }
  if (!state || (state.phase !== "hidden" && state.phase !== "closing")) return;
  back.style.removeProperty("--exit-height");
  back.style.removeProperty("--exit-top");
  lockBehindSheets(scroll);
  settleSheet(state, "opening");
}

function slideSheetAway(back, after) {
  if (!back || back.hidden || back.classList.contains("sheet-backdrop--out")) return;
  const state = sheetRuns.get(back);
  if (!state) {
    back.hidden = true;
    lockBehindSheets();
    if (typeof after === "function") after();
    return;
  }
  if (back.contains(document.activeElement)) {
    // Do not resize the exiting panel while the software keyboard retracts.
    const viewport = window.visualViewport;
    if (viewport && document.activeElement.matches("input,textarea,[contenteditable]")) {
      back.style.setProperty("--exit-top", Math.round(viewport.offsetTop)+"px");
      back.style.setProperty("--exit-height", Math.round(viewport.height)+"px");
    }
    document.activeElement.blur();
  }
  settleSheet(state,"closing",after);
}

/**
 * Окно снизу привязано к видимой части экрана, а не к странице. Когда
 * выезжает клавиатура, телефон сообщает новую видимую высоту — окно встаёт
 * ровно над клавиатурой одним движением, а не догоняет её рывками.
 */
function keepSheetFieldVisible(){
  const field=document.activeElement;
  if(!field?.matches("input,textarea,select,[contenteditable]"))return;
  const sheet=field.closest(".sheet");
  if(!sheet||sheet.closest("[hidden],.sheet-backdrop--out")||sheet.scrollHeight<=sheet.clientHeight)return;
  const outer=sheet.getBoundingClientRect(),inner=field.getBoundingClientRect();
  const delta=Math.max(0,inner.bottom-outer.bottom+14)||Math.min(0,inner.top-outer.top-14);
  if(delta)sheet.scrollTop+=delta;
}
function pinSheetsToViewport() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const style = document.documentElement.style;
  let frame = 0;
  let lastTop, lastHeight;
  const apply = () => {
    frame = 0;
    // Высоту сообщает сам WebView. При скрытой или внешней клавиатуре
    // доступно всё окно, при повороте не остаётся прежний запас снизу.
    const top = Math.max(0, Math.round(viewport.offsetTop));
    const height = Math.round(viewport.height);
    if (top !== lastTop) style.setProperty("--vv-top", top + "px");
    if (height && height !== lastHeight) style.setProperty("--vv-height", height + "px");
    if(height && height!==lastHeight)requestAnimationFrame(keepSheetFieldVisible);
    lastTop = top;
    lastHeight = height;
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(apply);
  };
  document.addEventListener("focusin",()=>requestAnimationFrame(keepSheetFieldVisible));
  viewport.addEventListener("resize", schedule);
  viewport.addEventListener("scroll", schedule);
  apply();
}
pinSheetsToViewport();

let frozenAt = 0;
const behindSheets = new Set();

function lockBehindSheets(scroll) {
  const open = sheetOpen();
  if (document.body.classList.contains("sheet-open") === open) return;
  // Один замок до закрытия последнего окна, в том числе при переходе
  // из подробностей дня к своему делу. Не сбрасываем чужие inert.
  if (open) {
    frozenAt = scroll ?? window.scrollY;
    document.documentElement.classList.add("sheet-locked");
    document.body.classList.add("sheet-open");
    for (const node of document.body.children) {
      if (node.inert || node.matches(".sheet-backdrop, #flash, #photo-view, script, style, link")) continue;
      node.inert = true;
      behindSheets.add(node);
    }
  } else {
    document.body.classList.remove("sheet-open");
    document.documentElement.classList.remove("sheet-locked");
    behindSheets.forEach((node) => { node.inert = false; });
    behindSheets.clear();
    if (window.scrollY !== frozenAt) window.scrollTo({top:frozenAt,behavior:"instant"});
  }
  syncOverlaySwipes();
}

/**
 * Ручка вверху окна: потянули за неё вниз — окно едет за пальцем и
 * закрывается, если увели достаточно далеко или смахнули быстро.
 */
function addSheetGrab(back) {
  const pane = back.querySelector(".sheet");
  if (!pane || pane.querySelector(".sheet-grab")) return;
  const grab = el("div", "sheet-grab");
  grab.setAttribute("aria-hidden", "true");
  pane.prepend(grab);
  let track = null;
  const down = (x,y,id) => {
    const state = sheetRuns.get(back);
    if (!state || state.pane !== pane || state.phase === "closing" || state.phase === "hidden") return;
    track = {state,x,y,id,at:performance.now(),last:0,speed:0,drag:false};
  };
  function paint(t) {
    const state = t.state;
    if (state.phase !== "dragging") return;
    const y = t.origin + Math.min(t.last,125) + Math.max(0,t.last-125)*.91;
    const progress = Math.min(1,t.last/t.distance);
    const pose = state.dragPose = {
      transform:"translate3d(0,"+y.toFixed(2)+"px,0)",
      opacity:t.alpha*(1-progress*.09),
      shade:t.shade*(1-progress*.58)
    };
    pane.style.transform = pose.transform;
    pane.style.opacity = pose.opacity;
    state.shade.style.opacity = pose.shade;
  }
  function move(x,y) {
    if (!track) return false;
    const t = track, state = t.state;
    if (state.phase === "closing" || state.phase === "hidden") { track=null; return false; }
    const dy = y-t.y, dx = Math.abs(x-t.x);
    if (!t.drag) {
      if (dy < -7 || (dx > 7 && dx > dy)) { track=null; return false; }
      if (dy < 5 || dy < dx) return false;
      // Take over the exact current frame once. No layout reads inside the drag.
      const frame = sheetFrame(state);
      t.distance = Math.max(200,pane.offsetHeight*.91);
      t.origin = frame.transform.startsWith("matrix") && typeof DOMMatrixReadOnly === "function" ? new DOMMatrixReadOnly(frame.transform).m42 : 0;
      t.shade=frame.shade;
      t.alpha=frame.opacity;
      stopSheet(state);
      state.phase = "dragging";
      t.drag = true;
    }
    const now = performance.now();
    const last = Math.max(0,dy-5);
    const velocity = (last-t.last)/Math.max(5,now-t.at);
    t.speed = t.last ? t.speed*.35 + velocity*.65 : velocity;
    t.at = now;
    t.last = last;
    paint(t);
    return true;
  }
  function finish(cancel) {
    const t = track;
    track = null;
    if (!t?.drag || t.state.phase !== "dragging") return;
    const {state,last} = t;
    const speed = performance.now()-t.at < 85 ? t.speed : 0;
    if (cancel || last < 80 && !(last>30 && speed>.62)) return settleSheet(state,"returning");
    state.speed = speed;
    // Use each panel's regular close handler, including cleanup and validation.
    back.dispatchEvent(new MouseEvent("click", {bubbles:true}));
    if (state.phase === "dragging") slideSheetAway(back);
  }
  grab.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button!==0) return;
    down(event.clientX,event.clientY,event.pointerId);
    if (track) grab.setPointerCapture?.(event.pointerId);
  });
  grab.addEventListener("pointermove", e => {
    if (e.pointerId===track?.id) move(e.clientX,e.clientY);
  });
  for (const name of ["pointerup","pointercancel","lostpointercapture"]) {
    grab.addEventListener(name,e => {
      if (name==="lostpointercapture" && e.target!==grab) return;
      if (e.pointerId===track?.id) finish(name!=="pointerup");
    });
  }
  // Native scrolling, selection and horizontal controls have priority. Never
  // dismiss a scrolled list when the reader is just moving back to the top.
  pane.addEventListener("touchstart", event => {
    if (track?.id != null) return;
    if (event.touches.length!==1) {finish(true);return;}
    if (event.target.closest(".sheet-grab,.session-panel,input,textarea,select,[contenteditable],button,a,summary,[role=slider]")) return;
    if (pane.scrollTop>0 && !event.target.closest(".sheet-top,.poll-sheet-head")) return;
    for (let child=event.target; child && child!==pane; child=child.parentElement) {
      if (child.scrollTop>0 && child.scrollHeight>child.clientHeight) return;
    }
    const p=event.touches[0];
    down(p.clientX,p.clientY,null);
  }, {passive:true});
  pane.addEventListener("touchmove", event => {
    if (!track || track.id!==null) return;
    if (event.touches.length!==1 || !event.cancelable) return finish(true);
    const p=event.touches[0];
    if (move(p.clientX,p.clientY)) event.preventDefault();
  }, {passive:false});
  for (const name of ["touchend","touchcancel"]) {
    pane.addEventListener(name,() => { if (track?.id===null) finish(name==="touchcancel"); });
  }
}

/** Fade the edge of a scrolled sheet without animating the underlying page. */
function initSheetFade() {
  document.addEventListener(
    "scroll",
    (event) => {
      const box = event.target;
      if (!(box instanceof HTMLElement) || !box.closest(".sheet, .sheet-backdrop")) return;
      let fade = box.firstElementChild?.classList.contains("sheet-fade") ? box.firstElementChild : null;
      if (!fade) {
        if (box.scrollTop < 4 || box.matches("input,textarea,select,[contenteditable]")) return;
        const css = getComputedStyle(box);
        fade = document.createElement("div");
        fade.className = "sheet-fade";
        fade.setAttribute("aria-hidden", "true");
        fade.style.top = "0";
        fade.style.marginLeft = `-${css.paddingLeft}`;
        fade.style.marginRight = `-${css.paddingRight}`;
        fade.style.transform = `translateY(-${css.paddingTop})`;
        fade.style.flexShrink = "0";
        box.prepend(fade);
      }
      box.classList.toggle("sheet-scrolled", box.scrollTop > 4);
    },
    true
  );
}

function watchSheets() {
  // Keep locks in sync with other overlays and panels removed by a feature.
  const observer = new MutationObserver(changes => {
    let sync = false;
    for (const {type,target,addedNodes,removedNodes} of changes) {
      if (type === "attributes") { sync=true; continue; }
      for (const n of addedNodes) {
        if (!n.classList?.contains("sheet-backdrop")) continue;
        observe(n);
        if (!n.hidden) sync=true;
      }
      for (const n of removedNodes) {
        const state = sheetRuns.get(n);
        if (state) { stopSheet(state); sheetRuns.delete(n); sync=true; }
      }
    }
    if (sync) lockBehindSheets();
  });
  const observe = node => observer.observe(node, {attributes:true,attributeFilter:["hidden"]});
  for (const n of document.querySelectorAll(".sheet-backdrop,#flash,#photo-view")) observe(n);
  observer.observe(document.body,{childList:true});
}
watchSheets();

/* ---------- Запуск ---------- */

/**
 * Telegram кэширует index.html надолго, а app.js мы каждый раз берём свежим.
 * Тогда новый код рисует старую разметку — и на секунду видно прошлую версию
 * приложения, пока проверка обновлений не перезагрузит страницу. Поэтому
 * проверяем разметку сразу: нет нужных разделов — перезагружаемся, ничего
 * не показав. Один раз за сеанс, иначе получился бы вечный круг.
 */
const STALE_KEY = "schedule.staleReload";

function htmlIsStale() {
  // data-shell — номер редакции разметки: у старой страницы из кэша Telegram
  // заставка ещё прежняя, и её не стоит показывать вместе с новым кодом.
  return !document.getElementById("queues") || !document.getElementById("tabs") || document.body.dataset.shell !== "2";
}

function reloadFreshPage() {
  try {
    if (sessionStorage.getItem(STALE_KEY)) return false;
    sessionStorage.setItem(STALE_KEY, "1");
  } catch {
    return false;
  }
  // Старую разметку даже не показываем: перезагрузка идёт с пустым экраном.
  document.body.style.visibility = "hidden";
  const url = new URL(location.href);
  url.searchParams.set("v", String(Date.now()));
  location.replace(url);
  return true;
}

function subscriptionPopup(message, actions) {
  const buttons = [...actions, { type: "close" }];
  return new Promise((resolve) => {
    let status;
    const finish = (choice) => {
      clearTimeout(timer);
      status?.remove();
      resolve(choice);
    };
    const showStatus = () => {
      if (status) return;
      status = el("div", "splash-subscription-status");
      const text = el("p", "", message);
      text.setAttribute("role", "status");
      status.append(text);
      for (const action of actions) {
        const button = el("button", "primary", action.text);
        button.type = "button";
        button.addEventListener("click", () => finish(action.id));
        status.append(button);
      }
      const close = el("button", "", t("Закрыть"));
      close.type = "button";
      close.addEventListener("click", () => finish(null));
      status.append(close);
      (els.splash || document.body).append(status);
    };
    // Некоторые клиенты принимают вызов, но не показывают окно и не отвечают.
    // Оставляем выход на самой заставке без второго диалога.
    const timer = setTimeout(showStatus, 2000);
    try {
      tg.showPopup({ message, buttons }, finish);
    } catch {
      clearTimeout(timer);
      showStatus();
    }
  });
}

async function canOpenTelegramApp() {
  if (!tg?.initData) return true;

  for (;;) {
    const result = await fetch(`${API_URL}/app/subscription`, {
      method: "POST",
      body: JSON.stringify({ initData: tg.initData }),
      signal: requestTimeout(location.hostname === "beta.bodryash.ru" ? 8500 : 4000),
    }).then((response) => response.json()).catch(() => null);

    if (result?.error === "schedule_unavailable") {
      fail(t("Не удалось загрузить расписание. Попробуйте позже."));
      return false;
    }
    // Основное приложение сохраняет доступ при сбое проверки подписки.
    // Проверка подписки на канал действует только на закрытой бете.
    if (window.__webLogin || (location.hostname !== "beta.bodryash.ru" && !result?.error)) return true;
    if (result?.ok === true && result.subscribed === true) return true;

    const unauthorized = result?.error === "unauthorized";
    const notSubscribed = result?.ok === true && result.subscribed === false;
    const message = unauthorized
      ? "Откройте приложение заново через бота."
      : notSubscribed
        ? "Сначала подпишитесь на личный канал :Pасписания — @raspnote. После подписки откройте расписание снова."
        : "Не удалось проверить подписку. Попробуйте ещё раз.";
    const actions = unauthorized ? [] : notSubscribed
      ? [{ id: "channel", type: "default", text: "Открыть канал" }]
      : [
          { id: "retry", type: "default", text: "Проверить ещё раз" },
          { id: "browser", type: "default", text: "Открыть в браузере" },
        ];
    const choice = await subscriptionPopup(t(message), actions.map((action) => ({ ...action, text: t(action.text) })));
    if (choice === "retry") continue;
    if (choice === "browser") {
      const url = new URL(location.href);
      if (url.origin === "https://beta.bodryash.ru") {
        url.hostname = "app.bodryash.ru";
      }
      // Подписанные параметры Telegram остаются в мини-приложении.
      url.hash = "";
      url.searchParams.delete("tgWebAppData");
      try {
        tg.openLink(url.href);
      } catch {
        window.open(url.href, "_blank", "noopener");
      }
      continue;
    }

    if (choice === "channel") {
      const url = "https://t.me/raspnote";
      try {
        tg.openTelegramLink(url);
      } catch {
        location.replace(url);
        return false;
      }
    }
    tg.close();
    return false;
  }
}

async function init() {
  tg?.ready();
  tg?.expand();
  if (htmlIsStale() && reloadFreshPage()) return;
  translatePage();
  setTimeout(() => {
    if (els.splash?.isConnected && !els.splash.querySelector(".splash-subscription-status"))
      els.splash.dataset.wait = dashboardCopy("Загружаем расписание…", "Loading schedule…", "正在加载课表…", "시간표 불러오는 중…");
  }, 650);
  const fontsReady = Promise.resolve(window.__cssReady).then(prepareDayFonts).catch(() => {});
  const tenantsReady = loadTenants();
  // Словарь не зависит от самих пар. Грузим вместе с ними, без
  // дополнительного сетевого ожидания после открытия большого файла.
  const dictionary = (file) =>
    fetch(file, { cache: "no-cache", signal: requestTimeout(2500) })
      .then((res) => (res.ok ? res.json() : {}))
      .catch(() => ({}));
  const subjects = LANG === "ru" ? Promise.resolve({}) : Promise.all([
    dictionary("data/subjects.json"),
    tenantsReady.then(() => tenantHas("subjects") ? dictionary(dataFile("subjects.json")) : {}),
  ]).then(([common, own]) => ({ ...common, ...own }));
  const namesReady = tenantsReady.then(loadTeacherNames).catch(() => {});
  const mfkReady = tenantsReady.then(loadMfk);
  const scheduleReady = tenantsReady
    .then(() => startupJson(dataFile("schedule.json"), 8500))
    .then((schedule) => ({ schedule }), (error) => ({ error }));
  if (!(await canOpenTelegramApp())) return;
  // Заглушки-полоски убраны: пока грузится, закрывает заставка.
  // Режим «только свои дела»: пар в нём нет, значит полоса пар на заставке
  // не нужна — прячем её с первого кадра, а не после загрузки.
  try {
    if (JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}")?.planner) els.splash?.classList.add("splash--free");
  } catch {}
  // Сеть может быть медленнее четырёх секунд. Пока запрос в работе,
  // оставляем сообщение о загрузке, при ошибке — кнопку повторного входа.
  const { schedule, error } = await scheduleReady;
  if (error) {
    fail(t("Не удалось загрузить расписание. Попробуйте позже."));
    console.error(error);
    return;
  }
  data = scopeData(schedule);

  SUBJECTS = await subjects;
  // Преподаватель с парами на других факультетах вуза — догружаем их в фоне.
  setTimeout(loadForeignTeacher, 0);

  // Telegram может отдать из кэша старый index.html без переключателя при
  // свежем app.js — без проверки расписание не открылось бы вовсе.
  if (els.lang) els.lang.value = LANG;
  els.lang?.addEventListener("change", () => {
    try {
      localStorage.setItem(LANG_KEY, els.lang.value);
    } catch {
      // Не запомнилось — язык всё равно сменится до закрытия.
    }
    // Проще перезагрузить, чем перерисовывать каждый экран: словарь
    // подключается при загрузке страницы.
    const url = new URL(location.href);
    url.searchParams.set("lang", els.lang.value);
    location.replace(url);
  });

  prefs = readPrefs();

  els.course.addEventListener("change", fillGroups);
  els.role?.addEventListener("change", applyRole);
  els.mfkFind?.addEventListener("input", () => {
    renderMfkPicker();
    checkGlamWord();
  });
  initConfetti();
  initReminders();
  initVolunteer();
  initMsuTheme();
  applyTheme();
  applyDecor();
  applyBackground();
  initCustomLook();
  initOverscroll();
  initScrollChrome();
  initNowCard();
  initDeadlines();
  initPhotos();
  initFlash();
  initNeon();
  initSheetFade();
  // «Неделя магната»: плашка с конкурсом, когда заставка уйдёт; раз в минуту — обратный отсчёт.
  afterSplash(() => {
    loadRef();
    setInterval(renderRefBanner, 60000);
  });
  document.getElementById("bg-pick")?.addEventListener("change", (event) => {
    haptic("select");
    try {
      localStorage.setItem(BG_KEY, event.target.value);
    } catch {
      // Без памяти — до перезапуска.
    }
    applyBackground();
  });
  // 5. Нажатие на карточку пары — подробности. Кнопки внутри — сами по себе.
  els.lessons.addEventListener("click", (event) => {
    const card = event.target.closest("article.card");
    if (!card || event.target.closest("button, a, summary, details, input, .room-badge")) return;
    // Только что листали дни — это не нажатие на пару.
    if (performance.now() - daySwipedAt < 450) return;
    // Края экрана листают дни, как в сторис; пара открывается от середины.
    const width = document.documentElement.clientWidth;
    const zone = PC_WIDE?.matches ? 0 : width * TAP_ZONE;
    if (event.clientX && (event.clientX < zone || event.clientX > width - zone)) return;
    haptic("light");
    openLessonView(card);
  });
  els.group.addEventListener("change", fillLanguages);
  els.main.addEventListener("change", fillMainSubgroups);
  els.lang2.addEventListener("change", fillLang2Subgroups);
  els.save.addEventListener("click", () => {
    haptic("success");
    const before = prefs.group;
    const wasPlanner = Boolean(prefs.planner);
    // Настройки собираются заново — выбранный вуз надо сохранить.
    prefs = { ...collectPrefs(), tenant: tenantId() };
    if (els.role?.value === "teacher" && els.teacher?.value) {
      prefs = { ...prefs, teacher: els.teacher.value, teacherName: teacherFull(els.teacher.value) || els.teacher.value };
    }
    // Режим ежедневника включают отдельным переключателем; «Сохранить» его
    // не выключает — выбранная группа просто ждёт в prefs.study.
    if (wasPlanner) {
      const study = { group: prefs.group, teacher: prefs.teacher, teacherName: prefs.teacherName, mfk: prefs.mfk || [] };
      prefs = { ...prefs, planner: true, study, group: undefined, teacher: undefined, teacherName: undefined, mfk: [] };
    }
    savePrefs(prefs);
    notices.group = null;
    openTab(tab === "search" ? "schedule" : tab);
    // Сменили группу — сообщаем боту, чтобы статистика знала новую группу.
    const group = !prefs.teacher && groupById(prefs.group);
    if (group && group.id !== before) countOpen({ id: group.id, course: group.course, level: group.level });
    if (prefs.teacher) countOpen(teacherVisit(prefs.teacher));
    loadForeignTeacher();
  });
  // Telegram может отдать из кэша старый index.html без окна комментариев
  // при свежем app.js. Тогда комментариев просто нет, но расписание открывается.
  if (els.cmSheet) {
    els.cmSend.addEventListener("click", sendComment);
    els.cmRefresh.addEventListener("click", loadComments);
    els.cmClose.addEventListener("click", closeComments);
    els.cmText.addEventListener("input", updateCommentCounter);
    els.cmSheet.addEventListener("click", (event) => {
      if (event.target === els.cmSheet) closeComments();
    });
  }
  els.change.addEventListener("click", showPicker);
  // Мастер первого запуска — заново, по желанию: выбор группы сохранится,
  // пока человек не дойдёт до конца.
  document.getElementById("onboard-again")?.addEventListener("click", () => {
    onboard.skipped = false;
    openOnboarding();
  });
  initMenu();
  els.absClose?.addEventListener("click", closeAbsences);
  els.absSheet?.addEventListener("click", (event) => {
    if (event.target === els.absSheet) closeAbsences();
  });
  // Счётчик и свои пометки нужны сразу: их кнопки стоят в карточках.
  loadAbsences().then(() => applyAbsenceButtons());
  loadMine().then(() => applyMine());
  initWeekSwipe();
  window.addEventListener("resize", () => {
    scheduleTabs(false);
    // При повороте меняется ширина не только даты, но и каждой плитки.
    if (!els.schedule.hidden) {
      refitDate();
      placeDayDrop();
      keepSelectedVisible();
    }
  });
  // В углу — закрыть очереди (назад к расписанию); создать — кнопкой по центру.
  els.queueAdd?.addEventListener("click", () => {
    haptic("light");
    openTab("schedule");
  });
  els.qSave?.addEventListener("click", createQueue);
  els.qCancel?.addEventListener("click", () => (slideSheetAway(els.qSheet)));
  els.qSheet?.addEventListener("click", (event) => {
    if (event.target === els.qSheet) slideSheetAway(els.qSheet);
  });
  els.qFind?.addEventListener("input", renderQueuePicker);
  keepFieldVisible();
  els.qnSave?.addEventListener("click", submitJoin);
  els.qnCancel?.addEventListener("click", () => {
    slideSheetAway(els.qnSheet);
    joining = null;
  });
  els.qnSheet?.addEventListener("click", (event) => {
    if (event.target === els.qnSheet) slideSheetAway(els.qnSheet);
  });
  for (const button of els.tabs?.querySelectorAll(".tab") || []) {
    button.addEventListener("click", () => {
      // Нажали на уже открытый раздел — плавно наверх, как в приложениях iOS.
      if (button.dataset.tab === tab && (document.scrollingElement?.scrollTop || 0) > 4) {
        haptic("light");
        window.scrollTo({ top: 0, behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        return;
      }
      openTab(button.dataset.tab);
    });
  }
  initHomeScreen();
  els.find.addEventListener("click", () => openTab("search"));
  els.rooms.addEventListener("click", showFree);
  els.freeClose.addEventListener("click", closeFree);
  els.searchClose.addEventListener("click", closeSearch);
  els.query.setAttribute("aria-label", t("Поиск"));
  els.query.addEventListener("input", runSearch);
  els.query.addEventListener("input", () => checkEgg(els.query.value));
  const selection = el("span", "search-selection");
  selection.setAttribute("aria-hidden", "true");
  els.searchTabs?.querySelector(".chip--on")?.prepend(selection);
  let slide;
  for (const chip of els.searchTabs?.querySelectorAll(".chip") || []) {
    chip.setAttribute("aria-pressed", String(chip.dataset.kind === searchKind));
    chip.addEventListener("click", () => {
      if (searchKind === chip.dataset.kind) return;
      haptic("select");
      const origin = selection.animate && !reduceMotion() && selection.getBoundingClientRect();
      slide?.cancel();
      searchKind = chip.dataset.kind;
      for (const other of els.searchTabs.querySelectorAll(".chip")) {
        other.classList.toggle("chip--on", other === chip);
        other.setAttribute("aria-pressed", String(other === chip));
      }
      chip.prepend(selection);
      if (origin?.width) {
        const dest = selection.getBoundingClientRect();
        if (dest.width) slide = selection.animate([
          { transform: `translate3d(${origin.left-dest.left}px,${origin.top-dest.top}px,0) scaleX(${origin.width/dest.width})` },
          { transform: "none" }
        ], {duration:245, easing:glideEase});
      }
      runSearch();
    });
  }
  initSwipe();
  // Как и с комментариями: без окна в закэшированном index.html домашка
  // просто не редактируется, а расписание открывается.
  if (els.hwSheet) {
    els.hwSubgroup.addEventListener("change", fillHomeworkText);
    els.hwSave.addEventListener("click", () => submitHomework(els.hwText.value.trim()));
    els.hwDelete.addEventListener("click", () => submitHomework(""));
    els.hwCancel.addEventListener("click", closeHomework);
    // Тап по затемнению вокруг окна закрывает его, как принято на телефонах.
    els.hwSheet.addEventListener("click", (event) => {
      if (event.target === els.hwSheet) closeHomework();
    });
  }
  // Крестик закрывает настройки, не сохраняя изменений.
  els.close.addEventListener("click", closePicker);

  void syncBotAgenda();
  // Возврат в свёрнутое приложение — момент, когда расхождение с часами
  // максимально, а следующий тик ещё не наступил.
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void syncBotAgenda();
    if (!document.hidden && !els.schedule.hidden) refreshNow();
    if (!document.hidden) { checkForUpdate(); }
  });
  // iOS возвращает ярлык с экрана «Домой» из памяти, без visibilitychange.
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) { checkForUpdate(); }
  });
  checkForUpdate(true);

  // Открытый на весь день экран тоже получает команду включения или возврата.
  const openedOn = isoDate(new Date());
  setInterval(() => {
    // Приложение могли оставить открытым до следующего дня — тогда неделя и
    // выбранный день устарели, и точечного обновления уже мало.
    if (isoDate(new Date()) !== openedOn) return location.reload();
    if (!els.schedule.hidden) {
      refreshNow();
      refreshNext();
      refreshFreedom();
    }

  }, 30_000);

  // Права, отмены, имена и шрифты готовим параллельно. На все
  // дополнительные данные остаётся прежний общий лимит 100 мс.
  const group = activeGroup();
  const updatesReady = group && !group.teacher && !group.planner ? loadNotices(group) : null;
  if(updatesReady)Promise.all([updatesReady,mfkReady]).then(()=>showScheduleDigest(group)).catch(()=>{});
  const styled = await Promise.race([window.__cssReady, new Promise(r => setTimeout(() => r(false), 8000))]);
  if (styled === false) return fail(t("Не удалось загрузить расписание. Попробуйте позже."));
  if (group) {
    await Promise.race([
      Promise.all([fontsReady, namesReady, mfkReady, updatesReady]),
      new Promise(r => setTimeout(r, 100))
    ]);
    if (document.getElementById("banned")) return dropSplash();
  }

  // При позднем ответе каталога не пересоздаём день, если его данные прежние.
  if (group && !group.teacher && !group.planner && !MFK_LIST) {
    const previousExams = JSON.stringify(sessionExams(true));
    mfkReady.then(() => {
      if (els.schedule.hidden || activeGroup()?.id !== group.id) return;
      const updated = ownLessonsForDay(group, selectedDay, selectedWeek);
      const changed = JSON.stringify(visible) !== JSON.stringify(updated);
      if (!changed && !prefs.mfk?.length && previousExams === JSON.stringify(sessionExams(true))) return;
      renderDays();
      renderExamBanner();
      if (changed) {
        renderLessons(group, { quiet: true });
        renderSeason();
      }
      renderRibbon();
      renderPcAside();
    });
  }
  // При старте уже известна чётность недели. Не перекрашиваем все элементы
  // из синего в оранжевый во время появления. Переход оставляем для листания.
  if (group) {
    const previous = document.body.style.transition;
    document.body.style.transition = "none";
    document.body.dataset.parity = weekParity(data.weeks) || "none";
    requestAnimationFrame(() => { document.body.style.transition = previous; });
  }
  // Resolve surface colours before the reveal checks the tone. The normal
  // theme debounce otherwise applies grey directly over the first frames.
  await rememberLook(true);
  if (group?.teacher) {
    openTab("schedule");
    countOpen(teacherVisit(group.teacher));
  } else if (group) {
    openTab("schedule");
    countOpen({ id: group.id, course: group.course, level: group.level });
  } else {
    showPicker();
  }
  // До первого кадра наблюдатель списка успевает собрать Midterm и «Сейчас».
  await Promise.resolve();
  finishSplash();
  if (tg?.initData && !navigator.connection?.saveData) {
    setTimeout(() => {
      if (document.hidden || forumAssets) return;
      if (window.requestIdleCallback) requestIdleCallback(prepareForum, { timeout: 1500 });
      else prepareForum();
    }, 950);
  }
  // Материалы (объём, свет, шейдер) — после заставки, чтобы не мешать ей.
  setTimeout(function loadWhenStill() {
    if (openingSchedule) setTimeout(loadWhenStill, 250);
    else loadFx();
  }, 500);
  // Пришли по ссылке «поделиться» — спросим, когда заставка уйдёт.
  setTimeout(acceptShared, SPLASH_MIN + 600);
  setTimeout(acceptInvite, SPLASH_MIN + 700);
  // Прямой запуск из Telegram и кнопки в сообщениях бота открывают одну и ту же тему.
  const launchParams = new URLSearchParams(location.search);
  const startParam = tg?.initDataUnsafe?.start_param || launchParams.get("tgWebAppStartParam") || "";
  const discussion = /^f_([1-9][0-9]{0,8})(?:_([1-9][0-9]{0,8}))?$/.exec(startParam);
  const talk = Number(discussion ? discussion[1] : launchParams.get("forum"));
  const talkReply = Number(discussion ? discussion[2] : launchParams.get("reply")) || 0;
  if (talk > 0) setTimeout(() => openForum({ thread: talk, reply: talkReply }), SPLASH_MIN + 900);
  // Из «Поделиться результатом» в 2048 — сразу в игру.
  if (launchParams.get("game")) setTimeout(openGame, SPLASH_MIN + 900);
}

init().catch((error) => {
  console.error(error);
  window.__report?.("init", error);
  if (els.splash?.isConnected) fail(t("Не удалось загрузить расписание. Попробуйте позже."));
});


/* ---------- День донора МГУ (9–13 и 16–17 ноября 2026) ---------- */

const DONOR_KEY = "schedule.donorHidden";
const DONOR_DAYS = ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-16", "2026-11-17"];

/** Плашка только студентам МГУ и только до последнего дня акции. */
function donorVisible() {
  const today = isoDate(new Date());
  if (today > DONOR_DAYS.at(-1) || today < "2026-11-06") return false;
  if (!chosenMsu()) return false;
  try {
    if (localStorage.getItem(DONOR_KEY) === "1") return false;
  } catch {}
  return true;
}

/** Подпись: «сегодня, до 13 ноября» / «с понедельника 9 ноября» / «16–17 ноября». */
function donorWhen() {
  const today = isoDate(new Date());
  if (DONOR_DAYS.includes(today)) return t("Сегодня · Ломоносовский, 27к10");
  // Коротко, чтобы влезло в строку: дата и главный бонус. Адрес — в окне.
  const next = DONOR_DAYS.find((d) => d > today);
  const date = new Date(`${next}T12:00:00`);
  const day = date.toLocaleDateString(LOCALE, { day: "numeric", month: "long" });
  const tomorrow = isoDate(new Date(Date.now() + 86400000)) === next;
  return `${tomorrow ? t("Завтра,") : t("С")} ${day} · ${t("+2 выходных")}`;
}

function renderDonorBanner() {
  let node = document.getElementById("donor-banner");
  if (!donorVisible() || !els.freedom) return node?.remove();
  if (!node) {
    node = el("div", "donor-banner");
    node.id = "donor-banner";
    const open = el("button", "donor-open");
    open.type = "button";
    open.addEventListener("click", () => {
      haptic("medium");
      openDonor();
    });
    const close = el("button", "donor-close", "×");
    close.type = "button";
    close.setAttribute("aria-label", t("Скрыть"));
    close.addEventListener("click", (event) => {
      event.stopPropagation();
      try {
        localStorage.setItem(DONOR_KEY, "1");
      } catch {}
      node.classList.add("donor-banner--out");
      setTimeout(() => node.remove(), 320);
    });
    node.append(open, close);
    swipeAway(node, () => {
      try {
        localStorage.setItem(DONOR_KEY, "1");
      } catch {}
    });
    (document.getElementById("pot-banner") || document.querySelector(".flag-ribbon") || els.freedom).after(node);
  }
  const open = node.querySelector(".donor-open");
  const drop = el("span", "donor-drop", "🩸");
  const body = el("span", "donor-body");
  body.append(el("b", "", t("День донора МГУ")), el("span", "", donorWhen()));
  open.replaceChildren(drop, body, el("span", "donor-cta", t("Подробнее")));
}

/**
 * Плашку можно смахнуть вбок, как уведомление: тянется за пальцем и,
 * если протянули дальше трети ширины или резко, улетает и закрывается.
 * Жест не доходит до листания дней под ней.
 */
function swipeAway(node, onGone) {
  let id = null;
  let x0 = 0;
  let y0 = 0;
  let dx = 0;
  let t0 = 0;
  let locked = null;
  let moved = false;
  const reset = () => {
    node.style.transition = "transform 280ms cubic-bezier(0.2, 0.9, 0.3, 1), opacity 280ms";
    node.style.transform = "";
    node.style.opacity = "";
  };
  node.addEventListener("pointerdown", (event) => {
    event.stopPropagation();
    id = event.pointerId;
    x0 = event.clientX;
    y0 = event.clientY;
    dx = 0;
    t0 = performance.now();
    locked = null;
    moved = false;
  });
  node.addEventListener("pointermove", (event) => {
    if (event.pointerId !== id) return;
    event.stopPropagation();
    const mx = event.clientX - x0;
    const my = event.clientY - y0;
    if (!locked && Math.hypot(mx, my) > 8) locked = Math.abs(mx) > Math.abs(my) ? "x" : "y";
    if (locked !== "x") return;
    if (!moved) node.setPointerCapture?.(id);
    moved = true;
    dx = mx;
    node.style.transition = "none";
    node.style.transform = `translate3d(${dx}px, 0, 0) rotate(${dx / 60}deg)`;
    node.style.opacity = String(Math.max(0.2, 1 - Math.abs(dx) / node.offsetWidth));
  });
  const end = (event) => {
    if (event.pointerId !== id) return;
    event.stopPropagation();
    id = null;
    if (!moved) return;
    const fast = Math.abs(dx) / Math.max(1, performance.now() - t0) > 0.6;
    if (Math.abs(dx) > node.offsetWidth / 3 || (fast && Math.abs(dx) > 40)) {
      haptic("light");
      onGone();
      const dir = Math.sign(dx) || 1;
      node.style.transition = "transform 260ms cubic-bezier(0.4, 0, 1, 1), opacity 260ms";
      node.style.transform = `translate3d(${dir * (node.offsetWidth + 40)}px, 0, 0) rotate(${dir * 8}deg)`;
      node.style.opacity = "0";
      setTimeout(() => {
        // Место под плашкой схлопывается плавно, а не рывком.
        node.style.transition = "height 240ms ease, margin 240ms ease";
        node.style.height = `${node.offsetHeight}px`;
        node.style.overflow = "hidden";
        requestAnimationFrame(() => {
          node.style.height = "0px";
          node.style.marginTop = "0px";
          node.style.marginBottom = "0px";
        });
        setTimeout(() => node.remove(), 260);
      }, 240);
    } else {
      reset();
    }
  };
  node.addEventListener("pointerup", end);
  node.addEventListener("pointercancel", end);
  // Смахнули — это не нажатие: «Подробнее» не открываем.
  node.addEventListener("click", (event) => {
    if (moved) {
      event.stopPropagation();
      event.preventDefault();
      moved = false;
    }
  }, true);
}

let donorSheet = null;
function openDonor() {
  if (!donorSheet) {
    donorSheet = el("div", "sheet-backdrop donor-sheet-wrap");
    donorSheet.hidden = true;
    donorSheet.addEventListener("click", (event) => {
      if (event.target === donorSheet) closeDonor();
    });
    document.body.append(donorSheet);
  }
  const sheet = el("div", "sheet donor-sheet");
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-modal", "true");
  const hero = el("div", "donor-hero");
  hero.append(
    el("div", "donor-hero-drop", "🩸"),
    el("h2", "", t("Одна сдача — до трёх спасённых жизней")),
    el("p", "", t("Самая добрая акция МГУ. Полчаса твоего времени — чьё-то «завтра»."))
  );
  const section = (title, items) => {
    const box = el("section", "donor-sec");
    box.append(el("h3", "", title));
    const list = el("ul");
    for (const item of items) list.append(el("li", "", item));
    box.append(list);
    return box;
  };
  const when = el("div", "donor-when");
  when.append(
    el("div", "donor-chip", t("📅 9–13 ноября")),
    el("div", "donor-chip", t("📅 16–17 ноября")),
    el("div", "donor-chip donor-chip--wide", t("📍 Ломоносовский проспект, 27к10"))
  );
  const bonus = el("div", "donor-bonus");
  for (const [big, small] of [
    ["1736 ₽", t("компенсация питания на месте")],
    ["1500 ₽", t("премия от ректора студентам и аспирантам МГУ")],
    [t("2 выходных"), t("в день сдачи и в любой другой день года")],
  ]) {
    const card = el("div", "donor-bonus-card");
    card.append(el("b", "", big), el("span", "", small));
    bonus.append(card);
  }
  const close = el("button", "primary", t("Я приду 💪"));
  close.type = "button";
  close.addEventListener("click", () => {
    haptic("success");
    closeDonor();
    toast(t("Не забудь СНИЛС 🩸"));
  });
  // Шапка стоит на месте, листается только содержимое под ней: красная шапка
  // не уезжает, и сверху не остаётся белой полосы размытия.
  const scroll = el("div", "donor-scroll");
  sheet.append(hero, scroll);
  scroll.append(
    when,
    bonus,
    el("p", "donor-note", t("Ещё: денежные компенсации для членов профсоюзной организации МГУ.")),
    section(t("Кто может стать донором"), [
      t("Граждане РФ и иностранцы, легально живущие в РФ больше года"),
      t("От 18 лет (или полностью дееспособные)"),
      t("Вес от 50 кг"),
      t("Абсолютно здоровы — осмотр врача на месте"),
    ]),
    section(t("Что взять с собой"), [
      t("СНИЛС — обязательно!"),
      t("Студентам МГУ: паспорт + студенческий или аспирантский билет"),
      t("Остальным: паспорт (иностранцам — документ о проживании)"),
    ]),
    section(t("Перед сдачей"), [
      t("🚭 Не курить за 1 час"),
      t("🍷 Не пить алкоголь за 2 суток"),
      t("🥗 Лёгкий завтрак без жирного и острого, сладкий чай"),
    ]),
    close
  );
  donorSheet.replaceChildren(sheet);
  // Окно собирается заново при каждом открытии — ручку и жест «смахнуть
  // вниз» (в том числе за красную шапку) вешаем на новое окно.
  addSheetGrab(donorSheet);
  presentSheet(donorSheet);
}

function closeDonor() {
  if (!donorSheet || donorSheet.hidden) return;
  slideSheetAway(donorSheet);
}

/* ---------- Компьютер: без эмодзи ----------
 * На ПК эмодзи смотрятся игрушечно, поэтому интерфейс их не показывает:
 * вычищаем из текста при появлении на странице. Элемент, где был только
 * эмодзи (значок пункта меню), прячем. Поля ввода не трогаем. */
(function pcNoEmoji() {
  const pc = window.matchMedia?.("(min-width: 1100px) and (hover: hover) and (pointer: fine)");
  if (!pc) return;
  const EMOJI = /(?:\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic}|\p{Emoji_Modifier})*|[️⃣])/gu;
  const TEST = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
  const skip = (node) => node.parentElement?.closest("input, textarea, [contenteditable], script, style, svg");
  const clean = (node) => {
    if (node.nodeType !== 3 || !TEST.test(node.data) || skip(node)) return;
    const next = node.data.replace(EMOJI, "").replace(/^\s+(?=\S)/, (m) => (node.previousSibling ? m : "")).replace(/\s{2,}/g, " ");
    if (next === node.data) return;
    node.data = next;
    const host = node.parentElement;
    // Скрываем не только сам опустевший элемент, но и обёртки, в которых
    // кроме него остались лишь украшения (подложки, градиенты, ореолы).
    const empty = (n) => n && !n.textContent.trim() && !n.querySelector("img, svg, canvas, video, input, select, textarea");
    let box = host;
    while (empty(box) && box !== document.body && !box.matches("button, a, [role=button], #lessons, .screen, main")) {
      box.classList.add("pc-emoji-gone");
      box = box.parentElement;
    }
  };
  const walk = (root) => {
    if (root.nodeType === 3) return clean(root);
    if (root.nodeType !== 1) return;
    const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = it.nextNode(); n; n = it.nextNode()) clean(n);
  };
  let observer = null;
  const apply = () => {
    document.body.classList.toggle("pc-no-emoji", pc.matches);
    if (!pc.matches) return observer?.disconnect();
    walk(document.body);
    observer ||= new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === "characterData") clean(m.target);
        else for (const n of m.addedNodes) walk(n);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  };
  if (document.body) apply();
  else document.addEventListener("DOMContentLoaded", apply, { once: true });
  pc.addEventListener?.("change", apply);
})();

/* ---------- Телефон: круглая кнопка Подслушки рядом с нижним баром ----------
 * Подслушка переехала из шапки вниз, справа от капсулы разделов: вход всегда
 * под пальцем, а шапка разгружена. Кнопка в шапке остаётся для компьютера. */
(function forumFab() {
  const src = document.getElementById("forum-btn");
  const tabs = document.getElementById("tabs");
  if (!src || !tabs) return;
  const fab = document.createElement("button");
  fab.type = "button";
  fab.id = "forum-fab";
  fab.className = "forum-fab";
  fab.setAttribute("aria-label", src.getAttribute("aria-label") || "Подслушка");
  fab.innerHTML = '<span class="forum-fab-p">:P</span>';
  fab.innerHTML += '<svg class="forum-fab-pen" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>';
  // В открытой Подслушке та же кнопка — «написать пост» (карандаш).
  fab.addEventListener("click", () => {
    if (document.body.classList.contains("fm-open")) {
      if (document.querySelector("#forum.is-checking")) return;
      haptic("medium");
      return document.querySelector(".fm-page--feed .fm-fab, .fm-fab")?.click();
    }
    src.click();
  });
  document.body.append(fab);
  // Видна вместе с баром и только там, где Подслушка доступна.
  const sync = () => {
    fab.hidden = tabs.hidden || src.hasAttribute("hidden");
    // Место для кнопки оставляем до первого замера панели.
    document.body.classList.toggle("no-fab", src.hasAttribute("hidden"));
  };
  sync();
  new MutationObserver(sync).observe(tabs, { attributes: true, attributeFilter: ["hidden"] });
  new MutationObserver(sync).observe(src, { attributes: true, attributeFilter: ["hidden"] });
  // В обсуждении Подслушки карандаш прячется. Следим за одним классом ленты,
  // без :has() в стилях — тот пересчитывался на каждом кадре анимации.
  let watched = null;
  const watchFeed = () => {
    const feed = document.querySelector(".fm-page--feed");
    if (!feed || feed === watched) return;
    watched = feed;
    const upd = () => document.body.classList.toggle("fab-off", feed.classList.contains("is-under"));
    new MutationObserver(upd).observe(feed, { attributes: true, attributeFilter: ["class"] });
    upd();
  };
  new MutationObserver(watchFeed).observe(document.body, { attributes: true, attributeFilter: ["class"] });
})();


/* Свайп по бару — соседний раздел: вправо — следующий, влево — предыдущий. */
(function tabsSwipe() {
  const bar = document.getElementById("tabs");
  if (!bar) return;
  let start = null;
  let swiped = false;
  bar.addEventListener("pointerdown", (e) => {
    start = { x: e.clientX, y: e.clientY, at: performance.now(), id: e.pointerId };
    swiped = false;
  });
  // Свайп по бару не должен тянуть окно Telegram вниз (сворачивать приложение).
  bar.addEventListener("touchstart", () => {
    try {
      tg?.disableVerticalSwipes?.();
    } catch {}
  }, { passive: true });
  bar.addEventListener("touchmove", (e) => e.cancelable && e.preventDefault(), { passive: false });
  const releaseSwipes = () => setTimeout(syncOverlaySwipes, 400);
  bar.addEventListener("touchend", releaseSwipes, { passive: true });
  bar.addEventListener("touchcancel", releaseSwipes, { passive: true });
  bar.addEventListener("pointerup", (e) => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const quick = performance.now() - start.at < 600;
    start = null;
    if (!quick || Math.abs(dx) < 28 || Math.abs(dx) < Math.abs(dy)) return;
    const tabs = [...bar.querySelectorAll(".tab")].filter((t) => !t.hidden);
    const now = tabs.findIndex((t) => t.classList.contains("tab--on"));
    const next = tabs[Math.max(0, Math.min(tabs.length - 1, now + (dx > 0 ? 1 : -1)))];
    if (!next || next === tabs[now]) return;
    swiped = true;
    openTab(next.dataset.tab);
  });
  bar.addEventListener("pointercancel", () => (start = null));
  // Свайп закончился над кнопкой — её клик не должен открыть другой раздел.
  bar.addEventListener("click", (e) => {
    if (!swiped) return;
    swiped = false;
    e.stopPropagation();
    e.preventDefault();
  }, true);
})();

/* Шапка Telegram — цвета белого блока, пока он у верхнего края, и цвета
   серого фона, когда блок уехал при прокрутке: иначе на стыке белого
   и серого видна полоса, режущая содержимое пополам. */
let headColorNow = "";
function syncHeadColor(force = false) {
  const c = window.__headColors;
  if (!c || !tg?.setHeaderColor) return;
  const bar = document.querySelector("section:not([hidden]) > .bar--schedule");
  // Блок с датой ещё касается верха — шапка белая; уехал целиком — серая.
  const want = bar && bar.getBoundingClientRect().bottom + 22 > 0 ? c.block : c.page;
  if (!force && want === headColorNow) return;
  headColorNow = want;
  try {
    tg.setHeaderColor(want);
  } catch {
    // Старый Telegram — шапка как есть.
  }
}
window.addEventListener("scroll", () => syncHeadColor(), { passive: true });

/* Сколько человек из группы уже в :Расписании — в меню у «Позвать группу». */
function showMembers() {
  const n = notices.members || 0;
  const item = document.querySelector('[data-menu="invite"]');
  if (item) {
    let tag = item.querySelector(".menu-count");
    if (!tag) {
      tag = el("span", "menu-count");
      item.append(tag);
    }
    tag.textContent = n ? t("уже {n}", { n }) : "";
  }
}
