import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { Bell, LayoutGrid, Plus } from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { NoPetSelected } from "@/components/NoPetSelected";
import { HomeFeed } from "@/components/home/HomeFeed";
import { HomeShortcuts } from "@/components/home/HomeShortcuts";
import { PetCarousel } from "@/components/home/PetCarousel";
import Colors, { Fonts, Radius, Space, cardShadow, type UrgencyKey } from "@/constants/colors";
import { computeHealthScore } from "@/lib/health/score";
import { buildHomeFeed, careTaskItems, recordEventItems, taskProgress, type RecordEventFeedItem, type ScheduleOccurrence } from "@/lib/home/feed";
import { OPEN_WATCH_DAYS, composeStatusLine, readScore, watchItemsFromTimeline, type WatchItem } from "@/lib/home/statusLine";
import { addCalendarDays, localDateOfInstant, startOfLocalDay } from "@/lib/localDate";
import { usePets } from "@/providers/PetProvider";
import { integrativeService } from "@/services";
import { careScheduleService, occurrenceRange, scheduleKey } from "@/services/careScheduleService";
import { scheduleWeeklyDigest } from "@/services/notificationsService";
import { recallAlertService } from "@/services/recallAlertService";
import { triageService } from "@/services/triageService";

/**
 * Home. The pet is the interface: the pets across the top, three shortcuts,
 * then one feed that opens with the status line.
 *
 * Everything under the shortcuts is a feed item of one of four kinds (see
 * lib/home/feed). This screen shows the state of an animal. It carries no
 * promotions and no announcements, and tests/homeFeed.test.ts fails if a
 * component that is not on its list is drawn here.
 */

const URGENCIES: readonly string[] = ["green", "amber", "orange", "red"];

