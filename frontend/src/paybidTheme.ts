/**
 * PAYBID Theme — Agent companion app.
 * Brand color: #54280f (deep coffee brown — per client brand guidelines).
 * Palette derived: monochromatic shades around the brand color.
 */
export const paybidColors = {
  primary: { base: "#FFA500", dark: "#F59E0B", light: "#FFC04D" },
  // Boss : trois couleurs uniquement — blanc, orange, marron. Plus de bleu,
  // plus de rouge. L'accent est donc le marron de marque (et ses nuances).
  accent: { base: "#54280f", dark: "#3D1C0A", light: "#7A4A2E" },
  status: { success: "#FFA500", pending: "#F59E0B", error: "#8B4525", info: "#54280f" },
  neutrals: {
    white: "#FFFFFF",
    background: "#F8F2EC",
    surface: "#FFFFFF",
    border: "#E8D9CC",
    borderStrong: "#C9AE96",
    textPrimary: "#1F1208",
    textSecondary: "#6B5640",
    textTertiary: "#A89177",
  },
  gradients: {
    // Couleur unie #54280f partout (option b retenue par l'utilisateur)
    main: ["#54280f", "#54280f", "#54280f"] as [string, string, string],
    primary: ["#54280f", "#54280f"] as [string, string],
    earnings: ["#54280f", "#54280f"] as [string, string],
    success: ["#F59E0B", "#FFA500"] as [string, string],
    splash: ["#54280f", "#54280f", "#54280f"] as [string, string, string],
    hero: ["#54280f", "#54280f", "#54280f"] as [string, string, string],
  },
  overlays: {
    primarySoft: "#EFE0D2",
    accentSoft: "#EFE0D2",
    successSoft: "#FFF0DA",
    pendingSoft: "#FEF3C7",
    errorSoft: "#F0E0D6",
    infoSoft: "#EFE0D2",
    onSuccessSoft: "#8A5200",
    onPendingSoft: "#92400E",
    onErrorSoft: "#54280f",
    onInfoSoft: "#54280f",
  },
};
