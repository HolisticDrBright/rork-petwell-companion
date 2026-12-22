import * as ImagePicker from "expo-image-picker";
import { Alert, Linking, Platform } from "react-native";

export type PhotoSource = "camera" | "library";

// Profiles and records have one entry point. Open the browser file picker
// within the tap event so it preserves the user activation on mobile web.
export function choosePhotoSource(title: string, onChoose: (source: PhotoSource) => void) {
  if (Platform.OS === "web") return onChoose("library");
  Alert.alert(title, undefined, [
    { text: "Take photo", onPress: () => onChoose("camera") },
    { text: "Choose from library", onPress: () => onChoose("library") },
    { text: "Cancel", style: "cancel" },
  ], { cancelable: true });
}

let pickerOpen = false;

export async function pickPhoto(source: PhotoSource, purpose: boolean | "document" | "label" = false): Promise<ImagePicker.ImagePickerAsset | null> {
  if (pickerOpen) return null;
  pickerOpen = true;
  try {
    const profile = purpose === true;
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ["images"],
      quality: purpose === "document" ? 1 : profile ? 0.7 : 0.85,
      allowsEditing: profile,
      ...(profile ? { aspect: [1, 1] as [number, number] } : {}),
    };
    if (source === "camera") {
      const access = await ImagePicker.requestCameraPermissionsAsync();
      if (!access.granted) {
        const settings = () => Linking.openSettings().catch(() =>
          Alert.alert("Open your device settings", "Find Petwell and allow camera access, or choose a photo from your library.")
        );
        Alert.alert("Camera access is off", access.canAskAgain
          ? "Tap Take photo again and allow camera access, or choose a photo from your library."
          : "Allow Petwell to use your camera in device settings, or choose a photo from your library.",
          access.canAskAgain ? [{ text: "OK" }] : [
            { text: "Cancel", style: "cancel" },
            { text: "Open Settings", onPress: settings },
          ]);
        return null;
      }
    }
    const result = source === "camera"
      ? await ImagePicker.launchCameraAsync({ ...options, cameraType: ImagePicker.CameraType.back })
      : await ImagePicker.launchImageLibraryAsync(options);
    return result.canceled ? null : result.assets[0] ?? null;
  } catch {
    if (source === "camera") {
      Alert.alert("Camera unavailable", "Try again or choose a photo from your library.");
    } else {
      Alert.alert("Couldn’t open that photo", "Try a different photo or check Petwell’s photo access in device settings.");
    }
    return null;
  } finally {
    pickerOpen = false;
  }
}
