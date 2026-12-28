import { isValidPublicApiBaseUrl, resolveApiBaseUrl } from "./apiBaseUrl";
import { cleanEnvValue } from "./envValue";

const configuredApiBaseUrl = cleanEnvValue(process.env.EXPO_PUBLIC_API_BASE_URL);

// nasiya-api.crmuz.uz is production, nasiya-test-api.crmuz.uz the test server.
// To work against the test server, set EXPO_PUBLIC_API_BASE_URL in .env; never
// write an address into the line above, or a release would ship with it.
// Both are also pinned per build profile in eas.json, so a release never
// depends on a .env file reaching the build machine.
const DEFAULT_DEVELOPMENT_API_BASE_URL = "https://nasiya-api.crmuz.uz/api";
const DEFAULT_PRODUCTION_API_BASE_URL = "https://nasiya-api.crmuz.uz/api";

const fallbackApiBaseUrl = __DEV__
  ? DEFAULT_DEVELOPMENT_API_BASE_URL
  : DEFAULT_PRODUCTION_API_BASE_URL;

export const API_BASE_URL = resolveApiBaseUrl(
  configuredApiBaseUrl,
  fallbackApiBaseUrl,
  { requireHttps: !__DEV__ },
);

export function assertPublicRuntimeConfig(): void {
  if (
    configuredApiBaseUrl &&
    !isValidPublicApiBaseUrl(configuredApiBaseUrl) &&
    __DEV__
  ) {
    throw new Error("EXPO_PUBLIC_API_BASE_URL must be a valid HTTP(S) URL");
  }
}

assertPublicRuntimeConfig();

export const GOOGLE_AUTH_CONFIG = {
  androidClientId: cleanEnvValue(process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID),
  iosClientId: cleanEnvValue(process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID),
  webClientId: cleanEnvValue(process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID),
};
