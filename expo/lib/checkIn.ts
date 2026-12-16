import type { TimelineEntry } from "@/types/pet";
import { completedTitle, resolvedIds } from "./safetySignals";

const LABELS = { symptom:"Symptoms", skin:"Itch checks", stool:"Stool", food:"Meals", activity:"Activity", meds:"Medication entries", weight:"Weight", vet:"Vet records", scan:"Scans" };
export function weeklyCounts(logs:TimelineEntry[],today:string) {
  const rows = new Map<string, [Set<string>,Set<string>]>();
  for (const item of logs) {
    const day = (Date.parse(today)-Date.parse(item.date))/86400000;
    if (!Number.isFinite(day) || day<0 || day>=14 || item.title.startsWith("Follow-up ·")) continue;
    const label=item.title.startsWith("Wellness ·")?"Wellness":LABELS[item.category];
    if (!rows.has(label)) rows.set(label,[new Set(),new Set()]);
    rows.get(label)![day<7?0:1].add(item.date);
  }
  return Array.from(rows,([label,[a,b]])=>({label,recent:a.size,prior:b.size}));
}
export function openConcerns(logs:TimelineEntry[]) {
  const closed = resolvedIds(logs);
  return logs.filter(e=>(e.category==="symptom" || e.category==="scan") && !e.title.startsWith("Follow-up ·") && !closed.has(e.id));
}
export function followUpEntry(item:TimelineEntry,state:"Better"|"Same"|"Worse"|"Resolved",date:string,note=""):TimelineEntry {
  return {id:"follow-"+Date.now(),petId:item.petId,date,time:new Date().toLocaleTimeString(),category:"symptom",
    refId:item.id, title:state==="Resolved"?completedTitle:"Follow-up · "+state,
    detail:"Regarding "+item.date+" · "+item.title+(note.trim()?"\nUpdate · "+note.trim():"")};
}
