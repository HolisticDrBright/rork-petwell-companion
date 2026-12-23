/**
 * Drop-in "Explain this with AI" card. Sends an already-computed deterministic
 * result to ai-explain and shows a plain-language explanation. The server adds no
 * new conclusions and preserves urgency/disclaimers/evidence status; this card is
 * inert (shows a friendly note) when AI is off.
 */
import React, { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import Colors, { Fonts, Radius, Space } from "@/constants/colors";
import { aiService } from "@/services/aiService";
import { AiDisclaimer, AiDisabledNote, AiSafetyBanner, AiSparkleButton } from "./AiBits";

type ExplainFeature = "food_score" | "triage_result" | "toxin_result" | "health_score" | "integrative_plan";

const explanationScope = {
  food_score:"The food score comes from Petwell’s rules and available label records. AI can explain the score. It cannot test a sample or verify the current package.",
  triage_result:"The guided check uses your answers and recorded history. AI can summarize those results. Only your vet can distinguish potential causes.",
  toxin_result:"AI explains the existing toxin guidance. It cannot assess the amount absorbed. Follow the emergency instructions first.",
  health_score:"Your logs drive the score. AI explains those entries. Missing days remain unknown.",
  integrative_plan:"AI summarizes the plan and information provided. Ask your vet to verify suitability and possible medication interactions.",
};

type ExplanationProps = { feature: ExplainFeature; result: unknown; label?: string };
export function AiExplainCard(props:ExplanationProps) {
  // Never keep a previous pet’s explanation visible when inputs change.
  return <Explanation key={JSON.stringify([props.feature,props.result])} {...props}/>;
}

function Explanation({
  feature,
  result,
  label = "Explain this with AI",
}: {
  feature: ExplainFeature;
  result: unknown;
  label?: string;
}) {
  const [text, setText] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const run = useCallback(async () => {
    setBusy(true);
    setNote(null);
    setText(null);
    setBanner(null);
    try {
      const res = await aiService.explain({ feature, result });
      if (res.disabled) return setNote(res.disabledReason ?? "AI features are off.");
      if (!res.ok || !res.data) return setNote(res.error ?? "Couldn't generate an explanation. Please try again.");
      setText(res.data.explanation);
      setBanner(res.safety?.banner ?? null);
    } catch {
      setNote("Explanation unavailable. The original assessment is still shown.");
    } finally {
      setBusy(false);
    }
  }, [feature, result]);

  return (
    <View style={styles.wrap}>
      <Text style={Fonts.small}>{explanationScope[feature]}</Text>
      <AiSparkleButton label={label} onPress={run} loading={busy} />
      {note ? <AiDisabledNote reason={note} /> : null}
      <AiSafetyBanner banner={banner} />
      {text ? (
        <View style={styles.result}>
          <Text style={Fonts.h3}>AI explanation · verify with your vet</Text>
          <Text style={styles.text}>{text}</Text>
          <AiDisclaimer />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  result: { backgroundColor: Colors.cream2, borderRadius: Radius.md, padding: Space.sm, gap: 4 },
  text: { ...Fonts.small, color: Colors.ink, lineHeight: 19 },
});
