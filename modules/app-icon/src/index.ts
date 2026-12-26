import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";

interface AppIconNativeModule {
  getIcon: () => string | null;
  setIcon: (id: string | null) => Promise<void>;
}

/** Missing in a build made before icons could be changed, and on the web. */
const nativeModule = requireOptionalNativeModule<AppIconNativeModule>("AppIcon");

export const isAvailable = nativeModule !== null;

/** null: the icon this release came with. */
export function getIcon(): string | null {
  return nativeModule?.getIcon() ?? null;
}

export async function setIcon(id: string, defaultId: string): Promise<void> {
  // iOS keeps the release's own icon outside the list of alternates.
  await nativeModule?.setIcon(Platform.OS === "ios" && id === defaultId ? null : id);
}
