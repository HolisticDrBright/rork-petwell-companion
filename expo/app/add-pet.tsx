import { PetPlanNotice } from "@/components/PetPlanNotice";
import { petAccessMessage } from "@/lib/purchases/preview";
import { getUserId } from "@/lib/backend";
import { FocusPicker } from "@/components/home/WeeklyFocus";
import { validGoals } from "@/lib/wellnessFocus";
import { EmergencyHelp } from "@/components/EmergencyHelp";
import { METRIC_ERROR, METRIC_HINT, profileMetrics } from "@/lib/petValidation";
import { Image } from "expo-image";
import { choosePhotoSource, pickPhoto as selectPhoto } from "@/lib/pickPhoto";
import { Stack, useRouter } from "expo-router";
import { Camera, Cat, Dog, PawPrint } from "lucide-react-native";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { FormScrollView } from "@/components/FormScrollView";
import { PrimaryButton } from "@/components/ui";
import Colors, { Fonts, Radius, Space, cardShadow } from "@/constants/colors";
import { BREED_FIT_GUIDANCE_LABEL, type BreedFitRow } from "@/lib/food/breedFit";
import { usePets } from "@/providers/PetProvider";
import { breedFitService } from "@/services/breedFitService";
import { petsService } from "@/services/petsService";
import { requireUserId } from "@/lib/backend";
import { PRO_SALES_ENABLED } from "@/lib/purchases/config";
import { checkHousehold } from "@/services/householdAccess";

