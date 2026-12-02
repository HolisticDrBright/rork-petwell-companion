import { NoPetSelected } from "@/components/NoPetSelected";
import { Card, PrimaryButton } from "@/components/ui";
import Colors, { Fonts, Space } from "@/constants/colors";
import { exportFailureMessage, type ExportStage } from "@/lib/dataExport";
import { exportJson, exportReportPdf } from "@/lib/report/export";
import { usePets } from "@/providers/PetProvider";
import { petExportHtml, petExportService } from "@/services/petExportService";
import { Stack } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";

type Format = "json" | "pdf";
type Progress =
  | { state: "idle" }
  | { state: "working"; format: Format }
  /** The export did not finish. `message` says which part failed. */
  | { state: "failed"; format: Format; message: string };

export default function ExportPetScreen() {
  const { selectedPet, mode } = usePets();
  const [progress, setProgress] = useState<Progress>({ state: "idle" });
  const running = useRef(false);
  const petId = selectedPet?.id ?? "";
  const petName = selectedPet?.name ?? "";

  const run = useCallback(async (format: Format) => {
    if (running.current || !petId) return;
    running.current = true;
    setProgress({ state: "working", format });
    // Two things can go wrong, and they are told apart: the records never
    // arrived, or they arrived and the file could not be made.
    let stage: ExportStage = "read";
    try {
      const data = await petExportService.get(petId);
      stage = "file";
      const result = format === "pdf"
        ? await exportReportPdf(petExportHtml(data), "petwell-pet-records")
        : await exportJson(data, "petwell-pet-records.json");
      if (result === "none") throw new Error("The export file could not be made.");
      setProgress({ state: "idle" });
    } catch {
      setProgress({ state: "failed", format, message: exportFailureMessage(`${petName}’s records`, stage, format === "pdf" ? "PDF" : "JSON file") });
    } finally {
      running.current = false;
    }
  }, [petId, petName]);

  if (!selectedPet) return <NoPetSelected />;
  const working = progress.state === "working";
  return (
    <ScrollView style={{ backgroundColor: Colors.cream }} contentContainerStyle={{ padding: Space.md }}>
      <Stack.Screen options={{ title: "Export pet records" }} />
      <Card style={{ gap: Space.sm }}>
        <Text style={Fonts.h2}>Export {selectedPet.name}’s records</Text>
        <Text style={Fonts.small}>Download your pet’s account records and the photos attached to confirmed document imports. Export is free.</Text>
        {mode === "remote" ? <>
          <PrimaryButton label="Export JSON" disabled={working} onPress={() => { void run("json"); }} />
          <PrimaryButton label="Export PDF" variant="outline" disabled={working} onPress={() => { void run("pdf"); }} />
        </> : <Text style={Fonts.small}>Sign in to export account records.</Text>}
        {working ? (
          <Text accessibilityLiveRegion="polite" style={{ padding: 12 }}>Preparing {selectedPet.name}’s records…</Text>
        ) : null}
        {progress.state === "failed" ? (
          <View style={{ gap: Space.sm }}>
            <Text accessibilityRole="alert" style={{ color: Colors.red600, paddingHorizontal: 12, paddingTop: 12 }}>{progress.message}</Text>
            <PrimaryButton label="Try again" variant="outline" onPress={() => { void run(progress.format); }} />
          </View>
        ) : null}
      </Card>
    </ScrollView>
  );
}
