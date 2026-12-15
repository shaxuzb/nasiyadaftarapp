import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BottomSheetScrollView, BottomSheetTextInput } from "@gorhom/bottom-sheet";
import { useQueryClient } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { SheetRenderProps } from "../../../bottom-sheet/types";
import { useApp } from "../../../context/AppContext";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import { getCurrentNetworkStatus } from "../../../core/network/networkState";
import { getOrganizationQueryScope } from "../../../core/query/organizationScope";
import { useTheme } from "../../../hooks/useTheme";
import { getLocalizedApiErrorMessage, useTranslation, type TranslateKey } from "../../../i18n";
import type { AppTheme } from "../../../types";
import { getInitials } from "../../../utils";
import { hapticError, hapticSuccess, hapticTap } from "../../../utils/haptics";
import type { Customer } from "../../clients/types";
import { useMoney } from "../../currency/hooks/useMoney";
import { requireInternet } from "../../offline/state/connectionNotice";
import { parseVoice } from "../backend/aiApi";
import { aiErrorKey, aiLanguage, isEmptyProposal, type VoiceClient, type VoiceProposal } from "../backend/aiContract";
import { transactionFormFor } from "../backend/openTransaction";
import { noteAiFailure } from "../backend/useAiAvailability";
import { useVoiceRecorder, type RecordingResult } from "../hooks/useVoiceRecorder";
import { normalizeName } from "../utils/customerMatch";
import { formatSeconds, VoiceWave } from "./AiVisuals";
import { NoticeStrip } from "./NoticeStrip";

type Step = "listen" | "thinking" | "choose" | "search" | "error";
const MAX_RESULTS = 6;

const asClient = (customer: Customer): VoiceClient => ({
  id: customer.id,
  fullName: customer.fullName,
  currentBalance: customer.currentBalance ?? 0,
});

function searchCustomers(customers: readonly Customer[], query: string): Customer[] {
  const name = normalizeName(query);
  const digits = query.replace(/\D/g, "");
  const found: Customer[] = [];
  for (const customer of customers) {
    if (
      !query.trim() ||
      (name !== "" && normalizeName(customer.fullName).includes(name)) ||
      (digits.length >= 3 && (customer.phone ?? "").replace(/\D/g, "").includes(digits))
    ) {
      found.push(customer);
    }
    if (found.length === MAX_RESULTS) break;
  }
  return found;
}

/**
 * "Say it and I will write it": speak, settle which customer when that is not
 * clear, and the ordinary transaction form opens filled in. One question at a
 * time, and nothing is saved before that form's own button.
 */
