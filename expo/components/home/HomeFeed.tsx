import {
  Activity,
  Bone,
  Calendar,
  Camera,
  Check,
  ChevronRight,
  FileText,
  Pill,
  Scale,
  Stethoscope,
  Syringe,
} from "lucide-react-native";
import React, { memo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Card, SectionTitle } from "@/components/ui";
import Colors, { Fonts, Radius, Space, cardShadow } from "@/constants/colors";
import {
  HomeFeedRejection,
  admitHomeFeedItems,
  type CareTaskFeedItem,
  type HomeFeedItem,
  type HomeFeedType,
  type RecordEventFeedItem,
  type ScheduleOccurrence,
  type StatusFeedItem,
} from "@/lib/home/feed";
import { shortDate, type StatusTone } from "@/lib/home/statusLine";

/**
 * The home feed: the status line, today's care, and the record.
 *
 * This component draws four kinds of item and nothing else. Whatever it is
 * handed goes through the allowlist in lib/home/feed first, and the renderers
 * below are keyed by that same list, so there is no place here to draw a fifth
 * kind. See lib/home/feed for why the list is closed.
 */

export interface HomeFeedProps {
  /** Whatever the caller has. Only the four allowed kinds are drawn. */
  items: readonly unknown[];
  petName: string;
  /** Opens health check-ins and follow-ups: the "why" behind the status line. */
  onOpenStatus: () => void;
  onToggleChecklist: (checklistId: string) => void;
  onCompleteScheduled: (occurrence: ScheduleOccurrence) => Promise<void>;
  onOpenRecord: (item: RecordEventFeedItem) => void;
  /** Given where schedules can be edited. */
  onManageSchedules?: () => void;
  /** Today's scheduled tasks could not be read. That is not the same as having none. */
  tasksFailed?: boolean;
  onRetryTasks?: () => void;
  /** The record is still being read, or could not be. Neither is an empty record. */
  recordLoading?: boolean;
  recordFailed?: boolean;
  onRetryRecord?: () => void;
}

type FeedActions = Pick<HomeFeedProps, "petName" | "onOpenStatus" | "onToggleChecklist" | "onCompleteScheduled" | "onOpenRecord">;

const TONE_COLOR: Record<StatusTone, string> = {
  learning: Colors.teal600,
  unavailable: Colors.inkFaint,
  great: Colors.green600,
  good: Colors.teal600,
  watch: Colors.amber600,
  attention: Colors.red600,
};

const StatusRow = memo(function StatusRow({ item, feed }: { item: StatusFeedItem; feed: FeedActions }) {
  const { line } = item;
  // While the logs load there is nothing to state yet, so nothing is stated.
  const text = line.pending ? `Reading ${feed.petName}’s logs…` : line.text;
  return (
    <Pressable
      testID="home-status-line"
      accessibilityRole="button"
      accessibilityLabel={text}
      accessibilityHint="Opens the score breakdown"
      onPress={feed.onOpenStatus}
      style={({ pressed }) => [styles.status, pressed && { opacity: 0.85 }]}
    >
      <View style={[styles.tone, { backgroundColor: TONE_COLOR[line.tone] }]} />
      <View style={styles.statusBody}>
        {line.pending
          ? <Text style={styles.statusPending}>{text}</Text>
          : line.sentences.map((sentence, index) => (
            <Text key={index} style={index === 0 ? styles.statusLead : styles.statusNext}>{sentence}</Text>
          ))}
      </View>
      <ChevronRight size={20} color={Colors.inkFaint} />
    </Pressable>
  );
});

