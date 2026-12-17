import { Stack, useRouter } from "expo-router";
import {
  Bone,
  CalendarCheck,
  Camera,
  Cookie,
  Eye,
  FileText,
  HeartPulse,
  Home as HomeIcon,
  IdCard,
  Leaf,
  MessageCircleQuestion,
  ShoppingBag,
  Utensils,
} from "lucide-react-native";
import React, { memo } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { SectionTitle } from "@/components/ui";
import { usePets } from "@/providers/PetProvider";
import { nextCheck } from "@/lib/integrative/routine";
import Colors, { Fonts, Radius, Space, cardShadow } from "@/constants/colors";

/**
 * Every tool in one place. These tiles used to sit on the home screen; the
 * home screen now shows the pet's state and nothing else, so the directory
 * lives here, one tap from it.
 */

type Entry = { label: string; sub?: string; route: string; params?: Record<string, string>; Icon: React.ComponentType<{ size?: number; color?: string }> };

const QUICK: Entry[] = [
  { label: "Ask a symptom", route: "/ask", Icon: MessageCircleQuestion },
  { label: "Scan a photo", route: "/scan", Icon: Camera },
  { label: "Log food", route: "/log", params: { type: "food" }, Icon: Bone },
  { label: "Vet report", route: "/vet-report", Icon: FileText },
];

const HUB: Entry[] = [
  { label: "Medical ID", sub: "Emergency card", route: "/medical-id", Icon: IdCard },
  { label: "Health history", sub: "Allergies & meds", route: "/health-history", Icon: FileText },
  { label: "Care plan", sub: "Weekly report, labs & interactions", route: "/care-plan", Icon: Leaf },
  { label: "Daily wellness", sub: "Goals, activity & refills", route: "/wellness", Icon: CalendarCheck },
  { label: "Health check-in", sub: "Photos & follow-ups", route: "/health-score", Icon: HeartPulse },
  { label: "Patterns", sub: "Watch from logs", route: "/patterns", Icon: Eye },
  { label: "Support plans", sub: "Care guides & nutrition", route: "/protocols", Icon: Leaf },
  { label: "Meal planner", sub: "Condition meals", route: "/meal-planner", Icon: Utensils },
  { label: "Treat audit", sub: "Check any treat", route: "/treat-audit", Icon: Cookie },
  { label: "Home check", sub: "Environment", route: "/environment", Icon: HomeIcon },
  { label: "Programs", sub: "7/14/30-day", route: "/programs", Icon: CalendarCheck },
  { label: "Trusted picks", sub: "No pay-to-rank", route: "/marketplace", Icon: ShoppingBag },
  { label: "Shopping guide", sub: "List, labels & follow-ups", route: "/shopping-guide", Icon: ShoppingBag },
];

const Tile = memo(function Tile({ entry, onPress }: { entry: Entry; onPress: () => void }) {
  const { Icon } = entry;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={entry.label}
      style={({ pressed }) => [styles.tile, pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] }]}
    >
      <View style={styles.icon}>
        <Icon size={20} color={Colors.teal700} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.label}>{entry.label}</Text>
        {entry.sub ? <Text style={styles.sub}>{entry.sub}</Text> : null}
      </View>
    </Pressable>
  );
});

export default function ToolsScreen() {
  const router = useRouter();
  const { routine, routineToday } = usePets();
  const due = routine?.trials.filter(t => nextCheck(t,routineToday)?.due).length ?? 0;
  const open = (entry: Entry) => router.push((entry.params ? { pathname: entry.route, params: entry.params } : entry.route) as never);
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Stack.Screen options={{ title: "Tools" }} />
      {due>0 && <Pressable accessibilityRole="button" style={styles.tile} onPress={()=>open({label:"Follow-ups", route:"/shopping-guide", params:{part:"follow"}, Icon:CalendarCheck})}>
        <CalendarCheck size={20} color={Colors.teal700}/>
        <Text style={styles.label}>{due} routine check-in{due===1?"":"s"} due</Text>
      </Pressable>}
      <View>
        <SectionTitle title="Quick actions" />
        <View style={styles.grid}>
          {QUICK.map(entry => <Tile key={entry.label} entry={entry} onPress={() => open(entry)} />)}
        </View>
      </View>
      <View>
        <SectionTitle title="Integrative care" />
        <View style={styles.grid}>
          {HUB.map(entry => <Tile key={entry.label} entry={entry} onPress={() => open(entry)} />)}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.cream },
  content: { padding: Space.md, paddingBottom: Space.xl, gap: Space.lg },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: Space.sm },
  tile: {
    width: "48%", flexGrow: 1, backgroundColor: Colors.surface, borderRadius: Radius.md, padding: 14,
    flexDirection: "row", alignItems: "center", gap: 10, ...cardShadow,
  },
  icon: { width: 38, height: 38, borderRadius: 19, backgroundColor: Colors.teal50, alignItems: "center", justifyContent: "center" },
  label: { ...Fonts.h3, fontSize: 14 },
  sub: { ...Fonts.tiny, color: Colors.inkFaint, marginTop: 1 },
});
