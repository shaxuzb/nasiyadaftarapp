import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";
import { APP_BUILD, APP_PLATFORM, APP_VERSION } from "../config/appInfo";
import { API_BASE_URL } from "../config/env";
import {
  assertOnlineForMutation,
  getCurrentNetworkStatus,
  isServerMutationMethod,
} from "../core/network/networkState";
import { AuthRefreshResponse } from "../modules/auth/types";
import { isPublicAccountRoute } from "./accountRoute";
import { buildAppRequestHeaders } from "./appHeaders";
import { getCurrentLocale } from "../i18n/currentLocale";
import { reportServerDown, reportServerUp } from "../modules/offline/state/serverStatus";
import { isServerUnreachable } from "../modules/offline/utils/savedData";
import { isAiRoute } from "../modules/ai-assistant/backend/aiContract";
import {
  clearAuthSession,
  getAuthSessionSync,
  hydrateAuthSession,
  setAuthSession,
} from "./authStorage";

type RetriableRequestConfig = InternalAxiosRequestConfig & { _retry?: boolean };

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

let refreshPromise: Promise<string | null> | null = null;
let unauthorizedHandler: (() => void) | undefined;

// The stored session is only invalid when the refresh endpoint explicitly
// rejects it. Network failures, timeouts and 5xx responses are transient, so
// clearing the session there would sign the user out on a brief connectivity
// drop instead of letting the next request recover.
const SESSION_REJECTED_STATUSES = new Set([400, 401, 403]);

function isSessionRejected(error: unknown): boolean {
  if (!axios.isAxiosError(error)) return false;
  const status = error.response?.status;
  return typeof status === "number" && SESSION_REJECTED_STATUSES.has(status);
}

let forbiddenHandler: (() => void) | undefined;

/**
 * Told of a 403 on an ordinary request: the user's role or membership in the
 * shop may have changed under them (staff removed by the owner), so the app
 * can take a fresh look at their shops. The request still fails as before.
 */
export function setForbiddenHandler(handler?: () => void) {
  forbiddenHandler = handler;
}

export function setUnauthorizedHandler(handler?: () => void) {
  unauthorizedHandler = handler;
}

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    const session = getAuthSessionSync() ?? (await hydrateAuthSession());
    if (!session) {
      return null;
    }

    const response = await axios.post<AuthRefreshResponse>(
      `${API_BASE_URL}/account/refresh`,
      {
        refreshToken: session.refreshToken,
        uniqueId: session.uniqueId,
      },
      {
        timeout: 50000,
        headers: { "Content-Type": "application/json" },
      },
    );

    const newAccessToken = (
      response.data.accessToken ?? response.data.token
    )?.trim();
    if (!newAccessToken) {
      throw new Error("Refresh response did not include an access token");
    }

    const newRefreshToken = response.data.refreshToken?.trim();
    const refreshedSession = {
      ...session,
      token: newAccessToken,
      refreshToken: newRefreshToken || session.refreshToken,
    };

    await setAuthSession(refreshedSession);
    return newAccessToken;
  })().finally(() => {
    refreshPromise = null;
  });

  return refreshPromise;
}

apiClient.interceptors.request.use(async (config) => {
  if (isServerMutationMethod(config.method)) {
    assertOnlineForMutation();
  }

  // A refresh is under way. Sent now, this request would carry the token that
  // is being replaced, come back 401 after the refresh has finished, and start
  // a second refresh for the same expiry. It waits and leaves with the new
  // token instead. Whether the refresh worked is not this request's concern.
  if (refreshPromise && !isPublicAccountRoute(config.url)) {
    await refreshPromise.catch(() => null);
  }

  const session = getAuthSessionSync();
  config.headers = config.headers ?? {};
  if (session?.token) {
    config.headers.Authorization = `Bearer ${session.token}`;
  }
  // Which app is calling. The backend reads these from every request, so the
  // version never has to be reported through a call of its own.
  const appHeaders = buildAppRequestHeaders({
    version: APP_VERSION,
    platform: APP_PLATFORM,
    build: APP_BUILD,
    deviceId: session?.uniqueId,
    language: getCurrentLocale(),
  });
  for (const name of Object.keys(appHeaders)) {
    config.headers[name] = appHeaders[name];
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as RetriableRequestConfig | undefined;
    const status = error.response?.status;

    if (status === 403 && originalRequest && !isPublicAccountRoute(originalRequest.url)) {
      forbiddenHandler?.();
    }

    if (
      !originalRequest ||
      status !== 401 ||
      originalRequest._retry ||
      isPublicAccountRoute(originalRequest.url)
    ) {
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    // This request left before a refresh that has since finished, so its 401
    // is about a token nobody uses any more. Retrying with the current one is
    // all it needs; refreshing again would send a second refresh for one
    // expiry, which the server rejects.
    const sentAuthorization = String(originalRequest.headers?.Authorization ?? "");
    const currentToken = getAuthSessionSync()?.token;
    if (
      currentToken &&
      sentAuthorization &&
      sentAuthorization !== `Bearer ${currentToken}`
    ) {
      originalRequest.headers.Authorization = `Bearer ${currentToken}`;
      return apiClient(originalRequest);
    }

    try {
      const newToken = await refreshAccessToken();
      if (!newToken) {
        throw error;
      }

      originalRequest.headers = originalRequest.headers ?? {};
      originalRequest.headers.Authorization = `Bearer ${newToken}`;
      return apiClient(originalRequest);
    } catch (refreshError) {
      if (isSessionRejected(refreshError)) {
        await clearAuthSession();
        unauthorizedHandler?.();
      }
      return Promise.reject(refreshError);
    }
  },
);

// Whether the server is up, learnt from the app's own requests: any answer
// says it is, no answer (or 502/503/504) says it is not. Nothing is sent just
// to check while it answers; GET /health is asked only while it does not.
apiClient.interceptors.response.use(
  (response) => {
    reportServerUp();
    return response;
  },
  (error: unknown) => {
    // The assistant answers 503 when it is switched off or busy, and may take a
    // minute: the shop's server is up all the same.
    if (axios.isAxiosError(error) && isAiRoute(error.config?.url)) return Promise.reject(error);
    // No internet on the phone says nothing about the server: only with a
    // connection does "no answer" mean the server is down (offline mode).
    if (isServerUnreachable(error) && getCurrentNetworkStatus() !== "offline") reportServerDown();
    else if (axios.isAxiosError(error) && error.response) reportServerUp();
    return Promise.reject(error);
  },
);
