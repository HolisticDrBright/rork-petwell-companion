/**
 * Blocking state shown when a PRODUCTION build is missing its Supabase backend
 * config. Production must never silently fall back to demo/local data, so we show
 * this instead of the app. (In development this never renders — local mode is fine.)
 */
import { EmergencyHelp } from "./EmergencyHelp";
import { CloudOff } from "lucide-react-native";
import React from "react";
import { StyleSheet, Text, View } from "react-native";

import Colors, { Fonts, Space } from "@/constants/colors";

export function BackendRequired() {
  return (
    <View style={styles.container}>
      <CloudOff size={40} color={Colors.coral600} />
      <Text style={styles.title}>Setup required</Text>
      <Text style={styles.body}>Petwell can’t connect to your account. Contact info@getpetwell.app if this continues.</Text>
      <EmergencyHelp />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.cream, alignItems: "center", justifyContent: "center", padding: Space.lg, gap: 12 },
  title: { ...Fonts.h2, fontSize: 22, marginTop: 6 },
  body: { ...Fonts.body, color: Colors.inkSoft, textAlign: "center", lineHeight: 22 },
  hint: { ...Fonts.tiny, color: Colors.inkFaint, textAlign: "center", lineHeight: 16, marginTop: 6 },
});
