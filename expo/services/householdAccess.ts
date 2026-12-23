import { requireUserId } from "@/lib/backend";
import { supabase } from "@/lib/supabase";
import { HOUSEHOLD_PLANS, productFor } from "@/lib/purchases/plans";

export interface Access { enabled:boolean; product:string|null; owned:number; canAdd:boolean; reviewAccess?:boolean; appleReviewCheckout?:boolean }

export async function checkHousehold():Promise<Access> {
  const id=requireUserId();
  const {data:result,error}=await supabase.functions.invoke<Access>("household-access",{body:{}});
  if(error || requireUserId()!==id || !result || typeof result.enabled!=="boolean" ||
    typeof result.canAdd!=="boolean" || !Number.isSafeInteger(result.owned) || result.owned<0 ||
    (result.product!==null&&!HOUSEHOLD_PLANS.some(t=>productFor(t.id,"monthly")===result.product))) {
    throw Error("Could not verify household access");
  }
  return result;
}
