/**
 * "Today" is the day on the phone.
 *
 * Petwell used to take the date from the UTC clock. At 8:30 in the evening in
 * California that clock already reads tomorrow, so a log made then was filed
 * under tomorrow, while the schedule checklist, which counted the phone's own
 * day, still showed today's tasks. The Timeline had a third rule of its own
 * and called this afternoon's logs "Yesterday".
 *
 * What must hold, in every time zone:
 *   - the date of "now" is the phone's calendar date;
 *   - a stored instant (a symptom check's created_at) is shown on the phone's
 *     calendar date for that instant, and a stored calendar date is left alone;
 *   - day arithmetic is in calendar days, so a 23-hour or 25-hour day at a
 *     clock change is still one day;
 *   - a day is "Today" from its first minute to its last;
 *   - Home, the Timeline, logging and the checklist all take the date from the
 *     same place.
 *
 * Run: bun tests/localDate.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { URL } from "node:url";

import {
  addCalendarDays,
  calendarDaysBetween,
  dayHeading,
  localDateIso,
  localDateOfInstant,
  startOfLocalDay,
} from "../lib/localDate";

/** Run `body` with the process in `zone`, and make sure the runtime really moved there. */
function inZone<T>(zone: string, expectOffsetMinutes: number, body: () => T): T {
  const before = process.env.TZ;
  process.env.TZ = zone;
  try {
    // Offsets are checked against a winter instant, so they are standard time.
    assert.equal(new Date("2026-12-02T04:30:00Z").getTimezoneOffset(), expectOffsetMinutes, `the runtime did not switch to ${zone}`);
    return body();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}
const LA = ["America/Los_Angeles", 480] as const;
const TOKYO = ["Asia/Tokyo", -540] as const;
const UTC = ["UTC", 0] as const;
const KOLKATA = ["Asia/Kolkata", -330] as const;
const KIRITIMATI = ["Pacific/Kiritimati", -840] as const;
const PAGO_PAGO = ["Pacific/Pago_Pago", 660] as const;
const HAVANA = ["America/Havana", 300] as const;
const ZONES: readonly (readonly [string, number])[] = [LA, TOKYO, UTC, KOLKATA, KIRITIMATI, PAGO_PAGO, HAVANA];

// ── The reported case: an evening in California ─────────────────────────────
const eveningInCalifornia = new Date("2026-12-02T04:30:00Z"); // 8:30 pm on December 1
assert.equal(eveningInCalifornia.toISOString().slice(0, 10), "2026-12-02", "the UTC clock already reads tomorrow");
inZone(...LA, () => {
  assert.equal(localDateIso(eveningInCalifornia), "2026-12-01", "an evening log in California is filed under today");
  assert.equal(localDateIso(new Date("2026-12-02T07:59:59Z")), "2026-12-01", "the last second of the day is still that day");
  assert.equal(localDateIso(new Date("2026-12-02T08:00:00Z")), "2026-12-02", "midnight on the phone starts the next day");
  assert.equal(localDateIso(new Date("2026-01-05T20:00:00Z")), "2026-01-05", "months and days are two digits");
});
// And the other way round: a morning east of UTC is already tomorrow there.
inZone(...TOKYO, () => assert.equal(localDateIso(new Date("2026-12-01T22:30:00Z")), "2026-12-02", "7:30 am in Tokyo on the 2nd"));
inZone(...UTC, () => assert.equal(localDateIso(eveningInCalifornia), "2026-12-02"));
inZone(...KOLKATA, () => assert.equal(localDateIso(new Date("2026-12-01T18:29:59Z")), "2026-12-01", "a half-hour zone, one second before midnight"));
inZone(...KOLKATA, () => assert.equal(localDateIso(new Date("2026-12-01T18:30:00Z")), "2026-12-02", "a half-hour zone, at midnight"));
inZone(...KIRITIMATI, () => assert.equal(localDateIso(new Date("2026-12-01T10:00:00Z")), "2026-12-02", "fourteen hours ahead of UTC"));
inZone(...PAGO_PAGO, () => assert.equal(localDateIso(new Date("2026-12-02T10:59:00Z")), "2026-12-01", "eleven hours behind UTC"));
console.log("PASS the date of now is the phone's calendar date, in seven time zones");

// ── A stored instant, and a stored calendar date ────────────────────────────
inZone(...LA, () => {
  assert.equal(localDateOfInstant("2026-12-02T03:00:00Z"), "2026-12-01", "a symptom check made at 7 pm is dated that evening's date");
  assert.equal(localDateOfInstant("2026-12-02T03:00:00+00:00"), "2026-12-01", "the form the database sends");
  assert.equal(localDateOfInstant("2026-12-02T03:00:00.123456+00:00"), "2026-12-01");
  // A calendar date is not an instant. Read as one it would be midnight UTC,
  // which is the afternoon before in California.
  assert.equal(localDateOfInstant("2026-12-01"), "2026-12-01", "a stored calendar date is left exactly as it is");
  assert.equal(localDateOfInstant("not a date"), null);
  assert.equal(localDateOfInstant(""), null);
  assert.equal(localDateOfInstant("2026-13-45"), null, "a date that does not exist is not a date");
});
inZone(...TOKYO, () => assert.equal(localDateOfInstant("2026-12-01T22:30:00Z"), "2026-12-02"));
console.log("PASS a stored instant is dated on the phone's calendar, and a stored calendar date is left alone");

// ── Calendar arithmetic ─────────────────────────────────────────────────────
for (const zone of ZONES) inZone(zone[0], zone[1], () => {
  const [name] = zone;
  assert.equal(calendarDaysBetween("2026-12-01", "2026-12-01"), 0, name);
  assert.equal(calendarDaysBetween("2026-11-30", "2026-12-01"), 1, name);
  assert.equal(calendarDaysBetween("2026-12-02", "2026-12-01"), -1, name);
  assert.equal(calendarDaysBetween("2025-12-31", "2026-01-01"), 1, name);
  assert.equal(calendarDaysBetween("2024-02-28", "2024-03-01"), 2, `${name}: a leap day counts`);
  // The clock changes in the United States on these two weekends in 2026, and in
  // Cuba on the first of them at midnight itself. One of these days is 23 hours
  // long and one is 25. Each is still one day.
  assert.equal(calendarDaysBetween("2026-03-07", "2026-03-09"), 2, `${name}: across the spring clock change`);
  assert.equal(calendarDaysBetween("2026-10-31", "2026-11-02"), 2, `${name}: across the autumn clock change`);
  assert.equal(calendarDaysBetween("2026-03-07", "2026-03-08"), 1, name);
  assert.equal(calendarDaysBetween("nope", "2026-12-01"), null, name);
  assert.equal(calendarDaysBetween("2026-12-01", "2026-02-30"), null, name);

  assert.equal(addCalendarDays("2026-12-01", -14), "2026-11-17", name);
  assert.equal(addCalendarDays("2026-12-31", 1), "2027-01-01", name);
  assert.equal(addCalendarDays("2026-03-09", -2), "2026-03-07", `${name}: back across the clock change`);
  assert.equal(addCalendarDays("2026-03-01", -1), "2026-02-28", name);
  assert.equal(addCalendarDays("nope", 1), null, name);

  // The start of a day is its first instant on this phone: that day's date from
  // then on, and the day before's a moment earlier. In Havana on March 8 the
  // clock goes from midnight straight to one, so the day has no 00:00 at all.
  for (const day of ["2026-12-01", "2026-03-08", "2026-11-01", "2026-01-01"]) {
    const start = startOfLocalDay(day);
    assert.ok(start, `${name}: ${day} has a start`);
    assert.equal(localDateIso(start), day, `${name}: the start of ${day} is on ${day}`);
    assert.equal(localDateIso(new Date(start.getTime() - 1)), addCalendarDays(day, -1), `${name}: and a moment earlier is the day before`);
  }
  assert.equal(startOfLocalDay("2026-02-30"), null, name);
});
inZone(...LA, () => assert.equal(startOfLocalDay("2026-12-01")?.toISOString(), "2026-12-01T08:00:00.000Z", "midnight in California is 8 am UTC in winter"));
inZone(...TOKYO, () => assert.equal(startOfLocalDay("2026-12-01")?.toISOString(), "2026-11-30T15:00:00.000Z"));
console.log("PASS days are counted on the calendar, across clock changes, leap days and year ends, in seven time zones");

// ── What the Timeline calls a day ───────────────────────────────────────────
for (const zone of ZONES) inZone(zone[0], zone[1], () => {
  const [name] = zone;
  assert.equal(dayHeading("2026-12-01", "2026-12-01"), "Today · December 1", name);
  assert.equal(dayHeading("2026-11-30", "2026-12-01"), "Yesterday · November 30", name);
  assert.equal(dayHeading("2026-11-29", "2026-12-01"), "November 29", name);
  assert.equal(dayHeading("2025-12-31", "2026-01-01"), "Yesterday · December 31", name);
  // A date after today is a date. It is never called today.
  assert.equal(dayHeading("2026-12-02", "2026-12-01"), "December 2", name);
  assert.equal(dayHeading("garbled", "2026-12-01"), "garbled", `${name}: something that is not a date is shown as it is`);
});
console.log("PASS a day is Today from its first minute to its last, whatever the hour and wherever the phone is");

// ── One source for the date ─────────────────────────────────────────────────
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
/** Code without comments, so a comment may describe the old rule. */
const code = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");

const provider = code(read("../providers/PetProvider.tsx"));
assert.ok(/useLocalToday\(\)/.test(provider), "the provider's today follows the phone's calendar");
assert.ok(!/toISOString\(\)\.slice\(0, ?10\)/.test(provider), "the provider no longer cuts the date out of the UTC clock");

const hook = code(read("../hooks/useLocalToday.ts"));
assert.ok(/localDateIso\(/.test(hook), "the hook reads the phone's calendar date");
assert.ok(/setInterval\(/.test(hook) && /AppState\.addEventListener\("change"/.test(hook),
  "it notices midnight while the app is open, and on coming back to the app");

const timelineScreen = code(read("../app/(tabs)/timeline.tsx"));
assert.ok(/dayHeading\(date, todayIso\)/.test(timelineScreen), "the Timeline heads each day by the same today the logs are dated with");
assert.ok(!/formatDateHeader|TODAY_ISO/.test(timelineScreen), "its own rule for today, which called this afternoon's logs yesterday, is gone");

const home = code(read("../app/(tabs)/index.tsx"));
assert.ok(/localDateOfInstant\(check\.createdAt\)/.test(home), "Home dates a symptom check on the phone's calendar");
assert.ok(!/createdAt\.slice\(0, ?10\)/.test(home) && !/T00:00:00Z/.test(home), "and no longer reads dates off the UTC clock");
assert.ok(/occurrenceRange\(1\)/.test(home), "Home's care tasks are the checklist's day");

const schedules = code(read("../services/careScheduleService.ts"));
assert.ok(/export function occurrenceRange[\s\S]{0,120}localDateIso\(\)[\s\S]{0,60}startOfLocalDay\(today\)/.test(schedules),
  "the checklist's day starts at the same local midnight");

const sharedPet = code(read("../app/shared-pet/[id].tsx"));
assert.ok(/localDateIso\(\)/.test(sharedPet) && !/function todayIso\(/.test(sharedPet), "the sitter's view uses the same date, not a copy of the rule");

// Nothing else that the owner sees takes a date from the UTC clock.
for (const path of ["../lib/programs/store.ts", "../lib/report/compile.ts", "../app/log.tsx", "../app/scan-result.tsx", "../app/food-result.tsx",
  "../app/triage-result.tsx", "../app/toxin-detail.tsx", "../app/health-score.tsx", "../app/vet-report.tsx", "../components/VetVisitActions.tsx"]) {
  const source = code(read(path));
  assert.ok(!/new Date\(\)\.toISOString\(\)\.slice\(0, ?10\)/.test(source), `${path} does not cut today out of the UTC clock`);
  assert.ok(!/generatedAt\.slice\(0, ?10\)/.test(source), `${path} does not cut a date out of a UTC timestamp`);
}
console.log("PASS Home, the Timeline, logging, the checklist and the sitter's view take the date from one place");
