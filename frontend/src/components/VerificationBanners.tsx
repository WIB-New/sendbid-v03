/**
 * VerificationBanners — bandeaux d'alerte affichés EN HAUT de l'accueil,
 * dans le flux de la page (scrollent avec le contenu).
 *
 * Remplace les pop-ups automatiques (KycPopup, VerificationReminder,
 * FirstLoginVerificationGuard) : l'utilisateur voit l'alerte sans être
 * interrompu, et lance la vérification en un clic.
 *  - Compte non vérifié (email/téléphone) → bandeau orange + bouton OTP.
 *  - KYC incomplet (tier < 2) → bandeau bleu + bouton /kyc.
 *
 * Les bandeaux ALERTENT mais ne bloquent pas : chacun est fermable via ✕,
 * puis réapparaît après 24 h si le problème persiste (persistance
 * AsyncStorage par utilisateur et par type d'alerte).
 */
import React, { useEffect, useState } from "react";
import { View, StyleSheet, TouchableOpacity } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { TText } from "./TText";
import { useAuth } from "../store";
import { useVerifPopup } from "../uiState";
import { isFullyVerified } from "../utils/verification";
import { api } from "../api";
import { colors, spacing, radii } from "../theme";
import { useThemedColors } from "../themeContext";
import { t } from "../i18n";

/** Un bandeau fermé réapparaît au bout de 24 h si le problème persiste. */
const DISMISS_HOURS = 24;
const dismissKey = (userId: string, kind: string) => `sb_banner_dismissed:${userId}:${kind}`;

export function VerificationBanners() {
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const showPopup = useVerifPopup((s) => s.show);
  const [dismissed, setDismissed] = useState<Record<string, boolean>>({});
  const [hasActivity, setHasActivity] = useState<boolean | null>(null);

  useEffect(() => {
    if (!user?.id) return;
    let alive = true;
    (async () => {
      const now = Date.now();
      const map: Record<string, boolean> = {};
      for (const kind of ["contact", "kyc"]) {
        try {
          const ts = Number((await AsyncStorage.getItem(dismissKey(user.id, kind))) || 0);
          map[kind] = ts > 0 && now - ts < DISMISS_HOURS * 3600 * 1000;
        } catch { map[kind] = false; }
      }
      if (alive) setDismissed(map);
    })();
    return () => { alive = false; };
  }, [user?.id]);

  // Retour boss : le KYC affiché dès la création du compte fait fuir le
  // nouvel utilisateur — on ne le montre qu'une fois qu'il « a commencé »
  // (≥ 1 transfert). L'exigence métier reste appliquée côté serveur au
  // moment de l'opération sensible.
  useEffect(() => {
    if (!user?.id) return;
    let alive = true;
    api.get("/transfers", { params: { limit: 1 }, __silent: true } as any)
      .then((r) => { if (alive) setHasActivity((r.data || []).length > 0); })
      .catch(() => { if (alive) setHasActivity(false); });
    return () => { alive = false; };
  }, [user?.id]);

  const dismiss = async (kind: string) => {
    setDismissed((d) => ({ ...d, [kind]: true }));
    if (user?.id) {
      try { await AsyncStorage.setItem(dismissKey(user.id, kind), String(Date.now())); } catch {}
    }
  };

  if (!user) return null;
  const needsContactVerification = !isFullyVerified(user) && !dismissed.contact;
  const kycTier = user.kyc_tier ?? 0;
  // « Une fois qu'il a commencé » (boss) : le KYC se propose seulement quand
  // l'utilisateur a une activité — jamais sur un compte fraîchement créé.
  const needsKyc = kycTier < 2 && !dismissed.kyc && hasActivity === true;
  if (!needsContactVerification && !needsKyc) return null;

  return (
    <View style={{ marginBottom: spacing.sm }}>
      {needsContactVerification ? (
        <View style={[styles.banner, { alignItems: "flex-start", backgroundColor: colors.overlays.primarySoft, borderWidth: 0 }]}>
          <View style={[styles.iconWrap, { backgroundColor: colors.overlays.pendingSoft }]}>
            <Ionicons name="shield-checkmark-outline" size={18} color={colors.status.pending} />
          </View>
          <View style={{ flex: 1, marginLeft: spacing.sm }}>
            <TText variant="caption" weight="bold" color={colors.neutrals.textPrimary}>
              {t("verifyBanner.title")}
            </TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: spacing.xs, lineHeight: 18 }}>
              {t("verifyBanner.subtitle")}
            </TText>
            <TouchableOpacity testID="banner-verify" accessibilityRole="button" onPress={showPopup} style={styles.ctaPill}>
              <TText variant="caption" weight="bold" color={colors.neutrals.textPrimary}>{t("verifyBanner.cta")}</TText>
              <Ionicons name="chevron-forward" size={14} color={colors.neutrals.textPrimary} style={{ marginLeft: spacing.xs }} />
            </TouchableOpacity>
          </View>
          <TouchableOpacity testID="banner-close-contact" accessibilityLabel="Fermer" onPress={() => dismiss("contact")} style={styles.closeBtn} hitSlop={8}>
            <Ionicons name="close" size={16} color={colors.neutrals.textSecondary} />
          </TouchableOpacity>
        </View>
      ) : null}

      {needsKyc ? (
        <View style={[styles.banner, { alignItems: "flex-start", backgroundColor: colors.overlays.primarySoft, borderColor: colors.neutrals.borderStrong, borderWidth: 1, marginTop: needsContactVerification ? spacing.sm : 0 }]}>
          <View style={[styles.iconWrap, { backgroundColor: colors.overlays.primarySoft }]}>
            <Ionicons name="shield-checkmark-outline" size={18} color={colors.primary.base} />
          </View>
          <View style={{ flex: 1, marginLeft: spacing.sm }}>
            <TText variant="caption" weight="bold" color={colors.neutrals.textPrimary}>
              {t("verifyBanner.kycTitle")}
            </TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: spacing.xs, lineHeight: 18 }}>
              {t("verifyBanner.kycSubtitle")}
            </TText>
            <TouchableOpacity testID="banner-kyc" accessibilityRole="button" onPress={() => router.push("/kyc" as any)} style={styles.ctaPill}>
              <TText variant="caption" weight="bold" color={colors.neutrals.textPrimary}>{t("verifyBanner.kycCta")}</TText>
              <Ionicons name="chevron-forward" size={14} color={colors.neutrals.textPrimary} style={{ marginLeft: spacing.xs }} />
            </TouchableOpacity>
          </View>
          <TouchableOpacity testID="banner-close-kyc" accessibilityLabel="Fermer" onPress={() => dismiss("kyc")} style={styles.closeBtn} hitSlop={8}>
            <Ionicons name="close" size={16} color={colors.neutrals.textSecondary} />
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
  banner: {
    flexDirection: "row", alignItems: "center",
    borderWidth: 1.5, borderRadius: radii.xl,
    paddingVertical: 10, paddingHorizontal: 12,
  },
  iconWrap: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  cta: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: radii.full, marginLeft: 8 },
  // Boss : pillule « Vérifier » dans le même ton que la carte bénéficiaire
  // (#E2E8F5), légèrement plus foncée, sans bordure.
  ctaPill: {
    flexDirection: "row", alignItems: "center", alignSelf: "flex-start",
    backgroundColor: "#C7D2E8", borderRadius: radii.full,
    paddingVertical: 7, paddingHorizontal: 14, marginTop: spacing.xs,
  },
  closeBtn: { marginLeft: 6, padding: 4 },
});
