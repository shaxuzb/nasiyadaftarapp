import { VideoLessonButton } from "../modules/video-lessons/components/VideoLessonEntry";
import React, { useEffect, useMemo, useRef } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useNavigation, useRoute } from "@react-navigation/native";
import type {
  NativeStackNavigationProp,
} from "@react-navigation/native-stack";
import type { RouteProp } from "@react-navigation/native";
import { SafeAreaView } from "react-native-safe-area-context";
import { EmptyState } from "../components/EmptyState";
import { PrimaryButton } from "../components/PrimaryButton";
import { useToast } from "../context/ToastContext";
import { useTheme } from "../hooks/useTheme";
import { formatLocalizedDateTime, useTranslation } from "../i18n";
import {
  useMarkPushNotificationRead,
  usePushNotificationList,
} from "../modules/push/hooks/usePushQueries";
import { radius, spacing, typography } from "../theme";
import type { AppTheme, RootStackParamList } from "../types";
import type { PushNotification } from "../modules/push/types";
import { describeNotificationLink } from "../modules/push/services/notificationNavigation";
import { useFollowNotificationLink } from "../modules/push/hooks/useOpenNotification";
import { ms } from "../theme/scale";

type Navigation = NativeStackNavigationProp<RootStackParamList>;
type ScreenRoute = RouteProp<RootStackParamList, "Notifications">;

