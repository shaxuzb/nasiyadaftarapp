import React, {
  useState,
  useMemo,
  useRef,
  useCallback,
  useEffect,
} from "react";
import {
  View,
  Text,
  FlatList,
  Platform,
  StyleSheet,
  TouchableOpacity,
  Pressable,
  RefreshControl,
  TextInput,
  useWindowDimensions,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetScrollView,
  type BottomSheetBackdropProps,
} from "@gorhom/bottom-sheet";
import { KeyboardController } from "react-native-keyboard-controller";

import { useApp } from "../context/AppContext";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useTheme } from "../hooks/useTheme";
import { useThemeContext } from "../context/ThemeContext";
import { floatingActionElevation } from "../theme/floatingAction";
import { useRegionalProductCapabilities } from "../hooks/useRegionalProductCapabilities";
import { useSheetFrameStyle } from "../hooks/useSheetFrameStyle";
import { useDismissSheetOnAppLock } from "../bottom-sheet/useDismissSheetOnAppLock";
import { SearchBar } from "../components/SearchBar";
import { openQuickMenu } from "../components/quickMenuState";
import { CustomerCard } from "../modules/clients/components/CustomerCard";
import { CustomerCardSkeleton } from "../modules/clients/components/CustomerCardSkeleton";
import { isCustomerBlacklisted } from "../modules/clients/utils/blacklist";
import { VideoLessonButton } from "../modules/video-lessons/components/VideoLessonEntry";
import { EmptyState } from "../components/EmptyState";
import { PrimaryButton } from "../components/PrimaryButton";
import { AppInput } from "../components/AppInput";
import { createBalanceMap } from "../modules/clients/utils/clientCalculations";
import {
  sortCustomerList,
  type CustomerListItem,
} from "../modules/clients/utils/clientList";
import { useClientSearch } from "../modules/clients/hooks/useClientSearch";
import { hapticError, hapticSuccess, hapticTap } from "../utils/haptics";
import { AppTheme, RootStackParamList } from "../types";
import { useBottomSheet, useBottomSheetBackHandler } from "../bottom-sheet";
import { AndroidSheetKeyboardBridge } from "../bottom-sheet/AndroidSheetKeyboardBridge";
import { PhoneNumberInput } from "../modules/phone/components/PhoneNumberInput";
import { useAccountPhoneCountry } from "../modules/phone/hooks/useAccountPhoneCountry";
import {
  emptyPhone,
  isOptionalPhoneValid,
  readPhoneInput,
  toE164,
  type PhoneValue,
} from "../modules/phone/utils/phoneNumber";
import {
  getLocalizedApiErrorMessage,
  useTranslation,
  type TranslateKey,
} from "../i18n";
import { formatDateOnly, formatRelativeDateOnly } from "../i18n/calendarLabels";
import { formatAmountInput, parseAmountInput } from "../utils/amountInput";
import { useMoney } from "../modules/currency/hooks/useMoney";
import { todayDateOnly, type DateOnly } from "../utils/dateOnly";
import { radius, spacing } from "../theme";
import { PendingPaymentBanner } from "../modules/payments/components/PendingPaymentBanner";
import { DueClientsBanner } from "../modules/debt-due/components/DueClientsBanner";
import { StaffBadge } from "../modules/organization/components/StaffBadge";
import { ReadOnlyBanner } from "../modules/organization/components/ReadOnlyBanner";
import { useOrganizationAccess } from "../modules/organization/hooks/useOrganizationAccess";
import { useOrganizationRole } from "../modules/organization/hooks/useOrganizationRole";
import { RenewalReminderBanner } from "../modules/subscription/components/RenewalReminderBanner";
import { useUnreadPushNotificationCount } from "../modules/push/hooks/usePushQueries";
import { useContactPicker } from "../modules/clients/hooks/useContactPicker";
import { SavedDataNotice } from "../modules/offline/components/SavedDataNotice";
import { UnsentRecordsBanner } from "../modules/offline/components/UnsentRecordsBanner";
import { requireInternet } from "../modules/offline/state/connectionNotice";
import { ms } from "../theme/scale";

type Nav = NativeStackNavigationProp<RootStackParamList>;

