import React from "react";
import { View, StyleSheet } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import QRCode from "react-native-qrcode-svg";
import { Screen } from "../src/components/Screen";
import { TText } from "../src/components/TText";
import { spacing, radii } from "../src/theme";
import { useThemedColors } from "../src/themeContext";

/**
 * Page PUBLIQUE de retrait — accessible sans compte.
 * Le lien (reçu par email/SMS) contient le token QR signé du transfert :
 *   /pickup?t=<qr_token>
 * Le bénéficiaire ouvre le lien, l'agent PAYBID scanne le QR affiché.
 * Le token signé EST le justificatif — pas besoin de session.
 */
export default function PublicPickup() {
  const colors = useThemedColors();
  const { t } = useLocalSearchParams<{ t?: string }>();
  const token = (t || "").trim();

  return (
    <Screen title="Retrait espèces" back>
      <View style={{ alignItems: "center", paddingTop: spacing.lg }}>
        <View style={[styles.heroIcon, { backgroundColor: colors.overlays.primarySoft }]}>
          <Ionicons name="cash-outline" size={34} color={colors.primary.base} />
        </View>
        <TText variant="title" weight="extraBold" align="center" style={{ marginTop: spacing.md }}>
          Remise d'espèces SENDBID
        </TText>
        <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 6, paddingHorizontal: spacing.lg }}>
          Présentez ce QR à un agent PAYBID. Il le scanne et vous remet vos espèces.
        </TText>

        {token ? (
          <View style={styles.qrCard}>
            <QRCode value={token} size={220} backgroundColor="white" color="#0A0E2E" />
          </View>
        ) : (
          <View style={[styles.warn, { backgroundColor: colors.overlays.pendingSoft }]}>
            <Ionicons name="warning-outline" size={18} color={colors.status.pending} />
            <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginLeft: 8, flex: 1 }}>
              Lien incomplet — demandez à l'expéditeur de vous renvoyer le lien ou communiquez-lui le code à 10 chiffres.
            </TText>
          </View>
        )}

        <TText variant="label" color={colors.neutrals.textTertiary} align="center" style={{ marginTop: spacing.lg }}>
          Ce QR est à usage unique et expire après utilisation.
        </TText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heroIcon: { width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center" },
  qrCard: { backgroundColor: "white", padding: spacing.lg, borderRadius: radii.xxl, marginTop: spacing.xl, elevation: 4, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  warn: { flexDirection: "row", alignItems: "center", borderRadius: radii.lg, padding: spacing.md, marginTop: spacing.xl, marginHorizontal: spacing.md },
});
