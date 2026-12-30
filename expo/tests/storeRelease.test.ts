import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
import {HOUSEHOLD_PLANS, priceUSD, TRIAL_DAYS} from "../lib/purchases/plans";
import {PRIVACY_POLICY, PURCHASE_TERMS} from "../lib/legal/content";
import {PETWELL_SUPPORT_EMAIL} from "../lib/publicContact";
const file=(path:string)=>readFileSync(fileURLToPath(new URL(path,import.meta.url).href),"utf8");
const profiles=JSON.parse(file("../eas.json")).build;
const config=JSON.parse(file("../app.json")).expo;
const picker=config.plugins.find((item: unknown)=>Array.isArray(item)&&item[0]==="expo-image-picker");
assert.equal(picker[1].microphonePermission,false);
assert.ok(config.android.permissions.includes("android.permission.CAMERA"));
// Inspect the generated manifest rather than trusting app.json alone. Native
// dependencies and Expo's default Android template can add permissions.
const root=fileURLToPath(new URL("../",import.meta.url).href);
const nativeConfig=JSON.parse(execFileSync("node",["node_modules/expo/bin/cli","config","--type","introspect","--json"],{
  cwd:root, encoding:"utf8", maxBuffer:8*1024*1024,
  env:{...process.env,EXPO_OFFLINE:"1",EXPO_NO_DOTENV:"1",EXPO_NO_TELEMETRY:"1"},
}));
type Permission = {$: Record<string,string>};
const manifest=nativeConfig._internal.modResults.android.manifest.manifest;
const permissions: Permission[]=manifest["uses-permission"];
function permission(name:string){
  const matches=permissions.filter(p=>p.$["android:name"]===name);
  assert.equal(matches.length,1,"Expected one manifest entry for "+name);
  return matches[0].$;
}
const denied=["RECORD_AUDIO","READ_MEDIA_IMAGES","READ_MEDIA_VIDEO","READ_MEDIA_AUDIO",
  "ACCESS_COARSE_LOCATION","ACCESS_FINE_LOCATION","ACCESS_BACKGROUND_LOCATION",
  "SYSTEM_ALERT_WINDOW","READ_EXTERNAL_STORAGE","MANAGE_EXTERNAL_STORAGE"];
for (const name of ["com.google.android.gms.permission.AD_ID",...denied.map(p=>"android.permission."+p)]) {
  assert.equal(permission(name)["tools:node"],"remove",name);
}
const legacyWrite=permission("android.permission.WRITE_EXTERNAL_STORAGE");
assert.equal(legacyWrite["android:maxSdkVersion"],"28");
assert.equal(legacyWrite["tools:node"],"replace");
assert.notEqual(permission("android.permission.CAMERA")["tools:node"],"remove");
assert.ok(!JSON.parse(file("../package.json")).dependencies["expo-location"]);
assert.doesNotMatch(file("../lib/pickPhoto.ts"),/requestMediaLibraryPermissions|legacy:\s*true/);
console.log("PASS Android permission limits and photo picker configuration");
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

const policy = file("../../web-legal/privacy.html");
assert.ok(policy.includes("Last updated " + PRIVACY_POLICY.lastUpdated));
const paragraphs = PRIVACY_POLICY.sections.flatMap(section => section.paragraphs);
for (const disclosure of [/Referral links and creator codes/, /RevenueCat uses your purchase history and country/]) {
  assert.ok(paragraphs.some(p => disclosure.test(p)));
  assert.match(policy, disclosure);
}
const listing = file("../../docs/STORE_LISTING.md");
assert.ok(listing.includes(PETWELL_SUPPORT_EMAIL));
assert.doesNotMatch(listing + policy, /support@petwell\.app/i);
for (const section of ["2a", "2c", "8b"]) {
  const body = listing.split("### " + section + ".")[1].split(/\n##/)[0];
  const copy = body.split(/\r?\n/).filter(line => line.startsWith(">")).map(line => line.replace(/^> ?/, "")).join("\n");
  assert.ok(copy.length <= 4000, section + " exceeds the store character limit");
  assert.match(copy, /Trusted picks/);
  assert.match(copy, /affiliate links/i);
  if (section !== "8b") assert.doesNotMatch(copy, /wearables?|collar sync/i);
}
console.log("PASS privacy disclosures, public store descriptions and reviewer notes");
