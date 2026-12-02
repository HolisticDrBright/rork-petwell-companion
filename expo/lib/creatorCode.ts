/**
 * Creator codes, on the app's side.
 *
 * A creator or a rescue is given a code. Someone they send to Petwell can
 * enter it when creating an account, or later on the Pro screen, and Petwell
 * then shares part of what that person pays for Pro with the creator. The
 * database decides everything that matters: whether a code exists, which code
 * an account holds, and that the first code an account redeems is the one it
 * keeps (see supabase/migrations/20261202180000_creator_codes.sql).
 *
 * This module is what the app needs around that: the shape of a code, reading
 * the server's answers without trusting them, the words on the screens, and
 * the one piece of sequencing the app owns, which is carrying a code typed at
 * sign-up to the first sign-in.
 *
 * It imports nothing that touches the network, so all of it is unit-tested.
 */
import { canonicalCreatorCode, isCreatorCodeShape } from "../../supabase/functions/_shared/creatorCode";

export { CREATOR_CODE_ATTRIBUTE, canonicalCreatorCode, isCreatorCodeShape } from "../../supabase/functions/_shared/creatorCode";

/** The code an account holds, and whose it is. */
export interface CreatorAttribution {
  code: string;
  name: string;
  attributedAt: string;
}

/** What the server says about the signed-in account. "unavailable": this server has no creator codes. */
export type MineResult =
  | { state: "unavailable" }
  | { state: "none" }
  | { state: "attributed"; attribution: CreatorAttribution };

/** What came of redeeming a code. "already": the account held a code before, and still holds that one. */
export type RedeemOutcome =
  | { status: "attributed" | "already"; attribution: CreatorAttribution }
  | { status: "unknown" };

/** Whether a code exists, asked before there is an account to redeem it. */
export type CodeCheck = { valid: true; code: string; name: string } | { valid: false };

const filled = (value: unknown): value is string => typeof value === "string" && value.length > 0;
const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;

/** An attribution as the database sends it, or null for anything else. Null is also what "no code" looks like. */
export function parseAttribution(data: unknown): CreatorAttribution | null {
  const row = record(data);
  if (!row || !filled(row.code) || !filled(row.name) || !filled(row.attributed_at)) return null;
  return { code: row.code, name: row.name, attributedAt: row.attributed_at };
}

/** The answer to redeeming a code, or null when it is not an answer the app understands. Null is never a success. */
export function parseRedeem(data: unknown): RedeemOutcome | null {
  const row = record(data);
  if (!row) return null;
  if (row.status === "unknown") return { status: "unknown" };
  if (row.status !== "attributed" && row.status !== "already") return null;
  const attribution = parseAttribution(row);
  return attribution ? { status: row.status, attribution } : null;
}

/** The answer to checking a code, or null when it is not an answer the app understands. */
export function parseCheck(data: unknown): CodeCheck | null {
  const row = record(data);
  if (!row) return null;
  if (row.valid === false) return { valid: false };
  return row.valid === true && filled(row.code) && filled(row.name) ? { valid: true, code: row.code, name: row.name } : null;
}

/**
 * The words on the screens. A code is a way of saying who sent you: it shares
 * part of a payment with a creator. It is not a gift to a charity and it does
 * not lower the price, so nothing here says either.
 */
export const CREATOR_CODE_COPY = {
  label: "Creator code (optional)",
  help: "If a creator or a rescue sent you to Petwell, enter their code. If you subscribe to Petwell Pro, Petwell shares part of what you pay with them. Your price stays the same.",
  shape: "A creator code is 3 to 20 letters and numbers.",
  unknown: "We don’t recognise that code. Check the spelling, or leave the box empty.",
  failed: "Couldn’t check that code. Check your connection and try again.",
  held: (held: CreatorAttribution) =>
    `You joined with ${held.name} (code ${held.code}). If you subscribe to Petwell Pro, Petwell shares part of what you pay with them. Your price stays the same. A creator code can’t be changed once it has been entered.`,
  already: (held: CreatorAttribution) =>
    `Your account already has a creator code: ${held.name} (${held.code}). The first code entered is the one that stays.`,
  recognised: (name: string) => `That is ${name}’s code.`,
} as const;

