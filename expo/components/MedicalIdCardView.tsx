import { useQuery } from "@tanstack/react-query";
import { Phone } from "lucide-react-native";
import React, { memo } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";

import { Card } from "@/components/ui";
import Colors, { Fonts, Radius, Space } from "@/constants/colors";
import {
  MEDICAL_ID_EMPTY,
  clockTime,
  contactLine,
  medicationLine,
  petSummaryLine,
  type MedicalIdCard,
  type MedicalIdContact,
} from "@/lib/medicalId";
import { medicalIdKey, medicalIdService } from "@/services/medicalIdService";

/**
 * The Medical ID card as shown on screen: to the owner, to a caregiver, and to
 * someone who opened a share link signed out. One component, so all three see
 * the same layout of the same payload.
 */

/** `half` is for the two short fields that sit side by side; every other section is as tall as what is in it. */
function Section({ label, children, half }: { label: string; children: React.ReactNode; half?: boolean }) {
  return (
    <View style={[styles.section, half && styles.half]}>
      <Text style={Fonts.small}>{label}</Text>
      {children}
    </View>
  );
}

function Lines({ items, empty }: { items: string[]; empty: string }) {
  if (items.length === 0) return <Text style={styles.empty}>{empty}</Text>;
  return <>{items.map((item, index) => <Text key={index} style={Fonts.body}>• {item}</Text>)}</>;
}

