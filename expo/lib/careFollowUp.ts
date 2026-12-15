import type { TimelineEntry } from "@/types/pet";
import { openConcerns } from "./checkIn";

export const intervals = [4,12,24] as const;
export function checkInTime(hours:number,now=Date.now()) {
  return intervals.some(h=>h===hours) ? new Date(now + hours*3600000).toISOString() : undefined;
}

// Stored with the event in one write so the plan survives reinstalls. Only
// interpret a machine-written final line on a Petwell observation.
export function observationDetail(onset:string, note:string, due?:string, goal="") {
  const clean=(s:string)=>s.replace(/[\r\n]+/g," ").trim();
  return [onset.trim() && "Started · "+clean(onset),note.trim() && "Observed · "+clean(note),goal.trim() && "Goal · "+clean(goal),due && "Check-in due · "+due].filter(Boolean).join("\n");
}
export function pendingCheckIns(timeline:TimelineEntry[]) {
  const done = new Set(timeline.filter(e=>e.title.startsWith("Follow-up ·")).map(e=>e.refId));
  return openConcerns(timeline).flatMap(item=>{
    if (done.has(item.id) || item.urgency==="red" || item.urgency==="orange" || !/^(Care note · |Triage: )/.test(item.title)) return [];
    const due = item.detail?.match(/\nCheck-in due · (\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z)$/)?.[1];
    if (!due || !Number.isFinite(Date.parse(due))) return [];
    return [{item,due}];
  }).sort((a,b)=>a.due.localeCompare(b.due));
}
export function followUpKey(petId:string,entryId:string) {
  return "care-follow-"+petId+"-"+entryId;
}
