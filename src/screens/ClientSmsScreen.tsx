import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { type RouteProp, useNavigation, useRoute } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { SearchBar } from "../components/SearchBar";
import { useOrganizationAccess } from "../modules/organization/hooks/useOrganizationAccess";
import { ReadOnlyBanner } from "../modules/organization/components/ReadOnlyBanner";
import { EmptyState } from "../components/EmptyState";
import { PrimaryButton } from "../components/PrimaryButton";
import { useAuth } from "../context/AuthContext";
import { useConfirmDialog } from "../context/ConfirmDialogContext";
import { useToast } from "../context/ToastContext";
import { useAccountSecurity } from "../modules/account/context/AccountSecurityContext";
import { useTheme } from "../hooks/useTheme";
import { VideoLessonButton } from "../modules/video-lessons/components/VideoLessonEntry";
import { OwnDeviceSmsStatus } from "../modules/client-sms/components/OwnDeviceSmsStatus";
import { useOrganizationRole } from "../modules/organization/hooks/useOrganizationRole";
import { SmsRecipientRow } from "../modules/client-sms/components/SmsRecipientRow";
import { useSmsDevices, useSmsProvider } from "../modules/client-sms/hooks/useSmsDevices";
import { CustomerEditSheet } from "../modules/clients/components/CustomerEditSheet";
import { useClientDetail } from "../modules/clients/hooks/useClientDetail";
import {
  useSendBulkDebtSms,
  useSendDebtSms,
  useSmsRecipients,
} from "../modules/client-sms/hooks/useClientSms";
import type {
  BulkSmsResponse,
  SmsRecipient,
  SmsRecipientFilters,
} from "../modules/client-sms/types";
import { getClientSmsCapabilities } from "../modules/client-sms/utils/smsPermissions";
import {
  isSmsRecipientSelectable,
  overdueRecipients,
  selectEligibleRecipients,
  toggleRecipientSelection,
} from "../modules/client-sms/utils/recipientSelection";
import { getSmsSendLimit } from "../modules/client-sms/utils/ownDeviceStatus";
import { DebtorTabs } from "../modules/reports/components/DebtorTabs";
import type { DebtorType } from "../modules/reports/utils/debtorsPage";
import {
  getBulkResultTone,
  groupSmsIssues,
} from "../modules/client-sms/utils/smsResults";
import { radius, spacing, typography } from "../theme";
import type { AppTheme, RootStackParamList } from "../types";
import type { Customer } from "../modules/clients/types";
import {
  getLocalizedApiErrorMessage,
  useTranslation,
} from "../i18n";
import { previewDebtSms } from "../modules/client-sms/services/clientSmsService";
import { SubscriptionUpgradeModal } from "../modules/subscription/components/SubscriptionUpgradeModal";
import { ms } from "../theme/scale";

type Nav = NativeStackNavigationProp<RootStackParamList>;

function isBottomTabNavigation(navigation: Nav) {
  return (navigation.getState() as unknown as { type?: string }).type === "tab";
}

// The result card is a summary; the full list is in the SMS history.
const MAX_ISSUE_LINES = 3;

export function ClientSmsScreen() {
  const navigation = useNavigation<Nav>();
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const { user } = useAuth();
  const permitted = getClientSmsCapabilities(
    user?.permissions,
    user?.subscription,
  );
  // "Faqat ko'rish": the list and history show, nothing is sent from here.
  const { readOnly } = useOrganizationAccess();
  const capabilities = readOnly
    ? { ...permitted, canSendOne: false, canSendBulk: false }
    : permitted;
  const isBottomTab = isBottomTabNavigation(navigation);
  if (!capabilities.canView) {
    return (
      <SafeAreaView style={styles.safe}>
        <Header
          title={t("sms.screenTitle")}
          onBack={isBottomTab ? undefined : () => navigation.goBack()}
        />
        <EmptyState
          iconName="lock-closed-outline"
          title={t("sms.permissionTitle")}
          description={t("sms.permissionDescription")}
        />
      </SafeAreaView>
    );
  }
  return <ClientSmsContent capabilities={capabilities} />;
}

