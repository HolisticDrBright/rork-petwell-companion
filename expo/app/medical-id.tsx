import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { FormScrollView } from "@/components/FormScrollView";
import { MedicalIdCardView, StaleCardNote } from "@/components/MedicalIdCardView";
import { NoPetSelected } from "@/components/NoPetSelected";
import { Card, LoadFailed, PrimaryButton } from "@/components/ui";
import Colors, { Fonts, Radius, Space } from "@/constants/colors";
import { SECTION_LABELS } from "@/lib/careCircle";
import {
  BLOOD_TYPE_OPTIONS,
  MEDICAL_ID_LIMITS,
  cleanMedicalIdDraft,
  draftFromCard,
  walletCardHtml,
  type MedicalIdCard,
  type MedicalIdDraft,
} from "@/lib/medicalId";
import { exportReportPdf, shareReport } from "@/lib/report/export";
import { usePets } from "@/providers/PetProvider";
import {
  medicalIdKey,
  medicalIdLinkKey,
  medicalIdService,
  medicalIdSharingAvailable,
  type MedicalIdLink,
} from "@/services/medicalIdService";

/**
 * One tap at a time, with the failure said in the words of the thing that
 * failed. "Couldn't save" is the wrong thing to read when a print did not open.
 */
function useAction() {
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = useCallback(async (action: () => Promise<void>, failure: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setProblem(null);
    try { await action(); }
    catch { setProblem(failure); }
    finally { inFlight.current = false; setBusy(false); }
  }, []);
  return { busy, problem, run, setProblem };
}

function Field({ label, value, onChangeText, placeholder, maxLength, multiline, keyboardType }: {
  label: string; value: string; onChangeText: (text: string) => void; placeholder?: string; maxLength: number;
  multiline?: boolean; keyboardType?: "default" | "phone-pad";
}) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={Fonts.small}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        style={[styles.input, multiline && { minHeight: 72, textAlignVertical: "top" }]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={Colors.inkFaint}
        maxLength={maxLength}
        multiline={multiline}
        keyboardType={keyboardType}
        autoCorrect={false}
      />
    </View>
  );
}

