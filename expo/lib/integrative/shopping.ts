import type { ProductAction } from "../protocols/productSafety";

// Exact product-page paths only. Never infer customer attribution from a
// merchant's affiliate program URL. No pet, owner or session data goes out.
type Approval = { page: string; tracked: string; mobilePermission: true; attributionTested: true; expires: string };
const approved: readonly Approval[] = [];
const item = /^https:\/\/(?:adoredbeast\.com|drjudymorgan\.com|realmushrooms\.com|wizardsciences\.com|www\.standardprocess\.com)\/products\/[a-z0-9][a-z0-9_-]*\/?$/i;
const retailer = /^https:\/\/www\.chewy\.com\/[a-z0-9-]+\/dp\/\d+\/?$/i;

export function shoppingLink(page: string | null | undefined, action: ProductAction | null, fallback?: string | null) {
  if (action !== "recommend") return null;
  const valid = (s?: string | null): s is string => !!s && !/affiliate|partner|signup|practitioner|wholesale|[\s\\]/i.test(s) && (item.test(s) || retailer.test(s));
  const direct = valid(page) ? page : valid(fallback) ? fallback : null;
  if (!direct) return null;
  const deal = approved.find(a => a.page === direct && a.mobilePermission && a.attributionTested &&
    Date.now() < Date.parse(a.expires) && a.tracked.startsWith(direct + "?") && /^[a-z0-9_-]+=[a-z0-9_-]+$/i.test(a.tracked.slice(direct.length+1)));
  return {url: deal?.tracked ?? direct, affiliate: !!deal};
}
