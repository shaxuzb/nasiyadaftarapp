import * as Crypto from "expo-crypto";
import type { QueryClient } from "@tanstack/react-query";

import type { Customer } from "../../clients/types";
import type { TransactionType } from "../../transactions/types";
import { createClientTransaction } from "../../transactions/services/transactionsService";
import { loadClientAlias } from "../../offline/db/savedDataRepository";
import {
  isUnreachableWrite,
  queueTransactionCreate,
  shouldQueueRightAway,
} from "../../offline/sync/offlineWrites";
import { invalidateClientDomain } from "../../../core/query/clientInvalidation";
import type { QueryScope } from "../../../core/query/queryKeys";
import { todayDateOnly } from "../../../utils/dateOnly";

export interface WriteTransactionInput {
  scope: QueryScope;
  userId: number;
  organizationId: number;
  customer: Customer;
  type: TransactionType;
  amount: number;
  note: string;
  dueDate: string | null;
  queryClient: QueryClient;
}

/**
 * Saves a debt or payment the assistant prepared and the user confirmed. The
 * same path as the transaction sheet's (see its `save`): one uuid for the
 * request and its queued copy, queued when the server does not answer or is
 * known to be down, and the customer's screens refreshed after a real save.
 * Returns whether it was queued on the phone instead of saved.
 */
export async function writeTransaction(input: WriteTransactionInput): Promise<{ queued: boolean }> {
  const request = {
    type: input.type,
    amount: input.amount,
    date: todayDateOnly(),
    note: input.note,
    ...(input.type === "debt" && input.dueDate ? { dueDate: input.dueDate } : {}),
  };
  const uuid = Crypto.randomUUID();
  let customerId = input.customer.id;
  // A customer added offline that the server has since received: its real id.
  if (customerId < 0) customerId = (await loadClientAlias(input.scope, customerId))?.serverId ?? customerId;

  const queue = async () => {
    const target = { ...input.customer, id: customerId };
    if (target.id < 0 && !target.uuid) throw new Error("Cannot queue the write");
    await queueTransactionCreate({
      userId: input.userId,
      organizationId: input.organizationId,
      customer: target,
      data: { uuid, ...request },
    });
  };

  if (customerId < 0 || shouldQueueRightAway()) {
    await queue();
    return { queued: true };
  }
  try {
    await createClientTransaction(customerId, { ...request, uuid });
  } catch (error) {
    if (!isUnreachableWrite(error)) throw error;
    await queue();
    return { queued: true };
  }
  void invalidateClientDomain(input.queryClient, input.scope, "transaction", customerId).catch(() => undefined);
  return { queued: false };
}
