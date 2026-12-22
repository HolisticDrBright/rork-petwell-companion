import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
import {HOUSEHOLD_PLANS, priceUSD, TRIAL_DAYS} from "../lib/purchases/plans";
import {PURCHASE_TERMS} from "../lib/legal/content";
import {PETWELL_SUPPORT_EMAIL} from "../lib/publicContact";
const file=(path:string)=>readFileSync(fileURLToPath(new URL(path,import.meta.url).href),"utf8");
const profiles=JSON.parse(file("../eas.json")).build;
const config=JSON.parse(file("../app.json")).expo;
const picker=config.plugins.find((item: unknown)=>Array.isArray(item)&&item[0]==="expo-image-picker");
assert.equal(picker[1].microphonePermission,false);
assert.ok(config.android.permissions.includes("android.permission.CAMERA"));
assert.ok(config.android.blockedPermissions.includes("com.google.android.gms.permission.AD_ID"));
for (const permission of ["RECORD_AUDIO","READ_MEDIA_IMAGES","READ_MEDIA_VIDEO","READ_MEDIA_AUDIO"]) {
  assert.ok(config.android.blockedPermissions.includes("android.permission."+permission));
}
for (const screen of ["food-scan", "record-import"]) {
  const source=file("../app/"+screen+".tsx");
  assert.ok(source.includes("pickPhoto("));
  assert.doesNotMatch(source,/requestMediaLibraryPermissions/);
  assert.ok(source.includes("key={selectedPet?.id}"));
}
for (const os of ["ios","android"]) {
  const env=profiles.production[os].env;
  assert.equal(env.EXPO_PUBLIC_PETWELL_PHOTO_TEST,"0");
  assert.notEqual(env.EXPO_PUBLIC_PETWELL_PHOTO_REVIEWED,"1");
  assert.equal(env["EXPO_PUBLIC_PETWELL_"+os.toUpperCase()+"_CHECKOUT"],"1");
}
for (const page of ["terms","support"]) {
  const html=file("../../web-legal/"+page+".html");
  for(const p of PURCHASE_TERMS) assert.ok(html.includes(p),page+" has stale subscription terms");
  for (const plan of HOUSEHOLD_PLANS) assert.ok(html.includes(plan.label) && html.includes(priceUSD(plan.monthly)));
  assert.ok(html.includes(TRIAL_DAYS+"-day free trial") && html.includes(PETWELL_SUPPORT_EMAIL));
  assert.doesNotMatch(html,/purchases are paused|do not require a subscription|24 months/i);
}
console.log("PASS US offer, access policy, website disclosures, production photo isolation");
