import React, { useImperativeHandle, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { useTheme } from "../../../hooks/useTheme";
import { useTranslation, getLocalizedApiErrorMessage } from "../../../i18n";
import { useToast } from "../../../context/ToastContext";
import type { AppTheme } from "../../../types";
import { getInitials } from "../../../utils";
import { hapticError, hapticSuccess, hapticTap } from "../../../utils/haptics";
import { requireInternet } from "../../offline/state/connectionNotice";
import { phoneFromStored, toE164 } from "../../phone/utils/phoneNumber";
import { useMoney } from "../../currency/hooks/useMoney";
import type { Customer } from "../../clients/types";
import type { TransactionProposal } from "../types";
import { writeTransaction } from "../services/writeTransaction";
import { useAssistantEnvironment } from "../hooks/useAssistantEnvironment";

export type ProposalOutcome = "saved" | "queued" | "cancelled";

/** Pressing the card's buttons for the user who asked aloud; each says what happened. */
export interface ProposalControl {
  save(): Promise<string>;
  cancel(): string;
}

interface Props {
  ref?: React.Ref<ProposalControl>;
  proposal: TransactionProposal;
  outcome?: ProposalOutcome;
  /** `byVoice`: the user asked aloud and the assistant pressed it for them. */
  onOutcome(outcome: ProposalOutcome, customer?: Customer, byVoice?: boolean): void;
  onEdit(customer: Customer, proposal: TransactionProposal): void;
}

/**
 * What the assistant understood, laid out to check before anything is
 * written. Saving is the user's decision: a tap, or saying so in a live talk.
 */
export function ProposalCard({ ref, proposal, outcome, onOutcome, onEdit }: Props) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const money = useMoney();
  const { showToast } = useToast();
  const env = useAssistantEnvironment();
  const { resolution } = proposal;

  const [chosen, setChosen] = useState<Customer | null>(
    resolution.status === "found" ? resolution.customer : null,
  );
  // Asked for a new customer even though similar names exist.
  const [createNew, setCreateNew] = useState(resolution.status === "new");
  const [name, setName] = useState(proposal.spokenName);
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);

  const debt = proposal.type === "debt";
  const accent = debt ? theme.debtColor : theme.paymentColor;
  const signed = `${debt ? "+" : "−"}${money.format(proposal.amount)}`;
  const balance = chosen?.currentBalance ?? 0;
  const nextBalance = balance + (debt ? proposal.amount : -proposal.amount);
  const choosing = resolution.status === "choose" && !chosen && !createNew;
  const done = outcome !== undefined;

  async function save(byVoice = false): Promise<string> {
    if (done) return outcome === "cancelled" ? "It was cancelled already." : "It is saved already.";
    if (busy.current) return "Saving is already in progress.";
    if (choosing) return "Several customers match: the user must pick one on the card first. Ask which one.";
    if (!env.enabled || env.userId === null || env.organizationId === null) {
      hapticError();
      showToast(t("profile.organizationNotSelected"), "error");
      return "Not saved: no shop is selected.";
    }
    if (!requireInternet(() => void save(byVoice))) return "Not saved: there is no internet.";
    busy.current = true;
    setSaving(true);
    try {
      let customer = chosen;
      if (!customer) {
        const fullName = name.trim().replace(/\s+/g, " ");
        if (!fullName) throw new Error(t("ai.proposal.nameRequired"));
        customer = await env.addCustomer({
          fullName,
          phone: phone.trim() ? toE164(phoneFromStored(phone.trim())) : "",
          note: "",
        });
      }
      const { queued } = await writeTransaction({
        scope: env.scope,
        userId: env.userId,
        organizationId: env.organizationId,
        customer,
        type: proposal.type,
        amount: proposal.amount,
        note: proposal.note || t(debt ? "transactions.debtNote" : "transactions.paymentNote"),
        dueDate: proposal.dueDate,
        queryClient: env.queryClient,
      });
      hapticSuccess();
      showToast(
        queued ? t("offline.queuedTransaction") : t(debt ? "transactions.debtSaved" : "transactions.paymentSaved"),
        "success",
      );
      onOutcome(queued ? "queued" : "saved", customer, byVoice);
      return queued
        ? `Kept on the phone for ${customer.fullName}; it is sent when the connection is back.`
        : `Saved for ${customer.fullName}.`;
    } catch (error) {
      hapticError();
      const message = getLocalizedApiErrorMessage(error, "transactions.saveError", t);
      showToast(message, "error");
      return `Not saved: ${message}`;
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  useImperativeHandle(ref, () => ({
    save: () => save(true),
    cancel: () => {
      if (done) return "Nothing to cancel.";
      if (busy.current) return "It is being saved already.";
      onOutcome("cancelled", undefined, true);
      return "Cancelled; nothing was saved.";
    },
  }));

  return (
    <View style={styles.card} accessibilityLabel={t(debt ? "ai.proposal.debt" : "ai.proposal.payment")}>
      <View style={styles.head}>
        <View style={[styles.badge, { backgroundColor: debt ? theme.debtBg : theme.paymentBg }]}>
          <Text style={[styles.badgeText, { color: accent }]}>
            {t(debt ? "ai.proposal.debt" : "ai.proposal.payment")}
          </Text>
        </View>
        <Text style={styles.muted}>{t("ai.proposal.today")}</Text>
      </View>
      <Text style={[styles.amount, { color: accent }]} adjustsFontSizeToFit numberOfLines={1}>
        {signed}
      </Text>

      {choosing && resolution.status === "choose" ? (
        <View style={styles.choices} accessibilityRole="radiogroup">
          <Text style={styles.question}>{t("ai.proposal.chooseTitle", { count: resolution.candidates.length })}</Text>
          {resolution.candidates.map((candidate) => (
            <Pressable
              key={candidate.id}
              accessibilityRole="radio"
              onPress={() => {
                hapticTap();
                setChosen(candidate);
              }}
              style={({ pressed }) => [styles.customer, styles.choice, pressed && styles.pressed]}
            >
              <View style={styles.avatar}>
                <Text style={styles.initials}>{getInitials(candidate)}</Text>
              </View>
              <View style={styles.flex}>
                <Text style={styles.name} numberOfLines={1}>{candidate.fullName}</Text>
                {candidate.phone ? <Text style={styles.muted}>{candidate.phone}</Text> : null}
              </View>
              <Text style={[styles.small, { color: theme.debtColor }]}>
                {money.formatBalance(candidate.currentBalance ?? 0)}
              </Text>
            </Pressable>
          ))}
          <Pressable
            accessibilityRole="button"
            onPress={() => setCreateNew(true)}
            style={({ pressed }) => [styles.newChoice, pressed && styles.pressed]}
          >
            <Ionicons name="person-add-outline" size={18} color={theme.primary} />
            <Text style={styles.link}>{t("ai.proposal.otherNew")}</Text>
          </Pressable>
        </View>
      ) : chosen ? (
        <View style={styles.customer}>
          <View style={styles.avatar}>
            <Text style={styles.initials}>{getInitials(chosen)}</Text>
          </View>
          <View style={styles.flex}>
            <Text style={styles.name} numberOfLines={1}>{chosen.fullName}</Text>
            {chosen.phone ? <Text style={styles.muted}>{chosen.phone}</Text> : null}
          </View>
          {!done && resolution.status === "choose" ? (
            <Pressable accessibilityRole="button" onPress={() => setChosen(null)} style={styles.change}>
              <Text style={styles.link}>{t("ai.proposal.change")}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <View style={styles.newBox}>
          <View style={styles.row}>
            <View style={[styles.avatar, { backgroundColor: theme.primary }]}>
              <Ionicons name="person-add" size={19} color="#FFFFFF" />
            </View>
            <View style={styles.flex}>
              <TextInput
                value={name}
                onChangeText={setName}
                editable={!done && !saving}
                style={styles.nameInput}
                accessibilityLabel={t("ai.proposal.nameLabel")}
                placeholder={t("ai.proposal.nameLabel")}
                placeholderTextColor={theme.textMuted}
              />
              <Text style={styles.newTag}>{t("ai.proposal.newCustomer")}</Text>
            </View>
          </View>
          {done ? null : (
            <TextInput
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              editable={!saving}
              placeholder={t("ai.proposal.phoneOptional")}
              placeholderTextColor={theme.textMuted}
              accessibilityLabel={t("ai.proposal.phoneOptional")}
              style={styles.phoneInput}
            />
          )}
        </View>
      )}

      <View style={styles.details}>
        {chosen ? (
          <Row styles={styles} label={t("ai.proposal.balance")}>
            <Text style={styles.value}>
              {money.format(balance)} → <Text style={{ color: nextBalance > 0 ? theme.debtColor : theme.paymentColor }}>{money.format(nextBalance)}</Text>
            </Text>
          </Row>
        ) : null}
        {proposal.note ? (
          <Row styles={styles} label={t("ai.proposal.note")}>
            <Text style={styles.value} numberOfLines={2}>{proposal.note}</Text>
          </Row>
        ) : null}
        {debt ? (
          <Row styles={styles} label={t("ai.proposal.dueDate")}>
            <Text style={styles.value}>{proposal.dueDate ?? t("ai.proposal.noDueDate")}</Text>
          </Row>
        ) : null}
      </View>

      {done ? (
        <View style={styles.doneRow}>
          <Ionicons
            name={outcome === "cancelled" ? "close-circle" : "checkmark-circle"}
            size={20}
            color={outcome === "cancelled" ? theme.textMuted : theme.successColor}
          />
          <Text style={styles.doneText}>
            {t(outcome === "cancelled" ? "ai.proposal.cancelled" : outcome === "queued" ? "ai.proposal.queued" : "ai.proposal.saved")}
          </Text>
        </View>
      ) : choosing ? (
        <Pressable accessibilityRole="button" onPress={() => onOutcome("cancelled")} style={styles.cancelOnly}>
          <Text style={styles.secondaryText}>{t("common.cancel")}</Text>
        </Pressable>
      ) : (
        <View style={styles.buttons}>
          <Pressable
            accessibilityRole="button"
            disabled={saving}
            onPress={() => (chosen ? onEdit(chosen, proposal) : onOutcome("cancelled"))}
            style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
          >
            <Text style={styles.secondaryText}>{t(chosen ? "ai.proposal.edit" : "common.cancel")}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ busy: saving, disabled: saving }}
            disabled={saving}
            onPress={() => void save()}
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="checkmark" size={19} color="#FFFFFF" />
                <Text style={styles.primaryText}>{t(chosen ? "ai.proposal.save" : "ai.proposal.saveNew")}</Text>
              </>
            )}
          </Pressable>
        </View>
      )}
    </View>
  );
}

