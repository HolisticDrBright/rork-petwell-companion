// A record is not an interaction database. Do not infer that unlisted ingredients
// or prescriptions are safe, or guess at ingredients from a product name.
export interface ReviewHistory {
  conditions: string[];
  allergies?: string[];
  medications?: string[];
  historyUnavailable?: boolean;
}
export function careHold(history: ReviewHistory):keyof typeof holdCopy | undefined {
  if (history.historyUnavailable) return "history";
  if (history.allergies?.length || history.conditions.some(s=>/allerg|sensitiv|intoleran/i.test(s))) return "allergy";
  if (history.medications?.length || history.conditions.some(s=>/\b(on meds|medication|prescription|insulin|prednisone|warfarin)\b/i.test(s))) return "medication";
  return undefined;
}
export const holdCopy = {
  allergy: "Ask your vet to review all ingredients and cross-contact risks against the allergy history.",
  medication: "Have your vet review medicines, foods and supplements together for possible interactions. The interaction check covers only a few combinations. Keep following the prescribed plan.",
  history: "Petwell couldn’t verify recent records. Check the connection and review the health history before changing care.",
};
export function eligibleSpecies(item: {species:"dog"|"cat"|"both"}, species?: "dog"|"cat") {
  return !!species && (item.species==="both" || item.species===species);
}
