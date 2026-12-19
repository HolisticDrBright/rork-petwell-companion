import * as Application from "expo-application";
import Constants from "expo-constants";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as Mail from "expo-mail-composer";
import { useState } from "react";
import { Image, Linking, Platform, Text, TextInput, View } from "react-native";
import { config } from "@/lib/config";
import Colors, { Fonts, Radius, Space } from "@/constants/colors";
import { PrimaryButton } from "./ui";

const version = Application.nativeApplicationVersion ?? Constants.expoConfig?.version;
export const appVersion = ["Petwell", version && "v" + version, Application.nativeBuildVersion && "Build " + Application.nativeBuildVersion].filter(Boolean).join(" · ");
const diagnostics = [appVersion, Constants.platform?.ios?.model, Platform.OS + " " + Platform.Version].filter(Boolean).join("\n");

export function ProblemReport() {
  const [open,setOpen] = useState(false);
  const [description,setDescription] = useState("");
  const [image,setImage] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const native = Platform.OS !== "web";
  async function pick() {
    setBusy(true); setError("");
    try {
      const selection = await ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],allowsMultipleSelection:false});
      if (selection.canceled) return;
      const raw = await ImageManipulator.manipulate(selection.assets[0].uri).renderAsync();
      const copy = await raw.saveAsync({format:SaveFormat.JPEG, compress:0.85});
      setImage(copy.uri);
    } catch { setError("Couldn’t attach this image. Choose another screenshot or continue without one."); }
    finally { setBusy(false); }
  }
  async function compose() {
    setBusy(true); setError("");
    const subject = "Petwell issue · " + appVersion;
    const body = description.trim() + "\n\n" + diagnostics;
    try {
      if (native && await Mail.isAvailableAsync()) {
        await Mail.composeAsync({recipients:[config.supportEmail],subject,body,attachments:image ? [image] : []});
      } else if (image) setError("This device can’t attach a screenshot automatically. Remove it, then attach it in your email app.");
      else await Linking.openURL("mailto:" + config.supportEmail + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body));
    } catch { setError("Couldn’t open email. You can copy these details to " + config.supportEmail + "."); }
    finally { setBusy(false); }
  }
  if (!open) return <PrimaryButton label="Report a problem" variant="ghost" onPress={()=>setOpen(true)}/>;
  return <View style={{gap:Space.sm}}>
    <Text style={Fonts.h3}>Report a problem</Text>
    <Text style={Fonts.bodySoft}>Review your email to {config.supportEmail} before sending. Leave out passwords, names, medical records and private details.</Text>
    <TextInput value={description} onChangeText={setDescription} accessibilityLabel="Describe the problem" multiline maxLength={900}
      placeholder="What happened? Which steps led to it?" style={{...Fonts.body,minHeight:100,padding:12,borderRadius:Radius.sm,backgroundColor:Colors.cream2}}/>
    <Text selectable style={Fonts.small}>{diagnostics}</Text>
    {image ? <Image accessibilityLabel="Selected screenshot" resizeMode="contain" style={{height:180,width:"100%"}} source={{uri:image}}/> : null}
    {native ? <PrimaryButton label={image ? "Remove screenshot" : "Attach a screenshot (optional)"} disabled={busy} variant="outline" onPress={()=>image ? setImage("") : void pick()}/>
      : <Text style={Fonts.small}>You can attach a screenshot in your email app.</Text>}
    {!!error && <Text accessibilityRole="alert" style={Fonts.body}>{error}</Text>}
    <PrimaryButton label="Review email" disabled={busy || !description.trim()} onPress={()=>void compose()}/>
    <PrimaryButton label="Close and clear" variant="ghost" disabled={busy} onPress={()=>{setImage("");setDescription("");setError("");setOpen(false);}}/>
  </View>;
}
