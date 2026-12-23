import { FormScrollView } from "@/components/FormScrollView";
import { CareObservation } from "@/components/CareObservation";
import { RetryChecks } from "@/components/CheckSync";
import { useCareWarning } from "@/hooks/useCareWarning";
import { UrgentNotice } from "@/components/UrgentNotice";
import { Stack, useRouter } from "expo-router";
import {
  Camera,
  Check,
  ChevronLeft,
  FileText,
  Minus,
  Phone,
  ShieldAlert,
  Stethoscope,
  X,
} from "lucide-react-native";
import React, { useEffect, useMemo, useRef } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { EmergencyContacts } from "@/components/EmergencyContacts";
import { VetSources } from "@/components/VetSources";
import { IntegrativePlanView } from "@/components/IntegrativePlan";
import { NoPetSelected } from "@/components/NoPetSelected";
import { Card, Disclaimer, PrimaryButton } from "@/components/ui";
import Colors, { Fonts, Radius, Space, Urgency, softShadow } from "@/constants/colors";
import { TRIAGE_TO_SYSTEM } from "@/lib/integrative/catalog";
import { buildPlan } from "@/lib/integrative/engine";
import { useTriage } from "@/lib/triage/store";
import { triageReferences } from "@/lib/triage/sources";
import { EMERGENCY_VET_SEARCH_URL } from "@/lib/toxins/contacts";
import { usePets } from "@/providers/PetProvider";
import { integrativeService } from "@/services";

