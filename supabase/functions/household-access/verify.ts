// Trust the RevenueCat REST response for this signed-in user, never a client receipt or tier.
const products = new Set(["petwell_individual_monthly","petwell_family_monthly","petwell_unlimited_monthly"]);
type Obj = Record<string, unknown>;
function object(v:unknown): Obj {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw Error("Invalid subscriber response");
  return v as Obj;
}
function timestamp(value:unknown):number {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) throw Error("Invalid expiry");
  return Date.parse(value);
}
export function verifiedAccess(raw:unknown, now:number, entitlement="Petwell Pro") {
  const subscriber=object(object(raw).subscriber);
  const item=object(subscriber.entitlements)[entitlement];
  const inactive={product:null,until:null,sandbox:false};
  if (item===undefined) return inactive;
  const active=object(item);
  const identifier=active.product_identifier;
  if (typeof identifier!=="string") throw Error("Unrecognized plan");
  // RevenueCat REST can return Google's plan separately from its subscription.
  // Store the same three canonical IDs in the capacity check on both platforms.
  const product=identifier.replace(/:monthly$/, "");
  if (!products.has(product)) throw Error("Unrecognized plan");
  const subscriptions=object(subscriber.subscriptions);
  const sub=object(subscriptions[identifier] ?? subscriptions[product]);
  if (typeof sub.is_sandbox!=="boolean") throw Error("Unexpected environment");
  if (sub.store==="play_store") {
    const plans=[active.product_plan_identifier, sub.product_plan_identifier].filter(p=>p!=null);
    if ((!plans.length && identifier===product) || plans.some(p=>p!=="monthly")) throw Error("Unexpected base plan");
  } else if (sub.store!=="app_store" || identifier!==product) throw Error("Unexpected store");
  if (sub.refunded_at) return inactive;
  // A cancellation stops renewal, but access lasts through the paid period.
  const end=Math.min(timestamp(active.expires_date),timestamp(sub.expires_date));
  const grace=sub.grace_period_expires_date ? timestamp(sub.grace_period_expires_date) : 0;
  const until=Math.max(end,grace);
  return until>now?{product,until:new Date(until).toISOString(),sandbox:sub.is_sandbox}:inactive;
}
