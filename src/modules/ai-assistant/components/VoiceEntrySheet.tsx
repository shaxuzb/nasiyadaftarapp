import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { BottomSheetScrollView, BottomSheetTextInput } from "@gorhom/bottom-sheet";
import { useQueryClient } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { SheetRenderProps } from "../../../bottom-sheet/types";
import { useApp } from "../../../context/AppContext";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import { getOrganizationQueryScope } from "../../../core/query/organizationScope";
import { useTheme } from "../../../hooks/useTheme";
import { getLocalizedApiErrorMessage, useTranslation, type TranslateKey } from "../../../i18n";
import type { AppTheme } from "../../../types";
import { getInitials } from "../../../utils";
import { hapticError, hapticSuccess, hapticTap } from "../../../utils/haptics";
import type { Customer } from "../../clients/types";
import { useMoney } from "../../currency/hooks/useMoney";
import { currentConnectionProblem, requireInternet } from "../../offline/state/connectionNotice";
import { parseVoice } from "../backend/aiApi";
import { aiErrorKey, aiLanguage, isEmptyProposal, readVoiceProposal, withClient, withConnection, type VoiceClient, type VoiceProposal } from "../backend/aiContract";
import { transactionFormFor } from "../backend/openTransaction";
import { noteAiFailure } from "../backend/useAiAvailability";
import { noteAiQuota, useAiLimit, useAiQuota } from "../backend/useAiQuota";
import { useVoiceRecorder, type RecordingResult } from "../hooks/useVoiceRecorder";
import { normalizeName } from "../utils/customerMatch";
import { formatSeconds, VoiceWave } from "./AiVisuals";
import { AiProblem, canRetry } from "./AiProblem";
import { AiOrb, AiProgress } from "./AiProgress";
import { Understood, VoiceQuestion } from "./VoiceUnderstood";
import { VoiceNewClient, type NewClientDraft } from "./VoiceNewClient";
import { ms } from "../../../theme/scale";

