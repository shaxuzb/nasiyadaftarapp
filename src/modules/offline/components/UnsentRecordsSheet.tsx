import React, { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { SheetRenderProps } from "../../../bottom-sheet/types";
import { useAuth } from "../../../context/AuthContext";
import { useConfirmDialog } from "../../../context/ConfirmDialogContext";
import { useTheme } from "../../../hooks/useTheme";
import { useTranslation, type TranslateKey } from "../../../i18n";
import { radius, spacing, typography } from "../../../theme";
import type { AppTheme } from "../../../types";
import { useMoney } from "../../currency/hooks/useMoney";
import { dismissRejectedOperation, retryRejectedOperation, useOutbox } from "../db/outboxRepository";
import { requestSync, useIsSyncing } from "../state/syncStatus";
import type { ClientCreateData, OutboxOperation, TransactionCreateData } from "../sync/syncTypes";
import { ms } from "../../../theme/scale";

const REASON_KEYS = new Set([
  "VALIDATION",
  "UNSUPPORTED_OPERATION",
  "FORBIDDEN",
  "NO_ORGANIZATION",
  "PLAN_LIMIT",
  "PHONE_TAKEN",
  "CLIENT_NOT_FOUND",
  "CLIENT_DELETED",
  "UUID_CONFLICT",
  "DEPENDS_ON_REJECTED",
]);

/** "10.12 · 14:05", from the moment it was written on the phone. */
function writtenAt(iso: string): string {
  const match = /^\d{4}-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
  return match ? `${match[2]}.${match[1]} · ${match[3]}:${match[4]}` : "";
}

/**
 * Every write the phone still holds: those waiting for the server, and those
 * the server refused, with its reason. Nothing leaves this list by itself
 * except by reaching the server; a refused one goes only when the user says
 * so, or is sent again.
 */
export function UnsentRecordsSheet({ closeSheet }: SheetRenderProps<"unsentRecords">) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const money = useMoney();
  const { user } = useAuth();
  const { confirm } = useConfirmDialog();
  const operations = useOutbox();
  const syncing = useIsSyncing();
  const [busyOp, setBusyOp] = useState<string | null>(null);

  // Refused first: they are the ones that need the user.
  const sorted = useMemo(
    () =>
      [...operations].sort(
        (a, b) => Number(b.status === "rejected") - Number(a.status === "rejected") || a.seq - b.seq,
      ),
    [operations],
  );
  const pendingCount = operations.filter((operation) => operation.status === "pending").length;

  const retry = useCallback(
    async (operation: OutboxOperation) => {
      if (!user) return;
      setBusyOp(operation.opId);
      try {
        await retryRejectedOperation(user.id, operation.opId);
        requestSync();
      } finally {
        setBusyOp(null);
      }
    },
    [user],
  );

  const dismiss = useCallback(
    async (operation: OutboxOperation) => {
      if (!user) return;
      const accepted = await confirm({
        title: t("offline.dismissTitle"),
        message: t("offline.dismissMessage"),
        confirmText: t("offline.dismiss"),
        variant: "danger",
      });
      if (!accepted) return;
      setBusyOp(operation.opId);
      try {
        await dismissRejectedOperation(user.id, operation.opId);
      } finally {
        setBusyOp(null);
      }
    },
    [confirm, t, user],
  );

  const describe = (operation: OutboxOperation) => {
    if (operation.type === "client.create") {
      const data = operation.data as ClientCreateData;
      return {
        icon: "person-add-outline" as const,
        title: t("offline.typeClient"),
        detail: [data.fullName, data.phoneNumber].filter(Boolean).join(" · "),
      };
    }
    const data = operation.data as TransactionCreateData;
    return {
      icon: (data.type === "debt" ? "arrow-up-circle-outline" : "arrow-down-circle-outline") as
        | "arrow-up-circle-outline"
        | "arrow-down-circle-outline",
      title: `${t(data.type === "debt" ? "offline.typeDebt" : "offline.typePayment")} · ${money.format(data.amount)}`,
      detail: operation.meta.clientName ?? "",
    };
  };

  const reasonOf = (operation: OutboxOperation) => {
    const code = operation.errorCode ?? "";
    const known = REASON_KEYS.has(code) ? t(`offline.reasons.${code}` as TranslateKey) : t("offline.reasons.unknown");
    return operation.errorMessage ? `${known}: ${operation.errorMessage}` : known;
  };

  return (
    <BottomSheetScrollView
      contentContainerStyle={[styles.container, { paddingBottom: Math.max(insets.bottom, 12) + 8 }]}
    >
      <View style={styles.header}>
        <View style={styles.titleWrap}>
          <View style={styles.iconWrap}>
            <Ionicons name="cloud-upload-outline" size={22} color={theme.primary} />
          </View>
          <Text style={styles.title}>{t("offline.sheetTitle")}</Text>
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

      {sorted.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="checkmark-circle" size={36} color={theme.successColor} />
          <Text style={styles.emptyText}>{t("offline.empty")}</Text>
        </View>
      ) : (
        <>
          <Text style={styles.description}>{t("offline.sheetDescription")}</Text>
          {sorted.map((operation) => {
            const info = describe(operation);
            const rejected = operation.status === "rejected";
            const color = rejected ? theme.dangerColor : theme.warningColor;
            const busy = busyOp === operation.opId;
            return (
              <View key={operation.opId} style={[styles.row, rejected && { borderColor: `${color}66` }]}>
                <View style={styles.rowTop}>
                  <Ionicons name={info.icon} size={22} color={theme.textSecondary} />
                  <View style={styles.rowText}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {info.title}
                    </Text>
                    <Text style={styles.rowDetail} numberOfLines={1}>
                      {[info.detail, writtenAt(operation.occurredAt)].filter(Boolean).join(" · ")}
                    </Text>
                  </View>
                  <View style={[styles.status, { backgroundColor: `${color}1f` }]}>
                    <Text style={[styles.statusText, { color }]}>
                      {t(rejected ? "offline.statusRejected" : "offline.statusPending")}
                    </Text>
                  </View>
                </View>
                {rejected ? (
                  <>
                    <Text style={styles.reason}>{reasonOf(operation)}</Text>
                    <View style={styles.actions}>
                      {busy ? <ActivityIndicator size="small" color={theme.primary} /> : null}
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        onPress={() => void dismiss(operation)}
                        style={({ pressed }) => [styles.action, pressed && styles.pressed]}
                      >
                        <Text style={[styles.actionText, { color: theme.dangerColor }]}>{t("offline.dismiss")}</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        onPress={() => void retry(operation)}
                        style={({ pressed }) => [styles.action, styles.actionPrimary, pressed && styles.pressed]}
                      >
                        <Text style={[styles.actionText, { color: theme.primary }]}>{t("offline.resend")}</Text>
                      </Pressable>
                    </View>
                  </>
                ) : null}
              </View>
            );
          })}
          {pendingCount > 0 ? (
            <Pressable
              accessibilityRole="button"
              disabled={syncing}
              onPress={requestSync}
              style={({ pressed }) => [styles.sendNow, (pressed || syncing) && styles.pressed]}
            >
              {syncing ? (
                <ActivityIndicator size="small" color={"#ffffff"} />
              ) : (
                <Ionicons name="cloud-upload-outline" size={18} color={"#ffffff"} />
              )}
              <Text style={styles.sendNowText}>{t(syncing ? "offline.syncing" : "offline.sendNow")}</Text>
            </Pressable>
          ) : null}
        </>
      )}
    </BottomSheetScrollView>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    container: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, gap: ms(9) },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
    titleWrap: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.sm },
    iconWrap: {
      width: ms(39),
      height: ms(39),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(14),
      backgroundColor: theme.primaryLight,
    },
    title: { ...typography.headingMedium, color: theme.text, flexShrink: 1 },
    closeButton: {
      width: ms(39),
      height: ms(39),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radius.full,
      backgroundColor: theme.inputBackground,
    },
    description: { color: theme.textSecondary, fontSize: ms(13), lineHeight: ms(18) },
    empty: { alignItems: "center", gap: ms(7), paddingVertical: ms(21) },
    emptyText: { color: theme.textSecondary, fontSize: ms(14), fontWeight: "600", textAlign: "center" },
    row: {
      gap: ms(7),
      padding: ms(11),
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.surface,
    },
    rowTop: { flexDirection: "row", alignItems: "center", gap: ms(9) },
    rowText: { flex: 1, minWidth: 0, gap: ms(2) },
    rowTitle: { color: theme.text, fontSize: ms(14), lineHeight: ms(19), fontWeight: "700" },
    rowDetail: { color: theme.textMuted, fontSize: ms(12), lineHeight: ms(16) },
    status: { paddingHorizontal: ms(7), paddingVertical: ms(3), borderRadius: radius.full },
    statusText: { fontSize: ms(12), lineHeight: ms(16), fontWeight: "800" },
    reason: { color: theme.text, fontSize: ms(12), lineHeight: ms(17) },
    actions: { flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: ms(7) },
    action: {
      minHeight: ms(36),
      paddingHorizontal: ms(12),
      justifyContent: "center",
      borderRadius: radius.full,
      backgroundColor: theme.inputBackground,
    },
    actionPrimary: { backgroundColor: theme.primaryLight },
    actionText: { fontSize: ms(13), fontWeight: "800" },
    sendNow: {
      minHeight: ms(45),
      marginTop: ms(4),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: ms(7),
      borderRadius: radius.md,
      backgroundColor: theme.primaryFill,
    },
    sendNowText: { color: "#ffffff", fontSize: ms(15), fontWeight: "800" },
    pressed: { opacity: 0.7 },
  });
