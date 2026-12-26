import { VideoLessonButton } from "../modules/video-lessons/components/VideoLessonEntry";
import { normalizeOrganizationRole } from "../modules/organization/utils/organizationRole";
import { getOrganizationNameError } from "../modules/organization/utils/organizationNameError";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  BackHandler,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { BottomSheetBackdrop, BottomSheetModal } from "@gorhom/bottom-sheet";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import { useAuth } from "../context/AuthContext";
import { useTheme } from "../hooks/useTheme";
import type { AppTheme } from "../types";
import { useToast } from "../context/ToastContext";
import { PrimaryButton } from "../components/PrimaryButton";
import { useOrganizationOffer } from "../modules/offer/hooks/useOffer";
import { OrganizationCreateSheetContent } from "../modules/organization/components/OrganizationCreateSheetContent";
import { OrganizationRequest } from "../modules/organization/types";
import {
  canCreateOrganization,
  getOrganizationLimitLabel,
} from "../modules/subscription/utils/entitlements";
import { SubscriptionUpgradeModal } from "../modules/subscription/components/SubscriptionUpgradeModal";
import { useRegionalProductCapabilities } from "../hooks/useRegionalProductCapabilities";
import { useBottomSheetBackHandler } from "../bottom-sheet";
import { getLocalizedApiErrorMessage, useTranslation } from "../i18n";
import { useSheetFrameStyle } from "../hooks/useSheetFrameStyle";
import { useDismissSheetOnAppLock } from "../bottom-sheet/useDismissSheetOnAppLock";
import { ms } from "../theme/scale";

const SHEET_SPRING = {
  damping: 80,
  stiffness: 500,
  mass: 0.8,
  overshootClamping: true,
  restDisplacementThreshold: 0.01,
  restSpeedThreshold: 2,
};

