/**
 * A prompt for immediate help, never a diagnosis or a clearance.
 * Unstructured text cannot establish the absence of a sign. Keep original
 * notes intact. Evaluate separate clauses so a denial can't hide a later sign.
 */
export type Observation = { title: string; detail?: string; date: string; category: string; urgency?: string; id?: string; refId?: string };
export function positiveClauses(note: string): string[] {
  return note.toLowerCase().replace(/[’]/g, "'")
    .split(/[,.;!?\n]|\b(?:but|however|although|except|now has|and now|and|yet)\b/)
    .map(s => s.trim()).filter(Boolean)
    .filter(s => !/\b(?:resolved|fully recovered|last year|history of|used to|no longer|without any|negative for|denies|ruled out)\b/.test(s)
      && !/\b(?:no|not|without|never|isn't|is not)\s+(?:any |more |signs? of )?(?:(?:visible )?blood in|dry heaving|retching|swollen (?:belly|abdomen)|bloat\w*|bloody urine|poison\w*|gasping|pale gums|staggering|heavy bleeding|labou?red breathing|vomit\w*|limp\w*|itch\w*|diarrh\w*|strain\w*|pain|trouble|breathing issues|difficulty|issues|problems|seizures?|symptoms?|collapse|bleeding|cough\w*)\b/.test(s)
      && !/\b(?:urinat\w*|peeing|breathing|drinking)\s+(?:is\s+)?(?:normally|normal|fine|okay|well)\b/.test(s));
}

const urgentPatterns: [string, RegExp][] = [
  ["Trouble breathing", /\b(?:trouble breathing|breathing (?:is )?(?:hard|labou?red)|struggl\w* (?:for air|breathing)|difficulty breathing|difficult(?:y)? (?:to )?breathe|labou?red breathing|struggl\w* to breathe|gasping|can'?t breathe|cannot breathe|not breathing|(?:blue|white|pale|grey|gray) gums|open.mouth breathing|hard to breathe|shallow breathing)\b/],
  ["Straining or unable to pass urine", /\b(?:(?:no|very little|no more|only drops of) (?:urine|pee)|(?:can'?t|cannot|unable to|not|has not|hasn'?t|won't|straining to|trying to) (?:pass(?:ing|ed)? (?:any )?urine|pee\w*|urinat\w*)|strain\w* (?:in|at) (?:the )?litter|blocked (?:bladder|urethra)|urinary (?:blockage|obstruction)|nothing comes out)\b/],
  ["Possible blood in urine", /\b(?:blood in (?:the |his |her |their )?(?:urine|pee)|bloody urine|peeing blood|urinating blood)\b/],
  ["Possible poisoning", /\b(?:poison(?:ing|ed)?|toxin exposure|ate (?:some )?(?:rat poison|xylitol|antifreeze))\b/],
  ["Collapse or loss of consciousness", /\b(?:unresponsive|collapsed?|passed out|unconscious|fainted)\b/],
  ["Seizure", /\b(?:seizure|seizing|convulsions)\b/],
  ["Possible heat emergency", /\b(?:heat ?stroke|heat exhaustion|overheated (?:with|and) (?:weakness|heavy panting))\b/],
  ["Serious injury", /\b(?:hit|struck|run over|knocked down) by (?:a |the )?(?:truck|car|vehicle|bus)|\b(?:car|truck|vehicle) (?:hit|ran over)\b/],
  ["Swollen abdomen or unsuccessful retching", /\b(?:dry[- ]heav\w*|retch\w* (?:but )?(?:without|nothing|unproductively)|unproductive retching|(?:bloated|distended|swollen|swelling) (?:belly|stomach|abdomen)|(?:belly|abdomen|stomach) (?:looks |is )?(?:distended|bloated|swollen)|trying to (?:throw up|vomit) (?:with )?nothing)\b/],
  ["Loss of mobility", /\b(?:(?:cannot|can'?t|unable to|suddenly won'?t) (?:stand|walk|use (?:his |her |their )?(?:back|hind) legs)|sudden paralysis|staggering|dragging (?:a |the |his |her )?(?:hind |back )?leg|sudden (?:vision loss|blindness))\b/],
  ["Blood in vomit or unable to keep water down", /\b(?:vomit\w* (?:up )?blood|blood in (?:the )?vomit|(?:can'?t|cannot|unable to) keep (?:even )?water down)\b/],
  ["Heavy bleeding", /\b(?:heavy bleeding|severe bleeding|bleeding (?:won't|will not) stop)\b/],
];
export function warningSigns(note: string) {
  const clauses = positiveClauses(note);
  return urgentPatterns.filter(([,re]) => clauses.some(s => re.test(s))).map(([label]) => label);
}

export function warningHistory(logs: Observation[]) {
  return logs.flatMap(row => {
    if (row.category !== "symptom" && row.category !== "scan" && row.urgency !== "red") return [];
    const followUp = row.refId && row.title.startsWith("Follow-up ·");
    const flags = warningSigns(followUp ? (row.detail ?? "").split("\nUpdate · ").slice(1).join(" ") : row.title + ". " + (row.detail ?? ""));
    if (row.urgency === "red" && !flags.length) flags.push("Emergency check");
    return flags.map(label => ({ label, date: row.date, id: row.id }));
  });
}

export const urgentCopy = "If this is happening now, seek emergency veterinary care immediately. Don’t wait for a reply or finish a form first.";
export const completedTitle = "Follow-up · Resolved";
export function resolvedIds(logs: Observation[]) {
  return new Set(logs.filter(e => e.category === "symptom" && e.title === completedTitle && !!e.refId).map(e => e.refId!));
}
export function currentWarnings(logs: Observation[], today: string) {
  const closed = resolvedIds(logs);
  return warningHistory(logs).filter(w => {
    const age = Date.parse(today) - Date.parse(w.date);
    return age >= 0 && age <= 14 * 86400000 && (!w.id || !closed.has(w.id));
  });
}
