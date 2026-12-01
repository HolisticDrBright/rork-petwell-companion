/**
 * Home: the status line and the closed feed.
 *
 * Two promises are held here.
 *
 * The status line says only what the pet's own records support. With no score
 * it says Petwell is still learning, and never shows a number in a score's
 * place. It is built by fixed templates from data the app already has.
 *
 * The home feed shows four kinds of thing and no others: the status line, a
 * care task, a nudge, an event from the record. A promotion is not one of the
 * four, and this file is where adding a fifth fails: at run time, in the type
 * checker, and in the source of the home screen itself.
 *
 * Run: bun tests/homeFeed.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { URL } from "node:url";

import { computeHealthScore } from "../lib/health/score";
import {
  HOME_FEED_TYPES,
  admitHomeFeedItems,
  assertHomeFeedItem,
  buildHomeFeed,
  careTaskItems,
  isHomeFeedItem,
  recordEventItems,
  taskProgress,
  type HomeFeedItem,
} from "../lib/home/feed";
import { HOME_SHORTCUTS } from "../lib/home/shortcuts";
import {
  OPEN_WATCH_DAYS,
  composeStatusLine,
  openWatchItems,
  readScore,
  watchItemsFromTimeline,
  type ScoreReading,
  type StatusLineInput,
  type WatchItem,
} from "../lib/home/statusLine";
import type { CareItem, TimelineEntry, UpcomingItem } from "../types/pet";

const TODAY = "2026-12-01";
const PETS = {
  cat: { name: "Luna", species: "cat", weightLb: 9, ageYears: 4, conditions: [] as string[] },
  dog: { name: "Buddy", species: "dog", weightLb: 60, ageYears: 4, conditions: [] as string[] },
} as const;

let entryId = 0;
const log = (category: TimelineEntry["category"], date: string, title: string, value?: number, extra: Partial<TimelineEntry> = {}): TimelineEntry =>
  ({ id: `e${++entryId}`, petId: "p", date, time: "09:00", category, title, value, ...extra });

const ready = (overall: number | null, confidence: "low" | "medium" | "high" = "low", loggedSystems = overall === null ? 0 : 2): ScoreReading =>
  ({ state: "ready", overall, confidence, loggedSystems, band: overall === null ? "insufficient" : "good" });
const saved = (date: string, overall: number, confidence: "low" | "medium" | "high" | null = "medium"): StatusLineInput["history"][number] =>
  ({ date, overall, confidence });
const input = (over: Partial<StatusLineInput> & { petName: string }): StatusLineInput =>
  ({ today: TODAY, score: ready(null), history: [], watch: [], tasks: null, ...over });

// ── No score: the learning copy, and never a number ─────────────────────────
for (const species of ["cat", "dog"] as const) {
  const pet = PETS[species];
  const none = computeHealthScore(pet, [], undefined, TODAY);
  assert.equal(none.overall, null, `${species}: a pet with no logs has no score`);

  const learning = composeStatusLine(input({ petName: pet.name, score: readScore(none, { loading: false, failed: false }) }));
  assert.deepEqual(learning.sentences, [`Still learning ${pet.name}’s baseline.`], `${species}: no score gives the learning copy`);
  assert.equal(learning.hasScore, false);
  assert.ok(!/\d/.test(learning.text), `${species}: and no number anywhere in it`);

  // One logged system is still not a score. Neither is an old saved one.
  const one = computeHealthScore(pet, [log("stool", "2026-11-30", "Stool check", 7)], undefined, TODAY);
  assert.equal(one.overall, null);
  const stillLearning = composeStatusLine(input({
    petName: pet.name, score: readScore(one, { loading: false, failed: false }), history: [saved("2026-11-20", 88, "high")],
  }));
  assert.equal(stillLearning.sentences[0], `Still learning ${pet.name}’s baseline.`);
  assert.ok(!/\d/.test(stillLearning.sentences[0]), `${species}: an earlier saved score is not shown in today's place`);

  // Logs that failed to load are not the same as no logs.
  const failed = composeStatusLine(input({
    petName: pet.name, score: readScore(none, { loading: false, failed: true }), history: [saved("2026-11-20", 88, "high")],
  }));
  assert.equal(failed.sentences[0], `${pet.name}’s logs didn’t load, so there is no score to show.`);
  assert.notEqual(failed.sentences[0], learning.sentences[0], `${species}: "we could not read the logs" is not "there are too few"`);
  assert.ok(!/\d/.test(failed.sentences[0]) && failed.hasScore === false);

  // While the logs are on their way, nothing is claimed at all.
  const loading = composeStatusLine(input({ petName: pet.name, score: readScore(none, { loading: true, failed: false }), tasks: { done: 1, total: 2 } }));
  assert.deepEqual(loading.sentences, []);
  assert.equal(loading.pending, true);
}
console.log("PASS no score reads as still learning, a failed load says so, and neither shows a number");

// ── A real score: the number the breakdown shows, with its basis ────────────
for (const species of ["cat", "dog"] as const) {
  const pet = PETS[species];
  const two = [log("stool", "2026-11-30", "Stool check", 8), log("activity", "2026-11-29", "Evening walk", 6)];
  const low = computeHealthScore(pet, two, undefined, TODAY);
  assert.ok(low.overall !== null && low.confidence === "low" && low.loggedSignals === 2);
  const lowLine = composeStatusLine(input({
    petName: pet.name, score: readScore(low, { loading: false, failed: false }), history: [saved("2026-11-24", 40, "high")],
  }));
  assert.equal(lowLine.sentences[0], `${pet.name}’s health score is ${low.overall} so far, from 2 logged areas.`,
    `${species}: thin coverage is stated, and no trend is drawn from it`);
  assert.equal(lowLine.hasScore, true);

  const four = [
    ...two, log("skin", "2026-11-28", "Itch check", 2),
    log("weight", "2026-11-27", "Weigh-in", pet.weightLb), log("weight", "2026-11-01", "Weigh-in", pet.weightLb),
  ];
  const medium = computeHealthScore(pet, four, undefined, TODAY);
  assert.ok(medium.overall !== null && medium.confidence === "medium" && medium.loggedSignals === 4);
  const reading = readScore(medium, { loading: false, failed: false });
  const line = (history: StatusLineInput["history"]) => composeStatusLine(input({ petName: pet.name, score: reading, history })).sentences[0];
  const n = medium.overall;
  assert.equal(line([]), `${pet.name}’s health score is ${n}.`, `${species}: with nothing to compare against, no trend is claimed`);
  assert.equal(line([saved("2026-11-24", n - 5)]), `${pet.name}’s health score is ${n}, up 5 since Nov 24.`);
  assert.equal(line([saved("2026-11-24", n + 9, "high")]), `${pet.name}’s health score is ${n}, down 9 since Nov 24.`);
  assert.equal(line([saved("2026-11-24", n + 2)]), `${pet.name}’s health score is ${n}, steady since Nov 24.`);
  assert.equal(line([saved("2026-11-24", n - 2)]), `${pet.name}’s health score is ${n}, steady since Nov 24.`);
  assert.equal(line([saved("2026-11-24", n - 3)]), `${pet.name}’s health score is ${n}, up 3 since Nov 24.`);
  // The comparison is with the last day before today that has a saved score.
  assert.equal(line([saved("2026-11-10", 10), saved("2026-11-29", n - 4), saved(TODAY, 1)]),
    `${pet.name}’s health score is ${n}, up 4 since Nov 29.`, `${species}: today's own saved score is not "before"`);
  assert.equal(line([saved("2026-10-20", n - 20)]), `${pet.name}’s health score is ${n}.`,
    `${species}: a score from more than 30 days ago is too old to call a trend`);
  // Both ends of a comparison need coverage. An earlier score that rested on
  // two or three logged areas, or on an unrecorded number of them, measured
  // something else, and the difference from it is not a trend.
  assert.equal(line([saved("2026-11-24", n - 30, "low")]), `${pet.name}’s health score is ${n}.`,
    `${species}: no trend is drawn from an earlier score with thin coverage`);
  assert.equal(line([saved("2026-11-24", n - 30, null)]), `${pet.name}’s health score is ${n}.`,
    `${species}: no trend is drawn from an earlier score whose coverage is not recorded`);
  assert.equal(line([{ date: "2026-11-24", overall: n - 30 }]), `${pet.name}’s health score is ${n}.`,
    `${species}: a saved score with no coverage field is treated as unrecorded`);
  assert.equal(line([saved("2026-11-20", n - 6, "high"), saved("2026-11-27", n - 30, "low")]),
    `${pet.name}’s health score is ${n}, up 6 since Nov 20.`, `${species}: a thin score in between is passed over, not compared with`);
}
console.log("PASS a score is shown as computed, thin coverage is said, and a trend needs coverage and a recent earlier score");

// ── Watch items from symptom checks ─────────────────────────────────────────
const watch = (id: string, label: string, urgency: WatchItem["urgency"], date: string): WatchItem => ({ id, label, urgency, date });
assert.equal(OPEN_WATCH_DAYS, 14);
const opened = openWatchItems([
  watch("old", "Low energy", "red", "2026-11-16"), // 15 days: no longer shown
  watch("edge", "Not eating", "green", "2026-11-17"), // 14 days: still shown
  watch("recent", "Vomiting", "green", "2026-11-28"),
  watch("urgent", "Limping or stiffness", "orange", "2026-11-20"),
], TODAY);
assert.deepEqual(opened.map(item => item.id), ["urgent", "recent", "edge"], "most urgent first, then newest; older than the window is dropped");

for (const species of ["cat", "dog"] as const) {
  const name = PETS[species].name;
  const second = (over: Partial<StatusLineInput>) => composeStatusLine(input({ petName: name, ...over })).sentences[1];
  assert.equal(second({ watch: [watch("a", "Vomiting", "green", "2026-11-28")] }), "Symptom check Nov 28: Vomiting, monitor at home.");
  assert.equal(second({ watch: [watch("a", "Digestive / diarrhea", "amber", "2026-12-01")] }), "Symptom check Dec 1: Digestive / diarrhea, book vet soon.");
  assert.equal(second({ watch: [watch("a", "Something else", "red", "2026-11-30"), watch("b", "Vomiting", "green", "2026-11-30")] }),
    "Symptom check Nov 30: Something else, emergency now, plus 1 more.");
  assert.equal(second({ watch: [watch("a", "Vomiting", "green", "2026-11-01")] }), undefined, `${species}: a check from a month ago is not on watch`);
  // Today's care, in the words of the brief.
  assert.equal(second({ tasks: { done: 2, total: 3 } }), "2 of 3 care tasks done today.");
  assert.equal(second({ tasks: { done: 0, total: 2 } }), "0 of 2 care tasks done today.");
  assert.equal(second({ tasks: { done: 3, total: 3 } }), "3 of 3 care tasks done today.");
  assert.equal(second({ tasks: { done: 0, total: 0 } }), "No care tasks today.");
  assert.equal(second({ tasks: null }), undefined, `${species}: tasks that could not be read are left out, not counted as none`);
  assert.equal(second({ watch: null, tasks: null }), undefined);
  assert.equal(second({ watch: [watch("a", "Vomiting", "orange", "2026-11-28")], tasks: { done: 1, total: 2 } }),
    "Symptom check Nov 28: Vomiting, same-day vet; 1 of 2 care tasks done today.");
  assert.equal(second({ watch: [watch("a", "Vomiting", "green", "2026-11-28")], tasks: { done: 0, total: 0 } }),
    "Symptom check Nov 28: Vomiting, monitor at home; no care tasks today.");
}

// A symptom check kept on the timeline is read back without a new store.
const fromTimeline = watchItemsFromTimeline([
  log("symptom", "2026-11-28", "Triage: Vomiting — Monitor at home", undefined, { urgency: "green" }),
  log("symptom", "2026-11-29", "Triage: Skin / itching — Book vet soon", undefined, { urgency: "amber" }),
  log("symptom", "2026-11-30", "Scratching at right ear"), // a plain note, not a check
  log("scan", "2026-11-30", "Ear photo", undefined, { urgency: "amber" }), // a scan result is not a symptom check
]);
assert.deepEqual(fromTimeline.map(item => [item.label, item.urgency, item.date]),
  [["Vomiting", "green", "2026-11-28"], ["Skin / itching", "amber", "2026-11-29"]]);
console.log("PASS open symptom checks and today's care tasks are stated as facts, and what could not be read is left out");

// ── Shape: one or two plain sentences, and never a prompt ───────────────────
const scores: ScoreReading[] = [
  ready(null), ready(72, "low", 2), ready(84, "medium", 4), ready(91, "high", 6), { state: "unavailable" }, { state: "loading" },
];
const watches: (WatchItem[] | null)[] = [null, [], [watch("a", "Vomiting", "green", "2026-11-28")],
  [watch("a", "Vomiting", "red", "2026-11-28"), watch("b", "Not eating", "amber", "2026-11-27"), watch("c", "Low energy", "green", "2026-11-26")]];
const taskSets: StatusLineInput["tasks"][] = [null, { done: 0, total: 0 }, { done: 1, total: 4 }, { done: 4, total: 4 }];
let combinations = 0;
for (const score of scores) for (const w of watches) for (const tasks of taskSets) for (const history of [[], [saved("2026-11-24", 70)]]) {
  const line = composeStatusLine({ petName: "Luna", today: TODAY, score, history, watch: w, tasks });
  combinations++;
  assert.ok(line.sentences.length <= 2, `at most two sentences: ${line.text}`);
  assert.equal(line.text, line.sentences.join(" "));
  for (const sentence of line.sentences) {
    assert.ok(/^[A-Z0-9]/.test(sentence) && sentence.endsWith("."), `a plain sentence: ${sentence}`);
    assert.ok(!/[!?]/.test(sentence), `states, does not ask or exclaim: ${sentence}`);
    assert.ok(!/^(Log|Add|Try|Tap|Start|Complete|Set up|Upgrade|Get|Unlock)\b/.test(sentence), `is not a prompt: ${sentence}`);
  }
  if (score.state !== "ready" || score.overall === null) {
    assert.equal(line.hasScore, false);
    assert.ok(!line.sentences[0] || !/\d/.test(line.sentences[0]), `no number stands in for a missing score: ${line.sentences[0]}`);
  } else {
    assert.ok(line.sentences[0].includes(` ${score.overall}`), "the number shown is the number computed");
  }
  // The tone is the worse of the score and the most urgent open check, so a
  // calm colour never sits beside an emergency.
  if (!line.pending && w?.some(item => item.urgency === "red")) assert.equal(line.tone, "attention");
}
assert.equal(combinations, 6 * 4 * 4 * 2);
assert.equal(composeStatusLine(input({ petName: "Luna", score: ready(91, "high", 6) })).tone, "good");
assert.equal(composeStatusLine(input({ petName: "Luna", score: ready(91, "high", 6), watch: [watch("a", "Vomiting", "amber", TODAY)] })).tone, "watch");
assert.equal(composeStatusLine(input({ petName: "Luna" })).tone, "learning");
console.log(`PASS the line is one or two plain sentences in all ${combinations} combinations, and none of them is a prompt`);

// ── The feed's closed allowlist ─────────────────────────────────────────────
assert.deepEqual([...HOME_FEED_TYPES], ["status", "care_task", "nudge", "record_event"],
  "the home feed shows these four kinds of thing; adding a fifth is a product decision, not a code change");
assert.ok(Object.isFrozen(HOME_FEED_TYPES), "and the list cannot be added to while the app runs");

const statusLine = composeStatusLine(input({ petName: "Luna" }));
const statusItem: HomeFeedItem = { type: "status", id: "status", line: statusLine };
const checklist: CareItem[] = [
  { id: "c1", label: "Breakfast", detail: "Half a cup", icon: "bowl", done: true },
  { id: "c2", label: "Brush teeth", icon: "tooth", done: false },
];
const now = new Date("2026-12-01T12:00:00Z");
const occurrences = [
  { schedule_id: "s1", kind: "med", title: "Methimazole", instructions: "With food", amount: "1 tablet", scheduled_at: "2026-12-01T07:30:00Z", completed_at: "2026-12-01T07:41:00Z" },
  { schedule_id: "s1", kind: "med", title: "Methimazole", instructions: "With food", amount: "1 tablet", scheduled_at: "2026-12-01T19:30:00Z", completed_at: null },
  { schedule_id: "s2", kind: "litter", title: "Check litter box", instructions: null, amount: null, scheduled_at: "2026-12-01T09:00:00Z", completed_at: null },
];
const tasks = careTaskItems(checklist, occurrences, now);
assert.deepEqual(tasks.map(t => [t.label, t.source, t.done, t.actionable]), [
  ["Breakfast", "checklist", true, true],
  ["Brush teeth", "checklist", false, true],
  ["Methimazole", "schedule", true, false], // done: nothing left to do
  ["Check litter box", "schedule", false, true], // due and not done
  ["Methimazole", "schedule", false, false], // this evening: cannot be ticked off in advance
], "today's tasks, in time order, each knowing whether it can be acted on now");
assert.equal(tasks[2].detail, "Prescribed dose · 1 tablet · With food");
assert.equal(new Set(tasks.map(t => t.id)).size, tasks.length, "every task has its own id");
assert.deepEqual(taskProgress(tasks), { done: 2, total: 5 });
assert.deepEqual(taskProgress(careTaskItems([], [], now)), { done: 0, total: 0 });
assert.deepEqual(careTaskItems(checklist, null, now).map(t => t.source), ["checklist", "checklist"], "schedules that did not load add nothing");

const upcoming: UpcomingItem[] = [{ id: "u1", label: "Rabies booster", detail: "Due in 5 weeks", date: "Jul 30", type: "vaccine" }];
const timeline = [
  log("food", "2026-11-25", "Dinner"), log("vet", "2026-11-30", "Annual checkup", undefined, { detail: "Greenfield Animal Hospital" }),
  log("weight", "2026-11-28", "Weigh-in", 9), log("symptom", "2026-11-29", "Sneezing"), log("stool", "2026-11-20", "Stool check", 7),
];
const records = recordEventItems(upcoming, timeline);
assert.deepEqual(records.map(r => [r.title, r.upcoming, r.when]), [
  ["Rabies booster", true, "Jul 30"],
  ["Annual checkup", false, "2026-11-30"], ["Sneezing", false, "2026-11-29"], ["Weigh-in", false, "2026-11-28"],
], "what is due, then the three newest entries in the record");
assert.equal(records[1].detail, "Greenfield Animal Hospital");

const feed = buildHomeFeed({ status: statusLine, tasks, records });
assert.equal(feed[0].type, "status", "the status line leads");
assert.equal(feed.filter(item => item.type === "status").length, 1);
assert.deepEqual([...new Set(feed.map(item => item.type))], ["status", "care_task", "record_event"]);
assert.ok(feed.every(isHomeFeedItem));
assert.equal(feed.filter(item => item.type === "nudge").length, 0, "nothing produces a nudge yet; the kind is reserved for the nudge rules");

// A promotion is not a kind of home feed item. Three places say so.
// 1. The type checker: if the union is ever widened to let this through, the
//    expect-error below has nothing to expect and `tsc` fails.
// @ts-expect-error "promo" is not a home feed item type
const promo: HomeFeedItem = { type: "promo", id: "p1", title: "Try Petwell Pro", cta: "Upgrade" };
// 2. At run time, whatever a caller's types claimed.
assert.equal(isHomeFeedItem(promo), false);
const refused: unknown[] = [];
assert.deepEqual(admitHomeFeedItems([statusItem, promo, tasks[0]], item => refused.push(item)), [statusItem, tasks[0]],
  "a promo handed to the feed is not shown");
assert.deepEqual(refused, [promo], "and the feed says it refused one");
assert.throws(() => assertHomeFeedItem(promo), /promo/, "asked directly, it is an error that names the type");
for (const stranger of [{ type: "upsell", id: "x" }, { type: "ad", id: "x" }, { type: "tip", id: "x" }, { type: "feature_announcement", id: "x" },
  { type: "status" }, { id: "x" }, null, "status", 7, undefined, { type: "STATUS", id: "x" }, { type: " status", id: "x" }]) {
  assert.equal(isHomeFeedItem(stranger), false, `not a home feed item: ${JSON.stringify(stranger)}`);
  assert.throws(() => assertHomeFeedItem(stranger));
}
// A type name that happens to live on Object.prototype is not on the list either.
for (const inherited of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
  assert.equal(isHomeFeedItem({ type: inherited, id: "x" }), false);
}
assert.throws(() => buildHomeFeed({ status: statusLine, tasks: [promo as never], records: [] }), /promo/,
  "the feed cannot be built around a promo either");
console.log("PASS the feed admits status, care task, nudge and record event, and refuses a promo three ways");

// ── The home screen itself ──────────────────────────────────────────────────
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
/** Code and strings, without comments: a comment may say what is forbidden. */
const code = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, "");
const homeScreen = code(read("../app/(tabs)/index.tsx"));
const homeParts = readdirSync(new URL("../components/home/", import.meta.url)).filter(name => /\.tsx?$/.test(name)).sort();
assert.deepEqual(homeParts, ["HomeFeed.tsx", "HomeShortcuts.tsx", "PetCarousel.tsx"], "the home screen is made of these three parts");
const homeSources = [["app/(tabs)/index.tsx", homeScreen], ...homeParts.map(name => [`components/home/${name}`, code(read(`../components/home/${name}`))])] as const;