function Editor({ petId, card, close }: { petId: string; card: MedicalIdCard; close: () => void }) {
  const query = useQueryClient();
  const { busy, problem, run, setProblem } = useAction();
  const [draft, setDraft] = useState<MedicalIdDraft>(() => draftFromCard(card));
  const L = MEDICAL_ID_LIMITS;
  const set = <K extends keyof MedicalIdDraft>(key: K, value: MedicalIdDraft[K]) => setDraft(previous => ({ ...previous, [key]: value }));
  const setVet = (key: "primary_vet" | "emergency_vet", part: "name" | "phone" | "address", value: string) =>
    setDraft(previous => ({ ...previous, [key]: { ...previous[key], [part]: value } }));
  const setContact = (index: number, part: "name" | "phone" | "relation", value: string) =>
    setDraft(previous => ({ ...previous, owner_contacts: previous.owner_contacts.map((row, i) => (i === index ? { ...row, [part]: value } : row)) }));

  const save = () => {
    const cleaned = cleanMedicalIdDraft(draft);
    if (!cleaned.ok) { setProblem(cleaned.error); return; }
    void run(async () => {
      query.setQueryData(medicalIdKey(petId), await medicalIdService.save(petId, cleaned.fields));
      close();
    }, "Couldn’t save the Medical ID. Your changes are still here. Check your connection and try again.");
  };

  return (
    <Card style={styles.block}>
      <Text style={Fonts.h3}>Edit Medical ID</Text>
      <Text style={Fonts.small}>
        Only what Petwell doesn’t already know goes here. Conditions, allergies, medications and vaccines are read from {card.pet.name}’s
        profile, schedules and records, so there is nothing to keep in step.
      </Text>

      <Field label="Blood type" value={draft.blood_type} onChangeText={text => set("blood_type", text)} placeholder="If your vet has told you" maxLength={L.bloodType} />
      <View style={styles.chips}>
        {BLOOD_TYPE_OPTIONS[card.pet.species].map(option => (
          <Pressable key={option} accessibilityRole="button" accessibilityLabel={`Blood type ${option}`} accessibilityState={{ selected: draft.blood_type === option }}
            onPress={() => set("blood_type", option)} style={[styles.chip, draft.blood_type === option && styles.chipOn]}>
            <Text style={Fonts.small}>{option}</Text>
          </Pressable>
        ))}
      </View>
      <Field label="Microchip number" value={draft.microchip_number} onChangeText={text => set("microchip_number", text)} maxLength={L.microchip} />

      {(["primary_vet", "emergency_vet"] as const).map(key => {
        const title = key === "primary_vet" ? "Primary vet" : "Emergency vet";
        return (
          <View key={key} style={styles.group}>
            <Text style={Fonts.h3}>{title}</Text>
            <Field label={`${title} name`} value={draft[key].name} onChangeText={text => setVet(key, "name", text)} maxLength={L.name} />
            <Field label={`${title} phone`} value={draft[key].phone} onChangeText={text => setVet(key, "phone", text)} maxLength={L.phone} keyboardType="phone-pad" />
            <Field label={`${title} address`} value={draft[key].address} onChangeText={text => setVet(key, "address", text)} maxLength={L.address} />
          </View>
        );
      })}

      <View style={styles.group}>
        <Text style={Fonts.h3}>Who to call</Text>
        <Text style={Fonts.small}>Up to {L.contacts} people. Anyone you share this card with sees these numbers.</Text>
        {draft.owner_contacts.map((contact, index) => (
          <View key={index} style={styles.contact}>
            <Field label={`Contact ${index + 1} name`} value={contact.name} onChangeText={text => setContact(index, "name", text)} maxLength={L.name} />
            <Field label={`Contact ${index + 1} phone`} value={contact.phone} onChangeText={text => setContact(index, "phone", text)} maxLength={L.phone} keyboardType="phone-pad" />
            <Field label={`Contact ${index + 1} relation`} value={contact.relation} onChangeText={text => setContact(index, "relation", text)}
              placeholder="Owner, partner, neighbour…" maxLength={L.relation} />
            <PrimaryButton label={`Remove contact ${index + 1}`} variant="ghost" disabled={busy}
              onPress={() => set("owner_contacts", draft.owner_contacts.filter((_, i) => i !== index))} />
          </View>
        ))}
        {draft.owner_contacts.length < L.contacts ? (
          <PrimaryButton label="Add a contact" variant="outline" disabled={busy}
            onPress={() => set("owner_contacts", [...draft.owner_contacts, { name: "", phone: "", relation: "" }])} />
        ) : null}
      </View>

      <Field label="Note" value={draft.notes} onChangeText={text => set("notes", text)} maxLength={L.notes} multiline
        placeholder="Anything a vet or sitter should know first" />

      {problem ? <Text accessibilityRole="alert" style={styles.problem}>{problem}</Text> : null}
      <PrimaryButton label={busy ? "Saving…" : "Save Medical ID"} disabled={busy} onPress={save} testID="medical-id-save" />
      <PrimaryButton label="Cancel" variant="outline" disabled={busy} onPress={close} />
    </Card>
  );
}

