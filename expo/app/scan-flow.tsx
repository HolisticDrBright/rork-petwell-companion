import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Image } from "expo-image";
import { pickPhoto, type PhotoSource } from "@/lib/pickPhoto";
import { FormScrollView } from "@/components/FormScrollView";
import { UrgentNotice } from "@/components/UrgentNotice";
import { photoWarning } from "@/lib/ai/photoSafety";
import { warningSigns } from "@/lib/safetySignals";
import { assessInput } from "@/lib/ai/safety";
import { CapabilityDisclosure } from "@/components/CapabilityDisclosure";
import { Camera, ImagePlus, Lightbulb, Target } from "lucide-react-native";
import React, { useCallback, useMemo, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { NoPetSelected } from "@/components/NoPetSelected";
import { PrimaryButton } from "@/components/ui";
import Colors, { Fonts, Radius, Space, cardShadow } from "@/constants/colors";
import { SCAN_CATEGORIES } from "@/constants/scans";
import { usePets } from "@/providers/PetProvider";

const GUIDANCE = [
  { icon: Lightbulb, text: "Use bright, natural light" },
  { icon: Target, text: "Keep the area centered and in focus" },
  { icon: ImagePlus, text: "Include just one pet and one area in the frame" },
];

export default function ScanFlowScreen() {
  const router = useRouter();
  const { type } = useLocalSearchParams<{ type: string }>();
  const { selectedPet, mode } = usePets();
  const [photo, setPhoto] = useState<string | null>(null);
  const {priorNotes}=useLocalSearchParams<{priorNotes?:string}>();
  const [notes, setNotes] = useState<string>(priorNotes??"");
  const [scanPet,setScanPet]=useState(selectedPet?.id);

  const category = useMemo(
    () => SCAN_CATEGORIES.find((c) => c.id === type),
    [type]
  );

  const pickImage = useCallback(async (source: PhotoSource) => {
    const asset = await pickPhoto(source);
    if (asset) setPhoto(asset.uri);
  }, []);

  const analyze = useCallback(() => {
    router.replace({ pathname: "/scan-result", params: { scanPet, type: type ?? "poop", notes, photo: photo ?? "" } });
  }, [router, scanPet, type, notes, photo]);

  if (!selectedPet) return <NoPetSelected />;
  if (!scanPet) {setScanPet(selectedPet.id);return null;}
  if (scanPet!==selectedPet.id) return <PrimaryButton label="Pet changed · start a new scan" onPress={()=>router.replace("/scan")}/>;

  const symptom = ["poop","ear","skin","eye","teeth"].includes(type ?? "poop");
  const concern = symptom && (photoWarning(notes) || warningSigns(notes)[0] || assessInput(notes).banner);

  return (
    <FormScrollView
      style={styles.container}
      contentContainerStyle={{ padding: Space.md, paddingBottom: 60 }}
      showsVerticalScrollIndicator={false}
    >
      <Stack.Screen options={{ title: category?.label ?? "Scan" }} />
      <CapabilityDisclosure feature="scan" remote={mode === "remote"} />

      <Text style={styles.title}>{category?.label ?? "Scan"}</Text>
      <Text style={styles.subtitle}>
        For {selectedPet.name} · {category?.hint}
      </Text>

      {symptom && <Text style={{...Fonts.body, color: Colors.red600, marginVertical: Space.sm}}>If you suspect an emergency, contact an emergency vet now. Don’t delay care to take a photo.</Text>}
      {photo && (
        <View style={styles.photoArea}>
          <Image source={{ uri: photo }} accessibilityLabel="Selected photo" style={styles.photo} contentFit="contain" />
        </View>
      )}
      {Platform.OS !== "web" && (
        <Pressable accessibilityRole="button" onPress={() => pickImage("camera")}
          style={[styles.action, styles.take]}>
          <Camera size={21} color="#fff" />
          <Text style={[styles.actionText, { color: "#fff" }]}>{photo ? "Retake photo" : "Take photo"}</Text>
        </Pressable>
      )}
      <Pressable accessibilityRole="button" onPress={() => pickImage("library")} style={styles.action}>
        <ImagePlus size={21} color={Colors.teal700} />
        <Text style={styles.actionText}>{photo ? "Replace from library" : "Choose from library"}</Text>
      </Pressable>

      {/* Guidance overlay */}
      <View style={styles.guideCard}>
        <Text style={styles.guideTitle}>For the best read</Text>
        {GUIDANCE.map((g, i) => (
          <View key={i} style={styles.guideRow}>
            <g.icon size={17} color={Colors.teal700} />
            <Text style={styles.guideText}>{g.text}</Text>
          </View>
        ))}
      </View>

      {/* Manual notes */}
      <Text style={styles.notesLabel}>Add notes (optional)</Text>
      <Text style={styles.notesHint}>Smell, color, behavior, pain, appetite, duration…</Text>
      <TextInput
        value={notes}
        onChangeText={setNotes}
        placeholder="e.g. Softer than usual, slight smell, eating normally"
        placeholderTextColor={Colors.inkFaint}
        multiline
        style={styles.input}
      />

      {concern ? <UrgentNotice label={concern}/> : <PrimaryButton
        label={symptom && photo ? "Check for warning signs" : "Continue to scan preview"}
        variant="coral"
        onPress={analyze}
        style={{ marginTop: Space.lg }}
      />}
      {symptom && !concern && <Text style={styles.footNote}>
        Answer the safety questions first. You can save the photo and continue to the guided check without AI.
      </Text>}
    </FormScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.cream },
  title: { ...Fonts.title },
  subtitle: { ...Fonts.bodySoft, marginTop: 2, marginBottom: Space.lg },
  photoArea: {
    height: 240,
    borderRadius: Radius.lg,
    backgroundColor: Colors.surface,
    borderWidth: 2,
    borderColor: Colors.hairline,
    overflow: "hidden",
  },
  photo: { width: "100%", height: "100%" },
  action: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: Space.sm,
    backgroundColor: Colors.surface, borderRadius: Radius.md, borderWidth: 1,
    borderColor: Colors.teal700, minHeight: 50, padding: Space.sm, marginTop: Space.sm,
  },
  take: { backgroundColor: Colors.teal700 },
  actionText: { ...Fonts.body, fontWeight: "700", color: Colors.teal700, flexShrink: 1, textAlign: "center" },
  guideCard: {
    backgroundColor: Colors.teal50,
    borderRadius: Radius.md,
    padding: Space.md,
    marginTop: Space.lg,
    gap: 10,
    borderWidth: 1,
    borderColor: Colors.teal100,
  },
  guideTitle: { ...Fonts.h3, color: Colors.teal900, marginBottom: 2 },
  guideRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  guideText: { ...Fonts.body, color: Colors.teal900, flex: 1 },
  notesLabel: { ...Fonts.h3, marginTop: Space.lg },
  notesHint: { ...Fonts.small, marginTop: 2, marginBottom: 8 },
  input: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Space.md,
    minHeight: 90,
    textAlignVertical: "top",
    fontSize: 15,
    color: Colors.ink,
    ...cardShadow,
  },
  footNote: { ...Fonts.small, color: Colors.inkFaint, textAlign: "center", marginTop: 10 },
});
