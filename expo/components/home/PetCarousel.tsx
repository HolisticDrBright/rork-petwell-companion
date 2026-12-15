import { Plus } from "lucide-react-native";
import React, { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";

import { PetPhoto } from "@/components/PetPhoto";
import Colors, { Fonts, Radius, Space } from "@/constants/colors";
import { usePets } from "@/providers/PetProvider";
import type { Pet } from "@/types/pet";

/**
 * The pets, as the top of the home screen: a row of round photos with the
 * selected one large in the middle. Swiping the row, or tapping a photo,
 * selects that pet, and the selected pet drives everything below it.
 *
 * It carries the same test ids as the switcher on the other tabs, because on
 * this screen it is the switcher.
 */

/** Width of one place in the row. The row snaps to these. */
const SLOT = 116;
const LARGE = 100;
const SMALL = 64;
/** How long the row must rest before where it stopped counts as a choice. */
const SETTLE_MS = 140;
/** How long the row is given to reach a pet it is being moved to. */
const MOVE_MS = 700;

function describe(pet: Pet): string {
  const species = pet.species === "cat" ? "Cat" : "Dog";
  return [species, pet.breed, pet.ageYears > 0 ? `${pet.ageYears} yr` : null].filter(Boolean).join(" · ");
}

const Portrait = memo(function Portrait({ pet, size }: { pet: Pet; size: number }) {
  const shape = { width: size, height: size, borderRadius: size / 2 };
  // Without a photo, the first letter tells one pet from the next; a row of
  // identical paw prints would not.
  if (!pet.photo) {
    return (
      <View style={[styles.letterDisc, shape]}>
        <Text style={[styles.letter, { fontSize: size * 0.42 }]}>{pet.name.trim().charAt(0).toUpperCase() || "?"}</Text>
      </View>
    );
  }
  return <PetPhoto photo={pet.photo} style={shape} />;
});

export const PetCarousel = memo(function PetCarousel({ onAddPet }: { onAddPet: () => void }) {
  const { pets, selectedPet, selectPet } = usePets();
  const row = useRef<ScrollView>(null);
  const [width, setWidth] = useState(0);
  const placed = useRef(false);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectedId = selectedPet?.id ?? null;
  const index = pets.findIndex(pet => pet.id === selectedId);

  // What the swipe handler needs to know, without re-creating it on each change.
  const latest = useRef({ pets, selectedId, selectPet });
  latest.current = { pets, selectedId, selectPet };

  // Where the row is, and the place it is being moved to when this component
  // is the one moving it. The second matters: a row gliding to the pet just
  // chosen passes over the others, and must not choose one of them on the way.
  const offset = useRef(0);
  const movingTo = useRef<number | null>(null);
  const moveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Browser focus, layout and our own scrollTo all generate scroll events.
  // Only a wheel or touch gesture is allowed to change the selected pet.
  const webGesture = useRef(false);
  useEffect(() => {
    if (Platform.OS !== "web" || !width) return;
    const node = row.current?.getScrollableNode() as HTMLElement | undefined;
    if (!node) return;
    const wheel = (event: WheelEvent) => {
      if (event.deltaX || event.shiftKey) webGesture.current = true;
    };
    const swipe = () => { webGesture.current = true; };
    node.addEventListener("wheel", wheel, { passive: true });
    node.addEventListener("touchmove", swipe, { passive: true });
    return () => {
      node.removeEventListener("wheel", wheel);
      node.removeEventListener("touchmove", swipe);
    };
  }, [width]);

  // Keep the selected pet in the middle: on first layout, and afterwards
  // whenever the selection changes, from here or from another tab.
  useLayoutEffect(() => {
    if (width === 0 || index < 0) return;
    if (settle.current) clearTimeout(settle.current);
    const target = index * SLOT;
    if (Platform.OS === "web") {
      webGesture.current = false;
      row.current?.scrollTo({ x: target, animated: false });
      return;
    }
    const move = (animated: boolean) => row.current?.scrollTo({ x: target, animated });
    if (Math.abs(offset.current - target) >= 1) {
      movingTo.current = index;
      if (moveTimer.current) clearTimeout(moveTimer.current);
      // If the row has not arrived in time, put it there. The selection is the
      // truth; the row's position follows it, never the other way round.
      moveTimer.current = setTimeout(() => {
        if (movingTo.current === index) move(false);
        movingTo.current = null;
      }, MOVE_MS);
      move(placed.current);
    }
    placed.current = true;
  }, [index, width]);

  useEffect(() => () => {
    if (settle.current) clearTimeout(settle.current);
    if (moveTimer.current) clearTimeout(moveTimer.current);
  }, []);

  // A swipe chooses the pet the row comes to rest on. The row has to rest
  // first, so pets passed on the way are not selected one after another.
  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = event.nativeEvent.contentOffset.x;
    offset.current = x;
    if (Platform.OS === "web" && !webGesture.current) return;
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      if (Platform.OS === "web") {
        if (!webGesture.current) return;
        webGesture.current = false;
      }
      const now = latest.current;
      const place = Math.min(now.pets.length - 1, Math.max(0, Math.round(x / SLOT)));
      if (movingTo.current !== null) {
        // This rest is the row being moved, not the owner choosing. Arriving ends the move.
        if (place === movingTo.current) {
          movingTo.current = null;
          if (moveTimer.current) clearTimeout(moveTimer.current);
        }
        return;
      }
      const resting = now.pets[place];
      if (resting && resting.id !== now.selectedId) now.selectPet(resting.id);
    }, SETTLE_MS);
  }, []);

  if (!selectedPet) return null;

  return (
    <View testID="pet-switcher" style={styles.root}>
      <ScrollView
        ref={row}
        testID="pet-carousel"
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={SLOT}
        decelerationRate="fast"
        scrollEventThrottle={16}
        onScroll={onScroll}
        onLayout={event => setWidth(event.nativeEvent.layout.width)}
        style={Platform.OS === "web" ? WEB_SNAP_ROW : undefined}
        contentContainerStyle={[styles.rowContent, { paddingHorizontal: Math.max(0, (width - SLOT) / 2) }]}
      >
        {pets.map(pet => {
          const selected = pet.id === selectedPet.id;
          return (
            <Pressable
              key={pet.id}
              testID={`pet-avatar-${pet.id}`}
              accessibilityRole="button"
              // The label says which pet is selected. A selected state as well
              // would be read out twice on a phone and not at all in a browser.
              accessibilityLabel={selected ? `${pet.name}, selected` : `Switch to ${pet.name}`}
              onPress={() => {
                webGesture.current = false;
                if (settle.current) clearTimeout(settle.current);
                if (!selected) selectPet(pet.id);
              }}
              style={({ pressed }) => [styles.slot, Platform.OS === "web" ? WEB_SNAP_SLOT : null, pressed && !selected && { opacity: 0.8 }]}
            >
              <View style={[styles.ring, selected && styles.ringSelected]}>
                <Portrait pet={pet} size={selected ? LARGE : SMALL} />
              </View>
            </Pressable>
          );
        })}
        <Pressable
          testID="pet-switcher-add"
          accessibilityRole="button"
          accessibilityLabel="Add a pet"
          onPress={onAddPet}
          style={({ pressed }) => [styles.slot, pressed && { opacity: 0.8 }]}
        >
          <View style={styles.addDisc}>
            <Plus size={24} color={Colors.teal700} />
          </View>
        </Pressable>
      </ScrollView>

      <View style={styles.identity}>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1}>{selectedPet.name}</Text>
          {selectedPet.demoKey ? (
            <View style={styles.demoPill}>
              <Text style={styles.demoText}>DEMO</Text>
            </View>
          ) : null}
        </View>
        <Text style={Fonts.small} numberOfLines={1}>{describe(selectedPet)}</Text>
      </View>
    </View>
  );
});

