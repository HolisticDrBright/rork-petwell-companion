import React, { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { Card, PrimaryButton } from "@/components/ui";
import Colors, { Fonts, Radius, Space } from "@/constants/colors";
import { CREATOR_CODE_COPY, canonicalCreatorCode, isCreatorCodeShape, type CreatorAttribution } from "@/lib/creatorCode";
import { creatorCodeService } from "@/services/creatorCodeService";

/**
 * The two places a creator code is entered: the sign-up form, and a card on
 * the Pro screen for an account that did not enter one then.
 *
 * Neither is drawn on a server that has not been given creator codes yet, and
 * neither appears on the home screen (tests/creatorCode.test.ts holds both).
 */

type Note = { tone: "ok" | "problem"; text: string } | null;

function NoteLine({ note }: { note: Note }) {
  if (!note) return null;
  return (
    <Text
      accessibilityRole={note.tone === "problem" ? "alert" : undefined}
      accessibilityLiveRegion="polite"
      style={note.tone === "problem" ? styles.problem : styles.ok}
    >
      {note.text}
    </Text>
  );
}

/** What the sign-up form holds for the code box: what is in it, and whether sign-up may go ahead. */
export interface CreatorCodeEntry {
  text: string;
  note: Note;
  change: (text: string) => void;
  /**
   * Checks what is typed. `proceed` is false only when the box holds something
   * that is not a code, and then the box says why. `code` is the code to carry
   * with the new account, or null for an empty box.
   *
   * If the server cannot be asked, sign-up goes ahead with the code as typed.
   * It is checked when it is redeemed, at the first sign-in.
   */
  confirm: () => Promise<{ proceed: boolean; code: string | null }>;
}

export function useCreatorCodeEntry(): CreatorCodeEntry {
  const [text, setText] = useState<string>("");
  const [note, setNote] = useState<Note>(null);
  const latest = useRef<string>("");
  const asked = useRef<number>(0);

  const change = useCallback((next: string) => {
    latest.current = next;
    asked.current += 1;
    setText(next);
    setNote(null);
  }, []);

  const confirm = useCallback(async () => {
    const typed = latest.current;
    const turn = ++asked.current;
    // Only the latest question may write under the box: an answer about text that has since changed is stale.
    const say = (next: Note) => { if (asked.current === turn) setNote(next); };
    if (typed.trim() === "") {
      say(null);
      return { proceed: true, code: null };
    }
    const code = canonicalCreatorCode(typed);
    if (!isCreatorCodeShape(code)) {
      say({ tone: "problem", text: CREATOR_CODE_COPY.shape });
      return { proceed: false, code: null };
    }
    try {
      const check = await creatorCodeService.check(code);
      if (!check.valid) {
        say({ tone: "problem", text: CREATOR_CODE_COPY.unknown });
        return { proceed: false, code: null };
      }
      say({ tone: "ok", text: CREATOR_CODE_COPY.recognised(check.name) });
      return { proceed: true, code: check.code };
    } catch {
      return { proceed: true, code };
    }
  }, []);

  return { text, note, change, confirm };
}

/** The optional code box on the sign-up form. */
export function CreatorCodeField({ entry, editable = true }: { entry: CreatorCodeEntry; editable?: boolean }) {
  const [state, setState] = useState<"checking" | "available" | "unavailable">("checking");

  useEffect(() => {
    let active = true;
    creatorCodeService.available().then(
      yes => { if (active) setState(yes ? "available" : "unavailable"); },
      () => { if (active) setState("available"); },
    );
    return () => { active = false; };
  }, []);

  // A server without creator codes can do nothing with one, so there is no box to fill in.
  if (state === "unavailable") return null;
  // Until the server has answered, nothing is drawn: a box that appears and then vanishes is worse than one that arrives a moment late.
  if (state === "checking") return null;

  return (
    <View>
      <Text style={styles.label}>{CREATOR_CODE_COPY.label}</Text>
      <TextInput
        value={entry.text}
        onChangeText={entry.change}
        onBlur={() => { void entry.confirm(); }}
        editable={editable}
        accessibilityLabel={CREATOR_CODE_COPY.label}
        placeholder="Leave empty if you don’t have one"
        placeholderTextColor={Colors.inkFaint}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        maxLength={40}
        style={styles.input}
      />
      <Text style={styles.help}>{CREATOR_CODE_COPY.help}</Text>
      <NoteLine note={entry.note} />
    </View>
  );
}

/**
 * The card on the Pro screen. An account that holds a code is told which, and
 * that it stays. An account without one can enter one. Nobody signed in, or a
 * server without creator codes: no card.
 */
export function CreatorCodeCard() {
  const [state, setState] = useState<"loading" | "unavailable" | "none" | "attributed" | "failed">("loading");
  const [held, setHeld] = useState<CreatorAttribution | null>(null);
  const [text, setText] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);
  const [note, setNote] = useState<Note>(null);
  const mounted = useRef<boolean>(true);
  useEffect(() => () => { mounted.current = false; }, []);

  const load = useCallback(async () => {
    setState("loading");
    try {
      const mine = await creatorCodeService.mine();
      if (!mounted.current) return;
      if (mine.state === "attributed") setHeld(mine.attribution);
      setState(mine.state);
    } catch {
      if (mounted.current) setState("failed");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const add = useCallback(async () => {
    if (busy) return;
    const code = canonicalCreatorCode(text);
    if (!isCreatorCodeShape(code)) {
      setNote({ tone: "problem", text: CREATOR_CODE_COPY.shape });
      return;
    }
    setBusy(true);
    setNote(null);
    try {
      const outcome = await creatorCodeService.redeem(code);
      if (!mounted.current) return;
      if (outcome.status === "unknown") {
        setNote({ tone: "problem", text: CREATOR_CODE_COPY.unknown });
        return;
      }
      setHeld(outcome.attribution);
      setState("attributed");
      // "already": a code was redeemed for this account somewhere else in the meantime. Say which one it holds.
      setNote(outcome.status === "already" ? { tone: "ok", text: CREATOR_CODE_COPY.already(outcome.attribution) } : null);
    } catch {
      if (mounted.current) setNote({ tone: "problem", text: CREATOR_CODE_COPY.failed });
    } finally {
      if (mounted.current) setBusy(false);
    }
  }, [busy, text]);

  if (state === "unavailable") return null;
  if (state === "loading") return null;

  if (state === "failed") {
    return (
      <Card style={styles.card}>
        <Text style={Fonts.h3}>Creator code</Text>
        <Text accessibilityRole="alert" style={styles.problem}>Couldn’t load your creator code. Check your connection.</Text>
        <PrimaryButton label="Try again" variant="outline" onPress={() => { void load(); }} />
      </Card>
    );
  }

  if (state === "attributed" && held) {
    return (
      <Card style={styles.card}>
        <Text style={Fonts.h3}>Creator code</Text>
        {note ? <NoteLine note={note} /> : null}
        <Text style={Fonts.bodySoft}>{CREATOR_CODE_COPY.held(held)}</Text>
      </Card>
    );
  }

  return (
    <Card style={styles.card}>
      <Text style={Fonts.h3}>Creator code</Text>
      <Text style={Fonts.bodySoft}>{CREATOR_CODE_COPY.help}</Text>
      <TextInput
        value={text}
        onChangeText={(next) => { setText(next); setNote(null); }}
        editable={!busy}
        accessibilityLabel="Creator code"
        placeholder="Creator code"
        placeholderTextColor={Colors.inkFaint}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        maxLength={40}
        onSubmitEditing={() => { void add(); }}
        returnKeyType="done"
        style={styles.input}
      />
      <NoteLine note={note} />
      <PrimaryButton
        label={busy ? "Checking…" : "Add code"}
        variant="outline"
        disabled={busy || text.trim() === ""}
        onPress={() => { void add(); }}
        style={busy || text.trim() === "" ? { opacity: 0.6 } : undefined}
      />
      <Text style={styles.help}>A creator code can’t be changed once it has been entered.</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12, marginTop: Space.md },
  label: { ...Fonts.tiny, color: Colors.inkFaint, letterSpacing: 0.5, marginBottom: 6 },
  input: {
    backgroundColor: Colors.cream,
    borderRadius: Radius.md,
    padding: Space.md,
    fontSize: 15,
    color: Colors.ink,
    borderWidth: 1,
    borderColor: Colors.hairline,
  },
  help: { ...Fonts.small, color: Colors.inkSoft, lineHeight: 18, marginTop: 6 },
  problem: { ...Fonts.small, color: Colors.red600, lineHeight: 18, marginTop: 6 },
  ok: { ...Fonts.small, color: Colors.teal700, lineHeight: 18, marginTop: 6 },
});
