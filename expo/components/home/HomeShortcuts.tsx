import { IdCard, MessageCircleQuestion, ScanLine } from "lucide-react-native";
import React, { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import Colors, { Fonts, Radius, Space, cardShadow } from "@/constants/colors";
import { HOME_SHORTCUTS, type HomeShortcut } from "@/lib/home/shortcuts";

/**
 * The three shortcuts under the pets: the emergency card, a photo check, and a
 * question. Which three, and where they go, is decided in lib/home/shortcuts.
 */

const ICONS: Record<HomeShortcut["key"], React.ComponentType<{ size?: number; color?: string }>> = {
  "medical-id": IdCard,
  scan: ScanLine,
  ask: MessageCircleQuestion,
};

export const HomeShortcuts = memo(function HomeShortcuts({ onOpen }: { onOpen: (route: HomeShortcut["route"]) => void }) {
  return (
    <View style={styles.row}>
      {HOME_SHORTCUTS.map(shortcut => {
        const Icon = ICONS[shortcut.key];
        return (
          <Pressable
            key={shortcut.key}
            testID={`home-shortcut-${shortcut.key}`}
            accessibilityRole="button"
            accessibilityLabel={shortcut.label}
            onPress={() => onOpen(shortcut.route)}
            style={({ pressed }) => [styles.shortcut, pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] }]}
          >
            <View style={styles.icon}>
              <Icon size={20} color={Colors.teal700} />
            </View>
            <Text style={styles.label} numberOfLines={2}>{shortcut.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: Space.sm, paddingHorizontal: Space.md },
  shortcut: {
    flex: 1, alignItems: "center", gap: Space.xs, paddingVertical: Space.sm, paddingHorizontal: Space.xs,
    backgroundColor: Colors.surface, borderRadius: Radius.md, ...cardShadow,
  },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: Colors.teal50, alignItems: "center", justifyContent: "center" },
  label: { ...Fonts.small, color: Colors.ink, textAlign: "center" },
});
