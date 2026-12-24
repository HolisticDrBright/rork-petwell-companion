/** The old default offering contains unrelated Test Store products. The iOS
 * checkout and the final purchase check must select the same Apple catalog. */
export const IOS_HOUSEHOLD_OFFERING = "petwell_ios_household";
export const PLAY_HOUSEHOLD_OFFERING = "petwell_android_household";
export const PLAY_BASE_PLAN = "monthly";

/** Policy guardrails. Always display the localized price and eligibility from the store. */
export const TRIAL_DAYS = 14;

// Reviewers don't have to buy. Keep Apple's test sheet available only for
// the specific iOS review account authorized for sandbox transactions.
export function mayShowCheckout(access: {enabled: boolean; reviewAccess?: boolean; appleReviewCheckout?: boolean}, os: string) {
  if (access.reviewAccess === true) {
    return os === "ios" && access.appleReviewCheckout === true;
  }
  return access.enabled === true;
}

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
export const storeProductFor = (tier: typeof HOUSEHOLD_PLANS[number]["id"], play:boolean) =>
  productFor(tier, "monthly") + (play ? ":" + PLAY_BASE_PLAN : "");
export function planForOwnedPets(owned:number) {
  if(!Number.isInteger(owned) || owned<0) throw Error("Invalid pet count");
  return HOUSEHOLD_PLANS.find(plan=>plan.pets>=owned)!;
}
/** Only call with the active entitlement's store product. Creator attribution
 * is intentionally absent. A complimentary offer uses the unlimited product. */
export function capacityForProduct(activeProductId?:string) {
  const found = HOUSEHOLD_PLANS.find(p=>productFor(p.id,"annual")===activeProductId ||
    productFor(p.id,"monthly")===activeProductId || storeProductFor(p.id,true)===activeProductId);
  return found?.pets ?? 0;
}

/** Verify store metadata on iOS. Trial eligibility remains the store's decision.
 * No customer information or referral attribution enters this check. */
type PlayPhase = {
  billingPeriod: { iso8601: string };
  recurrenceMode: number | null;
  billingCycleCount: number | null;
  price: { amountMicros: number; currencyCode: string; formatted: string };
};
interface StoreItem {
  identifier:string;subscriptionPeriod:string|null;price:number;currencyCode:string;priceString:string;
  introPrice:{price:number;period:string;cycles:number}|null;
  defaultOption?: {
    id:string; isBasePlan:boolean; productId:string; storeProductId:string;
    pricingPhases: readonly PlayPhase[];
  } | null;
}
// Google returns the offer this account is eligible for, or the paid base plan.
// Validate the specific Play option and its renewal before passing it to the store.
export function playTrial(item:StoreItem) {
  const o=item.defaultOption;
  if (!o || o.storeProductId!==item.identifier || o.productId+":"+PLAY_BASE_PLAN!==item.identifier) return null;
  const phases=o.pricingPhases;
  const renewal=phases[phases.length-1];
  if (!renewal || renewal.recurrenceMode!==1 || (renewal.billingCycleCount??0)!==0 ||
      renewal.billingPeriod.iso8601!=="P1M" ||
      renewal.price.currencyCode!=="USD" || renewal.price.amountMicros!==Math.round(item.price*1e6) ||
      renewal.price.formatted!==item.priceString) return null;
  if (o.isBasePlan) return o.id===PLAY_BASE_PLAN && phases.length===1 ? "ineligible" : null;
  const trial=phases[0];
  if (o.id!==PLAY_BASE_PLAN+":trial-14d" || phases.length!==2 ||
      trial.recurrenceMode!==2 || trial.billingCycleCount!==1 || trial.price.amountMicros!==0 ||
      trial.price.currencyCode!==renewal.price.currencyCode ||
      !["P14D","P2W"].includes(trial.billingPeriod.iso8601)) return null;
  return "eligible";
}
export function householdOfferReady(products:readonly StoreItem[], play=false){
  if(products.length!==HOUSEHOLD_PLANS.length || new Set(products.map(p=>p.currencyCode)).size!==1)return false;
  return HOUSEHOLD_PLANS.every(plan=>{
    const p=products.find(row=>row.identifier===storeProductFor(plan.id,play));
    if(!p||!p.priceString.trim()||p.currencyCode!=="USD"||!Number.isFinite(p.price)||Math.round(p.price*100)!==plan.monthly)return false;
    if(play)return playTrial(p)!==null;
    if(p.subscriptionPeriod!=="P1M")return false;
    const intro=p.introPrice;
    if(!intro||intro.price!==0||!Number.isInteger(intro.cycles)||intro.cycles<1)return false;
    const duration=/^P([1-9]\d*)([WD])$/.exec(intro.period);
    return !!duration&&Number(duration[1])*(duration[2]==="W"?7:1)*intro.cycles===TRIAL_DAYS;
  });
}
