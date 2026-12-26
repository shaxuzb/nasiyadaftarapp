import React, {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  Keyboard,
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  BottomSheetFooter,
  BottomSheetScrollView,
  BottomSheetTextInput,
  type BottomSheetFooterProps,
  type BottomSheetModalProps,
  type BottomSheetScrollViewMethods,
} from "@gorhom/bottom-sheet";
import { KeyboardController, KeyboardEvents } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import { SheetRenderProps } from "../types";
import { useToast } from "../../context/ToastContext";
import { useApp } from "../../context/AppContext";
import { useAuth } from "../../context/AuthContext";
import { getInitials } from "../../utils";
import { hapticError, hapticSuccess } from "../../utils/haptics";
import * as Crypto from "expo-crypto";
import { formatAmountInput, parseAmountInput } from "../../utils/amountInput";
import { useMoney } from "../../modules/currency/hooks/useMoney";
import { requireInternet } from "../../modules/offline/state/connectionNotice";
import { createClientTransaction } from "../../modules/transactions/services/transactionsService";
import { loadClientAlias } from "../../modules/offline/db/savedDataRepository";
import {
  isUnreachableWrite,
  queueTransactionCreate,
  shouldQueueRightAway,
} from "../../modules/offline/sync/offlineWrites";
import { invalidateClientDomain } from "../../core/query/clientInvalidation";
import { getOrganizationQueryScope } from "../../core/query/organizationScope";
import { BlacklistBadge } from "../../modules/clients/components/BlacklistBadge";
import { isCustomerBlacklisted } from "../../modules/clients/utils/blacklist";
import { CustomerAiButton } from "../../modules/clients/components/CustomerAiButton";
import { noteSuccessfulTransaction } from "../../modules/app-review/services/reviewPrompt";
import { DueDateToggle } from "../../modules/transactions/components/DueDateField";
import { TransactionVoiceAssist } from "../../modules/ai-assistant/components/TransactionVoiceAssist";
import { withClient, type VoiceClient, type VoiceProposal } from "../../modules/ai-assistant/backend/aiContract";
import { transactionFormFor } from "../../modules/ai-assistant/backend/openTransaction";
import { getClientById } from "../../services/clientsApi";
import type { DateOnly } from "../../utils/dateOnly";
import { useTheme } from "../../hooks/useTheme";
import { AppTheme, TransactionType } from "../../types";
import {
  getLocalizedApiErrorMessage,
  useTranslation,
} from "../../i18n";
import { ms } from "../../theme/scale";