function ClientSmsContent({
  capabilities,
}: {
  capabilities: ReturnType<typeof getClientSmsCapabilities>;
}) {
  const navigation = useNavigation<Nav>();
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { confirm } = useConfirmDialog();
  const { user } = useAuth();
  const { showToast } = useToast();
  const { requireVerifiedPhone } = useAccountSecurity();
  const [debtorType, setDebtorType] = useState<DebtorType>("top");
  const listRef = useRef<FlatList<SmsRecipient>>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  // Opened from the due-debts list: those customers come ticked.
  const route = useRoute<RouteProp<RootStackParamList, "ClientSms">>();
  const preselectedIds = route.params?.preselectedIds;
  const [selected, setSelected] = useState<Set<number>>(
    () => new Set(preselectedIds ?? []),
  );
  const [bulkSummary, setBulkSummary] = useState<BulkSmsResponse | null>(null);
  // Skipped and failed recipients grouped by reason, so a batch where thirty
  // clients already had today's SMS reads as one line, not the first of thirty.
  const issueGroups = useMemo(
    () => (bulkSummary ? groupSmsIssues(bulkSummary.results) : []),
    [bulkSummary],
  );
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  // What the sheet opens on: plans and packages when a send hit the limit,
  // packages alone when the user pressed "buy".
  const [upgradeReason, setUpgradeReason] = useState<
    "sms-limit" | "sms-packages"
  >("sms-limit");
  const [phoneEditorRecipient, setPhoneEditorRecipient] =
    useState<SmsRecipient | null>(null);
  const submitting = useRef(false);
  // The ref blocks a second tap synchronously; this state is what the buttons
  // render, since a ref change never repaints them.
  const [sendingTarget, setSendingTarget] = useState<number | "bulk" | null>(
    null,
  );
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => clearTimeout(timer);
  }, [search]);
  // A new search starts a new selection, but not the first run: that would
  // drop what the screen was opened with.
  const searchedOnce = useRef(false);
  useEffect(() => {
    if (!searchedOnce.current) {
      searchedOnce.current = true;
      return;
    }
    setSelected(new Set());
    setBulkSummary(null);
  }, [debouncedSearch]);
  // Sent here again from the due list while already open.
  useEffect(() => {
    if (!preselectedIds?.length) return;
    setDebtorType("top");
    setSelected(new Set(preselectedIds));
  }, [preselectedIds]);
  // The list is who a debt reminder can go to: customers who owe something.
  // That is fixed, not a switch on the screen, so nobody has to remember to
  // turn it on and nobody is shown a customer there is nothing to remind of.
  const queryFilters = useMemo<SmsRecipientFilters>(
    () => ({
      search: debouncedSearch || undefined,
      hasDebt: true,
      type: "top",
    }),
    [debouncedSearch],
  );
  const recipients = useSmsRecipients(queryFilters);
  // Only the stable mutateAsync: the mutation object is new on every render,
  // and in the deps below it made every recipient row repaint on each
  // keystroke of the search.
  const { mutateAsync: sendOneAsync } = useSendDebtSms();
  const sendBulk = useSendBulkDebtSms();
  const all = recipients.data?.results;
  const count = recipients.data?.count ?? 0;
  // The late ones come out of the list already loaded, so switching is
  // instant and asks the server nothing. A server that does not say who is
  // late gets no tabs: "late" would show, and tick, everyone.
  // An empty search tells nothing: what was last known stays.
  const knowsOverdue = recipients.data?.knowsOverdue ?? null;
  const [canFilter, setCanFilter] = useState(false);
  if (knowsOverdue !== null && knowsOverdue !== canFilter) setCanFilter(knowsOverdue);
  const overdue = useMemo(() => overdueRecipients(all ?? []), [all]);
  const showsOverdue = canFilter && debtorType === "overdue";
  const rows = useMemo(() => (showsOverdue ? overdue : all ?? []), [all, overdue, showsOverdue]);
  const tabCounts = useMemo(() => ({ top: count, overdue: overdue.length }), [count, overdue.length]);
  const selectableCount = useMemo(
    () => rows.filter(isSmsRecipientSelectable).length,
    [rows],
  );
  const smsQuota = user?.subscription?.sms;
  const smsLimitReached = smsQuota?.totalRemaining === 0;
  // From the shop's own phone, SMS spend nothing from a package: the status
  // line is the phone's, not the balance. Unknown (still loading, or failed)
  // keeps the balance line, as it always was.
  const smsProvider = useSmsProvider();
  const sendsFromOwnPhone = smsProvider.data?.provider === "own_device";
  // The status line above keeps it fresh; read here, not polled again.
  const devices = useSmsDevices({ wanted: sendsFromOwnPhone });
  const sendLimit = getSmsSendLimit(devices.data, sendsFromOwnPhone, smsQuota?.totalRemaining);

  // Late customers are who the reminder is for: opening them ticks them all,
  // up to the SMS left. Nothing is sent before the button and its question.
  const changeDebtorType = (type: DebtorType) => {
    if (type === debtorType) return;
    setDebtorType(type);
    setBulkSummary(null);
    setSelected(
      type === "overdue" && capabilities.canSendBulk
        ? selectEligibleRecipients(overdue, sendLimit)
        : new Set(),
    );
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  };

  // The SMS left ran out before the list did.
  const limitFilled = sendLimit !== null && selected.size >= sendLimit && sendLimit < selectableCount;

  const toggle = useCallback(
    (id: number) =>
      setSelected((current) => toggleRecipientSelection(current, id)),
    [],
  );
  // Everyone on the list that is open, up to the SMS left.
  const toggleAll = () => {
    if (selected.size) setSelected(new Set());
    else if (sendLimit !== 0) setSelected(selectEligibleRecipients(rows, sendLimit));
    else if (sendsFromOwnPhone) showToast(t("sms.ownDeviceLimitReached"), "info");
    else openUpgradeModal();
  };
  const keyExtractor = useCallback((item: SmsRecipient) => String(item.id), []);
  // Runs only once the owner's phone is known to be verified. It must not ask
  // again: after verification it is invoked from a closure created before the
  // user object updated, which would still read as unverified and reopen the
  // verification modal.
  const performSendOne = useCallback(
    async (recipient: SmsRecipient) => {
      if (submitting.current) return;
      submitting.current = true;
      setSendingTarget(recipient.id);
      try {
        const preview = await previewDebtSms([recipient.id]);
        const accepted = await confirm({
          title: t("sms.sendTitle"),
          message: `${preview.message}\n\n${t("sms.recipientConfirmation", { name: recipient.fullName })}`,
          confirmText: t("sms.sendAction"),
          cancelText: t("common.cancel"),
        });
        if (!accepted || preview.eligible === 0) return;
        const result = await sendOneAsync(recipient.id);
        showToast(result.status.toLowerCase() === "queued" ? t("sms.queuedSingle") : result.status.toLowerCase() === "failed" ? (result.errorMessage || t("sms.sendError")) : t("sms.sendAccepted"), result.status.toLowerCase() === "queued" ? "info" : result.status.toLowerCase() === "failed" ? "error" : "success");
      } catch (error) {
        // A client who already had today's SMS comes back as a 400 whose detail
        // says so; getLocalizedApiErrorMessage shows that text as is.
        showToast(getLocalizedApiErrorMessage(error, "sms.sendError", t), "error");
      } finally {
        submitting.current = false;
        setSendingTarget(null);
      }
    },
    [
      confirm,
      sendOneAsync,
      showToast,
      t,
    ],
  );

  const sendToOne = useCallback(
    (recipient: SmsRecipient) => {
      if (
        submitting.current ||
        !capabilities.canSendOne ||
        !isSmsRecipientSelectable(recipient)
      )
        return;
      // SMS go out only for an organization whose owner has a verified phone.
      // Unverified, this opens the verification modal and continues to the send
      // confirmation once the code is accepted; closing the modal sends nothing.
      requireVerifiedPhone(() => void performSendOne(recipient), "sms");
    },
    [
      capabilities.canSendOne,
      performSendOne,
      requireVerifiedPhone,
    ],
  );
  const submitBulk = () => {
    if (submitting.current || !capabilities.canSendBulk || !selected.size)
      return;
    // Same rule as a single send. The selection is captured now, so what gets
    // sent after verification is exactly what was selected when tapped.
    const recipientIds = [...selected];
    requireVerifiedPhone(() => void performBulkSend(recipientIds), "sms");
  };

  // Must not re-check verification; see performSendOne.
  const performBulkSend = async (recipientIds: number[]) => {
    if (submitting.current) return;
    submitting.current = true;
    setSendingTarget("bulk");
    try {
      const preview = await previewDebtSms(recipientIds);
      const accepted = await confirm({
        title: t("sms.templateTitle"),
        message: `${preview.message}\n\n${t("sms.bulkConfirmation", { count: recipientIds.length })}`,
        confirmText: t("sms.sendAction"),
        cancelText: t("common.cancel"),
      });
      if (!accepted || preview.eligible === 0) return;
      const result = await sendBulk.mutateAsync(recipientIds);
      setBulkSummary(result);
      showToast(
        t("sms.sentSummary", {
          sent: result.sentCount,
          queued: result.queuedCount,
          skipped: result.skippedCount,
        }),
        getBulkResultTone(result),
      );
      setSelected(new Set());
    } catch (error) {
      showToast(getLocalizedApiErrorMessage(error, "sms.bulkSendError", t), "error");
    } finally {
      submitting.current = false;
      setSendingTarget(null);
    }
  };
  // Stable handlers: inline arrows here were new on every render and defeated
  // the memo on SmsRecipientRow, repainting every visible row each time.
  const handleSend = useCallback(
    (recipient: SmsRecipient) => void sendToOne(recipient),
    [sendToOne],
  );
  // Staff send on the owner's plan and SMS: nothing to buy or set up here;
  // when the SMS run out, it is the owner who tops them up.
  const { isOwner } = useOrganizationRole();
  const openUpgradeModal = useCallback(() => {
    if (!isOwner) {
      showToast(t("staff.smsLimitOwner"), "error");
      return;
    }
    setUpgradeReason("sms-limit");
    setIsUpgradeModalOpen(true);
  }, [isOwner, showToast, t]);
  const openSmsPackages = useCallback(() => {
    if (!isOwner) {
      showToast(t("staff.smsLimitOwner"), "info");
      return;
    }
    setUpgradeReason("sms-packages");
    setIsUpgradeModalOpen(true);
  }, [isOwner, showToast, t]);
  const openSmsSettings = useCallback(() => {
    if (isOwner) navigation.navigate("SmsSettings");
  }, [isOwner, navigation]);
  const renderRecipient = useCallback(
    ({ item }: { item: SmsRecipient }) => (
      <SmsRecipientRow
        recipient={item}
        selected={selected.has(item.id)}
        selectable={capabilities.canSendBulk}
        canSendOne={capabilities.canSendOne}
        onToggle={toggle}
        onSend={handleSend}
        onAddPhone={setPhoneEditorRecipient}
        onQuotaReached={openUpgradeModal}
        sending={sendingTarget === item.id}
        sendDisabled={sendingTarget !== null}
      />
    ),
    [
      capabilities.canSendBulk,
      capabilities.canSendOne,
      handleSend,
      openUpgradeModal,
      selected,
      sendingTarget,
      toggle,
    ],
  );
  const renderSeparator = useCallback(
    () => <View style={styles.separator} />,
    [styles.separator],
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Header
          title={t("sms.screenTitle")}
          onBack={
            isBottomTabNavigation(navigation)
              ? undefined
              : () => navigation.goBack()
          }
          action={
            <View style={styles.headerActions}>
              <VideoLessonButton code="sms" />
              {isOwner ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("smsSettings.title")}
                hitSlop={4}
                onPress={() => navigation.navigate("SmsSettings")}
                style={({ pressed }) => [
                  styles.headerIconButton,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons name="settings-outline" size={21} color={theme.primary} />
              </Pressable>
              ) : null}
              {capabilities.canViewHistory ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("sms.history")}
                  onPress={() => navigation.navigate("ClientSmsHistory")}
                  style={styles.headerAction}
                >
                  <Ionicons name="time-outline" size={21} color={theme.primary} />
                  <Text style={styles.headerActionText}>{t("sms.historyAction")}</Text>
                </Pressable>
              ) : null}
            </View>
          }
        />
        <ReadOnlyBanner />
        <View style={styles.search}>
          <SearchBar
            value={search}
            onChangeText={setSearch}
            placeholder={t("sms.searchPlaceholder")}
          />
        </View>
        {sendsFromOwnPhone ? (
          <OwnDeviceSmsStatus onPress={openSmsSettings} />
        ) : smsQuota && smsProvider.isLoading ? (
          // The line's place, held until the source is known, so a phone
          // user never sees a balance flash up and the list never jumps.
          <View style={styles.quotaBanner} />
        ) : smsQuota ? (
          <View
            style={[
              styles.quotaBanner,
              smsLimitReached && styles.quotaBannerAction,
            ]}
          >
            {/* Says which way SMS go, as the phone's line does, and leads to
                the settings where that is chosen. The pill buys more. */}
            <Pressable
              accessibilityRole="button"
              accessibilityHint={t("smsSettings.title")}
              onPress={openSmsSettings}
              style={({ pressed }) => [styles.quotaSourceTap, pressed && styles.pressed]}
            >
              <Ionicons
                name="chatbubble-ellipses-outline"
                size={18}
                color={theme.primary}
              />
              <View style={styles.quotaCopy}>
                <Text style={styles.quotaText}>
                  <Text style={styles.quotaSource}>
                    {t("smsSettings.platformTitle")}
                    {" · "}
                  </Text>
                  {smsQuota.totalRemaining === null
                    ? t("sms.quotaUnlimited")
                    : t("sms.quotaRemaining", { count: smsQuota.totalRemaining })}
                </Text>
                {smsLimitReached ? (
                  <Text style={styles.quotaWarning}>{t("sms.limitReached")}</Text>
                ) : null}
              </View>
            </Pressable>
            {/* Unlimited SMS leaves nothing to buy. */}
            {smsQuota.totalRemaining !== null ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("subscription.purchasePackage")}
                hitSlop={8}
                onPress={openSmsPackages}
                style={({ pressed }) => [
                  styles.quotaBuy,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons name="add" size={15} color="#FFFFFF" />
                <Text style={styles.quotaBuyText}>{t("sms.buyPackage")}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {canFilter ? (
          <View style={styles.tabs}>
            <DebtorTabs compact value={debtorType} counts={tabCounts} onChange={changeDebtorType} />
          </View>
        ) : null}
        <View style={styles.summary}>
          <Text style={styles.summaryText}>
            {canFilter ? t("sms.sendableCount", { count: selectableCount }) : t("sms.count", { count })}
          </Text>
          {capabilities.canSendBulk && selectableCount ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={10}
              onPress={toggleAll}
            >
              <Text style={styles.selectAll}>
                {selected.size ? t("sms.cancelSelection") : t("sms.selectAll")}
              </Text>
            </Pressable>
          ) : null}
        </View>
        {bulkSummary ? (
          <View style={styles.resultSummary}>
            <Ionicons
              name="information-circle-outline"
              size={20}
              color={theme.primary}
            />
            <View style={styles.resultCopy}>
              <Text style={styles.resultTitle}>
                {t("sms.sentSummary", {
                  sent: bulkSummary.sentCount,
                  queued: bulkSummary.queuedCount,
                  skipped: bulkSummary.skippedCount,
                })}
              </Text>
              {issueGroups.slice(0, MAX_ISSUE_LINES).map((group) => (
                <Text
                  key={group.reason}
                  style={styles.resultError}
                  numberOfLines={1}
                >
                  {group.reason} · {group.count}
                </Text>
              ))}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("sms.resultClose")}
              hitSlop={8}
              onPress={() => setBulkSummary(null)}
            >
              <Ionicons name="close" size={20} color={theme.textMuted} />
            </Pressable>
          </View>
        ) : null}
        {recipients.isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.primary} />
          </View>
        ) : recipients.isError ? (
          <EmptyState
            iconName="cloud-offline-outline"
            title={t("sms.listLoadError")}
            description={getLocalizedApiErrorMessage(
              recipients.error,
              "customers.fetchErrorDescription",
              t,
            )}
            action={
              <PrimaryButton
                label={t("customers.retry")}
                onPress={() => void recipients.refetch()}
              />
            }
          />
        ) : (
          <FlatList
            ref={listRef}
            data={rows}
            keyExtractor={keyExtractor}
            renderItem={renderRecipient}
            contentContainerStyle={[
              styles.list,
              !rows.length && styles.emptyList,
              {
                paddingBottom: selected.size
                  ? 92 + insets.bottom
                  : 20 + insets.bottom,
              },
            ]}
            ItemSeparatorComponent={renderSeparator}
            ListEmptyComponent={
              <EmptyState
                iconName="chatbubble-ellipses-outline"
                title={
                  debouncedSearch
                    ? t("sms.searchEmptyTitle")
                    : showsOverdue
                      ? t("reports.overdueEmpty")
                      : t("sms.emptyTitle")
                }
                description={
                  debouncedSearch
                    ? t("sms.searchEmptyDescription")
                    : showsOverdue
                      ? t("reports.overdueEmptyHint")
                      : t("sms.emptyDescription")
                }
              />
            }
            refreshControl={
              <RefreshControl
                refreshing={recipients.isRefetching}
                onRefresh={() => void recipients.refetch()}
                tintColor={theme.primary}
                colors={[theme.primary]}
              />
            }
            keyboardShouldPersistTaps="handled"
            initialNumToRender={12}
            maxToRenderPerBatch={10}
            windowSize={7}
            removeClippedSubviews={Platform.OS === "android"}
          />
        )}
        {capabilities.canSendBulk && selected.size ? (
          <View style={[styles.footer, { paddingBottom: isBottomTabNavigation(navigation) ? 10 : 10 + insets.bottom }]}>
            {/* The words give way, the button never does: a longer language
                wraps the hint instead of pushing the button off the screen. */}
            <View style={styles.footerCopy}>
              <Text style={styles.footerCount} numberOfLines={1}>
                {t("sms.selectedCount", { count: selected.size })}
              </Text>
              <Text style={styles.footerHint} numberOfLines={2}>
                {limitFilled ? t("sms.selectedLimit", { count: selectableCount }) : t("sms.selectedHint")}
              </Text>
            </View>
            <PrimaryButton
              label={t("sms.sendBulk")}
              loading={sendingTarget === "bulk"}
              disabled={sendingTarget !== null}
              onPress={() => void submitBulk()}
              style={styles.footerButton}
            />
          </View>
        ) : null}
        {phoneEditorRecipient ? (
          <SmsRecipientPhoneEditor
            recipient={phoneEditorRecipient}
            onClose={() => setPhoneEditorRecipient(null)}
          />
        ) : null}
        <SubscriptionUpgradeModal
          visible={isUpgradeModalOpen}
          reason={upgradeReason}
          subscription={user?.subscription}
          onClose={() => setIsUpgradeModalOpen(false)}
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function SmsRecipientPhoneEditor({
  recipient,
  onClose,
}: {
  recipient: SmsRecipient;
  onClose: () => void;
}) {
  const { detail, update } = useClientDetail(recipient.id);
  const fallbackCustomer = useMemo<Customer>(
    () => ({
      id: recipient.id,
      fullName: recipient.fullName,
      phone: recipient.phone,
      note: "",
      currentBalance: recipient.currentBalance,
    }),
    [recipient],
  );
  const customer = detail.data ?? fallbackCustomer;

  return (
    <CustomerEditSheet
      customer={customer}
      ready={Boolean(detail.data)}
      dataState={
        detail.isError ? "error" : detail.data ? "ready" : "loading"
      }
      onSave={update.mutateAsync}
      onClose={onClose}
    />
  );
}

