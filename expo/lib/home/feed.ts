import type { StatusLine } from "@/lib/home/statusLine";
import type { CareItem, LogCategory, TimelineEntry, UpcomingItem } from "@/types/pet";

/**
 * The home feed.
 *
 * Everything the home screen shows under the pets and the shortcuts is an item
 * in this feed, and an item is one of four kinds:
 *
 *   status        the status line
 *   care_task     something to do for the pet today
 *   nudge         a question about the owner's own schedule or logs
 *   record_event  something in, or due from, the pet's record
 *
 * That list is closed. The home screen is where a pet's state is read, and it
 * does not carry promotions, upsells or announcements of features. Adding a
 * fifth kind is a product decision: it means changing this list and the test
 * that pins it (tests/homeFeed.test.ts), on purpose and in review.
 *
 * The list is enforced three times: by the type below, by `assertHomeFeedItem`
 * when a feed is built, and by `admitHomeFeedItems` in the component that draws
 * it, which keeps anything else off the screen whatever the caller's types said.
 */
export const HOME_FEED_TYPES = Object.freeze(["status", "care_task", "nudge", "record_event"] as const);
export type HomeFeedType = (typeof HOME_FEED_TYPES)[number];

/** One scheduled occurrence, in the shape list_care_schedule_occurrences returns. */
export interface ScheduleOccurrence {
  schedule_id: string;
  kind: string;
  title: string;
  instructions: string | null;
  amount: string | null;
  scheduled_at: string;
  completed_at: string | null;
}

export interface StatusFeedItem {
  type: "status";
  id: string;
  line: StatusLine;
}

export interface CareTaskFeedItem {
  type: "care_task";
  id: string;
  /** Which store owns the task: the daily checklist, or a recurring schedule. */
  source: "checklist" | "schedule";
  label: string;
  detail: string | null;
  /** When a scheduled task is due. Null for a checklist task, which has no time. */
  dueAt: string | null;
  done: boolean;
  /** Whether a tap can do anything now. A dose due this evening cannot be ticked off this morning. */
  actionable: boolean;
  /** What to hand back to the store that owns the task. */
  checklistId?: string;
  occurrence?: ScheduleOccurrence;
}

/** Reserved for the nudge rules. Nothing produces one yet, so nothing draws one. */
export interface NudgeFeedItem {
  type: "nudge";
  id: string;
  text: string;
}

export interface RecordEventFeedItem {
  type: "record_event";
  id: string;
  title: string;
  detail: string | null;
  /** A yyyy-mm-dd date for something recorded; the record's own wording for something due. */
  when: string;
  /** True for something due, false for something that has happened. */
  upcoming: boolean;
  category: LogCategory | UpcomingItem["type"];
}

export type HomeFeedItem = StatusFeedItem | CareTaskFeedItem | NudgeFeedItem | RecordEventFeedItem;

export function isHomeFeedItem(value: unknown): value is HomeFeedItem {
  if (typeof value !== "object" || value === null) return false;
  const item = value as { type?: unknown; id?: unknown };
  return typeof item.id === "string" && item.id !== "" &&
    typeof item.type === "string" && (HOME_FEED_TYPES as readonly string[]).includes(item.type);
}

export class HomeFeedRejection extends Error {
  constructor(value: unknown) {
    const type = typeof value === "object" && value !== null ? JSON.stringify((value as { type?: unknown }).type) : typeof value;
    super(`Not a home feed item (type ${type}). The home feed shows only: ${HOME_FEED_TYPES.join(", ")}.`);
    this.name = "HomeFeedRejection";
  }
}

/** Throws unless `value` is one of the four kinds. Used where a feed is built, so a mistake is loud. */
export function assertHomeFeedItem(value: unknown): asserts value is HomeFeedItem {
  if (!isHomeFeedItem(value)) throw new HomeFeedRejection(value);
}

/**
 * The items that may be drawn. Anything else is left out and handed to
 * `onRefused`. Used by the component, where leaving one thing off the screen is
 * better than taking the home screen down.
 */
export function admitHomeFeedItems(items: readonly unknown[], onRefused?: (item: unknown) => void): HomeFeedItem[] {
  return items.filter((item): item is HomeFeedItem => {
    const admitted = isHomeFeedItem(item);
    if (!admitted) onRefused?.(item);
    return admitted;
  });
}

/**
 * Today's care tasks: the daily checklist, then scheduled tasks in the order
 * they fall due. `occurrences` is null when the schedules could not be read.
 */
export function careTaskItems(checklist: CareItem[], occurrences: ScheduleOccurrence[] | null, now: Date): CareTaskFeedItem[] {
  const listed: CareTaskFeedItem[] = checklist.map(item => ({
    type: "care_task", id: `checklist:${item.id}`, source: "checklist", label: item.label, detail: item.detail ?? null,
    dueAt: null, done: item.done, actionable: true, checklistId: item.id,
  }));
  const scheduled: CareTaskFeedItem[] = [...(occurrences ?? [])]
    .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at) || a.schedule_id.localeCompare(b.schedule_id))
    .map(occurrence => {
      const done = occurrence.completed_at !== null;
      const amount = occurrence.amount ? `${occurrence.kind === "med" ? "Prescribed dose" : "Portion"} · ${occurrence.amount}` : null;
      return {
        type: "care_task", id: `schedule:${occurrence.schedule_id}:${occurrence.scheduled_at}`, source: "schedule", label: occurrence.title,
        detail: [amount, occurrence.instructions].filter(Boolean).join(" · ") || null,
        dueAt: occurrence.scheduled_at, done,
        actionable: !done && new Date(occurrence.scheduled_at).getTime() <= now.getTime(),
        occurrence,
      };
    });
  return [...listed, ...scheduled];
}

export function taskProgress(tasks: CareTaskFeedItem[]): { done: number; total: number } {
  return { done: tasks.filter(task => task.done).length, total: tasks.length };
}

/** What is due from the record, then the newest things in it. */
export function recordEventItems(upcoming: UpcomingItem[], timeline: TimelineEntry[], recent = 3): RecordEventFeedItem[] {
  const due: RecordEventFeedItem[] = upcoming.map(item => ({
    type: "record_event", id: `due:${item.id}`, title: item.label, detail: item.detail || null, when: item.date, upcoming: true, category: item.type,
  }));
  const latest: RecordEventFeedItem[] = [...timeline]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, recent)
    .map(entry => ({
      type: "record_event", id: `logged:${entry.id}`, title: entry.title, detail: entry.detail ?? null, when: entry.date, upcoming: false, category: entry.category,
    }));
  return [...due, ...latest];
}

/** The feed in the order it is read: the status line, nudges, today's care, then the record. */
export function buildHomeFeed(parts: {
  status: StatusLine;
  nudges?: NudgeFeedItem[];
  tasks: CareTaskFeedItem[];
  records: RecordEventFeedItem[];
}): HomeFeedItem[] {
  const items: unknown[] = [{ type: "status", id: "status", line: parts.status }, ...(parts.nudges ?? []), ...parts.tasks, ...parts.records];
  return items.map(item => {
    assertHomeFeedItem(item);
    return item;
  });
}