// Rendered between every row. Building the full themed stylesheet here would
// repeat that work once per gap, and the only value it needs is a fixed height.
const listStyles = StyleSheet.create({
  separator: { height: ms(12) },
});

function ListSeparator() {
  return <View style={listStyles.separator} />;
}

// Keeps the memo on CustomerCard effective: without this wrapper the inline
// onPress closure was rebuilt on every parent render (each keystroke in the
// search field), so every visible card re-rendered with it.
const CustomerRow = React.memo(function CustomerRow({
  item,
  onSelect,
}: {
  item: CustomerListItem;
  onSelect: (item: CustomerListItem) => void;
}) {
  const handlePress = useCallback(() => onSelect(item), [item, onSelect]);

  return (
    <CustomerCard
      customer={item.customer}
      balance={item.balance}
      onPress={handlePress}
    />
  );
});

const SHEET_SPRING = {
  damping: 80,
  stiffness: 500,
  mass: 0.8,
  overshootClamping: true,
  restDisplacementThreshold: 0.01,
  restSpeedThreshold: 2,
};

const EMPTY_BALANCE_MAP = new Map<number, number>();

type BalanceDirection = "debt" | "advance";

const BALANCE_DIRECTIONS: ReadonlyArray<{
  value: BalanceDirection;
  labelKey: TranslateKey;
}> = [
  { value: "debt", labelKey: "customers.balanceDebt" },
  { value: "advance", labelKey: "customers.balanceAdvance" },
];