export function VoiceEntrySheet({ props, closeSheet, openSheet, setDismissLocked }: SheetRenderProps<"voiceEntry">) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { t, locale } = useTranslation();
  const money = useMoney();
  const { showToast } = useToast();
  const { customers, getCustomerById, addCustomer } = useApp();
  const { user, currentOrganization } = useAuth();
  const { scope } = getOrganizationQueryScope(user?.id, currentOrganization?.id);
  const queryClient = useQueryClient();

  const given = props.proposal;
  const [proposal, setProposal] = useState<VoiceProposal | null>(given ?? null);
  const [step, setStep] = useState<Step>(!given ? "listen" : given.client.status === "choose" ? "choose" : "search");
  const [errorKey, setErrorKey] = useState<TranslateKey>("ai.errors.failed");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const busy = useRef(false);
  const abort = useRef<AbortController | null>(null);

  const fail = useCallback((key: TranslateKey) => {
    hapticError();
    setErrorKey(key);
    setStep("error");
  }, []);

  const openForm = useCallback(
    (client: VoiceClient, from: VoiceProposal) => {
      const form = transactionFormFor(client, getCustomerById(client.id), from);
      // One sheet at a time: the form opens once this one is gone.
      closeSheet(() =>
        openSheet("transaction", { ...form, onChangeCustomer: () => openSheet("voiceEntry", { proposal: from }) }),
      );
    },
    [closeSheet, getCustomerById, openSheet],
  );

  const understand = useCallback(
    async (result: RecordingResult) => {
      if (!result.ok) {
        if (result.reason !== "cancelled") fail(result.reason === "too_short" ? "ai.errors.tooShort" : "ai.errors.micFailed");
        return;
      }
      const controller = new AbortController();
      abort.current = controller;
      setStep("thinking");
      try {
        const next = await parseVoice(result.wav, aiLanguage(locale), controller.signal);
        if (controller.signal.aborted) return;
        if (isEmptyProposal(next)) {
          fail("ai.tx.notUnderstood");
          return;
        }
        hapticSuccess();
        setProposal(next);
        if (next.client.status === "matched") {
          openForm(next.client.client, next);
          return;
        }
        setQuery(next.client.status === "notFound" ? next.client.name : "");
        setStep(next.client.status === "choose" ? "choose" : "search");
      } catch (error) {
        if (controller.signal.aborted) return;
        noteAiFailure(queryClient, scope, error);
        fail(aiErrorKey(error));
      }
    },
    [fail, locale, openForm, queryClient, scope],
  );

  const recorder = useVoiceRecorder({ onAutoStop: (result) => void understand(result) });
  const startRecording = recorder.start;
  const ready = recorder.status === "recording";

  const listen = useCallback(async () => {
    if (getCurrentNetworkStatus() === "offline") {
      fail("ai.errors.offline");
      return;
    }
    setStep("listen");
    const started = await startRecording();
    if (started !== "recording") fail(started === "permission" ? "ai.errors.micPermission" : "ai.errors.micFailed");
  }, [fail, startRecording]);

  // Opened to speak: it listens straight away.
  const begun = useRef(given !== undefined);
  useEffect(() => {
    if (begun.current) return;
    begun.current = true;
    void listen();
  }, [listen]);
  useEffect(() => () => abort.current?.abort(), []);

  const found = useMemo(() => (step === "search" ? searchCustomers(customers, query) : []), [customers, query, step]);

  async function addNew() {
    const fullName = query.trim().replace(/\s+/g, " ");
    if (!proposal || !fullName || busy.current) return;
    if (!requireInternet(() => void addNew())) return;
    busy.current = true;
    setAdding(true);
    setDismissLocked(true);
    try {
      const customer = await addCustomer({ fullName, phone: "", note: "" });
      setDismissLocked(false);
      openForm(asClient(customer), proposal);
    } catch (error) {
      setDismissLocked(false);
      hapticError();
      showToast(getLocalizedApiErrorMessage(error, "transactions.saveError", t), "error");
    } finally {
      busy.current = false;
      setAdding(false);
    }
  }

  const said = proposal?.client;
  const candidates = step === "choose" && said?.status === "choose" ? said.candidates : null;
  const title =
    step === "choose" && said?.status === "choose" && said.name
      ? t("ai.entry.which", { name: said.name })
      : step === "search" && said?.status === "notFound"
        ? t("ai.entry.notFound")
        : step === "choose" || step === "search"
          ? t("ai.entry.pick")
          : t("ai.entry.title");

  const row = (client: VoiceClient, phone: string | undefined) => (
    <Pressable
      key={client.id}
      accessibilityRole="button"
      disabled={adding}
      onPress={() => {
        hapticTap();
        if (proposal) openForm(client, proposal);
      }}
      style={({ pressed }) => [styles.client, pressed && styles.pressed]}
    >
      <View style={styles.avatar}>
        <Text style={styles.initials}>{getInitials({ id: client.id, fullName: client.fullName, phone: phone ?? "" })}</Text>
      </View>
      <View style={styles.flex}>
        <Text style={styles.name} numberOfLines={1}>{client.fullName}</Text>
        <Text style={styles.muted} numberOfLines={1}>{phone || t("customers.phoneMissing")}</Text>
      </View>
      <Text
        style={[styles.balance, { color: client.currentBalance > 0 ? theme.debtColor : theme.paymentColor }]}
        numberOfLines={1}
      >
        {money.formatBalance(client.currentBalance)}
      </Text>
    </Pressable>
  );

  return (
    <BottomSheetScrollView
      contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 12) + 12 }]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">{title}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
          disabled={adding}
          onPress={() => closeSheet()}
          style={styles.close}
        >
          <Ionicons name="close" size={22} color={theme.textSecondary} />
        </Pressable>
      </View>

      {step === "listen" ? (
        <>
          <Text style={styles.ask}>{t("ai.entry.ask")}</Text>
          <View style={styles.wave}>
            <VoiceWave levels={recorder.levels} color={theme.primary} idleColor={theme.border} height={64} />
            <Text style={styles.timer}>{formatSeconds(recorder.seconds)}</Text>
            <Text style={styles.muted}>{t("ai.entry.limit")}</Text>
          </View>
          <View style={styles.examples}>
            <Text style={styles.overline}>{t("ai.entry.examples")}</Text>
            <Text style={styles.example}>“{t("ai.examples.debt")}”</Text>
            <Text style={styles.example}>“{t("ai.examples.payment")}”</Text>
          </View>
          <View style={styles.buttons}>
            <Pressable
              accessibilityRole="button"
              onPress={() => closeSheet()}
              style={({ pressed }) => [styles.button, styles.secondary, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryText}>{t("common.cancel")}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !ready }}
              disabled={!ready}
              onPress={() => void recorder.finish().then(understand)}
              style={({ pressed }) => [styles.button, styles.primary, styles.wide, (pressed || !ready) && styles.pressed]}
            >
              <Ionicons name="checkmark" size={20} color="#FFFFFF" />
              <Text style={styles.primaryText}>{t("ai.tx.done")}</Text>
            </Pressable>
          </View>
        </>
      ) : null}

      {step === "thinking" ? (
        <View style={styles.thinking}>
          <ActivityIndicator size="large" color={theme.primary} />
          <Text style={styles.ask}>{t("ai.tx.thinking")}</Text>
        </View>
      ) : null}

      {step === "error" ? (
        <>
          <NoticeStrip text={t(errorKey)} />
          <Pressable
            accessibilityRole="button"
            onPress={() => void listen()}
            style={({ pressed }) => [styles.button, styles.primary, pressed && styles.pressed]}
          >
            <Ionicons name="mic" size={19} color="#FFFFFF" />
            <Text style={styles.primaryText}>{t("ai.entry.again")}</Text>
          </Pressable>
        </>
      ) : null}

      {(step === "choose" || step === "search") && proposal ? (
        <>
          <View style={styles.heard}>
            <View style={styles.flex}>
              <Text style={styles.heardLabel}>{t("ai.voice.heard")}</Text>
              <Text style={styles.heardText} numberOfLines={3}>“{proposal.transcript}”</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("ai.entry.again")}
              disabled={adding}
              onPress={() => void listen()}
              style={({ pressed }) => [styles.again, pressed && styles.pressed]}
            >
              <Ionicons name="mic" size={19} color={theme.primary} />
            </Pressable>
          </View>
          {proposal.amount !== null ? (
            <View style={styles.understood}>
              <Text
                style={[
                  styles.amount,
                  { color: proposal.type === "payment" ? theme.paymentColor : proposal.type ? theme.debtColor : theme.text },
                ]}
              >
                {money.format(proposal.amount)}
              </Text>
              {proposal.type ? (
                <Text style={styles.muted}>{t(proposal.type === "debt" ? "ai.proposal.debt" : "ai.proposal.payment")}</Text>
              ) : null}
            </View>
          ) : null}
        </>
      ) : null}

      {candidates ? (
        <>
          <View style={styles.list}>
            {candidates.map((candidate) => row(candidate, getCustomerById(candidate.id)?.phone))}
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setQuery("");
              setStep("search");
            }}
            style={({ pressed }) => [styles.button, styles.soft, pressed && styles.pressed]}
          >
            <Ionicons name="search" size={18} color={theme.primary} />
            <Text style={styles.softText}>{t("ai.entry.searchOther")}</Text>
          </Pressable>
        </>
      ) : null}

      {step === "search" && proposal ? (
        <>
          <View style={styles.search}>
            <Ionicons name="search" size={18} color={theme.textMuted} />
            <BottomSheetTextInput
              value={query}
              onChangeText={setQuery}
              editable={!adding}
              placeholder={t("ai.entry.search")}
              placeholderTextColor={theme.textMuted}
              accessibilityLabel={t("ai.entry.search")}
              returnKeyType="search"
              style={styles.input}
            />
          </View>
          {found.length ? (
            <View style={styles.list}>{found.map((customer) => row(asClient(customer), customer.phone))}</View>
          ) : (
            <Text style={styles.empty}>{t("ai.entry.nothing")}</Text>
          )}
          {/* A payment is from someone who already owes: no new customer for it. */}
          {query.trim() && proposal.type !== "payment" ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ busy: adding, disabled: adding }}
              disabled={adding}
              onPress={() => void addNew()}
              style={({ pressed }) => [styles.button, found.length ? styles.soft : styles.primary, pressed && styles.pressed]}
            >
              {adding ? (
                <ActivityIndicator color={found.length ? theme.primary : "#FFFFFF"} />
              ) : (
                <>
                  <Ionicons name="person-add-outline" size={18} color={found.length ? theme.primary : "#FFFFFF"} />
                  <Text style={found.length ? styles.softText : styles.primaryText} numberOfLines={1}>
                    {t("ai.entry.addNew", { name: query.trim() })}
                  </Text>
                </>
              )}
            </Pressable>
          ) : null}
        </>
      ) : null}
    </BottomSheetScrollView>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    content: { paddingHorizontal: 16, gap: 12 },
    flex: { flex: 1, minWidth: 0 },
    header: { flexDirection: "row", alignItems: "center", gap: 8 },
    title: { flex: 1, color: theme.text, fontSize: 19, fontWeight: "800" },
    close: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginRight: -8 },
    ask: { fontSize: 15, lineHeight: 21, color: theme.textSecondary, textAlign: "center" },
    wave: { alignItems: "center", gap: 4, paddingVertical: 8 },
    timer: { marginTop: 8, fontSize: 28, fontWeight: "800", color: theme.text, fontVariant: ["tabular-nums"] },
    muted: { fontSize: 13, color: theme.textSecondary },
    examples: { gap: 6, padding: 14, borderRadius: 16, backgroundColor: theme.inputBackground },
    overline: { fontSize: 12, fontWeight: "700", color: theme.textSecondary },
    example: { fontSize: 15, lineHeight: 21, color: theme.text },
    buttons: { flexDirection: "row", gap: 10 },
    button: {
      minHeight: 52,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      paddingHorizontal: 14,
      borderRadius: 14,
    },
    wide: { flex: 1.35 },
    secondary: { flex: 1, borderWidth: 1, borderColor: theme.border },
    secondaryText: { fontSize: 15, fontWeight: "700", color: theme.textSecondary },
    primary: { backgroundColor: theme.primary },
    primaryText: { fontSize: 15, fontWeight: "700", color: "#FFFFFF", flexShrink: 1 },
    soft: { backgroundColor: theme.primaryLight },
    softText: { fontSize: 15, fontWeight: "700", color: theme.primary, flexShrink: 1 },
    thinking: { minHeight: 180, alignItems: "center", justifyContent: "center", gap: 14 },
    heard: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingVertical: 10,
      paddingLeft: 14,
      paddingRight: 6,
      borderRadius: 14,
      backgroundColor: theme.primaryLight,
    },
    heardLabel: { fontSize: 12, fontWeight: "700", color: theme.primary },
    heardText: { fontSize: 14, lineHeight: 19, color: theme.text, marginTop: 2 },
    again: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.surface,
    },
    understood: { flexDirection: "row", alignItems: "baseline", gap: 8 },
    amount: { fontSize: 22, fontWeight: "800", fontVariant: ["tabular-nums"] },
    list: { gap: 8 },
    client: {
      minHeight: 62,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.surface,
    },
    avatar: {
      width: 42,
      height: 42,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.primaryLight,
    },
    initials: { fontSize: 15, fontWeight: "800", color: theme.primary },
    name: { fontSize: 15, fontWeight: "700", color: theme.text },
    balance: { maxWidth: "42%", fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] },
    search: {
      minHeight: 50,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 14,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: theme.border,
    },
    input: { flex: 1, minHeight: 48, padding: 0, fontSize: 16, color: theme.text },
    empty: { paddingVertical: 8, fontSize: 14, lineHeight: 20, color: theme.textSecondary, textAlign: "center" },
    pressed: { opacity: 0.75 },
  });
