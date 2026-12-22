import assert from "node:assert/strict";
// @ts-expect-error Bun test helpers are development-only.
import { mock } from "bun:test";

const platform = { OS: "ios" };
let granted = true, canAskAgain = true, canceled = false, error = false;
let settings = 0, permissions = 0, shots = 0, library = 0;
let options: Record<string, unknown> = {};
let buttons: {text:string; onPress?:()=>void}[] = [];
const alerts: string[] = [];
mock.module("react-native", () => ({
  Platform: platform,
  Alert: { alert: (title:string, _:unknown, choices:typeof buttons = []) => {
    alerts.push(title);
    buttons = choices;
  }},
  Linking: {openSettings: async () => { settings++; }},
}));
mock.module("expo-image-picker", () => ({
  CameraType: {back: "back"},
  requestCameraPermissionsAsync: async () => {
    permissions++;
    return { granted, canAskAgain };
  },
  launchCameraAsync: async (opts:typeof options) => {
    shots++;
    options = opts;
    if (error) throw new Error("no camera");
    return canceled ? {canceled:true,assets:null} : {canceled:false,assets:[{uri:"camera.jpg"}]};
  },
  launchImageLibraryAsync: async (opts:typeof options) => {
    library++;
    options = opts;
    return {canceled:false,assets:[{uri:"gallery.jpg"}]};
  },
}));
const {pickPhoto,choosePhotoSource} = await import("../lib/pickPhoto");

let chosen = "";
choosePhotoSource("Pet photo", s=>{chosen=s;});
assert.equal(chosen, "");
assert.equal(permissions, 0);
buttons.find(b=>b.text==="Take photo")!.onPress!();
assert.equal(chosen,"camera");
const first = pickPhoto("camera");
assert.equal(await pickPhoto("camera"), null);
assert.equal((await first)?.uri, "camera.jpg");
assert.deepEqual(options.mediaTypes,["images"]);
assert.equal(options.cameraType, "back");
assert.equal(options.allowsEditing, false);
assert.equal(shots,1);
canceled = true;
assert.equal(await pickPhoto("camera"), null);
assert.equal(alerts.length,1);
canceled = false;
granted = false;
assert.equal(await pickPhoto("camera"), null);
assert.equal(buttons.some(b=>b.text==="Open Settings"), false);
canAskAgain = false;
assert.equal(await pickPhoto("camera"), null);
assert.equal(shots,2);
assert.equal(settings,0);
buttons.find(b=>b.text==="Open Settings")!.onPress!();
assert.equal(settings,1);
assert.equal((await pickPhoto("library",true))?.uri,"gallery.jpg");
assert.equal(permissions,4);
assert.equal(library,1);
assert.deepEqual(options.aspect,[1,1]);
granted = true;
error = true;
assert.equal(await pickPhoto("camera"),null);
assert.equal(alerts.at(-1),"Camera unavailable");
error = false;
assert.equal((await pickPhoto("camera",true))?.uri,"camera.jpg");
assert.equal(options.allowsEditing,true);
const previousPermissionCount=permissions;
assert.equal((await pickPhoto("library","label"))?.uri,"gallery.jpg");
assert.equal(permissions,previousPermissionCount);
assert.deepEqual(options.mediaTypes,["images"]);
assert.equal(options.allowsEditing,false);
assert.equal(options.aspect,undefined);
assert.equal((await pickPhoto("camera","document"))?.uri,"camera.jpg");
assert.equal(options.quality,1);
assert.equal(options.allowsEditing,false);
assert.equal(options.aspect,undefined);
assert.equal(permissions,previousPermissionCount+1);
platform.OS = "android";
const androidPermissions = permissions;
granted = false;
assert.equal((await pickPhoto("library"))?.uri, "gallery.jpg");
assert.equal(permissions, androidPermissions, "Choosing an Android photo needs no broad permission request");
assert.notEqual(options.legacy, true);
assert.equal(await pickPhoto("camera"), null);
assert.equal(alerts.at(-1), "Camera access is off");
granted = true;
assert.equal((await pickPhoto("camera"))?.uri, "camera.jpg");
assert.equal(permissions, androidPermissions + 2);
platform.OS = "web";
choosePhotoSource("Document",s=>{chosen=s;});
assert.equal(chosen,"library");
console.log("PASS camera capture, retake cancellation, double tap, access denial, settings recovery, profile crop and file fallback");
