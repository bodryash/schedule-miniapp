import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { POST_MAX } from "../worker/src/forum.js";

export const RASPNOTE_TOPIC_PATH = "/admin/raspnote/discussion";
const CHANNEL = "raspnote";

export async function raspnoteDiscussion(req, db, botToken, readBody) {
  const signed = /^(\d{10})\.([a-f0-9]{64})$/.exec(req.headers["x-raspnote-signature"] || "");
  if (!signed || Math.abs(Date.now() / 1000 - Number(signed[1])) > 120) {
    return { status: 404, json: { ok: false } };
  }
  const body = await readBody(req);
  // Отдельная подпись запроса. Токен бота остаётся на клиенте и сервере.
  const expected = createHmac("sha256", botToken)
    .update(`POST ${RASPNOTE_TOPIC_PATH}\n${signed[1]}\n`)
    .update(body)
    .digest();
  if (!timingSafeEqual(expected, Buffer.from(signed[2], "hex"))) {
    return { status: 404, json: { ok: false } };
  }

  let text;
  try {
    text = JSON.parse(body.toString("utf8"))?.text;
  } catch {
    // Некорректное тело обрабатывается так же, как отсутствующий текст.
  }
  if (typeof text !== "string" || !text.trim() || text !== text.trim() || text.length > POST_MAX) {
    return { status: 400, json: { ok: false, error: `Expected 1–${POST_MAX} characters of post text` } };
  }

  const key = "raspnote:discussion:" + createHash("sha256").update(text).digest("hex");
  const getSetting = db.prepare("SELECT value FROM forum_settings WHERE key = ?");
  const getPost = db.prepare("SELECT id, text, hidden, username FROM forum_posts WHERE id = ?");
  db.exec("BEGIN IMMEDIATE");
  try {
    let result;
    if ((getSetting.get("forum_on")?.value ?? "1") !== "1" || getSetting.get("forum_access")?.value !== "all") {
      result = { status: 409, json: { ok: false, error: "Discussion forum is not open to readers" } };
    } else {
      let id = getSetting.get(key)?.value;
      if (!id) {
        const post = db.prepare(
          "INSERT INTO forum_posts (tg_id, name, username, anon, text, created) VALUES (0, ?, ?, 0, ?, ?) RETURNING id"
        ).get("@" + CHANNEL, CHANNEL, text, new Date().toISOString());
        id = String(post.id);
        db.prepare("INSERT INTO forum_settings (key, value) VALUES (?, ?)").run(key, id);
      }
      const post = getPost.get(id);
      result = post?.hidden === 0 && post.username === CHANNEL && post.text === text
        ? { status: 200, json: { ok: true, id: post.id, text: post.text } }
        : { status: 409, json: { ok: false, error: "Discussion is unavailable or its text has changed" } };
    }
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
