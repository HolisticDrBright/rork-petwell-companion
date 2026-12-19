import { Stack } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Colors, { Fonts, Radius, Space } from "@/constants/colors";
import { PHOTO_QUESTIONS, type PhotoAnswer, type PhotoScreen, type QuestionId } from "@/lib/ai/photoSafety";

const choices = [["yes", "Yes"], ["no", "No"], ["unsure", "Not sure"]] as const;

export function PhotoQuestions({ pet, answers, answer }: {
  pet: string;
  answers: PhotoScreen["answers"];
  answer: (id: QuestionId, value: PhotoAnswer) => void;
}) {
  const count = Object.keys(answers).length;
  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ headerShown: true, title: "Before the photo check" }} />
      <Text style={Fonts.h2} accessibilityRole="header">Any warning signs for {pet}?</Text>
      <Text style={styles.urgent}>If this could be an emergency, contact an emergency vet now. Don’t wait for a photo result.</Text>
      <Text style={Fonts.body}>Answer from what you’ve already noticed. Don’t force your pet’s mouth open. Photos can miss emergencies, especially changes in gum color.</Text>
      <Text style={Fonts.bodySoft} accessibilityLiveRegion="polite">{count} of {PHOTO_QUESTIONS.length} answered · Yes or Not sure opens emergency help immediately.</Text>
      {PHOTO_QUESTIONS.map(({ id, text }, index) => (
        <View key={id} style={styles.question}>
          <Text style={Fonts.body}>{index + 1}. {text}</Text>
          <View style={styles.options}>
            {choices.map(([value, label]) => {
              const selected = answers[id] === value;
              return (
                <Pressable key={value} testID={"photo-" + id + "-" + value}
                  accessibilityRole="radio" accessibilityLabel={text + " " + label}
                  accessibilityState={{ checked: selected }}
                  style={[styles.option, selected && styles.selected]} onPress={() => answer(id, value)}>
                  <Text style={[styles.choice, selected && {color: "#fff"}]}>{selected ? "✓ " : ""}{label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
      <Text style={Fonts.bodySoft}>Answer every question to continue. No photo is sent for analysis until you choose to read it.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { backgroundColor: Colors.surface },
  content: { padding: Space.md, gap: Space.md, paddingBottom: 52 },
  urgent: { ...Fonts.body, color: Colors.red600, fontWeight: "700" },
  question: { gap: Space.sm, borderTopWidth: 1, borderColor: Colors.hairline, paddingTop: Space.md },
  options: { flexDirection: "row", gap: Space.sm, flexWrap: "wrap" },
  option: { flexGrow: 1, minWidth: 76, minHeight: 48, padding: 10, borderWidth: 1, borderRadius: Radius.md, borderColor: Colors.teal700, justifyContent: "center" },
  selected: { backgroundColor: Colors.teal700 },
  choice: { ...Fonts.body, textAlign: "center", color: Colors.teal800, fontWeight: "700" },
});
