import React, {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  googleAccount,
  linkAppleProfile,
  linkGoogleProfile,
  logoutAccount,
  confirmPhoneAuth,
  confirmProfilePhone,
  selectOrganizationAccount,
} from "../modules/auth/services/authService";
import { appleAccount } from "../modules/auth/services/appleAuthApi";
import {
  clearAuthSession,
  getAuthSessionSync,
  getOrCreateUniqueId,
  hydrateAuthSession,
  setAuthSession,
  updateAuthUserInSession,
} from "../modules/auth/services/authService";
import {
  AppleLoginRequest,
  AuthResponse,
  AuthUser,
  GoogleLoginRequest,
  OrganizationSelectResponse,
} from "../modules/auth/types";
import { setForbiddenHandler, setUnauthorizedHandler } from "../services/axiosService";
import {
  createOrganization,
  getCurrentOrganization,
  getManualOrganizations,
} from "../modules/organization/services/organizationService";
import {
  OrganizationMembership,
  OrganizationRequest,
  OrganizationResponse,
} from "../modules/organization/types";
import { getCurrentSubscription } from "../modules/subscription/services/subscriptionService";
import { canCreateOrganization } from "../modules/subscription/utils/entitlements";
import { clearPaymentLifecycleForUser } from "../modules/payments/services/paymentStorage";
import { clearPinForUser } from "../modules/pin-auth/services/pinStorage";
import {
  clearOrganizationQueries,
  invalidateAccountDependentQueries,
} from "../core/query/queryInvalidation";
import { queryClient } from "../core/query/queryClient";
import { queryKeys } from "../core/query/queryKeys";
import {
  getOrganizationSelectionBackAction,
  organizationsToUse,
  savedOrganization,
} from "./organizationSelection";
import { unregisterPushDevice } from "../modules/push/services/pushService";
import { createOrganizationLimitError } from "../i18n/apiErrors";
import {
  countOwnOrganizations,
  getCurrentOrganizationRole,
} from "../modules/organization/utils/organizationRole";
import type { CurrentSubscription } from "../modules/subscription/types";

/**
 * GET /subscriptions/current is the user's own plan. In their own shop it is
 * also the plan in force; in a shop they work in as staff the owner's plan is
 * (it came with the select answer) and is left as it is.
 */
/**
 * A refreshed list that does not say whether a shop is "faqat ko'rish" keeps
 * what the previous list (or the sign-in answer) said: never shown as working
 * because one answer left the field out.
 */
function keepKnownAccess(
  next: OrganizationMembership[],
  previous: OrganizationMembership[] | undefined,
): OrganizationMembership[] {
  if (!previous?.length) return next;
  const known = new Map(previous.map((item) => [item.id, item.isReadOnly]));
  return next.map((item) =>
    item.isReadOnly === undefined && known.get(item.id) !== undefined
      ? { ...item, isReadOnly: known.get(item.id) }
      : item,
  );
}

function withOwnSubscription(user: AuthUser, own: CurrentSubscription): AuthUser {
  const current = user.organizations?.find((item) => item.id === user.organizationId) ?? null;
  const staff = getCurrentOrganizationRole(user, current) === "staff";
  return { ...user, ownSubscription: own, ...(staff ? {} : { subscription: own }) };
}
import { clearSavedData } from "../modules/offline/db/savedDataRepository";
import { markCurrencySetupPending } from "../modules/currency/state/currencySetup";

interface AuthContextValue {
  user: AuthUser | null;
  organizations: OrganizationMembership[];
  currentOrganization: OrganizationMembership | null;
  isBootstrapping: boolean;
  isOrganizationLoading: boolean;
  loginWithPhoneCode: (phoneNumber: string, code: string) => Promise<void>;
  linkPhoneWithCode: (phoneNumber: string, code: string) => Promise<void>;
  loginWithGoogleIdToken: (idToken: string) => Promise<void>;
  loginWithAppleCredential: (payload: AppleLoginRequest) => Promise<void>;
  linkGoogleAccount: (idToken: string) => Promise<void>;
  linkAppleAccount: (identityToken: string) => Promise<void>;
  createOrganizationForCurrentUser: (
    payload: OrganizationRequest,
  ) => Promise<void>;
  refreshOrganizations: () => Promise<void>;
  /** The organization as the server now has it (a new currency, say): on screen and kept on the phone. */
  applyOrganizationUpdate: (organization: OrganizationResponse) => Promise<void>;
  refreshSubscription: () => Promise<void>;
  selectOrganization: (organizationId: number) => Promise<void>;
  /** `returnTab`: the tab to come back to if the choice is cancelled. */
  openOrganizationSelector: (returnTab?: OrganizationSelectionReturnTab) => Promise<void>;
  cancelOrganizationSelection: () => Promise<void>;
  organizationSelectionReturnTab: OrganizationSelectionReturnTab | null;
  updateUserProfile: (patch: Partial<AuthUser>) => Promise<void>;
  logout: (options?: LogoutOptions) => Promise<void>;
}

