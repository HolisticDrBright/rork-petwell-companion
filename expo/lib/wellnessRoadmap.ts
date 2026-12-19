import type { TimelineEntry } from "@/types/pet";
import { openConcerns } from "./checkIn";
import { pendingCheckIns } from "./careFollowUp";
import { positiveClauses, warningSigns } from "./safetySignals";
import { planSummary } from "./wellness";

export const changeLabels = {food:"Food changed", meds:"Supplement changed"} as const;
const day = 86_400_000;

// Count distinct log dates, never doses or inferred healthy days. Only pair
// owner-marked changes with dated signs. Do not infer order within a day.
export function repeatedTiming(entries: TimelineEntry[], petId: string, today: string) {
  const rows = entries.filter(e => {
    const age = (Date.parse(today) - Date.parse(e.date)) / day;
    return e.petId === petId && age >= 0 && age < 28 && !e.title.startsWith("Follow-up ·");
  });
  const signs = new Map<string, Set<string>>();
  for (const e of rows) {
    const terms: string[] = [];
    if (e.category === "skin" && typeof e.value === "number" && e.value > 0) terms.push("itching");
    if (e.category === "stool" && /^Stool logged · [12]\/5$/.test(e.title)) terms.push("loose stool");
    if (e.category === "symptom" && !e.title.startsWith("Triage:")) {
      const text = positiveClauses(e.title).join(" ");
      if (/\bitch(?:y|ing)?\b/.test(text)) terms.push("itching");
      if (/\b(?:loose stool|diarrhea)\b/.test(text)) terms.push("loose stool");
      if (/\bvomit(?:ing|ed)?\b/.test(text)) terms.push("vomiting");
    }
    for (const term of terms) {
      const dates = signs.get(term) ?? new Set<string>();
      dates.add(e.date);
      signs.set(term, dates);
    }
  }
  const findings: string[] = [];
  for (const category of ["food","meds"] as const) {
    const changes = new Set(rows.filter(e => e.category === category &&
      e.detail?.split(" · ")[0] === changeLabels[category]).map(e => e.date));
    for (const [term, dates] of signs) {
      const paired = [...dates].filter(date => changes.has(date)).sort();
      if (paired.length < 2) continue;
      const kind = category === "food" ? "food" : "supplement";
      findings.push("You logged " + term + " on " + paired.length + " of " + changes.size + " " + kind +
        " change days and on " + (dates.size - paired.length) + " other days. Matching dates · " + paired.join(", "));
    }
  }
  return findings;
}

export function followUpAdvice(state:string, item:TimelineEntry, update = "") {
  if (item.urgency === "red" || warningSigns(update).length) return "Seek emergency veterinary care now. An update cannot rule out an emergency.";
  if (state === "Worse" || item.urgency === "orange") return "Call your veterinarian now about these signs. For severe signs, seek emergency care immediately.";
  if (state === "Resolved") return "This entry is closed. Keep any follow-up your vet recommended.";
  if (state === "Same") return "Share the timeline with your vet and ask when to recheck. Note anything new.";
  return "Keep tracking the same sign. Note what changed and follow your vet’s plan.";
}

export function roadmap(logs: TimelineEntry[], petId: string, today: string) {
  const rows = logs.filter(e => e.petId === petId && e.date <= today).sort((a,b) => b.date.localeCompare(a.date));
  const latest = (category: string) => rows.find(e => e.category === category);
  const due = pendingCheckIns(rows)[0];
  const concern = due?.item ?? openConcerns(rows)[0];
  const last = concern && rows.find(e => e.refId === concern.id && e.title.startsWith("Follow-up ·"));
  const goal = planSummary(rows, petId, today);
  return {
    due, concern, last, meal:latest("food"), medication:latest("meds"),
    supplement:rows.find(e => e.category === "meds" && e.detail?.startsWith(changeLabels.meds)),
    goal, activity:latest("activity"), timing:repeatedTiming(rows, petId, today),
  };
}

export function photoArea(item: TimelineEntry) {
  return /^Photo · (skin|eye|ear|teeth|poop)$/.exec(item.title)?.[1] ??
    /^Photo check · (skin|eye|ear|teeth|poop) · /m.exec(item.detail ?? "")?.[1];
}
