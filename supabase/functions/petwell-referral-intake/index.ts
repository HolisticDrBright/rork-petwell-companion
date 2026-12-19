// Stages a suggestion only. The verified user decides in the app.
import { timingSafeEqual } from "node:crypto"
const enc = new TextEncoder()
const env = (name:string) => Deno.env.get(name)?.trim() || ""
const reply = (ok:boolean,status:number) => Response.json({ok},{status,headers:{"Cache-Control":"no-store"}})
Deno.serve(async req=>{
  const expected=enc.encode(env("PETWELL_ISSUER_KEY"))
  const received=enc.encode(req.headers.get("x-petwell-issuer")||"")
  if(req.method!=="POST"||expected.length<48||expected.length!==received.length||!timingSafeEqual(expected,received))return reply(false,401)
  if(Number(req.headers.get("content-length"))>2048)return reply(false,413)
  const payload=await req.json().catch(()=>null)
  const email=payload?.email,code=payload?.code
  if(typeof email!=="string"||email.length>254||!/^[^\s<>@]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)||
    typeof code!=="string"||!/^[A-Z0-9]{3,20}$/.test(code))return reply(false,400)
  try{
    const key=env("SUPABASE_SERVICE_ROLE_KEY")
    const res=await fetch(env("SUPABASE_URL")+"/rest/v1/rpc/stage_beta_referral",{
      method:"POST",redirect:"error",signal:AbortSignal.timeout(4500),
      headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},
      body:JSON.stringify({p_email:email,p_code:code})
    })
    if(!res.ok)return reply(false,503)
    return (await res.json())===true?reply(true,200):reply(false,422)
  }catch{return reply(false,503)}
})
