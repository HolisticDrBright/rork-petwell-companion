// Cost estimation + daily budget guards. Keeps AI spend bounded and observable.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

// Standard uncached token estimates. Explicit rate overrides take precedence.
export function estimateCostCents(tokensIn:number,tokensOut:number,model="") {
  const rates=/^gpt-6\.2-sol(?:-|$)/.test(model)?[200,1000]:/^gpt-4\.1-mini(?:-|$)/.test(model)?[40,160]:/^gpt-5\.4-mini(?:-|$)/.test(model)?[75,450]:[200,800];
  const rate=(name:string,fallback:number)=>{
    const n=Number(Deno.env.get(name));
    return Number.isFinite(n)&&n>0?n:fallback;
  };
  const c=(tokensIn*rate("AI_INPUT_CENTS_PER_M",rates[0])+tokensOut*rate("AI_OUTPUT_CENTS_PER_M",rates[1]))/1_000_000;
  return Math.round(c * 1000) / 1000; // keep 3 decimals
}

function startOfUtcDayIso(): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString();
}

function startOfUtcMonthIso(): string {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
}

async function spentCentsSince(svc: SupabaseClient, sinceIso: string): Promise<number> {
  let total=0;
  // Read beyond the REST row limit and stop on a missing page or failed read.
  for(let offset=0;;){
    const { data,error,count } = await svc.from("ai_generations").select("estimated_cost_cents",{count:"exact"})
      .gte("created_at",sinceIso).order("created_at").order("id").range(offset,offset+999);
    if(error||!data||count==null)throw Error("Usage unavailable");
    for(const row of data)total+=Number(row.estimated_cost_cents??0);
    offset+=data.length;
    if(offset>=count)return total;
    if(!data.length)throw Error("Usage unavailable");
  }
}

/**
 * AI spend guardrails, all enforced server-side before any model call:
 *  - per-user daily call cap        AI_USER_DAILY_LIMIT      (default 100/day)
 *  - global daily cents budget      AI_DAILY_BUDGET_CENTS    (0/unset = off)
 *  - global monthly cents budget    AI_MONTHLY_BUDGET_CENTS  (default 5000 = $50/mo)
 * Returns ok=false with a friendly, user-facing reason — the client renders it
 * as the graceful "AI is unavailable" state, never an error.
 */
export async function checkBudget(
  svc: SupabaseClient,
  ownerId: string,
): Promise<{ ok: boolean; reason?: string }> {
  const since = startOfUtcDayIso();
  const capCents = Number(Deno.env.get("AI_DAILY_BUDGET_CENTS") ?? "0");
  const monthlyCapCents = Number(Deno.env.get("AI_MONTHLY_BUDGET_CENTS") ?? "5000");
  const userCap = Number(Deno.env.get("AI_USER_DAILY_LIMIT") ?? "100");

  if (monthlyCapCents > 0) {
    const spentThisMonth = await spentCentsSince(svc, startOfUtcMonthIso());
    if (spentThisMonth >= monthlyCapCents) {
      return { ok: false, reason: "Petwell's monthly AI budget has been reached. AI features will return next month." };
    }
  }

  if (capCents > 0) {
    const spent = await spentCentsSince(svc, since);
    if (spent >= capCents) {
      return { ok: false, reason: "Petwell's daily AI budget has been reached. Please try again tomorrow." };
    }
  }

  if (userCap > 0) {
    const { count,error } = await svc
      .from("ai_generations")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", ownerId)
      .gte("created_at", since);
    if(error||count===null)throw Error("Usage unavailable");
    if (count >= userCap) {
      return { ok: false, reason: "You've reached today's AI usage limit. Please try again tomorrow." };
    }
  }

  return { ok: true };
}
