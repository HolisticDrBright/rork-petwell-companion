/**
 * The payment webhook: how a store payment becomes a line in the ledger.
 *
 * RevenueCat calls this function when a subscriber pays, renews or is
 * refunded. Each of those becomes one row, credited to the creator whose code
 * the subscriber holds. The payout statement is built from those rows, so what
 * is checked here is that the rows are right:
 *   - only a caller with the shared secret is listened to;
 *   - only real money is recorded: no sandbox purchases, no free trials;
 *   - the amount kept is what Petwell receives, after the store's commission
 *     and tax as the store reports them, and it is left empty, not guessed,
 *     when the store does not report them;
 *   - a payment is credited to a creator only if the subscriber already held
 *     that creator's code when they paid;
 *   - a refund is charged to whoever was credited for the payment it reverses;
 *   - a delivery that arrives twice is recorded once;
 *   - the ledger never receives the account's id, only a hash of it.
 *
 * Run: bun supabase/tests/revenuecat-webhook.test.ts
 */
import assert from "node:assert/strict";
import { moneyFromEvent, webhookHandler, type LedgerRow, type WebhookDeps } from "../functions/revenuecat-webhook/handler.ts";

const SECRET = "Bearer test-webhook-secret";
const ALICE = "f0e0d0c0-b0a0-4000-8000-000000000062";
const GONE = "f0e0d0c0-b0a0-4000-8000-000000000099";
const NOBODY = "f0e0d0c0-b0a0-4000-8000-000000000070";
const SAMPLE = "partner-sample";
const RESCUE = "partner-rescue";
const PILOT_TERMS = { share_percent: 25, term_months: 12, hold_days: 30 };
const at = (iso: string) => new Date(iso).getTime();

function server(start: { secret?: string | null } = {}) {
  const ledger: LedgerRow[] = [];
  const attributions = new Map<string, { partnerId: string; attributedAt: string }>([[ALICE, { partnerId: SAMPLE, attributedAt: "2026-11-01T00:00:00.000Z" }]]);
  const partners = new Map<string, string>([["SAMPLE", SAMPLE], ["EXAMPLERESCUE", RESCUE]]);
  /** Accounts that exist. GONE has been deleted. */
  const accounts = new Set<string>([ALICE, NOBODY]);
  const asked = { attribution: [] as string[][], code: [] as string[] };
  const logged: string[] = [];
  let failStorage = false;
  const deps: WebhookDeps = {
    secret: start.secret === undefined ? SECRET : start.secret,
    async attributionFor(userIds) {
      asked.attribution.push(userIds);
      for (const id of userIds) { const found = attributions.get(id); if (found) return { ...found, terms: PILOT_TERMS }; }
      return null;
    },
    async accountExists(userIds) { return userIds.some(id => accounts.has(id)); },
    async partnerByCode(code) { asked.code.push(code); return partners.get(code) ?? null; },
    async paymentByTransaction(transactionId, store) {
      const found = ledger.find(row => row.kind === "payment" && row.transaction_id === transactionId && row.store === store);
      return found ? { partnerId: found.partner_id } : null;
    },
    async record(row) {
      if (failStorage) throw Object.assign(new Error(`database unavailable while writing ${row.subscriber_key}`), { code: "57P03" });
      if (ledger.some(existing => existing.event_id === row.event_id)) return "duplicate";
      ledger.push(row);
      return "recorded";
    },
    async hash(value) { return `hash(${value})`; },
    log(line) { logged.push(line); },
  };
  return { handler: webhookHandler(deps), ledger, attributions, accounts, asked, logged, breakStorage: () => { failStorage = true; } };
}

