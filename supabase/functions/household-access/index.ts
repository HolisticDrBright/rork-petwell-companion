import { getCaller, serviceClient } from "../_shared/auth.ts";
import { corsHeaders, preflight } from "../_shared/cors.ts";
import { refreshHousehold } from "../_shared/household.ts";

function reply(content: unknown, status=200) {
  return Response.json(content, {status, headers: {...corsHeaders, "Cache-Control": "no-store"}});
}

Deno.serve(async req => {
  const options = preflight(req);
  if (options) return options;
  if (req.method !== "POST") return reply({error:"POST required"},405);
  try {
    const caller = await getCaller(req);
    if (!caller) return reply({error:"Sign in first"},401);
    return reply(await refreshHousehold(serviceClient(), caller.userId));
  } catch {
    return reply({error:"Could not confirm your plan. Please try again."},503);
  }
});