export function CustomersScreen() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  // A shadow on a light page, a glow on a dark one: see floatingActionElevation.
  const { resolvedScheme } = useThemeContext();
  const fabElevation = useMemo(
    () => floatingActionElevation(theme, resolvedScheme === "dark"),
    [resolvedScheme, theme],
  );
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const navigation = useNavigation<Nav>();
  const { t } = useTranslation();
  const money = useMoney();
  // Cents in the opening balance too, for every currency but the sum.
  const formatBalanceInput = useCallback(
    (value: string) => formatAmountInput(value, money.allowsFraction),
    [money.allowsFraction],
  );
  const {
    customers,
    transactions,
    addCustomer,
    refreshCustomers,
    isLoadingCustomers,
    dataError,
  } = useApp();
  const { user } = useAuth();
  const regionalCapabilities = useRegionalProductCapabilities();
  const { showToast } = useToast();
  const pickContact = useContactPicker();
  const { openSheet } = useBottomSheet();
  const unreadNotifications = useUnreadPushNotificationCount({
    poll: useIsFocused(),
  });
  const unreadNotificationCount = unreadNotifications.data ?? 0;
  const isAdministrator = user?.role === "Administrator" && user?.roleId === 2;
  const isPremium =
    user?.subscription?.planCode?.trim().toUpperCase() === "PREMIUM";
  const { isStaff, isOwner } = useOrganizationRole();
  const { readOnly } = useOrganizationAccess();
  // Staff work under the owner's plan and buy nothing here.
  const showProBadge =
    regionalCapabilities.subscriptionVisible && !isAdministrator && !isPremium && !isStaff;
  const bottomSheetRef = useRef<BottomSheetModal>(null);
  const sheetFrame = useSheetFrameStyle();
  // Must not stay open on top of the PIN screen, and must not be "closed"
  // while it is not open: see useDismissSheetOnAppLock.
  const addCustomerSheet = useDismissSheetOnAppLock(bottomSheetRef);
  const phoneInputRef = useRef<TextInput>(null);
  const [isAddCustomerSheetOpen, setIsAddCustomerSheetOpen] = useState(false);

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [fullName, setFullName] = useState("");
  // Every new customer starts on the account's own country.
  const accountCountry = useAccountPhoneCountry();
  const [phone, setPhone] = useState<PhoneValue>(() => emptyPhone(accountCountry));
  const [isCreatingCustomer, setIsCreatingCustomer] = useState(false);
  const creatingCustomerRef = useRef(false);
  const [errors, setErrors] = useState<{ phone?: string }>({});
  const [balanceDirection, setBalanceDirection] =
    useState<BalanceDirection>("debt");
  // null stands for "today", resolved when read. A concrete default would go
  // stale on a screen that stays mounted overnight.
  const [balanceDate, setBalanceDate] = useState<DateOnly | null>(null);
  const [balanceInputKey, setBalanceInputKey] = useState(0);
  // Nothing on screen depends on the amount while it is being typed, so it lives
  // in a ref: as state it would re-render this whole screen, list included, on
  // every keystroke. It is read once, on submit.
  const balanceAmountRef = useRef("");

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 350);

    return () => clearTimeout(timer);
  }, [query]);

  const handleSearchChange = useCallback((value: string) => {
    setQuery(value);
    if (!value.trim()) {
      setDebouncedQuery("");
    }
  }, []);

  const handleAddPhoneChange = useCallback((value: PhoneValue) => {
    setPhone(value);
    setErrors((current) =>
      current.phone ? { ...current, phone: undefined } : current,
    );
  }, []);
  const handleAddPhoneSubmit = useCallback(() => {
    void KeyboardController.dismiss();
  }, []);

  const handleBalanceAmountChange = useCallback((value: string) => {
    balanceAmountRef.current = value;
  }, []);

  const openBalanceDatePicker = useCallback(() => {
    // Opens on top of the add-customer sheet, which stays in place underneath
    // (the calendar is registered with stackBehavior "push").
    openSheet("datePicker", {
      value: balanceDate ?? todayDateOnly(),
      title: t("customers.initialBalanceDate"),
      onSelect: setBalanceDate,
    });
  }, [balanceDate, openSheet, t]);

  const scope = user?.organizationId ?? user?.id ?? "anonymous";
  const isSearchActive = debouncedQuery.length > 0;
  const {
    result: searchResult,
    isLoading: isSearchLoading,
    error: searchError,
    refetch: refetchSearch,
  } = useClientSearch(scope, Boolean(user), debouncedQuery);

  const sourceCustomers = isSearchActive ? searchResult.customers : customers;
  const requiresCalculatedBalances = useMemo(
    () => sourceCustomers.some((customer) => customer.currentBalance == null),
    [sourceCustomers],
  );

  const balanceMap = useMemo(
    () =>
      requiresCalculatedBalances
        ? createBalanceMap(transactions)
        : EMPTY_BALANCE_MAP,
    [requiresCalculatedBalances, transactions],
  );

  // Every customer the list has, always. The list is never narrowed by a
  // setting the user could leave switched on and forget: a customer added a
  // moment ago has to be there to see.
  const listData = useMemo(() => {
    return sortCustomerList(
      sourceCustomers.map((customer) => ({
        customer,
        balance: customer.currentBalance ?? balanceMap.get(customer.id) ?? 0,
      })),
    );
  }, [balanceMap, sourceCustomers]);

  const customerCountLabel = useMemo(
    () =>
      debouncedQuery
        ? t("customers.countResults", {
            count: isSearchActive ? searchResult.count : customers.length,
          })
        : t("customers.countCustomers", { count: listData.length }),
    [
      customers.length,
      debouncedQuery,
      isSearchActive,
      listData.length,
      searchResult.count,
      t,
    ],
  );

  const listError = isSearchActive ? searchError : dataError;
  const isListLoading = isSearchActive ? isSearchLoading : isLoadingCustomers;

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        opacity={0.35}
      />
    ),
    [],
  );

  function openAddCustomerSheet() {
    hapticTap();
    setIsAddCustomerSheetOpen(true);
    addCustomerSheet.present();
  }

  function closeAddCustomerSheet() {
    setIsAddCustomerSheetOpen(false);
    void KeyboardController.dismiss();
    addCustomerSheet.dismiss();
  }

  useBottomSheetBackHandler(isAddCustomerSheetOpen, closeAddCustomerSheet);

  function resetCustomerForm() {
    setFullName("");
    setPhone(emptyPhone(accountCountry));
    setBalanceDirection("debt");
    setBalanceDate(null);
    balanceAmountRef.current = "";
    setBalanceInputKey((key) => key + 1);
    setErrors({});
    setIsCreatingCustomer(false);
  }

  function validateForm(): boolean {
    const e: { phone?: string } = {};

    if (!isOptionalPhoneValid(phone)) e.phone = t("customers.phoneInvalid");

    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function handleCreateCustomer() {
    // The state flag is one render behind: several taps in a row all read it
    // as false and each sent its own POST, which the server answered with 409.
    // The ref is set the instant the first tap is handled.
    if (creatingCustomerRef.current) return;
    if (!validateForm()) {
      hapticError();
      showToast(t("customers.formCheck"), "error");
      return;
    }
    // No internet on the phone: nothing is written (offline mode is only for
    // the server being down). Connected again, "Qayta tekshirish" saves it.
    if (!requireInternet(() => void handleCreateCustomer())) return;

    void KeyboardController.dismiss();

    creatingCustomerRef.current = true;
    try {
      setIsCreatingCustomer(true);
      const balanceAmount = parseAmountInput(balanceAmountRef.current);
      const created = await addCustomer({
        fullName: fullName.trim().replace(/\s+/g, " "),
        phone: toE164(phone),
        note: "",
        // An empty or zero amount sends neither field, and no date either: a
        // date with no balance behind it means nothing to the backend.
        ...(balanceAmount === null
          ? {}
          : {
              initialBalance:
                balanceDirection === "debt" ? balanceAmount : -balanceAmount,
              initialBalanceDate: balanceDate ?? todayDateOnly(),
            }),
      });

      resetCustomerForm();
      closeAddCustomerSheet();
      hapticSuccess();
      showToast(
        created.pendingSync ? t("offline.queuedCustomer") : t("customers.added"),
        "success",
      );
    } catch (error) {
      hapticError();
      showToast(
        getLocalizedApiErrorMessage(error, "customers.addError", t),
        "error",
      );
    } finally {
      creatingCustomerRef.current = false;
      setIsCreatingCustomer(false);
    }
  }

  async function handlePickFromContacts() {
    phoneInputRef.current?.blur();
    const contact = await pickContact();
    if (!contact) return;
    // What the contact has fills its field; what it lacks leaves the field
    // as the user typed it.
    if (contact.fullName) setFullName(contact.fullName);
    // A number saved with its "+" brings its own country.
    if (contact.phone) setPhone(readPhoneInput(contact.phone, phone.country));
    setErrors({});
    showToast(t("customers.contactsFilled"), "success");
  }

  function handleCustomerSheetDismiss() {
    addCustomerSheet.handleDismissed();
    setIsAddCustomerSheetOpen(false);
    void KeyboardController.dismiss();
    resetCustomerForm();
  }

  type ListItem = (typeof listData)[0];

  const keyExtractor = useCallback(
    (item: ListItem) => String(item.customer.id),
    [],
  );

  const handleSelectCustomer = useCallback(
    (item: ListItem) => {
      hapticTap();
      // "Faqat ko'rish": nothing to write, so the tap opens the customer to look at.
      if (readOnly) {
        navigation.navigate("CustomerDetail", { customerId: item.customer.id });
        return;
      }
      openSheet("transaction", {
        customerId: item.customer.id,
        type: "debt",
        customerName: item.customer.fullName,
        customerPhone: item.customer.phone,
        isBlacklisted: isCustomerBlacklisted(item.customer),
        currentBalance: item.balance,
        onOpenProfile: () =>
          navigation.navigate("CustomerDetail", {
            customerId: item.customer.id,
          }),
      });
    },
    [navigation, openSheet, readOnly],
  );

  const renderItem = useCallback(
    ({ item }: { item: ListItem }) => (
      <CustomerRow item={item} onSelect={handleSelectCustomer} />
    ),
    [handleSelectCustomer],
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.mainKeyboardWrap}>
        <View style={styles.header}>
          <View style={styles.headerTop}>
            <View style={styles.headerLead}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={t("quickMenu.open")}
                onPress={openQuickMenu}
                activeOpacity={0.82}
                style={styles.quickMenuBtn}
              >
                <Ionicons name="menu" size={22} color={theme.text} />
              </TouchableOpacity>
              {/* Where the title was: the way to PRO, until it is bought. */}
              {showProBadge ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={t("subscription.openPlans")}
                  onPress={() => navigation.navigate("Subscription")}
                  activeOpacity={0.82}
                  style={styles.proButton}
                >
                  <Ionicons
                    name="diamond-outline"
                    size={16}
                    color={theme.primary}
                  />
                  <Text style={styles.proButtonText}>PRO</Text>
                </TouchableOpacity>
              ) : null}
              <StaffBadge />
            </View>
            <View style={styles.headerActions}>
              <VideoLessonButton
                code="customers"
                style={styles.videoLessonBtn}
              />
              {/* "Tarix": deleted customers, purchases, the shop's changes.
                  The owner's only, like the screen itself. */}
              {isOwner ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={t("history.title")}
                  accessibilityHint={t("history.rowDescription")}
                  onPress={() => navigation.navigate("History")}
                  activeOpacity={0.82}
                  style={styles.notificationBtn}
                >
                  <Ionicons name="time-outline" size={22} color={theme.text} />
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={t("notifications.unreadA11y", {
                  count: unreadNotificationCount,
                })}
                onPress={() => navigation.navigate("Notifications")}
                activeOpacity={0.82}
                style={styles.notificationBtn}
              >
                <Ionicons
                  name="notifications-outline"
                  size={22}
                  color={theme.text}
                />
                {unreadNotificationCount > 0 ? (
                  <View style={styles.notificationBadge}>
                    <Text style={styles.notificationBadgeText}>
                      {unreadNotificationCount > 99
                        ? "99+"
                        : unreadNotificationCount}
                    </Text>
                  </View>
                ) : null}
              </TouchableOpacity>
            </View>
          </View>
          <View style={styles.searchWrap}>
            <SearchBar
              value={query}
              onChangeText={handleSearchChange}
              placeholder={t("customers.searchPlaceholder")}
            />
          </View>
          <View style={styles.searchMeta}>
            <Text style={styles.customerCount}>{customerCountLabel}</Text>
            {/* Offline: a small chip beside the count, not a row of its own. */}
            <SavedDataNotice style={styles.offlineChip} />
          </View>
        </View>

        {/* Writes the phone still holds: never out of sight until the server has them. */}
        <UnsentRecordsBanner />
        <ReadOnlyBanner />
        <RenewalReminderBanner />
        <PendingPaymentBanner />
        <DueClientsBanner />

        <FlatList
          data={isListLoading && listData.length === 0 ? [] : listData}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          ItemSeparatorComponent={ListSeparator}
          contentContainerStyle={styles.list}
          contentInsetAdjustmentBehavior="automatic"
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={10}
          maxToRenderPerBatch={8}
          windowSize={5}
          // Android only. On iOS a list hidden while its tab is frozen (or under
          // the PIN screen) clips every row as off-screen and never puts them
          // back: "83 ta mijoz" over an empty page until the app is reopened.
          removeClippedSubviews={Platform.OS === "android"}
          scrollIndicatorInsets={{ top: 2 }}
          ListEmptyComponent={
            listError && listData.length === 0 ? (
              <EmptyState
                iconName="cloud-offline-outline"
                title={t("customers.fetchErrorTitle")}
                description={getLocalizedApiErrorMessage(
                  listError,
                  "customers.fetchErrorDescription",
                  t,
                )}
                action={
                  <PrimaryButton
                    label={t("customers.retry")}
                    onPress={() => {
                      const refresh = isSearchActive
                        ? refetchSearch
                        : refreshCustomers;
                      void refresh().catch((error) =>
                        showToast(
                          getLocalizedApiErrorMessage(
                            error,
                            "customers.retryLoadError",
                            t,
                          ),
                          "error",
                        ),
                      );
                    }}
                  />
                }
              />
            ) : isListLoading && listData.length === 0 ? (
              <>
                <CustomerCardSkeleton />
                <CustomerCardSkeleton />
                <CustomerCardSkeleton />
              </>
            ) : (
              <EmptyState
                iconName="people-outline"
                title={
                  isSearchActive
                    ? t("customers.emptySearchTitle")
                    : t("customers.emptyTitle")
                }
                description={
                  isSearchActive
                    ? t("customers.emptySearchDescription", {
                        query: debouncedQuery,
                      })
                    : t("customers.emptyDescription")
                }
                action={
                  !isSearchActive && !readOnly ? (
                    <PrimaryButton
                      label={t("customers.addAction")}
                      onPress={openAddCustomerSheet}
                    />
                  ) : undefined
                }
              />
            )
          }
          refreshControl={
            <RefreshControl
              refreshing={isListLoading}
              onRefresh={() => {
                const refresh = isSearchActive
                  ? refetchSearch
                  : refreshCustomers;
                void refresh().catch((error) =>
                  showToast(
                    getLocalizedApiErrorMessage(
                      error,
                      "customers.retryLoadError",
                      t,
                    ),
                    "error",
                  ),
                );
              }}
              tintColor={theme.primary}
            />
          }
        />
        {/* Adding a customer, where the thumb already is, as adding a debt is
            on the customer's page. Inside the screen's column, so on a tablet
            it sits by the list rather than at the far edge of the window. */}
        {readOnly ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("customers.addCustomer")}
          onPress={openAddCustomerSheet}
          hitSlop={6}
          style={({ pressed }) => [styles.addFab, fabElevation, pressed && styles.addFabPressed]}
        >
          {/* A person with a plus beside them: "add a customer". Nudged right,
              so the person, not the whole glyph, sits in the middle. */}
          <Ionicons name="person-add" size={30} color="#FFFFFF" style={styles.addFabIcon} />
        </Pressable>
        )}
      </View>
      <BottomSheetModal
        ref={bottomSheetRef}
        // A centred column on a tablet, like the screen behind it.
        style={sheetFrame}
        index={0}
        enableDynamicSizing
        maxDynamicContentSize={Math.max(1, windowHeight - insets.top - 24)}
        keyboardBehavior="interactive"
        keyboardBlurBehavior="restore"
        android_keyboardInputMode="adjustPan"
        enableBlurKeyboardOnGesture
        enableContentPanningGesture={false}
        topInset={insets.top}
        backdropComponent={renderBackdrop}
        enablePanDownToClose
        enableOverDrag={false}
        animationConfigs={SHEET_SPRING}
        onChange={(index) => setIsAddCustomerSheetOpen(index >= 0)}
        onDismiss={handleCustomerSheetDismiss}
        backgroundStyle={styles.sheetBackground}
        handleIndicatorStyle={styles.sheetHandle}
      >
        <BottomSheetScrollView
          contentContainerStyle={[
            styles.sheetContent,
            { paddingBottom: Math.max(insets.bottom, 0) },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          <AndroidSheetKeyboardBridge />
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{t("customers.sheetTitle")}</Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={t("customers.close")}
              activeOpacity={0.72}
              onPress={closeAddCustomerSheet}
              style={styles.sheetCloseButton}
            >
              <Ionicons name="close" size={22} color={theme.textSecondary} />
            </TouchableOpacity>
          </View>

          <View style={styles.sheetFields}>
            <AppInput
              variant="sheet"
              compact
              label={t("customers.name")}
              value={fullName}
              onChangeText={setFullName}
              placeholder={t("customers.namePlaceholder")}
              editable={!isCreatingCustomer}
              autoCapitalize="words"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => phoneInputRef.current?.focus()}
            />
            <PhoneNumberInput
              variant="sheet"
              compact
              inputRef={phoneInputRef}
              label={t("customers.phoneOptional")}
              value={phone}
              onChange={handleAddPhoneChange}
              editable={!isCreatingCustomer}
              returnKeyType="none"
              onSubmitEditing={handleAddPhoneSubmit}
              error={errors.phone}
              trailingAccessory={
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={t("customers.contactPicker")}
                  accessibilityHint={t("customers.contactPickerHint")}
                  disabled={isCreatingCustomer}
                  activeOpacity={0.7}
                  onPress={handlePickFromContacts}
                  style={styles.contactPickerButton}
                >
                  <Ionicons
                    name="people-outline"
                    size={23}
                    color={theme.primary}
                  />
                </TouchableOpacity>
              }
            />

            <View>
              <View style={styles.balanceLabelRow}>
                <Text style={styles.balanceLabel} numberOfLines={1}>
                  {t("customers.initialBalanceLabel")}
                </Text>
                <View
                  accessibilityRole="radiogroup"
                  accessibilityLabel={t("customers.balanceDirection")}
                  style={styles.directionToggle}
                >
                  {BALANCE_DIRECTIONS.map((option) => {
                    const selected = option.value === balanceDirection;
                    const isDebt = option.value === "debt";
                    return (
                      <Pressable
                        key={option.value}
                        accessibilityRole="radio"
                        accessibilityState={{
                          selected,
                          disabled: isCreatingCustomer,
                        }}
                        disabled={isCreatingCustomer}
                        onPress={() => setBalanceDirection(option.value)}
                        style={[
                          styles.directionOption,
                          selected && {
                            backgroundColor: isDebt
                              ? theme.debtBg
                              : theme.paymentBg,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.directionText,
                            selected && {
                              color: isDebt
                                ? theme.debtColor
                                : theme.paymentColor,
                            },
                          ]}
                        >
                          {t(option.labelKey)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
              <AppInput
                variant="sheet"
                compact
                inputResetKey={balanceInputKey}
                uncontrolled
                defaultValue=""
                transformText={formatBalanceInput}
                onChangeText={handleBalanceAmountChange}
                // "0 so‘m", "0 $": which currency the amount is in.
                placeholder={`${t("customers.initialBalancePlaceholder")} ${money.label}`}
                editable={!isCreatingCustomer}
                keyboardType={money.allowsFraction ? "decimal-pad" : "number-pad"}
                returnKeyType="none"
                onSubmitEditing={handleAddPhoneSubmit}
                trailingAccessory={
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("customers.initialBalanceDateA11y", {
                      date: formatDateOnly(balanceDate ?? todayDateOnly(), t),
                    })}
                    disabled={isCreatingCustomer}
                    hitSlop={6}
                    onPress={openBalanceDatePicker}
                    style={({ pressed }) => [
                      styles.dateChip,
                      pressed && styles.dateChipPressed,
                    ]}
                  >
                    <Ionicons
                      name="calendar-outline"
                      size={15}
                      color={theme.primary}
                    />
                    <Text style={styles.dateChipText} numberOfLines={1}>
                      {formatRelativeDateOnly(
                        balanceDate ?? todayDateOnly(),
                        todayDateOnly(),
                        t,
                      )}
                    </Text>
                    <Ionicons
                      name="chevron-down"
                      size={13}
                      color={theme.primary}
                    />
                  </Pressable>
                }
              />
            </View>
          </View>

          <PrimaryButton
            label={t("customers.addAction")}
            onPress={handleCreateCustomer}
            loading={isCreatingCustomer}
            disabled={!isOptionalPhoneValid(phone)}
            style={styles.sheetSaveButton}
          />
        </BottomSheetScrollView>
      </BottomSheetModal>
    </SafeAreaView>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: theme.background,
    },
    mainKeyboardWrap: { flex: 1 },
    header: {
      paddingHorizontal: ms(14),
      paddingTop: ms(11),
      paddingBottom: ms(5),
      gap: ms(14),
    },
    headerTop: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: ms(14),
    },
    headerActions: {
      flexDirection: "row",
      alignItems: "center",
      gap: ms(7),
    },
    proButton: {
      minWidth: ms(60),
      height: ms(34),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: ms(4),
      paddingHorizontal: ms(8),
      borderRadius: ms(12),
      borderWidth: 1,
      borderColor: `${theme.primary}55`,
      backgroundColor: theme.primaryLight,
    },
    proButtonText: {
      color: theme.primary,
      fontSize: ms(12),
      lineHeight: ms(16),
      fontWeight: "900",
      letterSpacing: 0.4,
    },
    // The quick menu: organization, language, currency. Same size as the bell.
    quickMenuBtn: {
      width: ms(41),
      height: ms(41),
      borderRadius: ms(22),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.border,
    },
    headerLead: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: ms(9),
    },
    addFab: {
      position: "absolute",
      right: 16,
      bottom: 16,
      width: ms(58),
      height: ms(58),
      borderRadius: ms(31),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.primaryFill,
      zIndex: 10,
    },
    addFabIcon: { marginLeft: ms(3) },
    addFabPressed: { opacity: 0.85, transform: [{ scale: 0.96 }] },
    // Same size as the bell beside it.
    videoLessonBtn: { width: ms(41), height: ms(41) },
    notificationBtn: {
      width: ms(41),
      height: ms(41),
      borderRadius: ms(22),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.border,
    },
    notificationBadge: {
      position: "absolute",
      top: -3,
      right: -3,
      minWidth: ms(18),
      height: ms(18),
      paddingHorizontal: ms(4),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(9),
      backgroundColor: theme.dangerFill,
      borderWidth: 2,
      borderColor: theme.background,
    },
    notificationBadgeText: {
      color: "#FFFFFF",
      fontSize: ms(9),
      lineHeight: ms(11),
      fontWeight: "800",
    },
    searchWrap: {},
    searchMeta: {
      minHeight: ms(30),
      flexDirection: "row",
      alignItems: "center",
      marginTop: -ms(7),
    },
    offlineChip: { alignSelf: "center", flexShrink: 1, marginLeft: ms(7) },
    customerCount: {
      flex: 1,
      color: theme.textMuted,
      fontSize: ms(12),
      lineHeight: ms(17),
      fontWeight: "600",
    },
    list: {
      paddingHorizontal: ms(14),
      paddingTop: ms(5),
      // The add button's height and margins, so the last card is not under it.
      paddingBottom: ms(84),
      flexGrow: 1,
    },
    sheetBackground: {
      backgroundColor: theme.surface,
      borderRadius: ms(26),
      borderCurve: "continuous",
    },
    sheetHandle: {
      width: ms(39),
      height: 4,
      borderRadius: 2,
      backgroundColor: theme.textMuted,
    },
    sheetContent: {
      paddingHorizontal: ms(14),
      paddingTop: 0,
      gap: ms(16),
      backgroundColor: theme.surface,
    },
    sheetHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: ms(10),
    },
    sheetTitle: {
      flex: 1,
      color: theme.text,
      fontSize: ms(19),
      lineHeight: ms(25),
      fontWeight: "800",
      letterSpacing: -0.3,
    },
    sheetCloseButton: {
      width: ms(41),
      height: ms(41),
      marginRight: -ms(7),
      alignItems: "center",
      justifyContent: "center",
    },
    contactPickerButton: {
      width: ms(41),
      height: ms(41),
      marginRight: -ms(7),
      alignItems: "center",
      justifyContent: "center",
    },
    sheetFields: {
      gap: ms(14),
    },
    balanceLabelRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.sm,
      marginBottom: spacing.xs,
    },
    // Matches AppInput's sheet label, which this row replaces so the toggle can
    // share its line instead of adding one of its own.
    balanceLabel: {
      flexShrink: 1,
      fontSize: ms(13),
      lineHeight: ms(18),
      fontWeight: "700",
      letterSpacing: 0.2,
      color: theme.textSecondary,
    },
    directionToggle: {
      flexDirection: "row",
      padding: ms(2),
      borderRadius: radius.full,
      backgroundColor: theme.inputBackground,
    },
    directionOption: {
      minHeight: ms(26),
      justifyContent: "center",
      paddingHorizontal: ms(11),
      borderRadius: radius.full,
    },
    directionText: {
      fontSize: ms(12),
      fontWeight: "700",
      color: theme.textSecondary,
    },
    dateChip: {
      maxWidth: 150,
      minHeight: ms(32),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(4),
      marginRight: -ms(6),
      paddingHorizontal: ms(9),
      borderRadius: radius.full,
      backgroundColor: theme.primaryLight,
    },
    dateChipPressed: { opacity: 0.72 },
    dateChipText: {
      flexShrink: 1,
      fontSize: ms(12),
      fontWeight: "700",
      color: theme.primary,
    },
    sheetSaveButton: {
      minHeight: ms(45),
      borderRadius: ms(13),
      backgroundColor: theme.primaryFill,
      boxShadow: theme.cardShadow,
    },
  });
