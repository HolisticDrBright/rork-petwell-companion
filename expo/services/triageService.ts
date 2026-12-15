import { requireUserId } from "@/lib/backend";
import { supabase } from "@/lib/supabase";
import type { TriageOutcome } from "@/lib/triage/types";
import type { Json } from "@/types/db";

const asJson = (v: unknown): Json => v as unknown as Json;

export interface AnswerInput {
  questionId: string;
  questionText: string;
  answerId?: string;
  answerLabel?: string;
  isRedFlag?: boolean;
  sort?: number;
}

export const triageService = {
  async createSession(
    petId: string,
    concern: string,
    concernLabel?: string
  ): Promise<string> {
    const owner_id = requireUserId();
    const { data, error } = await supabase
      .from("symptom_sessions")
      .insert({ pet_id: petId, owner_id, concern, concern_label: concernLabel ?? null })
      .select("id")
      .single();
    if (error) throw error;
    return data.id;
  },

  async addAnswers(sessionId: string, answers: AnswerInput[]): Promise<void> {
    const { error } = await supabase.from("symptom_answers").insert(answers.map((a) => ({
      session_id: sessionId,
      question_id: a.questionId,
      question_text: a.questionText,
      answer_id: a.answerId ?? null,
      answer_label: a.answerLabel ?? null,
      is_red_flag: a.isRedFlag ?? false,
      sort: a.sort ?? 0,
    })));
    if (error) throw error;
  },

  async completeSession(sessionId: string, redFlagCount: number): Promise<void> {
    const { error } = await supabase
      .from("symptom_sessions")
      .update({
        status: "completed",
        red_flag_count: redFlagCount,
        completed_at: new Date().toISOString(),
      })
      .eq("id", sessionId);
    if (error) throw error;
  },

  /** Latest completed triage for a pet — used to compile the vet report. */
  async getLatest(petId: string): Promise<{
    concernLabel: string | null;
    urgency: string;
    confidence: string;
    causes: { name: string; note?: string }[];
    redFlags: string[];
    summary: string | null;
    answers: { question: string; answer: string }[];
  } | null> {
    const { data: res, error } = await supabase
      .from("triage_results")
      .select("urgency, confidence, causes, red_flags, summary, session_id, created_at")
      .eq("pet_id", petId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    if (!res) return null;

    let concernLabel: string | null = null;
    let answers: { question: string; answer: string }[] = [];
    if (res.session_id) {
      const { data: sess, error: sessionError } = await supabase
        .from("symptom_sessions")
        .select("concern_label")
        .eq("id", res.session_id)
        .maybeSingle();
      if (sessionError) throw sessionError;
      concernLabel = sess?.concern_label ?? null;
      const { data: a, error: answerError } = await supabase
        .from("symptom_answers")
        .select("question_id, question_text, answer_label")
        .eq("session_id", res.session_id)
        .order("sort", { ascending: true });
      if (answerError) throw answerError;
      const byQuestion = new Map<string, { question: string; labels: string[] }>();
      for (const row of a ?? []) {
        const entry = byQuestion.get(row.question_id) ?? { question: row.question_text, labels: [] };
        entry.labels.push(row.answer_label ?? "—");
        byQuestion.set(row.question_id, entry);
      }
      answers = Array.from(byQuestion.values(), ({ question, labels }) => ({ question, answer: labels.join("; ") }));
    }
    return {
      concernLabel,
      urgency: res.urgency,
      confidence: res.confidence,
      causes: Array.isArray(res.causes)
        ? (res.causes as unknown[]).filter(
            (c): c is { name: string; note?: string } => !!c && typeof c === "object" && "name" in c
          )
        : [],
      redFlags: Array.isArray(res.red_flags)
        ? (res.red_flags as unknown[]).filter((f): f is string => typeof f === "string")
        : [],
      summary: res.summary,
      answers,
    };
  },

  /**
   * Completed symptom checks since `sinceIso`, newest first: what each was
   * about, how urgent it came out, and when. This is what the home screen's
   * status line reads. A check is listed whether or not the owner added it to
   * the timeline.
   */
  async recentChecks(petId: string, sinceIso: string): Promise<{ id: string; label: string | null; urgency: string; createdAt: string }[]> {
    const { data, error } = await supabase
      .from("triage_results")
      .select("id, urgency, created_at, symptom_sessions(concern_label)")
      .eq("pet_id", petId)
      .gte("created_at", sinceIso)
      .order("created_at", { ascending: false })
      .limit(20);
    if (error) throw error;
    return (data ?? []).map((row) => {
      const session = row.symptom_sessions as { concern_label?: string | null } | { concern_label?: string | null }[] | null;
      const label = (Array.isArray(session) ? session[0]?.concern_label : session?.concern_label) ?? null;
      return { id: row.id, label, urgency: row.urgency, createdAt: row.created_at };
    });
  },

  /** Persist the triage outcome ("possible causes" + urgency, never a diagnosis). */
  async saveResult(
    petId: string,
    args: { sessionId?: string; outcome: TriageOutcome }
  ): Promise<string> {
    const owner_id = requireUserId();
    const { outcome } = args;
    const save = (confidence: "Unrated" | "Low") => supabase
      .from("triage_results")
      .insert({
        pet_id: petId,
        owner_id,
        session_id: args.sessionId ?? null,
        urgency: outcome.urgency,
        confidence,
        causes: asJson(outcome.causes),
        supports: asJson(outcome.supports),
        changes_urgency: asJson(outcome.changesUrgency),
        steps: asJson(outcome.steps),
        summary: outcome.summary,
        red_flags: asJson(outcome.redFlags),
      })
      .select("id")
      .single();
    let {data, error} = await save("Unrated");
    // Older schemas only accept Low/Moderate/High. Preserve urgency on those
    // installations. Results and reports ignore this legacy column entirely.
    if (error?.code === "23514" && error.message.includes("triage_results_confidence_check")) {
      ({data, error} = await save("Low"));
    }
    if (!data && !error) throw new Error("Missing saved check");
    if (error) throw error;
    return data!.id;
  },
};
