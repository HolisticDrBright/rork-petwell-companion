/** The old default offering contains unrelated Test Store products. The iOS
 * checkout and the final purchase check must select the same Apple catalog. */
export const IOS_HOUSEHOLD_OFFERING = "petwell_ios_household";

/** Policy guardrails. Always display the localized price and eligibility from the store. */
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

/** Verify store metadata on iOS. Trial eligibility remains the store's decision.
 * No customer information or referral attribution enters this check. */
interface StoreItem {
  identifier:string;subscriptionPeriod:string|null;price:number;currencyCode:string;priceString:string;
  introPrice:{price:number;period:string;cycles:number}|null;
}
export function householdOfferReady(products:readonly StoreItem[]){
  if(products.length!==HOUSEHOLD_PLANS.length || new Set(products.map(p=>p.currencyCode)).size!==1)return false;
  return HOUSEHOLD_PLANS.every(plan=>{
    const p=products.find(row=>row.identifier===productFor(plan.id,"monthly"));
    if(!p||p.subscriptionPeriod!=="P1M"||!p.priceString.trim()||!p.currencyCode||!Number.isFinite(p.price)||p.price<=0)return false;
    if(p.currencyCode==="USD"&&Math.round(p.price*100)!==plan.monthly)return false;
    const intro=p.introPrice;
    if(!intro||intro.price!==0||!Number.isInteger(intro.cycles)||intro.cycles<1)return false;
    const duration=/^P([1-9]\d*)([WD])$/.exec(intro.period);
    return !!duration&&Number(duration[1])*(duration[2]==="W"?7:1)*intro.cycles===TRIAL_DAYS;
  });
}
