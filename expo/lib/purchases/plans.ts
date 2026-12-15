/** Research preview only. Store checkout must use the localized price and
 * eligibility returned by the store, never the research prices here. */
export const TRIAL_DAYS = 14;
export const HOUSEHOLD_PLANS = [
  { id:"individual", label:"Individual", pets:1, monthly:999 },
  { id:"family", label:"Family", pets:4, monthly:1499 },
  { id:"unlimited", label:"Unlimited", pets:Infinity, monthly:1999 },
] as const;
export function alternativeMonthly(owned:number){
  if(!Number.isInteger(owned) || owned<1) throw Error("Invalid household size");
  return 1000 + (owned-1)*500;
}
export const priceUSD = (cents:number) => "$" + (cents/100).toFixed(2);
export const productFor = (tier:typeof HOUSEHOLD_PLANS[number]["id"], period:"monthly"|"annual") =>
  "petwell_"+tier+"_"+period;
export function planForOwnedPets(owned:number) {
  if(!Number.isInteger(owned) || owned<0) throw Error("Invalid pet count");
  return HOUSEHOLD_PLANS.find(plan=>plan.pets>=owned)!;
}
/** Only call with the active entitlement's store product. Creator attribution
 * is intentionally absent. A complimentary offer uses the unlimited product. */
export function capacityForProduct(activeProductId?:string) {
  const found = HOUSEHOLD_PLANS.find(p=>productFor(p.id,"annual")===activeProductId || productFor(p.id,"monthly")===activeProductId);
  return found?.pets ?? 0;
}
