import { Urgency, type UrgencyKey } from "@/constants/colors";
import type { Pet } from "@/types/pet";

import {
  RED_FLAGS,
  bandFromPoints,
  isYoung,
  maxUrgency,
  redFlagLabelFor,
  redFlagUrgencyFor,
} from "./redFlags";
import type {
  AnswerOption,
  ConcernModule,
  Question,
  RankedCause,
  TriageContext,
  TriageOutcome,
} from "./types";

const MAX_QUESTIONS = 8;
const GI_MODULES = new Set(["diarrhea", "vomiting", "appetite"]);

export function emptyContext(pet: Pet): TriageContext {
  return { pet, picked: {}, order: [] };
}

/** Replace {name} tokens in copy with the pet's name. */
export function personalize(text: string, pet: Pet): string {
  return text.replace(/\{name\}/g, pet.name);
}

export function getQuestion(module: ConcernModule, id: string): Question | undefined {
  return module.questions.find((q) => q.id === id);
}

/** Record the selected options. An empty selection means "I'm not sure". */
export function applyAnswer(ctx: TriageContext, q: Question, options: AnswerOption[]): TriageContext {
  const picked = { ...ctx.picked };
  const ids = new Set(options.map((opt) => opt.id));
  const matching = q.options.filter((opt) => ids.has(opt.id));
  const compatible = matching.filter((opt) => !opt.exclusive);
  const selected = q.multiple && compatible.length > 0 ? compatible : matching.slice(0, 1);
  if (selected.length) picked[q.id] = selected;
  else delete picked[q.id];
  const order = ctx.order.includes(q.id) ? ctx.order : [...ctx.order, q.id];
  return { ...ctx, picked, order };
}

/** True once a red-flag answer in a short-circuit question signals an emergency. */
function emergencyTriggered(module: ConcernModule, ctx: TriageContext): boolean {
  return module.questions.some((q) => {
    return ctx.picked[q.id]?.some(
      (opt) => opt.urgencyFloor==="red" || (!!opt.redFlag && redFlagUrgencyFor(opt.redFlag, ctx.pet) === "red")
    );
  });
}

/** Adaptive: the next applicable, unanswered question — or null when done. */
export function nextQuestion(module: ConcernModule, ctx: TriageContext): Question | null {
  if (emergencyTriggered(module, ctx)) return null;
  if (ctx.order.length >= MAX_QUESTIONS) return null;
  for (const q of module.questions) {
    if (ctx.order.includes(q.id)) continue;
    if (q.when && !q.when(ctx)) continue;
    return q;
  }
  return null;
}

export function estimateTotal(module: ConcernModule, ctx: TriageContext): number {
  // Once an emergency short-circuit fires, the interview is over — the total is
  // simply what's been asked (so progress doesn't read "2 of 6" on the result).
  if (emergencyTriggered(module, ctx)) return ctx.order.length;
  let n = 0;
  for (const q of module.questions) {
    if (ctx.order.includes(q.id)) {
      n++;
      continue;
    }
    if (q.when && !q.when(ctx)) continue;
    n++;
  }
  return Math.min(MAX_QUESTIONS, Math.max(n, ctx.order.length + 1));
}

/** Deterministic urgency. Red flags + compound pet rules can only raise it. */
export function computeUrgency(
  module: ConcernModule,
  ctx: TriageContext
): { urgency: UrgencyKey; redFlags: string[] } {
  let urgency = module.baseUrgency;
  let points = 0;
  const flags: string[] = [];
  const seen = new Set<string>();

  for (const qid of ctx.order) {
    for (const opt of ctx.picked[qid] ?? []) {
      points += opt.points ?? 0;
      if (opt.urgencyFloor) urgency = maxUrgency(urgency, opt.urgencyFloor);
      if (!opt.redFlag) continue;
      urgency = maxUrgency(urgency, redFlagUrgencyFor(opt.redFlag, ctx.pet));
      const label = redFlagLabelFor(opt.redFlag, ctx.pet);
      if (!seen.has(label)) {
        seen.add(label);
        flags.push(label);
      }
    }
  }

  // Pet-aware compound rule: very young pet with GI signs has less reserve.
  if ((isYoung(ctx.pet) || !(ctx.pet.ageYears > 0)) && GI_MODULES.has(module.id)) {
    urgency = maxUrgency(urgency, RED_FLAGS.youngWithGI.urgency);
    const label = !(ctx.pet.ageYears > 0) ? "Age unconfirmed — using the more cautious urgency level" : `Puppy/kitten with ${module.label.toLowerCase()} — escalate sooner`;
    if (!seen.has(label)) {
      seen.add(label);
      flags.push(label);
    }
  }

  if (module.id==="urinary" || module.id==="eye" || (ctx.pet.species==="cat" && module.id==="appetite")) urgency=maxUrgency(urgency,"orange");
  urgency = maxUrgency(urgency, bandFromPoints(points));
  return { urgency, redFlags: flags };
}

