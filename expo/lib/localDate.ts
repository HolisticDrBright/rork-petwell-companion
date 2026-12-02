/**
 * Calendar days, as the person holding the phone counts them.
 *
 * A log is filed under a day, and "today" is whatever day it is where the
 * phone is. Petwell used to take that from the UTC clock, which is already on
 * tomorrow by late afternoon in California and still on yesterday in the
 * morning in Tokyo. Everything that needs a day now gets it from here.
 *
 * A day is written yyyy-mm-dd and is a calendar date, not an instant. Two rules
 * keep the two apart:
 *   - an instant becomes a day by asking the phone's clock what date it was
 *     there (`localDateIso`, `localDateOfInstant`);
 *   - arithmetic on days is done on the calendar, never by adding 24 hours,
 *     because the day the clocks change is 23 or 25 hours long.
 *
 * Pure, so it can be tested without a phone.
 */

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const two = (n: number) => String(n).padStart(2, "0");

/** The year, month and day of a yyyy-mm-dd date that exists. Null for anything else, February 30 included. */
function parts(day: string): [number, number, number] | null {
  const match = DAY.exec(day);
  if (!match) return null;
  const [year, month, date] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const probe = new Date(Date.UTC(year, month - 1, date));
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === date ? [year, month, date] : null;
}

/** The calendar date on this phone at `at`. With no argument, today. */
export function localDateIso(at: Date = new Date()): string {
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

/**
 * The calendar date, on this phone, of something the server stored.
 *
 * A stored instant ("2026-12-02T03:00:00+00:00") is the date it was here at
 * that moment. A stored calendar date ("2026-12-01") is already a day and is
 * returned as it is: read as an instant it would mean midnight UTC, which is
 * the afternoon before in California.
 */
export function localDateOfInstant(stored: string): string | null {
  if (DAY.test(stored)) return parts(stored) ? stored : null;
  if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(stored)) return null;
  // The database writes microseconds and may put a space where the T goes.
  // Not every phone's date parser takes either, so both are put in the plain form first.
  const at = new Date(stored.replace(" ", "T").replace(/(\.\d{3})\d+/, "$1"));
  return Number.isFinite(at.getTime()) ? localDateIso(at) : null;
}

/**
 * The first instant of a day on this phone. That is midnight, except on the
 * rare day in a few places where the clocks go forward at midnight itself and
 * the day starts at one.
 */
export function startOfLocalDay(day: string): Date | null {
  const date = parts(day);
  if (!date) return null;
  const start = new Date(date[0], date[1] - 1, date[2]);
  // Where midnight does not exist a date library may land an hour before it,
  // on the previous day. Step forward until the instant is on the day asked for.
  for (let nudge = 0; nudge < 3 && localDateIso(start) !== day; nudge++) start.setTime(start.getTime() + 3_600_000);
  return localDateIso(start) === day ? start : null;
}

/** Whole calendar days from `earlier` to `later`. Negative when `later` comes first. Null when either is not a date. */
export function calendarDaysBetween(earlier: string, later: string): number | null {
  const [from, to] = [parts(earlier), parts(later)];
  if (!from || !to) return null;
  return Math.round((Date.UTC(to[0], to[1] - 1, to[2]) - Date.UTC(from[0], from[1] - 1, from[2])) / 86_400_000);
}

/** The day `delta` calendar days after `day` (before it, when negative). */
export function addCalendarDays(day: string, delta: number): string | null {
  const date = parts(day);
  if (!date) return null;
  const moved = new Date(Date.UTC(date[0], date[1] - 1, date[2] + delta));
  return `${moved.getUTCFullYear()}-${two(moved.getUTCMonth() + 1)}-${two(moved.getUTCDate())}`;
}

/**
 * What a day is called at the head of a list: "Today · December 1",
 * "Yesterday · November 30", or the date alone. It compares calendar dates, so
 * a day is Today from its first minute to its last. A date after `today` is
 * only ever its date.
 */
export function dayHeading(day: string, today: string): string {
  const date = parts(day);
  if (!date) return day;
  const label = `${MONTHS[date[1] - 1]} ${date[2]}`;
  const ago = calendarDaysBetween(day, today);
  if (ago === 0) return `Today · ${label}`;
  if (ago === 1) return `Yesterday · ${label}`;
  return label;
}
