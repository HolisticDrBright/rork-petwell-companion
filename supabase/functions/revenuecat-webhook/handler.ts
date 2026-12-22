/**
 * The payment webhook: turns what RevenueCat reports into lines in the ledger
 * (public.subscription_payments), each credited to the creator whose code the
 * subscriber held when they paid. The payout statement is built from those
 * lines and from nothing else.
 *
 * Everything that touches the network or the database is passed in, so the
 * rules can be tested without either. See supabase/tests/revenuecat-webhook.test.ts.
 *
 * The rules:
 *   - RevenueCat sends the value set in its dashboard as the Authorization
 *     header. A request without exactly that value is refused.
 *   - A line is written for a payment, refund or refund reversal, in production
 *     only. Trials, sandbox purchases, cancellations
 *     that move no money and every other event are answered and ignored.
 *   - Amounts are US dollars as RevenueCat reports them. Proceeds are the
 *     price less the store's commission and tax. When the store does not say
 *     what it kept, proceeds are left empty. They are never guessed.
 *   - A payment is credited to a creator when the account already held that
 *     creator's code as the payment was made. For an account that exists, the
 *     database is the only word on that. If the account is gone, or there
 *     never was one, the code attached to the purchase account is used under
 *     the same condition.
 *   - A refund goes to whoever was credited for the payment it reverses.
 *   - The account id never reaches the ledger. A subscriber is a hash.
 */
import { CREATOR_CODE_ATTRIBUTE, canonicalCreatorCode, isCreatorCodeShape } from "../_shared/creatorCode.ts";

export interface CreatorTerms {
  share_percent: number;
  term_months: number;
  hold_days: number;
}

export interface LedgerRow extends Partial<CreatorTerms> {
  event_id: string;
  kind: "payment" | "refund" | "refund_reversal";
  subscriber_key: string;
  partner_id: string | null;
  store: string | null;
  product_id: string | null;
  transaction_id: string | null;
  original_transaction_id: string | null;
  gross_usd: number;
  proceeds_usd: number | null;
  occurred_at: string;
}

export interface WebhookDeps {
  /** The exact Authorization header RevenueCat is set to send. Null or empty when the server has not been given one. */
  secret: string | null;
  /** The earliest attribution held by any of these accounts, or null. */
  attributionFor(userIds: string[]): Promise<{ partnerId: string; attributedAt: string; terms: CreatorTerms } | null>;
  /** Whether any of these accounts still exists. */
  accountExists(userIds: string[]): Promise<boolean>;
  /** The creator a code belongs to, retired or not, or null. */
  partnerByCode(code: string): Promise<string | null>;
  /** The payment on file for a store transaction, or null when there is none. */
  paymentByTransaction(transactionId: string, store: string | null): Promise<{ partnerId: string | null } | null>;
  /** Writes one line. "duplicate" when this event has been recorded before. */
  record(row: LedgerRow): Promise<"recorded" | "duplicate">;
  /** A one-way hash, the same for the same input every time. */
  hash(value: string): Promise<string>;
  /** Where a failure is noted for whoever runs the server. */
  log?(line: string): void;
}

type Event = Record<string, unknown>;
export interface Money { kind: LedgerRow["kind"]; gross: number; proceeds: number | null }

const PAYMENT_TYPES = new Set(["INITIAL_PURCHASE", "RENEWAL", "NON_RENEWING_PURCHASE"]);
// The customer API returns a separate Google base plan. Webhooks instead
// include it in product_id. Only these six store products fund commissions.
const monthly = ["petwell_individual_monthly", "petwell_family_monthly", "petwell_unlimited_monthly"];
const applePlans = new Set(monthly);
const playPlans = new Set(monthly.map(id => id + ":monthly"));
const ACCOUNT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const text = (value: unknown, max = 200): string | null =>
  typeof value === "string" && value.length > 0 && value.length <= max ? value : null;
const fraction = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1 ? value : null;
const absent = (value: unknown) => value === undefined || value === null;

/** To the cent, half away from zero, so a refund rounds to exactly what its payment did. */
function cents(amount: number): number {
  const rounded = Math.round(Math.abs(amount) * 100 + 1e-7) / 100;
  return amount < 0 ? -rounded : rounded;
}

/**
 * The share of the price Petwell keeps, as the store reports it, or null when
 * it does not. The commission and the tax are used when both are given. The
 * older single figure is used only for an event that carries neither.
 */
