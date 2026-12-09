import React, { useEffect, useRef, useState } from "react";
import { t, useLocale } from "../../src/i18n";
import { countryName } from "../../src/utils/countryNames";
import { View, StyleSheet, TouchableOpacity, Animated, Easing, Modal, TextInput, Platform } from "react-native";
import { showToast } from "../../src/toastBus";
import { CameraView, useCameraPermissions } from "expo-camera";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { goBack } from "../../src/utils/goBack";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../src/components/TText";
import { Button } from "../../src/components/Button";
import CenteredModal from "../../src/components/CenteredModal";
import ResultModal from "../../src/components/ResultModal";
import { PinGate } from "../../src/components/PinGate";
import { api, apiError } from "../../src/api";
import { useThemedPaybidColors } from "../../src/themeContext";
import { paybidColors } from "../../src/paybidTheme";
import { spacing, radii } from "../../src/theme";
import { amountDecimals } from "../../src/txLabels";
import { scanFeedback, paymentFeedback } from "../../src/scanFeedback";
import WebShell from "../../src/components/WebShell";
import { OperatorGate } from "../../src/components/OperatorGate";
import { ccy } from "../../src/utils/money";

/**
 * PAYBID Scanner — agent-side QR/code validator + complete payout.
 * 1. Validates the client's 10-digit withdrawal code (or signed qr_token)
 *    via POST /api/transfers/validate-code.
 * 2. Shows transfer details + lets the agent "Confirmer remise" which calls
 *    POST /api/agent/transfers/{id}/complete and credits commission.
 */
