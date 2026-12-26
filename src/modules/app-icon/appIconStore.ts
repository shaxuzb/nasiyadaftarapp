import { useSyncExternalStore } from "react";
import type { ImageSourcePropType } from "react-native";

import * as native from "../../../modules/app-icon/src";
import config from "./appIcons.json";

export type AppIconId = "classic" | "newyear" | "snow" | "tree" | "light" | "dark";

/** In the order they are shown. */
export const APP_ICONS: ReadonlyArray<{ id: AppIconId; image: ImageSourcePropType }> = [
  { id: "newyear", image: require("../../../assets/app-icons/preview/newyear.webp") },
  { id: "classic", image: require("../../../assets/app-icons/preview/classic.webp") },
  { id: "snow", image: require("../../../assets/app-icons/preview/snow.webp") },
  { id: "tree", image: require("../../../assets/app-icons/preview/tree.webp") },
  { id: "light", image: require("../../../assets/app-icons/preview/light.webp") },
  { id: "dark", image: require("../../../assets/app-icons/preview/dark.webp") },
];

const DEFAULT_ICON = config.default as AppIconId;
/** The phone keeps the choice itself, so there is nothing to save here. */
let current: AppIconId | null = null;
const listeners = new Set<() => void>();

function read(): AppIconId {
  if (current === null) {
    const id = native.getIcon();
    current = APP_ICONS.find((icon) => icon.id === id)?.id ?? DEFAULT_ICON;
  }
  return current;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** False in a build made before icons could be changed: the row is hidden. */
export const canChangeAppIcon = native.isAvailable;

export async function changeAppIcon(id: AppIconId): Promise<void> {
  if (id === read()) return;
  await native.setIcon(id, DEFAULT_ICON);
  current = id;
  listeners.forEach((listener) => listener());
}

/** The icon on the phone's home screen now. */
export function useAppIcon() {
  const id = useSyncExternalStore(subscribe, read);
  return APP_ICONS.find((icon) => icon.id === id) ?? APP_ICONS[0];
}
