/**
 * The creator payout statement, on the admin's screen.
 *
 * The database works the statement out (private.creator_payouts): which
 * payments count, what is on hold, what each creator is owed. Nothing here
 * recomputes any of that. This module only reads the rows without trusting
 * them, names quarters, and lays the statement out as a spreadsheet.
 *
 * Quarters are counted on the UTC calendar, because the database counts them
 * that way. It is the one place in the app that deliberately does not use the
 * phone's own date (lib/localDate.ts): two admins in two time zones must be
 * looking at the same quarter.
 *
 * Pure, so it is unit-tested.
 */

/** One creator's line for one quarter. Money is US dollars. */
export interface PayoutRow {
  code: string;
  name: string;
  sharePercent: number;
  termMonths: number;
  holdDays: number;
  active: boolean;
  /** Subscribers with a counted payment in the quarter. */
  subscribers: number;
  paymentsUsd: number;
  refundsUsd: number;
  /** Petwell's proceeds from payments that have passed their hold, net of refunds. */
  settledProceedsUsd: number;
  heldProceedsUsd: number;
  /** The creator's share of settled proceeds in this quarter. */
  payableUsd: number;
  /** The creator's share of proceeds still on hold. */
  heldUsd: number;
  /** Payments the store reported no proceeds for. They earn nothing until that is filled in. */
  unpricedPayments: number;
  refundsReversedUsd: number;
  priorBalanceUsd: number;
  paidUsd: number;
  balanceUsd: number;
  unmatchedAdjustments: number;
  includedHoldDays: number;
}

/** A creator and how many accounts have entered their code, whether or not anyone has paid yet. */
export interface PartnerRow {
  code: string;
  name: string;
  active: boolean;
  accounts: number;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const two = (n: number) => String(n).padStart(2, "0");
const iso = (date: Date) => `${date.getUTCFullYear()}-${two(date.getUTCMonth() + 1)}-${two(date.getUTCDate())}`;

/** A yyyy-mm-dd date that exists, as a UTC midnight. Null for anything else. */
function utcDay(day: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return iso(date) === day ? date : null;
}

/** The first day of the quarter a moment falls in, on the UTC calendar. */
export function quarterStartOf(at: Date): string {
  return iso(new Date(Date.UTC(at.getUTCFullYear(), Math.floor(at.getUTCMonth() / 3) * 3, 1)));
}

/** The first day of the quarter `quarters` after the one `day` is in (before it, when negative). Null when `day` is not a date. */
export function shiftQuarter(day: string, quarters: number): string | null {
  const date = utcDay(day);
  if (!date) return null;
  return iso(new Date(Date.UTC(date.getUTCFullYear(), Math.floor(date.getUTCMonth() / 3) * 3 + quarters * 3, 1)));
}

/** The first day after a quarter. */
export function quarterEnd(start: string): string | null {
  return shiftQuarter(start, 1);
}

/** "October to December 2026". */
export function quarterLabel(start: string): string {
  const first = shiftQuarter(start, 0);
  const date = first ? utcDay(first) : null;
  if (!date) return start;
  return `${MONTHS[date.getUTCMonth()]} to ${MONTHS[date.getUTCMonth() + 2]} ${date.getUTCFullYear()}`;
}

/**
 * The day a quarter's hold has elapsed. A payment
 * made as the quarter ends is held for `holdDays` more, and a refund that
 * arrives in that time comes off the same quarter. Delayed events can still arrive.
 */
export function quarterSettlesOn(start: string, holdDays: number): string | null {
  const end = quarterEnd(start);
  const date = end ? utcDay(end) : null;
  if (!date) return null;
  return iso(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + holdDays)));
}

/** Whether the quarter's hold has elapsed at `now`. */
export function isQuarterSettled(start: string, holdDays: number, now: Date): boolean {
  const settles = quarterSettlesOn(start, holdDays);
  const date = settles ? utcDay(settles) : null;
  return date !== null && now.getTime() >= date.getTime();
}

/** "January 31, 2027" for 2027-01-31. Anything that is not a date is returned as it came. */
export function longDate(day: string): string {
  const date = utcDay(day);
  return date ? `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}` : day;
}

/** "$1,234.50", "-$2.13". */
export function usd(amount: number): string {
  if (!Number.isFinite(amount)) return "not known";
  const cents = Math.round(Math.abs(amount) * 100);
  const whole = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const text = `$${whole}.${two(cents % 100)}`;
  return amount < 0 && cents !== 0 ? `-${text}` : text;
}

/** A number as the database sends it: as a number, or as text when it is an exact decimal. */
function num(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  return typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : null;
}
const filled = (value: unknown): value is string => typeof value === "string" && value.length > 0;
const records = (data: unknown): Record<string, unknown>[] | null =>
  Array.isArray(data) && data.every(row => typeof row === "object" && row !== null && !Array.isArray(row)) ? data as Record<string, unknown>[] : null;

