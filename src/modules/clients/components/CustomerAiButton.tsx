import React, { memo, useCallback, useMemo, useRef, useState } from "react";
import { Keyboard, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { KeyboardController } from "react-native-keyboard-controller";
import Ionicons from "@expo/vector-icons/Ionicons";
import { BottomSheetBackdrop, BottomSheetModal, type BottomSheetBackdropProps } from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useBottomSheet, useBottomSheetBackHandler } from "../../../bottom-sheet";
import { useDismissSheetOnAppLock } from "../../../bottom-sheet/useDismissSheetOnAppLock";
import { useSheetFrameStyle } from "../../../hooks/useSheetFrameStyle";
import { useTheme } from "../../../hooks/useTheme";
import { useTranslation } from "../../../i18n";
import type { AppTheme } from "../../../types";
import { hapticTap } from "../../../utils/haptics";
import { DebtAnalysisSheet } from "../../ai-assistant/backend/DebtAnalysisSheet";
import { AiMark } from "../../ai-assistant/components/AiVisuals";
import { useAiAvailability } from "../../ai-assistant/backend/useAiAvailability";
import { useCustomerInsight } from "../hooks/useCustomerInsight";
import { insightLevelLabel, insightLook, insightReason } from "./CustomerInsightRow";
import { CustomerInsightSheet } from "./CustomerInsightSheet";
import { ms } from "../../../theme/scale";

const SNAP_POINTS = ["92%"];
const noLock = () => undefined;

/**
 * What is known about the customer as one small button, for a form with no
 * room to spare. It opens the whole of it on top, leaving the form under it
 * exactly as it was: the backend's analysis, or the phone's own summary on a
 * server without the assistant.
 */
export const CustomerAiButton = memo(function CustomerAiButton({
  customerId,
  customerName,
  balance,
  blacklisted,
  disabled,
  style,
}: {
  customerId: number;
  customerName: string;
  balance: number;
  blacklisted: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const sheetFrame = useSheetFrameStyle();
  const { openSheet } = useBottomSheet();
  const sheetRef = useRef<BottomSheetModal>(null);
  const sheet = useDismissSheetOnAppLock(sheetRef);
  // Rendered only while up: nothing to lay out or ask for until then.
  const [open, setOpen] = useState(false);
  // A customer only the phone has yet cannot be analysed by the server.
  const analysis = useAiAvailability().clientAnalysis && customerId > 0;
  const insight = useCustomerInsight(analysis ? 0 : customerId, blacklisted);

  const show = useCallback(() => {
    hapticTap();
    Keyboard.dismiss();
    void KeyboardController.dismiss();
    setOpen(true);
    sheet.present();
  }, [sheet]);

  // Android back closes this sheet, not the form under it.
  useBottomSheetBackHandler(open, sheet.dismiss);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} opacity={0.35} />
    ),
    [],
  );

  if (!analysis && !insight) return null;
  const look =
    analysis || !insight
      ? { color: theme.primary, tint: theme.primaryLight, icon: "sparkles" as const }
      : insightLook(insight.level, theme);
  const title = t(analysis ? "ai.analysis.title" : "insight.title");

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          analysis || !insight ? title : `${title}: ${insightLevelLabel(insight.level, t)}. ${insightReason(insight, t)}`
        }
        accessibilityHint={t("insight.open")}
        disabled={disabled}
        hitSlop={4}
        onPress={show}
        style={({ pressed }) => [styles.button, { backgroundColor: look.tint }, pressed && styles.pressed, style]}
      >
        {analysis || !insight ? (
          <AiMark size={20} />
        ) : (
          <View style={[styles.mark, { backgroundColor: look.color }]}>
            <Ionicons name={look.icon} size={11} color="#ffffff" />
          </View>
        )}
        <Text style={[styles.text, { color: look.color }]} numberOfLines={1}>
          {title}
        </Text>
        <Ionicons name="chevron-forward" size={13} color={look.color} />
      </Pressable>

      <BottomSheetModal
        ref={sheetRef}
        style={sheetFrame}
        index={0}
        snapPoints={SNAP_POINTS}
        enablePanDownToClose
        stackBehavior="push"
        topInset={insets.top}
        backdropComponent={renderBackdrop}
        onDismiss={() => {
          setOpen(false);
          sheet.handleDismissed();
        }}
        backgroundStyle={{ backgroundColor: theme.surface }}
        handleIndicatorStyle={{ backgroundColor: theme.textMuted }}
      >
        {open ? (
          <View style={[styles.sheet, { paddingBottom: insets.bottom }]}>
            {analysis ? (
              <DebtAnalysisSheet
                closeSheet={sheet.dismiss}
                setDismissLocked={noLock}
                openSheet={openSheet}
                props={{ target: { kind: "client", id: customerId, name: customerName } }}
              />
            ) : insight ? (
              <CustomerInsightSheet
                closeSheet={sheet.dismiss}
                setDismissLocked={noLock}
                openSheet={openSheet}
                props={{ insight, customerName, balance }}
              />
            ) : null}
          </View>
        ) : null}
      </BottomSheetModal>
    </>
  );
});

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    button: {
      minHeight: ms(32),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(5),
      paddingLeft: ms(5),
      paddingRight: ms(7),
      borderRadius: ms(9),
      alignSelf: "flex-start",
    },
    pressed: { opacity: 0.75 },
    mark: {
      width: ms(18),
      height: ms(18),
      borderRadius: ms(9),
      alignItems: "center",
      justifyContent: "center",
    },
    text: { fontSize: ms(12), fontWeight: "800" },
    sheet: { flex: 1, backgroundColor: theme.surface },
  });
}
