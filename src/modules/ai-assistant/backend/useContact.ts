import { useState } from "react";
import { Linking } from "react-native";

import type { SheetRenderProps } from "../../../bottom-sheet/types";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import { useRegionalProductCapabilities } from "../../../hooks/useRegionalProductCapabilities";
import { useTranslation } from "../../../i18n";
import { navigationRef } from "../../../navigation/navigationRef";
import { getClientSmsCapabilities } from "../../client-sms/utils/smsPermissions";
import { getClientById } from "../../clients/services/clientsService";
import { useOrganizationAccess } from "../../organization/hooks/useOrganizationAccess";

/**
 * Reaching a customer from the analysis. An SMS is never sent from here: the
 * SMS screen opens with them ticked, and asks before anything leaves.
 */
export function useContact(closeSheet: SheetRenderProps<"debtAnalysis">["closeSheet"]) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { showToast } = useToast();
  const { readOnly } = useOrganizationAccess();
  const { clientSmsVisible } = useRegionalProductCapabilities();
  const sms = getClientSmsCapabilities(user?.permissions, user?.subscription);
  const [reaching, setReaching] = useState<"call" | "sms" | null>(null);

  const go = (move: () => void) =>
    closeSheet(() => {
      if (navigationRef.isReady()) move();
    });
  const openSms = (ids: number[]) => go(() => navigationRef.navigate("ClientSms", { preselectedIds: ids }));
  /** Without the number at hand it is asked for first. Nobody is reached without one. */
  const reach = async (way: "call" | "sms", id: number, phone: string | undefined, then: (number: string) => unknown) => {
    if (reaching) return;
    setReaching(way);
    try {
      const number = (phone || (await getClientById(id)).phone || "").trim();
      if (number) await then(number);
      else showToast(t("customers.phoneMissing"), "error");
    } catch {
      showToast(t(way === "call" ? "transactions.callError" : "customers.fetchErrorTitle"), "error");
    } finally {
      setReaching(null);
    }
  };
  return {
    canSms: !readOnly && clientSmsVisible && sms.canView && sms.canSendBulk,
    sms: openSms,
    smsTo: (id: number, phone?: string) => reach("sms", id, phone, () => openSms([id])),
    open: (id: number) => go(() => navigationRef.navigate("CustomerDetail", { customerId: id })),
    reaching,
    call: (id: number, phone?: string) => reach("call", id, phone, (number) => Linking.openURL(`tel:${number}`)),
  };
}