let serial = 0;
/** A RevenueCat event in the documented envelope, a paid first purchase unless told otherwise. */
function event(over: Record<string, unknown> = {}) {
  serial++;
  return {
    api_version: "1.0",
    event: {
      id: `evt-${serial}`, type: "INITIAL_PURCHASE", environment: "PRODUCTION", store: "APP_STORE",
      app_user_id: ALICE, original_app_user_id: ALICE, aliases: [ALICE],
      product_id: "petwell_individual_monthly", period_type: "NORMAL",
      price: 9.99, price_in_purchased_currency: 9.99, currency: "USD",
      commission_percentage: 0.3, tax_percentage: 0, takehome_percentage: 0.7,
      purchased_at_ms: at("2026-12-01T10:00:00Z"), event_timestamp_ms: at("2026-12-01T10:00:05Z"),
      transaction_id: `tx-${serial}`, original_transaction_id: `otx-${serial}`,
      subscriber_attributes: {}, ...over,
    },
  };
}
const post = (body: unknown, authorization: string | null = SECRET) => new Request("https://example.test/revenuecat-webhook", {
  method: "POST", body: typeof body === "string" ? body : JSON.stringify(body),
  headers: authorization === null ? {} : { Authorization: authorization },
});

// ── Who is listened to ──────────────────────────────────────────────────────
{
  const { handler, ledger } = server();
  assert.equal((await handler(post(event(), null))).status, 401, "no Authorization header");
  assert.equal((await handler(post(event(), "Bearer wrong"))).status, 401, "the wrong secret");
  assert.equal((await handler(post(event(), SECRET.slice(0, -1)))).status, 401, "nearly the right secret");
  assert.equal((await handler(new Request("https://example.test/revenuecat-webhook", { method: "GET", headers: { Authorization: SECRET } }))).status, 405);
  assert.equal((await handler(post("{not json"))).status, 400);
  assert.equal((await handler(post({ api_version: "1.0" }))).status, 400, "an envelope with no event");
  assert.equal((await handler(post({ event: { type: "RENEWAL" } }))).status, 400, "an event with no id");
  assert.deepEqual(ledger, [], "nothing above reached the ledger");
}
{
  // With no secret set on the server the function is not ready. It refuses everything, and says
  // so in a way that makes RevenueCat try again later, so no payment is lost to a half-finished setup.
  for (const secret of [null, ""]) {
    const { handler, ledger } = server({ secret });
    assert.equal((await handler(post(event(), ""))).status, 503);
    assert.equal((await handler(post(event(), SECRET))).status, 503);
    assert.deepEqual(ledger, []);
  }
}
console.log("PASS only a caller with the shared secret is listened to, and a server with no secret refuses everyone");

// ── What counts as money ────────────────────────────────────────────────────
const m = (over: Record<string, unknown>) => moneyFromEvent(event(over).event);
assert.deepEqual(m({}), { kind: "payment", gross: 9.99, proceeds: 6.99 }, "a first purchase: 30% commission");
assert.deepEqual(m({ type: "RENEWAL", commission_percentage: 0.15, tax_percentage: 0.0825 }), { kind: "payment", gross: 9.99, proceeds: 7.67 }, "a renewal: 15% commission and sales tax");
assert.deepEqual(m({ type: "NON_RENEWING_PURCHASE", price: 149.99, commission_percentage: 0.15 }), { kind: "payment", gross: 149.99, proceeds: 127.49 }, "a lifetime purchase");
assert.deepEqual(m({ type: "CANCELLATION", cancel_reason: "CUSTOMER_SUPPORT", price: -9.99 }), { kind: "refund", gross: -9.99, proceeds: -6.99 }, "a refund is money out");
// RevenueCat documents a refund's price as negative. A refund is recorded as money out whichever way the amount is signed,
// because a missed refund is a creator paid for money that went back.
assert.deepEqual(m({ type: "CANCELLATION", cancel_reason: "CUSTOMER_SUPPORT", price: 9.99 }), { kind: "refund", gross: -9.99, proceeds: -6.99 }, "a refund reported with a positive amount");
assert.deepEqual(m({ type: "REFUND_REVERSED", price: 9.99 }), { kind: "refund_reversal", gross: 9.99, proceeds: 6.99 }, "a restored refund is a distinct credit");
// The older field, on an event that carries no commission figure.
assert.deepEqual(m({ commission_percentage: undefined, tax_percentage: undefined, takehome_percentage: 0.85 }), { kind: "payment", gross: 9.99, proceeds: 8.49 });
// The store reported nothing about what it kept. The amount is left empty for someone to fill in. It is not guessed.
assert.deepEqual(m({ commission_percentage: undefined, tax_percentage: undefined, takehome_percentage: undefined }), { kind: "payment", gross: 9.99, proceeds: null });
assert.deepEqual(m({ commission_percentage: 1.7 }), { kind: "payment", gross: 9.99, proceeds: null }, "a commission above 100% is not a commission");
for (const [what, over] of [
  ["a free trial starting", { price: 0, period_type: "TRIAL" }],
  ["someone turning off renewal", { type: "CANCELLATION", cancel_reason: "UNSUBSCRIBE", price: 0 }],
  ["a subscription lapsing", { type: "EXPIRATION", price: 9.99 }],
  ["a billing problem", { type: "BILLING_ISSUE", price: 9.99 }],
  ["a plan change", { type: "PRODUCT_CHANGE", price: 9.99 }],
  ["RevenueCat's test button", { type: "TEST", price: 9.99 }],
  ["a purchase with no price", { price: null }],
  ["a purchase with a price that is not a number", { price: "9.99 USD" }],
  ["a payment event with a negative price", { type: "RENEWAL", price: -9.99 }],
  ["a cancellation that is not a refund, carrying the plan's price", { type: "CANCELLATION", cancel_reason: "UNSUBSCRIBE", price: 9.99 }],
  ["a cancellation with a positive price and no reason", { type: "CANCELLATION", price: 9.99 }],
  ["a refund of nothing", { type: "CANCELLATION", cancel_reason: "CUSTOMER_SUPPORT", price: 0 }],
  ["a purchase someone else in the family paid for", { is_family_share: true }],
  ["a renewal shared through the family", { type: "RENEWAL", is_family_share: true }],
] as const) assert.equal(m(over), null, `${what} moves no money`);
console.log("PASS payments, renewals, lifetime purchases and refunds are money, net of what the store kept, and nothing else is");