function Field({
  label,
  placeholder,
  value,
  onChange,
  keyboard,
  error,
  onBlur,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
  keyboard?: "default" | "numeric";
  error?: string;
  onBlur?: () => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        onBlur={onBlur}
        placeholder={placeholder}
        placeholderTextColor={Colors.inkFaint}
        keyboardType={keyboard ?? "default"}
        accessibilityLabel={label}
        style={[styles.input, error ? styles.inputError : null]}
      />
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

export default function AddPetScreen() {
  const { mode } = usePets();
  return <PetDraft key={getUserId() ?? mode} />;
}

function PetDraft() {
  const router = useRouter();
  const { addPet, mode, hasPets, pendingGoals } = usePets();
  const [goals,setGoals] = useState(() => validGoals(hasPets ? [] : pendingGoals));
  const [species, setSpecies] = useState<"dog" | "cat">("dog");
  const [name, setName] = useState<string>("");
  const [breed, setBreed] = useState<string>("");
  const [age, setAge] = useState<string>("");
  const [weight, setWeight] = useState<string>("");
  const [sex,setSex] = useState<"male"|"female"|undefined>();
  const [allergies,setAllergies] = useState("");
  const [medications,setMedications] = useState("");
  const [conditions, setConditions] = useState<string>("");
  const [photo, setPhoto] = useState<string>("");
  const [touched, setTouched] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [needsPlan, setNeedsPlan] = useState(false);
  const clearPlanError = useCallback(() => {
    if (needsPlan) { setNeedsPlan(false); setSaveError(null); }
  },[needsPlan]);
  const [saving, setSaving] = useState<boolean>(false);
  const savingRef = useRef(false);
  const uploadedPhoto = useRef<{ uri: string; path: string; ownerId: string } | null>(null);
  const [breedFit, setBreedFit] = useState<BreedFitRow | null>(null);

  // Breed-aware nutrition context (WSAVA general guidance), debounced as they type.
  useEffect(() => {
    let alive = true;
    const handle = setTimeout(() => {
      breedFitService
        .getBreedFit(breed, species)
        .then((row) => {
          if (alive) setBreedFit(row);
        })
        .catch(() => {});
    }, 400);
    return () => {
      alive = false;
      clearTimeout(handle);
    };
  }, [breed, species]);

  const nameError = touched && name.trim().length === 0;
  const { valid: validMetrics, ageYears, weightLb } = profileMetrics(age, weight);
  const canSave = name.trim().length > 0 && !saving && validMetrics;

  const pickPhoto = useCallback(() => {
    choosePhotoSource("Pet photo", async (source) => {
      const asset = await selectPhoto(source, true);
      if (asset) setPhoto(asset.uri);
    });
  }, []);

  const handleSave = useCallback(async () => {
    setTouched(true);
    if (!canSave || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    setNeedsPlan(false);
    try {
      const account = mode === "remote" ? requireUserId() : null;
      if (account && PRO_SALES_ENABLED) {
        const access = await checkHousehold().catch(() => null);
        if (!access) {
          setSaveError("Couldn’t verify your plan. Your pet details are still here. Please try again.");
          return;
        }
        if (!access.canAdd) {
          setNeedsPlan(true);
          setSaveError(petAccessMessage(access) + " Your pet details are still here.");
          return;
        }
      }
      let savedPhoto = photo || undefined;
      if (mode === "remote" && photo) {
        const ownerId = requireUserId();
        const uploaded = uploadedPhoto.current;
        if (uploaded?.uri === photo && uploaded.ownerId === ownerId) {
          savedPhoto = uploaded.path;
        } else {
          savedPhoto = await petsService.uploadPetPhoto(photo);
          uploadedPhoto.current = { uri: photo, path: savedPhoto, ownerId };
        }
        if (requireUserId() !== ownerId) throw new Error("The signed-in account changed.");
      }

      if (account && account !== requireUserId()) throw new Error("Account changed");
      await addPet({
        name: name.trim(),
        species,
        breed: breed.trim(),
        ageYears,
        weightLb,
        photo: savedPhoto,
        sex,
        allergies: allergies.split(/[,\n]/).map(s=>s.trim()).filter(Boolean),
        medications: medications.split(/\n/).map(s=>s.trim()).filter(Boolean),
        conditions: conditions.split(/[,\n]/).map((item) => item.trim()).filter(Boolean),
      }, goals);
      router.replace("/");
    } catch (error) {
      if ((error as {message?:string})?.message === "PETWELL_PLAN_REQUIRED") {
        setNeedsPlan(true);
        setSaveError("Check your plan before adding this pet. Your details are still here.");
        return;
      }
      setSaveError("Couldn’t save your pet. Your details are still here — please try again.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [canSave, addPet, mode, name, species, breed, age, weight, photo, conditions, sex, allergies, medications, goals, ageYears, weightLb, router]);

  return (
    <FormScrollView
      style={styles.container}
      contentContainerStyle={{ padding: Space.md, paddingBottom: 50 }}
      showsVerticalScrollIndicator={false}
    >
      <Stack.Screen options={{ title: "Add a pet" }} />

      <EmergencyHelp />
      {mode === "remote" && PRO_SALES_ENABLED && <PetPlanNotice onChecked={clearPlanError}/>}
      <Pressable
        style={styles.photoPick}
        onPress={pickPhoto}
        accessibilityRole="button"
        accessibilityLabel={photo ? "Change pet photo" : "Add a pet photo"}
      >
        <View style={styles.photoCircle}>
          {photo ? (
            <Image source={{ uri: photo }} style={styles.photoImg} contentFit="cover" />
          ) : (
            <PawPrint size={32} color={Colors.teal700} />
          )}
          <View style={styles.photoBadge}>
            <Camera size={13} color="#fff" />
          </View>
        </View>
        <Text style={styles.photoText}>{photo ? "Change photo" : "Add a photo"}</Text>
      </Pressable>

      <Text style={styles.label}>Species</Text>
      <View style={styles.speciesRow}>
        <Pressable
          onPress={() => setSpecies("dog")}
          accessibilityRole="button"
          accessibilityLabel="Dog"
          accessibilityState={{ selected: species === "dog" }}
          style={[styles.speciesBtn, species === "dog" && styles.speciesActive]}
        >
          <Dog size={22} color={species === "dog" ? "#fff" : Colors.teal700} />
          <Text style={[styles.speciesText, species === "dog" && { color: "#fff" }]}>Dog</Text>
        </Pressable>
        <Pressable
          onPress={() => setSpecies("cat")}
          accessibilityRole="button"
          accessibilityLabel="Cat"
          accessibilityState={{ selected: species === "cat" }}
          style={[styles.speciesBtn, species === "cat" && styles.speciesActive]}
        >
          <Cat size={22} color={species === "cat" ? "#fff" : Colors.teal700} />
          <Text style={[styles.speciesText, species === "cat" && { color: "#fff" }]}>Cat</Text>
        </Pressable>
      </View>

      <Field
        label="Name"
        placeholder="e.g. Buddy"
        value={name}
        onChange={setName}
        onBlur={() => setTouched(true)}
        error={nameError ? "Please enter a name" : undefined}
      />
      <Field label="Breed / mix" placeholder="e.g. Golden Retriever" value={breed} onChange={setBreed} />
      {breedFit ? (
        <View style={styles.breedFitCard} accessibilityRole="text">
          <Text style={styles.breedFitTitle}>Breed nutrition notes — {breedFit.breed}</Text>
          {breedFit.nutritionConsiderations ? (
            <Text style={styles.breedFitLine}>{breedFit.nutritionConsiderations}</Text>
          ) : null}
          {breedFit.nutrientsToDiscuss ? (
            <Text style={styles.breedFitLine}>Worth discussing with your vet: {breedFit.nutrientsToDiscuss}</Text>
          ) : null}
          <Text style={styles.breedFitLabel}>{BREED_FIT_GUIDANCE_LABEL}</Text>
        </View>
      ) : null}
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Field label="Age (years)" placeholder="5" value={age} onChange={setAge} keyboard="numeric" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Weight (lb)" placeholder="71" value={weight} onChange={setWeight} keyboard="numeric" />
        </View>
      </View>

      <Text style={styles.sectionHint}>{METRIC_HINT}</Text>
      {!validMetrics && <Text accessibilityRole="alert">{METRIC_ERROR}</Text>}
      <Text style={styles.sectionTitle}>Health background</Text>
      <Text style={styles.sectionHint}>Sex</Text>
      <View style={{flexDirection:"row", gap:8, flexWrap:"wrap"}}>{([undefined,"female","male"] as const).map(value => <Pressable key={value ?? "unknown"} accessibilityRole="radio" accessibilityState={{checked:sex===value}} onPress={()=>setSex(value)} style={{backgroundColor:sex===value?Colors.teal800:Colors.cream2,borderRadius:14,padding:14}}><Text style={{color:sex===value?"white":Colors.ink}}>{value === "male" ? "Male" : value === "female" ? "Female" : "Unknown"}</Text></Pressable>)}</View>
      <Text style={styles.sectionHint}>Known food and other allergies, separated by commas</Text>
      <TextInput style={styles.input} accessibilityLabel="Allergies" placeholder="e.g. Duck, fish" value={allergies} onChangeText={setAllergies} />
      <Text style={styles.sectionHint}>Current medications, one per line</Text>
      <TextInput style={styles.input} multiline accessibilityLabel="Current medications" value={medications} onChangeText={setMedications} />
      <Text style={styles.sectionHint}>Known conditions, separated by commas</Text>
      <TextInput
        value={conditions}
        onChangeText={setConditions}
        placeholder="e.g. Itchy skin, arthritis"
        placeholderTextColor={Colors.inkFaint}
        multiline
        style={[styles.input, styles.multiline]}
      />

      <Text style={styles.sectionTitle}>Weekly goals · optional</Text>
      <FocusPicker selected={goals} onChange={setGoals} />
      {saveError ? <Text accessibilityRole="alert" style={styles.errorText}>{saveError}</Text> : null}
      {needsPlan && <PrimaryButton label="Review my plan" variant="outline" onPress={() => router.push({pathname:"/premium",params:{from:"add-pet"}})} />}
      <PrimaryButton
        testID="add-pet-save"
        label={saving ? "Saving…" : "Save pet"}
        variant="coral"
        onPress={handleSave}
        accessibilityHint="Saves this pet and syncs it across your screens"
        style={[{ marginTop: Space.xl }, !canSave && { opacity: 0.6 }]}
      />
      <Text style={styles.note}>Your pet is saved to Petwell and synced across your screens.</Text>
    </FormScrollView>
  );
}

const styles = StyleSheet.create({
  breedFitCard: {
    backgroundColor: Colors.teal50,
    borderRadius: Radius.md,
    padding: Space.sm,
    gap: 4,
    marginTop: -6,
    marginBottom: Space.sm,
  },
  breedFitTitle: { ...Fonts.small, fontWeight: "800", color: Colors.teal800 },
  breedFitLine: { ...Fonts.small, color: Colors.teal900, lineHeight: 18 },
  breedFitLabel: { ...Fonts.tiny, color: Colors.inkFaint, lineHeight: 15, marginTop: 2 },
  container: { flex: 1, backgroundColor: Colors.cream },
  photoPick: { alignItems: "center", gap: 8, marginBottom: Space.lg },
  photoCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: Colors.teal50,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: Colors.teal100,
  },
  photoImg: { width: 96, height: 96, borderRadius: 48 },
  photoBadge: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Colors.teal700,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: Colors.cream,
  },
  photoText: { ...Fonts.small, color: Colors.teal700 },
  inputError: { borderWidth: 1.5, borderColor: Colors.coral500 },
  errorText: { ...Fonts.small, color: Colors.coral600, marginTop: 6 },
  label: { ...Fonts.h3, marginBottom: 8 },
  speciesRow: { flexDirection: "row", gap: Space.sm, marginBottom: Space.md },
  speciesBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    paddingVertical: 16,
    borderWidth: 1.5,
    borderColor: Colors.hairline,
  },
  speciesActive: { backgroundColor: Colors.teal700, borderColor: Colors.teal700 },
  speciesText: { ...Fonts.h3, color: Colors.teal700 },
  field: { marginBottom: Space.md },
  fieldLabel: { ...Fonts.h3, marginBottom: 8 },
  input: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Space.md,
    fontSize: 15,
    color: Colors.ink,
    ...cardShadow,
  },
  multiline: { minHeight: 90, textAlignVertical: "top", marginTop: 8 },
  row: { flexDirection: "row", gap: Space.sm },
  sectionTitle: { ...Fonts.h2, marginTop: Space.sm },
  sectionHint: { ...Fonts.small, marginTop: 2 },
  note: { ...Fonts.small, color: Colors.inkFaint, textAlign: "center", marginTop: 10 },
});
