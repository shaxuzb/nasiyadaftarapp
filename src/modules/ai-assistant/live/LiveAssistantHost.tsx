import React, { useCallback, useEffect } from "react";

import { useBottomSheet, useIsBottomSheetOpen } from "../../../bottom-sheet";
import { useToast } from "../../../context/ToastContext";
import { useTranslation } from "../../../i18n";
import { openAssistantScreen } from "../services/assistantRoutes";
import type { AssistantScreen } from "../types";
import { LiveAssistantModal } from "./LiveAssistantModal";
import { setLiveMode, useLiveMode } from "./liveAssistantStore";
import { useWakeWordListener } from "../wake/useWakeWordListener";

const minimize = () => setLiveMode("minimized");
const end = () => setLiveMode("off");

/**
 * Keeps the live conversation for as long as it lasts, over every screen:
 * opening a screen for the user tucks it into the AI button instead of
 * ending it. Renders nothing while no conversation is on.
 */
export function LiveAssistantHost() {
  const mode = useLiveMode();
  const { closeSheet } = useBottomSheet();
  const sheetOpen = useIsBottomSheetOpen();
  const { showToast } = useToast();
  const { t } = useTranslation();
  // «Salom Qarz Daftar» starts a talk while none is on.
  useWakeWordListener(mode);
  // Locked, signed out or switched shop: the talk ends and does not come back by itself.
  useEffect(() => end, []);

  const navigate = useCallback(
    (screen: AssistantScreen, customerId?: number, params?: Record<string, unknown>) => {
      setLiveMode("minimized");
      if (sheetOpen) closeSheet();
      if (!openAssistantScreen(screen, customerId, params)) {
        showToast(t("ai.errors.screenUnavailable"), "info");
      }
    },
    [closeSheet, sheetOpen, showToast, t],
  );

  if (mode === "off") return null;
  return <LiveAssistantModal visible={mode === "open"} onMinimize={minimize} onClose={end} onNavigate={navigate} />;
}
