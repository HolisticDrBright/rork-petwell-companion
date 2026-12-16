import { config } from "./config";
import { supabase, isSupabaseConfigured } from "./supabase";

/** Production uses explicit email authentication; development can use guest sessions. */
export type BackendMode = "remote" | "local";

const INIT_TIMEOUT_MS = 8000;

let currentUserId: string | null = null;
let currentEmail: string | null = null;
let currentIsAnonymous: boolean = false;
let currentMode: BackendMode = "local";
let initPromise: Promise<{ mode: BackendMode; userId: string | null }> | null = null;
let listenerSet = false;
let identityRevision = 0;
const listeners = new Set<() => void>();
export function subscribeBackend(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

type SbUser = {
  id: string;
  email?: string | null;
  is_anonymous?: boolean;
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
};

function applyUser(user: SbUser | null): void {
  identityRevision += 1;
  if (user) {
    currentUserId = user.id;
    currentEmail = user.email ?? null;
    currentIsAnonymous = user.is_anonymous ?? !user.email;
    currentMode = "remote";
  } else {
    currentUserId = null;
    currentEmail = null;
    currentIsAnonymous = false;
    currentMode = "local";
  }
  for (const listener of listeners) listener();
}

/** Keep the cached identity in sync with token refreshes / external changes. */
function ensureAuthListener(): void {
  if (listenerSet) return;
  listenerSet = true;
  supabase.auth.onAuthStateChange((_event, session) => {
    applyUser((session?.user as SbUser) ?? null);
  });
}

/** Idempotently make sure a profiles row exists for the current user. */
async function ensureProfile(): Promise<void> {
  if (!currentUserId) return;
  try {
    await supabase.from("profiles").upsert({ id: currentUserId }, { onConflict: "id" });
  } catch {
    // best-effort
  }
}

function authMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/already registered|already exists/i.test(msg)) return "That email already has an account — try signing in.";
  if (/invalid login credentials/i.test(msg)) return "Email or password is incorrect.";
  if (/password should be at least/i.test(msg)) return "Use a password with at least 6 characters.";
  if (/unable to validate email|invalid email/i.test(msg)) return "That email address doesn't look valid.";
  if (/rate limit|too many/i.test(msg)) return "Too many attempts — please wait a moment and try again.";
  return msg || "Something went wrong. Please try again.";
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("backend init timed out")), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      }
    );
  });
}

async function doInit(): Promise<{ mode: BackendMode; userId: string | null }> {
  // `useApi` is always true in production; only non-production may opt out
  // (offline dev/testing) via EXPO_PUBLIC_USE_API=false.
  if (!isSupabaseConfigured || !config.useApi) return { mode: "local", userId: null };
  ensureAuthListener();

  const revision = identityRevision;
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (revision !== identityRevision) return { mode: currentMode, userId: currentUserId };
  let user = sessionData.session?.user ?? null;

  // Production uses explicit email sign-in. Guest auth is optional, never a
  // prerequisite for showing the account screen or recovering a password.
  if (!user && config.isProduction) {
    applyUser(null);
    return { mode: "local", userId: null };
  }
  if (!user) {
    const { data, error } = await supabase.auth.signInAnonymously();
    if (error) throw error;
    user = data.user;
  }
  if (!user) throw new Error("no anonymous user");

  applyUser(user as SbUser);
  await ensureProfile();
  return { mode: "remote", userId: user.id };
}

/** Idempotent. Resolves to the active mode; never rejects. */
export function initBackend(): Promise<{ mode: BackendMode; userId: string | null }> {
  if (currentUserId) return Promise.resolve({ mode: currentMode, userId: currentUserId });
  if (!initPromise) {
    initPromise = withTimeout(doInit(), INIT_TIMEOUT_MS).catch((e: unknown) => {
      const msg = e instanceof Error ? e.message : String(e);
      console.warn(`[petwell] Supabase unavailable, using local mode: ${msg}`);
      // A successful sign-in may have overtaken this bootstrap request.
      return { mode: currentMode, userId: currentUserId };
    }).finally(() => { initPromise = null; });
  }
  return initPromise;
}

export function getMode(): BackendMode {
  return currentMode;
}

export function getUserId(): string | null {
  return currentUserId;
}

/** Returns the signed-in user id or throws — use inside remote-mode services. */
export function requireUserId(): string {
  if (!currentUserId) throw new Error("Not authenticated (backend in local mode)");
  return currentUserId;
}

/** Current auth identity for the UI. */
export function getAuthInfo(): { userId: string | null; email: string | null; isAnonymous: boolean } {
  return { userId: currentUserId, email: currentEmail, isAnonymous: currentIsAnonymous };
}