// ── Recording ───────────────────────────────────────────────────────────────
{
  const { handler, ledger } = server();
  const first = event({ transaction_id: "tx-first", original_transaction_id: "otx-alice" });
  const answer = await handler(post(first));
  assert.equal(answer.status, 200);
  assert.deepEqual(await answer.json(), { recorded: true });
  assert.deepEqual(ledger, [{
    event_id: first.event.id, kind: "payment", subscriber_key: `hash(${ALICE})`, partner_id: SAMPLE,
    store: "APP_STORE", product_id: "petwell_individual_monthly", transaction_id: "tx-first", original_transaction_id: "otx-alice",
    gross_usd: 9.99, proceeds_usd: 6.99, occurred_at: "2026-12-01T10:00:00.000Z",
    ...PILOT_TERMS,
  }]);
  assert.ok(!JSON.stringify(ledger).replaceAll(`hash(${ALICE})`, "").includes(ALICE), "the account id reaches the ledger only inside the hash");
  assert.ok(!("user_id" in ledger[0]) && !("app_user_id" in ledger[0]), "the ledger row has no account id field");

  // RevenueCat retries with the same event id. The second delivery is accepted and changes nothing.
  const again = await handler(post(first));
  assert.equal(again.status, 200);
  assert.deepEqual(await again.json(), { recorded: false, reason: "already recorded" });
  assert.equal(ledger.length, 1);

  // Sandbox purchases are test money, and a trial is no money. Both are answered with 200 so they are not retried.
  for (const ignored of [event({ environment: "SANDBOX" }), event({ environment: undefined }), event({ price: 0, period_type: "TRIAL" }), event({ type: "EXPIRATION" })]) {
    const response = await handler(post(ignored));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).recorded, false);
  }
  assert.equal(ledger.length, 1);

  // A renewal a month later.
  await handler(post(event({ type: "RENEWAL", transaction_id: "tx-second", original_transaction_id: "otx-alice", purchased_at_ms: at("2027-01-01T10:00:00Z") })));
  assert.equal(ledger.length, 2);
  assert.equal(ledger[1].partner_id, SAMPLE);
  assert.equal(ledger[1].occurred_at, "2027-01-01T10:00:00.000Z");

  // That renewal is refunded. The refund is dated when it happened and charged to the creator who was credited.
  await handler(post(event({
    type: "CANCELLATION", cancel_reason: "CUSTOMER_SUPPORT", price: -9.99, transaction_id: "tx-second", original_transaction_id: "otx-alice",
    purchased_at_ms: at("2027-01-01T10:00:00Z"), event_timestamp_ms: at("2027-01-09T16:30:00Z"),
  })));
  assert.equal(ledger.length, 3);
  assert.deepEqual({ kind: ledger[2].kind, partner: ledger[2].partner_id, gross: ledger[2].gross_usd, proceeds: ledger[2].proceeds_usd, at: ledger[2].occurred_at, tx: ledger[2].transaction_id },
    { kind: "refund", partner: SAMPLE, gross: -9.99, proceeds: -6.99, at: "2027-01-09T16:30:00.000Z", tx: "tx-second" });
}
console.log("PASS a payment is recorded once, without the account's id, and its refund is charged to the same creator");

