import type { CustomerInfo } from "./types";
import { HOUSEHOLD_PLANS, productFor, storeProductFor } from "./plans";

// A household can use a different platform from the one that billed it.
export function subscriptionManagementURL(os: string, activeStore?: string | null) {
  if (os !== "android" && os !== "ios") return null;
  const apple = activeStore === "APP_STORE" || activeStore === "MAC_APP_STORE";
  return apple || (os === "ios" && activeStore !== "PLAY_STORE")
    ? "https://apps.apple.com/account/subscriptions"
    : "https://play.google.com/store/account/subscriptions";
}

export function planStatus(product: string, owned: number, entitlement: CustomerInfo["entitlements"]["active"][string] | undefined, now = Date.now()) {
  const tier = HOUSEHOLD_PLANS.find(p => productFor(p.id, "monthly") === product);
  if (!tier) return null;
  const left = tier.pets - owned;
  const capacity = !Number.isFinite(left) ? "Unlimited pets" : left < 0 ?
    "Over the limit by " + -left + ". Existing records remain available." :
    left === 1 ? "1 pet slot left" : left + " pet slots left";
  const end = entitlement?.expirationDate ? Date.parse(entitlement.expirationDate) : NaN;
  const base = { label: tier.label, capacity };
  const matches = entitlement?.productIdentifier === product ||
    (entitlement?.store === "PLAY_STORE" && entitlement.productIdentifier === storeProductFor(tier.id,true));
  if (!entitlement?.isActive || !matches || !Number.isFinite(end) || end <= now) {
    return { ...base, details: null };
  }
  const trial = entitlement.periodType === "TRIAL";
  const billingIssue = !!entitlement.billingIssueDetectedAt;
  const renews = entitlement.willRenew && !billingIssue;
  const test = entitlement.isSandbox;
  const hour = 3600000;
  const lead = end - now > 48*hour ? 48 : test ? 1 : 25;
  const remindAt = trial && renews && end - now > lead*hour ? end - lead*hour : null;
  return { ...base, details: { trial, end, renews, test, billingIssue, remindAt, store: entitlement.store==="PLAY_STORE" ? "Google Play" : "Apple" } };
}
