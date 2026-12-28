import React, { memo, useCallback, useMemo } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PressableScale } from "../../../components/motion";
import { PrimaryButton } from "../../../components/PrimaryButton";
import { SearchBar } from "../../../components/SearchBar";
import { useTheme } from "../../../hooks/useTheme";
import { useTranslation } from "../../../i18n";
import { radius, spacing, typography } from "../../../theme";
import type { AppTheme } from "../../../types";
import { flagOf } from "../../phone/utils/phoneNumber";
import { CurrencyCodeBadge } from "../../currency/components/CurrencyCodeBadge";
import { ms } from "../../../theme/scale";

export interface SetupChoice {
  key: string;
  /** Country code whose flag is shown (a language). */
  flag?: string;
  /** Shown instead of a flag: a currency's code, "USD". */
  code?: string;
  title: string;
  subtitle?: string;
  /** Shown on the right, a currency's symbol say. */
  trailing?: string;
  /** Listed but not yet choosable: greyed out, with "coming soon". */
  disabled?: boolean;
}

interface Props {
  step: number;
  stepCount: number;
  title: string;
  subtitle: string;
  searchPlaceholder: string;
  query: string;
  onQueryChange: (query: string) => void;
  choices: readonly SetupChoice[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
  actionLabel: string;
  onAction: () => void;
  actionLoading?: boolean;
  onBack?: () => void;
  /** A line above the button: why the last try did not go through. */
  errorText?: string | null;
}

/**
 * One step of first launch: where it is in the steps, what to choose and
 * why, a search, the choices (one at a time), and the button to go on. The
 * language and the currency are chosen on the same page, so the second step
 * is already familiar.
 */
export function SetupChoiceStep({
  step,
  stepCount,
  title,
  subtitle,
  searchPlaceholder,
  query,
  onQueryChange,
  choices,
  selectedKey,
  onSelect,
  actionLabel,
  onAction,
  actionLoading,
  onBack,
  errorText,
}: Props) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  const renderChoice = useCallback(
    ({ item }: { item: SetupChoice }) => (
      <ChoiceRow
        choice={item}
        selected={item.key === selectedKey}
        onSelect={onSelect}
        soonLabel={t("setup.comingSoon")}
        theme={theme}
        styles={styles}
      />
    ),
    [onSelect, selectedKey, styles, t, theme],
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.column}>
        {/* Only when there is somewhere to go back to or steps to count:
            otherwise the title starts at the top, with no empty bar above. */}
        {onBack || stepCount > 1 ? (
        <View style={styles.topBar}>
          {onBack ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("common.back")}
              hitSlop={8}
              onPress={onBack}
              style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
            >
              <Ionicons name="arrow-back" size={22} color={theme.text} />
            </Pressable>
          ) : (
            <View style={styles.backButton} />
          )}
          {/* Where the user is: one bar per step, the done ones filled. A
              single step needs no counting. */}
          {stepCount > 1 ? (
            <>
              <View
                style={styles.progress}
                accessibilityRole="progressbar"
                accessibilityLabel={t("setup.stepOf", { step, count: stepCount })}
              >
                {Array.from({ length: stepCount }, (_, index) => (
                  <View key={index} style={[styles.progressBar, index < step && styles.progressBarDone]} />
                ))}
              </View>
              <Text style={styles.stepText}>{t("setup.stepOf", { step, count: stepCount })}</Text>
            </>
          ) : null}
        </View>
        ) : null}

        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
        <View style={styles.search}>
          <SearchBar value={query} onChangeText={onQueryChange} placeholder={searchPlaceholder} />
        </View>

        <FlatList
          data={choices}
          keyExtractor={(choice) => choice.key}
          renderItem={renderChoice}
          style={styles.list}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          accessibilityRole="radiogroup"
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="search-outline" size={26} color={theme.textMuted} />
              <Text style={styles.emptyText}>{t("setup.nothingFound")}</Text>
            </View>
          }
        />

        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
          {errorText ? (
            <Text style={styles.errorText} accessibilityLiveRegion="polite">
              {errorText}
            </Text>
          ) : null}
          <PrimaryButton
            label={actionLabel}
            onPress={onAction}
            loading={actionLoading}
            disabled={!selectedKey}
          />
        </View>
      </View>
    </View>
  );
}