{
  const { handler, ledger } = server();
  const refund = event({ type: "CANCELLATION", price: -9.99, transaction_id: "late-purchase",
    event_timestamp_ms: at("2026-12-07T10:00:00Z") });
  await handler(post(refund));
  await handler(post(refund));
  await handler(post(event({ transaction_id: "late-purchase" })));
  await handler(post(event({ type: "REFUND_REVERSED", transaction_id: "late-purchase",
    event_timestamp_ms: at("2026-12-09T10:00:00Z") })));
  assert.deepEqual(ledger.map(row => [row.kind, row.partner_id, row.occurred_at]), [
    ["refund", null, "2026-12-07T10:00:00.000Z"],
    ["payment", SAMPLE, "2026-12-01T10:00:00.000Z"],
    ["refund_reversal", SAMPLE, "2026-12-09T10:00:00.000Z"],
  ]);
  assert.equal(ledger[1].term_months, 12, "the purchase stores the referral's terms");
}

// ── Who is credited ─────────────────────────────────────────────────────────
{
  const { handler, ledger, attributions, asked } = server();
  // Paid before the code was redeemed: not the creator's subscriber yet.
  await handler(post(event({ purchased_at_ms: at("2026-10-15T10:00:00Z"), transaction_id: "tx-early" })));
  assert.equal(ledger[0].partner_id, null, "a payment made before the code was redeemed is not credited");
  // And a refund of that payment is not charged to the creator either, though the account holds the code by now.
  await handler(post(event({ type: "CANCELLATION", price: -9.99, transaction_id: "tx-early", event_timestamp_ms: at("2026-12-05T10:00:00Z") })));
  assert.equal(ledger[1].partner_id, null, "a refund follows the payment it reverses");

  // Someone with no code.
  const nobody = NOBODY;
  await handler(post(event({ app_user_id: nobody, original_app_user_id: nobody, aliases: [nobody] })));
  assert.equal(ledger[2].partner_id, null);
  assert.equal(ledger[2].subscriber_key, `hash(${nobody})`);

  // Bought before signing in, so the store account is known by an earlier id as well. The account is found through its aliases.
  await handler(post(event({ app_user_id: "$RCAnonymousID:abc123", original_app_user_id: "$RCAnonymousID:abc123", aliases: ["$RCAnonymousID:abc123", ALICE] })));
  assert.equal(ledger[3].partner_id, SAMPLE);
  assert.deepEqual(asked.attribution.at(-1), [ALICE], "only ids that could be accounts are looked up");
  assert.equal(ledger[3].subscriber_key, `hash(${ALICE})`, "and the subscriber is the account, however the store names them, so they are counted once");

  // The account has been deleted, and the subscription is still paying. Its attribution went with the
  // account, but the code is still attached to the purchase account, and that is what is used.
  const attached = (value: string, updatedAt: string) => ({ creator_code: { value, updated_at_ms: at(updatedAt) } });
  await handler(post(event({ app_user_id: GONE, original_app_user_id: GONE, aliases: [GONE], subscriber_attributes: attached("examplerescue", "2026-11-20T00:00:00Z") })));
  assert.equal(ledger[4].partner_id, RESCUE);
  assert.deepEqual(asked.code, ["EXAMPLERESCUE"]);
  // Attached after this payment was made: not credited.
  await handler(post(event({ app_user_id: GONE, original_app_user_id: GONE, aliases: [GONE], subscriber_attributes: attached("EXAMPLERESCUE", "2026-12-25T00:00:00Z") })));
  assert.equal(ledger[5].partner_id, null);
  // A code nobody has, or something that is not a code.
  await handler(post(event({ app_user_id: GONE, original_app_user_id: GONE, aliases: [GONE], subscriber_attributes: attached("NOSUCHCODE", "2026-11-20T00:00:00Z") })));
  await handler(post(event({ app_user_id: GONE, original_app_user_id: GONE, aliases: [GONE], subscriber_attributes: { creator_code: { value: "!!" } } })));
  assert.equal(ledger[6].partner_id, null);
  assert.equal(ledger[7].partner_id, null);

  // An account that holds a code is credited by that code, whatever is attached to the purchase account.
  attributions.set(ALICE, { partnerId: SAMPLE, attributedAt: "2026-11-01T00:00:00.000Z" });
  await handler(post(event({ subscriber_attributes: attached("EXAMPLERESCUE", "2026-11-02T00:00:00Z") })));
  assert.equal(ledger[8].partner_id, SAMPLE, "the first code the account redeemed is the one that counts");
  // Even for a payment made before that code was redeemed: the purchase account's copy is not a second chance.
  asked.code.length = 0;
  await handler(post(event({ purchased_at_ms: at("2026-10-15T10:00:00Z"), subscriber_attributes: attached("EXAMPLERESCUE", "2026-10-01T00:00:00Z") })));
  assert.equal(ledger[9].partner_id, null);
  assert.deepEqual(asked.code, [], "the attached code is read only when the account holds none");

  // The database writes the moment a code was redeemed to the microsecond, and an account id may arrive in capitals.
  attributions.set(ALICE, { partnerId: SAMPLE, attributedAt: "2026-12-01 09:59:59.999999+00" });
  await handler(post(event({ app_user_id: ALICE.toUpperCase(), original_app_user_id: ALICE.toUpperCase(), aliases: [] })));
  assert.equal(ledger[10].partner_id, SAMPLE);
  assert.equal(ledger[10].subscriber_key, `hash(${ALICE})`);
  assert.deepEqual(asked.attribution.at(-1), [ALICE]);

  // Someone who bought without an account at all is still one subscriber, by the first name the store gave them.
  await handler(post(event({ app_user_id: "$RCAnonymousID:later", original_app_user_id: "$RCAnonymousID:first", aliases: ["$RCAnonymousID:later", "$RCAnonymousID:first"] })));
  assert.equal(ledger[11].subscriber_key, "hash($RCAnonymousID:first)");
  assert.equal(ledger[11].partner_id, null);
}
{
  // For an account that exists, the database is the only word on which code it holds. If it holds none,
  // nothing attached to its purchases can credit a creator: not a code left over on the phone from someone
  // else's sign-in, and not one an admin has since taken off the account.
  const { handler, ledger, asked } = server();
  const attached = { creator_code: { value: "SAMPLE", updated_at_ms: at("2026-11-20T00:00:00Z") } };
  await handler(post(event({ app_user_id: NOBODY, original_app_user_id: NOBODY, aliases: [NOBODY], subscriber_attributes: attached })));
  assert.equal(ledger[0].partner_id, null, "an account with no code is not credited by what is attached to its purchases");
  assert.deepEqual(asked.code, []);
  // The same purchase record with the account gone: the attached code is all there is, and it is used.
  await handler(post(event({ app_user_id: GONE, original_app_user_id: GONE, aliases: [GONE], subscriber_attributes: attached })));
  assert.equal(ledger[1].partner_id, SAMPLE);
  // Bought without an account at all, which only a guest build allows: there is no account to ask about.
  await handler(post(event({ app_user_id: "$RCAnonymousID:guest", original_app_user_id: "$RCAnonymousID:guest", aliases: ["$RCAnonymousID:guest"], subscriber_attributes: attached })));
  assert.equal(ledger[2].partner_id, SAMPLE);
}
{
  // A refund of a payment that was never recorded is charged to nobody, whoever holds a code today.
  const { handler, ledger } = server();
  await handler(post(event({ type: "CANCELLATION", price: -9.99, transaction_id: "tx-never-seen", event_timestamp_ms: at("2026-12-05T10:00:00Z") })));
  assert.equal(ledger[0].kind, "refund");
  assert.equal(ledger[0].partner_id, null);
}
{
  // A refund comes to exactly what its payment did, to the cent, so the two cancel on the statement.
  for (const price of [9.99, 4.99, 0.99, 39.99, 149.99, 2.5, 10.05]) {
    for (const commission of [0.3, 0.15, 0.285]) {
      const paid = moneyFromEvent(event({ price, commission_percentage: commission, tax_percentage: 0.0725 }).event);
      const back = moneyFromEvent(event({ type: "CANCELLATION", price: -price, commission_percentage: commission, tax_percentage: 0.0725 }).event);
      assert.ok(paid && back && paid.proceeds !== null && back.proceeds !== null);
      assert.equal(paid.gross + back.gross, 0, `${price} at ${commission}`);
      assert.equal(paid.proceeds + back.proceeds, 0, `${price} at ${commission}`);
      assert.ok(Number.isInteger(Math.round(paid.proceeds * 100)) && Math.abs(paid.proceeds * 100 - Math.round(paid.proceeds * 100)) < 1e-6, "whole cents");
    }
  }
  // The store kept all of it, or reported a commission and no tax figure: the first is zero, the second is not known.
  assert.deepEqual(m({ commission_percentage: 1, tax_percentage: 0 }), { kind: "payment", gross: 9.99, proceeds: 0 });
  assert.deepEqual(m({ commission_percentage: 0.3, tax_percentage: undefined }), { kind: "payment", gross: 9.99, proceeds: null });
  assert.deepEqual(m({ commission_percentage: 0.7, tax_percentage: 0.4 }), { kind: "payment", gross: 9.99, proceeds: null }, "commission and tax above the whole price");
}
{
  // An event with nobody to hang it on cannot be put on any statement.
  const { handler, ledger } = server();
  assert.equal((await handler(post(event({ app_user_id: undefined, original_app_user_id: undefined, aliases: undefined })))).status, 400);
  assert.deepEqual(ledger, []);
}
{
  // The moment a code was redeemed, in every form the database is known to write it.
  for (const written of ["2026-12-01T09:59:59+00:00", "2026-12-01T09:59:59.123456+00:00", "2026-12-01 09:59:59.5+00", "2026-12-01T09:59:59Z", "2026-12-01T01:59:59-08:00"]) {
    const { handler, ledger, attributions } = server();
    attributions.set(ALICE, { partnerId: SAMPLE, attributedAt: written });
    await handler(post(event()));
    assert.equal(ledger[0].partner_id, SAMPLE, `redeemed at ${written}, paid a second later`);
  }
  for (const written of ["2026-12-01T10:00:01+00:00", "2026-12-01 10:00:00.5+00", "2026-12-01T02:00:01-08:00"]) {
    const { handler, ledger, attributions } = server();
    attributions.set(ALICE, { partnerId: SAMPLE, attributedAt: written });
    await handler(post(event()));
    assert.equal(ledger[0].partner_id, null, `redeemed at ${written}, after paying`);
  }
  // A time that cannot be read is a fault, not a reason to pay a creator nothing. The event is asked for again.
  const { handler, ledger, attributions, logged } = server();
  attributions.set(ALICE, { partnerId: SAMPLE, attributedAt: "last Tuesday" });
  assert.equal((await handler(post(event()))).status, 500);
  assert.deepEqual(ledger, []);
  assert.equal(logged.length, 1);
}
{
  // If the ledger cannot be written, the answer is an error, so RevenueCat sends the event again later.
  const { handler, breakStorage, logged } = server();
  breakStorage();
  const lost = event();
  const failed = await handler(post(lost));
  assert.equal(failed.status, 500);
  assert.ok(!JSON.stringify(await failed.json()).includes("database unavailable"), "the reason is not sent back to the caller");
  // The server's own log says which event and what kind of fault, and nothing about who paid.
  assert.deepEqual(logged, [`revenuecat-webhook could not record event ${lost.event.id}: Error 57P03`]);
  assert.ok(!logged.join().includes(ALICE) && !logged.join().includes("database unavailable"));
}
console.log("PASS a creator is credited only for payments made while the subscriber held their code, and a failed write asks for a retry");

