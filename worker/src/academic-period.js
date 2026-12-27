// The academic period belongs to the faculty. A calendar week can extend
// into the holidays, and a dated class or exam can outlive the regular term.
export function calendarDate(value) {
  if (typeof value !== "string") return "";
  const day = value.trim().replace(/^(\d{2})\.(\d{2})\.(\d{4})$/, "$3-$2-$1");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return "";
  const ms = Date.parse(day);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === day ? day : "";
}

const periods = new WeakMap();
export function classPeriod(schedule) {
  if (!schedule) return { from: "", to: "", weeks: [] };
  if (periods.has(schedule)) return periods.get(schedule);
  const weeks = (schedule.weeks || []).filter(w => w?.from && w.to);
  const from = calendarDate(schedule.meta?.period?.from) || weeks[0]?.from || "";
  const to = calendarDate(schedule.meta?.period?.to) || weeks.at(-1)?.to || "";
  const range = { from, to, weeks };
  periods.set(schedule, range);
  return range;
}

export function classPeriodEnd(schedule) {
  return classPeriod(schedule).to;
}

export function teachingDay({ from, to, weeks }, day) {
  return (!from || day >= from) && (!to || day <= to) &&
    (!weeks?.length || weeks.some(w => w.from <= day && day <= w.to));
}

export function weeklyAllowed(schedule, day) {
  return teachingDay(classPeriod(schedule), day);
}