function keptShare(event: Event): number | null {
  if (absent(event.commission_percentage) && absent(event.tax_percentage)) return fraction(event.takehome_percentage);
  const [commission, tax] = [fraction(event.commission_percentage), fraction(event.tax_percentage)];
  if (commission === null || tax === null || commission + tax > 1) return null;
  return 1 - commission - tax;
}

/** The money an event moved, or null for an event that moved none. */
export function moneyFromEvent(event: Event): Money | null {
  const price = event.price;
  if (typeof price !== "number" || !Number.isFinite(price) || price === 0) return null;
  // Access shared by a family member is paid for once, by that member, and reported for them.
  if (event.is_family_share === true) return null;
  let amount: number;
  let kind: Money["kind"];
  if (PAYMENT_TYPES.has(event.type as string) && price > 0) {
    kind = "payment";
    amount = price;
  } else if (event.type === "REFUND_REVERSED" && price > 0) {
    kind = "refund_reversal";
    amount = price;
  } else if (event.type === "CANCELLATION" && (price < 0 || event.cancel_reason === "CUSTOMER_SUPPORT")) {
    // A refund arrives as a cancellation. RevenueCat documents its price as negative and its reason as
    // CUSTOMER_SUPPORT. Either sign is taken as money out: a refund that is missed is a creator paid for
    // money that went back. A cancellation for any other reason with a positive price is someone turning
    // renewal off, and moves nothing.
    kind = "refund";
    amount = -Math.abs(price);
  } else return null;
  const gross = cents(amount);
  if (gross === 0) return null;
  const share = keptShare(event);
  return { kind, gross, proceeds: share === null ? null : cents(amount * share) };
}

const instant = (ms: unknown): number | null =>
  typeof ms === "number" && Number.isFinite(ms) && ms > 0 && ms < 8.64e15 ? ms : null;
/**
 * A moment as the database writes it. It may carry microseconds, a space where
 * the T goes and an offset of hours alone ("+00"), none of which every date
 * parser reads. NaN when it is not a moment at all.
 */
const instantOf = (stored: string): number =>
  Date.parse(stored.replace(" ", "T").replace(/(\.\d{3})\d+/, "$1").replace(/([+-]\d{2})$/, "$1:00"));

/** Every name RevenueCat knows the purchase account by, most current first, each once. */
function namesOf(event: Event): string[] {
  const names = [event.app_user_id, event.original_app_user_id, ...(Array.isArray(event.aliases) ? event.aliases : [])];
  return [...new Set(names.map(name => text(name)).filter((name): name is string => name !== null))];
}

/** The code attached to the purchase account, if it was attached by `occurred` and could be a code. */
function attachedCode(event: Event, occurred: number): string | null {
  const attributes = event.subscriber_attributes;
  if (!attributes || typeof attributes !== "object") return null;
  const entry = (attributes as Record<string, unknown>)[CREATOR_CODE_ATTRIBUTE];
  if (!entry || typeof entry !== "object") return null;
  const { value, updated_at_ms: updated } = entry as { value?: unknown; updated_at_ms?: unknown };
  const attachedAt = instant(updated);
  if (attachedAt === null || attachedAt > occurred) return null;
  const code = canonicalCreatorCode(value);
  return isCreatorCodeShape(code) ? code : null;
}

/** The kind of error and, for a database error, its code. Never its message, which can quote the row. */
function faultOf(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  const kind = error instanceof Error ? error.name : "error";
  return typeof code === "string" && /^[A-Za-z0-9]{1,12}$/.test(code) ? `${kind} ${code}` : kind;
}

const answer = (body: unknown, status = 200) => Response.json(body, { status });
const ignored = (reason: string) => answer({ recorded: false, reason });

async function sameSecret(expected: string, supplied: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([expected, supplied].map(async value =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)))));
  return a.reduce((difference, byte, index) => difference | (byte ^ b[index]), 0) === 0;
}