type Step = "listen" | "thinking" | "choose" | "search" | "newClient" | "error";
const MAX_RESULTS = 6;
/** Nothing was said: the customer is picked and the form is filled in by hand. */
const BY_HAND = readVoiceProposal({}, "");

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
  const { quota, canUse } = useAiQuota();
  const { renews, upgrade } = useAiLimit(quota, closeSheet);

  const given = props.proposal;
  const [proposal, setProposal] = useState<VoiceProposal | null>(given ?? null);
  const [step, setStep] = useState<Step>(
    !given ? "listen" : given.kind === "client" ? "newClient" : given.client.status === "choose" ? "choose" : "search",
  );
  /** The recording has reached the server. */
  const [sent, setSent] = useState(false);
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
    (client: VoiceClient, from: VoiceProposal, matched = false) => {
      const heard = matched || from === BY_HAND ? from : withClient(from, client);
      const filled = transactionFormFor(client, getCustomerById(client.id), heard);
      const form = from === BY_HAND ? { ...filled, prefill: undefined } : filled;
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
      setSent(false);
      setStep("thinking");
      try {
        const next = await parseVoice(result.wav, aiLanguage(locale), controller.signal, () => setSent(true));
        noteAiQuota(queryClient, scope, next.quota);
        if (controller.signal.aborted) return;
        if (isEmptyProposal(next)) {
          fail("ai.tx.notUnderstood");
          return;
        }
        hapticSuccess();
        setProposal(next);
        if (next.kind === "client") {
          setStep("newClient");
          return;
        }
        if (next.client.status === "matched") {
          openForm(next.client.client, next, true);
          return;
        }
        setQuery(next.client.status === "notFound" ? next.client.name : "");
        setStep(next.client.status === "choose" ? "choose" : "search");
      } catch (error) {
        if (controller.signal.aborted) return;
        noteAiFailure(queryClient, scope, error);
        fail(withConnection(aiErrorKey(error), currentConnectionProblem()));
      }
    },
    [fail, locale, openForm, queryClient, scope],
  );

  const recorder = useVoiceRecorder({ onAutoStop: (result) => void understand(result) });
  const startRecording = recorder.start;
  const ready = recorder.status === "recording";

  const listen = useCallback(async () => {
    // Told before speaking, not after.
    const problem = currentConnectionProblem();
    if (problem) {
      fail(withConnection("ai.errors.network", problem));
      return;
    }
    if (!(await canUse())) {
      fail("ai.errors.planLimit");
      return;
    }
    setStep("listen");
    const started = await startRecording();
    if (started !== "recording") fail(started === "permission" ? "ai.errors.micPermission" : "ai.errors.micFailed");
  }, [canUse, fail, startRecording]);

  const writeByHand = () => {
    setProposal(BY_HAND);
    setQuery("");
    setStep("search");
  };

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
      // The assistant may have caught the phone too; its key keeps the customer single.
      const said = proposal.newClient;
      const customer = await addCustomer({
        fullName,
        phone: said?.phone ?? "",
        note: "",
        ...(said?.idempotencyKey ? { uuid: said.idempotencyKey } : {}),
      });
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

  async function createClient(draft: NewClientDraft) {
    if (!proposal || busy.current) return;
    if (!requireInternet(() => void createClient(draft))) return;
    busy.current = true;
    setAdding(true);
    setDismissLocked(true);
    try {
      const customer = await addCustomer({
        fullName: draft.fullName,
        phone: draft.phone,
        note: draft.note,
        ...(draft.initialBalance ? { initialBalance: draft.initialBalance } : {}),
        ...(proposal.newClient?.idempotencyKey ? { uuid: proposal.newClient.idempotencyKey } : {}),
      });
      setDismissLocked(false);
      hapticSuccess();
      showToast(customer.pendingSync ? t("offline.queuedCustomer") : t("customers.added"), "success");
      closeSheet();
    } catch (error) {
      setDismissLocked(false);
      hapticError();
      showToast(getLocalizedApiErrorMessage(error, "customers.addError", t), "error");
    } finally {
      busy.current = false;
      setAdding(false);
    }
  }

  /** The customer is already in the list: what was said goes on their form instead. */
  function useExisting(client: VoiceClient) {
    if (!proposal) return;
    const opening = proposal.newClient?.initialBalance ?? null;
    openForm(client, {
      ...proposal,
      kind: "transaction",
      // Not clear who owes: the form's own two buttons ask it.
      type: proposal.warnings.includes("balanceSide") ? null : opening !== null && opening < 0 ? "payment" : "debt",
      warnings: proposal.warnings.filter((warning) => warning !== "balanceSide"),
      amount: opening !== null ? Math.abs(opening) : null,
      note: proposal.newClient?.note ?? proposal.note,
      idempotencyKey: null,
    });
  }

  const said = proposal?.client;
  const candidates = step === "choose" && said?.status === "choose" ? said.candidates : null;
  const title =
    step === "newClient"
      ? t("ai.newClient.title")
      // The assistant's own question; the customers under it are the answers.
      : proposal?.asksClient && (step === "choose" || (step === "search" && said?.status !== "choose"))
      ? proposal.question
      : step === "choose" && said?.status === "choose" && said.name
      ? t("ai.entry.which", { name: said.name })
      : step === "search" && said?.status === "notFound"
        ? t("ai.entry.notFound")
        : step === "choose" || step === "search"
          ? t("ai.entry.pick")
          : t(step === "error" ? "ai.entry.open" : "ai.entry.title");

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
            <AiOrb level={ready ? (recorder.levels[recorder.levels.length - 1] ?? 0) : 0} />
            <View style={styles.live}>
              <View style={[styles.liveDot, ready && styles.liveOn]} />
              <Text style={styles.liveText}>{t("ai.progress.listening")}</Text>
              <Text style={styles.timer}>{formatSeconds(recorder.seconds)}</Text>
            </View>
            <VoiceWave levels={recorder.levels} color={theme.primary} idleColor={theme.border} height={40} />
            <Text style={styles.muted}>
              {quota ? `${t("ai.entry.limit")} · ${t("ai.quota.left", { count: quota.remaining })}` : t("ai.entry.limit")}
            </Text>
          </View>
          <View style={styles.examples}>
            <Text style={styles.overline}>{t("ai.entry.examples")}</Text>
            <Text style={styles.example}>“{t("ai.examples.debt")}”</Text>
            <Text style={styles.example}>“{t("ai.examples.payment")}”</Text>
            <Text style={styles.example}>“{t("ai.examples.newClient")}”</Text>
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
        <AiProgress
          title={t("ai.progress.voiceTitle")}
          steps={[t("ai.progress.record"), t("ai.progress.send"), t("ai.progress.understand")]}
          current={sent ? 2 : 1}
          slowAfter={15}
        />
      ) : null}

      {step === "error" ? (
        <>
          <AiProblem problem={errorKey} detail={errorKey === "ai.errors.planLimit" ? renews : null} />
          {canRetry(errorKey) ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void listen()}
              style={({ pressed }) => [styles.button, styles.primary, pressed && styles.pressed]}
            >
              <Ionicons name="mic" size={19} color="#FFFFFF" />
              <Text style={styles.primaryText}>{t("ai.entry.again")}</Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={writeByHand}
            style={({ pressed }) => [styles.button, canRetry(errorKey) ? styles.soft : styles.primary, pressed && styles.pressed]}
          >
            <Ionicons name="create-outline" size={19} color={canRetry(errorKey) ? theme.primary : "#FFFFFF"} />
            <Text style={canRetry(errorKey) ? styles.softText : styles.primaryText}>{t("ai.quota.byHand")}</Text>
          </Pressable>
          {errorKey === "ai.errors.planLimit" && upgrade ? (
            <Pressable
              accessibilityRole="button"
              onPress={upgrade}
              style={({ pressed }) => [styles.button, styles.soft, pressed && styles.pressed]}
            >
              <Ionicons name="diamond-outline" size={18} color={theme.primary} />
              <Text style={styles.softText}>{t("ai.quota.upgrade")}</Text>
            </Pressable>
          ) : null}
        </>
      ) : null}

      {(step === "choose" || step === "search" || step === "newClient") && proposal && proposal !== BY_HAND ? (
        <>
          <View style={styles.heard}>
            <View style={styles.flex}>
              <Text style={styles.heardLabel}>{t("ai.voice.heard")}</Text>
              <Text style={styles.heardText} numberOfLines={3}>“{proposal.transcript}”</Text>
              <Understood text={proposal.understood} />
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
          {proposal.question && (step === "newClient" || !proposal.asksClient) ? <VoiceQuestion text={proposal.question} /> : null}
          {proposal.amount !== null && step !== "newClient" ? (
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

      {step === "newClient" && proposal?.newClient ? (
        <VoiceNewClient
          draft={proposal.newClient}
          warnings={proposal.warnings}
          notes={proposal.notes}
          duplicates={{ phone: proposal.phoneMatches, similar: said?.status === "choose" ? said.candidates : [] }}
          saving={adding}
          onSave={(draft) => void createClient(draft)}
          onUseExisting={useExisting}
        />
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
    content: { paddingHorizontal: ms(14), gap: ms(11) },
    flex: { flex: 1, minWidth: 0 },
    header: { flexDirection: "row", alignItems: "center", gap: ms(7) },
    title: { flex: 1, color: theme.text, fontSize: ms(20), lineHeight: ms(26), fontWeight: "800" },
    close: { width: ms(41), height: ms(41), alignItems: "center", justifyContent: "center", borderRadius: ms(14), backgroundColor: theme.inputBackground },
    ask: { fontSize: ms(15), lineHeight: ms(21), color: theme.textSecondary, textAlign: "center" },
    wave: { alignItems: "center", gap: ms(8), paddingBottom: ms(4) },
    live: { flexDirection: "row", alignItems: "center", gap: ms(7) },
    liveDot: { width: ms(9), height: ms(9), borderRadius: ms(5), backgroundColor: theme.border },
    liveOn: { backgroundColor: theme.dangerColor },
    liveText: { fontSize: ms(16), fontWeight: "700", color: theme.text },
    timer: { fontSize: ms(16), fontWeight: "700", color: theme.textSecondary, fontVariant: ["tabular-nums"] },
    muted: { fontSize: ms(13), color: theme.textSecondary },
    examples: { gap: ms(6), padding: ms(12), borderRadius: ms(18), backgroundColor: theme.inputBackground },
    overline: { fontSize: ms(12), fontWeight: "700", color: theme.textSecondary },
    example: { fontSize: ms(15), lineHeight: ms(21), color: theme.text },
    buttons: { flexDirection: "row", gap: ms(9) },
    button: {
      minHeight: ms(50),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: ms(7),
      paddingHorizontal: ms(12),
      borderRadius: ms(16),
    },
    wide: { flex: 1 },
    secondary: { flex: 1, borderWidth: 1, borderColor: theme.border },
    secondaryText: { fontSize: ms(16), fontWeight: "700", color: theme.text },
    primary: { backgroundColor: theme.primaryFill },
    primaryText: { fontSize: ms(16), fontWeight: "700", color: "#FFFFFF", flexShrink: 1 },
    soft: { backgroundColor: theme.inputBackground },
    softText: { fontSize: ms(15), fontWeight: "700", color: theme.primary, flexShrink: 1 },
    heard: {
      flexDirection: "row",
      alignItems: "center",
      gap: ms(7),
      paddingVertical: ms(9),
      paddingLeft: ms(12),
      paddingRight: ms(6),
      borderRadius: ms(14),
      backgroundColor: theme.primaryLight,
    },
    heardLabel: { fontSize: ms(12), fontWeight: "700", color: theme.primary },
    heardText: { fontSize: ms(14), lineHeight: ms(19), color: theme.text, marginTop: ms(2) },
    again: {
      width: ms(41),
      height: ms(41),
      borderRadius: ms(14),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.surface,
    },
    understood: { flexDirection: "row", alignItems: "baseline", gap: ms(7) },
    amount: { fontSize: ms(24), fontWeight: "800", fontVariant: ["tabular-nums"] },
    list: { gap: ms(7) },
    client: {
      minHeight: ms(56),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(11),
      paddingHorizontal: ms(11),
      paddingVertical: ms(7),
      borderRadius: ms(16),
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.surface,
    },
    avatar: {
      width: ms(43),
      height: ms(43),
      borderRadius: ms(15),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.primaryLight,
    },
    initials: { fontSize: ms(15), fontWeight: "800", color: theme.primary },
    name: { fontSize: ms(16), lineHeight: ms(21), fontWeight: "700", color: theme.text },
    balance: { maxWidth: "42%", fontSize: ms(15), fontWeight: "700", fontVariant: ["tabular-nums"] },
    search: {
      minHeight: ms(45),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(9),
      paddingHorizontal: ms(12),
      borderRadius: ms(14),
      borderWidth: 1,
      borderColor: theme.border,
    },
    input: { flex: 1, minHeight: ms(43), padding: 0, fontSize: ms(16), color: theme.text },
    empty: { paddingVertical: ms(7), fontSize: ms(14), lineHeight: ms(20), color: theme.textSecondary, textAlign: "center" },
    pressed: { opacity: 0.75 },
  });