// Layout: the pets, three shortcuts, then the feed, in that order, and nothing else.
const used = [...new Set([...homeScreen.matchAll(/<([A-Z][A-Za-z0-9]*)/g)].map(match => match[1]))].sort();
assert.deepEqual(used, ["Bell", "HomeFeed", "HomeShortcuts", "LayoutGrid", "NoPetSelected", "PetCarousel", "Plus", "Pressable", "ScrollView", "Text", "View"],
  "every component the home screen draws is on this list; a new one has to be added here on purpose");
const order = ["<PetCarousel", "<HomeShortcuts", "<HomeFeed"].map(tag => homeScreen.indexOf(tag));
assert.ok(order.every(at => at > 0) && order[0] < order[1] && order[1] < order[2], "pets, then shortcuts, then the feed");
assert.deepEqual(HOME_SHORTCUTS.map(s => [s.label, s.route]), [["Medical ID", "/medical-id"], ["Scan a symptom", "/scan"], ["Ask Petwell", "/ai-assistant"]],
  "three shortcuts, as specified");

// Nothing on it sells, and nothing on it can reach the code that does.
const SELLING_IMPORT = /from\s+["'][^"']*(marketplace|subscription|purchases|paywall|telehealth|affiliate|ProductPicks|products)[^"']*["']/i;
const SELLING_WORDS = /\b(upgrade|premium|subscribe|subscription|sponsored|affiliate|paywall|free trial|discount|coming soon|pay-to-rank|trusted picks|petwell pro|go pro|limited time|new feature|unlock)\b/i;
for (const [name, source] of homeSources) {
  assert.ok(!SELLING_IMPORT.test(source), `${name} imports nothing from the store, purchases or telehealth`);
  assert.equal(source.match(SELLING_WORDS)?.[0], undefined, `${name} contains no promotional wording`);
  assert.ok(!/usePurchases|useSubscription|setPremium|\bpremium\b/.test(source), `${name} does not know whether the user pays`);
}
// The status line is deterministic template logic: no model sits behind the home screen.
for (const [name, source] of [...homeSources, ["lib/home/statusLine.ts", code(read("../lib/home/statusLine.ts"))], ["lib/home/feed.ts", code(read("../lib/home/feed.ts"))]] as const) {
  assert.ok(!/from\s+["'][^"']*(\/ai\/|aiService|openai|anthropic)[^"']*["']/i.test(source), `${name} calls no AI`);
  assert.ok(!/Math\.random|Date\.now\(\)\s*%/.test(source), `${name} has nothing random in what it says`);
}

// The feed component draws only what was admitted, with one renderer per allowed kind.
const feedComponent = code(read("../components/home/HomeFeed.tsx"));
assert.ok(feedComponent.includes("admitHomeFeedItems("), "the feed component passes what it is given through the allowlist");
assert.ok(/\{\s*\[K in HomeFeedType\]/.test(feedComponent), "its renderers are keyed by the allowlist, so a kind without one does not compile");
for (const kind of HOME_FEED_TYPES) assert.ok(new RegExp(`\\b${kind}:`).test(feedComponent), `there is a renderer for ${kind}`);
assert.ok(homeScreen.includes("buildHomeFeed("), "the home screen builds its feed through the same allowlist");
// The line opens the score breakdown, the "why" behind it.
assert.ok(/["'`]\/health-score["'`]/.test(homeScreen) || /["'`]\/health-score["'`]/.test(feedComponent), "the status line opens the score breakdown");
// The old card stated a status nobody had measured.
assert.ok(!/statusNote|riskWatch|recentChange|smartInsight/.test(homeScreen + feedComponent), "the home screen no longer shows the profile's unmeasured status text");
console.log("PASS the home screen draws pets, three shortcuts and the feed, sells nothing, and calls no AI");
