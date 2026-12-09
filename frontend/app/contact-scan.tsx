/**
 * Scan QR contact SENDBID — l'utilisateur scanne le SBTag d'un proche
 * (QR "https://{domain}/pay/{SBxxxxxx}") ou saisit le code à la main,
 * puis est redirigé vers l'envoi P2P pré-rempli avec ce destinataire.
 */
import React, { useEffect, useRef, useState } from "react";
import { t, useLocale } from "../src/i18n";
import { View, StyleSheet, TouchableOpacity, Platform, TextInput } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../src/components/Screen";
import { TText } from "../src/components/TText";
import { Button } from "../src/components/Button";
import { scanFeedback } from "../src/scanFeedback";
import CenteredModal from "../src/components/CenteredModal";
import { showToast } from "../src/toastBus";
import { spacing, radii } from "../src/theme";
import { useThemedColors } from "../src/themeContext";

/** Extrait un profile_id (SB…/PB…) depuis une URL /pay/ ou un code brut. */
function extractProfileId(raw: string): string | null {
  const s = (raw || "").trim();
  const m = s.match(/\/pay\/([A-Za-z]{2}\d{4,})/i) || s.match(/^([A-Za-z]{2}\d{4,})$/);
  return m ? m[1].toUpperCase() : null;
}

export default function ContactScan() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const router = useRouter();
  // mode=beneficiary → le SBTag scanné pré-remplit le formulaire de création
  // de bénéficiaire ; sinon (défaut) → envoi P2P rapide vers un client SENDBID.
  // sbtag=SBxxxx → deep link depuis la page /pay/{tag} (lien partagé).
  const { mode, auto, sbtag } = useLocalSearchParams<{ mode?: string; auto?: string; sbtag?: string }>();
  const [camPermission, requestCamPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manual, setManual] = useState("");
  const busy = useRef(false);

  // Deep link /pay/{tag} : sbtag passé en param → routage immédiat sans
  // attendre un scan (l'utilisateur a cliqué le lien depuis WhatsApp/SMS).
  useEffect(() => {
    if (sbtag && !busy.current) {
      busy.current = true;
      go(String(sbtag));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sbtag]);

  const go = (raw: string) => {
    const pid = extractProfileId(raw);
    if (!pid) {
      showToast(t("misc2.qrNotRecognized"), "error");
      setScanned(false);
      busy.current = false;
      return;
    }
    if (mode === "beneficiary") {
      router.replace({ pathname: "/beneficiaries/add", params: { sbtag: pid, auto: auto === "1" ? "1" : undefined } } as any);
    } else {
      router.replace({ pathname: "/wallet/p2p", params: { profile_id: pid } } as any);
    }
  };

  const onBarcode = ({ data }: { data: string }) => {
    if (busy.current || scanned) return;
    busy.current = true;
    setScanned(true);
    scanFeedback(); // bip + vibration de confirmation — même feedback que le scan agent
    go(data);
  };

  return (
    <Screen title="Scanner un SBTag" back scroll={false}>
      <View style={styles.frameWrap}>
        {camPermission?.granted ? (
          <CameraView
            style={styles.camera}
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={scanned ? undefined : onBarcode}
          />
        ) : (
          <View style={[styles.camera, { alignItems: "center", justifyContent: "center", padding: spacing.lg }]}>
            <Ionicons name="camera-outline" size={48} color="rgba(255,255,255,0.4)" />
            <TText variant="caption" color="rgba(255,255,255,0.7)" align="center" style={{ marginTop: 10 }}>
              Autorisez la caméra pour scanner le QR d'un contact, ou saisissez son code.
            </TText>
            <Button title={t("misc2.allowCamera")} icon="camera" style={{ marginTop: spacing.md, alignSelf: "center" }} onPress={requestCamPermission} />
          </View>
        )}
        <View style={styles.frameCorner} pointerEvents="none">
          <View style={[styles.corner, styles.cornerTL]} />
          <View style={[styles.corner, styles.cornerTR]} />
          <View style={[styles.corner, styles.cornerBL]} />
          <View style={[styles.corner, styles.cornerBR]} />
        </View>
      </View>

      <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: spacing.md }}>
        Cadrez le QR SBTag de votre contact — il s'affiche dans son profil (« Mon SBTag »).
      </TText>

      <View style={{ flexDirection: "row", gap: 8, marginTop: spacing.lg }}>
        <Button title={t("misc2.enterCode")} icon="keypad-outline" variant="outline" style={{ flex: 1 }} onPress={() => setManualOpen(true)} />
        {scanned ? (
          <Button title="Re-scanner" icon="refresh" variant="ghost" style={{ flex: 1 }}
            onPress={() => { setScanned(false); busy.current = false; }} />
        ) : null}
      </View>

      <CenteredModal visible={manualOpen} onClose={() => setManualOpen(false)} colors={colors}>
        <TText variant="subtitle" weight="bold">{t("misc2.contactCode")}</TText>
        <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 4, marginBottom: spacing.md }}>
          Exemple : SB123456 (visible dans son profil ou sur son QR)
        </TText>
        <TextInput
          value={manual}
          onChangeText={setManual}
          autoCapitalize="characters"
          maxLength={12}
          placeholder="SB123456"
          style={[styles.input, { borderColor: colors.neutrals.border, backgroundColor: colors.neutrals.background }]}
        />
        <Button
          title="Continuer" icon="arrow-forward"
          disabled={!extractProfileId(manual)}
          onPress={() => { setManualOpen(false); go(manual); }}
        />
      </CenteredModal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  frameWrap: { height: 300, marginTop: spacing.lg, borderRadius: radii.xxl, overflow: "hidden", backgroundColor: "#0F172A" },
  camera: { flex: 1 },
  frameCorner: { ...StyleSheet.absoluteFillObject, padding: 24 },
  corner: { position: "absolute", width: 32, height: 32, borderColor: "#22C55E" },
  cornerTL: { top: 24, left: 24, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 12 },
  cornerTR: { top: 24, right: 24, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 12 },
  cornerBL: { bottom: 24, left: 24, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 12 },
  cornerBR: { bottom: 24, right: 24, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 12 },
  input: {
    borderWidth: 1, borderRadius: radii.lg, padding: 14,
    marginBottom: spacing.md, fontSize: 20, letterSpacing: 4,
    textAlign: "center", fontWeight: "700",
  },
});
