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

export interface CheckRecord {
  id: string;
  owner: string;
  petId: string;
  concern: string;
  label: string;
  completedAt: string;
  answers: (AnswerInput & { id: string })[];
  outcome: TriageOutcome;
}

export const triageService = {
  // Reuse primary keys on every retry, including when the server saved a
  // request but its response was lost. Publish the result last.
  async saveCheck(check: CheckRecord) {
    const { id, owner, petId, answers, outcome, completedAt } = check;
    const verify = () => {
      if (owner !== requireUserId()) throw Error("Account changed");
    };
    verify();
    const session = await supabase.from("symptom_sessions").upsert({
      id, pet_id: petId, owner_id: owner, concern: check.concern, concern_label: check.label,
      started_at: completedAt, completed_at: completedAt, status: "completed", red_flag_count: outcome.redFlags.length,
    }, { onConflict: "id", ignoreDuplicates: true });
    if (session.error) throw session.error;
    if (answers.length) {
      verify();
      const rows = await supabase.from("symptom_answers").upsert(answers.map(a => ({
        id: a.id, session_id: id, question_id: a.questionId, question_text: a.questionText,
        answer_id: a.answerId ?? null, answer_label: a.answerLabel ?? null,
        is_red_flag: !!a.isRedFlag, sort: a.sort,
      })), { onConflict: "id", ignoreDuplicates: true });
      if (rows.error) throw rows.error;
    }
    verify();
    const result = await supabase.from("triage_results").upsert({
      id, session_id: id, owner_id: owner, pet_id: petId, created_at: completedAt,
      urgency: outcome.urgency, confidence: outcome.confidence, causes: asJson(outcome.causes),
      supports: asJson(outcome.supports), changes_urgency: asJson(outcome.changesUrgency),
      steps: asJson(outcome.steps), summary: outcome.summary, red_flags: asJson(outcome.redFlags),
    }, { onConflict: "id", ignoreDuplicates: true });
    if (result.error) throw result.error;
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

};
