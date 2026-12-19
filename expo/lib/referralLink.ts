// Only plain, single referral codes can enter sign-up. Auth callbacks use
// different routes and must never be treated as affiliate links.
export function singleReferral(value: unknown): string | null {
  return typeof value === "string" && /^[A-Za-z0-9]{3,20}$/.test(value) ? value.toUpperCase() : null;
}

function read(params: URLSearchParams): string | null {
  const codes = params.getAll("ref");
  return codes.length === 1 ? singleReferral(codes[0]) : null;
}

export function linkReferral(url: URL): string | null {
  if (url.username || url.password || url.port || url.hash) return null;
  const path = url.pathname.replace(/\/$/, "");
  const join = url.protocol === "petwell:" && ((url.hostname === "join" && !path) || (!url.hostname && path === "/join"));
  const website = url.protocol === "https:" && ["getpetwell.app", "www.getpetwell.app"].includes(url.hostname) && !path;
  if (!join && !website) return null;
  return read(url.searchParams);
}

export function installReferral(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 2048) return null;
  // Google Play hands back the already decoded referrer query.
  const params = new URLSearchParams(raw);
  if (params.getAll("utm_source").length !== 1 || params.get("utm_source") !== "petwell_partner") return null;
  return read(params);
}

export function referralOffer(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { code, name } = value as Record<string, unknown>;
  const canonical = singleReferral(code);
  return canonical && canonical === code && typeof name === "string" && !!name.trim() && name.length <= 100
    ? { code: canonical, name: name.trim() } : null;
}

export const REFERRAL_LIFETIME = 30 * 86400 * 1000;
export type ReferralStore = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> };
const marker = "petwell.install-referral.v1";

// One read per Play installation. A dismissed or consumed code must not
// appear on a different account, even when the device is shared.
export async function playCandidate(store: ReferralStore, installed: number, now: number, fetchReferrer: () => Promise<string>) {
  if (!Number.isFinite(installed) || installed > now || now - installed >= REFERRAL_LIFETIME) return null;
  const prior = await store.getItem(marker);
  const key = String(installed) + ":";
  if (prior?.startsWith(key)) return singleReferral(prior.slice(key.length));
  const code = installReferral(await fetchReferrer());
  if (await store.getItem(marker) !== prior) return null;
  await store.setItem(marker, key + (code ?? ""));
  return code;
}

export async function forgetPlayCandidate(store: ReferralStore, installed: number) {
  await store.setItem(marker, String(installed) + ":");
}
