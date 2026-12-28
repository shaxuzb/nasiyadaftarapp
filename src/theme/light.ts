import { AppTheme } from "../types";
import { palette } from "./colors";

export const lightTheme: AppTheme = {
  // Backgrounds — very slight blue tint, not harsh pure-white
  background: "#F4F7FB",
  surface: palette.white,
  surfaceElevated: palette.white,

  // Primary
  primary: "#0B5DEB",
  primaryLight: "#E6EFFE",
  primaryFill: "#0B5DEB",

  // Secondary accent (logo gradient cyan)
  secondary: palette.cyan500,

  // Text — navy-tinted for harmony (not pure black/gray)
  text: "#0A1B33",
  textSecondary: "#4A5F7E",
  textMuted: "#596C8A",

  // Borders & inputs
  border: "#DBE4EF",
  inputBackground: "#EAF0F8",

  // Semantic colors, dark enough to read in sunlight
  debtColor: "#C7370C",
  debtBg: "#FDEEE7",
  debtFill: "#C93A12",
  paymentColor: "#0D7A3E",
  paymentBg: "#E4F6EB",
  paymentFill: "#0D7A3E",
  dangerColor: "#C81E1E",
  dangerFill: "#C81E1E",
  warningColor: "#8F5400",
  warningBg: "#FFF3DC",
  successColor: "#0D7A3E",

  // The AI and shop cards that stand out from the page: the logo's navy
  hero: "#092A59",
  heroText: "#C5D6EE",

  // Card shadows — navy-tinted, light
  cardShadow: "0 4px 14px rgba(16, 40, 80, 0.06)",

  // Tab bar
  tabBar: palette.white,
  tabBarBorder: "#DBE4EF",
};