/** The clock, refreshed each minute, so a task becomes tappable when it falls due. */
function useMinute(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export default function TodayScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();
  const {
    selectedPet, pets, careItems, toggleCareItem, trends, timeline, upcoming, onboarded, isLoading, todayIso,
    timelineFailed, timelineLoading, retryTimeline, mode,
  } = usePets();
  const now = useMinute();
  const remote = mode === "remote";
  const petId = selectedPet?.id ?? "";
  const petName = selectedPet?.name ?? "";

  useEffect(() => {
    if (!isLoading && !onboarded) router.replace("/onboarding");
  }, [isLoading, onboarded, router]);

  // Keep the Sunday weekly-digest check-in scheduled (no-op without permission).
  useEffect(() => {
    if (selectedPet) scheduleWeeklyDigest(selectedPet.name).catch(() => {});
    // Best-effort daily sweep: notify if an FDA recall matches a fed brand.
    const names = new Map(pets.map((p) => [p.id, p.name]));
    if (names.size) recallAlertService.checkAndNotify(names).catch(() => {});
  }, [selectedPet, pets]);

  // The three things the status line reads beyond the timeline. Each uses the
  // key its own screen uses, so nothing is fetched twice.
  const [dayStart, dayEnd] = occurrenceRange(1);
  const dayKey = dayStart.toISOString();
  const occurrences = useQuery({
    queryKey: [...scheduleKey(petId), "occurrences", dayKey, 1],
    queryFn: () => careScheduleService.occurrences(petId, dayStart, dayEnd),
    enabled: remote && !!petId,
    refetchInterval: 20_000,
  });
  const history = useQuery({
    queryKey: ["health-score-history", petId],
    queryFn: () => integrativeService.healthScoreHistory(petId),
    enabled: remote && !!petId,
  });
  // From the start of the day, here, that is as far back as a check stays open.
  const checksSince = useMemo(
    () => (startOfLocalDay(addCalendarDays(todayIso, -OPEN_WATCH_DAYS) ?? todayIso) ?? new Date()).toISOString(),
    [todayIso]);
  const checks = useQuery({
    queryKey: ["symptom-checks", petId, checksSince],
    queryFn: () => triageService.recentChecks(petId, checksSince),
    enabled: remote && !!petId,
  });

  const feed = useMemo(() => {
    if (!selectedPet) return [];
    const score = computeHealthScore(selectedPet, timeline, trends, todayIso);
    // With a backend, the checks themselves; without one, the checks kept on
    // the timeline. Null means "could not be read", which the line leaves out.
    const watch: WatchItem[] | null = !remote ? watchItemsFromTimeline(timeline)
      : !checks.isSuccess ? null
      : checks.data
        .filter(check => URGENCIES.includes(check.urgency))
        // The date it was here when the check was made, which is the date the owner remembers.
        .flatMap(check => {
          const date = localDateOfInstant(check.createdAt);
          return date ? [{ id: check.id, label: check.label ?? "Symptom check", urgency: check.urgency as UrgencyKey, date }] : [];
        });
    const tasksKnown = !remote || occurrences.isSuccess;
    const tasks = careTaskItems(careItems, remote ? occurrences.data ?? null : [], now);
    const status = composeStatusLine({
      petName: selectedPet.name,
      today: todayIso,
      score: readScore(score, { loading: timelineLoading, failed: timelineFailed }),
      history: (history.data ?? []).map(saved => ({
        date: saved.generated_at, overall: saved.overall,
        confidence: saved.confidence === "medium" || saved.confidence === "high" || saved.confidence === "low" ? saved.confidence : null,
      })),
      watch,
      tasks: tasksKnown ? taskProgress(tasks) : null,
    });
    return buildHomeFeed({ status, tasks, records: timelineFailed ? [] : recordEventItems(upcoming, timeline) });
  }, [selectedPet, timeline, trends, todayIso, remote, checks.isSuccess, checks.data, occurrences.isSuccess, occurrences.data,
    careItems, now, timelineLoading, timelineFailed, history.data, upcoming]);

  const onToggleChecklist = useCallback((id: string) => {
    if (!petId) return;
    if (Platform.OS !== "web") void Haptics.selectionAsync();
    toggleCareItem(petId, id);
  }, [petId, toggleCareItem]);

  const onCompleteScheduled = useCallback(async (occurrence: ScheduleOccurrence) => {
    await careScheduleService.complete(occurrence);
    await queryClient.invalidateQueries({ queryKey: scheduleKey(petId) });
  }, [petId, queryClient]);

  const onOpenRecord = useCallback((item: RecordEventFeedItem) => {
    router.push(item.upcoming ? "/records" : "/timeline");
  }, [router]);

  if (!selectedPet) return <NoPetSelected />;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 110, gap: Space.lg }} showsVerticalScrollIndicator={false}>
        <View style={styles.top}>
          <Pressable
            onPress={() => router.push("/tools")}
            accessibilityRole="button"
            accessibilityLabel="All tools"
            style={({ pressed }) => [styles.topButton, styles.toolsButton, pressed && { opacity: 0.85 }]}
            hitSlop={8}
          >
            <LayoutGrid size={20} color={Colors.teal800} />
            <Text style={styles.toolsLabel}>Tools</Text>
          </Pressable>
          <View style={styles.topRight}>
            {/* Logging sits here, not in a floating button: on a small phone a
                floating button lands on top of the status line. */}
            <Pressable
              onPress={() => {
                if (Platform.OS !== "web") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                router.push("/log");
              }}
              accessibilityRole="button"
              accessibilityLabel={`Log something for ${petName}`}
              style={({ pressed }) => [styles.topButton, styles.logButton, pressed && { opacity: 0.85 }]}
              hitSlop={8}
            >
              <Plus size={20} color="#fff" />
              <Text style={styles.logLabel}>Log</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push("/reminders")}
              accessibilityRole="button"
              accessibilityLabel="Reminders"
              style={({ pressed }) => [styles.topButton, pressed && { opacity: 0.85 }]}
              hitSlop={8}
            >
              <Bell size={22} color={Colors.teal800} />
            </Pressable>
          </View>
        </View>

        <PetCarousel onAddPet={() => router.push("/add-pet")} />

        <HomeShortcuts onOpen={route => router.push(route)} />

        <HomeFeed
          items={feed}
          petName={petName}
          onOpenStatus={() => router.push("/health-score")}
          onToggleChecklist={onToggleChecklist}
          onCompleteScheduled={onCompleteScheduled}
          onOpenRecord={onOpenRecord}
          onManageSchedules={remote ? () => router.push("/care-schedules") : undefined}
          tasksFailed={remote && occurrences.isError}
          onRetryTasks={() => { void occurrences.refetch(); }}
          recordLoading={timelineLoading}
          recordFailed={timelineFailed}
          onRetryRecord={retryTimeline}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.cream },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: Space.md },
  topButton: {
    minWidth: 44, height: 44, borderRadius: 22, backgroundColor: Colors.surface,
    alignItems: "center", justifyContent: "center", ...cardShadow,
  },
  topRight: { flexDirection: "row", alignItems: "center", gap: Space.sm },
  toolsButton: { flexDirection: "row", gap: Space.xs, paddingHorizontal: Space.md, borderRadius: Radius.pill },
  toolsLabel: { ...Fonts.small, color: Colors.teal800 },
  logButton: { flexDirection: "row", gap: Space.xs, paddingHorizontal: Space.md, borderRadius: Radius.pill, backgroundColor: Colors.coral500 },
  logLabel: { ...Fonts.small, color: "#fff", fontWeight: "800" },
});
