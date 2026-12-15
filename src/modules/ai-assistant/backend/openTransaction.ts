import type { TransactionSheetProps } from "../../../bottom-sheet/types";
import type { Customer } from "../../clients/types";
import { isCustomerBlacklisted } from "../../clients/utils/blacklist";
import type { VoiceClient, VoiceProposal } from "./aiContract";

/**
 * The ordinary transaction form, filled in from what was said. The phone's own
 * copy of the customer adds what the answer leaves out (phone, blacklist).
 */
export function transactionFormFor(
  client: VoiceClient,
  known: Customer | undefined,
  proposal: VoiceProposal,
): TransactionSheetProps {
  return {
    customerId: client.id,
    customerName: known?.fullName ?? client.fullName,
    customerPhone: known?.phone,
    isBlacklisted: known ? isCustomerBlacklisted(known) : undefined,
    currentBalance: known?.currentBalance ?? client.currentBalance,
    type: proposal.type ?? "debt",
    prefill: { amount: proposal.amount, note: proposal.note, dueDate: proposal.dueDate, voice: proposal },
  };
}