function Sharing({ petId, petName, link }: { petId: string; petName: string; link: MedicalIdLink | null }) {
  const query = useQueryClient();
  const { busy, problem, run } = useAction();
  const [confirmOff, setConfirmOff] = useState(false);
  const available = medicalIdSharingAvailable();

  return (
    <Card style={styles.block}>
      <Text style={Fonts.h3}>Share link</Text>
      {link ? (
        <>
          <Text style={Fonts.small}>
            Sharing is on. Anyone who has this link, or scans the code on a printed card, can read {petName}’s card without signing in,
            including your contact numbers. It shows the card as it is now and keeps working until you turn it off.
          </Text>
          {link.url ? <Text selectable style={styles.link} testID="medical-id-link">{link.url}</Text>
            : <Text style={Fonts.small}>This build can’t display the link, but you can still turn it off.</Text>}
          {link.url ? (
            <PrimaryButton label="Send link" variant="outline" disabled={busy} onPress={() => run(async () => {
              if (await shareReport(`${petName}’s Pet Medical ID: ${link.url}`, `${petName}’s Pet Medical ID`) === "none") throw new Error("share");
            }, "Couldn’t open sharing. You can still copy the link above.")} />
          ) : null}
          <PrimaryButton label={confirmOff ? "Confirm: turn off link" : "Turn off link"} variant="outline" disabled={busy}
            accessibilityHint="Printed cards with this code will stop working"
            onPress={() => {
              if (!confirmOff) { setConfirmOff(true); return; }
              void run(async () => {
                await medicalIdService.revoke(petId);
                query.setQueryData(medicalIdLinkKey(petId), null);
                setConfirmOff(false);
              }, "Couldn’t turn the link off. It is still working. Check your connection and try again.");
            }} />
          {confirmOff ? <Text style={Fonts.small}>The link stops working at once, and so does the code on any card you printed. Turning sharing on again makes a new link.</Text> : null}
        </>
      ) : available ? (
        <>
          <Text style={Fonts.small}>
            Sharing is off. A link lets anyone who has it read this card without signing in, including your contact numbers.
            It never expires on its own; you can turn it off whenever you like. Turning it on also adds a scannable code to the printed card.
          </Text>
          <PrimaryButton label="Turn on share link" disabled={busy} testID="medical-id-share-on" onPress={() => run(async () => {
            query.setQueryData(medicalIdLinkKey(petId), await medicalIdService.share(petId));
          }, "Couldn’t turn sharing on. Check your connection and try again.")} />
        </>
      ) : (
        <Text style={Fonts.small}>This build can’t create share links yet. You can still print the card; it will have no code on it.</Text>
      )}
      {problem ? <Text accessibilityRole="alert" style={styles.problem}>{problem}</Text> : null}
    </Card>
  );
}