/**
 * The statement as the database sends it, or null. A statement is money: one
 * row that cannot be read in full fails all of it, so a gap is never shown as
 * a figure.
 */
export function parsePayoutRows(data: unknown): PayoutRow[] | null {
  const rows = records(data);
  if (!rows) return null;
  const out: PayoutRow[] = [];
  for (const row of rows) {
    const figures = [row.share_percent, row.term_months, row.hold_days, row.subscribers, row.payments_usd, row.refunds_usd,
      row.settled_proceeds_usd, row.held_proceeds_usd, row.payable_usd, row.held_usd, row.unpriced_payments,
      row.refunds_reversed_usd, row.prior_balance_usd, row.paid_usd, row.balance_usd,
      row.unmatched_adjustments, row.included_hold_days].map(num);
    if (!filled(row.code) || !filled(row.name) || typeof row.active !== "boolean" || figures.some(figure => figure === null)) return null;
    const [sharePercent, termMonths, holdDays, subscribers, paymentsUsd, refundsUsd, settledProceedsUsd,
      heldProceedsUsd, payableUsd, heldUsd, unpricedPayments, refundsReversedUsd, priorBalanceUsd,
      paidUsd, balanceUsd, unmatchedAdjustments, includedHoldDays] = figures as number[];
    out.push({ code: row.code, name: row.name, sharePercent, termMonths, holdDays, active: row.active, subscribers,
      paymentsUsd, refundsUsd, settledProceedsUsd, heldProceedsUsd, payableUsd, heldUsd, unpricedPayments,
      refundsReversedUsd, priorBalanceUsd, paidUsd, balanceUsd, unmatchedAdjustments, includedHoldDays });
  }
  return out;
}

/** The list of creators as the database sends it, or null. */
export function parsePartnerRows(data: unknown): PartnerRow[] | null {
  const rows = records(data);
  if (!rows) return null;
  const out: PartnerRow[] = [];
  for (const row of rows) {
    const accounts = num(row.subscribers);
    if (!filled(row.code) || !filled(row.name) || typeof row.active !== "boolean" || accounts === null) return null;
    out.push({ code: row.code, name: row.name, active: row.active, accounts });
  }
  return out;
}

/** What is owed across every creator. Summed in whole cents, so the total is what the lines add up to. */
export function payoutTotals(rows: readonly PayoutRow[]) {
  const cents = (pick: (row: PayoutRow) => number) => rows.reduce((sum, row) => sum + Math.round(pick(row) * 100), 0) / 100;
  return {
    payableUsd: cents(row => row.payableUsd),
    positiveBalanceUsd: cents(row => Math.max(row.balanceUsd, 0)),
    heldUsd: cents(row => row.heldUsd),
    unpricedPayments: rows.reduce((sum, row) => sum + row.unpricedPayments, 0),
    unmatchedAdjustments: rows.reduce((max, row) => Math.max(max, row.unmatchedAdjustments), 0),
    subscribers: rows.reduce((sum, row) => sum + row.subscribers, 0),
  };
}

/** One cell of a .csv file. Text a spreadsheet would run as a formula is made plain text first. A plain number is left alone. */
function cell(value: string | number): string {
  if (typeof value === "number" || /^-?\d+(\.\d+)?$/.test(value)) return String(value);
  const plain = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(plain) ? `"${plain.replace(/"/g, '""')}"` : plain;
}

/** The statement as a .csv file a spreadsheet opens, one line per creator. */
export function payoutCsv(quarterStart: string, readAt: string, rows: readonly PayoutRow[]): string {
  const quarter = quarterLabel(quarterStart);
  const lines = [
    ["Quarter", "Creator", "Code", "New referral share (%)", "Paying subscribers", "Payments (USD)", "Refunds (USD)",
      "Refunds reversed (USD)", "Proceeds released (USD)", "Proceeds on hold (USD)", "Quarter commission (USD)",
      "On hold (USD)", "Prior balance (USD)", "Paid (USD)", "Remaining balance (USD)",
      "Payments with no proceeds reported", "Unmatched adjustments", "Read at (UTC)"],
    ...rows.map(row => [quarter, row.name, row.code, row.sharePercent, row.subscribers, row.paymentsUsd.toFixed(2), row.refundsUsd.toFixed(2),
      row.refundsReversedUsd.toFixed(2), row.settledProceedsUsd.toFixed(2), row.heldProceedsUsd.toFixed(2),
      row.payableUsd.toFixed(2), row.heldUsd.toFixed(2), row.priorBalanceUsd.toFixed(2), row.paidUsd.toFixed(2),
      row.balanceUsd.toFixed(2), row.unpricedPayments, row.unmatchedAdjustments, readAt]),
  ];
  return lines.map(line => line.map(cell).join(",")).join("\r\n") + "\r\n";
}
