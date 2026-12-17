import { Link, Stack, useLocalSearchParams } from "expo-router";
import { Cat, Dog, Lightbulb } from "lucide-react-native";
import React, { useState } from "react";
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { AffiliateDisclosure } from "@/components/AffiliateDisclosure";
import { CarePause } from "@/components/CarePause";
import { FormScrollView } from "@/components/FormScrollView";
import { NoPetSelected } from "@/components/NoPetSelected";
import { Card } from "@/components/ui";
import Colors, { Fonts, Radius, Space } from "@/constants/colors";
import { useCareWarning } from "@/hooks/useCareWarning";
import { useSaveAction } from "@/hooks/useSaveAction";
import {
  concerns,
  fromCatalog,
  guide,
  guideAction,
  guideAlert,
  type Concern,
  type GuideItem,
} from "@/lib/integrative/guideCatalog";
import { holdCopy } from "@/lib/integrative/eligibility";
import {
  emptyRoutine,
  followUp,
  nextCheck,
  overlaps,
  perDay,
  type Label,
  type Routine,
  type Trial,
} from "@/lib/integrative/routine";
import { shoppingLink } from "@/lib/integrative/shopping";
import { usePets } from "@/providers/PetProvider";
import type { Pet } from "@/types/pet";

const tabs = ["Explore", "My list", "Labels", "Follow-ups"] as const;
type Tab = (typeof tabs)[number];
type Save = (change: (prior: Routine) => Routine, done?: () => void) => void;
function Button({
  label,
  press,
  active,
  disabled,
  primary,
}: {
  label: string;
  press: () => void;
  active?: boolean;
  disabled?: boolean;
  primary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      onPress={press}
      style={({ pressed }) => [s.button, (primary || active) && s.fill, (pressed || disabled) && s.dim]}
    >
      <Text style={[s.buttonText, (primary || active) && s.white]}>{label}</Text>
    </Pressable>
  );
}
function Field({
  label,
  value,
  set,
  numeric,
  multi,
}: {
  label: string;
  value: string;
  set: (v: string) => void;
  numeric?: boolean;
  multi?: boolean;
}) {
  return (
    <View style={{ flexGrow: 1, flexShrink: 1, gap: 5 }}>
      <Text style={Fonts.small}>{label}</Text>
      <TextInput
        style={[s.input, multi && { minHeight: 80 }]}
        accessibilityLabel={label}
        value={value}
        onChangeText={set}
        keyboardType={numeric ? "decimal-pad" : "default"}
        multiline={multi}
        maxLength={multi ? 3500 : 90}
      />
    </View>
  );
}
export default function ShoppingGuide() {
  const { selectedPet, routineScope, isLoading } = usePets();
  if (isLoading) return <Text style={Fonts.body}>Loading your list…</Text>;
  return selectedPet ? <Guide key={routineScope} pet={selectedPet} /> : <NoPetSelected />;
}