function getLocalDateOnly(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

type TransactionAmountInputProps = Omit<
  React.ComponentProps<typeof BottomSheetTextInput>,
  "value" | "defaultValue" | "onChangeText"
> & {
  initialValue: string;
  onValueChange: (value: string) => void;
  inputRef?: React.Ref<TransactionInputRef>;
  /** Cents can be typed (every currency but the sum). */
  allowFraction: boolean;
};
type TransactionInputRef = React.ComponentRef<typeof BottomSheetTextInput>;
type FocusedField = "amount" | "note";

/**
 * Keeps the focused field above the fixed footer while the keyboard is up.
 *
 * With room on screen the sheet simply rises above the keyboard and nothing
 * moves. When the sheet plus the keyboard no longer fit, the library clamps
 * the content height and the fields at the bottom end up behind the footer;
 * the scroll view then has to bring the focused one into view itself.
 *
 * Every measurement lives in a ref: layouts and keyboard events re-render
 * nothing, and the scroll runs once per frame at most.
 */
/** 409 BALANCE_CHANGED: a "paid off" payment whose balance moved; nothing was written. */
function isBalanceChanged(error: unknown): boolean {
  const response = (error as { response?: { status?: number; data?: { code?: unknown } } } | null)?.response;
  return response?.status === 409 && String(response.data?.code ?? "").toUpperCase() === "BALANCE_CHANGED";
}

function useKeepFocusedFieldVisible(focused: FocusedField | null) {
  const scrollRef = useRef<BottomSheetScrollViewMethods>(null);
  const layout = useRef({
    viewport: 0,
    content: 0,
    amount: { y: 0, height: 0 },
    note: { y: 0, height: 0 },
  });
  const focusedRef = useRef(focused);
  focusedRef.current = focused;
  const keyboardUp = useRef(false);
  const frame = useRef<number | null>(null);

  const reveal = React.useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const field = focusedRef.current;
      const { viewport, content, amount, note } = layout.current;
      if (!field || !keyboardUp.current || viewport <= 0 || content <= viewport) {
        return;
      }
      const box = field === "amount" ? amount : note;
      // What sits under the last field (the footer's room and the inset) must
      // sit under the focused one too.
      const below = content - (note.y + note.height);
      const maxScroll = content - viewport;
      // Lowest scroll that shows the field above the footer, but never past
      // the field's own top on a very short viewport.
      const target = Math.min(box.y + box.height + below - viewport, box.y - 8);
      scrollRef.current?.scrollTo({
        y: Math.max(0, Math.min(target, maxScroll)),
        animated: true,
      });
    });
  }, []);

  React.useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => {
      keyboardUp.current = true;
      reveal();
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => {
      keyboardUp.current = false;
    });
    return () => {
      show.remove();
      hide.remove();
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [reveal]);

  // Moving from the amount to the note with the keyboard already up.
  React.useEffect(() => {
    if (focused) reveal();
  }, [focused, reveal]);

  const onViewportLayout = React.useCallback(
    (event: LayoutChangeEvent) => {
      const height = event.nativeEvent.layout.height;
      if (height === layout.current.viewport) return;
      layout.current.viewport = height;
      // The sheet finished making room for the keyboard.
      reveal();
    },
    [reveal],
  );
  const onContentSizeChange = React.useCallback(
    (_width: number, height: number) => {
      if (height === layout.current.content) return;
      layout.current.content = height;
      // A note growing a line, or the footer measured.
      reveal();
    },
    [reveal],
  );
  const onAmountLayout = React.useCallback((event: LayoutChangeEvent) => {
    const { y, height } = event.nativeEvent.layout;
    layout.current.amount = { y, height };
  }, []);
  const onNoteLayout = React.useCallback((event: LayoutChangeEvent) => {
    const { y, height } = event.nativeEvent.layout;
    layout.current.note = { y, height };
  }, []);

  return { scrollRef, onViewportLayout, onContentSizeChange, onAmountLayout, onNoteLayout };
}

const TransactionAmountInput = React.memo(
  function TransactionAmountInput({
    initialValue,
    onValueChange,
    inputRef,
    allowFraction,
    ...rest
  }: TransactionAmountInputProps) {
    const [value, setValue] = useState(initialValue);

    const handleChangeText = React.useCallback(
      (nextValue: string) => {
        const formattedValue = formatAmountInput(nextValue, allowFraction);
        setValue(formattedValue);
        onValueChange(formattedValue);
      },
      [allowFraction, onValueChange],
    );

    return (
      <BottomSheetTextInput
        {...rest}
        ref={inputRef}
        value={value}
        onChangeText={handleChangeText}
      />
    );
  },
  (previous, next) => {
    const { initialValue: _previousInitial, ...previousRest } = previous;
    const { initialValue: _nextInitial, ...nextRest } = next;
    return Object.keys(previousRest).every(
      (key) =>
        previousRest[key as keyof typeof previousRest] ===
        nextRest[key as keyof typeof nextRest],
    );
  },
);

