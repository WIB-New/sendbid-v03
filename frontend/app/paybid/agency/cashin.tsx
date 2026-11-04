/**
 * /paybid/agency/cashin.tsx — Encaissement client (recharger compte d'un client).
 */
import React, { useState } from "react";
import { View, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { showToast } from "../../../src/toastBus";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../../src/components/TText";
import { Input } from "../../../src/components/Input";
import { Button } from "../../../src/components/Button";
import { PinGate } from "../../../src/components/PinGate";
import { paymentFeedback } from "../../../src/scanFeedback";
import { api, apiError } from "../../../src/api";
import { paybidColors } from "../../../src/paybidTheme";
import { spacing, radii } from "../../../src/theme";
import { formatMoney } from "../../../src/utils/money";
import { useThemedPaybidColors } from "../../../src/themeContext";

export default function PaybidAgencyCashin() {
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const router = useRouter();
  const [clientId, setClientId] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [pinModal, setPinModal] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (pin: string, transactionToken?: string) => {
    if (busy) return;
    const n = parseFloat(amount.replace(",", "."));
    setBusy(true);
    setErr(null);
    try {
      await api.post("/agent/agency/cashin", {
        profile_id: clientId.trim().toUpperCase(), amount: n,
        pin: pin || undefined, transaction_token: transactionToken,
      });
      setPinModal(false);
      paymentFeedback(); // bip + vibration : encaissement validé
      showToast(`${formatMoney(n)} crédité sur le compte ${clientId.toUpperCase()}.`, "success");
      router.back();
    } catch (e: any) {
      const msg = apiError(e);
      setErr(msg);
      showToast(msg, "error");
    } finally { setBusy(false); }
  };

  const openPin = () => {
    const n = parseFloat(amount.replace(",", "."));
    if (!clientId.trim()) { showToast("Veuillez saisir l'ID du client", "error"); return; }
    if (!Number.isFinite(n) || n <= 0) { showToast("Montant invalide", "error"); return; }
    setErr(null);
    setPinModal(true);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: paybidColors.neutrals.background }} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={paybidColors.neutrals.textPrimary} />
        </TouchableOpacity>
        <TText variant="title" weight="extraBold" style={{ marginLeft: 6 }}>Encaisser</TText>
      </View>
      <ScrollView contentContainerStyle={{ padding: spacing.lg }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <View style={[styles.brownCard, { backgroundColor: "#54280f" }]}>
          <Ionicons name="arrow-down-circle" size={36} color="white" />
          <TText weight="extraBold" color="white" style={{ fontSize: 16, marginTop: 8 }}>Recharger un compte client</TText>
          <TText variant="caption" color="rgba(255,255,255,0.85)" style={{ marginTop: 4 }}>
            Le client donne des espèces, vous créditez son portefeuille.
          </TText>
        </View>
        <View style={styles.formCard}>
          <Input label="ID profil client (ex: SB-ABC123)" value={clientId} onChangeText={setClientId} icon="finger-print" autoCapitalize="characters" />
          <View style={{ marginTop: 10 }}>
            <Input label="Montant reçu en espèces" value={amount} onChangeText={setAmount} icon="cash" keyboardType="decimal-pad" placeholder="0,00" />
          </View>
          <Button title="Valider l'encaissement" icon="checkmark-circle" loading={busy} disabled={!clientId || !amount} onPress={openPin} style={{ marginTop: 14, backgroundColor: paybidColors.status.success }} />
        </View>
      </ScrollView>
      <PinGate
        visible={pinModal}
        title="Confirmer l'encaissement"
        subtitle={`Créditer le compte ${clientId.trim().toUpperCase()} — espèces reçues`}
        onSuccess={() => {}}
        returnPinToCaller={submit}
        submitError={err}
        onCancel={() => setPinModal(false)}
        allowBiometric
      />
    </SafeAreaView>
  );
}

const makeStyles = (c: typeof paybidColors) => StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", padding: spacing.lg, paddingBottom: 0 },
  backBtn: { padding: 6 },
  brownCard: { padding: spacing.lg, borderRadius: radii.xxl, marginBottom: spacing.md, alignItems: "flex-start" },
  formCard: { backgroundColor: c.neutrals.surface, padding: spacing.lg, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border },
});
