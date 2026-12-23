import { WeeklyFocus } from "@/components/home/WeeklyFocus";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { Bell, LayoutGrid, Plus, Settings } from "lucide-react-native";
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
import { usePets } from "@/providers/PetProvider";
import { UrgentNotice } from "@/components/UrgentNotice";
import { currentWarnings } from "@/lib/safetySignals";
import { useTriage } from "@/lib/triage/store";
import { careScheduleService, localDateLabel, occurrenceRange, scheduleKey } from "@/services/careScheduleService";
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
    routineScope, selectedPet, pets, careItems, toggleCareItem, trends, timeline, upcoming, onboarded, isLoading, todayIso,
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
  const sessionRed = useTriage(s => s.outcomePetId === petId && s.outcome?.urgency === "red");
  const checksSince = useMemo(() => {
    const since = new Date(`${todayIso}T00:00:00`);
    since.setDate(since.getDate() - OPEN_WATCH_DAYS);
    return since.toISOString();
  }, [todayIso]);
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
        .map(check => ({ id: check.id, label: check.label ?? "Symptom check", urgency: check.urgency as UrgencyKey, date: localDateLabel(new Date(check.createdAt)) }));
    const tasksKnown = !remote || occurrences.isSuccess;
    const tasks = careTaskItems(careItems, remote ? occurrences.data ?? null : [], now);
    const status = composeStatusLine({
      petName: selectedPet.name,
      today: todayIso,
      score: readScore(score, { loading: timelineLoading, failed: timelineFailed }),
      history: [],
      watch,
      tasks: tasksKnown ? taskProgress(tasks) : null,
    });
    return buildHomeFeed({ status, tasks, records: timelineFailed ? [] : recordEventItems(upcoming, timeline) });
  }, [selectedPet, timeline, trends, todayIso, remote, checks.isSuccess, checks.data, occurrences.isSuccess, occurrences.data,
    careItems, now, timelineLoading, timelineFailed, upcoming]);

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
          <View style={styles.topGroup}>
            <Pressable
              onPress={() => router.push("/tools")}
              accessibilityRole="button"
              accessibilityLabel="All tools"
              style={({ pressed }) => [styles.topButton, pressed && { opacity: 0.85 }]}
            >
              <LayoutGrid size={18} color={Colors.teal800} />
              <Text style={styles.topLabel}>Tools</Text>
            </Pressable>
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
            >
              <Plus size={18} color="#fff" />
              <Text style={styles.logLabel}>Log</Text>
            </Pressable>
          </View>
          <View style={[styles.topGroup, { marginLeft: "auto" }]}>
            <Pressable
              onPress={() => router.push("/reminders")}
              accessibilityRole="button"
              accessibilityLabel="Reminders"
              style={({ pressed }) => [styles.topButton, pressed && { opacity: 0.85 }]}
            >
              <Bell size={22} color={Colors.teal800} />
            </Pressable>
            <Pressable
              onPress={() => router.push("/settings")}
              accessibilityRole="button"
              accessibilityLabel="Settings"
              style={({ pressed }) => [styles.topButton, pressed && { opacity: 0.85 }]}
            >
              <Settings size={18} color={Colors.teal800} />
              <Text style={styles.topLabel}>Settings</Text>
            </Pressable>
          </View>
        </View>

        <PetCarousel onAddPet={() => router.push("/add-pet")} />

        <View style={{paddingHorizontal:Space.md}}><UrgentNotice label={currentWarnings(timeline,todayIso)[0]?.label ?? (sessionRed || checks.data?.some(c=>c.urgency==="red") ? "Recent emergency check for " + petName : undefined)} /></View>
        <HomeShortcuts onOpen={route => router.push(route)} />
        <WeeklyFocus key={routineScope} />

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
  top: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: Space.xs, paddingHorizontal: Space.md },
  topGroup: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", maxWidth: "100%", gap: Space.xs },
  topButton: {
    minWidth: 44, minHeight: 44, borderRadius: Radius.pill, backgroundColor: Colors.surface,
    flexDirection: "row", gap: 4, paddingHorizontal: 9, paddingVertical: Space.xs,
    alignItems: "center", justifyContent: "center", ...cardShadow,
  },
  topLabel: { ...Fonts.small, color: Colors.teal800 },
  logButton: { backgroundColor: Colors.coral500 },
  logLabel: { ...Fonts.small, color: "#fff", fontWeight: "800" },
});
