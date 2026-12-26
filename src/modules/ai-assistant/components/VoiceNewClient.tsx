import React, { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { BottomSheetTextInput } from "@gorhom/bottom-sheet";

import { useTheme } from "../../../hooks/useTheme";
import { useTranslation } from "../../../i18n";
import type { AppTheme } from "../../../types";
import { formatAmountInput, parseAmountInput } from "../../../utils/amountInput";
import { useMoney } from "../../currency/hooks/useMoney";
import { PhoneNumberInput } from "../../phone/components/PhoneNumberInput";
import { isOptionalPhoneValid, phoneFromStored, toE164, type PhoneValue } from "../../phone/utils/phoneNumber";
import { activeWarnings, type VoiceClient, type VoiceNewClient, type VoiceWarning } from "../backend/aiContract";
import { NoticeStrip } from "./NoticeStrip";
import { ms } from "../../../theme/scale";

export interface NewClientDraft {
  fullName: string;
  /** "+998..." or "". */
  phone: string;
  note: string;
  /** Positive: the customer owes it; negative: paid in advance. */
  initialBalance: number;
}

/**
 * "Yangi mijoz ..." was said: the customer's card, filled in from it and open
 * to edits. Anyone with the same phone or a close name is shown first, so the
 * same person is not added twice. Saved only by its own button.
 */
export function VoiceNewClient({
  draft,
  warnings,
  notes,
  duplicates,
  saving,
  onSave,
  onUseExisting,
}: {
  draft: VoiceNewClient;
  /** What is worth checking before saving. */
  warnings: VoiceWarning[];
  /** The server's own words for anything else. */
  notes: string[];
  /** Same phone first, then similar names. */
  duplicates: { phone: VoiceClient[]; similar: VoiceClient[] };
  saving: boolean;
  onSave(value: NewClientDraft): void;
  onUseExisting(client: VoiceClient): void;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const money = useMoney();
  const [fullName, setFullName] = useState(draft.fullName);
  const [phone, setPhone] = useState<PhoneValue>(() => phoneFromStored(draft.phone));
  const [note, setNote] = useState(draft.note);
  /** null: it was not clear who owes, so the user says it. */
  const [owes, setOwes] = useState<boolean | null>(
    warnings.includes("balanceSide") ? null : (draft.initialBalance ?? 0) >= 0,
  );
  const [balance, setBalance] = useState(() =>
    draft.initialBalance ? formatAmountInput(String(Math.abs(draft.initialBalance)), money.allowsFraction) : "",
  );
  const phoneOk = isOptionalPhoneValid(phone);
  const amount = parseAmountInput(balance) ?? 0;
  const sideMissing = owes === null && amount > 0;
  const canSave = fullName.trim().length > 0 && phoneOk && !sideMissing && !saving;
  const said = draft.initialBalance === null ? null : Math.abs(draft.initialBalance);
  const checks = activeWarnings(warnings, said, amount).filter((warning) => warning !== "balanceSide" || owes === null);

  const save = () => {
    if (!canSave) return;
    onSave({
      fullName: fullName.trim().replace(/\s+/g, " "),
      phone: toE164(phone),
      note: note.trim(),
      initialBalance: amount > 0 ? (owes ? amount : -amount) : 0,
    });
  };

  const existing = [...duplicates.phone, ...duplicates.similar.filter((item) => !duplicates.phone.some((p) => p.id === item.id))];

  return (
    <View style={styles.stack}>
      {existing.length ? (
        <View style={styles.duplicates}>
          <View style={styles.dupHeader}>
            <Ionicons name="people-outline" size={18} color={theme.warningColor} />
            <Text style={styles.dupTitle}>
              {duplicates.phone.length ? t("ai.newClient.phoneExists") : t("ai.newClient.similar")}
            </Text>
          </View>
          {existing.slice(0, 3).map((client) => (
            <Pressable
              key={client.id}
              accessibilityRole="button"
              accessibilityHint={t("ai.newClient.useExisting")}
              disabled={saving}
              onPress={() => onUseExisting(client)}
              style={({ pressed }) => [styles.dupRow, pressed && styles.pressed]}
            >
              <Text style={styles.dupName} numberOfLines={1}>{client.fullName}</Text>
              <Text style={styles.dupAction}>{t("ai.newClient.useExisting")}</Text>
              <Ionicons name="chevron-forward" size={16} color={theme.primary} />
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={styles.field}>
        <Text style={styles.label}>{t("customers.name")}</Text>
        <BottomSheetTextInput
          value={fullName}
          onChangeText={setFullName}
          editable={!saving}
          placeholder={t("customers.namePlaceholder")}
          placeholderTextColor={theme.textMuted}
          accessibilityLabel={t("customers.name")}
          style={styles.input}
        />
      </View>

      <PhoneNumberInput
        variant="sheet"
        compact
        label={t("customers.phoneOptional")}
        value={phone}
        onChange={setPhone}
        editable={!saving}
        error={phoneOk ? undefined : t("customers.phoneInvalid")}
      />

      <View style={styles.field}>
        <Text style={styles.label}>{t("customers.initialBalanceLabel")}</Text>
        <View style={styles.balanceRow}>
          <View style={styles.segment} accessibilityRole="radiogroup">
            {([true, false] as const).map((value) => (
              <Pressable
                key={String(value)}
                accessibilityRole="radio"
                accessibilityState={{ selected: owes === value }}
                disabled={saving}
                onPress={() => setOwes(value)}
                style={[styles.segmentItem, owes === value && styles.segmentOn]}
              >
                <Text style={[styles.segmentText, owes === value && { color: value ? theme.debtColor : theme.paymentColor }]}>
                  {t(value ? "customers.balanceDebt" : "customers.balanceAdvance")}
                </Text>
              </Pressable>
            ))}
          </View>
          <BottomSheetTextInput
            value={balance}
            onChangeText={(value) => setBalance(formatAmountInput(value, money.allowsFraction))}
            editable={!saving}
            keyboardType={money.allowsFraction ? "decimal-pad" : "number-pad"}
            placeholder={`0 ${money.label}`}
            placeholderTextColor={theme.textMuted}
            accessibilityLabel={t("customers.initialBalanceLabel")}
            style={[styles.input, styles.amount]}
          />
        </View>
        {checks.map((warning) => (
          <NoticeStrip key={warning} text={t(`ai.voice.warnings.${warning}`)} />
        ))}
        {notes.map((line) => (
          <NoticeStrip key={line} text={line} />
        ))}
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>{t("transactions.note")}</Text>
        <BottomSheetTextInput
          value={note}
          onChangeText={setNote}
          editable={!saving}
          maxLength={250}
          placeholder={t("transactions.notePlaceholder")}
          placeholderTextColor={theme.textMuted}
          accessibilityLabel={t("transactions.note")}
          style={styles.input}
        />
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !canSave, busy: saving }}
        disabled={!canSave}
        onPress={save}
        style={({ pressed }) => [styles.button, (!canSave || pressed) && styles.pressed]}
      >
        {saving ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <>
            <Ionicons name="person-add-outline" size={19} color="#FFFFFF" />
            <Text style={styles.buttonText}>{t("customers.addAction")}</Text>
          </>
        )}
      </Pressable>
    </View>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    stack: { gap: ms(11) },
    field: { gap: ms(5) },
    label: { fontSize: ms(13), fontWeight: "700", color: theme.textSecondary },
    input: {
      minHeight: ms(47),
      paddingHorizontal: ms(12),
      borderRadius: ms(14),
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.inputBackground,
      fontSize: ms(16),
      color: theme.text,
    },
    balanceRow: { flexDirection: "row", gap: ms(8), alignItems: "center" },
    segment: { flexDirection: "row", padding: ms(3), borderRadius: ms(13), backgroundColor: theme.inputBackground },
    segmentItem: { paddingHorizontal: ms(12), paddingVertical: ms(9), borderRadius: ms(10) },
    segmentOn: { backgroundColor: theme.surface },
    segmentText: { fontSize: ms(14), fontWeight: "700", color: theme.textSecondary },
    amount: { flex: 1, fontVariant: ["tabular-nums"], fontWeight: "700" },
    duplicates: { gap: ms(6), padding: ms(11), borderRadius: ms(16), backgroundColor: theme.warningBg },
    dupHeader: { flexDirection: "row", alignItems: "center", gap: ms(7) },
    dupTitle: { flex: 1, fontSize: ms(14), lineHeight: ms(19), fontWeight: "700", color: theme.text },
    dupRow: {
      minHeight: ms(42),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(6),
      paddingHorizontal: ms(10),
      borderRadius: ms(12),
      backgroundColor: theme.surface,
    },
    dupName: { flex: 1, fontSize: ms(15), fontWeight: "600", color: theme.text },
    dupAction: { fontSize: ms(13), fontWeight: "700", color: theme.primary },
    button: {
      minHeight: ms(50),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: ms(7),
      borderRadius: ms(16),
      backgroundColor: theme.primaryFill,
    },
    buttonText: { fontSize: ms(16), fontWeight: "700", color: "#FFFFFF" },
    pressed: { opacity: 0.75 },
  });