const CareTaskRow = memo(function CareTaskRow({ item, feed }: { item: CareTaskFeedItem; feed: FeedActions }) {
  const inFlight = useRef(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const time = item.dueAt ? new Date(item.dueAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : null;
  const scheduled = item.source === "schedule";
  const canPress = scheduled ? item.actionable && !saving : true;

  const press = async () => {
    if (!scheduled) {
      if (item.checklistId) feed.onToggleChecklist(item.checklistId);
      return;
    }
    if (!item.occurrence || !item.actionable || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setFailed(false);
    try { await feed.onCompleteScheduled(item.occurrence); }
    catch { setFailed(true); }
    finally { inFlight.current = false; setSaving(false); }
  };

  return (
    <View>
      <Pressable
        accessibilityRole="checkbox"
        // aria-checked, not accessibilityState: it is the one form both the
        // phone and the browser read, and a ticked box nobody is told about
        // is not ticked for someone using a screen reader.
        aria-checked={item.done}
        accessibilityLabel={[item.label, time].filter(Boolean).join(", ")}
        disabled={!canPress}
        onPress={() => { void press(); }}
        style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
      >
        <View style={[styles.check, item.done && styles.checkDone]}>
          {item.done ? <Check size={15} color="#fff" strokeWidth={3} /> : null}
        </View>
        <View style={styles.rowBody}>
          <Text style={[Fonts.h3, item.done && styles.struck]}>{item.label}</Text>
          {time || item.detail ? (
            <Text style={Fonts.small}>{[time, scheduled && item.done ? "Done" : null, item.detail].filter(Boolean).join(" · ")}</Text>
          ) : null}
        </View>
      </Pressable>
      {failed ? <Text accessibilityRole="alert" style={styles.problem}>Couldn’t mark the task complete. Try again.</Text> : null}
    </View>
  );
});

const RECORD_ICON: Record<RecordEventFeedItem["category"], React.ComponentType<{ size?: number; color?: string }>> = {
  food: Bone,
  stool: FileText,
  skin: FileText,
  weight: Scale,
  activity: Activity,
  meds: Pill,
  vet: Stethoscope,
  scan: Camera,
  symptom: FileText,
  vaccine: Syringe,
  appointment: Calendar,
  refill: Pill,
};

const RecordEventRow = memo(function RecordEventRow({ item, feed }: { item: RecordEventFeedItem; feed: FeedActions }) {
  const Icon = RECORD_ICON[item.category] ?? FileText;
  const when = item.upcoming ? item.when : shortDate(item.when);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${when}`}
      onPress={() => feed.onOpenRecord(item)}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
    >
      <View style={styles.recordIcon}>
        <Icon size={17} color={Colors.teal700} />
      </View>
      <View style={styles.rowBody}>
        <Text style={Fonts.h3} numberOfLines={2}>{item.title}</Text>
        {item.detail ? <Text style={Fonts.small} numberOfLines={2}>{item.detail}</Text> : null}
      </View>
      <Text style={styles.when}>{when}</Text>
    </Pressable>
  );
});

// One renderer for each kind on the allowlist, and the type insists on exactly
// that: add a kind to the list and this stops compiling until it is drawn.
type Renderers = { [K in HomeFeedType]: (item: Extract<HomeFeedItem, { type: K }>, feed: FeedActions) => React.ReactNode };
const RENDERERS: Renderers = {
  status: (item, feed) => <StatusRow key={item.id} item={item} feed={feed} />,
  care_task: (item, feed) => <CareTaskRow key={item.id} item={item} feed={feed} />,
  // Reserved for the nudge rules. Nothing produces one yet.
  nudge: () => null,
  record_event: (item, feed) => <RecordEventRow key={item.id} item={item} feed={feed} />,
};

function draw(item: HomeFeedItem, feed: FeedActions): React.ReactNode {
  return (RENDERERS[item.type] as (item: HomeFeedItem, feed: FeedActions) => React.ReactNode)(item, feed);
}

/** Rows in one card, with a hairline between them. */
function Rows({ children }: { children: React.ReactNode[] }) {
  return (
    <Card style={styles.rows}>
      {children.map((child, index) => (
        <View key={index} style={index > 0 ? styles.divided : undefined}>{child}</View>
      ))}
    </Card>
  );
}

function Notice({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <Card style={styles.notice}>
      <Text style={[Fonts.bodySoft, { flex: 1 }]}>{text}</Text>
      {onRetry ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`${text} Try again`} onPress={onRetry} hitSlop={8}>
          <Text style={styles.retry}>Try again</Text>
        </Pressable>
      ) : null}
    </Card>
  );
}

export const HomeFeed = memo(function HomeFeed(props: HomeFeedProps) {
  const { items, petName, onManageSchedules, tasksFailed, onRetryTasks, recordLoading, recordFailed, onRetryRecord } = props;
  const admitted = admitHomeFeedItems(items, refused => {
    if (__DEV__) console.error(new HomeFeedRejection(refused).message);
  });
  const of = <K extends HomeFeedType>(type: K) => admitted.filter((item): item is Extract<HomeFeedItem, { type: K }> => item.type === type);
  const tasks = of("care_task");
  const records = of("record_event");

  return (
    <View testID="home-feed" style={styles.feed}>
      {of("status").map(item => draw(item, props))}
      {of("nudge").map(item => draw(item, props))}

      <View style={styles.group}>
        <SectionTitle title="Today’s care" action={onManageSchedules ? "Schedules" : undefined} onAction={onManageSchedules} />
        {tasksFailed ? <Notice text="Couldn’t load scheduled tasks." onRetry={onRetryTasks} /> : null}
        {tasks.length > 0 ? <Rows>{tasks.map(item => draw(item, props))}</Rows>
          : tasksFailed ? null : <Notice text="Set a schedule for meals or medications." />}
      </View>

      <View style={styles.group}>
        <SectionTitle title={`From ${petName}’s record`} />
        {recordFailed ? <Notice text={`Couldn’t load ${petName}’s record.`} onRetry={onRetryRecord} />
          : records.length > 0 ? <Rows>{records.map(item => draw(item, props))}</Rows>
          : recordLoading ? <Notice text={`Reading ${petName}’s record…`} />
          : <Notice text={`Nothing in ${petName}’s record yet.`} />}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  feed: { gap: Space.lg, paddingHorizontal: Space.md },
  group: { gap: 0 },
  status: {
    flexDirection: "row", alignItems: "center", gap: Space.sm, backgroundColor: Colors.surface,
    borderRadius: Radius.md, paddingVertical: Space.md, paddingRight: Space.sm, ...cardShadow,
  },
  tone: { width: 5, alignSelf: "stretch", borderRadius: 3, marginLeft: Space.sm },
  statusBody: { flex: 1, gap: 4, paddingLeft: Space.xs },
  statusLead: { ...Fonts.h3, fontSize: 17, lineHeight: 23 },
  statusNext: { ...Fonts.bodySoft, lineHeight: 21 },
  statusPending: { ...Fonts.bodySoft, fontStyle: "italic" },
  rows: { gap: 0, paddingVertical: Space.xs },
  divided: { borderTopWidth: 1, borderTopColor: Colors.hairline },
  row: { flexDirection: "row", alignItems: "center", gap: Space.sm, paddingVertical: 11 },
  rowBody: { flex: 1, gap: 1 },
  check: {
    width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: Colors.hairline,
    alignItems: "center", justifyContent: "center",
  },
  checkDone: { backgroundColor: Colors.teal600, borderColor: Colors.teal600 },
  struck: { textDecorationLine: "line-through", color: Colors.inkFaint },
  recordIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.cream2, alignItems: "center", justifyContent: "center" },
  when: { ...Fonts.small, color: Colors.teal700 },
  notice: { flexDirection: "row", alignItems: "center", gap: Space.sm },
  retry: { ...Fonts.small, color: Colors.teal800 },
  problem: { ...Fonts.small, color: Colors.red600, paddingBottom: Space.xs },
});