/** Everything `syncCreatorCode` needs from outside. Passed in, so the order of events can be tested. */
export interface SyncDeps {
  /** What the server says the account holds. */
  mine(): Promise<MineResult>;
  /** A code typed at sign-up and not yet redeemed, or null. */
  pendingCode(): Promise<string | null>;
  redeem(code: string): Promise<RedeemOutcome>;
  /** Forget the code typed at sign-up. */
  clearPending(): Promise<void>;
  /** Attach the account's code to its purchase account. */
  mirror(code: string): Promise<void>;
}

/**
 * - "mirrored": the account already holds a code. It was attached to the purchase account again.
 * - "redeemed": a code typed at sign-up was redeemed, or the server said which code the account holds.
 * - "rejected": the code typed at sign-up is not a code. It has been dropped.
 * - "nothing": no code held, none waiting.
 * - "unavailable": this server has no creator codes. Nothing was touched.
 * - "failed": something could not be reached. Nothing was lost; the next sign-in tries again.
 */
export type SyncResult = "mirrored" | "redeemed" | "rejected" | "nothing" | "unavailable" | "failed";

const quietly = async (work: () => Promise<void>): Promise<void> => {
  try { await work(); } catch { /* Best effort: the next sign-in does it again. */ }
};

/**
 * Brings the account, the code typed at sign-up and the purchase account into
 * step. Run after every sign-in.
 *
 * It never tries to replace a code: an account that holds one is only ever
 * mirrored. A code that the server says does not exist is dropped, so the app
 * does not ask again at every launch. A code is kept when the server could not
 * be reached, so it is not lost to a bad connection.
 */
export async function syncCreatorCode(deps: SyncDeps): Promise<SyncResult> {
  try {
    const mine = await deps.mine();
    if (mine.state === "unavailable") return "unavailable";
    if (mine.state === "attributed") {
      await quietly(() => deps.mirror(mine.attribution.code));
      return "mirrored";
    }
    const pending = await deps.pendingCode();
    if (pending === null) return "nothing";
    const code = canonicalCreatorCode(pending);
    const outcome: RedeemOutcome = isCreatorCodeShape(code) ? await deps.redeem(code) : { status: "unknown" };
    if (outcome.status !== "unknown") await quietly(() => deps.mirror(outcome.attribution.code));
    await quietly(deps.clearPending);
    return outcome.status === "unknown" ? "rejected" : "redeemed";
  } catch {
    return "failed";
  }
}

/** What a syncer needs: everything `syncCreatorCode` does, and who is signed in. */
export interface SyncerDeps extends Omit<SyncDeps, "pendingCode"> {
  /** The signed-in account and the code waiting from its sign-up, or null when nobody is signed in. */
  account(): Promise<{ id: string; pending: string | null } | null>;
}

/**
 * `syncCreatorCode`, made safe to call on every sign-in event.
 *
 * Those events are frequent: one fires when a browser tab comes back to the
 * front, and one when the purchase account changes from an anonymous one to
 * the account's own. So:
 *   - runs are taken one at a time, and two events at once cannot both redeem;
 *   - the server is asked once per account state (who is signed in, and what
 *     is waiting from sign-up), and the answer is kept for later events;
 *   - the code is attached to the purchase account on every run all the same,
 *     because that account may not be the one it was attached to last time.
 *     The store's SDK drops a value it has already sent, so this costs nothing.
 *
 * `forget` drops the kept answer. Call it when the app itself changes what the
 * account holds, as the Pro screen does when a code is redeemed there.
 */
export function creatorCodeSyncer(deps: SyncerDeps): { sync(): Promise<SyncResult>; forget(): void } {
  let queue: Promise<unknown> = Promise.resolve();
  let settled: { key: string; result: SyncResult; code: string | null } | null = null;

  async function once(): Promise<SyncResult> {
    const account = await deps.account();
    if (!account) return "unavailable";
    const key = `${account.id}:${account.pending ?? ""}`;
    if (settled?.key === key) {
      const { code, result } = settled;
      if (code !== null) await quietly(() => deps.mirror(code));
      return result;
    }
    let attached: string | null = null;
    const result = await syncCreatorCode({
      mine: deps.mine,
      pendingCode: async () => account.pending,
      redeem: deps.redeem,
      clearPending: deps.clearPending,
      mirror: (code) => {
        attached = code;
        return deps.mirror(code);
      },
    });
    if (result !== "failed") settled = { key, result, code: attached };
    return result;
  }

  return {
    sync() {
      const run = queue.then(once).catch((): SyncResult => "failed");
      queue = run;
      return run;
    },
    forget() {
      settled = null;
    },
  };
}