function useTransactionController({
  props,
  closeSheet,
  setDismissLocked,
}: SheetRenderProps<"transaction">) {
  const { getCustomerById } = useApp();
  const { user, currentOrganization } = useAuth();
  const customer = getCustomerById(props.customerId);
  const { scope, enabled } = getOrganizationQueryScope(
    user?.id,
    currentOrganization?.id,
  );
  const { showToast } = useToast();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState<TransactionType | null>(null);
  const [previewType, setPreviewType] = useState<TransactionType>(
    props.type ?? "debt",
  );
  // When the debt is to be paid back by; null when not set. Sent with a debt
  // only: the server refuses it on a payment.
  const [dueDate, setDueDate] = useState<DateOnly | null>(null);
  // What the AI assistant last heard for this form, if it was spoken.
  const [heard, setHeard] = useState<VoiceProposal | null>(props.prefill?.voice ?? null);
  // The balance the server has now, read again after it refused a payoff.
  const [freshBalance, setFreshBalance] = useState<number | null>(null);
  const submitting = useRef(false);
  // Whole for the sum, to the cent for the other currencies.
  const parsedAmount = parseAmountInput(amount) ?? 0;
  const validAmount = parsedAmount > 0;
  const currentBalance = freshBalance ?? props.currentBalance ?? customer?.currentBalance ?? 0;
  const nextBalance =
    currentBalance +
    (validAmount ? (previewType === "debt" ? parsedAmount : -parsedAmount) : 0);
  const name =
    customer?.fullName ||
    props.customerName ||
    props.customerPhone ||
    t("transactions.customerFallback");
  const phone = customer?.phone ?? props.customerPhone ?? "";
  const initials = getInitials({ id: props.customerId, fullName: name, phone });
  const blacklisted =
    props.isBlacklisted === true ||
    (customer ? isCustomerBlacklisted(customer) : false);

  async function save(type: TransactionType) {
    if (submitting.current) return;
    if (!enabled) {
      hapticError();
      showToast(t("profile.organizationNotSelected"), "error");
      return;
    }
    if (!validAmount) {
      hapticError();
      showToast(t("transactions.amountError"), "error");
      return;
    }
    // No internet on the phone: nothing is written (offline mode is only for
    // the server being down). Connected again, "Qayta tekshirish" saves it.
    if (!requireInternet(() => void save(type))) return;
    submitting.current = true;
    setSaving(type);
    setDismissLocked(true);
    setPreviewType(type);
    Keyboard.dismiss();
    void KeyboardController.dismiss();
    try {
      const request = {
        type,
        amount: parsedAmount,
        date: getLocalDateOnly(),
        note:
          note.trim() ||
          (type === "debt"
            ? t("transactions.debtNote")
            : t("transactions.paymentNote")),
        ...(type === "debt" && dueDate ? { dueDate } : {}),
      };
      // Made once and kept: the server never records the same write twice,
      // whether this request is repeated or the write goes to the queue. A
      // spoken entry brings its own key from the assistant.
      const uuid = heard?.idempotencyKey ?? Crypto.randomUUID();
      // "Paid off what is left": still that amount, so the balance it was is checked.
      const payoff =
        type === "payment" && heard?.expectedBalance != null && heard.amount === parsedAmount
          ? { expectedBalance: heard.expectedBalance }
          : {};
      // A customer added offline that the server has since received: its real id.
      let customerId = props.customerId;
      if (customerId < 0) customerId = (await loadClientAlias(scope, customerId))?.serverId ?? customerId;
      const queue = async () => {
        const organizationId = currentOrganization?.id;
        const target = customer ?? { id: customerId, uuid: undefined, fullName: name, phone };
        if (!user || !organizationId || (target.id < 0 && !target.uuid)) {
          throw new Error("Cannot queue the write");
        }
        await queueTransactionCreate({ userId: user.id, organizationId, customer: target, data: { uuid, ...request } });
      };

      let queued = false;
      if (customerId < 0 || shouldQueueRightAway()) {
        // Only the phone has this customer yet, or the server is known to be
        // down: the write waits on the phone, without a request timing out.
        await queue();
        queued = true;
      } else {
        try {
          await createClientTransaction(customerId, { ...request, uuid, ...payoff });
        } catch (error) {
          if (!isUnreachableWrite(error)) throw error;
          await queue();
          queued = true;
        }
      }
      if (!queued) {
        // A completed POST must not fail just because a background refresh failed.
        void invalidateClientDomain(
          queryClient,
          scope,
          "transaction",
          customerId,
        ).catch(() => undefined);
      }
      hapticSuccess();
      showToast(
        queued
          ? t("offline.queuedTransaction")
          : type === "debt"
            ? t("transactions.debtSaved")
            : t("transactions.paymentSaved"),
        "success",
      );
      setDismissLocked(false);
      closeSheet();
      // A saved transaction is the moment the app has just been useful; the
      // store rating dialog is considered from here, later and off this path.
      noteSuccessfulTransaction();
    } catch (error) {
      hapticError();
      if (isBalanceChanged(error)) {
        // Someone wrote to this customer meanwhile: nothing was saved. The form
        // takes the new balance, and the user looks at it and saves again.
        const left = await getClientById(props.customerId).then(
          (client) => client.currentBalance ?? null,
          () => null,
        );
        const renewed = left !== null && left > 0 ? left : null;
        if (left !== null) setFreshBalance(left);
        setHeard((current) =>
          current ? { ...current, amount: renewed ?? current.amount, expectedBalance: renewed } : current,
        );
        void invalidateClientDomain(queryClient, scope, "transaction", props.customerId).catch(() => undefined);
        showToast(t(renewed ? "ai.voice.balanceRenewed" : "ai.voice.balanceChanged"), "error");
      } else {
        showToast(
          getLocalizedApiErrorMessage(error, "transactions.saveError", t),
          "error",
        );
      }
      submitting.current = false;
      setSaving(null);
      setDismissLocked(false);
    }
  }
  return {
    props,
    closeSheet,
    amount,
    setAmount,
    note,
    setNote,
    dueDate,
    setDueDate,
    saving,
    previewType,
    setPreviewType,
    heard,
    setHeard,
    freshBalance,
    parsedAmount,
    validAmount,
    currentBalance,
    nextBalance,
    name,
    phone,
    initials,
    blacklisted,
    save,
  };
}

