import { usePets } from "@/providers/PetProvider";
import { useSaveAction } from "@/hooks/useSaveAction";
import { Link } from "expo-router";
import { Pressable, Text } from "react-native";
import Colors, { Fonts } from "@/constants/colors";
import { guideAction, fromCatalog } from "@/lib/integrative/guideCatalog";

// Only attached to an eligible, already-reviewed offer. Never copy a dynamic
// URL, product description or unreviewed ingredients to the saved list.
export function SavePick({ page }: { page?: string | null }) {
  const { selectedPet, routine, saveRoutine } = usePets();
  const { saving, saveError, runSave } = useSaveAction("Couldn’t save this item. Please try again.");
  const item = fromCatalog.find((p) => p.source === page);
  if (!item || !selectedPet || guideAction(item, selectedPet) === "avoid") return null;
  if (routine?.saved.includes(item.id))
    return (
      <Link
        href="/shopping-guide?part=list"
        style={{ ...Fonts.h3, color: Colors.teal800, paddingVertical: 12 }}
      >
        Saved · Open my list →
      </Link>
    );
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={"Save " + item.name + " to my list"}
        disabled={saving}
        style={{ paddingVertical: 12 }}
        onPress={() =>
          void runSave(() =>
            saveRoutine((p) => (p.saved.includes(item.id) ? p : { ...p, saved: [...p.saved, item.id] })),
          )
        }
      >
        <Text style={{ ...Fonts.h3, color: Colors.teal800 }}>{saving ? "Saving…" : "Save to my list"}</Text>
      </Pressable>
      {saveError && (
        <Text accessibilityRole="alert" style={Fonts.body}>
          {saveError}
        </Text>
      )}
    </>
  );
}
