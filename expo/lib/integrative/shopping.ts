import type { ProductAction } from "../protocols/productSafety";
import { guide } from "./guideCatalog";

// Exact product-page paths only. Never infer customer attribution from a
// merchant's affiliate program URL. No pet, owner or session data goes out.
type Approval = {
  page: string;
  tracked: string;
  mobilePermission: true;
  attributionTested: true;
  expires: string;
  discount?: { code: string; terms: string; tested: true; expires: string };
};
const approved: readonly Approval[] = [];
const item =
  /^https:\/\/(?:adoredbeast\.com|drjudymorgan\.com|realmushrooms\.com|wizardsciences\.com|www\.standardprocess\.com)\/products\/[a-z0-9][a-z0-9_-]*\/?$/i;
const retailer = /^https:\/\/www\.chewy\.com\/[a-z0-9-]+\/dp\/\d+\/?$/i;

const gear = new Set(guide.filter((i) => i.kind === "Equipment" && i.page).map((i) => i.page));
export function verifiedDiscount(deal: Approval | undefined, now: number) {
  const d = deal?.discount;
  if (
    !deal?.mobilePermission ||
    !deal.attributionTested ||
    !(now < Date.parse(deal.expires)) ||
    !d?.tested ||
    !(now < Date.parse(d.expires)) ||
    !/^[A-Z0-9_-]{2,32}$/i.test(d.code) ||
    !d.terms.trim()
  )
    return undefined;
  return d;
}

export function shoppingLink(
  page: string | null | undefined,
  action: ProductAction | null,
  fallback?: string | null,
) {
  if (action !== "recommend") return null;
  const valid = (s?: string | null): s is string =>
    !!s &&
    !/affiliate|partner|signup|practitioner|wholesale|[\s\\]/i.test(s) &&
    (item.test(s) || retailer.test(s));
  const direct = page && gear.has(page) ? page : valid(page) ? page : valid(fallback) ? fallback : null;
  if (!direct) return null;
  const deal = approved.find(
    (a) =>
      a.page === direct &&
      a.mobilePermission &&
      a.attributionTested &&
      Date.now() < Date.parse(a.expires) &&
      a.tracked.startsWith(direct + "?") &&
      /^[a-z0-9_-]+=[a-z0-9_-]+$/i.test(a.tracked.slice(direct.length + 1)),
  );
  const discount = verifiedDiscount(deal, Date.now());
  return { url: deal?.tracked ?? direct, affiliate: !!deal, ...(discount ? { discount } : {}) };
}
