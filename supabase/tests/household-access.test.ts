import assert from "node:assert/strict";
import { verifiedAccess } from "../functions/household-access/verify";
const now=Date.parse("2026-12-01T12:00:00Z"), expired="2026-11-20T11:00:00Z", future="2026-12-15T12:00:00Z";
const id="petwell_family_monthly";
function raw(patch:Record<string,unknown>={},product=id){
  return {subscriber:{entitlements:{"Petwell Pro":{product_identifier:product,expires_date:future}},subscriptions:{
    [product]:{store:"app_store",is_sandbox:false,expires_date:future,...patch}
  }}};
}
assert.equal(verifiedAccess({subscriber:{entitlements:{}}},now).product,null);
assert.equal(verifiedAccess(raw({unsubscribe_detected_at:expired}),now).product,id);
assert.equal(verifiedAccess(raw({refunded_at:expired}),now).product,null);
assert.equal(verifiedAccess(raw({expires_date:expired}),now).product,null);
assert.equal(verifiedAccess(raw({expires_date:expired,grace_period_expires_date:future}),now).product,id);
assert.equal(verifiedAccess(raw({is_sandbox:true}),now).sandbox,true);
const google={store:"play_store",product_plan_identifier:"monthly"};
assert.equal(verifiedAccess(raw(google),now).product,id);
assert.equal(verifiedAccess(raw(google,id+":monthly"),now).product,id);
assert.equal(verifiedAccess(raw({...google,is_sandbox:true}),now).sandbox,true);
assert.equal(verifiedAccess(raw({...google,refunded_at:expired}),now).product,null);
assert.equal(verifiedAccess(raw({...google,expires_date:expired}),now).product,null);
assert.equal(verifiedAccess(raw({...google,unsubscribe_detected_at:expired}),now).product,id);
for (const event of [
  raw({store:"play_store"}), raw({...google,product_plan_identifier:"annual"}),
  raw(google,id+":annual"), raw({},id+":monthly"),
]) assert.throws(()=>verifiedAccess(event,now));
for(const bad of [{},raw({store:"test_store"}),raw({},'wrong'),raw({expires_date:null}),raw({is_sandbox:null})]){
  assert.throws(()=>verifiedAccess(bad,now));
}
console.log("PASS server plan verification, grace period, cancellation, refunds and invalid responses");
