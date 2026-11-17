/**
 * VerificationBanners — bandeaux d'alerte affichés EN HAUT de l'accueil,
 * dans le flux de la page (scrollent avec le contenu).
 *
 * Remplace les pop-ups automatiques (KycPopup, VerificationReminder,
 * FirstLoginVerificationGuard) : l'utilisateur voit l'alerte sans être
 * interrompu, et lance la vérification en un clic.
 *  - Compte non vérifié (email/téléphone) → bandeau orange + bouton OTP.
 *  - KYC incomplet (tier < 2) → bandeau bleu + bouton /kyc.
 */
import React from "react";
import { View, StyleSheet, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { TText } from "./TText";
import { useAuth } from "../store";
import { useVerifPopup } from "../uiState";
import { isFullyVerified } from "../utils/verification";
import { colors, spacing, radii } from "../theme";
import { useThemedColors } from "../themeContext";

export function VerificationBanners() {
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const showPopup = useVerifPopup((s) => s.show);

  if (!user) return null;
  const needsContactVerification = !isFullyVerified(user);
  const kycTier = user.kyc_tier ?? 0;
  const needsKyc = kycTier < 2;
  if (!needsContactVerification && !needsKyc) return null;

  return (
    <View style={{ marginBottom: spacing.sm }}>
      {needsContactVerification ? (
        <View style={[styles.banner, { backgroundColor: "#FEF3C7", borderColor: "#F59E0B" }]}>
          <View style={[styles.iconWrap, { backgroundColor: "#F59E0B" }]}>
            <Ionicons name="shield-checkmark-outline" size={18} color="white" />
          </View>
          <View style={{ flex: 1, marginLeft: 10 }}>
            <TText weight="extraBold" color="#92400E" style={{ fontSize: 13 }}>
              Vérifiez votre compte
            </TText>
            <TText variant="caption" color="#92400E" style={{ marginTop: 2, lineHeight: 16 }}>
              Email et téléphone requis pour envoyer de l'argent.
            </TText>
          </View>
          <TouchableOpacity testID="banner-verify" onPress={showPopup} style={[styles.cta, { backgroundColor: "#F59E0B" }]}>
            <TText variant="label" weight="extraBold" color="white">Vérifier</TText>
          </TouchableOpacity>
        </View>
      ) : null}

      {needsKyc ? (
        <View style={[styles.banner, { backgroundColor: colors.overlays.primarySoft, borderColor: colors.primary.base + "44", marginTop: needsContactVerification ? 8 : 0 }]}>
          <View style={[styles.iconWrap, { backgroundColor: colors.primary.base }]}>
            <Ionicons name="id-card-outline" size={18} color="white" />
          </View>
          <View style={{ flex: 1, marginLeft: 10 }}>
            <TText weight="extraBold" color={colors.primary.base} style={{ fontSize: 13 }}>
              Complétez votre identité (KYC)
            </TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 2, lineHeight: 16 }}>
              Augmentez vos plafonds — pièce d'identité + selfie, ~5 min.
            </TText>
          </View>
          <TouchableOpacity testID="banner-kyc" onPress={() => router.push("/kyc" as any)} style={[styles.cta, { backgroundColor: colors.primary.base }]}>
            <TText variant="label" weight="extraBold" color="white">KYC</TText>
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
});
