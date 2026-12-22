const { AndroidConfig, withAndroidManifest } = require("expo/config-plugins");

// expo-image-picker 17 checks WRITE_EXTERNAL_STORAGE for camera capture only
// on Android 9 and earlier. Override the unbounded entries from native libraries.
module.exports = function withLegacyCameraStorage(config) {
  return withAndroidManifest(config, (mod) => {
    const { manifest } = AndroidConfig.Manifest.ensureToolsAvailable(mod.modResults);
    const name = "android.permission.WRITE_EXTERNAL_STORAGE";
    const other = (manifest["uses-permission"] ?? []).filter(
      (entry) => entry.$["android:name"] !== name
    );
    manifest["uses-permission"] = [
      ...other,
      { $: { "android:name": name, "android:maxSdkVersion": "28", "tools:node": "replace" } },
    ];
    return mod;
  });
};