const TransactionContext = createContext<ReturnType<
  typeof useTransactionController
> | null>(null);
/**
 * The fixed footer's measured height. The content keeps that much room under
 * the note itself: the library's footer margin did not reach the sheet's
 * dynamic size on device, so the note sat behind the footer with the screen
 * half empty above.
 */
const FooterHeightContext = createContext(0);
/** The footer's height from the last time the sheet was open. */
let lastFooterHeight = 0;
const SetFooterHeightContext = createContext<(height: number) => void>(() => undefined);

function useTransaction() {
  const context = useContext(TransactionContext);
  if (!context) throw new Error("Transaction sheet must have its controller");
  return context;
}

export function TransactionSheetProvider({
  children,
  ...props
}: SheetRenderProps<"transaction"> & { children: ReactNode }) {
  const value = useTransactionController(props);
  const modal = React.Children.only(
    children,
  ) as ReactElement<BottomSheetModalProps>;
  const [store] = useState(() => {
    let snapshot = value;
    const listeners = new Set<() => void>();
    return {
      getSnapshot: () => snapshot,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      update: (next: typeof value) => {
        snapshot = next;
        listeners.forEach((listener) => listener());
      },
    };
  });
  useLayoutEffect(() => store.update(value), [store, value]);
  // Starts from the height measured last time: the footer is the same on
  // every open, so the sheet is not laid out a second time as it slides up.
  const [footerHeight, setFooterHeight] = useState(() => lastFooterHeight);
  // Rounded so sub-pixel relayouts do not resize the sheet back and forth.
  const reportFooterHeight = React.useCallback((height: number) => {
    const next = Math.ceil(height);
    lastFooterHeight = next;
    setFooterHeight((current) => (current === next ? current : next));
  }, []);
  // Keep the footer component identity stable so press-in state updates cannot
  // remount the button and cancel its ensuing press/submit event.
  const footer = useMemo(
    () =>
      function FooterBridge(footerProps: BottomSheetFooterProps) {
        const snapshot = useSyncExternalStore(
          store.subscribe,
          store.getSnapshot,
          store.getSnapshot,
        );
        return (
          <TransactionContext.Provider value={snapshot}>
            <SetFooterHeightContext.Provider value={reportFooterHeight}>
              <TransactionFooter {...footerProps} />
            </SetFooterHeightContext.Provider>
          </TransactionContext.Provider>
        );
      },
    [store, reportFooterHeight],
  );
  // Modal content is portaled: put the controller inside BOTH rendered slots.
  return React.cloneElement(
    modal,
    { footerComponent: footer },
    <TransactionContext.Provider value={value}>
      <FooterHeightContext.Provider value={footerHeight}>
        {typeof modal.props.children === "function"
          ? React.createElement(modal.props.children)
          : modal.props.children}
      </FooterHeightContext.Provider>
    </TransactionContext.Provider>,
  );
}