export function OrganizationSelectScreen() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const regionalCapabilities = useRegionalProductCapabilities();
  const { showToast } = useToast();
  const {
    user,
    organizations,
    selectOrganization,
    createOrganizationForCurrentUser,
    refreshOrganizations,
    logout,
    cancelOrganizationSelection,
  } = useAuth();
  const [selectingId, setSelectingId] = useState<number | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const createSheetRef = useRef<BottomSheetModal>(null);
  const sheetFrame = useSheetFrameStyle();
  // Must not stay open on top of the PIN screen, and must not be "closed"
  // while it is not open: see useDismissSheetOnAppLock.
  const createSheet = useDismissSheetOnAppLock(createSheetRef);
  const createSnapPoints = useMemo(() => ["68%", "100%"], []);
  const [isCreateSheetOpen, setIsCreateSheetOpen] = useState(false);
  // Asked only once the form is open: most visits to this screen are to pick
  // an organization, not to create one.
  const organizationOffer = useOrganizationOffer({
    checkAccepted: true,
    enabled: isCreateSheetOpen,
  });
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  // Shops the user owns, and shops they work in as staff. Only their own
  // count against their own plan's limit; the others are always open to them.
  const ownOrganizations = organizations.filter(
    (organization) => normalizeOrganizationRole(organization.role) !== "staff",
  );
  const staffOrganizations = organizations.filter(
    (organization) => normalizeOrganizationRole(organization.role) === "staff",
  );
  const ownPlan = user?.ownSubscription ?? user?.subscription;
  const canCreate = canCreateOrganization(ownPlan, ownOrganizations.length);
  const organizationLimitLabel = getOrganizationLimitLabel(
    ownPlan,
    ownOrganizations.length,
  );

  const handleCreateOrganization = useCallback(
    async (payload: OrganizationRequest) => {
      try {
        // Created in so'm (the server's default); its currency is chosen right after.
        await createOrganizationForCurrentUser(payload);
        showToast(t("organization.createSuccess"), "success");
      } catch (error) {
        // A refused name is shown under the name field instead.
        if (!getOrganizationNameError(error)) {
          showToast(
            getLocalizedApiErrorMessage(error, "organization.createError", t),
            "error",
          );
        }
        throw error;
      }
    },
    [createOrganizationForCurrentUser, showToast, t],
  );

  const closeCreateSheet = useCallback(() => {
    setIsCreateSheetOpen(false);
    Keyboard.dismiss();
    createSheet.dismiss();
  }, [createSheet]);

  const handleBack = useCallback(() => {
    Keyboard.dismiss();

    if (isCreateSheetOpen) {
      closeCreateSheet();
      return;
    }

    void cancelOrganizationSelection();
  }, [cancelOrganizationSelection, closeCreateSheet, isCreateSheetOpen]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (isCreateSheetOpen) return false;
        handleBack();
        return true;
      },
    );

    return () => subscription.remove();
  }, [handleBack, isCreateSheetOpen]);

  useBottomSheetBackHandler(isCreateSheetOpen, closeCreateSheet);

  const renderBackdrop = useCallback(
    (props: React.ComponentProps<typeof BottomSheetBackdrop>) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        opacity={0.35}
      />
    ),
    [],
  );

  async function handleSelect(organizationId: number) {
    if (selectingId !== null) return;

    setSelectingId(organizationId);
    try {
      await selectOrganization(organizationId);
    } catch (error) {
      showToast(
        getLocalizedApiErrorMessage(error, "organization.selectError", t),
        "error",
      );
    } finally {
      setSelectingId(null);
    }
  }

  async function handleRefresh() {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await refreshOrganizations();
    } catch (error) {
      showToast(
        getLocalizedApiErrorMessage(error, "organization.refreshError", t),
        "error",
      );
    } finally {
      setIsRefreshing(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("organization.back")}
          hitSlop={8}
          onPress={handleBack}
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.rowPressed,
          ]}
        >
          <Ionicons name="chevron-back" size={24} color={theme.text} />
          <Text style={styles.backButtonText}>{t("organization.back")}</Text>
        </Pressable>
      </View>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <View style={styles.header}>
          <View style={styles.headerIcon}>
            <Ionicons name="business-outline" size={27} color={theme.primary} />
          </View>
          <VideoLessonButton code="organizations" />
          <Text style={styles.title}>{t("organization.selectTitle")}</Text>
          <Text style={styles.description}>
            {t("organization.selectDescription")}
          </Text>
        </View>

        {/* With no shop as staff the list reads as before: one card, no headings. */}
        {staffOrganizations.length > 0 ? (
          <Text style={styles.sectionTitle}>{t("staff.sectionOwn")}</Text>
        ) : null}
        {ownOrganizations.length > 0 ? (
          <View style={styles.listCard}>
            {ownOrganizations.map((organization, index) => (
              <OrganizationRow
                key={organization.id}
                name={organization.name}
                readOnly={organization.isReadOnly === true}
                ownerLine={null}
                isLast={index === ownOrganizations.length - 1}
                isSelecting={selectingId === organization.id}
                disabled={selectingId !== null}
                onPress={() => void handleSelect(organization.id)}
                styles={styles}
                theme={theme}
              />
            ))}
          </View>
        ) : null}
        {staffOrganizations.length > 0 ? (
          <>
            <Text style={styles.sectionTitle}>{t("staff.sectionStaff")}</Text>
            <View style={styles.listCard}>
              {staffOrganizations.map((organization, index) => (
                <OrganizationRow
                  key={organization.id}
                  name={organization.name}
                  readOnly={organization.isReadOnly === true}
                  ownerLine={
                    organization.ownerName
                      ? t("staff.ownerLine", { owner: organization.ownerName })
                      : null
                  }
                  isLast={index === staffOrganizations.length - 1}
                  isSelecting={selectingId === organization.id}
                  disabled={selectingId !== null}
                  onPress={() => void handleSelect(organization.id)}
                  styles={styles}
                  theme={theme}
                />
              ))}
            </View>
          </>
        ) : null}

        {canCreate ? (
          <PrimaryButton
            label={t("organization.create")}
            onPress={() => {
              setIsCreateSheetOpen(true);
              createSheet.present();
            }}
            variant="outline"
          />
        ) : regionalCapabilities.upgradePromptsVisible ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("subscription.upgrade.viewPlans")}
            onPress={() => setIsUpgradeModalOpen(true)}
            style={({ pressed }) => [
              styles.upgradeButton,
              pressed && styles.rowPressed,
            ]}
          >
            <View style={styles.upgradeButtonIcon}>
              <Ionicons
                name="lock-closed-outline"
                size={18}
                color={theme.primary}
              />
            </View>
            <View style={styles.upgradeButtonCopy}>
              <Text style={styles.upgradeButtonTitle}>
                {t("organization.limitTitle")}
              </Text>
              <Text style={styles.upgradeButtonSubtitle}>
                {t("organization.limitDescription")}
              </Text>
            </View>
            <Text style={styles.proBadge}>{t("subscription.premiumPlan")}</Text>
          </Pressable>
        ) : null}
        <Text style={styles.limitHint}>
          {t("organization.limitHint", { limit: organizationLimitLabel })}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("organization.refresh")}
          onPress={() => {
            void handleRefresh();
          }}
          style={({ pressed }) => [
            styles.refreshButton,
            pressed && styles.rowPressed,
          ]}
        >
          {isRefreshing ? (
            <ActivityIndicator size="small" color={theme.textSecondary} />
          ) : (
            <Ionicons
              name="refresh-outline"
              size={18}
              color={theme.textSecondary}
            />
          )}
          <Text style={styles.refreshText}>{t("organization.refresh")}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("organization.logout")}
          onPress={() => {
            void logout();
          }}
          style={({ pressed }) => [
            styles.logoutButton,
            pressed && styles.rowPressed,
          ]}
        >
          <Text style={styles.logoutText}>{t("organization.logout")}</Text>
        </Pressable>
      </ScrollView>
      <BottomSheetModal
        ref={createSheetRef}
        // A centred column on a tablet, like the screen behind it.
        style={sheetFrame}
        index={0}
        snapPoints={createSnapPoints}
        enableDynamicSizing={false}
        enablePanDownToClose
        enableOverDrag={false}
        keyboardBehavior="interactive"
        keyboardBlurBehavior="restore"
        android_keyboardInputMode="adjustPan"
        enableBlurKeyboardOnGesture
        topInset={insets.top}
        backdropComponent={renderBackdrop}
        animationConfigs={SHEET_SPRING}
        onChange={(index) => setIsCreateSheetOpen(index >= 0)}
        onDismiss={() => {
          createSheet.handleDismissed();
          setIsCreateSheetOpen(false);
          Keyboard.dismiss();
        }}
        backgroundStyle={{ backgroundColor: theme.surface }}
        handleIndicatorStyle={{ backgroundColor: theme.textMuted }}
      >
        <OrganizationCreateSheetContent
          closeSheet={closeCreateSheet}
          onSubmit={handleCreateOrganization}
          offerConsent={organizationOffer.consent}
          offerLoading={organizationOffer.isLoading}
        />
      </BottomSheetModal>
      {regionalCapabilities.upgradePromptsVisible ? (
        <SubscriptionUpgradeModal
          visible={isUpgradeModalOpen}
          reason="organization-limit"
          subscription={user?.subscription}
          onClose={() => setIsUpgradeModalOpen(false)}
        />
      ) : null}
    </SafeAreaView>
  );
}

