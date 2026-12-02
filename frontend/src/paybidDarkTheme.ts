/**
 * PAYBID Dark Theme — variant sombre de paybidColors.
 *
 * Bascul\u00e9 automatiquement par useThemedPaybidColors() en fonction du mode global SENDBID.
 */
export const paybidDarkColors = {
  primary: { base: "#FFB733", dark: "#F59E0B", light: "#FFCC66" },
  accent: { base: "#A8714A", dark: "#7A4A2E", light: "#C99B72" },
  status: { success: "#FFA500", pending: "#F59E0B", error: "#C97B5A", info: "#A8714A" },
  neutrals: {
    white: "#FFFFFF",
    background: "#0F0905",
    surface: "#1C140E",
    border: "#3B2A1C",
    borderStrong: "#5A3F2B",
    textPrimary: "#F8F2EC",
    textSecondary: "#C9AE96",
    textTertiary: "#8B7460",
  },
  gradients: {
    main: ["#3A1A08", "#54280f", "#6E380F"] as [string, string, string],
    earnings: ["#3A1A08", "#54280f"] as [string, string],
    success: ["#04ba28", "#04d46f"] as [string, string],
    splash: ["#1A0805", "#3A1A08", "#54280f"] as [string, string, string],
    hero: ["#1A0805", "#3A1A08", "#54280f"] as [string, string, string],
  },
  overlays: {
    primarySoft: "#3B2A1C",
    accentSoft: "#1A2548",
    successSoft: "#0B3D24",
    pendingSoft: "#3D2F0A",
    errorSoft: "#3D1414",
    infoSoft: "#0F1B47",
    onSuccessSoft: "#34D399",
    onPendingSoft: "#FCD34D",
    onErrorSoft: "#FCA5A5",
    onInfoSoft: "#93C5FD",
  },
};