function Header({
  title,
  action,
}: {
  title: string;
  onBack?: () => void;
  action?: React.ReactNode;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <View style={styles.header}>
      {/* {onBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.back")}
          onPress={onBack}
          style={styles.headerButton}
        >
          <Ionicons name="arrow-back" size={24} color={theme.text} />
        </Pressable>
      ) : (
        <View style={styles.headerButton} />
      )} */}
      <Text style={styles.title}>{title}</Text>
      {action ?? <View style={styles.headerButton} />}
    </View>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: theme.background },
    flex: { flex: 1 },
    header: {
      minHeight: ms(49),
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: spacing.md,
    },
    headerButton: {
      width: ms(41),
      height: ms(41),
      alignItems: "center",
      justifyContent: "center",
    },
    title: { flex: 1, ...typography.displayMedium, fontSize: ms(28), fontWeight: "800", color: theme.text },
    headerActions: { flexDirection: "row", alignItems: "center", gap: ms(6) },
    // Round and tinted, the same as the lesson button beside it.
    headerIconButton: {
      width: ms(41),
      height: ms(41),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radius.full,
      backgroundColor: theme.primaryLight,
    },
    headerAction: {
      minHeight: ms(42),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(4),
      paddingHorizontal: ms(11),
      borderRadius: radius.md,
      backgroundColor: theme.primaryLight,
    },
    headerActionText: { ...typography.label, color: theme.primary },
    search: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
    quotaBanner: {
      minHeight: ms(38),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(7),
      marginHorizontal: spacing.md,
      marginBottom: spacing.sm,
      paddingHorizontal: ms(10),
      borderRadius: radius.md,
      backgroundColor: theme.primaryLight,
    },
    quotaBannerAction: { borderWidth: 1, borderColor: `${theme.primary}55` },
    // The count and, at zero, the warning. They sit side by side and wrap
    // onto two lines on a narrow phone instead of pushing the button out.
    quotaCopy: {
      flex: 1,
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      columnGap: ms(7),
      paddingVertical: ms(6),
    },
    quotaSourceTap: {
      flex: 1,
      minWidth: 0,
      flexDirection: "row",
      alignItems: "center",
      gap: ms(7),
    },
    quotaText: {
      ...typography.caption,
      color: theme.textSecondary,
      fontWeight: "700",
    },
    quotaSource: { color: theme.textMuted, fontWeight: "600" },
    quotaWarning: {
      ...typography.caption,
      color: theme.dangerColor,
      fontWeight: "800",
    },
    // A small pill, not a full button: the card is a status line first.
    quotaBuy: {
      height: ms(30),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(2),
      paddingLeft: ms(6),
      paddingRight: ms(10),
      borderRadius: radius.full,
      backgroundColor: theme.primaryFill,
    },
    quotaBuyText: {
      ...typography.caption,
      color: "#FFFFFF",
      fontWeight: "800",
    },
    pressed: { opacity: 0.72 },
    tabs: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
    summary: {
      minHeight: ms(16),
      paddingBottom: spacing.sm,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: spacing.md,
    },
    summaryText: {
      ...typography.caption,
      color: theme.textMuted,
      fontWeight: "700",
    },
    selectAll: {
      ...typography.caption,
      color: theme.primary,
      fontWeight: "700",
    },
    resultSummary: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: ms(7),
      marginHorizontal: spacing.md,
      marginBottom: spacing.sm,
      padding: ms(9),
      borderRadius: radius.md,
      backgroundColor: theme.primaryLight,
    },
    resultCopy: { flex: 1, minWidth: 0, gap: ms(2) },
    resultTitle: {
      ...typography.labelSmall,
      color: theme.text,
      fontWeight: "800",
    },
    resultError: { ...typography.caption, color: theme.dangerColor },
    list: { paddingHorizontal: spacing.md, paddingTop: ms(6) },
    separator: { height: spacing.sm },
    emptyList: { flexGrow: 1 },
    center: { flex: 1, alignItems: "center", justifyContent: "center" },
    footer: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      minHeight: ms(47),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(11),
      paddingHorizontal: spacing.md,
      paddingTop: ms(9),
      borderTopWidth: 1,
      borderTopColor: theme.border,
      backgroundColor: theme.surface,
      boxShadow: theme.cardShadow,
    },
    footerCopy: { flex: 1, minWidth: 0 },
    footerCount: { ...typography.label, color: theme.text, fontWeight: "800" },
    footerHint: { ...typography.labelSmall, color: theme.textMuted },
    footerButton: { minHeight: ms(43), minWidth: ms(133), flexShrink: 0 },
  });