function OrganizationRow({
  name,
  ownerLine,
  readOnly,
  isLast,
  isSelecting,
  disabled,
  onPress,
  styles,
  theme,
}: {
  name: string;
  /** "Egasi: Ali Valiyev" for a shop the user works in as staff. */
  ownerLine: string | null;
  /** Past the plan's limit: it opens, to look at only. */
  readOnly: boolean;
  isLast: boolean;
  isSelecting: boolean;
  disabled: boolean;
  onPress: () => void;
  styles: ReturnType<typeof createStyles>;
  theme: AppTheme;
}) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t("organization.selectOrganization", { name })}${ownerLine ? `, ${ownerLine}` : ""}`}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.organizationRow,
        !isLast && styles.rowBorder,
        (pressed || isSelecting) && styles.rowPressed,
      ]}
    >
      <View style={styles.organizationIcon}>
        <Ionicons
          name={ownerLine !== null ? "briefcase-outline" : "storefront-outline"}
          size={20}
          color={theme.primary}
        />
      </View>
      <View style={styles.organizationContent}>
        <Text style={styles.organizationName} numberOfLines={1}>
          {name}
        </Text>
        {readOnly ? (
          <View style={styles.readOnlyChip}>
            <Ionicons name="lock-closed" size={11} color={theme.warningColor} />
            <Text style={styles.readOnlyChipText}>{t("readOnly.chip")}</Text>
          </View>
        ) : null}
        {ownerLine ? (
          <Text style={styles.organizationOwner} numberOfLines={1}>
            {ownerLine}
          </Text>
        ) : null}
      </View>
      {isSelecting ? (
        <ActivityIndicator size="small" color={theme.primary} />
      ) : (
        <Ionicons name="chevron-forward" size={20} color={theme.textMuted} />
      )}
    </Pressable>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: theme.background },
    topBar: {
      minHeight: ms(47),
      justifyContent: "center",
      paddingHorizontal: ms(11),
    },
    backButton: {
      minHeight: ms(42),
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: ms(2),
      paddingHorizontal: ms(4),
      borderRadius: ms(12),
    },
    backButtonText: {
      color: theme.text,
      fontSize: ms(14),
      lineHeight: ms(19),
      fontWeight: "700",
    },
    content: {
      flexGrow: 1,
      width: "100%",
      maxWidth: 520,
      alignSelf: "center",
      paddingHorizontal: ms(14),
      paddingVertical: ms(21),
      gap: ms(11),
    },
    header: { alignItems: "center", gap: ms(6), paddingBottom: ms(7) },
    headerIcon: {
      width: ms(58),
      height: ms(58),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(31),
      backgroundColor: theme.primaryLight,
    },
    title: {
      color: theme.text,
      fontSize: ms(23),
      lineHeight: ms(30),
      fontWeight: "800",
      letterSpacing: -0.4,
    },
    description: {
      maxWidth: 300,
      color: theme.textSecondary,
      fontSize: ms(14),
      lineHeight: ms(20),
      textAlign: "center",
    },
    listCard: {
      overflow: "hidden",
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: ms(18),
      borderCurve: "continuous",
      boxShadow: theme.cardShadow,
    },
    organizationRow: {
      minHeight: ms(58),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(10),
      paddingHorizontal: ms(12),
      backgroundColor: theme.surface,
    },
    rowBorder: { borderBottomWidth: 1, borderBottomColor: theme.border },
    rowPressed: { opacity: 0.72 },
    organizationIcon: {
      width: ms(38),
      height: ms(38),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(13),
      backgroundColor: theme.primaryLight,
    },
    organizationContent: { minWidth: 0, flex: 1, gap: ms(1) },
    organizationOwner: { color: theme.textSecondary, fontSize: ms(12), lineHeight: ms(16) },
    readOnlyChip: {
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      gap: ms(4),
      marginTop: ms(2),
      paddingHorizontal: ms(6),
      paddingVertical: ms(2),
      borderRadius: 999,
      backgroundColor: `${theme.warningColor}1F`,
    },
    readOnlyChipText: { color: theme.warningColor, fontSize: ms(12), fontWeight: "800" },
    sectionTitle: {
      marginBottom: -ms(6),
      paddingHorizontal: ms(4),
      color: theme.textSecondary,
      fontSize: ms(13),
      fontWeight: "800",
    },
    organizationName: {
      color: theme.text,
      fontSize: ms(15),
      lineHeight: ms(20),
      fontWeight: "800",
    },
    limitHint: {
      color: theme.textMuted,
      fontSize: ms(12),
      lineHeight: ms(16),
      textAlign: "center",
    },
    upgradeButton: {
      minHeight: ms(56),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(9),
      paddingHorizontal: ms(11),
      borderWidth: 1,
      borderColor: theme.primary,
      borderRadius: ms(14),
      backgroundColor: theme.primaryLight,
    },
    upgradeButtonIcon: {
      width: ms(34),
      height: ms(34),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(11),
      backgroundColor: theme.surface,
    },
    upgradeButtonCopy: { minWidth: 0, flex: 1, gap: ms(1) },
    upgradeButtonTitle: { color: theme.text, fontSize: ms(14), fontWeight: "800" },
    upgradeButtonSubtitle: { color: theme.textSecondary, fontSize: ms(12) },
    proBadge: {
      paddingHorizontal: ms(7),
      paddingVertical: ms(4),
      borderRadius: 999,
      color: theme.primary,
      fontSize: ms(12),
      fontWeight: "800",
      backgroundColor: theme.surface,
    },
    refreshButton: {
      minHeight: ms(42),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: ms(6),
    },
    refreshText: {
      color: theme.textSecondary,
      fontSize: ms(13),
      lineHeight: ms(18),
      fontWeight: "700",
    },
    logoutButton: {
      minHeight: ms(42),
      alignItems: "center",
      justifyContent: "center",
    },
    logoutText: {
      color: theme.dangerColor,
      fontSize: ms(13),
      lineHeight: ms(18),
      fontWeight: "800",
    },
  });
