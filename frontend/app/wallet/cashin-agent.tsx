/**
 * /wallet/cashin-agent.tsx — Recharge espèces initiée par l'AGENT (flux réciproque).
 *
 * Le client scanne le QR affiché par l'agent PAYBID → récap (montant, agent,
 * agence) → validation par PIN → l'agent est notifié et FINALISE l'opération.
 */
import React, { useEffect, useState } from "react";
import { t, useLocale } from "../../src/i18n";
import { View, StyleSheet, TouchableOpacity, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { goBack } from "../../src/utils/goBack";
import { Ionicons } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import { TText } from "../../src/components/TText";
import { Button } from "../../src/components/Button";
import { PinGate } from "../../src/components/PinGate";
import ResultModal from "../../src/components/ResultModal";
import { Input } from "../../src/components/Input";
import { api, apiError } from "../../src/api";
import { showToast } from "../../src/toastBus";
import { scanFeedback } from "../../src/scanFeedback";
import { useThemedColors } from "../../src/themeContext";
import { spacing, radii } from "../../src/theme";
import { formatMoney } from "../../src/utils/money";

type Resolved = { intent_id: string; amount: number; currency: string; agent_name?: string; agency_name?: string; guichet_label?: string };

export default function CashinAgentScreen() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const router = useRouter();
  const [perm, requestPerm] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [manual, setManual] = useState("");
  const [manualMode, setManualMode] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [resolved, setResolved] = useState<Resolved | null>(null);
  const [pinModal, setPinModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (Platform.OS !== "web" && perm && !perm.granted && perm.canAskAgain) requestPerm();
  }, [perm, requestPerm]);

  const resolve = async (code: string) => {
    if (busy) return;
    setBusy(true); setErr(null);
    try {
      const r = await api.post("/wallet/cashin/resolve", { token: code }, { __silent: true } as any);
      setResolved(r.data);
      setToken(code);
      scanFeedback();
    } catch (e: any) {
      const msg = apiError(e); setErr(msg); showToast(msg, "error"); setScanned(false);
    } finally { setBusy(false); }
  };

  const onScan = (event: { data: string }) => {
    if (scanned || resolved) return;
    setScanned(true);
    resolve(event.data || "");
  };

  const confirm = async (pin: string, transactionToken?: string) => {
    if (!token || busy) return;
    setBusy(true); setErr(null);
    try {
      await api.post("/wallet/cashin/confirm", { token, pin: pin || undefined, transaction_token: transactionToken }, { __silent: true } as any);
      setPinModal(false);
      setSent(true);
      showToast(t("misc2.validated"), "success");
    } catch (e: any) {
      const msg = apiError(e); setErr(msg); showToast(msg, "error");
    } finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.neutrals.background }} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => goBack(router)} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={22} color={colors.neutrals.textPrimary} />
        </TouchableOpacity>
        <TText weight="extraBold">Recharger chez un agent</TText>
        <View style={styles.iconBtn} />
      </View>

      {sent ? (
        <ResultModal
          visible
          type="success"
          title={t("misc2.validationSent")}
          message="L'agent reçoit une notification pour finaliser — votre wallet sera crédité dès sa confirmation."
          details={resolved ? [
            { label: "Montant", value: `${formatMoney(resolved.amount)} ${resolved.currency}` },
            { label: "Agent", value: resolved.agent_name || "—" },
          ] : undefined}
          primaryAction={{ label: "Terminer", onPress: () => goBack(router) }}
          onClose={() => goBack(router)}
          colors={colors}
        />
      ) : resolved ? (
        <View style={[styles.centerBox, { justifyContent: "flex-start", paddingTop: 24 }]}>
          <View style={styles.recapCard}>
            <TText variant="caption" color={colors.neutrals.textSecondary}>{t("misc2.amountToCredit")}</TText>
            <TText variant="title" weight="extraBold" style={{ marginTop: 4 }}>{formatMoney(resolved.amount)} {resolved.currency}</TText>
            <View style={styles.sep} />
            <View style={styles.row}><Ionicons name="person" size={16} color={colors.neutrals.textSecondary} /><TText style={{ marginLeft: 8 }}>{resolved.agent_name || "Agent"}</TText></View>
            {resolved.agency_name ? <View style={styles.row}><Ionicons name="business" size={16} color={colors.neutrals.textSecondary} /><TText style={{ marginLeft: 8 }}>{resolved.agency_name}</TText></View> : null}
            {resolved.guichet_label ? <View style={styles.row}><Ionicons name="desktop" size={16} color={colors.neutrals.textSecondary} /><TText style={{ marginLeft: 8 }}>{resolved.guichet_label}</TText></View> : null}
          </View>
          <Button title={t("misc2.validateReceive")} icon="checkmark-circle" loading={busy} onPress={() => setPinModal(true)} style={{ marginTop: 20 }} />
          <Button title="Annuler" variant="ghost" onPress={() => { setResolved(null); setToken(null); setScanned(false); }} style={{ marginTop: 8 }} />
        </View>
      ) : Platform.OS !== "web" && perm?.granted && !manualMode ? (
        <View style={{ flex: 1 }}>
          <CameraView style={StyleSheet.absoluteFillObject} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={scanned ? undefined : onScan} />
          <View style={styles.scanOverlay}>
            <View style={styles.frame} />
            <TText variant="caption" weight="bold" color="white" align="center" style={{ marginTop: 18, textShadowColor: "rgba(0,0,0,0.6)", textShadowRadius: 4 }}>
              Scannez le QR affiché par l'agent
            </TText>
            <TouchableOpacity onPress={() => setManualMode(true)} style={{ marginTop: 20, paddingVertical: 10, paddingHorizontal: 18, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.45)" }}>
              <TText variant="caption" weight="semiBold" color="white">{t("misc2.qrUnreadable")}</TText>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View style={styles.centerBox}>
          <Ionicons name={Platform.OS === "web" ? "laptop-outline" : "keypad-outline"} size={56} color={colors.neutrals.textTertiary} />
          <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 12, maxWidth: 320 }}>
            {Platform.OS === "web"
              ? "Sur navigateur, la caméra n'est pas disponible — saisissez le code que l'agent affiche sous son QR (lettres et chiffres)."
              : "Saisissez le code que l'agent affiche sous son QR (lettres et chiffres)."}
          </TText>
          {Platform.OS !== "web" && perm && !perm.granted && perm.canAskAgain ? (
            <Button title={t("misc2.allowCamera")} icon="camera" onPress={requestPerm} style={{ marginTop: 16 }} />
          ) : null}
          <View style={{ width: "100%", maxWidth: 320, marginTop: 16 }}>
            <Input label={t("misc2.agentCode")} value={manual} onChangeText={setManual} autoCapitalize="none" icon="keypad" placeholder="Ex : SB-8KQ2-M4" />
            <Button title={t("misc2.verifyCode")} icon="checkmark" loading={busy} disabled={manual.trim().length < 4} onPress={() => resolve(manual.trim())} style={{ marginTop: 10 }} />
          </View>
        </View>
      )}

      <PinGate
        visible={pinModal}
        title={t("misc2.validateDeposit")}
        subtitle={resolved ? `${formatMoney(resolved.amount)} ${resolved.currency} chez ${resolved.agent_name || "l'agent"}` : ""}
        onSuccess={() => {}}
        returnPinToCaller={confirm}
        submitError={err}
        onCancel={() => setPinModal(false)}
        allowBiometric
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: spacing.md },
  iconBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  centerBox: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xl },
  scanOverlay: { flex: 1, alignItems: "center", justifyContent: "center" },
  frame: { width: 240, height: 240, borderRadius: radii.xl, borderWidth: 3, borderColor: "white", backgroundColor: "transparent" },
  recapCard: { width: "100%", maxWidth: 340, padding: spacing.lg, borderRadius: radii.xl, borderWidth: 1, borderColor: "rgba(0,0,0,0.08)" },
  sep: { height: 1, backgroundColor: "rgba(0,0,0,0.08)", marginVertical: 12 },
  row: { flexDirection: "row", alignItems: "center", marginTop: 8 },
});
