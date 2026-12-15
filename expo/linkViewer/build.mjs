// Run from expo with the app's public client settings. No privileged key.
import fs from "node:fs";
import {Buffer} from "node:buffer";
import {build} from "bun";
import path from "node:path";
import {createHash} from "node:crypto";
const base=process.env.EXPO_PUBLIC_SUPABASE_URL;
const key=process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const out=process.argv[2];
if(!out || !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(base) || !key) throw Error("Missing public client settings or destination");
if(!/^sb_publishable_[\w-]+$/.test(key)) {
  if(!/^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(key)) throw Error("A public app key is required");
  const claims=JSON.parse(Buffer.from(key.split(".")[1],"base64url"));
  if(claims.role!=="anon"||base!=="https://"+claims.ref+".supabase.co") throw Error("Expected anon key for this project");
}
const compiled=await build({entrypoints:["linkViewer/viewer.ts"],target:"browser",minify:true});
if(!compiled.success) throw Error("Viewer build failed");
const script=(await compiled.outputs[0].text()).replaceAll("__HOST__",base).replaceAll("__PUBLIC_KEY__",key);
const sri="sha256-"+createHash("sha256").update(script).digest("base64");
for(const [route,rpc,title] of [["medical-id-share","get_shared_pet_medical_id","Medical ID"],["vet-visit-share","get_vet_visit_package","Vet visit"]]){
  const folder=path.resolve(out,route);
  if(!fs.existsSync(folder)) fs.mkdirSync(folder,{recursive:true});
  fs.writeFileSync(path.join(folder,"viewer.js"),script);
  fs.writeFileSync(path.join(folder,"index.html"),`<!DOCTYPE html>
<html lang="en"><meta charset="utf-8"><title>Petwell · ${title}</title>
<meta name="referrer" content="no-referrer"><meta name="robots" content="noindex,nofollow,noarchive">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'; script-src 'self'; connect-src ${base}; img-src data:; style-src 'unsafe-inline'">
<style>*{box-sizing:border-box}body{margin:0 auto;padding:24px;max-width:720px;background:#f8f8ef;font:17px/1.5 system-ui;color:#1a3830;overflow-wrap:anywhere}header{font:700 24px Georgia;color:#126453}button{color:white;background:#135f50;border:none;padding:14px 22px;border-radius:40px;font-weight:bold}h1{font:36px Georgia;margin:22px 0 8px}h2{font-size:18px;color:#175948;border-top:1px solid #c7d6ce;padding-top:12px;margin-bottom:3px}p{white-space:pre-wrap;margin:8px 0}img{max-width:100%;max-height:430px}article{margin-bottom:24px}small{display:block;margin:12px 0}@media print{button{display:none}body{background:white}h2{break-after:avoid}}</style>
<body data-rpc="${rpc}"><header>petwell &nbsp; / &nbsp; ${title}</header><p role="status">Checking access…</p>
<noscript>Enable JavaScript to verify this link.</noscript><button hidden>Retry</button><article></article><button id="print" hidden>Print or save PDF</button>
<script src="viewer.js" integrity="${sri}"></script></body></html>`);
}
fs.writeFileSync(path.join(out,".htaccess"),`<IfModule mod_headers.c>
Header always set Cache-Control "private, no-store"
Header always set Referrer-Policy "no-referrer"
Header always set X-Frame-Options "DENY"
Header always set X-Content-Type-Options "nosniff"
Header always set X-Robots-Tag "noindex, nofollow, noarchive"
</IfModule>
`);
