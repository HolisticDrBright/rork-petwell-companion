import { Urgency, type UrgencyKey } from "@/constants/colors";
import type { PetHealthScore, ScoreBand } from "@/lib/health/score";
import type { TimelineEntry } from "@/types/pet";

/**
 * The home screen's status line: one or two plain sentences about the selected
 * pet, put together by fixed templates from data the app already holds. No
 * model writes it, nothing is stored for it, and the same inputs always give
 * the same words.
 *
 * It states and does not prompt. Each clause is a fact with its date or its
 * count attached, so it can be checked against the screen it came from:
 *
 *   the score      "Luna’s health score is 84, up 5 since Nov 24."
 *   symptom checks "Symptom check Nov 28: Vomiting, monitor at home"
 *   today's care   "2 of 3 care tasks done today"
 *
 * What it will not do is fill a gap. No score is "Still learning Luna’s
 * baseline", never a number. Logs that failed to load are said to have failed.
 * Anything else that could not be read is left out, not reported as zero.
 */

export interface WatchItem {
  id: string;
  /** What the check was about, as the symptom checker names it: "Vomiting". */
  label: string;
  urgency: UrgencyKey;
  /** The day of the check, yyyy-mm-dd, on the same calendar as `today` below. */
  date: string;
}

/**
 * How long a symptom check stays on the status line. Nothing records a check
 * as resolved yet, so its age is the only honest test of "still open".
 */
export const OPEN_WATCH_DAYS = 14;
/** A saved score older than this is not compared with today's. */
const TREND_WINDOW_DAYS = 30;
/** A change this small is called steady. */
const STEADY_WITHIN = 2;

/** The score as the home screen can know it right now. */
export type ScoreReading =
  | { state: "loading" }
  /** The logs the score is computed from did not load. This is not "no score". */
  | { state: "unavailable" }
  | { state: "ready"; overall: number | null; confidence: "low" | "medium" | "high"; loggedSystems: number; band: ScoreBand };

export function readScore(
  score: Pick<PetHealthScore, "overall" | "confidence" | "loggedSignals" | "band">,
  logs: { loading: boolean; failed: boolean },
): ScoreReading {
  if (logs.failed) return { state: "unavailable" };
  if (logs.loading) return { state: "loading" };
  return { state: "ready", overall: score.overall, confidence: score.confidence, loggedSystems: score.loggedSignals, band: score.band };
}

export interface StatusLineInput {
  petName: string;
  /**
   * Today, yyyy-mm-dd. Every date here is compared with it, so they must all be
   * days on one calendar. The app's is the UTC day, which is what it stamps on
   * a log; near midnight that can be a day off from the owner's own calendar.
   */
  today: string;
  score: ScoreReading;
  /**
   * Scores saved on earlier days, each with the coverage it rested on. Empty
   * when there are none or they could not be read.
   */
  history: { date: string; overall: number; confidence?: "low" | "medium" | "high" | null }[];
  /** Symptom checks on record, or null when they could not be read. */
  watch: WatchItem[] | null;
  /** Today's care tasks, or null when they could not be read. */
  tasks: { done: number; total: number } | null;
}

export type StatusTone = "learning" | "unavailable" | "great" | "good" | "watch" | "attention";

