import { HOUSEHOLD_PLANS, TRIAL_DAYS, productFor, planForOwnedPets } from "./plans";
import type { Access } from "@/services/householdAccess";
import type { TrialEligibility } from "./types";

export function trialTerms(trial:TrialEligibility, price:string) {
  if (trial === "eligible") return TRIAL_DAYS+" days free, then "+price+"/month";
  if (trial === "ineligible") return price+"/month starting today";
  return TRIAL_DAYS+" days free if eligible, then "+price+"/month";
}

export function petAccessMessage(access:Access, storeActive=false) {
  if (access.canAdd) return "";
  if (!access.product) return storeActive
    ? "Your purchase is syncing. Refresh or restore your plan before adding a pet. Don’t purchase again."
    : "You need a plan to add a pet. Review your options or restore an existing purchase.";
  const current = HOUSEHOLD_PLANS.find(p=>productFor(p.id,"monthly")===access.product);
  const next = planForOwnedPets(access.owned+1);
  if (!current || current.pets===Infinity || current.pets>=access.owned+1)
    return "We couldn’t confirm an available pet slot. Refresh your plan.";
  return current.label+" covers "+current.pets+(current.pets===1?" pet.":" pets.")+
    " You own "+access.owned+". Review "+next.label+" to add another pet. Shared pets don’t count.";
}
