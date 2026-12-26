import React, { memo, useMemo } from "react";
import { useMoney } from "../../modules/currency/hooks/useMoney";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../hooks/useTheme";
import { formatLocalizedDateTime, useTranslation } from "../../i18n";
import { useClientBlacklist } from "../../modules/clients/hooks/useClientBlacklist";
import type { BlacklistedOrganization } from "../../modules/clients/types";
import { radius, spacing, typography } from "../../theme";
import { AppTheme } from "../../types";
import { parseDateOnly } from "../../utils/dateOnly";
import type { SheetRenderProps } from "../types";
import { ms } from "../../theme/scale";

/**
 * Where a customer is blacklisted: each organization, the day it happened and
 * that organization's own limit. The badge beside a customer only says
 * "blacklisted"; this is what a seller needs before deciding whether to sell
 * on credit.
 *
 * It opens from the customer list, the SMS list and the profile. Only the
 * profile already has the organizations; from the lists the sheet reads the
 * customer's record itself, so it opens at once and fills in a moment later.
 *
 * Amounts are shown for the user's own shop only, only where and since when.
 */
export function BlacklistOrganizationsSheet({
  closeSheet,
  props,
}: SheetRenderProps<"blacklistOrganizations">) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { currentOrganization } = useAuth();
  const { customerId, customerName } = props;
  const { organizations, isLoading, isError, retry } = useClientBlacklist(
    customerId,
    props.organizations,
  );

  return (
    <BottomSheetScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={[
        styles.container,
        // Android reserves the strip along the bottom for its navigation bar
        // or gesture handle. Without this the last line sits underneath it.
        { paddingBottom: Math.max(insets.bottom, 12) + spacing.sm },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.titleWrap}>
          <View style={styles.iconWrap}>
            <Ionicons name="warning-outline" size={22} color={theme.dangerColor} />
          </View>
          <View style={styles.titleCopy}>
            <Text style={styles.title}>{t("customers.blacklistSheetTitle")}</Text>
            <Text style={styles.subtitle} numberOfLines={2}>
              {customerName}
            </Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
          onPress={() => closeSheet()}
          style={styles.closeButton}
        >
          <Ionicons name="close" size={21} color={theme.textSecondary} />
        </Pressable>
      </View>

      {isLoading ? (
        <View style={styles.state}>
          <ActivityIndicator color={theme.primary} />
          <Text style={styles.stateText}>{t("common.loading")}</Text>
        </View>
      ) : isError ? (
        <View style={styles.state}>
          <Text style={styles.stateText}>
            {t("customers.blacklistSheetLoadError")}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={retry}
            style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
          >
            <Text style={styles.retryText}>{t("customers.retry")}</Text>
          </Pressable>
        </View>
      ) : organizations.length === 0 ? (
        <View style={styles.state}>
          <Text style={styles.stateText}>
            {t("customers.blacklistSheetEmpty")}
          </Text>
        </View>
      ) : (
        <>
          <View style={styles.summary}>
            <Text style={styles.summaryLabel}>
              {t("customers.blacklistSheetCount", {
                count: organizations.length,
              })}
            </Text>
          </View>

          <View style={styles.list}>
            {organizations.map((organization, index) => (
              <OrganizationCard
                key={organization.id ?? `${organization.name}-${index}`}
                organization={organization}
                isOwn={
                  organization.id !== undefined &&
                  organization.id === currentOrganization?.id
                }
              />
            ))}
          </View>

          <Text style={styles.hint}>{t("customers.blacklistLimitHint")}</Text>
        </>
      )}
    </BottomSheetScrollView>
  );
}