function Row({
  styles,
  label,
  children,
}: {
  styles: ReturnType<typeof createStyles>;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <View style={styles.detailValue}>{children}</View>
    </View>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    card: {
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: 16,
      padding: 12,
      backgroundColor: theme.surface,
      gap: 8,
    },
    head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    badge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
    badgeText: { fontSize: 12, fontWeight: "700" },
    amount: { fontSize: 26, fontWeight: "800", letterSpacing: -0.5, fontVariant: ["tabular-nums"] },
    muted: { fontSize: 12, color: theme.textSecondary, marginTop: 1 },
    small: { fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
    flex: { flex: 1, minWidth: 0 },
    row: { flexDirection: "row", alignItems: "center", gap: 12 },
    customer: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      padding: 10,
      borderRadius: 12,
      backgroundColor: theme.inputBackground,
    },
    choices: { gap: 8 },
    question: { fontSize: 14, color: theme.text, fontWeight: "600" },
    choice: { backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border, minHeight: 56 },
    newChoice: {
      minHeight: 44,
      borderRadius: 12,
      borderWidth: 1.5,
      borderStyle: "dashed",
      borderColor: theme.primary,
      backgroundColor: theme.primaryLight,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
    },
    avatar: {
      width: 36,
      height: 36,
      borderRadius: 11,
      backgroundColor: theme.primaryLight,
      alignItems: "center",
      justifyContent: "center",
    },
    initials: { fontSize: 13, fontWeight: "800", color: theme.primary },
    name: { fontSize: 14.5, fontWeight: "700", color: theme.text },
    change: { minHeight: 44, justifyContent: "center", paddingHorizontal: 4 },
    link: { fontSize: 14, fontWeight: "600", color: theme.primary },
    newBox: {
      padding: 10,
      borderRadius: 12,
      borderWidth: 1.5,
      borderStyle: "dashed",
      borderColor: theme.primary,
      backgroundColor: theme.primaryLight,
      gap: 10,
    },
    nameInput: { fontSize: 15, fontWeight: "700", color: theme.text, padding: 0, minHeight: 24 },
    newTag: { fontSize: 11, fontWeight: "800", letterSpacing: 0.4, color: theme.primary, marginTop: 2 },
    phoneInput: {
      height: 42,
      borderRadius: 12,
      paddingHorizontal: 12,
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.border,
      color: theme.text,
      fontSize: 15,
    },
    details: {},
    detailRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      paddingVertical: 7,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.border,
    },
    detailLabel: { fontSize: 13, color: theme.textSecondary },
    detailValue: { flexShrink: 1, alignItems: "flex-end" },
    value: { fontSize: 13.5, fontWeight: "600", color: theme.text, textAlign: "right", fontVariant: ["tabular-nums"] },
    buttons: { flexDirection: "row", gap: 10, marginTop: 2 },
    secondary: {
      flex: 1,
      minHeight: 44,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.border,
      alignItems: "center",
      justifyContent: "center",
    },
    secondaryText: { fontSize: 14, fontWeight: "600", color: theme.text },
    primary: {
      flex: 1.6,
      minHeight: 44,
      borderRadius: 12,
      backgroundColor: theme.primary,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
    },
    primaryText: { fontSize: 14, fontWeight: "700", color: "#FFFFFF" },
    cancelOnly: { minHeight: 44, alignItems: "center", justifyContent: "center" },
    pressed: { opacity: 0.8 },
    doneRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 2 },
    doneText: { fontSize: 14, fontWeight: "600", color: theme.text },
  });
