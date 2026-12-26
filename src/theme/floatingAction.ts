import type { ViewStyle } from "react-native";

import type { AppTheme } from "../types";

/**
 * How a round action button floating over a list stands off the page.
 *
 * In light mode a soft shadow in the button's own colour does it. On a dark
 * page a shadow alone is hard to see, so a faint light ring marks the edge.
 */
export function floatingActionElevation(theme: AppTheme, dark: boolean): ViewStyle {
  return dark
    ? {
        shadowColor: "#000000",
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.45,
        shadowRadius: 12,
        elevation: 10,
        borderWidth: 1,
        borderColor: "rgba(255, 255, 255, 0.18)",
      }
    : {
        // boxShadow follows the round edge; a coloured elevation on Android
        // drew a pale square behind the button.
        boxShadow: `0px 6px 14px ${theme.primaryFill}52`,
      };
}