export default function PaybidScan() {
  useLocale((st) => st.locale);
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const router = useRouter();
  const [manualOpen, setManualOpen] = useState(false);
  const [code, setCode] = useState("");
  const [scanning, setScanning] = useState(true);
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [fundsError, setFundsError] = useState<string | null>(null);
  const [pinConfirm, setPinConfirm] = useState(false);
  const [torch, setTorch] = useState(false);
  const [camPermission, requestCamPermission] = useCameraPermissions();
  const lineY = useRef(new Animated.Value(0)).current;

  const isNative = Platform.OS !== "web";

  useEffect(() => {
    if (isNative && camPermission && !camPermission.granted && camPermission.canAskAgain) {
      requestCamPermission();
    }
  }, [isNative, camPermission]);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(lineY, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(lineY, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    );
    if (scanning) loop.start();
    return () => loop.stop();
  }, [scanning, lineY]);

  const submit = async (input: string) => {
    setScanning(false);
    try {
      const { data } = await api.post("/agent/scan/resolve", { code: input.trim() }, { __silent: true } as any);
      setResult({ ok: true, code: input.trim(), ...data });
    } catch (e: any) {
      setResult({ ok: false, error: apiError(e) });
    }
    setManualOpen(false);
    setCode("");
  };

  const reset = () => { setResult(null); setScanning(true); };

  const completePayout = async (pin: string, transactionToken?: string) => {
    if (!result?.ok || busy) return;
    setBusy(true);
    try {
      if (result.kind === "withdraw" || result.kind === "recharge") {
        // Dépôt / retrait wallet — exécution immédiate après PIN
        await api.post("/agent/wallet-qr/complete", { qr_token: result.code, pin: pin || undefined, transaction_token: transactionToken }, { __silent: true } as any);
        paymentFeedback(); // bip + vibration : remise/encaissement validé
        showToast(
          result.kind === "withdraw"
            ? t("tpl.withdrawalHandedFull", { amount: `${Number(result.amount).toFixed(amountDecimals(result.currency))} ${ccy(result.currency || "EUR")}` })
            : t("tpl.depositCollectedClient", { amount: `${Number(result.amount).toFixed(amountDecimals(result.currency))} ${ccy(result.currency || "EUR")}` }),
          "success",
        );
      } else {
        const { data } = await api.post(`/agent/transfers/${result.id}/complete`, { code: result.code, pin: pin || undefined, transaction_token: transactionToken }, { __silent: true } as any);
        paymentFeedback(); // bip + vibration : remise confirmée
        // earned = gain en devise wallet (earned_eur étiqueté avec la devise
        // d'envoi mélangeait les unités — ex. "+8,24 XOF" pour 5 400 XOF)
        showToast(t("pbOps.remiseConfirmedTpl", { amount: Number(data?.earned ?? data?.earned_eur ?? 0).toFixed(amountDecimals(data?.currency)), ccy: ccy(data?.currency || "EUR") }), "success");
      }
      reset();
      router.replace("/paybid/(tabs)" as any);
    } catch (e: any) {
      const msg = apiError(e);
      // Caisse vide → popup dédiée (l'agent doit recharger avant de pouvoir
      // remettre les espèces au client), toast pour les autres erreurs.
      if (/caisse insuffisante|solde wallet insuffisant|insuffisant/i.test(msg)) {
        setFundsError(msg);
      } else {
        showToast(msg, "error");
      }
    } finally {
      setBusy(false);
    }
  };

  const translateY = lineY.interpolate({ inputRange: [0, 1], outputRange: [0, 220] });

  return (
    <OperatorGate>
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "#1A0E06" }}>
      <WebShell background="#1A0E06">
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => goBack(router)} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color="white" />
        </TouchableOpacity>
        <TText variant="title" weight="extraBold" color="white" style={{ flex: 1 }}>Scanner un client</TText>
      </View>

      <View style={{ paddingHorizontal: spacing.lg }}>
        <TText variant="caption" color="rgba(255,255,255,0.75)">
          Présentez le QR ou le code du client — remise espèces, retrait, dépôt ou encaissement wallet.
        </TText>

        <View style={styles.scanFrame}>
          {isNative && camPermission?.granted ? (
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              enableTorch={torch}
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={scanning ? ({ data }: { data: string }) => { if (data && !result) { scanFeedback(); submit(data); } } : undefined}
            />
          ) : null}
          <View style={styles.frameCorner} pointerEvents="none">
            <View style={[styles.corner, styles.cornerTL]} />
            <View style={[styles.corner, styles.cornerTR]} />
            <View style={[styles.corner, styles.cornerBL]} />
            <View style={[styles.corner, styles.cornerBR]} />
          </View>
          {scanning ? (<Animated.View style={[styles.scanLine, { transform: [{ translateY }] }]} />) : null}
          {!(isNative && camPermission?.granted) ? (
            <Ionicons name="qr-code-outline" size={120} color="rgba(255,255,255,0.18)" />
          ) : null}
        </View>

        <TText variant="caption" color="rgba(255,255,255,0.7)" align="center" style={{ marginTop: spacing.md }}>
          {isNative && camPermission?.granted
            ? "Tenez le QR client à l'intérieur du cadre"
            : isNative
              ? "Autorisez l'accès à la caméra pour scanner, ou saisissez le code manuellement"
              : "Caméra indisponible sur le web — saisissez le code manuellement"}
        </TText>
        {isNative && camPermission && !camPermission.granted ? (
          <TouchableOpacity onPress={requestCamPermission} style={{ alignSelf: "center", marginTop: 6 }}>
            <TText variant="caption" weight="extraBold" color={paybidColors.primary.base}>{t("misc2.allowCamera")}</TText>
          </TouchableOpacity>
        ) : null}

        {/* Types d'opération acceptés (maquette : chips sous le cadre) */}
        <View style={styles.chipsRow}>
          {[
            { icon: "cash-outline" as const, label: "Encaissement" },
            { icon: "swap-horizontal-outline" as const, label: "Paiement transfert" },
            { icon: "arrow-up-circle-outline" as const, label: t("objUi.withdrawal") },
            { icon: "arrow-down-circle-outline" as const, label: t("objUi.deposit") },
          ].map((chip) => (
            <View key={chip.label} style={styles.chip}>
              <Ionicons name={chip.icon} size={13} color={paybidColors.primary.base} />
              <TText variant="label" weight="bold" color={paybidColors.primary.light} style={{ marginLeft: 5 }}>{chip.label}</TText>
            </View>
          ))}
        </View>

        {/* Saisie manuelle — carte claire en bas (maquette) */}
        <View style={styles.manualCard}>
          <TText variant="caption" weight="bold" color={paybidColors.accent.base}>{t("pbOps.noQr")}</TText>
          <TText variant="label" color={paybidColors.neutrals.textSecondary} style={{ marginTop: 2 }}>
            Saisissez le code à 10 chiffres fourni par le client
          </TText>
          <View style={{ flexDirection: "row", gap: 8, marginTop: spacing.sm }}>
            <Button testID="paybid-scan-manual" title={t("ops.enterCode")} icon="keypad-outline" style={{ flex: 1, backgroundColor: paybidColors.accent.base }} onPress={() => setManualOpen(true)} />
            <Button
              testID="paybid-scan-flash"
              title={torch ? "Lampe ON" : "Lampe"}
              icon={torch ? "flashlight" : "flashlight-outline"}
              variant="ghost"
              onPress={() => {
                if (isNative && camPermission?.granted) setTorch((t) => !t);
                else showToast(t("pbOps.camTorch"), "info");
              }}
            />
          </View>
        </View>
      </View>

      {/* Result */}
      {!!result ? (
      <View style={[styles.modalBg, styles.overlayRoot]}>
        <View style={styles.modalBg}>
          <View style={[styles.resultCard, !result?.ok && { borderColor: paybidColors.status.error }]}>
            <View style={[styles.resultIcon, { backgroundColor: result?.ok ? paybidColors.overlays.successSoft : paybidColors.overlays.errorSoft }]}>
              <Ionicons name={result?.ok ? "checkmark-circle" : "close-circle"} size={48} color={result?.ok ? paybidColors.status.success : paybidColors.status.error} />
            </View>
            <TText variant="title" weight="extraBold" align="center" style={{ marginTop: spacing.md }}>
              {!result?.ok ? "Échec de validation"
                : result.kind === "withdraw" ? "Retrait wallet"
                : result.kind === "recharge" ? t("tpl.walletDeposit")
                : t("tpl.codeValidated")}
            </TText>
            {result?.ok ? (
              result.kind === "withdraw" || result.kind === "recharge" ? (
                <View style={{ width: "100%", marginTop: spacing.md }}>
                  <Row label="Client" value={result.client_name || result.client_profile_id || "—"} />
                  {/* Retrait : l'agent remet des espèces dans SA devise locale
                      (cash_amount/cash_currency fournis par le backend après
                      conversion FX) — pas la devise du wallet client. */}
                  <Row
                    label={result.kind === "withdraw" ? "Montant à remettre (espèces)" : "Montant à encaisser"}
                    value={result.kind === "withdraw" && result.cash_amount != null
                      ? `${Number(result.cash_amount).toFixed(amountDecimals(result.cash_currency || result.currency))} ${ccy(result.cash_currency || result.currency || "EUR")}`
                      : `${Number(result.amount || 0).toFixed(amountDecimals(result.currency))} ${ccy(result.currency || "EUR")}`} bold
                  />
                  {result.kind === "withdraw" && result.cash_currency && result.cash_currency !== result.currency ? (
                    <Row label={t("pbOps.debitedClientWallet")} value={`${Number(result.amount || 0).toFixed(amountDecimals(result.currency))} ${ccy(result.currency || "EUR")}`} />
                  ) : null}
                  <Row label={t("pbOps.operation")} value={result.kind === "withdraw" ? t("tpl.cashWithdrawalWallet") : t("tpl.cashDepositWallet")} />
                  {result.kind === "withdraw" && result.caisse_sufficient === false ? (
                    <View style={{ marginTop: spacing.sm, padding: spacing.sm, borderRadius: radii.lg, backgroundColor: paybidColors.overlays.errorSoft, borderWidth: 1, borderColor: paybidColors.status.error }}>
                      <View style={{ flexDirection: "row", alignItems: "center" }}>
                        <Ionicons name="wallet-outline" size={16} color={paybidColors.status.error} />
                        <TText variant="caption" weight="extraBold" color={paybidColors.status.error} style={{ marginLeft: 6 }}>Caisse insuffisante</TText>
                      </View>
                      <TText variant="label" color={paybidColors.neutrals.textSecondary} style={{ marginTop: 4, lineHeight: 16 }}>
                        Votre caisse contient {Number(result.caisse_balance || 0).toLocaleString("fr-FR")} {result.cash_currency} — il faut {Number(result.cash_amount || 0).toLocaleString("fr-FR")} {result.cash_currency} pour cette remise. Rechargez auprès du partenaire avant de confirmer.
                      </TText>
                    </View>
                  ) : null}
                </View>
              ) : (
                <View style={{ width: "100%", marginTop: spacing.md }}>
                  <Row label={t("ops.beneficiary")} value={result.beneficiary?.full_name || "—"} />
                  <Row label="Pays" value={countryName(result.destination_country) || "—"} />
                  <Row label={t("paybidApp.amountToHand")} value={`${Number(result.receive_amount || 0).toLocaleString("fr-FR", { minimumFractionDigits: amountDecimals(result.destination_currency), maximumFractionDigits: amountDecimals(result.destination_currency) })} ${result.destination_currency || ""}`} bold />
                  <Row label="Mode" value={`${({ cash: t("tpl.modeCash"), bank: t("tpl.modeBank"), momo: t("tpl.modeMomo") })[String(result.delivery_mode || "").toLowerCase()] || t("tpl.modeCash")}`} />
                  <Row label="Statut" value={({ AGENT_ASSIGNED: t("tpl.toStart"), PROCESSING: "En cours", COMPLETED: "Terminé", EXPIRED: "Expiré", FAILED: "Échoué", CANCELLED_USER: "Annulé", BIDDING: "Recherche d'agent" } as Record<string, string>)[String(result.status || "")] || result.status || "—"} />
                </View>
              )
            ) : (
              <TText color={paybidColors.status.error} align="center" style={{ marginTop: spacing.md }}>
                {result?.error}
              </TText>
            )}
            <View style={{ flexDirection: "row", gap: 8, marginTop: spacing.lg, width: "100%" }}>
              <Button title="Re-scanner" variant="outline" onPress={reset} style={{ flex: 1, borderColor: paybidColors.primary.base }} textStyle={{ color: paybidColors.primary.base } as any} />
              {result?.ok ? (
                <Button
                  title={result.kind === "withdraw" && result.caisse_sufficient === false
                    ? "Caisse insuffisante"
                    : result.kind === "withdraw" ? t("tpl.handOverCash") : result.kind === "recharge" ? "Encaisser les espèces" : "Confirmer remise"}
                  icon="checkmark" onPress={() => setPinConfirm(true)} loading={busy}
                  disabled={result.kind === "withdraw" && result.caisse_sufficient === false}
                  style={{ flex: 1, backgroundColor: paybidColors.status.success }}
                />
              ) : null}
            </View>
          </View>
        </View>
      </View>
      ) : null}

      {/* Manual input — centrée */}
      <CenteredModal visible={manualOpen} onClose={() => setManualOpen(false)} colors={paybidColors}>
        <TText variant="subtitle" weight="bold">{t("ops.enterWithdrawalCode")}</TText>
        <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ marginBottom: spacing.md }}>
          Code à 10 chiffres fourni par le client
        </TText>
        <TextInput
          testID="paybid-scan-code" value={code} onChangeText={setCode}
          keyboardType={Platform.OS === "web" ? "default" : "number-pad"}
          maxLength={10} placeholder="XXXXXXXXXX" style={styles.codeInput}
        />
        <Button testID="paybid-scan-submit" title={t("ops.verify")} onPress={() => submit(code)} loading={busy} disabled={busy || code.trim().length < 6} style={{ backgroundColor: paybidColors.primary.base }} />
        <TouchableOpacity onPress={() => setManualOpen(false)} style={{ alignSelf: "center", marginTop: 8 }}>
          <TText color={paybidColors.neutrals.textSecondary}>Annuler</TText>
        </TouchableOpacity>
      </CenteredModal>

      {/* Caisse insuffisante — ResultModal réutilisable : l'agent n'a pas
          les espèces pour remettre au client. Action directe vers la caisse. */}
      <ResultModal
        visible={!!fundsError}
        onClose={() => setFundsError(null)}
        type="error"
        title="Caisse insuffisante"
        message={`${fundsError || ""}\n\n${t("tpl.rechargeCaisseNote")}`}
        primaryAction={{ label: t("objUi.manageCashbox"), icon: "business-outline", onPress: () => { setFundsError(null); router.push("/paybid/float" as any); } }}
        secondaryAction={{ label: t("tpl.close"), onPress: () => setFundsError(null) }}
        colors={paybidColors}
      />

      <PinGate
        visible={pinConfirm}
        title={t("ops.confirmHandover")}
        subtitle={t("ops.handoverSubtitle")}
        onSuccess={() => {}}
        returnPinToCaller={(pin, token) => { setPinConfirm(false); completePayout(pin, token); }}
        onCancel={() => setPinConfirm(false)}
        allowBiometric
      />
      </WebShell>
    </SafeAreaView>
    </OperatorGate>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  const paybidColors = useThemedPaybidColors();
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: paybidColors.neutrals.border }}>
      <TText variant="caption" color={paybidColors.neutrals.textSecondary}>{label}</TText>
      <TText variant="caption" weight={bold ? "extraBold" : "semiBold"} color={bold ? paybidColors.primary.base : paybidColors.neutrals.textPrimary}>{value}</TText>
    </View>
  );
}