const ChoiceRow = memo(function ChoiceRow({
  choice,
  selected,
  onSelect,
  soonLabel,
  theme,
  styles,
}: {
  choice: SetupChoice;
  selected: boolean;
  onSelect: (key: string) => void;
  soonLabel: string;
  theme: AppTheme;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <PressableScale
      scaleTo={0.985}
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled: choice.disabled }}
      accessibilityLabel={[choice.title, choice.subtitle, choice.disabled ? soonLabel : null]
        .filter(Boolean)
        .join(", ")}
      disabled={choice.disabled}
      onPress={() => onSelect(choice.key)}
      style={[
        styles.row,
        selected && styles.rowSelected,
        choice.disabled && styles.rowDisabled,
      ]}
    >
      {choice.code ? (
        <CurrencyCodeBadge code={choice.code} selected={selected} />
      ) : (
        <View style={styles.flagWrap}>
          <Text style={styles.flag}>{choice.flag ? flagOf(choice.flag) : "🌐"}</Text>
        </View>
      )}
      <View style={styles.copy}>
        <Text style={[styles.rowTitle, selected && styles.rowTitleSelected]} numberOfLines={1}>
          {choice.title}
        </Text>
        {choice.subtitle ? (
          <Text style={styles.rowSubtitle} numberOfLines={1}>
            {choice.subtitle}
          </Text>
        ) : null}
      </View>
      {choice.disabled ? (
        <View style={styles.soonBadge}>
          <Ionicons name="time-outline" size={12} color={theme.textSecondary} />
          <Text style={styles.soonText}>{soonLabel}</Text>
        </View>
      ) : (
        <>
          {choice.trailing ? <Text style={styles.trailing}>{choice.trailing}</Text> : null}
          <View style={[styles.radio, selected && styles.radioSelected]}>
            {selected ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
          </View>
        </>
      )}
    </PressableScale>
  );
});

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    errorText: {
      ...typography.bodySmall,
      color: theme.dangerColor,
      textAlign: "center",
      marginBottom: spacing.sm,
    },
    root: { flex: 1, alignItems: "center", backgroundColor: theme.background },
    // A centred column on a tablet; the full width on a phone.
    column: { flex: 1, width: "100%", maxWidth: 560, paddingHorizontal: spacing.md },
    topBar: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
      marginBottom: spacing.lg,
    },
    backButton: {
      width: ms(41),
      height: ms(41),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(14),
    },
    progress: { flex: 1, flexDirection: "row", gap: ms(6) },
    progressBar: {
      flex: 1,
      height: 4,
      borderRadius: 2,
      backgroundColor: theme.border,
    },
    progressBarDone: { backgroundColor: theme.primaryFill },
    stepText: {
      ...typography.caption,
      color: theme.textSecondary,
      fontWeight: "700",
      minWidth: ms(38),
      textAlign: "right",
    },
    title: { ...typography.displayMedium, color: theme.text, fontWeight: "800" },
    subtitle: {
      ...typography.bodyMedium,
      fontSize: ms(16),
      lineHeight: ms(22),
      color: theme.textSecondary,
      marginTop: spacing.xs,
    },
    search: { marginTop: spacing.lg, marginBottom: spacing.sm },
    list: { flex: 1 },
    listContent: { gap: spacing.sm, paddingVertical: spacing.sm },
    row: {
      minHeight: ms(58),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(11),
      paddingHorizontal: ms(12),
      paddingVertical: ms(9),
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.surface,
    },
    rowSelected: {
      borderWidth: 1.5,
      borderColor: theme.primary,
      backgroundColor: theme.primaryLight,
    },
    rowDisabled: { opacity: 0.55 },
    pressed: { opacity: 0.75 },
    flagWrap: {
      width: ms(39),
      height: ms(39),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radius.full,
      backgroundColor: theme.inputBackground,
    },
    flag: { fontSize: ms(24), lineHeight: ms(30) },
    copy: { flex: 1, minWidth: 0, gap: ms(2) },
    rowTitle: { ...typography.bodyMedium, fontSize: ms(16), lineHeight: ms(21), color: theme.text, fontWeight: "700" },
    rowTitleSelected: { color: theme.primary },
    rowSubtitle: { ...typography.caption, fontSize: ms(14), lineHeight: ms(19), color: theme.textSecondary },
    trailing: {
      ...typography.bodyMedium,
      color: theme.textSecondary,
      fontWeight: "600",
      marginRight: ms(4),
    },
    radio: {
      width: ms(22),
      height: ms(22),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radius.full,
      borderWidth: 1.5,
      borderColor: theme.border,
    },
    radioSelected: { borderColor: theme.primary, backgroundColor: theme.primaryFill },
    soonBadge: {
      flexDirection: "row",
      alignItems: "center",
      gap: ms(4),
      paddingHorizontal: ms(8),
      paddingVertical: ms(4),
      borderRadius: radius.full,
      backgroundColor: theme.inputBackground,
    },
    soonText: { ...typography.caption, color: theme.textSecondary, fontWeight: "700" },
    empty: { alignItems: "center", gap: spacing.xs, paddingVertical: spacing.xl },
    emptyText: { ...typography.bodyMedium, color: theme.textMuted },
    footer: { paddingTop: spacing.sm },
  });
