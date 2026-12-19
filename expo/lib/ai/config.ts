/**
 * Client-side AI preferences (privacy controls). These are device-local opt-ins —
 * AI features stay OFF until the user enables them, and document processing is a
 * separate, stricter opt-in. The server independently enforces AI_ENABLED + an API
 * key; this only governs what the app is allowed to send.
 *
 * No model API key is ever read here or anywhere in the client. The app calls
 * Supabase Edge Functions, which hold the provider key server-side.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getAuthInfo } from "@/lib/backend";

export interface AiPreferences {
  /** Master switch for all AI features. Off by default. */
  enabled: boolean;
  /** Separate, stricter opt-in: allow uploaded records/images to be sent to the AI. */
  allowDocumentProcessing: boolean;
}

export const DEFAULT_AI_PREFS: AiPreferences = {
  enabled: false,
  allowDocumentProcessing: false,
};

// The legacy device-wide toggle has no provable owner. Require a fresh opt-in.
export function aiOwner() {
  const auth = getAuthInfo();
  return auth.isAnonymous ? null : auth.userId;
}
const key = (id: string) => "petwell.ai.prefs.v2." + id;

export async function getAiPreferences(): Promise<AiPreferences> {
  try {
    const owner = aiOwner();
    if (!owner) return DEFAULT_AI_PREFS;
    const raw = await AsyncStorage.getItem(key(owner));
    if (!raw || owner !== aiOwner()) return DEFAULT_AI_PREFS;
    const parsed = JSON.parse(raw) as Partial<AiPreferences>;
    return {
      enabled: parsed.enabled === true,
      allowDocumentProcessing: parsed.enabled === true && parsed.allowDocumentProcessing === true,
    };
  } catch {
    return DEFAULT_AI_PREFS;
  }
}

export async function setAiPreferences(prefs: AiPreferences, owner = aiOwner()): Promise<void> {
  if (!owner || owner !== aiOwner()) throw Error("Sign in before changing AI preferences.");
  await AsyncStorage.setItem(key(owner), JSON.stringify(prefs.enabled ? prefs : DEFAULT_AI_PREFS));
  if (owner !== aiOwner()) throw Error("Account changed");
}

/** What gets shown to the user about where their data goes when AI is on. */
export const AI_DATA_NOTICE =
  "When AI features are on, the text or files you submit are sent to our AI provider (OpenAI) through Petwell's secure backend to generate a response. Results can be wrong and are informational only — not veterinary advice. You can turn AI off or delete your AI history anytime.";