export default function MedicalIdScreen() {
  const router = useRouter();
  const query = useQueryClient();
  const { selectedPet, mode } = usePets();
  const id = selectedPet?.id ?? "";
  const remote = mode === "remote";
  const [editing, setEditing] = useState(false);
  const { busy, problem, run } = useAction();

  const card = useQuery({ queryKey: medicalIdKey(id), queryFn: () => medicalIdService.card(id), enabled: !!id && remote, refetchOnMount: "always", retry: false });
  // A pet someone else shares with you is in your pet list too, so this screen
  // opens for it. The card says whether you are its owner; only the owner is
  // offered edit, share and print, and only the owner's phone asks for the link.
  const owner = card.data?.can_edit === true;
  const link = useQuery({ queryKey: medicalIdLinkKey(id), queryFn: () => medicalIdService.link(id), enabled: !!id && remote && owner, refetchOnMount: "always" });

  if (!selectedPet) return <NoPetSelected />;

  // Read the card and the link again at the moment of printing: the paper should
  // show the pet as it is now, not as it was when this screen opened.
  const print = () => run(async () => {
    const [fresh, live] = await Promise.all([medicalIdService.card(id), medicalIdService.link(id)]);
    if (!fresh) throw new Error("print");
    query.setQueryData(medicalIdKey(id), fresh);
    query.setQueryData(medicalIdLinkKey(id), live);
    // An iPhone's PDF renderer counts 72 units to the inch where everything else
    // counts 96. Told which, the card comes out the size of a payment card on both.
    const html = walletCardHtml(fresh, { shareUrl: live?.url ?? null, generatedAt: new Date(), unitsPerInch: Platform.OS === "ios" ? 72 : 96 });
    if (await exportReportPdf(html, "petwell-medical-id") === "none") throw new Error("print");
  }, "Couldn’t open the printable card. Check your connection and try again.");

  return (
    <FormScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: "Medical ID" }} />
      {!remote ? (
        <Card style={styles.block}>
          <Text style={Fonts.h3}>{selectedPet.name}’s Medical ID</Text>
          <Text style={Fonts.bodySoft}>Sign in to set up a Medical ID. It is kept with your account so it is there on any phone you sign in on.</Text>
        </Card>
      ) : card.data === null ? (
        // The answer was "not shared", which is different from no answer.
        <Card style={styles.block}>
          <Text style={Fonts.h3}>{selectedPet.name}’s Medical ID isn’t shared with you</Text>
          <Text style={Fonts.bodySoft}>
            The owner decides who sees it. Ask them to turn on “{SECTION_LABELS.vet_emergency_contacts.label}” for you in their Care Circle.
          </Text>
        </Card>
      ) : !card.data ? (
        card.isError
          ? <LoadFailed title="Couldn’t load the Medical ID" onRetry={() => { void card.refetch(); }} />
          : <Text style={Fonts.small}>Loading the Medical ID…</Text>
      ) : !owner ? (
        <>
          {card.isError ? <StaleCardNote loadedAt={card.dataUpdatedAt} onRetry={() => { void card.refetch(); }} /> : null}
          <MedicalIdCardView card={card.data} />
          <Text style={Fonts.small} testID="medical-id-read-only">
            Shared with you by {selectedPet.name}’s owner. Only the owner can change, share or print this card.
          </Text>
        </>
      ) : editing ? (
        <Editor petId={id} card={card.data} close={() => setEditing(false)} />
      ) : (
        <>
          {/* A refresh that fails leaves the card where it is: this screen may be
              in front of a vet at the moment the signal drops. */}
          {card.isError ? <StaleCardNote loadedAt={card.dataUpdatedAt} onRetry={() => { void card.refetch(); }} /> : null}
          <MedicalIdCardView card={card.data} />
          <PrimaryButton label="Edit Medical ID" variant="outline" onPress={() => setEditing(true)} testID="medical-id-edit" />
          <Card style={styles.block}>
            <Text style={Fonts.h3}>Where the rest comes from</Text>
            <Text style={Fonts.small}>
              Conditions and allergies come from {selectedPet.name}’s profile. Medications come from medication schedules and the profile.
              Vaccines come from Records. Change them there and this card follows.
            </Text>
            <PrimaryButton label="Medication schedules" variant="ghost" onPress={() => router.push("/care-schedules")} />
            <PrimaryButton label="Records" variant="ghost" onPress={() => router.push("/(tabs)/records")} />
          </Card>
          <Card style={styles.block}>
            <Text style={Fonts.h3}>Wallet card</Text>
            <Text style={Fonts.small}>A card the size of a payment card, to cut out and fold. It prints what is recorded right now and says the date.</Text>
            <PrimaryButton label={busy ? "Preparing…" : "Print wallet card"} variant="outline" disabled={busy} onPress={print} testID="medical-id-print" />
            {problem ? <Text accessibilityRole="alert" style={styles.problem}>{problem}</Text> : null}
          </Card>
          {link.isError ? (
            <Card style={styles.block}>
              <Text style={Fonts.h3}>Share link</Text>
              <Text style={Fonts.small}>Couldn’t check whether sharing is on.</Text>
              <PrimaryButton label="Check again" variant="outline" onPress={() => { void link.refetch(); }} />
            </Card>
          ) : link.isPending ? null : <Sharing petId={id} petName={selectedPet.name} link={link.data ?? null} />}
        </>
      )}
    </FormScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.cream },
  content: { padding: Space.md, paddingBottom: Space.xl, gap: Space.md },
  block: { gap: Space.sm },
  group: { gap: Space.sm, marginTop: Space.sm },
  contact: { gap: Space.sm, paddingTop: Space.sm, borderTopColor: Colors.hairline, borderTopWidth: 1 },
  input: { ...Fonts.body, padding: Space.sm, borderColor: Colors.hairline, borderWidth: 1, borderRadius: Radius.md, backgroundColor: Colors.surface },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: Space.xs },
  chip: { borderColor: Colors.hairline, borderWidth: 1, paddingVertical: Space.xs, paddingHorizontal: Space.sm, borderRadius: Radius.md },
  chipOn: { backgroundColor: Colors.teal50, borderColor: Colors.teal700 },
  link: { ...Fonts.small, color: Colors.teal800 },
  problem: { ...Fonts.small, color: Colors.red600 },
});