export function webhookHandler(deps: WebhookDeps) {
  return async (req: Request): Promise<Response> => {
    // Not set up yet. Asking RevenueCat to come back later loses nothing; taking an
    // event from an unchecked caller, or dropping a real one, would.
    if (!deps.secret) return answer({ error: "The webhook is not set up." }, 503);
    const supplied = req.headers.get("Authorization");
    if (!supplied || !await sameSecret(deps.secret, supplied)) return answer({ error: "Unauthorized" }, 401);
    if (req.method !== "POST") return answer({ error: "Method not allowed" }, 405);

    const body = await req.json().catch(() => null) as { event?: unknown } | null;
    const event = body && typeof body === "object" && body.event && typeof body.event === "object" && !Array.isArray(body.event)
      ? body.event as Event : null;
    const eventId = event ? text(event.id) : null;
    if (!event || !eventId) return answer({ error: "Not a RevenueCat event." }, 400);

    const money = moneyFromEvent(event);
    if (!money) return ignored("not a payment or a refund");
    if (event.environment !== "PRODUCTION") return ignored("not a production purchase");
    const store = text(event.store);
    const product = text(event.product_id);
    const plans = store === "APP_STORE" ? applePlans : store === "PLAY_STORE" ? playPlans : null;
    if (!plans || !product || !plans.has(product)) return ignored("outside the Petwell subscription catalog");
    // A paid RENEWAL can still say TRIAL when it ends the free period.
    // Zero-dollar events are already excluded by moneyFromEvent.
    if (event.type === "NON_RENEWING_PURCHASE" || (event.type === "INITIAL_PURCHASE" && event.period_type === "TRIAL"))
      return ignored("not a paid subscription period");
    const transactionId = text(event.transaction_id);
    if (!transactionId?.trim()) return answer({ error: "Missing store transaction." }, 400);

    // A payment is dated when it was made. A refund is dated when it happened,
    // which is when the event was raised: its purchase time is the payment's.
    const occurred = money.kind === "payment"
      ? instant(event.purchased_at_ms) ?? instant(event.event_timestamp_ms)
      : instant(event.event_timestamp_ms);
    const names = namesOf(event);
    if (occurred === null || names.length === 0) return answer({ error: "The event names no subscriber or no time." }, 400);

    try {
      // An account id is the steadiest name a subscriber has: it does not change
      // when they sign in on a new phone, and it outlives the account in the store's records.
      const accounts = [...new Set(names.filter(name => ACCOUNT_ID.test(name)).map(name => name.toLowerCase()))];
      const subscriber = accounts[0] ?? text(event.original_app_user_id) ?? names[0];

      let partnerId: string | null = null;
      let terms: CreatorTerms | undefined;
      if (money.kind !== "payment") {
        // Record the adjustment even if its purchase hasn't arrived. The
        // statement resolves it against the original store transaction.
        const paid = transactionId ? await deps.paymentByTransaction(transactionId, store) : null;
        partnerId = paid?.partnerId ?? null;
      } else {
        const held = accounts.length > 0 ? await deps.attributionFor(accounts) : null;
        if (held) {
          // The account holds a code. It counts for this payment only if it was held by then.
          const heldSince = instantOf(held.attributedAt);
          // Not knowing when is a fault on our side. Failing asks for a retry; guessing would short a creator.
          if (!Number.isFinite(heldSince)) throw new TypeError("unreadable attribution time");
          if (heldSince <= occurred) {
            partnerId = held.partnerId;
            terms = held.terms;
          }
        } else if (accounts.length === 0 || !await deps.accountExists(accounts)) {
          // No account to ask: it has been deleted, or the purchase was made without one. The code
          // attached to the purchase account is all there is. An account that exists and holds no
          // code is not credited this way: what the database says about it is final.
          const code = attachedCode(event, occurred);
          if (code) partnerId = await deps.partnerByCode(code);
        }
      }

      const outcome = await deps.record({
        event_id: eventId,
        kind: money.kind,
        subscriber_key: await deps.hash(subscriber),
        partner_id: partnerId,
        store,
        product_id: product,
        transaction_id: transactionId,
        original_transaction_id: text(event.original_transaction_id),
        gross_usd: money.gross,
        proceeds_usd: money.proceeds,
        occurred_at: new Date(occurred).toISOString(),
        ...terms,
      });
      return outcome === "duplicate" ? ignored("already recorded") : answer({ recorded: true });
    } catch (error) {
      // An error answer makes RevenueCat send the event again later. What went wrong stays in the
      // server's log, as the kind of error and the database's code for it: neither says who paid.
      deps.log?.(`revenuecat-webhook could not record event ${eventId}: ${faultOf(error)}`);
      return answer({ error: "The event could not be recorded." }, 500);
    }
  };
}