{
  const { handler, ledger } = server();
  for(const input of [
    {store:"TEST_STORE"}, {store:"PLAY_STORE"}, {store:"STRIPE"},
    {product_id:"other_brand_monthly"}, {product_id:"petwell_family_monthly:monthly"},
    {store:"PLAY_STORE",product_id:"petwell_family_monthly:annual"},
    {type:"NON_RENEWING_PURCHASE"}, {period_type:"TRIAL",price:9.99},
  ]) {
    const res=await handler(post(event(input)));
    assert.equal(res.status,200);
    assert.equal((await res.json()).recorded,false);
  }
  assert.equal((await handler(post(event({transaction_id:null})))).status,400);
  assert.equal(ledger.length,0);
}
// Simulated 15% store commission and no tax. Actual rates come from each event.
for (const store of ["APP_STORE","PLAY_STORE"]) {
for (const [tier, price, expected] of [
  ["individual", 9.99, 8.49], ["family", 14.99, 12.74], ["unlimited", 19.99, 16.99],
] as const) {
  const { handler, ledger } = server();
  const base = {
    store, product_id: "petwell_" + tier + "_monthly" + (store==="PLAY_STORE" ? ":monthly" : ""),
    original_transaction_id: "trial-" + tier, commission_percentage: 0.15,
    tax_percentage: 0, price, price_in_purchased_currency: price,
  };
  const issue = async (overrides: Record<string, unknown>) => {
    const payload = event({ ...base, ...overrides });
    const res = await handler(post(payload));
    assert.equal(res.status, 200);
    return payload;
  };
  await issue({ environment: "SANDBOX" });
  await issue({ period_type: "TRIAL", price: 0, price_in_purchased_currency: 0 });
  assert.equal(ledger.length, 0);
  const paid = await issue({ type: "RENEWAL", is_trial_conversion: true, period_type: "TRIAL",
    purchased_at_ms: at("2026-12-15T10:00:00Z"), event_timestamp_ms: at("2026-12-15T10:00:01Z") });
  assert.equal((await handler(post(paid))).status, 200);
  await issue({ type: "RENEWAL", period_type: "TRIAL", price: 0, is_trial_conversion: false });
  const renewal = await issue({ type: "RENEWAL",
    purchased_at_ms: at("2027-01-15T10:00:00Z"), event_timestamp_ms: at("2027-01-15T10:00:01Z") });
  await issue({ type: "CANCELLATION", cancel_reason: "UNSUBSCRIBE",
    transaction_id: renewal.event.transaction_id, event_timestamp_ms: at("2027-01-16T10:00:01Z") });
  await issue({ type: "CANCELLATION", cancel_reason: "CUSTOMER_SUPPORT", price: -price,
    price_in_purchased_currency: -price, transaction_id: renewal.event.transaction_id,
    event_timestamp_ms: at("2027-01-17T10:00:01Z") });
  await issue({ type: "REFUND_REVERSED", transaction_id: renewal.event.transaction_id,
    event_timestamp_ms: at("2027-01-18T10:00:01Z") });
  assert.ok(ledger.every(row=>row.store===store));
  assert.deepEqual(ledger.map(r => [r.kind, r.partner_id, r.product_id, r.proceeds_usd]), [
    ["payment", SAMPLE, base.product_id, expected],
    ["payment", SAMPLE, base.product_id, expected],
    ["refund", SAMPLE, base.product_id, -expected],
    ["refund_reversal", SAMPLE, base.product_id, expected],
  ]);
  assert.equal(ledger[0].share_percent, 25);
  assert.equal(ledger[0].term_months, 12);
  assert.equal(ledger[0].hold_days, 30);
}
}
console.log("PASS all six store plans exclude unrelated products, test and trial events and credit conversions, renewals, refunds and reversals");