const makeStyles = (c: typeof paybidColors) => StyleSheet.create({
  headerRow: { flexDirection: "row", alignItems: "center", padding: spacing.lg },
  backBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center", marginRight: 4 },
  scanFrame: { height: 280, marginTop: spacing.lg, borderRadius: radii.xxl, backgroundColor: "#1A0E06", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  frameCorner: { ...StyleSheet.absoluteFillObject, padding: 24 },
  corner: { position: "absolute", width: 32, height: 32, borderColor: c.primary.light },
  cornerTL: { top: 24, left: 24, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 12 },
  cornerTR: { top: 24, right: 24, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 12 },
  cornerBL: { bottom: 24, left: 24, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 12 },
  cornerBR: { bottom: 24, right: 24, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 12 },
  scanLine: { position: "absolute", left: 32, right: 32, height: 2, backgroundColor: c.primary.base, top: 32, opacity: 0.85 },
  chipsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: spacing.lg, justifyContent: "center" },
  chip: { flexDirection: "row", alignItems: "center", borderRadius: radii.full, borderWidth: 1, borderColor: "rgba(229,164,67,0.45)", paddingHorizontal: 12, paddingVertical: 7 },
  manualCard: { marginTop: spacing.lg, backgroundColor: c.neutrals.surface, borderRadius: radii.xl, padding: spacing.md },
  overlayRoot: { ...StyleSheet.absoluteFillObject, zIndex: 9999, elevation: 10 },
  modalBg: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "center", alignItems: "center", padding: spacing.lg },
  resultCard: { backgroundColor: c.neutrals.surface, padding: spacing.lg, borderRadius: radii.xxl, alignItems: "center", width: "100%", maxWidth: 360, borderWidth: 2, borderColor: c.status.success },
  resultIcon: { width: 72, height: 72, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
  sheet: { width: "100%", maxWidth: 420, backgroundColor: c.neutrals.surface, padding: spacing.lg, borderRadius: radii.xxl },
  codeInput: { backgroundColor: c.neutrals.background, borderRadius: radii.lg, borderWidth: 1, borderColor: c.neutrals.border, padding: 14, marginBottom: spacing.md, fontSize: 22, letterSpacing: 6, textAlign: "center", fontFamily: "monospace" },
});
