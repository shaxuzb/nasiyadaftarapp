import React, { useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTheme } from "../../../hooks/useTheme";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import { getLocalizedApiErrorMessage, useTranslation } from "../../../i18n";
import { useCurrentSubscription } from "../../subscription/hooks/useSubscription";
import { normalizePlanCode } from "../../subscription/utils/upgradeOptions";
import { SubscriptionUpgradeModal } from "../../subscription/components/SubscriptionUpgradeModal";
import { useAutoReminderSettings, useIsSavingAutoReminder, useUpdateAutoReminderSettings } from "../hooks/useClientSms";
import { ms } from "../../../theme/scale";

/** An SMS to the customer whose payment closed the debt. One switch, saved at once. */
export function PaidOffSmsCard() {
  const theme = useTheme();
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { user } = useAuth();
  const subscriptionQuery = useCurrentSubscription();
  const subscription = subscriptionQuery.data ?? user?.subscription;
  const premium = normalizePlanCode(subscription?.planCode) === "PREMIUM";
  const { data: settings } = useAutoReminderSettings();
  const update = useUpdateAutoReminderSettings();
  const saving = useIsSavingAutoReminder();
  const [buyOpen, setBuyOpen] = useState(false);

  // The server does not know this setting yet: nothing to switch.
  if (settings?.paidOffEnabled === undefined) return null;

  const { available } = settings;
  const value = available && (update.isPending
    ? update.variables.paidOffEnabled === true
    : settings.paidOffEnabled);

  const change = async (next: boolean) => {
    if (saving) return;
    try {
      // The reminder goes back as the server has it; only its interval may be
      // from before the minimum was raised, and such a one is refused.
      await update.mutateAsync({
        enabled: settings.enabled,
        intervalDays: Math.max(settings.intervalDays, settings.minIntervalDays),
        minBalance: settings.minBalance,
        paidOffEnabled: next,
      });
      showToast(t("smsSettings.autoReminderSaved"), "success");
    } catch (error) {
      showToast(getLocalizedApiErrorMessage(error, "smsSettings.paidOffSaveError", t), "error");
    }
  };

  return (
    <View style={[styles.card, { borderColor: theme.border, backgroundColor: theme.surface }]}>
      <View style={[styles.icon, { backgroundColor: theme.primaryLight }]}>
        <Ionicons name="checkmark-circle-outline" size={22} color={theme.primary} />
      </View>
      <View style={styles.copy}>
        <Text style={[styles.title, { color: theme.text }]}>{t("smsSettings.paidOffTitle")}</Text>
        <Text style={[styles.info, { color: theme.textSecondary }]}>{t("smsSettings.paidOffInfo")}</Text>
        {!available && premium ? (
          <Text style={[styles.info, { color: theme.textMuted }]}>{t("smsSettings.paidOffNotAvailable")}</Text>
        ) : !available ? (
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setBuyOpen(true)} style={styles.locked}>
            <Text style={[styles.info, styles.lockedText, { color: theme.primary }]}>{t("smsSettings.autoReminderLocked")}</Text>
            <Ionicons name="chevron-forward" size={13} color={theme.primary} />
          </Pressable>
        ) : null}
      </View>
      {available ? (
        <Switch accessibilityLabel={t("smsSettings.paidOffTitle")} accessibilityHint={t("smsSettings.paidOffInfo")}
          disabled={saving} value={value} onValueChange={(next) => void change(next)}
          trackColor={{ false: theme.border, true: theme.primaryFill }}
          thumbColor="#FFFFFF" ios_backgroundColor={theme.border} />
      ) : null}
      <SubscriptionUpgradeModal visible={buyOpen} reason="auto-reminder" subscription={subscription}
        onClose={() => { setBuyOpen(false); void subscriptionQuery.refetch(); }} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "flex-start", borderWidth: 1, borderRadius: ms(18), padding: ms(14), gap: ms(11) },
  icon: { width: ms(39), height: ms(39), borderRadius: ms(14), alignItems: "center", justifyContent: "center" },
  copy: { flex: 1, minWidth: 0, gap: ms(4) },
  title: { fontSize: ms(15), fontWeight: "800" },
  info: { fontSize: ms(12), lineHeight: ms(18) },
  locked: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: ms(3) },
  lockedText: { fontWeight: "700" },
});
