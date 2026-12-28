import { API_BASE_URL } from "../../config/env";
import type { ShopHub } from "./shopConnection";

export const SHOP_HUB_URL = `${API_BASE_URL.replace(/\/api\/?$/, "")}/hubs/shop`;

/** Loaded when first needed, so opening the app does not wait for it. */
export async function createShopHub(getToken: () => string): Promise<ShopHub> {
  const { HubConnectionBuilder, LogLevel } = await import("@microsoft/signalr");
  return new HubConnectionBuilder()
    .withUrl(SHOP_HUB_URL, { accessTokenFactory: getToken })
    // A lost connection is ordinary here: nothing for the user or the log.
    .configureLogging(LogLevel.None)
    .build();
}