function TransactionFooter(footerProps: BottomSheetFooterProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const money = useMoney();
  const { saving, validAmount, save, setPreviewType, previewType, nextBalance } = useTransaction();
  const reportFooterHeight = useContext(SetFooterHeightContext);
  return (
    <BottomSheetFooter {...footerProps} bottomInset={insets.bottom}>
      <View
        style={styles.footer}
        onLayout={(event) => reportFooterHeight(event.nativeEvent.layout.height)}
      >
        {/* The balance after this one, fixed with the buttons that make it. */}
        <View style={styles.preview}>
          <Text style={styles.previewLabel} numberOfLines={1}>
            {t("transactions.nextBalance")} ({previewType === "payment" ? t("transactions.paymentPreview") : t("transactions.debtPreview")})
          </Text>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[styles.nextBalance, { color: nextBalance > 0 ? theme.debtColor : theme.paymentColor }]}
          >
            {money.formatBalance(nextBalance)}
          </Text>
        </View>
        <View style={styles.actions}>
        {(["payment", "debt"] as const).map((type) => (
          <Pressable
            key={type}
            accessibilityRole="button"
            accessibilityLabel={
              type === "debt" ? t("transactions.addDebt") : t("transactions.takePayment")
            }
            accessibilityState={{
              disabled: !!saving || !validAmount,
              busy: saving === type,
            }}
            disabled={!!saving || !validAmount}
            onPressIn={() => setPreviewType(type)}
            onPress={() => void save(type)}
            style={({ pressed }) => [
              styles.action,
              {
                backgroundColor:
                  type === "debt" ? theme.debtFill : theme.paymentFill,
              },
              (!validAmount || !!saving || pressed) && styles.disabled,
            ]}
          >
            {saving === type ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Ionicons
                name={type === "debt" ? "add-circle-outline" : "wallet-outline"}
                size={20}
                color="#FFFFFF"
              />
            )}
            <Text style={styles.actionText}>
              {type === "debt" ? t("transactions.addDebt") : t("transactions.takePayment")}
            </Text>
          </Pressable>
        ))}
        </View>
      </View>
    </BottomSheetFooter>
  );
}

