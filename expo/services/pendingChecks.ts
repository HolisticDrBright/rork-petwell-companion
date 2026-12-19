import AsyncStorage from "@react-native-async-storage/async-storage";
import { getUserId } from "@/lib/backend";
import { triageService, type CheckRecord } from "./triageService";

// Keep a separate, account-scoped copy until all three server writes succeed.
// A device write failure must never block the immediate result or a cloud save.
const prefix = (owner: string) => "petwell.pendingCheck.v1." + owner + ".";
const memory = new Map<string, CheckRecord>();
const sending = new Map<string, Promise<boolean>>();
const listeners = new Set<() => void>();
export function watchPending(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
function notify() { for (const fn of listeners) fn(); }

export async function pendingFor(owner: string) {
  if (owner !== getUserId()) return [];
  const keys = (await AsyncStorage.getAllKeys()).filter(k => k.startsWith(prefix(owner)));
  for (const k of keys) {
    if (memory.has(k)) continue;
    const raw = await AsyncStorage.getItem(k);
    if (!raw || getUserId() !== owner) continue;
    const check = JSON.parse(raw) as CheckRecord;
    if (check.owner !== owner || k !== prefix(owner) + check.id || !Array.isArray(check.answers)) throw Error("Invalid pending check");
    memory.set(k, check);
  }
  return [...memory.values()].filter(check => owner === getUserId() && check.owner === owner);
}

export function sendCheck(check: CheckRecord, first = false): Promise<boolean> {
  const key = prefix(check.owner) + check.id;
  const existing = sending.get(key);
  if (existing) return existing;
  if (getUserId() !== check.owner) return Promise.resolve(false);
  memory.set(key, check);
  const task = (async () => {
    try {
      if (first) await AsyncStorage.setItem(key, JSON.stringify(check)).catch(() => {});
      await triageService.saveCheck(check);
      await AsyncStorage.removeItem(key);
      memory.delete(key);
      return true;
    } catch { return false; }
    finally { sending.delete(key); notify(); }
  })();
  sending.set(key, task);
  return task;
}
export function clearCheckMemory() {
  memory.clear();
  notify();
}
