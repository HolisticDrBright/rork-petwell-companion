import type { LogCategory, TimelineEntry } from "@/types/pet";
import { changeLabels, repeatedTiming } from "./wellnessRoadmap";

export const FOCUS = {
  itch: { label: "Reduce itching", categories: ["skin", "symptom"], question: "Which skin changes, exposures and dates should we review together?" },
  digest: { label: "Track digestion", categories: ["stool", "symptom"], question: "Which appetite, stool or feeding changes warrant follow-up?" },
  senior: { label: "Manage senior care", categories: ["activity", "weight", "symptom"], question: "What changes in mobility, sleep or appetite should we track?" },
  weight: { label: "Manage weight", categories: ["weight", "activity"], question: "What body condition and weight range should we aim for?" },
  vet: { label: "Prepare for vet visits", categories: ["vet", "symptom", "scan"], question: "Which findings or treatment changes should we recheck, and when?" },
} satisfies Record<string, {label:string; categories:LogCategory[]; question:string}>;
export type Goal = keyof typeof FOCUS;
export const goals = Object.keys(FOCUS) as Goal[];
export function validGoals(values: readonly string[] = []) {
  return goals.filter(g => values.includes(g));
}
export function weeklyFocus(petId: string, timeline: TimelineEntry[], today: string, chosen: readonly string[]) {
  const selected = validGoals(chosen);
  const categories = new Set<LogCategory>(selected.flatMap(g => FOCUS[g].categories));
  const rows = timeline.filter(e => {
    const age = (Date.parse(today) - Date.parse(e.date)) / 86400000;
    return e.petId === petId && age >= 0 && age < 7 && Number.isInteger(age)
      && new Date(e.date).toISOString().slice(0,10) === e.date;
  }).sort((a,b) => b.date.localeCompare(a.date));
  const days = new Set(rows.filter(e => categories.has(e.category)).map(e=>e.date)).size;
  const timing = repeatedTiming(rows,petId,today);
  const changes = rows.filter(e => (e.category==="food" || e.category==="meds") &&
    e.detail?.split(" · ")[0] === changeLabels[e.category]);
  const other = rows.filter(e=> !changes.includes(e) && (categories.has(e.category) ||
    ["meds","symptom","skin","stool"].includes(e.category)));
  const lines = [...changes.slice(0,6),...other.slice(0,8)].sort((a,b)=>b.date.localeCompare(a.date))
    .map(e => e.date+" · "+(changes.includes(e) ? e.category==="food" ? "Food changed · " : "Supplement changed · "
      : e.category==="meds" ? "Medication or supplement · " : "")+e.title.slice(0,100));
  const labels = selected.map(g=>FOCUS[g].label);
  const headline = days ? "Focus entries on "+days+" of 7 days" : "No focus entries in the last 7 days";
  const questions = selected.map(g=>FOCUS[g].question);
  if (timing.length) questions.push("Could these dates be related, and what else might explain this pattern?");
  if (rows.some(e=>e.category==="meds")) questions.push("Should we review the timing of medicines and supplements together?");
  const report = !selected.length ? [] : [
    "Care goals · "+labels.join(", "), headline,
    ...lines, ...(changes.length+other.length > lines.length ? ["Selected entries only. See Timeline for all records."] : []),
    ...timing, "Dates show when entries were logged. Timing alone cannot establish a cause. Missing days are unknown.",
  ];
  return { labels, headline, changes:changes.length, timing, lines, report, questions:selected.length ? questions : [] };
}