/** Where the organization choice was opened from: Settings, or the customers' quick menu. */
export type OrganizationSelectionReturnTab = "Settings" | "Customers";

export interface LogoutOptions {
  /**
   * Keeps the device PIN in place. Set when the session ended on its own — an
   * expired refresh token or a revoked session — rather than because the user
   * asked to sign out. Wiping the PIN there would make a dropped connection
   * look like a security event and force the owner to set it up again.
   */
  preservePin?: boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function getSelectedOrganization(
  organizations: OrganizationMembership[],
  organizationId?: number | null,
): OrganizationMembership | null {
  if (typeof organizationId !== "number") return null;
  return (
    organizations.find((organization) => organization.id === organizationId) ??
    null
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [organizations, setOrganizations] = useState<OrganizationMembership[]>(
    [],
  );
  const [currentOrganization, setCurrentOrganization] =
    useState<OrganizationMembership | null>(null);
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [isOrganizationLoading, setIsOrganizationLoading] = useState(false);
  const previousOrganizationRef = useRef<OrganizationMembership | null>(null);
  const selectionOpenedFromRef = useRef<OrganizationSelectionReturnTab>("Settings");
  const [organizationSelectionReturnTab, setOrganizationSelectionReturnTab] =
    useState<OrganizationSelectionReturnTab | null>(null);

  const persistUser = useCallback(async (nextUser: AuthUser) => {
    // A refresh mostly brings back what is already there (the same plan, the
    // same organizations). A new user object re-renders everything that reads
    // it, so an unchanged one is neither written nor set.
    const serialized = JSON.stringify(nextUser);
    const session = getAuthSessionSync() ?? (await hydrateAuthSession());
    // An answer that lands after signing out, or after another account
    // signed in, belongs to nobody on screen and must not bring them back.
    if (!session || session.user?.id !== nextUser.id) return;
    if (JSON.stringify(session.user) !== serialized) {
      await setAuthSession({ ...session, user: nextUser });
    }
    setUser((current) =>
      !current || current.id !== nextUser.id
        ? current
        : JSON.stringify(current) === serialized
          ? current
          : nextUser,
    );
  }, []);

  const updateUserProfile = useCallback(async (patch: Partial<AuthUser>) => {
    const updatedSession = await updateAuthUserInSession(patch);
    if (updatedSession) {
      setUser(updatedSession.user);
    } else {
      setUser((current) => (current ? { ...current, ...patch } : current));
    }

    await invalidateAccountDependentQueries();
  }, []);

  const syncSubscription = useCallback(
    async (baseUser: AuthUser) => {
      try {
        const subscription = await getCurrentSubscription();
        queryClient.setQueryData(
          queryKeys.subscriptionCurrent(baseUser.id),
          subscription,
        );
        await persistUser(withOwnSubscription(baseUser, subscription));
      } catch (error) {
        if (__DEV__) console.warn("Subscription refresh failed", error);
      }
    },
    [persistUser],
  );

  // The organization as the server now has it, laid over the one in the app:
  // in the list, as the current one, and in the account kept on the phone, so
  // its currency is right offline too. Only what the answer says is changed.
  const applyOrganizationUpdate = useCallback(
    async (update: OrganizationResponse) => {
      const changes: Partial<OrganizationMembership> = {};
      for (const [key, value] of Object.entries(update)) {
        if (value !== undefined && value !== null) (changes as Record<string, unknown>)[key] = value;
      }
      if (typeof changes.currencyCode === "string") changes.currencyCode = changes.currencyCode.trim().toUpperCase();
      const merge = (organization: OrganizationMembership) =>
        organization.id === update.id ? { ...organization, ...changes } : organization;

      setOrganizations((list) => list.map(merge));
      setCurrentOrganization((current) => (current && current.id === update.id ? merge(current) : current));
      const session = getAuthSessionSync() ?? (await hydrateAuthSession());
      const base = session?.user;
      if (!base) return;
      await persistUser({ ...base, organizations: (base.organizations ?? []).map(merge) });
    },
    [persistUser],
  );

  // The organization list (/manual/organizations) may not say the currency;
  // GET /organizations/current always does. Asked once, only when missing, and
  // kept with the organization from then on. A failure leaves the sum shown.
  const fillOrganizationCurrency = useCallback(
    (organization: OrganizationMembership) => {
      if (organization.currencyCode) return;
      void getCurrentOrganization()
        .then((current) => {
          if (current?.id === organization.id && current.currencyCode) {
            return applyOrganizationUpdate({ id: current.id, name: current.name, currencyCode: current.currencyCode });
          }
          return undefined;
        })
        .catch(() => undefined);
    },
    [applyOrganizationUpdate],
  );

  const applyOrganizationSelection = useCallback(
    async (
      baseUser: AuthUser,
      availableOrganizations: OrganizationMembership[],
      organizationId: number,
    ) => {
      const selected = getSelectedOrganization(
        availableOrganizations,
        organizationId,
      );
      if (!selected) {
        throw new Error("Tanlangan tashkilot topilmadi");
      }

      const response: OrganizationSelectResponse =
        (await selectOrganizationAccount(organizationId)) ?? {};
      const nextOrganizations =
        response.user?.organizations ?? availableOrganizations;
      const nextUser: AuthUser = {
        ...baseUser,
        ...response.user,
        organizations: nextOrganizations,
        hasOrganization: true,
        organizationId,
        organizationName: selected.name,
      };
      const session = getAuthSessionSync() ?? (await hydrateAuthSession());

      if (session) {
        await setAuthSession({
          ...session,
          token: response.token ?? session.token,
          refreshToken: response.refreshToken ?? session.refreshToken,
          user: nextUser,
        });
      }

      clearOrganizationQueries();
      setOrganizations(nextOrganizations);
      previousOrganizationRef.current = null;
      setOrganizationSelectionReturnTab(null);
      setCurrentOrganization(selected);
      setUser(nextUser);
      fillOrganizationCurrency(selected);
    },
    [fillOrganizationCurrency],
  );

  const resolveOrganizations = useCallback(
    // `silent` refreshes the list behind a screen that is already showing.
    // The loading flag replaces the whole navigator with a spinner, which is
    // right while signing in but, on a refresh, unmounted every screen, lost
    // where the user was and refetched everything.
    async (baseUser: AuthUser, { silent = false }: { silent?: boolean } = {}) => {
      if (!silent) setIsOrganizationLoading(true);
      try {
        let availableOrganizations: OrganizationMembership[];
        try {
          availableOrganizations = organizationsToUse(
            keepKnownAccess(await getManualOrganizations(), baseUser.organizations),
            baseUser.organizations,
          );
        } catch (error) {
          if (baseUser.organizations?.length) {
            availableOrganizations = baseUser.organizations;
          } else {
            throw error;
          }
        }

        setOrganizations(availableOrganizations);
        const selected = getSelectedOrganization(
          availableOrganizations,
          baseUser.organizationId,
        );

        if (selected) {
          setCurrentOrganization(selected);
          await persistUser({
            ...baseUser,
            organizations: availableOrganizations,
            hasOrganization: true,
            organizationName: selected.name,
          });
          fillOrganizationCurrency(selected);
          return;
        }

        if (availableOrganizations.length === 1) {
          await applyOrganizationSelection(
            baseUser,
            availableOrganizations,
            availableOrganizations[0].id,
          );
          return;
        }

        setCurrentOrganization(null);
        await persistUser({
          ...baseUser,
          organizations: availableOrganizations,
          organizationId: null,
          organizationName: null,
          hasOrganization:
            baseUser.hasOrganization === true ||
            availableOrganizations.length > 0,
        });
      } finally {
        if (!silent) setIsOrganizationLoading(false);
      }
    },
    [applyOrganizationSelection, fillOrganizationCurrency, persistUser],
  );

  const completeAuth = useCallback(
    async (response: AuthResponse) => {
      const uniqueId = await getOrCreateUniqueId();
      const authenticatedUser: AuthUser = {
        ...response.user,
        organizations: response.user.organizations ?? [],
      };

      await setAuthSession({
        token: response.token,
        refreshToken: response.refreshToken,
        user: authenticatedUser,
        uniqueId,
      });
      setUser(authenticatedUser);
      setOrganizations(authenticatedUser.organizations ?? []);
      setCurrentOrganization(null);
      try {
        await resolveOrganizations(authenticatedUser);
      } catch (error) {
        // The shops could not be read (no connection, the server down). The
        // shop the sign-in named is used; with none, sign-in is undone, so the
        // user is never left half signed in on "create a shop".
        const named = savedOrganization(authenticatedUser);
        if (!named) {
          await clearAuthSession();
          setOrganizations([]);
          setUser(null);
          throw error;
        }
        setCurrentOrganization(named);
        fillOrganizationCurrency(named);
      }
      await syncSubscription(getAuthSessionSync()?.user ?? authenticatedUser);
    },
    [fillOrganizationCurrency, resolveOrganizations, syncSubscription],
  );

  const refreshOrganizations = useCallback(async () => {
    if (!user) return;
    await resolveOrganizations(user, { silent: true });
  }, [resolveOrganizations, user]);

  const refreshSubscription = useCallback(async () => {
    if (!user) return;
    const subscription = await getCurrentSubscription();
    queryClient.setQueryData(
      queryKeys.subscriptionCurrent(user.id),
      subscription,
    );
    const nextUser = withOwnSubscription(user, subscription);
    await persistUser(nextUser);
    // Premium bought or ended: which shops are "faqat ko'rish" changes with it,
    // at once and without leaving the screen.
    const previous = user.ownSubscription ?? user.subscription;
    if (previous?.planCode !== subscription.planCode || previous?.endAt !== subscription.endAt) {
      await resolveOrganizations(nextUser, { silent: true }).catch(() => undefined);
    }
  }, [persistUser, resolveOrganizations, user]);

  const selectOrganization = useCallback(
    async (organizationId: number) => {
      if (!user) throw new Error("Tashkilotni tanlash uchun tizimga kiring");

      setIsOrganizationLoading(true);
      try {
        let availableOrganizations = organizations;
        if (!getSelectedOrganization(availableOrganizations, organizationId)) {
          availableOrganizations = await getManualOrganizations();
          setOrganizations(availableOrganizations);
        }
        await applyOrganizationSelection(
          user,
          availableOrganizations,
          organizationId,
        );
      } finally {
        setIsOrganizationLoading(false);
      }
    },
    [applyOrganizationSelection, organizations, user],
  );

  const openOrganizationSelector = useCallback(async (returnTab: OrganizationSelectionReturnTab = "Settings") => {
    if (!user) return;
    previousOrganizationRef.current = currentOrganization;
    selectionOpenedFromRef.current = returnTab;
    setOrganizationSelectionReturnTab(currentOrganization ? returnTab : null);
    setCurrentOrganization(null);
    await updateUserProfile({ organizationId: null, organizationName: null });
  }, [currentOrganization, updateUserProfile, user]);

  const createOrganizationForCurrentUser = useCallback(
    async (payload: OrganizationRequest) => {
      if (!user) throw new Error("Tashkilot yaratish uchun tizimga kiring");

      // Only the user's own shops count against their own plan; shops they
      // work in as staff never do.
      const existingOrganizations = await getManualOrganizations();
      const ownPlan = user.ownSubscription ?? user.subscription;
      if (!canCreateOrganization(ownPlan, countOwnOrganizations(existingOrganizations))) {
        throw createOrganizationLimitError(ownPlan?.maxOrganizations ?? 0);
      }

      const created = await createOrganization(payload);
      clearOrganizationQueries();
      const availableOrganizations = await getManualOrganizations();
      const target =
        (created &&
          getSelectedOrganization(availableOrganizations, created.id)) ||
        availableOrganizations.find(
          (organization) =>
            organization.name.trim().toLocaleLowerCase() ===
            payload.name.trim().toLocaleLowerCase(),
        );

      if (!target) {
        throw new Error("Yaratilgan tashkilotni aniqlab bo'lmadi");
      }

      setOrganizations(availableOrganizations);
      // Its currency is asked for once, as soon as it opens (before its
      // screens show amounts).
      await markCurrencySetupPending(user.id, target.id);
      setIsOrganizationLoading(true);
      try {
        await applyOrganizationSelection(
          user,
          availableOrganizations,
          target.id,
        );
      } finally {
        setIsOrganizationLoading(false);
      }
    },
    [applyOrganizationSelection, user],
  );

  const logout = useCallback(async (options?: LogoutOptions) => {
    const session = getAuthSessionSync() ?? (await hydrateAuthSession());
    const paymentUserId = user?.id ?? session?.user.id ?? null;

    if (session?.uniqueId) {
      void unregisterPushDevice(session.uniqueId).catch(() => undefined);
    }

    if (session?.refreshToken && session.uniqueId) {
      try {
        await logoutAccount({
          refreshToken: session.refreshToken,
          uniqueId: session.uniqueId,
        });
      } catch {
        // Local credentials must still be cleared when the logout request fails.
      }
    }

    if (paymentUserId) {
      await clearPaymentLifecycleForUser(paymentUserId).catch(() => undefined);
      if (!options?.preservePin) {
        await clearPinForUser(paymentUserId).catch(() => undefined);
      }
    }
    queryClient.removeQueries({ queryKey: queryKeys.paymentsRoot() });
    queryClient.removeQueries({ queryKey: ["push"] });
    clearOrganizationQueries();
    // The copy of customers and debts kept on the phone goes with the account.
    await clearSavedData();
    await clearAuthSession();
    previousOrganizationRef.current = null;
    setOrganizationSelectionReturnTab(null);
    setCurrentOrganization(null);
    setOrganizations([]);
    setUser(null);
  }, [user]);

  const cancelOrganizationSelection = useCallback(async () => {
    const action = getOrganizationSelectionBackAction(
      previousOrganizationRef.current,
    );
    previousOrganizationRef.current = null;

    if (action.type === "logout") {
      setOrganizationSelectionReturnTab(null);
      await logout();
      return;
    }

    setOrganizationSelectionReturnTab(selectionOpenedFromRef.current);
    setCurrentOrganization(action.organization);
    await updateUserProfile({
      organizationId: action.organization.id,
      organizationName: action.organization.name,
      hasOrganization: true,
    });
  }, [logout, updateUserProfile]);

  const loginWithPhoneCode = useCallback(
    async (phoneNumber: string, code: string) => {
      const response = await confirmPhoneAuth({ phoneNumber, code });
      await completeAuth(response);
    },
    [completeAuth],
  );

  // Linking a phone changes the account, not the organization. It used to go
  // through completeAuth, which replays sign-in: the organization was cleared,
  // the navigator fell back to its loading screen and came back on Customers,
  // so the user lost the screen they were on and the action they had started.
  const linkPhoneWithCode = useCallback(
    async (phoneNumber: string, code: string) => {
      if (!user) throw new Error("Raqamni biriktirish uchun tizimga kiring");

      const response = await confirmProfilePhone({ phoneNumber, code });
      const session = getAuthSessionSync() ?? (await hydrateAuthSession());
      const uniqueId = session?.uniqueId ?? (await getOrCreateUniqueId());
      let token = response.token || session?.token || "";
      let refreshToken = response.refreshToken || session?.refreshToken || "";
      let nextUser: AuthUser = { ...user, ...response.user };
      await setAuthSession({ token, refreshToken, user: nextUser, uniqueId });

      // Sign-in asks for an organization-scoped token when the one it got is
      // for another organization; do the same, quietly, for the current one.
      if (
        currentOrganization &&
        response.user?.organizationId !== currentOrganization.id
      ) {
        const scoped: OrganizationSelectResponse =
          (await selectOrganizationAccount(currentOrganization.id)) ?? {};
        token = scoped.token ?? token;
        refreshToken = scoped.refreshToken ?? refreshToken;
        nextUser = { ...nextUser, ...scoped.user };
      }

      // The phone just confirmed is the account's phone, whatever the later
      // responses carry; an organization response can hold it as null.
      nextUser = {
        ...nextUser,
        organizations: nextUser.organizations ?? user.organizations,
        ...(currentOrganization
          ? {
              hasOrganization: true,
              organizationId: currentOrganization.id,
              organizationName: currentOrganization.name,
            }
          : {}),
        phoneNumber: response.user?.phoneNumber?.trim() || phoneNumber,
        hasPhoneNumber: true,
        phoneVerified: true,
        // A phone does not change the plan; keep the one already synced.
        subscription: user.subscription ?? nextUser.subscription,
      };
      await setAuthSession({ token, refreshToken, user: nextUser, uniqueId });
      setUser(nextUser);

      // Who may send SMS depends on this phone, so the SMS lists refetch.
      await queryClient.invalidateQueries({
        queryKey: queryKeys.clientSmsRoot(),
      });
    },
    [currentOrganization, user],
  );

  const loginWithGoogleIdToken = useCallback(
    async (idToken: string) => {
      const payload: GoogleLoginRequest = { idToken };
      const response = await googleAccount(payload);
      await completeAuth(response);
    },
    [completeAuth],
  );

  const loginWithAppleCredential = useCallback(
    async (payload: AppleLoginRequest) => {
      const response = await appleAccount(payload);
      await completeAuth(response);
    },
    [completeAuth],
  );

  const linkGoogleAccount = useCallback(
    async (idToken: string) => {
      const response = await linkGoogleProfile({ idToken });
      await completeAuth(response);
    },
    [completeAuth],
  );

  const linkAppleAccount = useCallback(
    async (identityToken: string) => {
      const response = await linkAppleProfile({ identityToken });
      await completeAuth(response);
    },
    [completeAuth],
  );

  useEffect(() => {
    let active = true;

    (async () => {
      let restored: AuthUser | null = null;
      try {
        const session = await hydrateAuthSession();
        await getOrCreateUniqueId();
        if (!active) return;

        if (session?.user) {
          restored = session.user;
          setUser(session.user);
          setOrganizations(session.user.organizations ?? []);
          await resolveOrganizations(session.user);
          // Not waited for: the plan saved with the session is shown until
          // this arrives, and the app opens one round trip sooner. It still
          // runs after the organization, whose token it needs, and handles
          // its own failure.
          void syncSubscription(getAuthSessionSync()?.user ?? session.user);
        }
      } catch (error) {
        if (__DEV__) {
          console.warn("Auth bootstrap failed", error);
        }
        if (active) {
          const status = (error as { response?: { status?: number } } | null)?.response?.status;
          if (restored && status !== 401) {
            // Opening the app without a connection must not sign the user out
            // (the server signs out by itself, with a 401). The shop from the
            // last session opens, with the customers kept on the phone.
            const saved = savedOrganization(restored);
            setCurrentOrganization(saved);
            if (saved) fillOrganizationCurrency(saved);
          } else {
            setCurrentOrganization(null);
            setOrganizations([]);
            setUser(null);
          }
        }
      } finally {
        if (active) {
          setIsBootstrapping(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [fillOrganizationCurrency, resolveOrganizations, syncSubscription]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      // The server ended the session; the user did not ask to sign out, so the
      // device PIN stays put.
      void logout({ preservePin: true });
    });

    return () => {
      setUnauthorizedHandler(undefined);
    };
  }, [logout]);

  // A 403 can mean the owner removed this user from the shop (or changed what
  // they may do): the list is fetched again, and a shop no longer in it is
  // left for the user's own one. At most once a minute; nothing else changes.
  const lastForbiddenRefresh = useRef(0);
  useEffect(() => {
    setForbiddenHandler(() => {
      const now = Date.now();
      if (now - lastForbiddenRefresh.current < 60_000) return;
      lastForbiddenRefresh.current = now;
      void refreshOrganizations().catch(() => undefined);
    });
    return () => setForbiddenHandler(undefined);
  }, [refreshOrganizations]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      organizations,
      currentOrganization,
      isBootstrapping,
      isOrganizationLoading,
      loginWithPhoneCode,
      linkPhoneWithCode,
      loginWithGoogleIdToken,
      loginWithAppleCredential,
      linkGoogleAccount,
      linkAppleAccount,
      createOrganizationForCurrentUser,
      refreshOrganizations,
      applyOrganizationUpdate,
      refreshSubscription,
      selectOrganization,
      openOrganizationSelector,
      cancelOrganizationSelection,
      organizationSelectionReturnTab,
      updateUserProfile,
      logout,
    }),
    [
      createOrganizationForCurrentUser,
      currentOrganization,
      cancelOrganizationSelection,
      isBootstrapping,
      isOrganizationLoading,
      loginWithPhoneCode,
      linkPhoneWithCode,
      loginWithAppleCredential,
      loginWithGoogleIdToken,
      linkGoogleAccount,
      linkAppleAccount,
      logout,
      openOrganizationSelector,
      organizationSelectionReturnTab,
      organizations,
      refreshOrganizations,
      applyOrganizationUpdate,
      refreshSubscription,
      selectOrganization,
      updateUserProfile,
      user,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
