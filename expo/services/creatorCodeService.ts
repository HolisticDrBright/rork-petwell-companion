import { config } from "@/lib/config";
import {
  canonicalCreatorCode,
  creatorCodeSyncer,
  isCreatorCodeShape,
  parseAttribution,
  parseCheck,
  parseRedeem,
  type CodeCheck,
  type MineResult,
  type RedeemOutcome,
  type SyncResult,
} from "@/lib/creatorCode";
import { isNotOnServer } from "@/lib/dataExport";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { subscriptionService } from "@/services/subscriptionService";

/**
 * Creator codes over the network. The database holds the rules (the first code
 * an account redeems stays, an unknown code attributes nobody); this service
 * carries the questions and refuses an answer it does not recognise.
 *
 * Two things here are the app's own:
 *   - a server that has not been given creator codes yet is told apart from a
 *     failure, so the screens can draw no code box at all on it;
 *   - a code typed at sign-up is kept with the new account, in its metadata,
 *     so it can be redeemed at the first sign-in on any device.
 */

/** Where a code typed at sign-up waits, in the account's own metadata. */
export const PENDING_CODE_KEY = "creator_code";

const remote = (): boolean => isSupabaseConfigured && config.useApi;

/** Known for the rest of the session once the server has said either way. */
let serverHasCodes: boolean | null = null;

async function sessionUser() {
  const { data } = await supabase.auth.getSession();
  return data.session?.user ?? null;
}

function pendingOf(user: { user_metadata?: Record<string, unknown> | null }): string | null {
  const waiting = user.user_metadata?.[PENDING_CODE_KEY];
  return typeof waiting === "string" && waiting.trim().length > 0 ? waiting : null;
}

async function mine(): Promise<MineResult> {
  if (!remote() || !await sessionUser()) return { state: "unavailable" };
  const { data, error } = await supabase.rpc("my_creator_code");
  if (error) {
    if (isNotOnServer(error)) {
      serverHasCodes = false;
      return { state: "unavailable" };
    }
    throw error;
  }
  serverHasCodes = true;
  if (data === null) return { state: "none" };
  const attribution = parseAttribution(data);
  if (!attribution) throw new Error("The creator code could not be read.");
  return { state: "attributed", attribution };
}

async function redeemOnServer(code: string): Promise<RedeemOutcome> {
  const { data, error } = await supabase.rpc("redeem_creator_code", { p_code: code });
  if (error) throw error;
  const outcome = parseRedeem(data);
  if (!outcome) throw new Error("The server's answer could not be read.");
  return outcome;
}

const syncer = creatorCodeSyncer({
  async account() {
    if (!remote()) return null;
    const user = await sessionUser();
    return user ? { id: user.id, pending: pendingOf(user) } : null;
  },
  mine,
  redeem: redeemOnServer,
  async clearPending() {
    const { error } = await supabase.auth.updateUser({ data: { [PENDING_CODE_KEY]: null } });
    if (error) throw error;
  },
  mirror: code => subscriptionService.setCreatorCode(code),
});

export const creatorCodeService = {
  refreshAfterReferral() {
    syncer.forget();
    void syncer.sync();
  },
  /**
   * Whether this server has creator codes at all. An app build can reach a
   * phone before the database change that adds them; until then there is
   * nothing a code box could do. When the server cannot be asked the answer is
   * yes: a code typed then is carried with the account and checked later.
   */
  async available(): Promise<boolean> {
    if (!remote()) return false;
    if (serverHasCodes !== null) return serverHasCodes;
    const { error } = await supabase.rpc("check_creator_code", { p_code: "" });
    if (!error) serverHasCodes = true;
    else if (isNotOnServer(error)) serverHasCodes = false;
    return serverHasCodes ?? true;
  },

  /** Whether a code exists and whose it is. Works signed out. Throws when the server could not be asked. */
  async check(typed: string): Promise<CodeCheck> {
    const code = canonicalCreatorCode(typed);
    if (!isCreatorCodeShape(code)) return { valid: false };
    const { data, error } = await supabase.rpc("check_creator_code", { p_code: code });
    if (error) throw error;
    const check = parseCheck(data);
    if (!check) throw new Error("The server's answer could not be read.");
    return check;
  },

  /** What the signed-in account holds. "unavailable" when nobody is signed in or the server has no creator codes. */
  mine,

  /**
   * Redeems a code for the signed-in account and attaches the code the account
   * now holds to its purchase account. The first code stays: "already" comes
   * back with the code held, whatever was typed.
   */
  async redeem(typed: string): Promise<RedeemOutcome> {
    const code = canonicalCreatorCode(typed);
    if (!isCreatorCodeShape(code)) return { status: "unknown" };
    const outcome = await redeemOnServer(code);
    if (outcome.status !== "unknown") {
      syncer.forget();
      // Best effort. The next sign-in attaches it again.
      await subscriptionService.setCreatorCode(outcome.attribution.code).catch(() => {});
    }
    return outcome;
  },

  /**
   * Run after every sign-in: redeems a code typed at sign-up, and attaches the
   * account's code to its purchase account. Never rejects.
   */
  sync(): Promise<SyncResult> {
    return syncer.sync();
  },
};
