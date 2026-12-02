import React from "react";
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { goBack } from "../utils/goBack";
import { colors, spacing, radii } from "../theme";
import { useThemeTokens } from "../themeContext";
import { TText } from "./TText";
import { SendBidLogo } from "./Logo";
import Constants from "expo-constants";

// v14 — Spec utilisateur : sur l'APK Paybid, les bandeaux "hero" des écrans
// partagés (Profil, Paramètres, Niveau, Support, etc.) doivent être en MARRON
// du thème (#54280f) et non en bleu navy (`imperial`). On détecte le variant
// au moment du build via expoConfig.extra.appVariant.
const IS_PAYBID = (() => {
  try {
    const cfg: any = Constants.expoConfig || (Constants as any).manifest || {};
    return cfg?.extra?.appVariant === "paybid";
  } catch {
    return false;
  }
})();
const PAYBID_HERO_GRADIENT: [string, string, string] = ["#54280f", "#54280f", "#3D1C0A"];

type Props = {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
  back?: boolean;
  right?: React.ReactNode;
  scroll?: boolean;
  bg?: string;
  contentStyle?: any;
  /** Affiche un hero dégradé bleu impérial derrière le titre. */
  hero?: boolean;
  heroColors?: [string, string, ...string[]];
  /** Désactive KeyboardAvoidingView si nécessaire (rarement utile). */
  noKeyboardAvoid?: boolean;
  /** Inclut l'inset bas (utile hors-tabs). Par défaut true. */
  bottomInset?: boolean;
  /** Permet de fermer le clavier en tapant en dehors d'un champ. */
  dismissKeyboardOnTap?: boolean;
  /** Barre d'action FIXE en bas d'écran (bouton CTA toujours visible,
      maquettes fintech : le contenu défile, le bouton reste ancré). */
  footer?: React.ReactNode;
};

/**
 * Écran de base SendBID / PayBID.
 * - SafeArea (top, left, right + bottom optionnel)
 * - KeyboardAvoidingView (iOS padding / Android height)
 * - ScrollView avec keyboardShouldPersistTaps="handled" + dismiss on drag
 * - Hero gradient en option, header back/title/right.
 */
export function Screen({
  children,
  title,
  subtitle,
  back,
  right,
  scroll = true,
  bg,
  contentStyle,
  hero = false,
  heroColors,
  noKeyboardAvoid = false,
  bottomInset = true,
  dismissKeyboardOnTap = true,
  footer,
}: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { tokens, isDark } = useThemeTokens();

  // Offset Android pour la status bar quand le clavier monte.
  const kbOffset = Platform.select({ ios: 0, android: 0 }) as number;
  // Edge-to-edge (SDK 54) : Android ignore softwareKeyboardLayoutMode — la
  // fenêtre ne redimensionne PAS, adjustPan ne suffit pas (champs masqués).
  // behavior="padding" est le seul mode fiable dans ce mode, sur les 2 OS.
  const kbBehavior = "padding" as const;

  // Padding bas dynamique : safe area + gutter modéré.
  // 60px ≥ hauteur typique d'un tab bar (≈ 56) + petite marge respiratoire,
  // tout en préservant un espace raisonnable (l'utilisateur a explicitement demandé
  // un espace plus court qu'avant — réduction de 100 → 60 le 03/06).
  const bottomPad = (bottomInset ? Math.max(insets.bottom, 4) : 0) + 20;

  const HeaderRow = (
    <View style={styles.header}>
      <View style={{ width: 40 }}>
        {back && (
          <TouchableOpacity
            testID="header-back"
            onPress={() => goBack(router)}
            hitSlop={10}
            style={[styles.backBtn, hero && styles.backBtnHero]}
          >
            <Ionicons name="chevron-back" size={24} color={hero ? "white" : tokens.neutrals.textPrimary} />
          </TouchableOpacity>
        )}
      </View>
      <View style={{ flex: 1, alignItems: "center" }}>
        {title ? (
          <TText variant="subtitle" weight="bold" align="center" color={hero ? "white" : tokens.neutrals.textPrimary}>
            {title}
          </TText>
        ) : null}
        {hero && subtitle ? (
          <TText variant="caption" color="rgba(255,255,255,0.75)" align="center" style={{ marginTop: 2 }}>
            {subtitle}
          </TText>
        ) : null}
      </View>
      <View style={{ width: 40, alignItems: "flex-end" }}>{right || <SendBidLogo size={32} />}</View>
    </View>
  );

  // Body (scroll ou static), enveloppé pour gérer clavier + tap-to-dismiss.
  const Body = scroll ? (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={[
        { padding: spacing.lg, paddingTop: hero ? spacing.lg : undefined, paddingBottom: bottomPad },
        contentStyle,
      ]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
      // @ts-ignore — disponible iOS 13+
      automaticallyAdjustKeyboardInsets
      contentInsetAdjustmentBehavior="automatic"
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[{ flex: 1, padding: spacing.lg, paddingBottom: bottomInset ? bottomPad : spacing.lg }, contentStyle]}>
      {children}
    </View>
  );

  // FIX CRITIQUE : on N'utilise PAS de wrappers fonctionnels redéfinis à chaque render
  // (cela ré-créait la hiérarchie et faisait disparaître le clavier à chaque frappe).
  // À la place, on inline directement les wrappers conditionnellement.
  // Ne plus inclure TouchableWithoutFeedback : laisser ScrollView gérer dismiss naturellement
  // via keyboardDismissMode="on-drag"/"interactive" — ce qui est l'UX standard et n'interfère
  // pas avec le focus du TextInput.
  const WrappedBody = noKeyboardAvoid ? (
    Body
  ) : (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={kbBehavior} keyboardVerticalOffset={kbOffset}>
      {Body}
    </KeyboardAvoidingView>
  );

  if (hero) {
    return (
      <View style={{ flex: 1, backgroundColor: bg || tokens.neutrals.background }}>
        <LinearGradient
          colors={heroColors || (IS_PAYBID ? PAYBID_HERO_GRADIENT : (tokens.gradients.imperial as any))}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroBand}
        >
          <SafeAreaView edges={["top", "left", "right"]}>{HeaderRow}</SafeAreaView>
        </LinearGradient>
        {WrappedBody}
        {footer ? (
          <View style={[styles.footerBar, { paddingBottom: Math.max(insets.bottom, 4) + spacing.xxxl + spacing.lg, backgroundColor: tokens.neutrals.background, borderTopColor: tokens.neutrals.border }]}>
            {footer}
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={{ flex: 1, backgroundColor: bg || tokens.neutrals.background }}
    >
      {(title || back || right) && HeaderRow}
      {WrappedBody}
      {footer ? (
        <View style={[styles.footerBar, { paddingBottom: Math.max(insets.bottom, 4) + spacing.xxxl + spacing.lg, backgroundColor: bg || tokens.neutrals.background, borderTopColor: tokens.neutrals.border }]}>
          {footer}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.neutrals.surface,
    borderWidth: 1,
    borderColor: colors.neutrals.border,
    alignItems: "center",
    justifyContent: "center",
  },
  backBtnHero: {
    backgroundColor: "rgba(255,255,255,0.14)",
    borderColor: "rgba(255,255,255,0.24)",
  },
  footerBar: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: -3 },
    elevation: 6,
  },
  heroBand: {
    paddingBottom: spacing.md,
    borderBottomLeftRadius: radii.xxl,
    borderBottomRightRadius: radii.xxl,
  },
});