/** A contact with its number as a call button: on a phone, in an emergency, that is the point of the card. */
function Contact({ contact }: { contact: MedicalIdContact }) {
  const text = [contact.name, contact.relation, contact.address].filter(Boolean).join(" · ");
  return (
    <View style={styles.contact}>
      {text ? <Text style={[Fonts.body, styles.contactText]}>{text}</Text> : null}
      {contact.phone ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Call ${contact.name ?? "this number"}, ${contact.phone}`}
          onPress={() => { void Linking.openURL(`tel:${contact.phone!.replace(/[^0-9+]/g, "")}`).catch(() => {}); }}
          style={({ pressed }) => [styles.call, pressed && { opacity: 0.7 }]}
          hitSlop={6}
        >
          <Phone size={14} color={Colors.teal800} />
          <Text style={styles.callText}>{contact.phone}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export const MedicalIdCardView = memo(function MedicalIdCardView({ card }: { card: MedicalIdCard }) {
  const vets = ([["Primary vet", card.primary_vet], ["Emergency vet", card.emergency_vet]] as const)
    .filter(([, vet]) => contactLine(vet) !== "");
  return (
    <View testID="medical-id-card">
    <Card style={styles.card}>
      <View>
        <Text style={styles.tag}>PET MEDICAL ID</Text>
        <Text style={Fonts.title}>{card.pet.name}</Text>
        <Text style={Fonts.bodySoft}>{petSummaryLine(card.pet)}</Text>
      </View>

      <View style={styles.pair}>
        <Section half label="Blood type"><Text style={card.blood_type ? Fonts.body : styles.empty}>{card.blood_type ?? MEDICAL_ID_EMPTY.field}</Text></Section>
        <Section half label="Microchip"><Text selectable style={card.microchip_number ? Fonts.body : styles.empty}>{card.microchip_number ?? MEDICAL_ID_EMPTY.field}</Text></Section>
      </View>

      <Section label="Conditions">
        <Lines items={card.chronic_conditions.map(c => c.detail ? `${c.label} — ${c.detail}` : c.label)} empty={MEDICAL_ID_EMPTY.conditions} />
      </Section>
      <Section label="Allergies">
        <Lines items={card.allergies.map(a => [a.label, a.severity ? `(${a.severity})` : "", a.detail ? `— ${a.detail}` : ""].filter(Boolean).join(" "))}
          empty={MEDICAL_ID_EMPTY.allergies} />
      </Section>
      <Section label="Current medications">
        {card.medications_shared
          ? <Lines items={card.current_meds.map(medicationLine)} empty={MEDICAL_ID_EMPTY.meds} />
          : <Text style={styles.empty}>{MEDICAL_ID_EMPTY.medsWithheld}</Text>}
      </Section>
      <Section label="Recent vaccines">
        <Lines items={card.recent_vaccines.map(v => [v.name, v.date, v.detail].filter(Boolean).join(" · "))} empty={MEDICAL_ID_EMPTY.vaccines} />
      </Section>

      {vets.map(([label, vet]) => <Section key={label} label={label}><Contact contact={vet} /></Section>)}
      <Section label="Contacts">
        {card.owner_contacts.length
          ? card.owner_contacts.map((contact, index) => <Contact key={index} contact={contact} />)
          : <Text style={styles.empty}>{MEDICAL_ID_EMPTY.contacts}</Text>}
      </Section>
      {card.notes ? <Section label="Note"><Text style={Fonts.body}>{card.notes}</Text></Section> : null}

      <Text style={Fonts.tiny}>
        Conditions, medications and vaccines are read from {card.pet.name}’s Petwell records each time this card opens.
        A blank line means nothing is recorded here, not that there is nothing to know. Not veterinary advice.
      </Text>
    </Card>
    </View>
  );
});

/**
 * Said above a card that could not be refreshed. The card stays: someone may be
 * reading a phone number off it. They are told how old it is instead.
 */
export function StaleCardNote({ loadedAt, onRetry }: { loadedAt: number; onRetry: () => void }) {
  return (
    <View style={styles.stale}>
      <Text style={[Fonts.small, { flex: 1 }]} accessibilityRole="alert">
        Couldn’t refresh. This is the card as it was at {clockTime(new Date(loadedAt))}.
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Try refreshing the Medical ID again" onPress={onRetry} hitSlop={8}>
        <Text style={styles.callText}>Try again</Text>
      </Pressable>
    </View>
  );
}

/**
 * The card for someone the pet is shared with.
 *
 * If it cannot be loaded at all — an older backend, no connection — `fallback`
 * is shown instead, so a sitter never has less than they had before this card
 * existed. If a card is already on screen and a refresh fails, the card stays
 * and says how old it is. The one case where it is taken away is the owner
 * withdrawing access.
 */
export function SharedMedicalIdCard({ petId, fallback }: { petId: string; fallback: React.ReactNode }) {
  const { data, isPending, isError, dataUpdatedAt, refetch } = useQuery({
    queryKey: medicalIdKey(petId),
    queryFn: () => medicalIdService.card(petId),
    refetchOnMount: "always",
    retry: false,
  });
  if (data) {
    return (
      <>
        {isError ? <StaleCardNote loadedAt={dataUpdatedAt} onRetry={() => { void refetch(); }} /> : null}
        <MedicalIdCardView card={data} />
      </>
    );
  }
  // null: the owner has not shared the card. undefined after an error: it could
  // not be loaded. Either way, whatever this section could show before.
  if (isPending) return <Card><Text style={Fonts.bodySoft}>Loading the Medical ID…</Text></Card>;
  return <>{fallback}</>;
}

const styles = StyleSheet.create({
  card: { gap: Space.md },
  tag: { ...Fonts.tiny, color: Colors.red600 },
  pair: { flexDirection: "row", gap: Space.md },
  // No flex here: in a column, flex would give every section the same height and
  // let a long one spill over the next.
  section: { gap: Space.xs },
  half: { flex: 1 },
  empty: { ...Fonts.bodySoft, fontStyle: "italic" },
  // The name gives way before the number does: on a narrow screen the number
  // drops to its own line rather than being squeezed or cut.
  contact: { flexDirection: "row", alignItems: "center", gap: Space.sm, flexWrap: "wrap" },
  contactText: { flexGrow: 1, flexShrink: 1, flexBasis: 140 },
  call: {
    flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6, paddingHorizontal: Space.sm,
    borderRadius: Radius.sm, backgroundColor: Colors.teal50,
  },
  callText: { ...Fonts.small, color: Colors.teal800 },
  stale: {
    flexDirection: "row", alignItems: "center", gap: Space.sm, padding: Space.sm,
    borderRadius: Radius.sm, backgroundColor: Colors.amber100,
  },
});
