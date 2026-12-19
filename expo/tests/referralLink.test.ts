import assert from "node:assert/strict";
import { redirectSystemPath } from "../app/+native-intent";
import { installReferral, singleReferral, playCandidate, forgetPlayCandidate, REFERRAL_LIFETIME, referralOffer } from "../lib/referralLink";

const handle = (path: string) => redirectSystemPath({ path, initial: true });
for (const url of ["petwell://join?ref=paws1", "petwell:///join?ref=PAWS1", "https://www.getpetwell.app/?ref=paws1&source=story"]) {
  assert.equal(handle(url), "/account?ref=PAWS1");
}
for (const url of ["petwell://join?ref=one&ref=two","https://evil.com/?ref=PAWS1","https://getpetwell.app.bad/?ref=abc","petwell://join?ref=A%20B","petwell://join?ref=x","petwell://join?ref=123456789012345678901","petwell://join?ref=abc#access_token=x"]) assert.equal(handle(url),"/");
assert.equal(handle("petwell://reset-password?code=xyz"),"/reset-password?code=xyz");
assert.equal(handle("petwell://account?ref=abc&code=signup"),"/account");
assert.equal(singleReferral(["ABC","DEF"]),null);
assert.equal(referralOffer({name:"",code:"ABC"}),null);
assert.equal(referralOffer({name:"Creator",code:"<div>"}),null);
assert.deepEqual(referralOffer({name:" Partner ",code:"PUPS"}),{name:"Partner",code:"PUPS"});
const fromPlay = "utm_source=petwell_partner&ref=puppies3";
assert.equal(installReferral(fromPlay), "PUPPIES3");
for (const bad of [fromPlay+"&ref=XZ11",fromPlay+"&utm_source=other","ref=ZZZ","utm_source=other&ref=ZZZ","utm_source=petwell_partner&ref=bad!"]) assert.equal(installReferral(bad),null);
let stored:string|null = null;
const store = { async getItem(_key:string){return stored;},async setItem(_key:string,v:string){stored=v;} };
let reads = 0;
const get = async () => { reads++; return fromPlay; };
assert.equal(await playCandidate(store,100,120,get),"PUPPIES3");
assert.equal(await playCandidate(store,100,121,get),"PUPPIES3");
await forgetPlayCandidate(store,100);
assert.equal(await playCandidate(store,100,122,get),null);
assert.equal(reads,1);
assert.equal(await playCandidate(store,101,101+REFERRAL_LIFETIME,get),null);
assert.equal(await playCandidate(store,101,111,get),"PUPPIES3");
assert.equal(reads,2);
console.log("Referral routes, Play installation, opt-out, expiry and fallback tests passed.");
