import { PhotoQuestions } from "@/components/ai/PhotoQuestions";
import { PHOTO_REVISION, photoDecision, photoWarning, type PhotoScreen } from "@/lib/ai/photoSafety";
import { getUserId } from "@/lib/backend";
import { photoNote, photoReport, retakeTips } from "@/lib/ai/photoReport";
import { stagePhotoContext } from "@/lib/triage/store";
import { CarePause } from "@/components/CarePause";
import { warningSigns } from "@/lib/safetySignals";
import { useSaveAction } from "@/hooks/useSaveAction";
import { FormScrollView } from "@/components/FormScrollView";
import { SaveStatus } from "@/components/SaveStatus";
import { AiPhotoSettingsLink } from "@/components/ai/AiBits";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { AlertTriangle, BookOpen, FileText, Link2, Pencil, Save, Sparkles } from "lucide-react-native";
import React, { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { NoPetSelected } from "@/components/NoPetSelected";
import { Card, Disclaimer, PrimaryButton, UrgencyBand } from "@/components/ui";
import Colors, { Fonts, Radius, Space } from "@/constants/colors";
import { getScanResult } from "@/constants/scans";
import { config } from "@/lib/config";
import type { SymptomObservation } from "@/lib/ai/types";
import { URGENCY_LABEL, type KbUrgency, type SymptomKbEntry } from "@/lib/symptomKb/types";
import { usePets } from "@/providers/PetProvider";
import { scanService } from "@/services";
import { aiService, symptomPhotos } from "@/services/aiService";
import { privacyService } from "@/services/privacyService";
import { symptomKbService } from "@/services/symptomKbService";

function nowLabel(): string {
  const d = new Date();
  let h = d.getHours();
  const m = d.getMinutes();
  const ap = h < 12 ? "a" : "p";
  h = h % 12;
  if (h === 0) h = 12;
  return `${h}:${m.toString().padStart(2, "0")}${ap}`;
}

const TONE_COLOR = {
  good: Colors.green600,
  watch: Colors.amber600,
  bad: Colors.coral600,
} as const;

const TONE_BG = {
  good: Colors.green100,
  watch: Colors.amber100,
  bad: Colors.coral100,
} as const;

const KB_URGENCY_COLOR: Record<KbUrgency, string> = {
  info: Colors.teal700,
  watch: Colors.amber600,
  vet_soon: Colors.coral600,
  emergency: Colors.red600,
};
const KB_URGENCY_BG: Record<KbUrgency, string> = {
  info: Colors.teal50,
  watch: Colors.amber100,
  vet_soon: Colors.coral100,
  emergency: Colors.red100,
};

// Symptom areas the vision model can observe, and the real triage concern each
// hands off to. Scan types without a matching concern fall back to the general check.
const AI_AREAS = ["poop", "skin", "ear", "eye", "teeth"] as const;
type AiArea = (typeof AI_AREAS)[number];
const CONCERN_FOR: Record<string, string> = { poop: "diarrhea", skin: "skin", ear: "ear", eye: "eye", teeth: "teeth" };

export default function ScanResultScreen() {
  const router = useRouter();
  const { type, notes, photo, scanPet } = useLocalSearchParams();
  const { selectedPet } = usePets();
  // A switch of account, pet, image, area or notes invalidates every answer
  // and any in-flight analysis. Never accept safety answers from a deep link.
  const owner = getUserId();
  const key = useMemo(() => JSON.stringify([owner, selectedPet?.id, scanPet, type, photo, notes]),
    [owner, selectedPet?.id, scanPet, type, photo, notes]);
  if ([type, notes, photo, scanPet].some(Array.isArray)) {
    return <PrimaryButton label="Invalid photo link · Start a new scan" onPress={() => router.replace("/scan")} />;
  }
  return <ScanPreview key={key} />;
}

function ScanPreview() {
  const { saving, saveError, runSave } = useSaveAction();
  const correction = useSaveAction();
  const router = useRouter();
  const { type, notes, photo, scanPet } = useLocalSearchParams<{ scanPet?:string; type: string; notes: string; photo?: string }>();
  const { selectedPet, addLog, todayIso, mode } = usePets();
  const result = useMemo(() => getScanResult(type ?? "poop"), [type]);
  const isLabel = type === "food" || type === "treat";
  // Photo "scoring" of symptom pictures is illustrative only. In production
  // (mockScanEnabled = false) we never present fabricated scores/findings — we
  // offer AI *observations* (opt-in) and route to the real adaptive triage.
  const aiArea: AiArea | null = (AI_AREAS as readonly string[]).includes(type ?? "") ? (type as AiArea) : null;
  const mockScan = config.mockScanEnabled && !(aiArea && photo);
  const guidedConcern = CONCERN_FOR[type ?? ""] ?? "other";

  const [correctOpen, setCorrectOpen] = useState<boolean>(false);
  const [correctText, setCorrectText] = useState<string>("");
  const [corrected, setCorrected] = useState<boolean>(false);

  // AI photo observations (opt-in; observations only, never a diagnosis/score).
  const [confirmed,setConfirmed]=useState(false);
  const [urgentRouting,setUrgentRouting] = useState(false);
  const [aiBusy, setAiBusy] = useState<boolean>(false);
  const [aiObs, setAiObs] = useState<SymptomObservation | null>(null);
  const [aiBanner, setAiBanner] = useState<string | null>(null);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [aiNeedsSettings, setAiNeedsSettings] = useState(false);
  const [kbMatches, setKbMatches] = useState<SymptomKbEntry[]>([]);
  const [uploadedPath, setUploadedPath] = useState<string | null>(null);

  const [savedCorrection, setSavedCorrection] = useState("");
  const [answers, setAnswers] = useState<PhotoScreen["answers"]>({});
  const screen = useMemo(() => ({revision: PHOTO_REVISION, answers}), [answers]);
  const decision = photoDecision(screen);
  const ownerNotes = [notes, savedCorrection].filter(Boolean).join("\n");
  const concern = aiArea && (photoWarning(ownerNotes) || warningSigns(ownerNotes)[0] || aiService.assessInput(ownerNotes).banner);
  const stopped = React.useRef(false);
  const running = React.useRef(false);
  React.useEffect(() => {
    stopped.current = false;
    return () => { stopped.current = true; };
  }, []);
  const stopForHelp = () => {
    stopped.current = true;
    setUrgentRouting(true);
  };

  const onAnalyzeAi = useCallback(async () => {
    if (!symptomPhotos.enabled || !selectedPet || !aiArea || !photo) return;
    if (concern || decision === "urgent") { setUrgentRouting(true); return; }
    if (decision !== "answered" || correctOpen || running.current || stopped.current) return;
    running.current = true;
    const owner = getUserId();
    const cancelled = () => stopped.current || owner !== getUserId();
    setAiBusy(true);
    setAiNote(null);
    setAiNeedsSettings(false);
    setKbMatches([]);
    try {
      const availability = await aiService.availability({ needsDocs: true, needsScanStorage: true });
      if (!availability.ok) {
        setAiNote(availability.reason);
        setAiNeedsSettings(!!availability.settingsRequired);
        return;
      }
      if (cancelled()) return;
      const ready = await aiService.checkPhotoAvailability({ petId: selectedPet.id, area: aiArea, screen });
      if (cancelled()) return;
      if (ready.safety?.routing) { setUrgentRouting(true); return; }
      if (!ready.ok || ready.data?.revision !== PHOTO_REVISION || ready.data.preview !== symptomPhotos.preview) {
        setAiNote(ready.disabledReason ?? "Photo reading is unavailable. You can still use the guided check or save your notes.");
        return;
      }
      const path = uploadedPath ?? (await aiService.uploadScanImage(photo));
      if (cancelled()) return;
      if (!path) {
        setAiNote("Couldn't upload the photo — please try again.");
        return;
      }
      setUploadedPath(path);
      const res = await aiService.observeSymptomPhoto({
        imagePath: path,
        area: aiArea,
        petId: selectedPet.id,
        notes: ownerNotes || undefined,
        screen,
      });
      if (cancelled()) return;
      if (res.safety?.routing || res.data?.observedRedFlags?.some(f=>f!=="none")) { setUrgentRouting(true); return; }
      if (res.disabled) {
        setAiNote(res.disabledReason ?? "Turn on AI and document processing in Settings to read photos.");
        return;
      }
      if (!res.ok || !res.data) {
        setAiNote(res.error ?? "Couldn't read this photo — you can still use the guided check.");
        return;
      }
      const checked=photoReport(res.data,aiArea);
      if (checked.observedRedFlags.some(f=>f!=="none")) {setUrgentRouting(true);return;}
      if (res.data.revision !== PHOTO_REVISION || res.data.preview !== symptomPhotos.preview) {
        setAiNote("Photo checks have changed. Please start a new check or contact your vet.");
        return;
      }
      setAiObs(checked as SymptomObservation);
      if(checked.quality!=="clear") return;
      setAiBanner(res.safety?.banner ?? null);
      // Match observed features to the source-backed knowledge base (context only).
      const kb = await symptomKbService.match({
        area: aiArea,
        species: selectedPet.species === "cat" ? "cat" : "dog",
        observations: checked.observations,
        summary: checked.summary,
      });
      if (cancelled()) return;
      setKbMatches(kb.filter(k=>k.reviewStatus==="vet_reviewed"));
    } catch {
      setAiNote("Couldn’t process this photo. You can still use the guided check.");
    } finally {
      running.current = false;
      setAiBusy(false);
    }
  }, [selectedPet, aiArea, photo, ownerNotes, concern, decision, correctOpen, screen, uploadedPath]);

  const scanText = [notes?.trim(), savedCorrection && "Owner correction · " + savedCorrection,
    !savedCorrection && confirmed && aiObs && aiArea && photoNote(aiArea, aiObs.observations)]
    .filter(Boolean).join("\n");
  const goGuided = () => {
    if (!selectedPet) return;
    const source = scanText ? stagePhotoContext(selectedPet.id, guidedConcern, scanText) : undefined;
    router.push({ pathname: "/ask-flow", params: { concern: guidedConcern, source } });
  };

  const { runSave: runCorrection } = correction;
  const saveCorrection = useCallback(() => runCorrection(async () => {
    const note = correctText.trim();
    if (!note) {
      setCorrectOpen(false);
      return;
    }
    if (aiArea && (photoWarning(note) || warningSigns(note).length || aiService.assessInput(note).routing)) {
      setUrgentRouting(true);
      return;
    }
    if (mode === "remote") {
      await scanService.saveCorrection({ scanType: type ?? "scan", note });
    }
    setSavedCorrection(note);
    setConfirmed(false);
    setCorrected(true);
    setCorrectOpen(false);
  }), [correctText, mode, type, runCorrection, aiArea]);

  const saveToTimeline = useCallback(() => runSave(async () => {
    if (!selectedPet) return;
    // Attach the photo: reuse the AI-upload if it happened, else upload now in
    // remote mode; in local mode keep the device URI so the thumbnail still shows.
    const allowPhoto = mode !== "remote" || !photo || (await privacyService.getPrefs()).store_photos;
    let imagePath = allowPhoto ? uploadedPath ?? undefined : undefined;
    if (allowPhoto && !imagePath && photo) {
      if (mode === "remote") {
        const path = await aiService.uploadScanImage(photo);
        if (!path) throw new Error("Photo upload failed");
        setUploadedPath(path);
        imagePath = path;
      } else imagePath = photo;
    }
    await addLog(selectedPet.id, {
      imagePath,
      id: `scan-${Date.now()}`,
      petId: selectedPet.id,
      date: todayIso,
      time: nowLabel(),
      category: "scan",
      title: mockScan ? `${result.title} saved` : imagePath ? (aiArea ? "Photo · " + aiArea : "Photo saved to timeline") : "Scan notes saved",
      detail: mockScan && result.score
        ? `${result.scoreLabel}: ${result.score}`
        : scanText || undefined,
      value: undefined,
      urgency: mockScan ? result.urgency : aiBanner ? "red" : undefined,
    });
    // The confirmed timeline entry is the saved observation. Do not write the
    // preview's illustrative scores into a real user's scan records.
    router.replace("/(tabs)/timeline");
  }), [runSave, addLog, selectedPet, todayIso, result, mode, router, mockScan, scanText, aiArea, aiBanner, uploadedPath, photo]);

  if (!selectedPet) return <NoPetSelected />;
  if(scanPet && scanPet!==selectedPet.id) return <PrimaryButton label="Pet changed · start a new scan" onPress={()=>router.replace("/scan")}/>;
  const flag = warningSigns([notes, savedCorrection, aiObs?.summary, ...((aiObs?.observations ?? []).map(o => o.feature + " " + o.value))].join(". "))[0];
  if (concern) return <CarePause label={concern}/>;
  if (decision === "urgent") return <CarePause label="Contact an emergency vet now. Don’t wait for a photo check." />;
  if (urgentRouting || flag || kbMatches.some(k => k.urgency === "emergency")) return <CarePause label={flag || "Possible emergency sign in this check"} />;

  if (photo && aiArea && decision === "incomplete") {
    return <PhotoQuestions pet={selectedPet.name} answers={answers}
      answer={(id, value) => setAnswers(previous => ({...previous, [id]: value}))} />;
  }

  return (
    <FormScrollView
      style={styles.container}
      contentContainerStyle={{ padding: Space.md, paddingBottom: 50 }}
      showsVerticalScrollIndicator={false}
    >
      <Stack.Screen options={{ headerShown: false }} />

      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={Fonts.tiny}>{mockScan ? "ANALYSIS COMPLETE" : "SCAN PREVIEW"}</Text>
          <Text style={styles.title}>{result.title}</Text>
          <Text style={Fonts.bodySoft}>For {selectedPet.name}</Text>
        </View>
        {mockScan && result.score ? (
          <View style={styles.scoreBadge}>
            <Text style={styles.scoreValue}>{result.score}</Text>
            <Text style={styles.scoreLabel}>{result.scoreLabel}</Text>
          </View>
        ) : null}
      </View>

      {!!photo && aiArea && (
        <View style={{ gap: 6, marginTop: Space.sm }}>
          {symptomPhotos.preview && (
            <View testID="private-photo-preview" style={{backgroundColor: Colors.amber100, padding: Space.md, borderRadius: Radius.md, gap: 4}}>
              <Text style={Fonts.h3}>Private TestFlight preview</Text>
              <Text style={Fonts.body}>These AI checks haven’t been reviewed by a veterinarian. Use them only for testing. Don’t base care decisions on the results.</Text>
            </View>
          )}
          <Text style={Fonts.body}>Photos can miss emergencies and misread gum color. If you’re worried, contact an emergency vet now.</Text>
          <Pressable onPress={stopForHelp} accessibilityRole="button" style={{paddingVertical: 12}}>
            <Text style={{...Fonts.body, color: Colors.red600, fontWeight: "700"}}>A warning sign appeared · Get urgent help</Text>
          </Pressable>
        </View>
      )}

      {mockScan ? (
        <>
          <View style={{ marginVertical: Space.md }}>
            <UrgencyBand level={result.urgency} />
          </View>

          {/* Observed fields */}
          <Card style={{ gap: 0 }}>
            {result.fields.map((f, i) => (
              <View key={f.label}>
                {i > 0 ? <View style={styles.divider} /> : null}
                <View style={styles.fieldRow}>
                  <Text style={styles.fieldLabel}>{f.label}</Text>
                  <View style={[styles.fieldPill, { backgroundColor: TONE_BG[f.tone] }]}>
                    <Text style={[styles.fieldValue, { color: TONE_COLOR[f.tone] }]}>{f.value}</Text>
                  </View>
                </View>
              </View>
            ))}
          </Card>

          {/* Observed patterns */}
          <Text style={styles.sectionTitle}>{isLabel ? "Ingredient flags" : "Observed patterns"}</Text>
          <Card style={{ gap: 12, marginTop: 8 }}>
            {result.patterns.map((p, i) => (
              <View key={i} style={styles.bulletRow}>
                <View style={styles.dot} />
                <Text style={styles.bulletText}>{p}</Text>
              </View>
            ))}
          </Card>

          {/* Correlation / recommendation */}
          {result.correlation ? (
            <View style={styles.correlation}>
              <Link2 size={17} color={Colors.teal700} />
              <Text style={styles.correlationText}>{result.correlation}</Text>
            </View>
          ) : null}
        </>
      ) : (
        <View style={{ marginVertical: Space.md, gap: Space.md }}>
          {/* Deterministic red-flag routing — from observed signs or the notes.
              The model observes; the app's rules (not the model) set this. */}
          {aiBanner ? (
            <View style={styles.redFlag}>
              <AlertTriangle size={18} color={Colors.red600} />
              <Text style={styles.redFlagText}>{aiBanner}</Text>
            </View>
          ) : null}

          {aiArea && photo && symptomPhotos.enabled ? (
            aiObs ? (
              <>
              <Card style={{ gap: 10 }}>
                <View style={styles.aiHead}>
                  <Sparkles size={16} color={Colors.teal700} />
                  <Text style={styles.aiTitle}>AI photo observations</Text>
                </View>
                {aiArea === "teeth" && <Text style={{...Fonts.body, color: Colors.red600}}>Lighting can hide pale or blue gums. If you’ve noticed unusual paleness or a blue tint, contact an emergency vet now, even if you only see tooth details below.</Text>}
                <Text style={styles.aiSummary}>{aiObs.summary}</Text>
                <Text style={Fonts.small}>AI suggestions from one image. Lighting and angle can hide details. Check each observation against your photo before saving. A photo cannot rule out an emergency.</Text>
                {aiObs.quality!=="clear" && <Text style={Fonts.body}>{retakeTips[aiArea]}</Text>}
                {aiObs.observations.length > 0 ? (
                  <View style={{ gap: 8 }}>
                    {aiObs.observations.map((o, i) => (
                      <View key={i} style={styles.obsRow}>
                        <Text style={styles.obsFeature}>{o.feature}</Text>
                        <Text style={styles.obsValue}>{o.value}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                {aiObs.quality==="clear" && !savedCorrection && <Pressable accessibilityRole="checkbox" accessibilityState={{checked:confirmed}} style={{paddingVertical:12}} onPress={()=>setConfirmed(c=>!c)}><Text style={Fonts.body}>{confirmed?"☑":"☐"} These details match my photo. Include them in my check and saved notes.</Text></Pressable>}
                <PrimaryButton label="Retake photo" variant="outline" onPress={()=>router.replace({pathname:"/scan-flow",params:{type:aiArea,priorNotes:notes}})}/>
                <Text style={styles.aiFootnote}>
                  Observations only — not a diagnosis or score.
                  {aiObs.quality === "unclear" ? " The photo was hard to read." : ""} Confirm with the guided
                  check and your vet.
                </Text>
              </Card>
              {kbMatches.length > 0 ? (
                <Card style={{ gap: 12 }}>
                  <View style={styles.aiHead}>
                    <BookOpen size={16} color={Colors.teal700} />
                    <Text style={styles.aiTitle}>What this may relate to</Text>
                  </View>
                  {kbMatches.map((e) => (
                    <View key={e.id} style={styles.kbRow}>
                      <View style={styles.kbTitleRow}>
                        <Text style={styles.kbTitle}>{e.title}</Text>
                        <View style={[styles.kbUrgency, { backgroundColor: KB_URGENCY_BG[e.urgency] }]}>
                          <Text style={[styles.kbUrgencyText, { color: KB_URGENCY_COLOR[e.urgency] }]}>
                            {URGENCY_LABEL[e.urgency]}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.kbBody}>{e.mayIndicate}</Text>
                      <Text style={styles.kbSource}>Source: {e.source.name} · background reading</Text>
                    </View>
                  ))}
                  <Text style={styles.aiFootnote}>
                    General reference matched to the photo — not a diagnosis. The guided check and your vet make the
                    assessment.
                  </Text>
                </Card>
              ) : null}
              </>
            ) : (
              <View style={styles.previewBanner}>
                <Text style={styles.previewTitle}>Read this photo with AI</Text>
                <Text style={styles.previewBody}>
                  Two AI checks can review the same photo. The first looks for visible warning signs. The second describes details for you to confirm. Neither can diagnose your pet or rule out an emergency.
                </Text>
                <Pressable
                  onPress={onAnalyzeAi}
                  disabled={aiBusy || correctOpen || saving}
                  accessibilityRole="button"
                  accessibilityLabel="Read this photo with AI, observations only"
                  style={({ pressed }) => [styles.previewCta, pressed && { opacity: 0.85 }]}
                >
                  {aiBusy ? (
                    <ActivityIndicator color="#fff" accessibilityLabel="Checking photo" />
                  ) : (
                    <Text style={styles.previewCtaText}>Read photo (observations only)</Text>
                  )}
                </Pressable>
                {aiNote ? <Text accessibilityRole="alert" style={styles.aiNote}>{aiNote}</Text> : null}
                {aiNeedsSettings ? <AiPhotoSettingsLink /> : null}
              </View>
            )
          ) : (
            <View style={styles.previewBanner}>
              <Text style={styles.previewTitle}>{photo ? "Photo preview" : "Scan notes"}</Text>
              <Text style={styles.previewBody}>
                {photo ? "Save this photo to your pet’s timeline or share it with your vet. " : ""}
                The guided check uses your answers. It cannot rule out an emergency.
              </Text>
            </View>
          )}

          {/* Always hand off to the real, rule-based triage. */}
          {!!scanText && <Text style={Fonts.bodySoft}>Your notes and confirmed details go into the check and vet report. Save to the timeline separately to keep the photo.</Text>}
          {!!savedCorrection && <Text style={Fonts.body}>Using your correction in place of the AI details · {savedCorrection}</Text>}
          {correctOpen && <Text style={Fonts.body}>Save or cancel your correction before continuing.</Text>}
          <Pressable
            onPress={goGuided}
            disabled={correctOpen || aiBusy || saving}
            accessibilityRole="button"
            accessibilityLabel="Continue to guided check"
            style={({ pressed }) => [styles.guidedCta, pressed && { opacity: 0.85 }]}
          >
            <Text style={styles.guidedCtaText}>Continue to guided check</Text>
          </Pressable>
        </View>
      )}

      {/* Your notes */}
      {notes ? (
        <Card style={{ marginTop: Space.md }}>
          <Text style={styles.notesLabel}>Your notes</Text>
          <Text style={styles.notesText}>{notes}</Text>
        </Card>
      ) : null}

      {/* Follow-up questions */}
      <Text style={styles.sectionTitle}>{mockScan ? "Suggested follow-up" : "Questions to consider"}</Text>
      <Card style={{ gap: 12, marginTop: 8 }}>
        {result.followUps.map((q, i) => (
          <View key={i} style={styles.bulletRow}>
            <View style={styles.qDot}>
              <Text style={styles.qDotText}>?</Text>
            </View>
            <Text style={styles.bulletText}>{q}</Text>
          </View>
        ))}
      </Card>

      {/* Manual correction */}
      {correctOpen ? (
        <View style={styles.correctBox}>
          <Text style={styles.correctBoxLabel}>What should this say instead?</Text>
          <TextInput
            value={correctText}
            onChangeText={setCorrectText}
            placeholder="e.g. Color looked normal brown, not soft"
            placeholderTextColor={Colors.inkFaint}
            multiline
            style={styles.correctInput}
          />
          <View style={styles.correctBtns}>
            <Pressable onPress={() => setCorrectOpen(false)} hitSlop={8}>
              <Text style={styles.correctCancel}>Cancel</Text>
            </Pressable>
            <Pressable onPress={saveCorrection} disabled={correction.saving} hitSlop={8}>
              <Text style={styles.correctSave}>Save correction</Text>
            </Pressable>
          </View>
          <SaveStatus saving={correction.saving} saveError={correction.saveError} />
        </View>
      ) : (
        <Pressable disabled={aiBusy || saving} style={styles.correctRow} onPress={() => setCorrectOpen(true)}>
          <Pencil size={15} color={Colors.teal700} />
          <Text style={styles.correctText}>
            {corrected ? (mode === "remote" ? "Correction saved · edit again" : "Edit correction for this session") : "Something off? Correct this result by hand"}
          </Text>
        </Pressable>
      )}

      {/* Actions */}
      <View style={styles.actions}>
        <SaveStatus saving={saving} saveError={saveError} />
        <PrimaryButton
          label="Save to timeline"
          icon={<Save size={18} color="#fff" />}
          variant="primary"
          disabled={aiBusy||saving||correctOpen}
          onPress={saveToTimeline}
          style={{ flex: 1 }}
        />
        <PrimaryButton
          label="Prepare for vet visit"
          icon={<FileText size={18} color={Colors.teal800} />}
          variant="outline"
          disabled={correctOpen || aiBusy || saving}
          onPress={() => {
            if (!scanText) { router.push({ pathname: "/vet-report", params: { prepare: "1" } }); return; }
            const source = stagePhotoContext(selectedPet.id, "vet-report", scanText);
            router.push({ pathname: "/vet-report", params: { prepare: "1", source } });
          }}
          style={{ flex: 1 }}
        />
      </View>

      <View style={{ marginTop: Space.lg }}>
        <Disclaimer />
      </View>
    </FormScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.cream, paddingTop: Space.xl },
  headerRow: { flexDirection: "row", alignItems: "flex-start", gap: Space.md },
  previewBanner: {
    backgroundColor: Colors.amber100,
    borderRadius: Radius.lg,
    padding: Space.md,
    marginVertical: Space.md,
    gap: 8,
  },
  previewTitle: { ...Fonts.h3, color: Colors.amber600 },
  previewBody: { ...Fonts.small, color: Colors.ink, lineHeight: 19 },
  previewCta: {
    alignSelf: "flex-start",
    marginTop: 4,
    backgroundColor: Colors.teal700,
    borderRadius: Radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  previewCtaText: { ...Fonts.h3, fontSize: 14, color: "#fff" },
  aiNote: { ...Fonts.small, color: Colors.inkSoft, marginTop: 6, lineHeight: 18 },
  redFlag: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    backgroundColor: Colors.red100,
    borderRadius: Radius.md,
    padding: Space.md,
  },
  redFlagText: { ...Fonts.small, color: Colors.red600, flex: 1, lineHeight: 19, fontWeight: "700" },
  aiHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  aiTitle: { ...Fonts.h3, fontSize: 15, color: Colors.teal900 },
  aiSummary: { ...Fonts.body, color: Colors.ink, lineHeight: 21 },
  obsRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 },
  obsFeature: { ...Fonts.small, color: Colors.inkSoft, flex: 1 },
  obsValue: { ...Fonts.small, color: Colors.ink, fontWeight: "700", flexShrink: 1, textAlign: "right" },
  aiFootnote: { ...Fonts.tiny, color: Colors.inkFaint, lineHeight: 15 },
  guidedCta: {
    backgroundColor: Colors.coral500,
    borderRadius: Radius.md,
    paddingVertical: 14,
    alignItems: "center",
  },
  guidedCtaText: { ...Fonts.h3, fontSize: 15, color: "#fff" },
  kbRow: { gap: 4, paddingVertical: 4 },
  kbTitleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  kbTitle: { ...Fonts.h3, fontSize: 14.5, flexShrink: 1 },
  kbUrgency: { borderRadius: Radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  kbUrgencyText: { ...Fonts.tiny, fontWeight: "800", fontSize: 10 },
  kbBody: { ...Fonts.small, color: Colors.ink, lineHeight: 19 },
  kbSource: { ...Fonts.tiny, color: Colors.inkFaint },
  title: { ...Fonts.title, marginVertical: 2 },
  scoreBadge: {
    backgroundColor: Colors.teal800,
    borderRadius: Radius.md,
    paddingVertical: 10,
    paddingHorizontal: 16,
    alignItems: "center",
    minWidth: 80,
  },
  scoreValue: { color: "#fff", fontSize: 22, fontWeight: "800" },
  scoreLabel: { color: Colors.teal100, fontSize: 10, fontWeight: "700", marginTop: 2 },
  divider: { height: 1, backgroundColor: Colors.hairline },
  fieldRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 12 },
  fieldLabel: { ...Fonts.h3, fontSize: 15 },
  fieldPill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.pill },
  fieldValue: { fontSize: 13.5, fontWeight: "800" },
  sectionTitle: { ...Fonts.h2, marginTop: Space.lg },
  bulletRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Colors.teal600, marginTop: 7 },
  bulletText: { ...Fonts.body, flex: 1, lineHeight: 21, color: Colors.inkSoft },
  qDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Colors.teal50,
    alignItems: "center",
    justifyContent: "center",
  },
  qDotText: { color: Colors.teal700, fontWeight: "800", fontSize: 12 },
  correlation: {
    flexDirection: "row",
    gap: 10,
    backgroundColor: Colors.teal50,
    borderRadius: Radius.md,
    padding: Space.md,
    marginTop: Space.md,
    borderWidth: 1,
    borderColor: Colors.teal100,
  },
  correlationText: { ...Fonts.body, flex: 1, color: Colors.teal900, lineHeight: 21, fontWeight: "600" },
  notesLabel: { ...Fonts.tiny, marginBottom: 4 },
  notesText: { ...Fonts.body, lineHeight: 21 },
  correctRow: { flexDirection: "row", alignItems: "center", gap: 8, justifyContent: "center", marginTop: Space.lg },
  correctText: { ...Fonts.small, color: Colors.teal700 },
  correctBox: {
    marginTop: Space.lg,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Space.md,
    gap: 10,
    borderWidth: 1,
    borderColor: Colors.teal100,
  },
  correctBoxLabel: { ...Fonts.h3, fontSize: 14 },
  correctInput: {
    backgroundColor: Colors.cream,
    borderRadius: Radius.sm,
    padding: 12,
    minHeight: 64,
    textAlignVertical: "top",
    fontSize: 14.5,
    color: Colors.ink,
    borderWidth: 1,
    borderColor: Colors.hairline,
  },
  correctBtns: { flexDirection: "row", justifyContent: "flex-end", gap: 18, alignItems: "center" },
  correctCancel: { ...Fonts.small, color: Colors.inkSoft, fontWeight: "700" },
  correctSave: { ...Fonts.small, color: Colors.teal700, fontWeight: "800" },
  actions: { flexDirection: "row", gap: 10, marginTop: Space.md },
});
