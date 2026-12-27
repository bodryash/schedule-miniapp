import { classPeriod, teachingDay, calendarDate } from "./academic-period.js";
import { DEFAULT_TENANT, loadJson } from "./inline.js";

const key = (day, time) => day + "/" + time;
export const validTime = value => typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const normal = s => String(s || "").toLowerCase().replace(/ё/g, "е")
  .replace(/\s*·\s*(проект|draft|project|проект расписания)$/i, "").replace(/\s+/g, " ").trim();
const calendars = new Map();
const TTL = 5 * 60 * 1000;

// Cache only the term, bell times and explicit exceptions. Do not hold
// all university timetables in memory or fetch one file per student.
export function compileCalendar(schedule, tenantId) {
  const period = classPeriod(schedule);
  const bells = new Map((schedule.bells || []).map(b => [b.n, b.start]));
  const weekly = new Set(), dates = new Map();
  for (const l of schedule.lessons || []) if (!l.dates) weekly.add(l.group);
  for (const l of schedule.lessons || []) {
    if (!Array.isArray(l.dates)) continue;
    const start = l.start || bells.get(l.slot);
    if (!start) continue;
    for (const day of l.dates) {
      if (weekly.has(l.group) && teachingDay(period, day)) continue;
      if (l.cancelOn?.includes(day)) continue;
      if (!dates.has(l.group)) dates.set(l.group, new Set());
      dates.get(l.group).add(key(day, start));
    }
  }
  const groups = new Map((schedule.groups || []).map(g => [g.id,{...g, tenant:tenantId}]));
  return { period, bells, weekly, dates, tenantId, groups };
}

async function calendarData(path) {
  const local = globalThis.SCHEDULE_READ_DATA?.("data/" + path);
  return local || await loadJson(path);
}

export async function calendarFor(grp) {
  if (!grp || grp === "planner") return null;
  const slash = grp.indexOf("/");
  const id = slash > 0 ? grp.slice(0, slash) : DEFAULT_TENANT;
  const cached = calendars.get(id);
  if (cached && Date.now() - cached.time < TTL) return cached.value;
  const value = (async () => {
    const tenants = await calendarData("tenants.json");
    const tenant = tenants.find(t => t.id === id);
    if (!tenant) return null;
    const source = await calendarData((tenant.path ? tenant.path + "/" : "") + "schedule.json");
    if (!Array.isArray(source?.lessons)) return null;
    return compileCalendar(source, id);
  })();
  const entry = { time: Date.now(), value };
  calendars.set(id, entry);
  if (calendars.size > 180) calendars.delete(calendars.keys().next().value);
  try {
    const result = await value;
    if (!result && calendars.get(id) === entry) calendars.delete(id);
    return result;
  } catch {
    if (calendars.get(id) === entry) calendars.delete(id);
    return null;
  }
}

export function groupCode(grp) {
  return String(grp || "").slice(String(grp || "").indexOf("/") + 1);
}

export function readEvents(json, day) {
  if (!json) return [];
  try {
    const all = typeof json === "string" ? JSON.parse(json) : json;
    return Array.isArray(all) ? all.filter(e => e?.day === day && e.subject) : [];
  } catch { return []; }
}

export async function sessionForDay(db, uid, grp, day) {
  const row = await db.prepare("SELECT events FROM study_session WHERE uid=? AND grp=?")
    .bind(uid, grp).first().catch(() => null);
  return readEvents(row?.events, day);
}

// Never turn an old weekly plan into a January lesson. Only the sender's
// own selected session events or an explicit date for this group can survive.
// A regular subject occupying an exam slot must not be announced instead.
export function filterPlan(calendar, grp, day, rows, events = []) {
  if (!calendarDate(day) || !grp || grp === "planner") return [];
  const group = groupCode(grp);
  const regular = calendar?.weekly.has(group) && teachingDay(calendar.period, day);
  const exceptions = calendar?.dates.get(group);
  const result = [], seen = new Set();
  for (const row of rows) {
    if (row.day !== day || !validTime(row.start) || !row.subject) continue;
    const same = events.filter(e => e.day === day && e.start === row.start);
    const exact = same.find(e => normal(e.subject) === normal(row.subject));
    const assessment = exact || (!regular && same.length === 1 ? same[0] : null);
    if (!assessment && !regular && !exceptions?.has(key(day, row.start))) continue;
    const item = assessment ? { ...row, kind: assessment.kind,
      subject: exact ? row.subject : assessment.subject,
      room: assessment.room || (exact ? row.room : ""), end: assessment.end || "" } : row;
    const id = key(day, item.start) + "/" + item.subject;
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(item);
  }
  return result;
}

export function titledLesson(item) {
  const kind = {exam:"Экзамен", credit:"Зачёт", consult:"Консультация", other:"Аттестация"}[item.kind];
  return kind && !normal(item.subject).startsWith(normal(kind)) ? kind + " · " + item.subject : item.subject;
}