function Guide({ pet }: { pet: Pet }) {
  const { routine = emptyRoutine, saveRoutine, routineToday: today } = usePets();
  const care = useCareWarning();
  const { part } = useLocalSearchParams<{ part?: string }>();
  const [tab, setTab] = useState<Tab>(
    part === "follow" ? "Follow-ups" : part === "list" ? "My list" : "Explore",
  );
  const [topic, setTopic] = useState<Concern>("Enrichment");
  const [linkError, setLinkError] = useState(false);
  const [selected, setSelected] = useState("");
  const [confirm, setConfirm] = useState(false);
  const { runSave, saving, saveError } = useSaveAction(
    "Couldn’t save on this device. Check storage and try again.",
  );
  const save: Save = (change, done) =>
    void runSave(async () => {
      await saveRoutine(change);
      done?.();
    });
  const alert = care.alert || guideAlert(pet);
  if (alert) return <CarePause label={alert} />;
  const hold = care.unavailable ? "history" : care.hold;
  const saved = [...guide, ...fromCatalog].filter((i) => routine.saved.includes(i.id));
  const eligible = (item: GuideItem) => !hold && guideAction(item, pet, care.medications) !== "avoid";
  const visible = saved.filter(eligible);
  const priced = visible.map((i) => perDay(routine.costs[i.id])).filter((v): v is number => v !== null);
  const total = priced.reduce((a, b) => a + b, 0);
  const options = guide.filter((i) => i.topics.includes(topic) && eligible(i));
  const warnings = guide.filter((i) => i.kind === "Raw" && i.topics.includes(topic));
  const ProfileIcon = pet.species === "cat" ? Cat : Dog;
  const due = routine.trials.filter((t) => nextCheck(t, today)?.due).length;
  const toggle = (id: string) =>
    save((prev) => {
      if (!prev.saved.includes(id)) return { ...prev, saved: [...prev.saved, id] };
      const costs = { ...prev.costs };
      delete costs[id];
      return { ...prev, costs, saved: prev.saved.filter((n) => n !== id) };
    });
  return (
    <FormScrollView key={tab} style={s.screen} contentContainerStyle={s.content}>
      <Stack.Screen options={{ title: "Shopping guide", headerShown: true }} />
      <View style={s.hero}>
        <View style={s.row}>
          <ProfileIcon size={21} color={Colors.teal100}/>
          <Text style={[Fonts.small, s.white]}>{pet.name} · Saved on this device</Text>
        </View>
        <Text style={[Fonts.title, s.white]}>
          {tab === "Explore"
            ? "Shop by concern"
            : tab === "My list"
              ? "Your shortlist"
              : tab === "Labels"
                ? "Check for overlap"
                : "Track a change"}
        </Text>
      </View>
      <View style={s.row}>
        {tabs.map((t) => (
          <Button
            key={t}
            label={t}
            press={() => {
              setTab(t);
              setConfirm(false);
              setSelected("");
            }}
            active={tab === t}
          />
        ))}
      </View>
      {!!due && tab !== "Follow-ups" && (
        <Button
          label={due + " follow-up" + (due === 1 ? "" : "s") + " due"}
          press={() => setTab("Follow-ups")}
        />
      )}
      {saving && (
        <Text accessibilityLiveRegion="polite" style={Fonts.small}>
          Saving…
        </Text>
      )}
      {saveError && (
        <Text accessibilityRole="alert" style={s.notice}>
          {saveError}
        </Text>
      )}
      {hold && (
        <View style={s.warn}>
          <Text style={Fonts.h3}>Shopping paused</Text>
          <Text style={Fonts.body}>{holdCopy[hold]}</Text>
          <Link href="/health-history" style={s.link}>
            Review health history →
          </Link>
        </View>
      )}
      {!hold && (tab === "Explore" || tab === "My list") && (
        <>
          <Text style={Fonts.small}>Based on recorded age, species and history. Check changes with your vet.</Text>
          {(pet.ageYears < 1 || pet.conditions.length > 0 || pet.status !== "stable") && (
            <Text style={s.notice}>
              Age or health details limit these options. Ask your vet before changing this routine.
            </Text>
          )}
          {tab === "Explore" ? (
            <>
              <View style={s.row}>
                {(Object.keys(concerns) as Concern[]).map((c) => (
                  <Button
                    key={c}
                    label={c}
                    active={c === topic}
                    press={() => {
                      setTopic(c);
                      setLinkError(false);
                    }}
                  />
                ))}
              </View>
              <View style={s.idea}>
                <Lightbulb size={20} color={Colors.teal800}/>
                <Text style={[s.tip,{flex:1}]}>{concerns[topic]}</Text>
              </View>
            </>
          ) : (
            <>
              {visible.length === 0 && (
                <Text style={Fonts.body}>
                  No current matches. Save an option in Explore to compare costs here.
                </Text>
              )}
              {visible.length > 0 && (
                <Card style={s.card}>
                  <Text style={Fonts.h3}>If used together · USD</Text>
                  <Text style={Fonts.title}>
                    {priced.length ? money(total) + " / day" : "Enter a price and duration"}
                  </Text>
                  <Text style={Fonts.bodySoft}>
                    {priced.length} of {visible.length} priced
                    {priced.length ? " · " + money(total * 30) + " per 30 days" : ""}. Leave out alternatives
                    when budgeting a routine.
                  </Text>
                  {visible.length > 1 &&
                    visible.map((i) => {
                      const daily = perDay(routine.costs[i.id]);
                      return (
                        <Text key={i.id} style={Fonts.small}>
                          {i.name} · {daily === null ? "No estimate" : money(daily) + " / day"}
                        </Text>
                      );
                    })}
                </Card>
              )}
              {saved.length > visible.length && (
                <Text style={s.notice}>Some saved products are hidden after a health or age check.</Text>
              )}
            </>
          )}
          {linkError && (
            <Text accessibilityRole="alert" style={s.notice}>
              Couldn’t open the link. Try again later.
            </Text>
          )}
          {(tab === "Explore" ? options : visible).map((i) => {
            const offer = shoppingLink(i.page, guideAction(i, pet, care.medications));
            const listed = routine.saved.includes(i.id);
            return (
              <Card key={i.id} style={s.card}>
                <Text style={s.eyebrow}>
                  {i.kind.toUpperCase()} ·{" "}
                  {i.kind === "Activity" ? "NO PURCHASE" : offer ? "CHECK FIT" : "VET REVIEW FIRST"}
                </Text>
                <Text style={Fonts.h2}>{i.name}</Text>
                <Text style={Fonts.body}>{i.why}</Text>
                <Text style={s.notice}>{i.caution}</Text>
                <Text style={Fonts.bodySoft}>Another option · {i.alternative}</Text>
                {i.ingredients && <Text style={Fonts.small}>Selected label items · {i.ingredients}</Text>}
                {offer?.affiliate && <AffiliateDisclosure />}
                {offer?.discount && (
                  <Text selectable style={s.tip}>
                    Verified code {offer.discount.code} · {offer.discount.terms}
                  </Text>
                )}
                {i.kind !== "Activity" && (
                  <View style={s.row}>
                    <Button
                      label={listed ? "Remove from list" : "Save to list"}
                      primary={!listed}
                      press={() => toggle(i.id)}
                    />
                    {offer && (
                      <Pressable
                        accessibilityRole="link"
                        style={s.button}
                        onPress={() => {
                          setLinkError(false);
                          void Linking.openURL(offer.url).catch(() => setLinkError(true));
                        }}
                      >
                        <Text style={s.buttonText}>
                          {offer.affiliate ? "Store · affiliate link ↗" : "View at store ↗"}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                )}
                {tab === "My list" && <CostEditor item={i} routine={routine} save={save} />}
                {listed && (i.ingredients || i.kind === "Catalog") && (
                  <Button
                    label={i.ingredients ? "Compare ingredients" : "Enter label manually"}
                    press={() => setTab("Labels")}
                  />
                )}
                {listed && (i.kind === "Supplement" || i.kind === "Catalog") && (
                  <Button
                    label="Track observations"
                    press={() => {
                      setSelected(i.name);
                      setTab("Follow-ups");
                    }}
                  />
                )}
              </Card>
            );
          })}
          {tab === "Explore" &&
            warnings.map((i) => (
              <View style={s.warn} key={i.id}>
                <Text style={Fonts.h3}>Skip · {i.name}</Text>
                <Text style={Fonts.body}>
                  {i.why} {i.caution} {i.alternative}
                </Text>
                <Pressable
                  accessibilityRole="link"
                  onPress={() =>
                    void Linking.openURL("https://www.cdc.gov/healthy-pets/about/pet-food-safety.html").catch(
                      () => setLinkError(true),
                    )
                  }
                >
                  <Text style={s.link}>CDC pet food safety ↗</Text>
                </Pressable>
              </View>
            ))}
          {!(tab === "Explore" ? options : visible).some(
            (i) => shoppingLink(i.page, guideAction(i, pet, care.medications))?.discount,
          ) && <Text style={Fonts.small}>No verified Petwell discounts for these items.</Text>}
          <AffiliateDisclosure />
        </>
      )}
      {tab === "Labels" && <Labels routine={routine} items={visible} save={save} />}
      {tab === "Follow-ups" && <Tracker routine={routine} save={save} today={today} initial={selected} />}
      <Text style={Fonts.small}>This guide stays on this device. Use Settings → Export all my data to keep a copy.</Text>
      {confirm ? (
        <View style={s.warn}>
          <Text style={Fonts.body}>
            Erase this pet’s list, costs, labels and follow-ups from this device?
          </Text>
          <Button
            label="Erase this guide"
            press={() =>
              save(
                () => emptyRoutine,
                () => {
                  setConfirm(false);
                  setTab("Explore");
                },
              )
            }
          />
          <Button label="Cancel" press={() => setConfirm(false)} />
        </View>
      ) : (
        <Button label="Clear this pet’s guide" press={() => setConfirm(true)} />
      )}
    </FormScrollView>
  );
}

function money(n: number) {
  return n > 0 && n < 0.01 ? "<$0.01" : "$" + n.toFixed(2);
}
function CostEditor({ item, routine, save }: { item: GuideItem; routine: Routine; save: Save }) {
  const prior = routine.costs[item.id];
  const [price, setPrice] = useState(prior?.price ?? "");
  const [days, setDays] = useState(prior?.days ?? "");
  const per = perDay({ price, days });
  return (
    <View style={s.card}>
      <View style={s.row}>
        <Field label="Price in USD" numeric value={price} set={setPrice} />
        <Field label="Days it lasts" numeric value={days} set={setDays} />
      </View>
      {per !== null && <Text style={Fonts.h3}>{money(per)} / day</Text>}
      {(price !== prior?.price || days !== prior?.days) && (
        <Button
          label="Save estimate"
          disabled={per === null}
          press={() => save((p) => ({ ...p, costs: { ...p.costs, [item.id]: { price, days } } }))}
        />
      )}
      {per === null && (
        <Text style={Fonts.small}>Use a price like 24.99 and whole days. No serving size is assumed.</Text>
      )}
    </View>
  );
}

function Labels({ routine, items, save }: { routine: Routine; items: GuideItem[]; save: Save }) {
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const partial = items.filter((i) => !!i.ingredients).map((i) => ({ name: i.name, text: i.ingredients! }));
  const labels: Label[] = [...routine.labels, ...partial];
  const matches = overlaps(labels);
  const duplicate = labels.some((l) => l.name.toLowerCase() === name.trim().toLowerCase());
  return (
    <>
      <Card style={s.card}>
        <Text style={Fonts.body}>
          Add each food, vitamin or supplement once. Saved formulas below contribute only selected
          ingredients. Check the package before relying on a match.
        </Text>
        <Field label="Food or supplement name" value={name} set={setName} />
        <Field label="Ingredients from label" value={text} set={setText} multi />
        {duplicate && <Text style={s.notice}>This label is already included.</Text>}
        <Button
          primary
          label="Add label"
          disabled={!name.trim() || !text.trim() || duplicate}
          press={() =>
            save(
              (p) => ({ ...p, labels: [...p.labels, { name: name.trim(), text: text.trim() }] }),
              () => {
                setName("");
                setText("");
              },
            )
          }
        />
      </Card>
      <View style={matches.length ? s.warn : s.heroLight}>
        <Text style={Fonts.h3}>
          {labels.length < 2
            ? "Add at least two labels"
            : matches.length
              ? "Possible overlap"
              : "No match in the checked groups"}
        </Text>
        {matches.map((m) => (
          <Text key={m.name} style={Fonts.body}>
            {m.name} · {m.sources.join(", ")}
          </Text>
        ))}
        <Text style={Fonts.bodySoft}>
          Checks selected English terms, including vitamins, minerals, oils and probiotics. A shared source
          need not be the same strain or dose. This cannot detect all interactions, excess amounts or safety.
          Review the labels with your vet.
        </Text>
      </View>
      {labels.map((l, index) => (
        <Card key={index} style={s.card}>
          <Text style={Fonts.h3}>{l.name}</Text>
          <Text style={Fonts.bodySoft}>{l.text}</Text>
          {index < routine.labels.length ? (
            <Button
              label="Remove label"
              press={() => save((p) => ({ ...p, labels: p.labels.filter((_, n) => n !== index) }))}
            />
          ) : (
            <Text style={Fonts.small}>Partial label from My list</Text>
          )}
        </Card>
      ))}
    </>
  );
}

function Tracker({
  routine,
  save,
  today,
  initial,
}: {
  routine: Routine;
  save: Save;
  today: string;
  initial: string;
}) {
  const [name, setName] = useState(initial);
  const [target, setTarget] = useState("");
  const [adding, setAdding] = useState(!!initial || !routine.trials.length);
  return (
    <>
      <Text style={Fonts.body}>
        Record a baseline and check back here at 14, 30 and 60 days. Ratings describe what you observed. They
        cannot prove a product caused a change. Contact your vet if signs worsen. Never wait for a check-in.
      </Text>
      {routine.trials.map((t, index) => {
        const next = nextCheck(t, today);
        const change = (fn: (trial: Trial) => Trial) =>
          save((p) => ({ ...p, trials: p.trials.map((v, n) => (n === index ? fn(v) : v)) }));
        return (
          <Card style={s.card} key={index}>
            <Text style={Fonts.h2}>{t.name}</Text>
            <Text style={Fonts.body}>{t.target} · Higher means worse</Text>
            <Text style={Fonts.bodySoft}>
              Baseline · {t.baseline.date} · {t.baseline.score}/10 {t.baseline.note}
            </Text>
            {t.checks.map((c) => (
              <Text key={c.day} style={Fonts.body}>
                Day {c.day} check · {c.date} · {c.score}/10 · Change {c.score > t.baseline.score ? "+" : ""}
                {c.score - t.baseline.score} {c.note}
              </Text>
            ))}
            {next ? (
              <>
                <Text style={s.tip}>
                  Day {next.day} {next.due ? "due" : "on"} {next.date}
                </Text>
                {next.due && (
                  <Rating
                    key={next.day}
                    label="Save check-in"
                    submit={(score, note) => change((v) => followUp(v, today, score, note))}
                  />
                )}
                <Button label="End tracking" press={() => change((v) => ({ ...v, ended: today }))} />
              </>
            ) : (
              <Text style={Fonts.small}>
                {t.ended ? "Tracking ended " + t.ended : "60-day review complete"}
              </Text>
            )}
          </Card>
        );
      })}
      {adding ? (
        <Card style={s.card}>
          <Text style={Fonts.h3}>New observation</Text>
          <Field label="Supplement or routine" value={name} set={setName} />
          <Field label="Sign to track, e.g. scratching" value={target} set={setTarget} />
          <Rating
            label="Save baseline"
            disabled={!name.trim() || !target.trim()}
            submit={(score, note) =>
              save(
                (p) => ({
                  ...p,
                  trials: [
                    ...p.trials,
                    {
                      name: name.trim(),
                      target: target.trim(),
                      baseline: { date: today, score, note, day: 0 },
                      checks: [],
                    },
                  ],
                }),
                () => {
                  setName("");
                  setTarget("");
                  setAdding(false);
                },
              )
            }
          />
        </Card>
      ) : (
        <Button primary label="New observation" press={() => setAdding(true)} />
      )}
    </>
  );
}
function Rating({
  label,
  submit,
  disabled,
}: {
  label: string;
  submit: (score: number, note: string) => void;
  disabled?: boolean;
}) {
  const [score, setScore] = useState<number>();
  const [note, setNote] = useState("");
  return (
    <>
      <Text style={Fonts.body}>Severity · 0 absent to 10 most severe</Text>
      <View style={s.row}>
        {Array.from({ length: 11 }, (_, i) => (
          <Button key={i} label={String(i)} active={score === i} press={() => setScore(i)} />
        ))}
      </View>
      <Field label="Notes (optional)" value={note} set={setNote} multi />
      <Button
        primary
        label={label}
        disabled={disabled || score === undefined}
        press={() => score !== undefined && submit(score, note.trim())}
      />
    </>
  );
}

const s = StyleSheet.create({
  screen: { backgroundColor: Colors.cream, flex: 1 },
  content: { gap: 14, padding: Space.md, paddingBottom: 80 },
  row: { flexDirection: "row", gap: 7, flexWrap: "wrap", alignItems: "center" },
  hero: { gap: 8, backgroundColor: Colors.teal900, borderRadius: Radius.lg, padding: 20 },
  heroLight: { gap: 8, backgroundColor: Colors.teal50, borderRadius: Radius.md, padding: 16 },
  card: { gap: 10 },
  idea: { flexDirection: "row", gap: 10, backgroundColor: Colors.teal100, borderRadius: Radius.md, padding: 14 },
  white: { color: Colors.surface },
  dim: { opacity: 0.55 },
  button: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.teal700,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    minHeight: 44,
    minWidth: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  fill: { backgroundColor: Colors.teal800 },
  buttonText: { ...Fonts.small, color: Colors.teal900 },
  link: { ...Fonts.h3, color: Colors.teal900, paddingVertical: 12 },
  input: {
    ...Fonts.body,
    padding: 12,
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: Colors.cream,
    borderColor: Colors.inkSoft,
    borderWidth: 1,
  },
  eyebrow: { ...Fonts.tiny, color: Colors.teal800 },
  warn: { backgroundColor: Colors.amber100, borderRadius: Radius.md, padding: 15, gap: 8 },
  notice: { ...Fonts.body, color: "#753E16" },
  tip: { ...Fonts.body, color: Colors.teal900, lineHeight: 22 },
});