export function TransactionSheet({ openSheet }: SheetRenderProps<"transaction">) {
  const theme = useTheme();
  const { t } = useTranslation();
  // The organization's currency: its sign, and whether cents can be typed.
  const money = useMoney();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const tx = useTransaction();
  const footerHeight = useContext(FooterHeightContext);
  // With the keyboard up the footer sits right on it, not above the system
  // navigation bar, so that inset is no longer room the content needs.
  // "Will" events: the padding changes with the keyboard, not after it.
  const [keyboardShown, setKeyboardShown] = useState(() => KeyboardController.isVisible());
  React.useEffect(() => {
    const show = KeyboardEvents.addListener("keyboardWillShow", () => setKeyboardShown(true));
    const hide = KeyboardEvents.addListener("keyboardWillHide", () => setKeyboardShown(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  const [focused, setFocused] = useState<FocusedField | null>(null);
  const keepVisible = useKeepFocusedFieldVisible(focused);
  const amountRef = useRef<TransactionInputRef>(null);
  const noteRef = useRef<TransactionInputRef>(null);
  const dismissKeyboard = React.useCallback(() => {
    Keyboard.dismiss();
    void KeyboardController.dismiss();
  }, []);
  const handleAmountFocus = React.useCallback(() => setFocused("amount"), []);
  const handleNoteFocus = React.useCallback(() => setFocused("note"), []);
  const handleFieldBlur = React.useCallback(() => setFocused(null), []);
  // The amount field keeps its own text; filling it from outside (the AI
  // assistant, or speaking here) remounts it with the new value.
  const { prefill } = tx.props;
  const [amountSeed, setAmountSeed] = useState(() => ({
    key: 0,
    value: prefill?.amount ? formatAmountInput(String(prefill.amount), money.allowsFraction) : "",
  }));
  // Spoken, but without an amount: the one field left to fill is pointed at.
  const [spoken, setSpoken] = useState(prefill?.voice !== undefined);
  const amountMissing = spoken && !tx.validAmount;
  const { setAmount, setNote, setDueDate, setPreviewType, setHeard, heard: said, freshBalance } = tx;
  const { getCustomerById } = useApp();
  // Heard a little differently from how the customer is written down.
  const checkClient =
    prefill?.voice !== undefined && !!said?.nameUnsure && said.client.status === "matched" && said.client.client.id === tx.props.customerId;
  const payoff = said?.expectedBalance != null && said.amount === said.expectedBalance && said.amount === tx.parsedAmount;
  React.useEffect(() => {
    if (!prefill) return;
    if (prefill.amount) setAmount(formatAmountInput(String(prefill.amount), money.allowsFraction));
    setNote(prefill.note);
    setDueDate((prefill.dueDate as DateOnly | null) ?? null);
    // Once, as the sheet opens: later edits are the user's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // A refused payoff: the amount becomes what is left now.
  React.useEffect(() => {
    if (freshBalance === null || freshBalance <= 0) return;
    const value = formatAmountInput(String(freshBalance), money.allowsFraction);
    setAmountSeed((current) => ({ key: current.key + 1, value }));
    setAmount(value);
  }, [freshBalance, money.allowsFraction, setAmount]);
  /** The same entry for another customer, with what was typed here since. */
  const changeClient = (client: VoiceClient, heard: VoiceProposal) => {
    const typed = tx.validAmount && tx.parsedAmount !== heard.amount;
    const entry = withClient(
      { ...heard, amount: typed ? tx.parsedAmount : heard.amount, note: tx.note, dueDate: tx.dueDate },
      client,
    );
    tx.closeSheet(() => openSheet("transaction", transactionFormFor(client, getCustomerById(client.id), entry)));
  };
  const fillFromVoice = React.useCallback(
    (heard: VoiceProposal) => {
      setSpoken(true);
      setHeard(heard);
      if (heard.amount) {
        const value = formatAmountInput(String(heard.amount), money.allowsFraction);
        setAmountSeed((current) => ({ key: current.key + 1, value }));
        setAmount(value);
      }
      if (heard.note) setNote(heard.note);
      if (heard.dueDate) setDueDate(heard.dueDate as DateOnly);
      if (heard.type) setPreviewType(heard.type);
    },
    [money.allowsFraction, setAmount, setDueDate, setHeard, setNote, setPreviewType],
  );
  return (
    <BottomSheetScrollView
      ref={keepVisible.scrollRef}
      onLayout={keepVisible.onViewportLayout}
      onContentSizeChange={keepVisible.onContentSizeChange}
      contentContainerStyle={[
        styles.content,
        // Room for the fixed footer, measured, plus the inset it sits above.
        { paddingBottom: (keyboardShown ? 0 : insets.bottom) + 12 + footerHeight },
      ]}
      keyboardShouldPersistTaps="always"
      keyboardDismissMode="interactive"
      showsVerticalScrollIndicator={false}
      bounces={false}
    >
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={1}>{t("transactions.operation")}</Text>
        {/* Beside the close button: the customer card below stays one row. */}
        <CustomerAiButton
          customerId={tx.props.customerId}
          customerName={tx.name}
          balance={tx.currentBalance}
          blacklisted={tx.blacklisted}
          disabled={!!tx.saving}
          style={styles.headerAi}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("transactions.close")}
          disabled={!!tx.saving}
          onPress={() => tx.closeSheet()}
          style={styles.close}
        >
          <Ionicons name="close" size={24} color={theme.textSecondary} />
        </Pressable>
      </View>
      <View style={styles.customer}>
        <View style={styles.avatar}>
          <Text style={styles.initials}>{tx.initials}</Text>
        </View>
        <View style={styles.identity}>
          <Text style={styles.name} numberOfLines={2}>
            {tx.name}
          </Text>
          {checkClient ? (
            <View style={styles.check}>
              <Ionicons name="alert-circle" size={14} color={theme.warningColor} />
              <Text style={styles.checkText}>{t("ai.voice.checkClient")}</Text>
            </View>
          ) : null}
          {!!tx.phone && (
            <Text style={styles.phone} numberOfLines={1}>
              {tx.phone}
            </Text>
          )}
          <Text
            style={[
              styles.balance,
              {
                color:
                  tx.currentBalance > 0 ? theme.debtColor : theme.paymentColor,
              },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {money.formatBalance(tx.currentBalance)}
          </Text>
        </View>
          <View style={styles.side}>
            {tx.props.onChangeCustomer ? (
              <Pressable
                accessibilityRole="button"
                disabled={!!tx.saving}
                onPress={() => tx.closeSheet(tx.props.onChangeCustomer)}
                style={styles.profile}
              >
                <Ionicons name="swap-horizontal" size={18} color={theme.primary} />
                <Text style={styles.profileText}>{t("ai.voice.change")}</Text>
              </Pressable>
            ) : null}
            {tx.props.onOpenProfile && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("transactions.customerProfile")}
                disabled={!!tx.saving}
                onPress={() => tx.closeSheet(tx.props.onOpenProfile)}
                style={styles.profile}
              >
                <Ionicons name="person-outline" size={19} color={theme.primary} />
                <Text style={styles.profileText}>{t("transactions.profile")}</Text>
                <Ionicons name="chevron-forward" size={16} color={theme.primary} />
              </Pressable>
            )}
          </View>
        {tx.blacklisted ? (
          <BlacklistBadge style={styles.blacklistCorner} />
        ) : null}
      </View>
      <TransactionVoiceAssist
        customerId={tx.props.customerId}
        customerName={tx.name}
        amount={tx.parsedAmount}
        initial={prefill?.voice}
        disabled={!!tx.saving}
        payoff={payoff}
        onFill={fillFromVoice}
        onChangeClient={changeClient}
        closeSheet={tx.closeSheet}
      />
      <Pressable
        onPress={() => amountRef.current?.focus()}
        onLayout={keepVisible.onAmountLayout}
        style={[styles.amountField, amountMissing && styles.missing, focused === "amount" && styles.focused]}
      >
        <View style={styles.amountCopy}>
          <Text style={[styles.label, amountMissing && styles.missingLabel]}>
            {t(amountMissing ? "ai.voice.fillAmount" : "transactions.amount")}
          </Text>
          <TransactionAmountInput
            key={amountSeed.key}
            inputRef={amountRef}
            initialValue={amountSeed.value}
            onValueChange={tx.setAmount}
            allowFraction={money.allowsFraction}
            editable={!tx.saving}
            keyboardType={money.allowsFraction ? "decimal-pad" : "number-pad"}
            returnKeyType="none"
            submitBehavior="blurAndSubmit"
            onSubmitEditing={dismissKeyboard}
            placeholder={t("transactions.amountPlaceholder")}
            placeholderTextColor={theme.textMuted}
            selectionColor={theme.primary}
            onFocus={handleAmountFocus}
            onBlur={handleFieldBlur}
            style={styles.amountInput}
            accessibilityLabel={t("transactions.amountA11y")}
          />
        </View>
        <Text style={styles.currency}>{money.label}</Text>
      </Pressable>
      <Pressable
        onPress={() => noteRef.current?.focus()}
        onLayout={keepVisible.onNoteLayout}
        style={[styles.noteField, focused === "note" && styles.focused]}
      >
        {/* The due date's checkbox sits on the label's line: no row of its own. */}
        <View style={styles.noteLabelRow}>
          <Text style={styles.label}>{t("transactions.note")}</Text>
          <DueDateToggle value={tx.dueDate} onChange={tx.setDueDate} disabled={!!tx.saving} />
        </View>
        <BottomSheetTextInput
          ref={noteRef}
          value={tx.note}
          onChangeText={tx.setNote}
          editable={!tx.saving}
          placeholder={t("transactions.notePlaceholder")}
          placeholderTextColor={theme.textMuted}
          selectionColor={theme.primary}
          multiline
          maxLength={250}
          returnKeyType="done"
          submitBehavior="blurAndSubmit"
          onSubmitEditing={dismissKeyboard}
          onFocus={handleNoteFocus}
          onBlur={handleFieldBlur}
          style={styles.noteInput}
          accessibilityLabel={t("transactions.noteA11y")}
        />
      </Pressable>
    </BottomSheetScrollView>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    content: { paddingHorizontal: ms(14), gap: ms(11) },
    header: { flexDirection: "row", alignItems: "center", gap: ms(7) },
    title: { flex: 1, color: theme.text, fontSize: ms(19), fontWeight: "800" },
    close: {
      width: ms(41),
      height: ms(38),
      alignItems: "center",
      justifyContent: "center",
      marginRight: -ms(7),
    },
    customer: {
      flexDirection: "row",
      alignItems: "center",
      gap: ms(9),
      padding: ms(11),
      borderRadius: ms(14),
      backgroundColor: theme.inputBackground,
    },
    avatar: {
      width: ms(49),
      height: ms(49),
      borderRadius: ms(26),
      backgroundColor: theme.primaryLight,
      alignItems: "center",
      justifyContent: "center",
    },
    initials: { fontSize: ms(22), fontWeight: "800", color: theme.primary },
    identity: { flex: 1, minWidth: 0, gap: ms(2) },
    // On the top edge, above the profile button and clear of the name.
    blacklistCorner: { position: "absolute", top: -5, right: 12 },
    name: { fontSize: ms(16), fontWeight: "700", color: theme.text },
    check: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: ms(4),
      paddingHorizontal: ms(7),
      paddingVertical: ms(2),
      borderRadius: ms(9),
      backgroundColor: theme.warningBg,
    },
    checkText: { flexShrink: 1, fontSize: ms(12), fontWeight: "700", color: theme.warningColor },
    phone: {
      fontSize: ms(12),
      color: theme.textSecondary,
      fontVariant: ["tabular-nums"],
    },
    balance: { fontSize: ms(14), fontWeight: "800", fontVariant: ["tabular-nums"] },
    profile: {
      minHeight: ms(40),
      paddingHorizontal: ms(7),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(4),
      borderRadius: ms(9),
      borderWidth: 1,
      borderColor: theme.primary,
      backgroundColor: theme.surface,
    },
    profileText: { fontSize: ms(12), fontWeight: "700", color: theme.primary },
    // Profile and the AI summary, one under the other: the card stays one block.
    side: { gap: ms(6), alignItems: "stretch" },
    headerAi: { minHeight: ms(34), borderRadius: ms(17), paddingRight: ms(9) },
    amountField: {
      minHeight: ms(58),
      flexDirection: "row",
      alignItems: "center",
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: ms(12),
      paddingHorizontal: ms(11),
      paddingVertical: ms(6),
    },
    amountCopy: { flex: 1 },
    label: { fontSize: ms(12), lineHeight: ms(16), color: theme.textMuted },
    amountInput: {
      minHeight: ms(30),
      color: theme.text,
      paddingVertical: 0,
      paddingHorizontal: 0,
      fontSize: ms(21),
      fontWeight: "600",
      fontVariant: ["tabular-nums"],
    },
    currency: {
      paddingLeft: ms(12),
      borderLeftWidth: 1,
      borderLeftColor: theme.border,
      color: theme.textMuted,
      fontSize: ms(16),
      fontWeight: "600",
    },
    noteField: {
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: ms(12),
      paddingHorizontal: ms(11),
      paddingVertical: ms(6),
    },
    noteLabelRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: ms(7),
      marginBottom: ms(2),
    },
    noteInput: {
      minHeight: ms(34),
      maxHeight: 90,
      textAlignVertical: "top",
      color: theme.text,
      fontSize: ms(15),
      padding: 0,
    },
    missing: { borderWidth: 2, borderColor: theme.warningColor },
    missingLabel: { color: theme.text, fontWeight: "700" },
    focused: { borderColor: theme.primary },
    preview: {
      flexDirection: "row",
      alignItems: "center",
      gap: ms(7),
      paddingHorizontal: ms(2),
    },
    previewLabel: { flex: 1, color: theme.textSecondary, fontSize: ms(12) },
    nextBalance: {
      maxWidth: "55%",
      fontSize: ms(15),
      fontWeight: "800",
      fontVariant: ["tabular-nums"],
    },
    footer: {
      gap: ms(7),
      paddingHorizontal: ms(11),
      paddingTop: ms(7),
      paddingBottom: ms(7),
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.border,
      backgroundColor: theme.surface,
    },
    actions: { flexDirection: "row", gap: ms(9) },
    action: {
      flex: 1,
      minHeight: ms(42),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: ms(6),
      borderRadius: ms(12),
      paddingHorizontal: ms(7),
    },
    actionText: { fontSize: ms(13), fontWeight: "700", color: "#FFFFFF" },
    disabled: { opacity: 0.55 },
  });
