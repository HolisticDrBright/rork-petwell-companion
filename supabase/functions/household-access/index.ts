import { getCaller, serviceClient } from "../_shared/auth.ts";
import { corsHeaders, preflight } from "../_shared/cors.ts";
import { verifiedAccess } from "./verify.ts";

function reply(content:unknown,status=200){
  return Response.json(content,{status,headers:{...corsHeaders,"Cache-Control":"no-store"}});
}
Deno.serve(async req=>{
  const options=preflight(req);
  if(options)return options;
  if(req.method!=="POST")return reply({error:"POST required"},405);
  try {
    const caller=await getCaller(req);
    if(!caller)return reply({error:"Sign in first"},401);
    const key=Deno.env.get("PETWELL_REVENUECAT_IOS_PUBLIC_KEY");
    if(!key?.startsWith("appl_"))return reply({error:"Subscription verification is not configured"},503);
    const verifiedAt=new Date().toISOString();
    const res=await fetch("https://api.revenuecat.com/v1/subscribers/"+encodeURIComponent(caller.userId),{
      headers:{Authorization:"Bearer "+key,Accept:"application/json","Content-Type":"application/json"},
      signal:AbortSignal.timeout(8000),redirect:"error"
    });
    if(!res.ok)return reply({error:"Store verification unavailable"},503);
    const state=verifiedAccess(await res.json(),Date.now(),Deno.env.get("PETWELL_REVENUECAT_ENTITLEMENT")||"Petwell Pro");
    const {data,error}=await serviceClient().rpc("verify_household_access",{
      p_owner:caller.userId,p_product:state.product,p_until:state.until,
      p_verified_at:verifiedAt,p_sandbox:state.sandbox
    });
    if(error || !data)throw Error("Could not verify this account");
    return reply(data);
  }catch{
    return reply({error:"Could not confirm your plan. Please try again."},503);
  }
});
