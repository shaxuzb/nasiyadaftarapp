import React, { memo, useMemo } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTheme } from "../../../hooks/useTheme";
import type { AppTheme } from "../../../types";
import type { SmsRecipient } from "../types";
import { BlacklistBadge } from "../../clients/components/BlacklistBadge";
import { isCustomerBlacklisted } from "../../clients/utils/blacklist";
import { isSmsRecipientSelectable } from "../utils/recipientSelection";
import { SmsStatusBadge } from "./SmsStatusBadge";
import { formatSmsShortDate } from "../utils/smsStatusPresentation";
import {
  formatLocalizedDateTime,
  useTranslation,
} from "../../../i18n";
import { useMoney } from "../../currency/hooks/useMoney";
import { ms } from "../../../theme/scale";

interface Props {
  recipient: SmsRecipient;
  selected: boolean;
  selectable: boolean;
  canSendOne: boolean;
  onQuotaReached?: () => void;
  onAddPhone?: (recipient: SmsRecipient) => void;
  onToggle: (id: number) => void;
  onSend: (recipient: SmsRecipient) => void;
  /** This row's own send is in flight. */
  sending: boolean;
  /** Some send is in flight, this row's or a bulk one; sends go one at a time. */
  sendDisabled: boolean;
}

export const SmsRecipientRow = memo(function SmsRecipientRow({
  recipient,
  selected,
  selectable,
  canSendOne,
  onQuotaReached,
  onAddPhone,
  onToggle,
  onSend,
  sending,
  sendDisabled,
}: Props) {
  const theme = useTheme();
  const { locale, t } = useTranslation();
  const money = useMoney();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const displayName = recipient.fullName.trim() || t("sms.clientFallback");
  const displayPhone = recipient.phone.trim();
  const hasPhone = Boolean(displayPhone);
  const canSend = isSmsRecipientSelectable(recipient);
  const initials =
    displayName
      .trim()
      .split(/\s+/)
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || t("sms.clientFallback").slice(0, 1);
  // Why no SMS can go now, or from when. A missing phone has its own button
  // in the column above; a status badge already says the rest.
  const note: {
    icon: keyof typeof Ionicons.glyphMap;
    text: string;
    tone: "warning" | "muted";
  } | null = !hasPhone
    ? null
    : recipient.nextSmsAvailableDate
      ? {
          icon: "time-outline",
          text: t("sms.nextAvailable", {
            date: formatLocalizedDateTime(recipient.nextSmsAvailableDate, locale),
          }),
          tone: "warning",
        }
      : recipient.smsSentToday && !recipient.lastSmsStatus
        ? { icon: "time-outline", text: t("sms.smsToday"), tone: "muted" }
        : !recipient.canSend && !recipient.lastSmsStatus
          ? {
              icon: "alert-circle-outline",
              text: recipient.cannotSendReason || t("sms.cannotSend"),
              tone: "warning",
            }
          : null;
  // "500 000 so‘m · 38 kun kechikdi", as on the report.
  const lateText =
    recipient.overdueAmount > 0
      ? [
          money.format(recipient.overdueAmount),
          recipient.overdueDays > 0 ? t("reports.lateDays", { count: recipient.overdueDays }) : "",
        ].filter(Boolean).join(" · ")
      : null;
  return (
    <Pressable
      accessibilityRole={selectable && canSend ? "checkbox" : "button"}
      accessibilityState={{
        checked: selectable && canSend ? selected : undefined,
        disabled: selectable && !canSend && !onAddPhone,
      }}
      accessibilityLabel={[displayName, money.formatBalance(recipient.currentBalance), lateText].filter(Boolean).join(", ")}
      disabled={selectable && !canSend && !onAddPhone}
      onPress={() => {
        if (selectable && canSend) {
          onToggle(recipient.id);
          return;
        }
        if (!hasPhone) {
          onAddPhone?.(recipient);
          return;
        }
        if (!selectable && recipient.canSend) {
          if (canSendOne) onSend(recipient);
          else onQuotaReached?.();
        }
      }}
      style={({ pressed }) => [
        styles.card,
        selected && canSend && styles.selected,
        pressed && styles.pressed,
      ]}
    >
      {selectable ? (
        <View
          style={[
            styles.check,
            !canSend && styles.checkDisabled,
            selected && canSend && styles.checkSelected,
          ]}
        >
          {selected && canSend ? (
            <Ionicons name="checkmark" size={15} color="#fff" />
          ) : null}
        </View>
      ) : null}
      <View style={styles.avatar}>
        <Text style={styles.initials}>{initials}</Text>
      </View>
      <View style={styles.copy}>
        <View style={styles.titleLine}>
          <Text numberOfLines={3} style={styles.name}>
            {displayName}
          </Text>
        </View>
        <Text numberOfLines={1} style={styles.phone}>
          {displayPhone || t("sms.recipientPhoneMissing")}
        </Text>
        {recipient.lastSmsStatus ? (
          <View style={styles.lastSmsLine}>
            <SmsStatusBadge status={recipient.lastSmsStatus} />
            {recipient.lastSmsAt ? (
              <Text numberOfLines={1} style={styles.lastSmsDate}>
                {formatSmsShortDate(recipient.lastSmsAt)}
              </Text>
            ) : null}
          </View>
        ) : null}
        {!hasPhone ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t("sms.addRecipientPhone")}: ${displayName}`}
            hitSlop={6}
            onPress={(event) => {
              event.stopPropagation();
              onAddPhone?.(recipient);
            }}
            style={styles.phoneAction}
          >
            <Ionicons name="create-outline" size={13} color={theme.primary} />
            <Text style={styles.phoneActionText}>
              {t("sms.addRecipientPhone")}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.trailing}>
        <Text
          style={[
            styles.balance,
            {
              color:
                recipient.currentBalance > 0
                  ? theme.debtColor
                  : theme.paymentColor,
            },
          ]}
        >
          {money.formatBalance(recipient.currentBalance)}
        </Text>
        {!selectable && canSend ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              canSendOne
                ? t("sms.sendToClient", { name: displayName })
                : t("sms.increaseLimit")
            }
            accessibilityState={{ disabled: sendDisabled, busy: sending }}
            disabled={sendDisabled}
            hitSlop={8}
            onPress={(event) => {
              event.stopPropagation();
              if (canSendOne) onSend(recipient);
              else onQuotaReached?.();
            }}
            style={[
              styles.sendButton,
              sendDisabled && !sending && styles.sendButtonDimmed,
            ]}
          >
            {sending ? (
              <ActivityIndicator size="small" color={theme.primary} />
            ) : (
              <Ionicons
                name={canSendOne ? "paper-plane-outline" : "lock-closed-outline"}
                size={18}
                color={theme.primary}
              />
            )}
          </Pressable>
        ) : null}
      </View>
      {/* Full width, like the note below: a long amount fits beside the days. */}
      {lateText ? (
        <Text numberOfLines={1} style={[styles.late, selectable && styles.noteSelectable]}>
          {lateText}
        </Text>
      ) : null}
      {/* A line of its own under the card's top row, the card's full width
          and level with the name. In the name's column it was squeezed by
          the balance beside it ("Keyingi SMS: 31-okt…"); here a long date or
          reason, or a longer language, wraps onto a second line instead. */}
      {note ? (
        <View style={[styles.note, selectable ? styles.noteSelectable : null]}>
          <Ionicons
            name={note.icon}
            size={12}
            color={note.tone === "warning" ? theme.warningColor : theme.textMuted}
          />
          <Text
            numberOfLines={2}
            style={[
              styles.noteText,
              note.tone === "warning" ? styles.noteWarning : styles.noteMuted,
            ]}
          >
            {note.text}
          </Text>
        </View>
      ) : null}
      {/* Pinned to the card's top-right corner, exactly as on a customer card:
          it takes nothing from the name, and looks the same on both lists.
          Blacklisted here or in any other organization: the count alone is
          enough. */}
      {isCustomerBlacklisted(recipient) ? (
        <BlacklistBadge
          style={styles.blacklistCorner}
          customerId={recipient.id}
          customerName={displayName}
        />
      ) : null}
    </Pressable>
  );
});

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    card: {
      minHeight: ms(58),
      flexDirection: "row",
      // The note, when there is one, takes a line of its own below.
      flexWrap: "wrap",
      alignItems: "center",
      columnGap: ms(6),
      rowGap: ms(4),
      padding: ms(11),
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: ms(18),
      borderCurve: "continuous",
      backgroundColor: theme.surface,
    },
    // Same place as on a customer card. -5 is covered by the list's top
    // padding, so the first row's badge is not clipped.
    blacklistCorner: { position: "absolute", top: -5, right: 12 },
    selected: {
      borderColor: theme.primary,
      backgroundColor: theme.primaryLight,
    },
    pressed: { opacity: 0.7 },
    check: {
      width: ms(22),
      height: ms(22),
      marginRight: ms(4),
      borderRadius: ms(7),
      borderWidth: 2,
      borderColor: theme.border,
      alignItems: "center",
      justifyContent: "center",
    },
    checkSelected: {
      borderColor: theme.primary,
      backgroundColor: theme.primaryFill,
    },
    checkDisabled: {
      borderColor: theme.border,
      backgroundColor: theme.inputBackground,
      opacity: 0.55,
    },
    avatar: {
      width: ms(39),
      height: ms(39),
      borderRadius: ms(21),
      backgroundColor: theme.primaryLight,
      alignItems: "center",
      justifyContent: "center",
    },
    initials: { color: theme.primary, fontWeight: "800", fontSize: ms(15) },
    copy: { minWidth: 0, flex: 1, gap: ms(2) },
    titleLine: { flexDirection: "row", alignItems: "center", gap: ms(5) },
    name: {
      minWidth: 0,
      flexShrink: 1,
      color: theme.text,
      fontSize: ms(16),
      lineHeight: ms(21),
      fontWeight: "700",
    },
    phone: { color: theme.textSecondary, fontSize: ms(13), lineHeight: ms(18) },
    lastSmsLine: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: ms(5), marginTop: ms(2) },
    lastSmsDate: { color: theme.textMuted, fontSize: ms(12) },
    // Level with the name: past the avatar (39) and the gap (6), and past
    // the checkbox (22) with its margin and gap too when there is one.
    note: {
      flexBasis: "100%",
      flexDirection: "row",
      alignItems: "flex-start",
      gap: ms(4),
      paddingLeft: ms(45),
    },
    noteSelectable: { paddingLeft: ms(77) },
    late: {
      flexBasis: "100%",
      paddingLeft: ms(45),
      color: theme.dangerColor,
      fontSize: ms(13),
      lineHeight: ms(18),
      fontWeight: "700",
      fontVariant: ["tabular-nums"],
    },
    noteText: { flex: 1, minWidth: 0, fontSize: ms(13), lineHeight: ms(17) },
    noteWarning: { color: theme.warningColor },
    noteMuted: { color: theme.textMuted, fontWeight: "700" },
    phoneAction: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: ms(4),
      marginTop: ms(1),
      paddingVertical: ms(2),
    },
    phoneActionText: {
      color: theme.primary,
      fontSize: ms(13),
      fontWeight: "700",
    },
    trailing: { maxWidth: "37%", alignItems: "flex-end", gap: ms(2) },
    balance: { fontSize: ms(14), fontWeight: "800" },
    sendButton: {
      width: ms(38),
      height: ms(34),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(12),
      backgroundColor: theme.primaryLight,
    },
    sendButtonDimmed: { opacity: 0.45 },
  });
