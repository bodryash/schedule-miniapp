import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { openDatabase } from "./d1.mjs";

test("the owner can restore individual themes after a global winter theme", async (t) => {
  globalThis.SCHEDULE_OWN_SERVER = true;
  const { default: worker } = await import("../worker/src/index.js");
  const db = openDatabase(":memory:");
  t.after(() => db.raw.close());
  const schema = readFileSync(new URL("../worker/schema.sql", import.meta.url), "utf8");
  db.raw.exec(schema);
  db.raw.exec(`INSERT INTO themes(target, theme, created) VALUES ('user:2', 'volunteer', '2026-10-01'), ('*', 'mint', '2026-10-01');
    INSERT INTO user_prefs VALUES (2, '{"schedule.glam":"glam"}', 123);`);
  const original = () => [
    db.raw.prepare("SELECT * FROM themes ORDER BY target").all(),
    db.raw.prepare("SELECT * FROM user_prefs").all(),
  ];
  const before = original();
  const env = { STATS: db, OWNER_ID: "1", WEBHOOK_SECRET: "test", BOT_TOKEN: "test" };
  t.mock.method(globalThis, "fetch", async () => Response.json({ ok: true, result: {} }));
  const enabled = async () => (await (await worker.fetch(new Request("http://localhost/winter-theme"), env)).json()).enabled;
  const command = (id, text) => worker.fetch(new Request("http://localhost/", {
    method: "POST",
    headers: { "X-Telegram-Bot-Api-Secret-Token": "test" },
    body: JSON.stringify({ message: { from: { id }, chat: { id, type: "private" }, text } }),
  }), env);
  assert.equal(await enabled(), true);
  await command(2, "/winter off");
  assert.equal(await enabled(), true);
  await command(1, "/winter off");
  await command(1, "/winter off");
  db.raw.exec(schema);
  assert.equal(await enabled(), false);
  await command(1, "/winter on");
  assert.equal(await enabled(), true);
  assert.deepEqual(original(), before);
});
