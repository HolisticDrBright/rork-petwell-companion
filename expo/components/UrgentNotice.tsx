import { Linking, Text, View } from "react-native";
import { useState } from "react";
import { EMERGENCY_VET_SEARCH_URL } from "@/lib/toxins/contacts";
import { urgentCopy } from "@/lib/safetySignals";
import Colors, { Fonts } from "@/constants/colors";

export function UrgentNotice({ label }: { label?: string }) {
  const [failed,setFailed] = useState(false);
  if (!label) return null;
  return <View testID="urgent-action" style={{ padding: 16, gap: 6, borderRadius: 18, backgroundColor: Colors.red100 }}>
    <Text accessibilityRole="alert" style={{ ...Fonts.h3, color: Colors.red600 }}>{label}</Text>
    <Text style={Fonts.body}>{urgentCopy}</Text>
    <Text accessibilityRole="link" style={{ ...Fonts.body, fontWeight:"800", textDecorationLine:"underline", paddingVertical:10 }}
      onPress={() => void Linking.openURL(EMERGENCY_VET_SEARCH_URL).catch(() => setFailed(true))}>Find an emergency vet</Text>
    {failed ? <Text style={Fonts.body}>Call your nearest emergency veterinary clinic directly.</Text> : null}
  </View>;
}
