import React, { memo, useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { BottomSheetFlatList } from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useBottomSheetBackHandler } from "../../../bottom-sheet/useBottomSheetBackHandler";
import { useAuth } from "../../../context/AuthContext";
import { useTheme } from "../../../hooks/useTheme";
import { getLocalizedApiErrorMessage, useTranslation, type TranslateKey } from "../../../i18n";
import { ms } from "../../../theme/scale";
import type { AppTheme } from "../../../types";
import { useSmsProvider } from "../../client-sms/hooks/useSmsDevices";
import { useMoney } from "../../currency/hooks/useMoney";
import { AiMark } from "../components/AiVisuals";
import { OVERDUE_FILTERS, type OverdueClient, type OverdueFilter } from "./aiContract";
import type { useContact } from "./useContact";
import { useOverdueClients } from "./useOverdueClients";

const FILTER_KEYS: Record<OverdueFilter, TranslateKey> = {
  priority: "ai.analysis.listPriority",
  all: "ai.analysis.listAll",
  never_paid: "ai.analysis.listNever",
};

/**
 * Who is late, the ones to talk to first on top; ticked ones go to the SMS
 * screen, which asks before sending. Nobody is ticked at first: an SMS costs.
 */
export function OverdueList({ contact, onBack }: { contact: ReturnType<typeof useContact>; onBack(): void }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const money = useMoney();
  const { user } = useAuth();
  const [filter, setFilter] = useState<OverdueFilter>("priority");
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [selecting, setSelecting] = useState(false);
  const { clients, first, isPending, error, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } = useOverdueClients(filter);
  // The counts are the same on every filter: kept while the next one loads.
  const { first: known } = useOverdueClients("priority");
  const counts = (first ?? known)?.counts;
  // The shop's own phone spends nothing from the balance.
  const provider = useSmsProvider();
  const smsLeft = provider.data && provider.data.provider !== "own_device" ? (user?.subscription?.sms?.totalRemaining ?? null) : null;
  useBottomSheetBackHandler(true, onBack);

  const show = (next: OverdueFilter) => {
    setFilter(next);
    setSelected(new Set());
  };
  const toggle = useCallback(
    (id: number) =>
      setSelected((now) => {
        const next = new Set(now);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    [],
  );
  const everyone = clients.length > 0 && !hasNextPage && selected.size === clients.length;
  const selectAll = async () => {
    if (everyone) {
      setSelected(new Set());
      return;
    }
    if (selecting) return;
    setSelecting(true);
    // "All" means the ones further down as well, not only those already read.
    let ids = clients.map(({ id }) => id);
    let more = hasNextPage;
    while (more) {
      const read = await fetchNextPage();
      if (read.isError || !read.data) break;
      ids = read.data.pages.flatMap((page) => page.clients.map(({ id }) => id));
      more = read.hasNextPage;
    }
    setSelected(new Set(ids));
    setSelecting(false);
  };

  const { canSms, open, sms } = contact;
  const renderItem = useCallback(
    ({ item }: { item: OverdueClient }) => (
      <Row person={item} selectable={canSms} selected={selected.has(item.id)} onToggle={toggle} onOpen={open} styles={styles} theme={theme} />
    ),
    // `open` is new on every render but always does the same.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canSms, selected, styles, theme, toggle],
  );
  const share = filter === "priority" && first && first.total > 1 && first.prioritySharePercent ? Math.round(first.prioritySharePercent) : null;

  return (
    <View style={styles.root}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterRow}
        contentContainerStyle={styles.filters}
        accessibilityRole="tablist"
      >
        {OVERDUE_FILTERS.map((item) => {
          const on = item === filter;
          return (
            <Pressable
              key={item}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => show(item)}
              style={[styles.filter, on && styles.filterOn]}
            >
              <Text style={[styles.filterText, on && styles.filterTextOn]}>{t(FILTER_KEYS[item], { count: counts?.[item] ?? "" }).trim()}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <BottomSheetFlatList
        data={clients}
        keyExtractor={(item: OverdueClient) => String(item.id)}
        renderItem={renderItem}
        extraData={selected}
        style={styles.list}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
        }}
        ListHeaderComponent={
          clients.length && first ? (
            <View style={styles.top}>
              {share ? (
                <View style={styles.note}>
                  <AiMark size={28} />
                  <Text style={styles.noteText}>{t("ai.analysis.listShare", { percent: share, count: first.total })}</Text>
                </View>
              ) : null}
              <View style={styles.sum}>
                <Text style={[styles.small, styles.flex]}>
                  {t("ai.analysis.listTotal", { count: first.total, amount: money.format(first.overdueAmount) })}
                </Text>
                {canSms ? (
                  <Pressable accessibilityRole="button" disabled={selecting} onPress={() => void selectAll()} style={styles.selectAll}>
                    {selecting ? (
                      <ActivityIndicator size="small" color={theme.primary} />
                    ) : (
                      <Text style={styles.selectAllText}>{t(everyone ? "sms.cancelSelection" : "sms.selectAll")}</Text>
                    )}
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            {isPending ? (
              <ActivityIndicator color={theme.primary} />
            ) : error ? (
              <>
                <Text style={styles.emptyText}>{getLocalizedApiErrorMessage(error, "dueClients.loadError", t)}</Text>
                <Pressable accessibilityRole="button" onPress={() => void refetch()} style={styles.selectAll}>
                  <Text style={styles.selectAllText}>{t("ai.analysis.retry")}</Text>
                </Pressable>
              </>
            ) : (
              <Text style={styles.emptyText}>{t("ai.analysis.listEmpty")}</Text>
            )}
          </View>
        }
        ListFooterComponent={isFetchingNextPage ? <ActivityIndicator style={styles.more} color={theme.primary} /> : null}
      />

      {canSms && clients.length ? (
        <View style={[styles.footer, { paddingBottom: ms(12) + (insets.bottom ? 0 : ms(6)) }]}>
          <View style={styles.sum}>
            <Text style={[styles.count, styles.flex]}>{t("ai.analysis.selected", { count: selected.size })}</Text>
            {smsLeft !== null ? <Text style={styles.small}>{t("ai.analysis.smsLeft", { count: smsLeft })}</Text> : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !selected.size }}
            disabled={!selected.size}
            onPress={() => sms([...selected])}
            style={({ pressed }) => [styles.send, (pressed || !selected.size) && styles.dim]}
          >
            <Ionicons name="chatbox-outline" size={18} color="#FFFFFF" />
            <Text style={styles.sendText}>{t("ai.analysis.sendSms")}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

type Styles = ReturnType<typeof createStyles>;

const Row = memo(function Row({
  person,
  selectable,
  selected,
  onToggle,
  onOpen,
  styles,
  theme,
}: {
  person: OverdueClient;
  selectable: boolean;
  selected: boolean;
  onToggle(id: number): void;
  onOpen(id: number): void;
  styles: Styles;
  theme: AppTheme;
}) {
  const { t } = useTranslation();
  const money = useMoney();
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole={selectable ? "checkbox" : "button"}
        accessibilityState={selectable ? { checked: selected } : undefined}
        onPress={() => (selectable ? onToggle : onOpen)(person.id)}
        style={({ pressed }) => [styles.rowMain, pressed && styles.dim]}
      >
        {selectable ? (
          <View style={[styles.check, selected && styles.checkOn]}>{selected ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}</View>
        ) : null}
        <View style={styles.flex}>
          <Text style={styles.name} numberOfLines={1}>{person.fullName}</Text>
          {person.reason ? <Text style={styles.small}>{person.reason}</Text> : null}
        </View>
        <Text style={styles.amount}>{money.format(person.overdueAmount)}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("dueClients.openCustomer", { name: person.fullName })}
        onPress={() => onOpen(person.id)}
        style={({ pressed }) => [styles.open, pressed && styles.dim]}
      >
        <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
      </Pressable>
    </View>
  );
});

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    root: { flex: 1 },
    flex: { flex: 1, minWidth: 0 },
    dim: { opacity: 0.55 },
    small: { fontSize: ms(13), lineHeight: ms(18), color: theme.textSecondary },
    filterRow: { flexGrow: 0 },
    filters: { gap: ms(8), paddingHorizontal: ms(18), paddingTop: ms(4), paddingBottom: ms(10) },
    filter: { minHeight: ms(44), justifyContent: "center", paddingHorizontal: ms(13), borderRadius: ms(14), backgroundColor: theme.inputBackground },
    filterOn: { backgroundColor: theme.primaryFill },
    filterText: { fontSize: ms(14), fontWeight: "600", color: theme.text },
    filterTextOn: { color: "#FFFFFF" },
    list: { flex: 1 },
    content: { flexGrow: 1, paddingHorizontal: ms(18), paddingBottom: ms(12) },
    top: { gap: ms(4) },
    note: { flexDirection: "row", gap: ms(11), paddingHorizontal: ms(14), paddingVertical: ms(12), borderRadius: ms(16), backgroundColor: theme.warningBg },
    noteText: { flex: 1, minWidth: 0, fontSize: ms(15), lineHeight: ms(21), color: theme.text },
    sum: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: ms(10) },
    selectAll: { minHeight: ms(44), justifyContent: "center" },
    selectAllText: { fontSize: ms(14), fontWeight: "600", color: theme.primary },
    row: { flexDirection: "row", alignItems: "center", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border },
    rowMain: { flex: 1, minWidth: 0, minHeight: ms(60), flexDirection: "row", alignItems: "center", gap: ms(11), paddingVertical: ms(10) },
    check: { width: ms(24), height: ms(24), alignItems: "center", justifyContent: "center", borderRadius: ms(7), borderWidth: 2, borderColor: theme.textMuted },
    checkOn: { borderColor: theme.primaryFill, backgroundColor: theme.primaryFill },
    name: { fontSize: ms(16), lineHeight: ms(21), color: theme.text },
    amount: { fontSize: ms(15), lineHeight: ms(20), fontWeight: "700", color: theme.debtColor, fontVariant: ["tabular-nums"] },
    open: { width: ms(36), alignSelf: "stretch", alignItems: "flex-end", justifyContent: "center" },
    empty: { flex: 1, minHeight: ms(180), alignItems: "center", justifyContent: "center", gap: ms(6) },
    emptyText: { fontSize: ms(15), lineHeight: ms(21), textAlign: "center", color: theme.textSecondary },
    more: { paddingVertical: ms(14) },
    footer: { gap: ms(9), paddingHorizontal: ms(18), paddingTop: ms(12), borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
    count: { fontSize: ms(15), lineHeight: ms(20), fontWeight: "600", color: theme.text },
    send: { minHeight: ms(48), flexDirection: "row", alignItems: "center", justifyContent: "center", gap: ms(8), borderRadius: ms(14), backgroundColor: theme.primaryFill },
    sendText: { fontSize: ms(15), fontWeight: "600", color: "#FFFFFF" },
  });
