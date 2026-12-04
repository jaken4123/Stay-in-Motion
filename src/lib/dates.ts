// Calendar math for club reporting. A run's `run_date` is a plain calendar
// date ("YYYY-MM-DD"); "today" and week/goal locks use America/Chicago.
// Weeks run Monday → Sunday.

export const CLUB_TZ = "America/Chicago";
export type ISODate = string; // YYYY-MM-DD

const DAY_MS = 86_400_000;

export function isISODate(s: unknown): s is ISODate {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** Days since 1970-01-01 for a calendar date (timezone-free). */
export function dayNum(d: ISODate): number {
  const [y, m, dd] = d.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, dd) / DAY_MS);
}

export function fromDayNum(n: number): ISODate {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

export function addDays(d: ISODate, n: number): ISODate {
  return fromDayNum(dayNum(d) + n);
}

export function diffDays(a: ISODate, b: ISODate): number {
  return dayNum(a) - dayNum(b);
}

/** 0 = Monday … 6 = Sunday */
export function weekdayIndex(d: ISODate): number {
  // 1970-01-01 was a Thursday (index 3)
  return (((dayNum(d) + 3) % 7) + 7) % 7;
}

export function weekStart(d: ISODate): ISODate {
  return addDays(d, -weekdayIndex(d));
}

export function weekEnd(d: ISODate): ISODate {
  return addDays(weekStart(d), 6);
}

export function monthStart(d: ISODate): ISODate {
  return d.slice(0, 8) + "01";
}

export function daysInMonth(d: ISODate): number {
  const [y, m] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function monthEnd(d: ISODate): ISODate {
  return d.slice(0, 8) + String(daysInMonth(d)).padStart(2, "0");
}

export function addMonths(d: ISODate, n: number): ISODate {
  const [y, m] = d.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  return t.toISOString().slice(0, 10);
}

export function inRange(d: ISODate, from: ISODate, to: ISODate): boolean {
  return d >= from && d <= to; // ISO dates sort lexically
}

/** Calendar date in the club timezone for an instant. */
export function dateInZone(instant: Date, tz = CLUB_TZ): ISODate {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function todayInClub(now: Date = new Date()): ISODate {
  return dateInZone(now);
}

function tzOffsetMs(instant: number, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instant));
  const v = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(v("year"), v("month") - 1, v("day"), v("hour"), v("minute"), v("second"));
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/** The instant local midnight begins on `d` in `tz` (DST-safe). */
export function zonedMidnight(d: ISODate, tz = CLUB_TZ): Date {
  const guess = dayNum(d) * DAY_MS;
  let t = guess - tzOffsetMs(guess, tz);
  t = guess - tzOffsetMs(t, tz);
  return new Date(t);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function fmtShort(d: ISODate): string {
  const [, m, dd] = d.split("-").map(Number);
  return `${MONTHS[m - 1]} ${dd}`;
}

export function fmtDow(d: ISODate): string {
  return DOW[weekdayIndex(d)];
}

export function fmtLong(d: ISODate): string {
  return `${fmtDow(d)} ${fmtShort(d)}`;
}

export function fmtMonth(d: ISODate): string {
  const [y, m] = d.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

export function fmtWeekRange(ws: ISODate): string {
  const we = addDays(ws, 6);
  const sameMonth = ws.slice(0, 7) === we.slice(0, 7);
  return sameMonth
    ? `${fmtShort(ws)}–${Number(we.slice(8))}`
    : `${fmtShort(ws)} – ${fmtShort(we)}`;
}

export const DOW_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
export const DOW_NAMES = DOW;