/**
 * Whether the signed-in user has the admin flag (profiles.is_admin). Best-effort.
 *
 * A screen opened by its address, or reloaded in a browser, asks this before
 * the saved session has been read. The answer then would be "no" for everyone,
 * admins included, so the question waits for the session first.
 */
export async function isCurrentUserAdmin(): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  if (!currentUserId) await initBackend();
  if (!currentUserId) return false;
  try {
    const { data } = await supabase.from("profiles").select("is_admin").eq("id", currentUserId).maybeSingle();
    return !!data?.is_admin;
  } catch {
    return false;
  }
}

export interface AuthResult {
  ok: boolean;
  /** True when the account was created but email confirmation is still required. */
  needsConfirmation?: boolean;
  error?: string;
}

/**
 * Create an account with email + password. If the device is currently using an
 * anonymous identity, the account is CONVERTED IN PLACE (same user id) so all
 * existing data carries over. Otherwise a fresh account is created.
 *
 * `creatorCode` is a creator code typed on the sign-up form. A new account
 * usually has to confirm its email before it can sign in, so the code cannot
 * be redeemed here. It is kept with the account, in its metadata, and redeemed
 * at the first sign-in on whichever device that is (services/creatorCodeService.ts).
 */
export async function signUpWithEmail(email: string, password: string, emailRedirectTo?: string, creatorCode?: string | null): Promise<AuthResult> {
  if (!isSupabaseConfigured) return { ok: false, error: "Backend isn't configured on this build." };
  const e = email.trim().toLowerCase();
  const data = creatorCode ? { creator_code: creatorCode } : undefined;
  ensureAuthListener();
  try {
    const { data: sess } = await supabase.auth.getSession();
    const current = (sess.session?.user ?? null) as SbUser | null;

    if (current?.is_anonymous) {
      const { data: updated, error } = await supabase.auth.updateUser({ email: e, password, ...(data ? { data } : {}) }, { emailRedirectTo });
      if (error) throw error;
      const u = updated.user as SbUser | null;
      if (u) applyUser(u);
      await ensureProfile();
      const needsConfirmation = !!u && !u.email_confirmed_at && !u.confirmed_at;
      return { ok: true, needsConfirmation };
    }

    const { data: created, error } = await supabase.auth.signUp({ email: e, password, options: { emailRedirectTo, data } });
    if (error) throw error;
    if (created.user && created.session) applyUser(created.user as SbUser);
    await ensureProfile();
    // No session returned => the project requires email confirmation.
    return { ok: true, needsConfirmation: !created.session };
  } catch (err) {
    return { ok: false, error: authMessage(err) };
  }
}

/** Sign in to an existing account with email + password. */
export async function signInWithEmail(email: string, password: string): Promise<AuthResult> {
  if (!isSupabaseConfigured) return { ok: false, error: "Backend isn't configured on this build." };
  try {
    ensureAuthListener();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error?.code === "email_not_confirmed") {
      return {
        ok: false,
        needsConfirmation: true,
        error: "Confirm your email before signing in.",
      };
    }
    if (error) throw error;
    if (data.user) applyUser(data.user as SbUser);
    await ensureProfile();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: authMessage(err) };
  }
}

export async function resendSignupConfirmation(email: string, emailRedirectTo: string): Promise<void> {
  if (!isSupabaseConfigured) throw new Error("Account services are unavailable. Please try again later.");
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: email.trim().toLowerCase(),
    options: { emailRedirectTo },
  });
  if (!error) return;
  if (error.status === 429) throw new Error("Please wait a minute before requesting another email.");
  throw new Error("Couldn’t resend the confirmation email. Please try again in a moment.");
}

/**
 * Sign out of the account, then re-establish a fresh anonymous identity so the
 * app keeps working (and a new device-local profile starts clean).
 */
export async function signOutToAnonymous(): Promise<void> {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
  await import("../services/notificationsService").then(n=>n.clearRefillAlerts()).catch(()=>{});
  applyUser(null);
  if (!isSupabaseConfigured || config.isProduction) return;
  try {
    const { data, error } = await supabase.auth.signInAnonymously();
    if (!error && data.user) {
      applyUser(data.user as SbUser);
      await ensureProfile();
    }
  } catch {
    // ignore — UI will reflect signed-out/local state
  }
}

/** Clear this device after the server confirms account deletion. */
export async function clearDeletedSession(): Promise<void> {
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) throw error;
  await import("../services/notificationsService").then(n=>n.clearRefillAlerts()).catch(()=>{});
  applyUser(null);
}
