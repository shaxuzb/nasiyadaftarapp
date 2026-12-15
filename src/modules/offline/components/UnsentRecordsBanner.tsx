import React, { memo, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { useBottomSheet } from "../../../bottom-sheet";
import { useNetworkStatus } from "../../../core/network/NetworkProvider";
import { useTheme } from "../../../hooks/useTheme";
import { useTranslation } from "../../../i18n";
import type { AppTheme } from "../../../types";
import { useOutbox } from "../db/outboxRepository";
import { useIsServerDown } from "../state/serverStatus";
import { useIsSyncing } from "../state/syncStatus";

/** A write normally reaches the server within seconds; past this it is shown as waiting. */
const SHOW_WAITING_AFTER_MS = 30_000;

const writtenAtMs = (iso: string) => {
  const time = Date.parse(iso);
  return Number.isFinite(time) ? time : 0;
};

/**
 * Says how many writes the phone still holds, and opens the list of them.
 * Refused ones (red) are always shown: they need the user. Waiting ones
 * (amber) while the server is down, or once one has waited too long; not for
 * the second or two a write normally takes to be sent.
 */
export const UnsentRecordsBanner = memo(function UnsentRecordsBanner() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const { openSheet } = useBottomSheet();
  const operations = useOutbox();
  const serverDown = useIsServerDown();
  const { isOffline } = useNetworkStatus();
  const syncing = useIsSyncing();

  const rejected = operations.filter((operation) => operation.status === "rejected").length;
  const pending = operations.filter((operation) => operation.status === "pending");
  const oldestPending = pending.length ? Math.min(...pending.map((operation) => writtenAtMs(operation.occurredAt))) : 0;

  // Re-checked while something waits, so a stuck write shows up by itself.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!pending.length) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(timer);
  }, [pending.length]);

  const showPending =
    pending.length > 0 && (serverDown || isOffline || now - oldestPending >= SHOW_WAITING_AFTER_MS);
  if (!rejected && !showPending) return null;

  const isRejected = rejected > 0;
  const color = isRejected ? theme.dangerColor : theme.warningColor;
  const title = isRejected
    ? t("offline.rejectedTitle", { count: rejected })
    : t("offline.pendingTitle", { count: pending.length });
  const subtitle = isRejected
    ? t("offline.rejectedSubtitle")
    : syncing
      ? t("offline.syncing")
      : t("offline.pendingSubtitle");

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}`}
      onPress={() => openSheet("unsentRecords", {})}
      style={({ pressed }) => [
        styles.banner,
        { borderColor: `${color}66`, backgroundColor: `${color}14` },
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.icon}>
        <Ionicons name={isRejected ? "alert-circle-outline" : "cloud-upload-outline"} size={19} color={color} />
      </View>
      <View style={styles.copyWrap}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.subtitle} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <View style={styles.actionWrap}>
        <Text style={[styles.action, { color }]}>{t("offline.open")}</Text>
        <Ionicons name="chevron-forward" size={17} color={color} />
      </View>
    </Pressable>
  );
});

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    banner: {
      minHeight: 58,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      marginHorizontal: 16,
      marginBottom: 8,
      paddingHorizontal: 11,
      paddingVertical: 8,
      borderRadius: 16,
      borderWidth: 1,
    },
    icon: {
      width: 36,
      height: 36,
      flexShrink: 0,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 12,
      backgroundColor: theme.surface,
    },
    copyWrap: { minWidth: 0, flex: 1, gap: 1 },
    title: { color: theme.text, fontSize: 13, lineHeight: 17, fontWeight: "800" },
    subtitle: { color: theme.textSecondary, fontSize: 11, lineHeight: 15 },
    actionWrap: { flexDirection: "row", alignItems: "center", gap: 2 },
    action: { fontSize: 10, lineHeight: 14, fontWeight: "800" },
    pressed: { opacity: 0.72 },
  });
