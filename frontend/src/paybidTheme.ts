/**
 * PAYBID Theme — Agent companion app.
 * Brand color: #4E1E00 (deep coffee brown — maquettes Figma, planche 37 frames).
 * Palette derived: monochromatic shades around the brand color.
 */
export const paybidColors = {
  primary: { base: "#E5A443", dark: "#D89C3E", light: "#F5C875" },
  // Boss : trois couleurs uniquement — blanc, ambre, marron. Plus de bleu,
  // plus de rouge. L'accent est donc le marron de marque (et ses nuances).
  accent: { base: "#4E1E00", dark: "#241205", light: "#7A6352" },
  status: { success: "#E5A443", pending: "#D89C3E", error: "#8B4525", info: "#4E1E00" },
  neutrals: {
    white: "#FFFFFF",
    background: "#FBF8F3",
    surface: "#FFFFFF",
    border: "#E6DDD0",
    borderStrong: "#C9AE96",
    textPrimary: "#241205",
    textSecondary: "#7A6352",
    textTertiary: "#9B8878",
  },
  gradients: {
    // Couleur unie #4E1E00 partout (option b retenue par l'utilisateur)
    main: ["#4E1E00", "#4E1E00", "#4E1E00"] as [string, string, string],
    primary: ["#4E1E00", "#4E1E00"] as [string, string],
    earnings: ["#4E1E00", "#4E1E00"] as [string, string],
    success: ["#D89C3E", "#E5A443"] as [string, string],
    splash: ["#4E1E00", "#4E1E00", "#4E1E00"] as [string, string, string],
    hero: ["#4E1E00", "#4E1E00", "#4E1E00"] as [string, string, string],
  },
  overlays: {
    primarySoft: "#F5E7CE",
    accentSoft: "#EFE9E0",
    successSoft: "#F5E7CE",
    pendingSoft: "#F5E7CE",
    errorSoft: "#F0E0D6",
    infoSoft: "#EFE9E0",
    onSuccessSoft: "#8A5200",
    onPendingSoft: "#8A5200",
    onErrorSoft: "#4E1E00",
    onInfoSoft: "#4E1E00",
  },
};
