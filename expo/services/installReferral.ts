import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Application from "expo-application";
import { Platform } from "react-native";
import { forgetPlayCandidate, playCandidate } from "@/lib/referralLink";

let queue: Promise<unknown> = Promise.resolve();
export function installationReferral(clear = false): Promise<string | null> {
  if (Platform.OS !== "android") return Promise.resolve(null);
  const work = queue.then(async () => {
    const when = (await Application.getInstallationTimeAsync()).getTime();
    if (clear) {
      await forgetPlayCandidate(AsyncStorage, when);
      return null;
    }
    return playCandidate(AsyncStorage, when, Date.now(), () => Application.getInstallReferrerAsync());
  }).catch(() => null);
  queue = work;
  return work;
}
