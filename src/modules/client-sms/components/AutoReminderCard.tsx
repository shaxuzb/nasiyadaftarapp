import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTheme } from "../../../hooks/useTheme";
import { useAuth } from "../../../context/AuthContext";
import { useCurrentSubscription } from "../../subscription/hooks/useSubscription";
import { normalizePlanCode } from "../../subscription/utils/upgradeOptions";
import { SubscriptionUpgradeModal } from "../../subscription/components/SubscriptionUpgradeModal";
import { useToast } from "../../../context/ToastContext";
import { useTranslation } from "../../../i18n";
import { useAutoReminderSettings, useIsSavingAutoReminder, useUpdateAutoReminderSettings } from "../hooks/useClientSms";
import { useMoney } from "../../currency/hooks/useMoney";
import { ms } from "../../../theme/scale";

/** No second settings screen: this card belongs to the existing SMS settings flow. */
export function AutoReminderCard() {
  const theme = useTheme();
  const { t } = useTranslation();
  // The threshold is a customer's debt: in the organization's currency.
  const money = useMoney();
  const { showToast } = useToast();
  const query = useAutoReminderSettings();
  const update = useUpdateAutoReminderSettings();
  const saving = useIsSavingAutoReminder();
  const settings = query.data;
  const { user } = useAuth();
  const subscriptionQuery = useCurrentSubscription();
  const subscription = subscriptionQuery.data ?? user?.subscription;
  const premium = normalizePlanCode(subscription?.planCode) === "PREMIUM";
  const [buyOpen, setBuyOpen] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [days, setDays] = useState("");
  const [balance, setBalance] = useState("");
  const [expanded, setExpanded] = useState(false);

  // On the values, not the object: the debt-closed SMS saves the same settings,
  // and that must not wipe what is being typed here.
  const savedEnabled = settings?.enabled;
  const savedDays = settings?.intervalDays;
  const savedBalance = settings?.minBalance;
  useEffect(() => {
    if (savedEnabled === undefined) return;
    setEnabled(savedEnabled);
    setDays(String(savedDays));
    setBalance(String(savedBalance));
  }, [savedBalance, savedDays, savedEnabled]);

  const numericDays = Number(days.trim());
  const numericBalance = Number(balance.trim());
  const valid = Boolean(days.trim()) && Boolean(balance.trim()) &&
    Number.isSafeInteger(numericDays) &&
    numericDays >= (settings?.minIntervalDays ?? 1) &&
    Number.isFinite(numericBalance) && numericBalance >= 0;
  const changed = Boolean(settings) && (
    enabled !== settings!.enabled || numericDays !== settings!.intervalDays || numericBalance !== settings!.minBalance
  );
  const busy = query.isPending || saving;

  const save = async () => {
    if (!premium || !settings?.available || !valid || saving) {
      showToast(t("smsSettings.autoReminderValidation"), "error");
      return;
    }
    try {
      await update.mutateAsync({ enabled, intervalDays: numericDays, minBalance: numericBalance });
      showToast(t("smsSettings.autoReminderSaved"), "success");
    } catch {
      showToast(t("smsSettings.autoReminderSaveError"), "error");
    }
  };

  return (
    <>
    <View style={[styles.card, { borderColor: theme.border, backgroundColor: theme.surface }]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
        onPress={() => setExpanded(value => !value)} style={styles.heading}>
        <View style={[styles.icon, { backgroundColor: theme.primaryLight }]}>
          <Ionicons name="notifications-outline" size={22} color={theme.primary} />
        </View>
        <View style={styles.headingCopy}>
          <Text style={[styles.title, { color: theme.text }]}>{t("smsSettings.autoReminderTitle")}</Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>{t("smsSettings.autoReminderInfo")}</Text>
          {!query.isPending && settings ? (
            <Text style={[styles.subtitle, { color: theme.primary, fontWeight: "700" }]}>
              {!settings.available ? t("smsSettings.autoReminderLocked") :
                settings.enabled ? t("smsSettings.autoReminderEnabled") : t("smsSettings.autoReminderDisabled")}
            </Text>
          ) : null}
        </View>
        <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={20} color={theme.textMuted} />
      </Pressable>
      {(!subscription && subscriptionQuery.isPending) ? <ActivityIndicator color={theme.primary} /> : !premium ? (
        <View style={styles.upgrade}>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>{t("smsSettings.autoReminderPremiumHint")}</Text>
          <Pressable accessibilityRole="button" onPress={() => setBuyOpen(true)} style={[styles.button, { backgroundColor: theme.primaryFill }]}>
            <Text style={styles.buttonText}>{t("smsSettings.autoReminderBuyPremium")}</Text>
          </Pressable>
        </View>
      ) : expanded ? <>
        {settings?.available ? (
          <View style={styles.switchRow}>
            <Text style={[styles.label, { color: theme.text }]}>
              {t("smsSettings.autoReminderEnabled")}
            </Text>
            <Switch accessibilityLabel={t("smsSettings.autoReminderEnabled")} disabled={busy}
              value={enabled} onValueChange={setEnabled} trackColor={{ true: theme.primaryFill }} />
          </View>
        ) : null}
      {query.isPending ? <ActivityIndicator color={theme.primary} /> :
        query.isError ? (
          <Pressable accessibilityRole="button" onPress={() => void query.refetch()} style={styles.retry}>
            <Text style={{ color: theme.dangerColor }}>{t("smsSettings.autoReminderLoadError")}</Text>
            <Text style={{ color: theme.primary }}>{t("smsSettings.autoReminderRetry")}</Text>
          </Pressable>
        ) : settings && !settings.available ? (
          <Text style={[styles.locked, { color: theme.textSecondary, backgroundColor: theme.inputBackground }]}>
            {t("smsSettings.autoReminderNotAvailable")}
          </Text>
        ) : settings ? (
          <View style={styles.form}>
            <Text style={[styles.summary, { color: theme.text }]}>
              {t("smsSettings.autoReminderSummary", { count: valid ? numericDays : settings.intervalDays })}
            </Text>
            <View style={styles.inputs}>
              <View style={styles.field}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>{t("smsSettings.autoReminderInterval")}</Text>
                <TextInput value={days} onChangeText={setDays} editable={!update.isPending}
                  keyboardType="number-pad" maxLength={3} accessibilityLabel={t("smsSettings.autoReminderInterval")}
                  style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.inputBackground }]} />
                <Text style={[styles.hint, { color: theme.textMuted }]}>
                  {t("smsSettings.autoReminderMin", { count: settings.minIntervalDays })}
                </Text>
              </View>
              <View style={styles.field}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>{t("smsSettings.autoReminderBalance", { currency: money.label })}</Text>
                <TextInput value={balance} onChangeText={setBalance} editable={!update.isPending}
                  keyboardType="numeric" maxLength={14} accessibilityLabel={t("smsSettings.autoReminderBalance", { currency: money.label })}
                  style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.inputBackground }]} />
              </View>
            </View>
            <Pressable accessibilityRole="button" disabled={!valid || !changed || saving}
              onPress={() => void save()} style={[styles.button, { backgroundColor: theme.primaryFill, opacity: valid && changed && !saving ? 1 : 0.45 }]}>
              {update.isPending ? <ActivityIndicator color="#FFFFFF" size="small" /> :
                <Text style={styles.buttonText}>{t("smsSettings.autoReminderSave")}</Text>}
            </Pressable>
          </View>
        ) : null}
      </> : null}
    </View>
    <SubscriptionUpgradeModal visible={buyOpen} reason="auto-reminder" subscription={subscription}
      onClose={() => { setBuyOpen(false); void subscriptionQuery.refetch(); }} />
    </>
  );
}
const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: ms(18), padding: ms(14), gap: ms(12) },
  heading: { flexDirection: "row", gap: ms(11), alignItems: "flex-start" },
  icon: { width: ms(39), height: ms(39), borderRadius: ms(14), alignItems: "center", justifyContent: "center" },
  headingCopy: { flex: 1, gap: ms(4) },
  title: { fontSize: ms(15), fontWeight: "800" },
  subtitle: { fontSize: ms(12), lineHeight: ms(18) },
  form: { gap: ms(11) },
  upgrade: { gap: ms(11), paddingTop: ms(7) },
  switchRow: { minHeight: ms(40), flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  summary: { fontSize: ms(13), fontWeight: "600" },
  inputs: { flexDirection: "row", gap: ms(11) },
  field: { flex: 1, gap: ms(5), minWidth: 0 },
  label: { fontSize: ms(12), fontWeight: "600" },
  input: { minHeight: ms(42), borderRadius: ms(10), borderWidth: 1, paddingHorizontal: ms(11), fontSize: ms(14) },
  hint: { fontSize: ms(12) },
  button: { minHeight: ms(42), borderRadius: ms(12), alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#FFFFFF", fontSize: ms(14), fontWeight: "700" },
  locked: { padding: ms(11), borderRadius: ms(10), fontSize: ms(13) },
  retry: { gap: ms(7), paddingVertical: ms(7) },
});