// Scroll snapping in a browser, where snapToInterval does nothing. These are
// CSS properties React Native's style types do not list.
const WEB_SNAP_ROW = { scrollSnapType: "x mandatory" } as object;
const WEB_SNAP_SLOT = { scrollSnapAlign: "center" } as object;

const styles = StyleSheet.create({
  root: { gap: Space.sm },
  rowContent: { alignItems: "center", minHeight: LARGE + 12 },
  slot: { width: SLOT, alignItems: "center", justifyContent: "center" },
  ring: { padding: 3, borderRadius: Radius.pill, borderWidth: 2, borderColor: "transparent" },
  ringSelected: { borderColor: Colors.teal600 },
  letterDisc: { alignItems: "center", justifyContent: "center", backgroundColor: Colors.teal50 },
  letter: { fontWeight: "800", color: Colors.teal800 },
  addDisc: {
    width: SMALL, height: SMALL, borderRadius: SMALL / 2, alignItems: "center", justifyContent: "center",
    borderWidth: 2, borderStyle: "dashed", borderColor: Colors.teal600, backgroundColor: Colors.surface,
  },
  identity: { alignItems: "center", paddingHorizontal: Space.md, gap: 2 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { ...Fonts.title },
  demoPill: { backgroundColor: Colors.amber100, borderRadius: Radius.pill, paddingHorizontal: 7, paddingVertical: 2 },
  demoText: { ...Fonts.tiny, color: Colors.amber600, fontSize: 9, letterSpacing: 0.5 },
});