export function NotificationsScreen() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const navigation = useNavigation<Navigation>();
  const route = useRoute<ScreenRoute>();
  const { locale, t } = useTranslation();
  const { showToast } = useToast();
  const listRef = useRef<FlatList<PushNotification>>(null);
  const query = usePushNotificationList();
  const markRead = useMarkPushNotificationRead();
  const followLink = useFollowNotificationLink();
  const items = useMemo(
    () => query.data?.pages.flatMap((page) => page.results) ?? [],
    [query.data],
  );
  const highlightId = route.params?.highlightId;

  // Brought into view once per notification opened. Rerunning on every
  // change of the list (marking it read, the next page) pulled the user back
  // to it while they scrolled.
  const scrolledToRef = useRef<number | null>(null);
  useEffect(() => {
    if (!highlightId || scrolledToRef.current === highlightId) return;
    const index = items.findIndex((item) => item.id === highlightId);
    if (index < 0) return;
    const timeout = setTimeout(() => {
      scrolledToRef.current = highlightId;
      listRef.current?.scrollToIndex({ index, animated: true });
    }, 80);
    return () => clearTimeout(timeout);
  }, [highlightId, items]);

  const renderItem = ({ item }: { item: PushNotification }) => {
    const linkInfo = describeNotificationLink(item.link);

    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.title}. ${item.body}`}
        accessibilityHint={linkInfo ? t("notifications.openLinkHint") : undefined}
        onPress={() => {
          if (!item.isRead) {
            markRead.mutate(item.id, {
              onError: () => showToast(t("notifications.readError"), "error"),
            });
          }
          // No link is the ordinary case: the tap only marks it read. A link
          // the app could not follow must say so, or the tap looks broken.
          const link = item.link;
          if (!link) return;
          void followLink(link).then((opened) => {
            if (opened) return;
            const message = t("notifications.linkOpenError");
            // While developing, show what actually arrived: a missing scheme or
            // an http:// address is the usual reason.
            showToast(__DEV__ ? `${message}: ${link}` : message, "error");
          });
        }}
        style={({ pressed }) => [
          styles.row,
          !item.isRead && styles.unreadRow,
          pressed && styles.pressed,
        ]}
      >
        <View style={[styles.icon, !item.isRead && styles.unreadIcon]}>
          <Ionicons
            name={item.isRead ? "notifications-outline" : "notifications"}
            size={20}
            color={theme.primary}
          />
        </View>
        <View style={styles.copy}>
          <View style={styles.titleLine}>
            <Text numberOfLines={1} style={styles.title}>
              {item.title || t("notifications.screenTitle")}
            </Text>
            {!item.isRead ? <View style={styles.dot} /> : null}
          </View>
          <Text style={styles.body}>{item.body}</Text>
          <Text style={styles.date}>
            {formatLocalizedDateTime(item.createdDate, locale)}
          </Text>
          {/* Says in words that the card leads somewhere, and where. The whole
              card is the button; this is what makes that visible. */}
          {linkInfo ? (
            <View style={styles.linkAction}>
              <Ionicons
                name={linkInfo.kind === "external" ? "open-outline" : "arrow-forward"}
                size={15}
                color={theme.primary}
              />
              <Text style={styles.linkActionText} numberOfLines={1}>
                {t("notifications.openLink")}
              </Text>
              {linkInfo.kind === "external" && linkInfo.host ? (
                <Text style={styles.linkHost} numberOfLines={1}>
                  {linkInfo.host}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>
      </Pressable>
    );
  };

  const content =
    query.isPending && !items.length ? (
      <View style={styles.center}>
        <ActivityIndicator color={theme.primary} />
        <Text style={styles.muted}>{t("notifications.loading")}</Text>
      </View>
    ) : query.isError && !items.length ? (
      <View style={styles.center}>
        <EmptyState
          iconName="cloud-offline-outline"
          title={t("notifications.loadError")}
          description={t("common.retryDescription")}
          action={
            <PrimaryButton
              label={t("notifications.retry")}
              onPress={() => void query.refetch()}
            />
          }
        />
      </View>
    ) : (
      <FlatList
        ref={listRef}
        data={items}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderItem}
        contentContainerStyle={[styles.list, !items.length && styles.listEmpty]}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={5}
        refreshControl={
          <RefreshControl
            refreshing={query.isRefetching}
            onRefresh={() => void query.refetch()}
            tintColor={theme.primary}
          />
        }
        onEndReached={() => {
          if (query.hasNextPage && !query.isFetchingNextPage) {
            void query.fetchNextPage();
          }
        }}
        onEndReachedThreshold={0.45}
        onScrollToIndexFailed={({ index }) => {
          listRef.current?.scrollToOffset({ offset: Math.max(index * 84, 0) });
        }}
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <EmptyState
              iconName="notifications-off-outline"
              title={t("notifications.emptyTitle")}
              description={t("notifications.emptyDescription")}
            />
          </View>
        }
        ListFooterComponent={
          query.isFetchingNextPage ? (
            <ActivityIndicator color={theme.primary} style={styles.footer} />
          ) : null
        }
        showsVerticalScrollIndicator={false}
      />
    );

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.back")}
          onPress={() => navigation.goBack()}
          style={styles.headerButton}
        >
          <Ionicons name="arrow-back" size={23} color={theme.text} />
        </Pressable>
        <Text style={styles.headerTitle}>{t("notifications.screenTitle")}</Text>
        <VideoLessonButton code="notifications" />
        <View style={styles.headerButton} />
      </View>
      {content}
    </SafeAreaView>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: theme.background },
    header: {
      minHeight: ms(50),
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: spacing.sm,
    },
    headerButton: {
      width: ms(41),
      height: ms(41),
      alignItems: "center",
      justifyContent: "center",
    },
    headerTitle: {
      flex: 1,
      textAlign: "center",
      ...typography.headingLarge,
      color: theme.text,
    },
    list: { paddingHorizontal: spacing.md, paddingBottom: spacing.xl },
    listEmpty: { flexGrow: 1 },
    row: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: spacing.sm,
      padding: spacing.sm,
      marginBottom: spacing.sm,
      borderRadius: radius.lg,
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.border,
    },
    unreadRow: { borderColor: theme.primary, backgroundColor: theme.inputBackground },
    icon: {
      width: ms(39),
      height: ms(39),
      borderRadius: ms(13),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.inputBackground,
    },
    unreadIcon: { backgroundColor: theme.primaryLight },
    copy: { flex: 1, minWidth: 0, gap: ms(3) },
    titleLine: { flexDirection: "row", alignItems: "center", gap: ms(6) },
    linkAction: {
      alignSelf: "flex-start",
      maxWidth: "100%",
      minHeight: ms(32),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(6),
      marginTop: ms(6),
      paddingHorizontal: ms(11),
      borderRadius: radius.full,
      backgroundColor: theme.primaryLight,
    },
    linkActionText: {
      ...typography.caption,
      color: theme.primary,
      fontWeight: "700",
    },
    linkHost: {
      flexShrink: 1,
      ...typography.caption,
      color: theme.textSecondary,
    },
    title: { flex: 1, ...typography.bodyMedium, color: theme.text, fontWeight: "800" },
    body: { ...typography.bodySmall, color: theme.textSecondary },
    date: { ...typography.caption, color: theme.textMuted },
    dot: { width: ms(8), height: ms(8), borderRadius: ms(4), backgroundColor: theme.primaryFill },
    center: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.lg },
    muted: { ...typography.caption, color: theme.textMuted },
    emptyWrap: { flex: 1, minHeight: ms(324), justifyContent: "center" },
    footer: { paddingVertical: spacing.md },
    pressed: { opacity: 0.72 },
  });