const OrganizationCard = memo(function OrganizationCard({
  organization,
  isOwn,
}: {
  organization: BlacklistedOrganization;
  isOwn: boolean;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { locale, t } = useTranslation();
  const money = useMoney();
  const since = organization.blacklistedSince
    ? parseDateOnly(organization.blacklistedSince)
    : null;

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.cardIcon}>
          <Ionicons name="business-outline" size={18} color={theme.primary} />
        </View>
        <Text style={styles.cardTitle} numberOfLines={2}>
          {organization.name}
        </Text>
        {isOwn ? (
          <View style={styles.ownChip}>
            <Text style={styles.ownChipText} numberOfLines={1}>
              {t("customers.blacklistOwnOrganization")}
            </Text>
          </View>
        ) : null}
      </View>

      {since ? (
        <DetailRow
          label={t("customers.blacklistSince")}
          value={formatLocalizedDateTime(since, locale)}
        />
      ) : null}
      {/* The amount is the user's own shop's business only; for any other
          shop the server sends none, and none is shown. */}
      {isOwn && organization.overdueBalance ? (
        <DetailRow
          label={t("customers.blacklistOverdue")}
          value={money.format(organization.overdueBalance)}
          valueColor={theme.debtColor}
        />
      ) : null}
      {organization.blacklistAfterDays !== undefined ? (
        <DetailRow
          label={t("customers.blacklistLimit")}
          value={t("customers.blacklistLimitValue", {
            days: organization.blacklistAfterDays,
          })}
        />
      ) : null}
    </View>
  );
});

function DetailRow({
  label,
  value,
  valueColor,
}: {
  label: string;
  value: string;
  valueColor?: string;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      style={styles.detailRow}
    >
      <Text style={styles.detailLabel}>{label}</Text>
      <Text
        style={[styles.detailValue, valueColor ? { color: valueColor } : null]}
        numberOfLines={1}
      >
        {value}
      </Text>
    </View>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    container: {
      paddingHorizontal: spacing.md,
      paddingTop: spacing.sm,
      gap: spacing.md,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.sm,
    },
    titleWrap: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
    },
    iconWrap: {
      width: ms(39),
      height: ms(39),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(14),
      backgroundColor: theme.debtBg,
    },
    titleCopy: { flex: 1, gap: ms(2) },
    title: { ...typography.headingMedium, color: theme.text },
    subtitle: { ...typography.caption, color: theme.textSecondary },
    closeButton: {
      width: ms(39),
      height: ms(39),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radius.full,
      backgroundColor: theme.inputBackground,
    },
    summary: {
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm + 4,
      borderRadius: radius.lg,
      backgroundColor: theme.debtBg,
    },
    summaryLabel: {
      ...typography.bodyMedium,
      color: theme.dangerColor,
      fontWeight: "700",
    },
    list: { gap: spacing.sm },
    // Tall enough that the sheet does not jump when the list arrives.
    state: {
      minHeight: ms(126),
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
    },
    stateText: {
      ...typography.bodyMedium,
      color: theme.textSecondary,
      textAlign: "center",
    },
    retry: {
      minHeight: ms(40),
      justifyContent: "center",
      paddingHorizontal: spacing.md,
      borderRadius: radius.full,
      backgroundColor: theme.primaryLight,
    },
    retryText: {
      ...typography.bodyMedium,
      color: theme.primary,
      fontWeight: "700",
    },
    pressed: { opacity: 0.7 },
    card: {
      gap: spacing.sm,
      padding: spacing.sm + 4,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.surface,
    },
    cardHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
    },
    cardIcon: {
      width: ms(32),
      height: ms(32),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(11),
      backgroundColor: theme.primaryLight,
    },
    cardTitle: {
      flex: 1,
      ...typography.bodyMedium,
      color: theme.text,
      fontWeight: "700",
    },
    ownChip: {
      flexShrink: 0,
      paddingHorizontal: spacing.sm,
      paddingVertical: ms(3),
      borderRadius: radius.full,
      backgroundColor: theme.primaryLight,
    },
    ownChipText: {
      color: theme.primary,
      fontSize: ms(12),
      lineHeight: ms(16),
      fontWeight: "700",
    },
    detailRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.sm,
    },
    detailLabel: {
      flex: 1,
      ...typography.caption,
      color: theme.textSecondary,
    },
    detailValue: {
      ...typography.bodyMedium,
      color: theme.text,
      fontWeight: "600",
      fontVariant: ["tabular-nums"],
    },
    hint: { ...typography.caption, color: theme.textMuted },
  });
