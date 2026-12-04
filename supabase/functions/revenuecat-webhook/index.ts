/**
 * RevenueCat calls this when a subscriber pays, renews or is refunded.
 * The rules live in handler.ts. This file only connects them to the database.
 *
 * Deploy with --no-verify-jwt: RevenueCat sends its own Authorization value,
 * not a Supabase sign-in, and the handler checks that value on every request
 * before anything else happens. Set the same value as the function secret
 * PETWELL_REVENUECAT_WEBHOOK_SECRET and in RevenueCat's webhook settings.
 * See docs/CREATOR_CODES.md.
 */
import { serviceClient } from "../_shared/auth.ts";
import { webhookHandler } from "./handler.ts";

const UNIQUE_VIOLATION = "23505";

Deno.serve(webhookHandler({
  secret: Deno.env.get("PETWELL_REVENUECAT_WEBHOOK_SECRET") ?? null,

  async attributionFor(userIds) {
    const { data, error } = await serviceClient().from("creator_attributions")
      .select("partner_id, attributed_at, share_percent, term_months, hold_days")
      .in("user_id", userIds).order("attributed_at").limit(1);
    if (error) throw error;
    const first = data?.[0];
    return first ? {
      partnerId: first.partner_id,
      attributedAt: first.attributed_at,
      terms: { share_percent: first.share_percent, term_months: first.term_months, hold_days: first.hold_days },
    } : null;
  },

  async accountExists(userIds) {
    const { data, error } = await serviceClient().from("profiles").select("id").in("id", userIds).limit(1);
    if (error) throw error;
    return (data?.length ?? 0) > 0;
  },

  async partnerByCode(code) {
    const { data, error } = await serviceClient().from("creator_partners").select("id").eq("code", code).maybeSingle();
    if (error) throw error;
    return data?.id ?? null;
  },

  async paymentByTransaction(transactionId, store) {
    const query = serviceClient().from("subscription_payments")
      .select("partner_id").eq("kind", "payment").eq("transaction_id", transactionId);
    const { data, error } = await (store === null ? query.is("store", null) : query.eq("store", store))
      .order("occurred_at").order("event_id").limit(1);
    if (error) throw error;
    const first = data?.[0];
    return first ? { partnerId: first.partner_id } : null;
  },

  async record(row) {
    const { error } = await serviceClient().from("subscription_payments").insert(row);
    if (!error) return "recorded";
    // The ledger takes each event id once. A second delivery of the same event lands here.
    if (error.code === UNIQUE_VIOLATION) return "duplicate";
    throw error;
  },

  // One-way, so the ledger can tell one subscriber from the next without holding who they are.
  async hash(value) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`petwell-subscriber:${value}`));
    return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
  },

  log: line => console.error(line),
}));
