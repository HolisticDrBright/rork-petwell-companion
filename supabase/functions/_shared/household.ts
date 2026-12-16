import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifiedAccess } from "../household-access/verify.ts";

// The caller UUID comes from Supabase Auth. No plan or owner from a request body is trusted.
export async function refreshHousehold(svc: SupabaseClient, owner: string) {
  const key = Deno.env.get("PETWELL_REVENUECAT_IOS_PUBLIC_KEY");
  if (!key?.startsWith("appl_")) throw Error("Missing subscription configuration");
  const verifiedAt = new Date().toISOString();
  const response = await fetch("https://api.revenuecat.com/v1/subscribers/" + encodeURIComponent(owner), {
    headers: { Authorization: "Bearer " + key, Accept: "application/json", "Content-Type": "application/json" },
    signal: AbortSignal.timeout(8000),
    redirect: "error",
  });
  if (!response.ok) throw Error("Subscription service unavailable");
  const state = verifiedAccess(await response.json(), Date.now(), Deno.env.get("PETWELL_REVENUECAT_ENTITLEMENT") || "Petwell Pro");
  const {data, error} = await svc.rpc("verify_household_access", {
    p_owner: owner, p_product: state.product, p_until: state.until,
    p_verified_at: verifiedAt, p_sandbox: state.sandbox,
  });
  if (error || !data || typeof data.enabled !== "boolean" || data.product !== state.product) {
    throw Error("Could not verify this account");
  }
  return data;
}

export async function aiPlanBlock(svc: SupabaseClient, owner: string): Promise<string | null> {
  try {
    const { data, error } = await svc.rpc("household_ai_status", { p_owner: owner });
    if (error) throw error;
    if (data === "beta" || data === "active") return null;
    if (data !== "verify") throw Error("Unexpected access response");
    const result = await refreshHousehold(svc, owner);
    if (!result.enabled || result.product) return null;
    return "New AI analyses need an active plan. Open Settings → Petwell Pro to review or restore your plan. Manual logs and emergency guidance are still available.";
  } catch {
    return "We couldn’t verify your plan. Please try again. Manual logs and emergency guidance are still available.";
  }
}
