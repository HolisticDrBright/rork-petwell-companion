/**
 * Creator codes in the app.
 *
 * Someone a creator or a rescue sent to Petwell can enter that creator's code:
 * when they create an account, or later on the Pro screen. Petwell then shares
 * part of what that person pays for Pro with the creator.
 *
 * What must hold on the app's side:
 *   - a code is the same code however it is typed, and a string that could not
 *     be a code is caught before anything is sent;
 *   - the first code an account redeems is the one it keeps, and the app never
 *     tries to replace it;
 *   - a code typed at sign-up travels with the account, so it is redeemed at
 *     the first sign-in on any device, and a code that turns out not to exist
 *     is dropped, not retried forever;
 *   - a redeemed code is attached to the purchase account;
 *   - none of this appears on the home screen, and a server that has not been
 *     updated for it shows no code box at all.
 *
 * supabase/tests/creator-codes.sql covers the server's side and the payout
 * arithmetic. supabase/tests/revenuecat-webhook.test.ts covers how a payment
 * is recorded.
 *
 * Run: bun tests/creatorCode.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { URL } from "node:url";

import {
  CREATOR_CODE_COPY,
  canonicalCreatorCode,
  creatorCodeSyncer,
  isCreatorCodeShape,
  parseAttribution,
  parseRedeem,
  syncCreatorCode,
  type CreatorAttribution,
  type MineResult,
  type RedeemOutcome,
  type SyncDeps,
} from "../lib/creatorCode";
import {
  isQuarterSettled,
  longDate,
  parsePartnerRows,
  parsePayoutRows,
  payoutCsv,
  payoutTotals,
  quarterEnd,
  quarterLabel,
  quarterSettlesOn,
  quarterStartOf,
  shiftQuarter,
  usd,
  type PayoutRow,
} from "../lib/creatorPayout";
import { CREATOR_CODE_ATTRIBUTE, parseCheck } from "../lib/creatorCode";
import "./referralLink.test";
import { OWNED_TABLES } from "../services/ownedTables";

// ── The shape of a code ─────────────────────────────────────────────────────
assert.equal(canonicalCreatorCode("SAMPLE"), "SAMPLE");
assert.equal(canonicalCreatorCode("  sample "), "SAMPLE", "capitals and spaces around it do not matter");
assert.equal(canonicalCreatorCode("Example Rescue"), "EXAMPLERESCUE", "nor do spaces inside it");
assert.equal(canonicalCreatorCode("example-rescue_25"), "EXAMPLERESCUE25", "nor punctuation");
assert.equal(canonicalCreatorCode(""), "");
assert.equal(canonicalCreatorCode(null), "");
assert.equal(canonicalCreatorCode(undefined), "");
assert.equal(canonicalCreatorCode("  ¡ñ!  "), "", "letters outside A to Z are not part of a code");
for (const good of ["SAMPLE", "EXAMPLERESCUE", "RESCUE2026", "A1B", "ABCDEFGHIJ0123456789"]) assert.equal(isCreatorCodeShape(good), true, good);
for (const bad of ["", "AB", "ABCDEFGHIJ01234567890", "sample", "O LA", "SAMPLE!"]) assert.equal(isCreatorCodeShape(bad), false, `"${bad}" could not be a code`);
console.log("PASS a code is the same code however it is typed, and is three to twenty capitals or digits");

// ── What the server sends back ──────────────────────────────────────────────
const SAMPLE: CreatorAttribution = { code: "SAMPLE", name: "Sample Creator", attributedAt: "2026-12-02T18:00:00+00:00" };
assert.deepEqual(parseAttribution({ code: "SAMPLE", name: "Sample Creator", attributed_at: "2026-12-02T18:00:00+00:00" }), SAMPLE);
assert.equal(parseAttribution(null), null, "no attribution is null, not an error");
for (const junk of [undefined, "SAMPLE", 7, [], {}, { code: "SAMPLE" }, { code: 1, name: "x", attributed_at: "y" }, { code: "", name: "x", attributed_at: "y" }]) {
  assert.equal(parseAttribution(junk), null, `not an attribution: ${JSON.stringify(junk)}`);
}
assert.deepEqual(parseRedeem({ status: "attributed", code: "SAMPLE", name: "Sample Creator", attributed_at: SAMPLE.attributedAt }), { status: "attributed", attribution: SAMPLE });
assert.deepEqual(parseRedeem({ status: "already", code: "SAMPLE", name: "Sample Creator", attributed_at: SAMPLE.attributedAt }), { status: "already", attribution: SAMPLE });
assert.deepEqual(parseRedeem({ status: "unknown" }), { status: "unknown" });
for (const junk of [null, {}, { status: "attributed" }, { status: "granted", code: "SAMPLE", name: "x", attributed_at: "y" }, "attributed"]) {
  assert.equal(parseRedeem(junk), null, `an answer the app does not understand is not treated as success: ${JSON.stringify(junk)}`);
}
assert.deepEqual(parseCheck({ valid: true, code: "SAMPLE", name: "Sample Creator" }), { valid: true, code: "SAMPLE", name: "Sample Creator" });
assert.deepEqual(parseCheck({ valid: false }), { valid: false });
for (const junk of [null, {}, { valid: true }, { valid: "yes", code: "SAMPLE", name: "x" }, { valid: true, code: "", name: "x" }, []]) {
  assert.equal(parseCheck(junk), null, `not a check: ${JSON.stringify(junk)}`);
}
console.log("PASS the app reads the server's answers strictly, and an answer it does not understand is not a success");

// ── Keeping the account, the pending code and the purchase account in step ──
function world(start: { mine: MineResult; pending?: string | null; redeem?: RedeemOutcome | Error }) {
  const calls: string[] = [];
  const state = { pending: start.pending ?? null };
  const deps: SyncDeps = {
    async mine() { calls.push("mine"); return start.mine; },
    async pendingCode() { calls.push("pending"); return state.pending; },
    async redeem(code) {
      calls.push(`redeem:${code}`);
      if (start.redeem instanceof Error) throw start.redeem;
      return start.redeem ?? { status: "unknown" };
    },
    async clearPending() { calls.push("clear"); state.pending = null; },
    async mirror(code) { calls.push(`mirror:${code}`); },
  };
  return { deps, calls, state };
}

{
  // Already attributed: the code is attached to the purchase account. Nothing is redeemed.
  const w = world({ mine: { state: "attributed", attribution: SAMPLE }, pending: "EXAMPLERESCUE" });
  assert.equal(await syncCreatorCode(w.deps), "mirrored");
  assert.deepEqual(w.calls, ["mine", "mirror:SAMPLE"], "an account that has a code is never offered another");
}
{
  // A code typed at sign-up is redeemed at the first sign-in, then attached and no longer pending.
  const w = world({ mine: { state: "none" }, pending: " sample ", redeem: { status: "attributed", attribution: SAMPLE } });
  assert.equal(await syncCreatorCode(w.deps), "redeemed");
  assert.deepEqual(w.calls, ["mine", "pending", "redeem:SAMPLE", "mirror:SAMPLE", "clear"]);
  assert.equal(w.state.pending, null);
}
{
  // Redeemed a moment ago on another phone: the server says which code is held, and that is the one attached.
  const w = world({ mine: { state: "none" }, pending: "EXAMPLERESCUE", redeem: { status: "already", attribution: SAMPLE } });
  assert.equal(await syncCreatorCode(w.deps), "redeemed");
  assert.deepEqual(w.calls, ["mine", "pending", "redeem:EXAMPLERESCUE", "mirror:SAMPLE", "clear"]);
}
{
  // The code does not exist. It is dropped, so the app does not ask again at every launch.
  const w = world({ mine: { state: "none" }, pending: "TYPO", redeem: { status: "unknown" } });
  assert.equal(await syncCreatorCode(w.deps), "rejected");
  assert.deepEqual(w.calls, ["mine", "pending", "redeem:TYPO", "clear"]);
  assert.ok(!w.calls.some(call => call.startsWith("mirror")), "nothing is attached for a code that does not exist");
}
{
  // Something that could not be a code is dropped without bothering the server.
  const w = world({ mine: { state: "none" }, pending: "!!" });
  assert.equal(await syncCreatorCode(w.deps), "rejected");
  assert.deepEqual(w.calls, ["mine", "pending", "clear"]);
}
{
  // The connection failed. The code stays pending for next time.
  const w = world({ mine: { state: "none" }, pending: "SAMPLE", redeem: new Error("Failed to fetch") });
  assert.equal(await syncCreatorCode(w.deps), "failed");
  assert.deepEqual(w.calls, ["mine", "pending", "redeem:SAMPLE"]);
  assert.equal(w.state.pending, "SAMPLE", "a code is not lost because the connection dropped");
}
{
  // Nothing typed, nothing to do.
  const w = world({ mine: { state: "none" }, pending: null });
  assert.equal(await syncCreatorCode(w.deps), "nothing");
  assert.deepEqual(w.calls, ["mine", "pending"]);
}
{
  // A server that has not been updated for creator codes. The app leaves everything alone,
  // including the pending code, which is redeemed once the server can take it.
  const w = world({ mine: { state: "unavailable" }, pending: "SAMPLE" });
  assert.equal(await syncCreatorCode(w.deps), "unavailable");
  assert.deepEqual(w.calls, ["mine"]);
  assert.equal(w.state.pending, "SAMPLE");
}
{
  // Attaching to the purchase account is best effort. If it fails the code is still redeemed and still cleared.
  const w = world({ mine: { state: "none" }, pending: "SAMPLE", redeem: { status: "attributed", attribution: SAMPLE } });
  w.deps.mirror = async () => { w.calls.push("mirror:failed"); throw new Error("store unavailable"); };
  assert.equal(await syncCreatorCode(w.deps), "redeemed");
  assert.deepEqual(w.calls, ["mine", "pending", "redeem:SAMPLE", "mirror:failed", "clear"]);
}
console.log("PASS the first code stays, a sign-up code is redeemed at first sign-in, a bad one is dropped, and a failed connection loses nothing");

// ── Signing in happens often; asking the server need not ────────────────────
// The sign-in event also fires when a browser tab comes back to the front, and again when the purchase
// account changes from an anonymous one to the account's own. The server is asked once per account state.
// The code is attached to the purchase account every time, because that account may be a different one now.
function device(start: { id: string | null; pending?: string | null; mine: MineResult; redeem?: RedeemOutcome }) {
  const calls: string[] = [];
  const state = { id: start.id, pending: start.pending ?? null, mine: start.mine, failMine: false };
  const syncer = creatorCodeSyncer({
    async account() { return state.id ? { id: state.id, pending: state.pending } : null; },
    async mine() { calls.push("mine"); if (state.failMine) throw new Error("Failed to fetch"); return state.mine; },
    async redeem(code) { calls.push(`redeem:${code}`); return start.redeem ?? { status: "unknown" }; },
    async clearPending() { calls.push("clear"); state.pending = null; },
    async mirror(code) { calls.push(`mirror:${code}`); },
  });
  return { syncer, calls, state };
}
{
  const d = device({ id: "account-a", mine: { state: "attributed", attribution: SAMPLE } });
  assert.equal(await d.syncer.sync(), "mirrored");
  assert.equal(await d.syncer.sync(), "mirrored");
  assert.equal(await d.syncer.sync(), "mirrored");
  assert.deepEqual(d.calls, ["mine", "mirror:SAMPLE", "mirror:SAMPLE", "mirror:SAMPLE"], "the server is asked once, and the code is attached each time");
}
{
  // Two sign-in events at the same moment: one question, not two racing each other.
  const d = device({ id: "account-a", mine: { state: "none" }, pending: "SAMPLE", redeem: { status: "attributed", attribution: SAMPLE } });
  const [first, second] = await Promise.all([d.syncer.sync(), d.syncer.sync()]);
  assert.equal(first, "redeemed");
  assert.equal(d.calls.filter(call => call.startsWith("redeem")).length, 1, "the code is redeemed once");
  // The second run sees an account whose waiting code has been cleared, and asks what it holds now.
  d.state.mine = { state: "attributed", attribution: SAMPLE };
  assert.ok(second === "nothing" || second === "mirrored");
}
{
  // Someone without a code: asked once. A code typed at sign-up later is a new state, and is acted on.
  const d = device({ id: "account-a", mine: { state: "none" }, redeem: { status: "attributed", attribution: SAMPLE } });
  assert.equal(await d.syncer.sync(), "nothing");
  assert.equal(await d.syncer.sync(), "nothing");
  assert.deepEqual(d.calls, ["mine"]);
  d.state.pending = "sample";
  assert.equal(await d.syncer.sync(), "redeemed");
  assert.deepEqual(d.calls, ["mine", "mine", "redeem:SAMPLE", "mirror:SAMPLE", "clear"]);
}
{
  // Another account signs in on the same phone. Nothing is carried over from the first.
  const d = device({ id: "account-a", mine: { state: "attributed", attribution: SAMPLE } });
  await d.syncer.sync();
  d.state.id = "account-b";
  d.state.mine = { state: "none" };
  assert.equal(await d.syncer.sync(), "nothing");
  assert.deepEqual(d.calls, ["mine", "mirror:SAMPLE", "mine"], "the second account is asked about, and the first one's code is not attached to it");
}
{
  // A failure is not remembered: the next sign-in asks again.
  const d = device({ id: "account-a", mine: { state: "attributed", attribution: SAMPLE } });
  d.state.failMine = true;
  assert.equal(await d.syncer.sync(), "failed");
  d.state.failMine = false;
  assert.equal(await d.syncer.sync(), "mirrored");
  assert.deepEqual(d.calls, ["mine", "mine", "mirror:SAMPLE"]);
}
{
  // After a code is redeemed on the Pro screen the app forgets what it knew, so the next sign-in asks afresh.
  const d = device({ id: "account-a", mine: { state: "none" } });
  await d.syncer.sync();
  d.state.mine = { state: "attributed", attribution: SAMPLE };
  assert.equal(await d.syncer.sync(), "nothing", "until told otherwise the earlier answer stands");
  d.syncer.forget();
  assert.equal(await d.syncer.sync(), "mirrored");
}
{
  // Nobody signed in: nothing to ask and nothing to attach.
  const d = device({ id: null, mine: { state: "none" } });
  assert.equal(await d.syncer.sync(), "unavailable");
  assert.deepEqual(d.calls, []);
}
console.log("PASS the server is asked once per account state, and the code is attached to the purchase account every time");

// ── The statement an admin reads ────────────────────────────────────────────
// Quarters are counted on the UTC calendar, the same as the database counts them, wherever the phone is.
assert.equal(quarterStartOf(new Date("2026-12-02T18:00:00Z")), "2026-10-01");
assert.equal(quarterStartOf(new Date("2026-12-31T23:59:59Z")), "2026-10-01");
assert.equal(quarterStartOf(new Date("2027-01-01T00:00:00Z")), "2027-01-01");
for (const zone of ["America/Los_Angeles", "Asia/Tokyo", "UTC"]) {
  const before = process.env.TZ;
  process.env.TZ = zone;
  try {
    // 7 pm on New Year's Eve in California, noon on New Year's Day in Tokyo: one moment, and it is in the new quarter.
    assert.equal(quarterStartOf(new Date("2027-01-01T03:00:00Z")), "2027-01-01", zone);
    assert.equal(quarterStartOf(new Date("2026-12-31T20:00:00Z")), "2026-10-01", zone);
  } finally {
    if (before === undefined) delete process.env.TZ; else process.env.TZ = before;
  }
}
assert.equal(shiftQuarter("2026-10-01", 1), "2027-01-01");
assert.equal(shiftQuarter("2026-10-01", -1), "2026-07-01");
assert.equal(shiftQuarter("2027-01-01", -1), "2026-10-01");
assert.equal(shiftQuarter("2026-10-01", -5), "2025-07-01");
assert.equal(shiftQuarter("2026-11-17", 0), "2026-10-01", "any day names its quarter");
assert.equal(shiftQuarter("not a date", 1), null);
assert.equal(shiftQuarter("2026-02-30", 1), null);
assert.equal(quarterLabel("2026-10-01"), "October to December 2026");
assert.equal(quarterLabel("2027-01-01"), "January to March 2027");
assert.equal(quarterEnd("2026-10-01"), "2027-01-01");
// A payment made as the quarter ends is on hold for 30 days more, and a refund in that time comes off this
// quarter. After that nothing in the quarter moves.
assert.equal(quarterSettlesOn("2026-10-01", 30), "2027-01-31");
assert.equal(quarterSettlesOn("2026-10-01", 60), "2027-03-02");
assert.equal(quarterSettlesOn("2026-10-01", 0), "2027-01-01");
// Settled from the first instant of that day in UTC, and not a second before.
assert.equal(isQuarterSettled("2026-10-01", 30, new Date("2027-01-30T23:59:59Z")), false);
assert.equal(isQuarterSettled("2026-10-01", 30, new Date("2027-01-31T00:00:00Z")), true);
assert.equal(isQuarterSettled("2027-01-01", 30, new Date("2027-01-31T00:00:00Z")), false, "the quarter in progress is never settled");
assert.equal(isQuarterSettled("not a date", 30, new Date("2030-01-01T00:00:00Z")), false);
assert.equal(longDate("2027-01-31"), "January 31, 2027");
assert.equal(longDate("2027-03-02"), "March 2, 2027");
assert.equal(longDate("soon"), "soon");

assert.equal(usd(6.38), "$6.38");
assert.equal(usd(0), "$0.00");
assert.equal(usd(-0), "$0.00");
assert.equal(usd(-2.13), "-$2.13");
assert.equal(usd(1234.5), "$1,234.50");
assert.equal(usd(1234567.891), "$1,234,567.89");
assert.equal(usd(Number.NaN), "not known");

const balanceDefaults = { refunds_reversed_usd: 0, prior_balance_usd: 0, paid_usd: 0, unmatched_adjustments: 0, included_hold_days: 30 };
const fromServer = [
  { ...balanceDefaults, code: "SAMPLE", name: "Sample Creator", share_percent: 25, term_months: 12, hold_days: 30, active: true, subscribers: 2,
    payments_usd: 40, refunds_usd: -10, settled_proceeds_usd: 25.5, held_proceeds_usd: 0, payable_usd: 6.38, held_usd: 0, unpriced_payments: 0, balance_usd: 6.38 },
  // Postgres may send exact numbers as text. They are the same numbers.
  { ...balanceDefaults, code: "EXAMPLERESCUE", name: "Example Rescue", share_percent: "25.00", term_months: 12, hold_days: 30, active: true, subscribers: "2",
    payments_usd: "59.99", refunds_usd: "0", settled_proceeds_usd: "35.00", held_proceeds_usd: "0", payable_usd: "8.75", held_usd: "2.50", unpriced_payments: "1", balance_usd: "8.75" },
];
const rows = parsePayoutRows(fromServer) as PayoutRow[];
assert.equal(rows.length, 2);
assert.deepEqual(rows[0], { code: "SAMPLE", name: "Sample Creator", sharePercent: 25, termMonths: 12, holdDays: 30, active: true, subscribers: 2,
  paymentsUsd: 40, refundsUsd: -10, settledProceedsUsd: 25.5, heldProceedsUsd: 0, payableUsd: 6.38, heldUsd: 0, unpricedPayments: 0,
  refundsReversedUsd: 0, priorBalanceUsd: 0, paidUsd: 0, balanceUsd: 6.38, unmatchedAdjustments: 0, includedHoldDays: 30 });
assert.equal(rows[1].payableUsd, 8.75);
assert.equal(rows[1].unpricedPayments, 1);
assert.deepEqual(parsePayoutRows([]), []);
// A statement is money. A row that cannot be read in full fails the whole statement; it is not shown with a gap.
for (const junk of [null, {}, "rows", [null], [{ ...fromServer[0], payable_usd: "about six" }], [{ ...fromServer[0], payable_usd: null }],
  [{ ...fromServer[0], code: "" }], [{ ...fromServer[0], active: "yes" }], [fromServer[0], { code: "X" }]]) {
  assert.equal(parsePayoutRows(junk), null, `not a statement: ${JSON.stringify(junk)?.slice(0, 60)}`);
}
assert.deepEqual(payoutTotals(rows), { payableUsd: 15.13, positiveBalanceUsd: 15.13, heldUsd: 2.5, unpricedPayments: 1, unmatchedAdjustments: 0, subscribers: 4 });
assert.deepEqual(payoutTotals([]), { payableUsd: 0, positiveBalanceUsd: 0, heldUsd: 0, unpricedPayments: 0, unmatchedAdjustments: 0, subscribers: 0 });
assert.equal(payoutTotals([{ ...rows[0], balanceUsd: -2 }, rows[1]]).positiveBalanceUsd, 8.75);
// Sums of cents stay cents.
assert.equal(payoutTotals([{ ...rows[0], payableUsd: 0.1 }, { ...rows[0], payableUsd: 0.2 }]).payableUsd, 0.3);

assert.deepEqual(parsePartnerRows([{ code: "SAMPLE", name: "Sample Creator", share_percent: 25, term_months: 24, hold_days: 30, active: true, subscribers: 37, created_at: "2026-12-02T18:00:00+00:00" }]),
  [{ code: "SAMPLE", name: "Sample Creator", active: true, accounts: 37 }]);
assert.equal(parsePartnerRows([{ code: "SAMPLE" }]), null);

const csv = payoutCsv("2026-10-01", "2027-02-15T00:00:00.000Z", [
  rows[0],
  // A name is written by the owner, and a spreadsheet must still not run it as a formula or split it at a comma.
  { ...rows[1], name: "=Example, \"Rescue\"" },
]);
const lines = csv.trimEnd().split("\r\n");
assert.equal(lines.length, 3);
assert.equal(lines[0], "Quarter,Creator,Code,New referral share (%),Paying subscribers,Payments (USD),Refunds (USD),Refunds reversed (USD),Proceeds released (USD),Proceeds on hold (USD),Quarter commission (USD),On hold (USD),Prior balance (USD),Paid (USD),Remaining balance (USD),Payments with no proceeds reported,Unmatched adjustments,Read at (UTC)");
assert.equal(lines[1], "October to December 2026,Sample Creator,SAMPLE,25,2,40.00,-10.00,0.00,25.50,0.00,6.38,0.00,0.00,0.00,6.38,0,0,2027-02-15T00:00:00.000Z");
assert.equal(lines[2], "October to December 2026,\"'=Example, \"\"Rescue\"\"\",EXAMPLERESCUE,25,2,59.99,0.00,0.00,35.00,0.00,8.75,2.50,0.00,0.00,8.75,1,0,2027-02-15T00:00:00.000Z");
console.log("PASS quarters are counted in UTC, a statement that cannot be read in full is refused, and the export is a clean spreadsheet");

// ── What the screens say ────────────────────────────────────────────────────
const sentences = [
  CREATOR_CODE_COPY.label, CREATOR_CODE_COPY.help, CREATOR_CODE_COPY.shape, CREATOR_CODE_COPY.unknown, CREATOR_CODE_COPY.failed,
  CREATOR_CODE_COPY.held(SAMPLE), CREATOR_CODE_COPY.already(SAMPLE), CREATOR_CODE_COPY.recognised("Sample Creator"),
];
for (const sentence of sentences) {
  // It is a share of a payment, said plainly. It is not called a donation or a charity gift, and it promises no discount.
  assert.ok(!/donat|charit|tax[- ]deduct|discount|free month|% off|save \$|[!]/i.test(sentence), `plain and accurate: ${sentence}`);
}
assert.ok(/shares part of what you pay/i.test(CREATOR_CODE_COPY.help) && /price stays the same/i.test(CREATOR_CODE_COPY.help),
  "the box says what entering a code does, and that it costs the subscriber nothing");
assert.ok(CREATOR_CODE_COPY.held(SAMPLE).includes("Sample Creator") && CREATOR_CODE_COPY.held(SAMPLE).includes("SAMPLE") && /can’t be changed/.test(CREATOR_CODE_COPY.held(SAMPLE)));
assert.ok(CREATOR_CODE_COPY.already(SAMPLE).includes("Sample Creator"));
console.log("PASS the wording says what a code does, promises no discount and calls nothing a donation");

// ── Where it is wired in ────────────────────────────────────────────────────
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const code = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

// The home screen states a pet's condition and sells nothing. A creator code has no place on it.
const homeFiles = ["../app/(tabs)/index.tsx", ...readdirSync(new URL("../components/home/", import.meta.url)).map(name => `../components/home/${name}`)];
for (const path of homeFiles) assert.ok(!/creator/i.test(code(read(path))), `${path} has nothing about creator codes`);

const account = code(read("../app/account.tsx"));
assert.ok(/<CreatorCodeField/.test(account), "the sign-up form has the code box");
assert.ok(/mode === "signup"[\s\S]{0,400}<CreatorCodeField/.test(account), "and only when creating an account");
const backend = code(read("../lib/backend.ts"));
assert.ok(/creator_code/.test(backend) && /options: \{ emailRedirectTo, data \}/.test(backend), "a code typed at sign-up is stored with the new account");

const premium = code(read("../app/premium.tsx"));
assert.ok(/<CreatorCodeCard/.test(premium), "the Pro screen has the code box");

const provider = code(read("../providers/SubscriptionProvider.tsx"));
assert.ok(/creatorCodeService\.sync\(/.test(provider), "signing in redeems a pending code and attaches the account's code to its purchases");
// The purchase account must be the signed-in account before anything is bought. At launch the saved session
// has not been read yet when the screen first draws, so the provider waits for it instead of assuming nobody is signed in.
assert.ok(/await supabase\.auth\.getSession\(\)[\s\S]{0,400}subscriptionService\.identify\(/.test(provider),
  "at launch the purchase account is identified from the saved session");
assert.ok(/subscriptionService\.identify\([\s\S]{0,200}creatorCodeService\.sync\(/.test(provider), "and the code is attached after that, to the right purchase account");
const native = code(read("../services/subscriptionService.native.ts"));
assert.ok(/setAttributes\(\{ creator_code:/.test(native), "the code is set on the purchase account, where each payment carries it");
assert.equal(CREATOR_CODE_ATTRIBUTE, "creator_code", "under the name the payment webhook reads it by");
const web = code(read("../services/subscriptionService.ts"));
assert.ok(/async setCreatorCode\(\)/.test(web), "the web build, which cannot sell, has the same method and does nothing");

const service = code(read("../services/creatorCodeService.ts"));
assert.ok(/isNotOnServer\(/.test(service), "a server without creator codes is told apart from a failure");
const field = code(read("../components/CreatorCode.tsx"));
assert.ok(/state === "unavailable"[\s\S]{0,80}return null/.test(field), "and then no code box is drawn at all");

// "Export all my data" includes which code the account holds. The creator list and the payment ledger are not the user's to export.
const owned = OWNED_TABLES as readonly string[];
assert.ok(owned.includes("creator_attributions"), "the account's own attribution is part of its data export");
assert.ok(!owned.includes("creator_partners") && !owned.includes("subscription_payments"), "the creator list and the ledger are not");

// The payout statement is an admin screen, reached from the admin section of Settings.
const settings = code(read("../app/settings.tsx"));
assert.ok(/router\.push\("\/admin-creators"\)/.test(settings), "the statement is linked from the admin section");
const statement = code(read("../app/admin-creators.tsx"));
assert.ok(/isCurrentUserAdmin\(\)/.test(statement) && /admin_creator_payouts|creatorPayoutService/.test(statement), "and is drawn only for an admin");
console.log("PASS the code box is on sign-up and the Pro screen, never on Home, and vanishes on a server that is behind");
