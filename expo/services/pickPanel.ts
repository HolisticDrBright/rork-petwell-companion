import {File} from "expo-file-system";
export async function pickPanel():Promise<string|null> {
  const raw=await File.pickFileAsync(undefined,"application/pdf");
  const f=Array.isArray(raw)?raw[0]:raw;
  if(!f) return null;
  if(f.size>3145728) throw Error("size");
  return f.base64();
}
