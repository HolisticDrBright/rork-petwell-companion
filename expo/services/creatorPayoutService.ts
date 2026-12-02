import { parsePartnerRows, parsePayoutRows, type PartnerRow, type PayoutRow } from "@/lib/creatorPayout";
import { supabase } from "@/lib/supabase";

/**
 * The creator payout statement, for admins. The database refuses anyone else
 * (private.creator_payouts checks private.is_admin()), so a refusal here is an
 * error like any other. Rows that cannot be read in full are refused whole.
 */
export const creatorPayoutService = {
  /** One line per creator for the quarter that starts on `quarterStart` (yyyy-mm-dd, UTC), as it stands now. */
  async statement(quarterStart: string): Promise<PayoutRow[]> {
    const { data, error } = await supabase.rpc("admin_creator_payouts", { p_quarter_start: quarterStart });
    if (error) throw error;
    const rows = parsePayoutRows(data);
    if (!rows) throw new Error("The statement could not be read.");
    return rows;
  },

  /** Every creator, with how many accounts have entered their code. */
  async partners(): Promise<PartnerRow[]> {
    const { data, error } = await supabase.rpc("admin_creator_partners");
    if (error) throw error;
    const rows = parsePartnerRows(data);
    if (!rows) throw new Error("The list of creators could not be read.");
    return rows;
  },
};
