export interface Label {
  name: string;
  text: string;
}
export interface Check {
  day: number;
  date: string;
  score: number;
  note: string;
}
export interface Trial {
  name: string;
  target: string;
  baseline: Check;
  checks: Check[];
  ended?: string;
}
export interface Cost {
  price: string;
  days: string;
}
export interface Routine {
  goals?: import("../wellnessFocus").Goal[];
  saved: string[];
  costs: Record<string, Cost>;
  labels: Label[];
  trials: Trial[];
}
export const emptyRoutine: Routine = { saved: [], costs: {}, labels: [], trials: [] };
export type HouseholdRoutines = Record<string, Record<string, Routine>>;

export function forOwner(all: HouseholdRoutines, userId: string | null) {
  return all[userId ?? "device"] ?? {};
}
export function updateRoutine(
  all: HouseholdRoutines,
  userId: string | null,
  petId: string,
  update: (prior: Routine) => Routine,
) {
  const current = forOwner(all, userId);
  return { ...all, [userId ?? "device"]: { ...current, [petId]: update(current[petId] ?? emptyRoutine) } };
}

const groups: [string, RegExp][] = [
  ["Vitamin A", /\b(?:vit(?:amin)? a|retinol|retinyl (?:palmitate|acetate))\b/],
  ["Vitamin D", /\b(?:vit(?:amin)? d[23]?|d[23]|cholecalciferol|ergocalciferol)\b/],
  ["Vitamin E", /\b(?:vit(?:amin)? e|(?:alpha )?tocopheryl? acetate|alpha tocopherol)\b/],
  ["B2", /\b(b2|riboflavin)\b/],
  ["B6", /\b(b6|pyridoxine)\b/],
  ["Folate", /\b(b9|folate|folic acid)\b/],
  ["B12", /\b(b12|(?:methyl|cyano)?cobalamin)\b/],
  [
    "Omega-3 sources",
    /\b(?:omega ?3s?|epa|dha|(?:fish|salmon|krill|algal|mussel) oil|eicosapentaenoic acid|docosahexaenoic acid)\b/,
  ],
  ["Glucosamine", /\bglucosamine\b/],
  ["Chondroitin", /\bchondroitin\b/],
  [
    "Probiotic sources",
    /\b(?:probiotics?|lactobacillus|bifidobacterium|bacillus (?:coagulans|subtilis)|enterococcus faecium)\b/,
  ],
  ["Calcium", /\bcalcium\b/],
  ["Zinc", /\bzinc\b/],
  ["Iron", /\b(?:iron|ferrous)\b/],
  ["Iodine sources", /\b(?:iodine|iodide|iodate|kelp)\b/],
  ["Selenium", /\b(?:selenium|selenite)\b/],
  ["Taurine", /\btaurine\b/],
  ["Magnesium", /\bmagnesium\b/],
  ["Turmeric", /\b(?:turmeric|curcumin)\b/],
];
export function overlaps(labels: Label[]) {
  return groups
    .map(([name, re]) => ({
      name,
      sources: labels
        .filter((l) =>
          re.test(
            l.text
              .toLowerCase()
              .replace(/[-‐‑–.:]+/g, " ")
              .replace(/\s+/g, " ")
              .replace(/\bb (\d+)/g, "b$1"),
          ),
        )
        .map((l) => l.name),
    }))
    .filter((group) => group.sources.length > 1);
}

// Never infer a dose or a price. Missing data stays outside the estimate.
export function perDay(cost?: Cost) {
  if (!cost || !/^\d{1,6}(?:\.\d{1,2})?$/.test(cost.price) || !/^[1-9]\d{0,3}$/.test(cost.days)) return null;
  return Number(cost.price) / Number(cost.days);
}
export const milestones = [14, 30, 60] as const;
export function dueDate(start: string, days: number) {
  const date = new Date(start + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
export function nextCheck(trial: Trial, today: string) {
  if (trial.ended) return null;
  const last = trial.checks.at(-1)?.day ?? 0;
  const remaining = milestones.filter((d) => d > last);
  const day = remaining.filter((d) => dueDate(trial.baseline.date, d) <= today).at(-1) ?? remaining[0];
  if (!day) return null;
  const date = dueDate(trial.baseline.date, day);
  return { day, date, due: date <= today };
}
export function followUp(trial: Trial, date: string, score: number, note: string): Trial {
  const next = nextCheck(trial, date);
  if (!next?.due || !Number.isInteger(score) || score < 0 || score > 10) throw new Error("Invalid check-in");
  return { ...trial, checks: [...trial.checks, { day: next.day, date, score, note }] };
}