export default function TriageResultScreen() {
  const care = useCareWarning();
  const petId = useTriage(s=>s.outcomePetId);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { selectedPet, mode } = usePets();

  const saveFailed=useTriage(s=>s.saveFailed);
  const savingCheck=useTriage(s=>s.saving);
  const scanContext=useTriage(s=>s.photoContext);
  const outcome = useTriage((s) => s.outcome);
  const concernLabel = useTriage((s) => s.concernLabel) ?? "your concern";
  const tModule = useTriage((s) => s.module);

  const savedPlanRef = useRef<boolean>(false);

  // Generate the integrative support plan from the triage outcome. Red flags /
  // emergency urgency cause the engine to suppress all natural recommendations.
  const plan = useMemo(() => {
    const system = tModule && TRIAGE_TO_SYSTEM[tModule.id];
    if (!outcome || !selectedPet || selectedPet.id!==petId || !tModule || !system || care.alert || outcome.urgency==="red") return null;
    return buildPlan({
      system,
      concernId:tModule.id,
      urgency: outcome.urgency,
      redFlags: outcome.redFlags,
      pet: {
        name: selectedPet.name,
        species: selectedPet.species,
        ageYears: selectedPet.ageYears,
        conditions: selectedPet.conditions,
        allergies: selectedPet.allergies,
        medications:care.medications,
        historyUnavailable:care.unavailable,
      },
      concernLabel,
    });
  }, [outcome, tModule, selectedPet, concernLabel, petId,care.alert,care.medications,care.unavailable]);

  // Guard against landing here without a computed result.
  useEffect(() => {
    if (!outcome || (selectedPet && selectedPet.id!==petId)) router.replace("/(tabs)/ask");
  }, [outcome, router, selectedPet, petId]);

  // Persist the generated plan (best-effort; no-op in local mode).
  useEffect(() => {
    if (!plan || care.unavailable || mode !== "remote" || savedPlanRef.current || !selectedPet) return;
    savedPlanRef.current = true;
    integrativeService.savePlan(selectedPet.id, { plan }).catch((e) => console.warn("[petwell] plan save failed:", e));
  }, [plan, mode, selectedPet, care.unavailable]);

  if (!selectedPet) return <NoPetSelected />;
  if (!outcome || selectedPet.id!==petId) return null;
  const emergency=outcome.urgency==="red" || !!care.alert;

  const u = Urgency[emergency?"red":outcome.urgency];
  const needsVet = outcome.urgency !== "green";
  const escalated = outcome.urgency === "orange" || outcome.urgency === "red";
  const toxinExposure = outcome.redFlags.some((f) => /toxin|poison/i.test(f));

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.topbar}>
        <Pressable
          onPress={() => router.back()}
          style={styles.backBtn}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ChevronLeft size={24} color={Colors.ink} />
        </Pressable>
        <Text style={Fonts.h3}>Triage result</Text>
        <Pressable
          onPress={() => router.replace("/(tabs)/ask")}
          style={styles.backBtn}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Close"
        >
          <X size={22} color={Colors.ink} />
        </Pressable>
      </View>

      <FormScrollView
        contentContainerStyle={{ padding: Space.md, paddingBottom: 50 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Urgency hero */}
        <View style={[styles.hero, { backgroundColor: u.bg }]}>
          <Text style={styles.heroLabel}>URGENCY</Text>
          <Text style={[styles.heroBig, { color: u.color }]}>{u.label}</Text>
          <Text style={styles.heroSub}>
            For {selectedPet.name} · {concernLabel.toLowerCase()}
          </Text>
        </View>

        <UrgentNotice label={outcome.urgency==="red"?"Contact an emergency vet now":care.alert}/>
        {!emergency && outcome.urgency==="orange" && <Text accessibilityRole="alert" style={Fonts.h3}>Call your vet now for a same-day assessment.</Text>}
        {savingCheck && <Text style={Fonts.bodySoft}>Saving check…</Text>}
        {saveFailed && <><Text accessibilityRole="alert" style={Fonts.body}>The complete check could not be saved. We’ll retry automatically. Keep a copy for your vet.</Text><RetryChecks petId={selectedPet.id} /></>}
        {!!scanContext && <Card style={{gap:6}}><Text style={Fonts.h3}>Your scan notes</Text><Text style={Fonts.body}>{scanContext}</Text></Card>}
        {/* Red flags present */}
        {outcome.redFlags.length > 0 ? (
          <View style={styles.redCard}>
            <View style={styles.redHead}>
              <ShieldAlert size={18} color={Colors.red600} />
              <Text style={styles.redTitle}>Red flags noted</Text>
            </View>
            {outcome.redFlags.map((f) => (
              <View key={f} style={styles.redRow}>
                <View style={styles.redDot} />
                <Text style={styles.redText}>{f}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {/* Possible poisoning — surface poison-control hotlines + the toxin lookup */}
        {toxinExposure ? (
          <View style={styles.poisonCard}>
            <View style={styles.redHead}>
              <ShieldAlert size={18} color={Colors.coral600} />
              <Text style={[styles.redTitle, { color: Colors.coral600 }]}>Possible poisoning — act now</Text>
            </View>
            <EmergencyContacts />
            <Pressable
              style={({ pressed }) => [styles.lookupRow, pressed && { opacity: 0.7 }]}
              onPress={() => router.push("/toxins")}
              accessibilityRole="button"
              accessibilityLabel="Look up what your pet ate or touched"
            >
              <Text style={styles.lookupText}>Look up what they ate or touched →</Text>
            </Pressable>
          </View>
        ) : null}

        {!emergency && <>
        {outcome.causes.length ? <>
        <Text style={styles.sectionTitle}>What to discuss with your vet</Text>
        <Text style={styles.sectionHint}>These are unranked possibilities based on your observations and pet history. The clues below explain why each came up. They cannot confirm a diagnosis.</Text>
        <Card style={{ gap: 0, marginTop: 8 }}>
          {outcome.causes.map((c, i) => (
            <View key={c.name}>
              {i > 0 ? <View style={styles.divider} /> : null}
              <View style={styles.causeRow}>
                <View style={{ flex: 1 }}>
                  <Text style={Fonts.h3}>{c.name}</Text>
                  {!!c.basis && <Text style={[Fonts.small, { marginTop: 2, lineHeight: 18 }]}>Based on · {c.basis}</Text>}
                  {(!c.basis || !c.note.includes(c.basis)) && <Text style={Fonts.small}>{c.note}</Text>}
                </View>
              </View>
            </View>
          ))}
        </Card>

        </> : <Text style={styles.sectionHint}>There is too little information to separate possible causes. Ask your vet about the next step.</Text>}
        {/* What supports this */}
        {outcome.supports.length > 0 ? (
          <Card style={styles.colCard}>
            <Text style={styles.colTitle}>What supports this</Text>
            {outcome.supports.map((s) => (
              <View key={s} style={styles.bulletRow}>
                <View style={styles.checkMini}>
                  <Check size={11} color="#fff" strokeWidth={3} />
                </View>
                <Text style={styles.bulletText}>{s}</Text>
              </View>
            ))}
          </Card>
        ) : null}

        {/* What would change urgency */}
        <Card style={[styles.colCard, styles.warnCard]}>
          <Text style={[styles.colTitle, { color: Colors.amber600 }]}>What would change the urgency</Text>
          {outcome.changesUrgency.map((s) => (
            <View key={s} style={styles.bulletRow}>
              <View style={styles.warnDot}>
                <Minus size={11} color={Colors.amber600} strokeWidth={3} />
              </View>
              <Text style={styles.bulletText}>{s}</Text>
            </View>
          ))}
        </Card>

        </>}
        {(!emergency || outcome.urgency==="red") && <>
        {/* What to do now */}
        <Text style={styles.sectionTitle}>What to do now</Text>
        <Card style={{ gap: 14, marginTop: 8 }}>
          {outcome.steps.map((s, i) => (
            <View key={i} style={styles.stepRow}>
              <View style={styles.stepNum}>
                <Text style={styles.stepNumText}>{i + 1}</Text>
              </View>
              <Text style={styles.stepText}>{s}</Text>
            </View>
          ))}
        </Card>

        </>}
        {/* Integrative support plan */}
        {plan ? (
          <IntegrativePlanView plan={plan} />
        ) : null}

        {/* Save actions */}
        <View style={styles.actions}>
          <PrimaryButton
            label="Prepare for vet visit"
            icon={<FileText size={18} color={Colors.teal800} />}
            variant="outline"
            onPress={() => router.push({ pathname: "/vet-report", params: { prepare: "1" } })}
            style={{ flex: 1 }}
          />
        </View>

        {/* Veterinary follow-up */}
        {needsVet ? (
          <View style={styles.escalate}>
            <View style={styles.escalateHead}>
              <Stethoscope size={18} color={Colors.teal800} />
              <Text style={styles.escalateTitle}>
                {escalated ? "We recommend prompt vet care" : "Talk to a licensed vet"}
              </Text>
            </View>
            <Text style={styles.escalateBody}>
              Contact your veterinarian and tell them what you observed. You can bring your logs and photos to the visit.
            </Text>
            <View style={styles.escalateBtns}>
              <PrimaryButton
                label="Send report"
                icon={<FileText size={18} color={Colors.teal800} />}
                variant="outline"
                onPress={() => router.push("/vet-report")}
                style={{ flex: 1 }}
              />
            </View>
            {escalated && !emergency ? (
              <Pressable
                style={({ pressed }) => [styles.emergencyRow, pressed && { opacity: 0.7 }]}
                accessibilityRole="link"
                onPress={() => void Linking.openURL(EMERGENCY_VET_SEARCH_URL).catch(() => {})}
              >
                <Phone size={16} color={Colors.red600} />
                <Text style={styles.emergencyText}>Find an emergency vet</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {!emergency && <View style={{marginTop:Space.md,gap:12}}>
          <CareObservation key={petId} title={"Triage: "+(plan?.conditionTitle ?? concernLabel)+" — "+u.label} track={plan?.whatToTrack.join(" · ") ?? "Note changes since the last check."} urgency={outcome.urgency} allowReminder={!care.unavailable && !outcome.redFlags.length}/>
          {!escalated && <NextChip label="Log a photo" icon={<Camera size={16} color={Colors.teal700} />} onPress={() => router.push("/scan")} />}
        </View>}
        <View style={{ marginTop: Space.lg }}>
          <VetSources citations={triageReferences(outcome.urgency, concernLabel, selectedPet.species)} />
        </View>

        <View style={{ marginTop: Space.lg }}>
          <Disclaimer />
        </View>
      </FormScrollView>
    </View>
  );
}

function NextChip({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: React.ReactNode;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.chip, pressed && { opacity: 0.8 }]}>
      {icon}
      <Text style={styles.chipText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.cream },
  topbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Space.md,
    paddingVertical: Space.sm,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.surface,
    alignItems: "center",
    justifyContent: "center",
    ...softShadow,
  },
  hero: { borderRadius: Radius.lg, padding: Space.lg, alignItems: "center", gap: 4 },
  heroLabel: { ...Fonts.tiny, letterSpacing: 1 },
  heroBig: { fontSize: 28, fontWeight: "800", letterSpacing: -0.5 },
  heroSub: { ...Fonts.bodySoft, marginTop: 2 },
  redCard: {
    marginTop: Space.md,
    backgroundColor: Colors.red100,
    borderRadius: Radius.lg,
    padding: Space.md,
    gap: 8,
  },
  redHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  redTitle: { ...Fonts.h3, color: Colors.red600 },
  poisonCard: {
    marginTop: Space.md,
    backgroundColor: Colors.coral100,
    borderRadius: Radius.lg,
    padding: Space.md,
    gap: 12,
  },
  lookupRow: { alignItems: "center", paddingVertical: 2 },
  lookupText: { ...Fonts.small, color: Colors.coral600, fontWeight: "800" },
  redRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  redDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Colors.red600, marginTop: 7 },
  redText: { ...Fonts.body, flex: 1, lineHeight: 20, color: Colors.ink, fontWeight: "600" },
  sectionTitle: { ...Fonts.h2, marginTop: Space.lg },
  sectionHint: { ...Fonts.small, marginTop: 2 },
  divider: { height: 1, backgroundColor: Colors.hairline },
  causeRow: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 12 },
  rankCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Colors.teal800,
    alignItems: "center",
    justifyContent: "center",
  },
  rankText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  colCard: { gap: 10, marginTop: Space.md },
  colTitle: { ...Fonts.h3, fontSize: 14.5, color: Colors.green600 },
  warnCard: { backgroundColor: Colors.amber100 },
  bulletRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  checkMini: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Colors.green600,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  warnDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Colors.amber100,
    borderWidth: 1.5,
    borderColor: Colors.amber500,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  bulletText: { ...Fonts.body, flex: 1, lineHeight: 20, color: Colors.inkSoft },
  stepRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  stepNum: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: Colors.teal50,
    alignItems: "center",
    justifyContent: "center",
  },
  stepNumText: { color: Colors.teal700, fontWeight: "800", fontSize: 13 },
  stepText: { ...Fonts.body, flex: 1, lineHeight: 21 },
  actions: { flexDirection: "row", gap: 10, marginTop: Space.lg },
  escalate: {
    backgroundColor: Colors.teal50,
    borderRadius: Radius.lg,
    padding: Space.md,
    marginTop: Space.lg,
    borderWidth: 1,
    borderColor: Colors.teal100,
    gap: 12,
  },
  escalateHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  escalateTitle: { ...Fonts.h3, color: Colors.teal900, flex: 1 },
  escalateBody: { ...Fonts.bodySoft, lineHeight: 20 },
  escalateBtns: { flexDirection: "row", gap: 10 },
  emergencyRow: { flexDirection: "row", alignItems: "center", gap: 8, justifyContent: "center", marginTop: 2 },
  emergencyText: { ...Fonts.small, color: Colors.red600, fontWeight: "700" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 10 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: Colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: Radius.pill,
    ...softShadow,
  },
  chipText: { ...Fonts.small, color: Colors.ink },
});
