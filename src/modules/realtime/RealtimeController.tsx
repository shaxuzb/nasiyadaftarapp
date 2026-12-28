import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import NetInfo from "@react-native-community/netinfo";

import { useBottomSheet } from "../../bottom-sheet";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { useNetworkStatus } from "../../core/network/NetworkProvider";
import { getOrganizationQueryScope } from "../../core/query/organizationScope";
import { readChanges, setLive } from "../../core/query/liveChanges";
import { useTranslation } from "../../i18n";
import { getAuthSessionSync } from "../../services/authStorage";
import { requestChanges } from "../offline/state/syncStatus";
import { useIsServerDown } from "../offline/state/serverStatus";
import { createShopConnection } from "./shopConnection";
import { createShopHub } from "./shopHub";

/** A switch of shop is told once the server is done with it. */
const FOLLOW_AFTER_MS = 1_500;
/** After following, "changed" from the shop just left is not a new switch. */
const FOLLOW_AT_MOST_EVERY_MS = 60_000;

/**
 * Keeps the live connection while the app is in front, signed in and the
 * server answers. "changed" asks OfflineSyncController for the changes;
 * "shopChanged" (the account was moved to another shop on another phone, or
 * taken off this one) moves this phone too. Renders nothing.
 */
export function RealtimeController() {
  const { user, currentOrganization, organizations, refreshOrganizations, selectOrganization } = useAuth();
  const { status } = useNetworkStatus();
  const { closeSheet } = useBottomSheet();
  const { showToast } = useToast();
  const { t } = useTranslation();
  const serverDown = useIsServerDown();
  const [inFront, setInFront] = useState(AppState.currentState !== "background");

  // Wi-Fi to mobile data (or another Wi-Fi): the old connection is dead, though
  // nothing says so for half a minute. A new one is opened at once.
  const [network, setNetwork] = useState("");
  useEffect(
    () =>
      NetInfo.addEventListener(({ type, details }) => {
        const address = (details as { ipAddress?: unknown } | null)?.ipAddress;
        setNetwork(`${type} ${typeof address === "string" ? address : ""}`);
      }),
    [],
  );

  const { scope, enabled } = getOrganizationQueryScope(user?.id, currentOrganization?.id);
  const organizationId = enabled && typeof scope === "number" ? scope : null;
  const latest = useRef({ organizationId, organizations, refreshOrganizations, selectOrganization, closeSheet, showToast, t });
  latest.current = { organizationId, organizations, refreshOrganizations, selectOrganization, closeSheet, showToast, t };
  const followedAt = useRef(0);

  useEffect(() => {
    // iOS reports "inactive" for a moment (a call, the control centre): still in front.
    const subscription = AppState.addEventListener("change", (state) => setInFront(state !== "background"));
    return () => subscription.remove();
  }, []);

  const userId = user?.id ?? null;
  const wanted = inFront && userId !== null && organizationId !== null && status !== "offline" && !serverDown;

  useEffect(() => {
    if (!wanted || organizationId === null) return undefined;
    let followTimer: ReturnType<typeof setTimeout> | null = null;

    const follow = async (serverOrganizationId: number | null) => {
      const now = latest.current;
      if (now.organizationId !== organizationId || serverOrganizationId === organizationId) return;
      followedAt.current = Date.now();
      // What is being typed belongs to the shop that is left.
      now.closeSheet();
      try {
        if (serverOrganizationId === null) {
          await now.refreshOrganizations();
          return;
        }
        await now.selectOrganization(serverOrganizationId);
        const name = latest.current.organizations.find((item) => item.id === serverOrganizationId)?.name;
        now.showToast(now.t("organization.switchedElsewhere", { name: name ?? "" }), "info");
      } catch {
        await now.refreshOrganizations().catch(() => undefined);
      }
    };
    const followSoon = (serverOrganizationId: number | null) => {
      if (followTimer) clearTimeout(followTimer);
      followTimer = setTimeout(() => void follow(serverOrganizationId), FOLLOW_AFTER_MS);
    };

    const connection = createShopConnection({
      createHub: createShopHub,
      getToken: () => getAuthSessionSync()?.token ?? null,
      // Any request renews an expired token; this one is useful besides.
      renewToken: () => readChanges(organizationId),
      onLive: setLive,
      onChanged: (serverOrganizationId) => {
        if (serverOrganizationId === null || serverOrganizationId === organizationId) requestChanges();
        // The account was moved while this phone was away.
        else if (Date.now() - followedAt.current >= FOLLOW_AT_MOST_EVERY_MS) followSoon(serverOrganizationId);
      },
      onShopChanged: followSoon,
    });
    connection.start();
    return () => {
      if (followTimer) clearTimeout(followTimer);
      connection.stop();
    };
  }, [network, organizationId, userId, wanted]);

  return null;
}