export interface StatusLine {
  /** One or two sentences. Empty while the logs are still loading. */
  sentences: string[];
  text: string;
  /** True only when the first sentence carries a score computed from today's logs. */
  hasScore: boolean;
  pending: boolean;
  tone: StatusTone;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function dayNumber(iso: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return match ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / 86_400_000 : null;
}

/** Whole days from `earlier` to `later`. Null when either is not a date. */
function daysFrom(earlier: string, later: string): number | null {
  const a = dayNumber(earlier);
  const b = dayNumber(later);
  return a === null || b === null ? null : b - a;
}

/** "Nov 28": no year, because everything on the home screen is recent. */
export function shortDate(iso: string): string {
  const match = /^\d{4}-(\d{2})-(\d{2})/.exec(iso);
  const month = match ? MONTHS[Number(match[1]) - 1] : undefined;
  return match && month ? `${month} ${Number(match[2])}` : iso;
}

const URGENCY_RANK: Record<UrgencyKey, number> = { green: 0, amber: 1, orange: 2, red: 3 };

/** Checks recent enough to still be on watch: the most urgent first, then the newest. */
export function openWatchItems(items: WatchItem[], today: string): WatchItem[] {
  return items
    .filter(item => {
      const age = daysFrom(item.date, today);
      return age !== null && age <= OPEN_WATCH_DAYS;
    })
    .sort((a, b) => URGENCY_RANK[b.urgency] - URGENCY_RANK[a.urgency] || b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

/**
 * Symptom checks the owner kept on the timeline. Used where there is no backend
 * to ask; with one, the checks themselves are read instead, because a check is
 * a check whether or not it was added to the timeline.
 */
export function watchItemsFromTimeline(timeline: TimelineEntry[]): WatchItem[] {
  return timeline.flatMap(entry => {
    const match = entry.category === "symptom" && entry.urgency ? /^Triage:\s*(.+?)\s+—\s+\S/.exec(entry.title) : null;
    return match && entry.urgency ? [{ id: entry.id, label: match[1], urgency: entry.urgency, date: entry.date }] : [];
  });
}

function scoreSentence(input: StatusLineInput): string {
  const { petName: name, score } = input;
  if (score.state !== "ready") return `${name}’s logs didn’t load, so there is no score to show.`;
  if (score.overall === null) return `Still learning ${name}’s baseline.`;
  const base = `${name}’s health score is ${score.overall}`;
  // Two or three logged systems make a score, but which systems they are can
  // differ from one day to the next. That is too thin to draw a trend from, so
  // the basis is stated instead.
  if (score.confidence === "low") return `${base} so far, from ${score.loggedSystems} logged areas.`;
  // The same holds for the other end of the comparison. An earlier score with
  // thin coverage, or with no coverage on record, is passed over.
  const earlier = [...input.history]
    .filter(saved => {
      const age = daysFrom(saved.date, input.today);
      return age !== null && age >= 1 && age <= TREND_WINDOW_DAYS && Number.isFinite(saved.overall) &&
        (saved.confidence === "medium" || saved.confidence === "high");
    })
    .sort((a, b) => a.date.localeCompare(b.date))
    .at(-1);
  if (!earlier) return `${base}.`;
  const change = score.overall - earlier.overall;
  const since = `since ${shortDate(earlier.date)}`;
  if (Math.abs(change) <= STEADY_WITHIN) return `${base}, steady ${since}.`;
  return `${base}, ${change > 0 ? "up" : "down"} ${Math.abs(change)} ${since}.`;
}

const TONE_RANK: Record<StatusTone, number> = { learning: 0, unavailable: 0, great: 0, good: 0, watch: 1, attention: 2 };

export function composeStatusLine(input: StatusLineInput): StatusLine {
  const { score } = input;
  if (score.state === "loading") return { sentences: [], text: "", hasScore: false, pending: true, tone: "learning" };

  const open = input.watch ? openWatchItems(input.watch, input.today) : [];
  const clauses: string[] = [];
  if (open.length > 0) {
    const lead = open[0];
    clauses.push(`symptom check ${shortDate(lead.date)}: ${lead.label}, ${Urgency[lead.urgency].label.toLowerCase()}` +
      (open.length > 1 ? `, plus ${open.length - 1} more` : ""));
  }
  if (input.tasks) {
    clauses.push(input.tasks.total === 0 ? "no care tasks today" : `${input.tasks.done} of ${input.tasks.total} care tasks done today`);
  }
  const second = clauses.join("; ");
  const sentences = [scoreSentence(input), ...(second ? [`${second[0].toUpperCase()}${second.slice(1)}.`] : [])];

  const hasScore = score.state === "ready" && score.overall !== null;
  let tone: StatusTone = score.state !== "ready" ? "unavailable"
    : score.overall === null || score.band === "insufficient" ? "learning" : score.band;
  // The colour beside the line is the worse of the score and the most urgent
  // open check, so a calm colour never sits beside "same-day vet".
  const checked: StatusTone | null = open.length === 0 ? null
    : URGENCY_RANK[open[0].urgency] >= URGENCY_RANK.orange ? "attention"
    : open[0].urgency === "amber" ? "watch" : null;
  if (checked && TONE_RANK[checked] > TONE_RANK[tone]) tone = checked;

  return { sentences, text: sentences.join(" "), hasScore, pending: false, tone };
}
