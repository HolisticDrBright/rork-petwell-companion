import { isAccessRefusal, isMedicalIdCard, medicalIdShareUrl, type MedicalIdCard, type MedicalIdFields } from "@/lib/medicalId";
import { supabase } from "@/lib/supabase";
import { configuredVisitViewer } from "@/services/vetVisitPackageService";
import type { Json } from "@/types/db";

/**
 * Medical ID over the network. Every card, whoever asks for it, is built by
 * one database function; this service only carries it and refuses a payload it
 * does not recognise rather than rendering part of an emergency card.
 *
 * Share links use the same web viewer address as vet-visit packages
 * (EXPO_PUBLIC_PETWELL_SHARE_WEB_URL), so there is one host to configure.
 */

export const medicalIdKey = (petId: string) => ["medical-id", petId] as const;
export const medicalIdLinkKey = (petId: string) => ["medical-id-link", petId] as const;

/** `url` is null on a build with no web viewer configured: the link exists and can be turned off, but not shown. */
export interface MedicalIdLink {
  id: string;
  url: string | null;
  createdAt: string;
}

/** Whether this build can show and print share links at all. */
export const medicalIdSharingAvailable = (): boolean => configuredVisitViewer() !== null;

function asCard(data: unknown): MedicalIdCard {
  if (!isMedicalIdCard(data)) throw new Error("The Medical ID could not be read.");
  return data;
}

function asLink(data: unknown): MedicalIdLink | null {
  if (data === null || data === undefined) return null;
  const record = data as { id?: unknown; token?: unknown; created_at?: unknown };
  if (typeof record.id !== "string" || typeof record.token !== "string" || typeof record.created_at !== "string") {
    throw new Error("The sharing link could not be read.");
  }
  return { id: record.id, url: medicalIdShareUrl(configuredVisitViewer(), record.token), createdAt: record.created_at };
}

export const medicalIdService = {
  /**
   * The card as the signed-in reader is allowed to see it, or null when the
   * owner has not shared it with them.
   *
   * "Not shared" is returned, not thrown, on purpose. The screens keep a card on
   * display when a refresh merely fails; an answer of null replaces what was
   * there, so a card the owner has taken back cannot linger or come back.
   */
  async card(petId: string): Promise<MedicalIdCard | null> {
    const { data, error } = await supabase.rpc("pet_medical_id", { p_pet_id: petId });
    if (error) {
      if (isAccessRefusal(error)) return null;
      throw error;
    }
    return asCard(data);
  },

  /** Owner only. Returns the card as it now stands. */
  async save(petId: string, fields: MedicalIdFields): Promise<MedicalIdCard> {
    const { data, error } = await supabase.rpc("save_pet_medical_id", { p_pet_id: petId, p_fields: fields as unknown as Json });
    if (error) throw error;
    return asCard(data);
  },

  /** Owner only. The live share link, or null when sharing is off. */
  async link(petId: string): Promise<MedicalIdLink | null> {
    const { data, error } = await supabase.rpc("pet_medical_id_link", { p_pet_id: petId });
    if (error) throw error;
    return asLink(data);
  },

  /** Owner only. Turns sharing on; asking again returns the same link. */
  async share(petId: string): Promise<MedicalIdLink> {
    const { data, error } = await supabase.rpc("share_pet_medical_id", { p_pet_id: petId });
    if (error) throw error;
    const link = asLink(data);
    if (!link) throw new Error("The sharing link was not created.");
    return link;
  },

  /** Owner only. Turns sharing off at once; printed codes stop working. */
  async revoke(petId: string): Promise<void> {
    const { error } = await supabase.rpc("revoke_pet_medical_id_link", { p_pet_id: petId });
    if (error) throw error;
  },

  /** Signed out: the card behind a share link, or null if the link is wrong or was turned off. */
  async openShared(token: string): Promise<MedicalIdCard | null> {
    if (!/^[a-f0-9]{64}$/.test(token)) return null;
    const { data, error } = await supabase.rpc("get_shared_pet_medical_id", { p_token: token });
    if (error) throw error;
    return isMedicalIdCard(data) ? data : null;
  },
};
