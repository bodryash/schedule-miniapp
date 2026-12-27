// Private operator views only. Never enrich public/anonymous content.
export function handle(person) {
  const value = String(person?.username || "").trim().replace(/^@/, "");
  return /^[a-z0-9_]{1,32}$/i.test(value) ? "@" + value : "без username";
}
function nameOf(person) {
  const raw = person?.name || [person?.first_name, person?.last_name].filter(Boolean).join(" ");
  // Do not let a display name masquerade as the sender marker used by replies.
  const name = String(raw).replace(/[\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/\s+/g, " ").replace(/·\s*id\s*(?=\d)/gi, "· ").trim();
  return [...name].slice(0, 72).join("") || "Без имени";
}
export function sender(person, { html = false, link = false, code = false } = {}) {
  const raw = String(person?.tg_id ?? person?.id ?? "");
  const id = /^[1-9]\d{0,15}$/.test(raw) && Number.isSafeInteger(Number(raw)) ? raw : "";
  let name = nameOf(person);
  if (html || link || code) name = name.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  if (link && id) name = `<a href="tg://user?id=${id}">${name}</a>`;
  const marker = id && "id " + (code ? `<code>${id}</code>` : id);
  return [name, handle(person), marker].filter(Boolean).join(" · ");
}

// A Telegram reply to a single support ticket is addressed to its author.
// Never pick a number from the quoted body, bulk reports or forwarded text.
export function replyRecipient(message, env) {
  const parent = message?.reply_to_message;
  if (!parent?.text || message.chat?.type !== "private" || !env.OWNER_ID ||
      String(message.from?.id) !== String(env.OWNER_ID) || message.chat.id !== message.from.id ||
      !parent.from?.is_bot || String(parent.from.id) !== String(env.BOT_TOKEN).split(":")[0] ||
      parent.forward_origin || parent.forward_date || parent.forward_from || parent.is_automatic_forward) return;
  const [first, second] = parent.text.split("\n", 2);
  const line = /^(?:💬 |📥 Расписание для нового факультета от )/u.test(first) ? first :
    /^🤖 .+ МСК$/u.test(first) ? second : "";
  const id = line?.match(/· id ([1-9]\d{2,15})$/)?.[1];
  if (id && Number.isSafeInteger(Number(id)) && id !== String(env.OWNER_ID)) return id;
}
