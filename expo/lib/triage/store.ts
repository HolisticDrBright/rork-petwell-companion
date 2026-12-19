import { create } from "zustand";

import { uuid } from "expo-modules-core";
import { getMode, getUserId } from "@/lib/backend";
import { sendCheck } from "@/services/pendingChecks";
import type { CheckRecord } from "@/services/triageService";
import type { Pet } from "@/types/pet";

import { applyAnswer, buildOutcome, emptyContext, personalize } from "./engine";
import { getModule } from "./modules";
import type { AnswerOption, ConcernModule, Question, TriageContext, TriageOutcome } from "./types";

/**
 * Runtime state for one triage interview. The engine stays pure; this store
 * drives it and writes the session, every answer, and the result to Supabase
 * (best-effort — local mode just keeps it in memory). The most recent outcome
 * is kept so the result screen and the vet report can read it.
 */
type PhotoContext = { owner: string | null; petId: string; concern: string; text: string; token: string };

export function stagePhotoContext(petId: string, concern: string, text: string) {
  const token = uuid.v4();
  useTriage.setState({ handoff: { owner: getUserId(), petId, concern, text, token } });
  return token;
}

interface TriageState {
  module: ConcernModule | null;
  ctx: TriageContext | null;
  history: TriageContext[];
  outcome: TriageOutcome | null;
  outcomePetId: string | null;
  concernLabel: string | null;
  owner: string | null;
  handoff: PhotoContext | null;
  photoContext: string;
  checkId: string | null;
  saving: boolean;
  finishing: boolean;
  saveFailed: boolean;

  start: (pet: Pet, concernId: string, token?: string) => void;
  answer: (q: Question, options: AnswerOption[]) => void;
  back: () => boolean;
  finish: (petId: string) => Promise<void>;
  reset: () => void;
}

export const useTriage = create<TriageState>((set, get) => ({
  module: null,
  ctx: null,
  history: [],
  outcome: null,
  outcomePetId: null,
  concernLabel: null,
  owner: null, handoff: null, photoContext: "", checkId: null, saving: false,
  finishing: false, saveFailed: false,

  start: (pet, concernId, token) => {
    const module = getModule(concernId);
    const owner = getUserId();
    const handoff = get().handoff;
    const photoContext = handoff && handoff.token === token && handoff.owner === owner &&
      handoff.petId === pet.id && handoff.concern === concernId ? handoff.text : "";
    set({
      module,
      ctx: emptyContext(pet),
      history: [],
      outcome: null,
      outcomePetId: null,
      concernLabel: module.label,
      owner, handoff: null, photoContext, checkId: null, saving: false,
      finishing: false, saveFailed: false,
    });
  },

  answer: (q, options) =>
    set((s) => s.ctx && !s.ctx.order.includes(q.id)
      ? { ctx: applyAnswer(s.ctx, q, options), history: [...s.history, s.ctx] }
      : s),

  back: () => {
    const { history } = get();
    if (history.length === 0) return false;
    set({ ctx: history[history.length - 1], history: history.slice(0, -1) });
    return true;
  },

  finish: async (petId) => {
    const { module, ctx, owner, finishing, photoContext } = get();
    if (!module || !ctx || ctx.pet.id !== petId || finishing || owner !== getUserId()) return;
    const outcome = buildOutcome(module, ctx);
    set({ outcome, outcomePetId: petId, finishing: true });
    if (!owner || getMode() !== "remote") return;
    const answers: CheckRecord["answers"] = [];
    if (photoContext) answers.push({
      id: uuid.v4(), questionId: "photo-context", questionText: "Owner’s scan notes",
      answerLabel: photoContext, sort: 0,
    });
    for (const qid of ctx.order) {
      const q = module.questions.find(question => question.id === qid);
      if (!q) continue;
      for (const opt of ctx.picked[qid] ?? [null]) {
        answers.push({
          id: uuid.v4(), questionId: qid, questionText: personalize(q.text, ctx.pet),
          answerId: opt?.id, answerLabel: opt?.label ?? "Not sure",
          isRedFlag: !!opt?.redFlag, sort: answers.length,
        });
      }
    }
    const id = uuid.v4();
    set({ saving: true, checkId: id });
    const ok = await sendCheck({ id, owner, petId, outcome, answers, completedAt: new Date().toISOString(),
      concern: module.id, label: module.label }, true);
    if (get().checkId === id) set({ saving: false, saveFailed: !ok });
  },

  reset: () => set({
    module: null, ctx: null, history: [], outcome: null, outcomePetId: null, concernLabel: null,
    owner: null, handoff: null, photoContext: "", checkId: null, saving: false,
    finishing: false, saveFailed: false,
  }),
}));