// Candidates require an observed cue or a documented history match. The
// position of a cause in a module is never clinical evidence.
export function discussionPoints(module:ConcernModule,ctx:TriageContext,urgency:UrgencyKey):RankedCause[] {
  if (urgency==="red" || module.id==="generic") return [];
  const history=module.priors?.(ctx)??{};
  const notes=new Map<string,string[]>();
  for (const cause of module.causes) {
    if (module.id==="urinary" && cause.id==="obstruction" && ctx.picked.stream?.some(opt=>opt.id==="normal")) continue;
    if (cause.id==="fic" && ctx.pet.species!=="cat") continue;
    if (cause.id==="pickiness" || cause.id==="mild" || (urgency==="orange" && ["gi","diet","softTissue","allergy"].includes(cause.id))) continue;
    const cues:string[]=[];
    if (history[cause.id]>0) cues.push("history or life stage");
    for(const id of ctx.order) for(const opt of ctx.picked[id]??[]){
      if ((opt.causeWeights?.[cause.id]??0)>0 && !["no","none","normal","ok","pink","yes_normal","bright"].includes(opt.id)) cues.push(opt.label);
    }
    if (cues.length) notes.set(cause.id, [...new Set(cues)]);
  }
  const points=module.causes.filter(c=>notes.has(c.id)).map(c=>({
    name:c.name, basis:notes.get(c.id)!.join(" · "), note:"Discuss with your vet given "+notes.get(c.id)!.join(" · ")+"."
  }));
  if (module.id==="appetite" && ctx.pet.conditions.some(c=>/kidney|renal/i.test(c))) points.push({
    name:"Kidney disease and changes in appetite",basis:"Kidney history",note:"Ask whether the known kidney condition warrants a recheck."});
  if (ctx.pet.medications?.length && ["appetite","energy","vomiting","diarrhea"].includes(module.id)) points.push({
    name:"Medication effects",basis:"Medication history",note:"Bring the current list and timing of recent changes to your vet. Do not change treatment on your own."});
  return points.sort((a,b)=>a.name.localeCompare(b.name));
}

function collectSupports(ctx: TriageContext): string[] {
  const out: string[] = [];
  for (const qid of ctx.order) {
    for (const opt of ctx.picked[qid] ?? []) {
      if (opt.support && !out.includes(opt.support)) out.push(opt.support);
    }
  }
  return out.slice(0, 6);
}

function buildSteps(module: ConcernModule, urgency: UrgencyKey, pet: Pet): string[] {
  const name = pet.name;
  let steps: string[];
  if (urgency === "red") {
    steps = [
      "Treat this as urgent — contact an emergency vet or your regular vet right now.",
      `Keep ${name} calm, and limit movement on the way.`,
      "If a toxin or injury may be involved, bring the packaging or note what happened.",
      "Ask the emergency clinic about food, water and any scheduled medicines.",
    ];
  } else if (urgency === "orange") {
    steps = [
      "Call your vet now and ask for a same-day assessment.",
      "Tell the clinic when this started and what changed. Follow their instructions.",
      "Watch closely — escalate to emergency care if any red-flag sign appears.",
    ];
  } else if (urgency === "amber") {
    steps = [
      "Call the clinic now to discuss when to be seen.",
      "Log symptoms with photos so the vet can see the trend.",
    ];
  } else {
    steps = [
      "Note when this began and what has changed. Check with your veterinarian before changing food or adding remedies.",
      "Book a vet if things get worse or don't improve.",
    ];
  }
  return steps.map((s) => personalize(s, pet));
}

function buildSummary(
  module: ConcernModule,
  ctx: TriageContext,
  urgency: UrgencyKey,
  causes: RankedCause[],
  redFlags: string[]
): string {
  const p = ctx.pet;
  const top = causes.map((c) => c.name).join(", ") || "none determined";
  const flags = redFlags.length ? redFlags.join("; ") : "none selected in this check";
  const answers = ctx.order
    .map((qid) => {
      const labels = ctx.picked[qid]?.map((opt) => opt.label);
      const q = getQuestion(module, qid);
      if (!q) return null;
      return `${personalize(q.text, ctx.pet)} — ${labels?.join("; ") || "unsure"}`;
    })
    .filter(Boolean) as string[];

  return [
    `${p.name} (${p.ageYears > 0 ? p.ageYears + " yr" : "age unknown"} ${p.breed}, ${p.sex}) — concern: ${module.label}.`,
    `Triage urgency: ${Urgency[urgency].label}.`,
    `Red flags: ${flags}.`,
    `Unranked topics for veterinary assessment — ${top}.`,
    "Intake answers:",
    ...answers.map((a) => `  • ${a}`),
    "Note: triage guidance only, not a diagnosis. Prepared via Petwell for veterinary review.",
  ].join("\n");
}

export function buildOutcome(module: ConcernModule, ctx: TriageContext): TriageOutcome {
  const { urgency, redFlags } = computeUrgency(module, ctx);
  const causes=discussionPoints(module,ctx,urgency);
  const confidence="Unrated" as const;
  const supports = collectSupports(ctx);
  const steps = buildSteps(module, urgency, ctx.pet);
  const summary = buildSummary(module, ctx, urgency, causes, redFlags);
  return {
    urgency,
    confidence,
    causes,
    supports,
    changesUrgency: module.changesUrgency,
    steps,
    redFlags,
    summary,
  };
}
