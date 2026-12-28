import { AppTheme } from "../types";

// Neutral grey, no blue cast: easy on the eyes in the evening. Blue is kept
// for what can be tapped.
export const darkTheme: AppTheme = {
  // Backgrounds
  background: "#1A1A1A",
  surface: "#242424",
  surfaceElevated: "#2B2B2B",

  // Primary — light enough to read as text on grey. A filled button uses
  // primaryFill, on which white text reads.
  primary: "#8FB8FF",
  primaryLight: "#2F343D",
  primaryFill: "#3A6FD8",

  // Secondary
  secondary: "#58B8C8",

  // Text
  text: "#ECECEC",
  textSecondary: "#B4B4B4",
  textMuted: "#9B9B9B",

  // Borders & inputs
  border: "#383838",
  inputBackground: "#303030",

  // Semantic
  debtColor: "#F29A7A",
  debtBg: "#3B2B26",
  debtFill: "#B84A2B",
  paymentColor: "#74CF9C",
  paymentBg: "#25362D",
  paymentFill: "#2B7D4F",
  dangerColor: "#F19292",
  dangerFill: "#B84A2B",
  warningColor: "#E5BC6A",
  warningBg: "#393121",
  successColor: "#74CF9C",

  // The AI and shop cards that stand out from the page
  hero: "#2B2B2B",
  heroText: "#B4B4B4",

  // On grey a shadow only muddies the edge; the border does the work.
  cardShadow: "0 1px 2px rgba(0, 0, 0, 0.16)",

  // Tab bar
  tabBar: "#242424",
  tabBarBorder: "#383838",
};
