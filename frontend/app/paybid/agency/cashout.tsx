/**
 * /paybid/agency/cashout.tsx — Décaissement client (payer retrait / transfert).
 */
import React, { useState } from "react";
import { View, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { showToast } from "../../../src/toastBus";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { goBack } from "../../../src/utils/goBack";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../../src/components/TText";
import { Input } from "../../../src/components/Input";
import { Button } from "../../../src/components/Button";
import { PinGate } from "../../../src/components/PinGate";
import { api, apiError } from "../../../src/api";
import { paybidColors } from "../../../src/paybidTheme";
import { spacing, radii } from "../../../src/theme";
import { formatMoney } from "../../../src/utils/money";
import { useThemedPaybidColors } from "../../../src/themeContext";
import WebShell from "../../../src/components/WebShell";
import { OperatorGate } from "../../../src/components/OperatorGate";

export default function PaybidAgencyCashout() {
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [pinModal, setPinModal] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (pin: string, transactionToken?: string) => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await api.post("/agent/agency/cashout", {
        withdrawal_code: code.trim().toUpperCase(),
        pin: pin || undefined, transaction_token: transactionToken,
      });
      const amt = r.data?.amount || 0;
      const cur = r.data?.currency || "EUR";
      setPinModal(false);
      showToast(`Retrait validé — remettez ${formatMoney(amt, cur)} au client.`, "success");
      goBack(router);
    } catch (e: any) {
      const msg = apiError(e);
      setErr(msg);
      showToast(msg, "error");
    } finally { setBusy(false); }
  };

  return (
    <OperatorGate>
    <SafeAreaView style={{ flex: 1, backgroundColor: paybidColors.neutrals.background }} edges={["top", "left", "right", "bottom"]}>
      <WebShell background={paybidColors.neutrals.background}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => goBack(router)} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={paybidColors.neutrals.textPrimary} />
        </TouchableOpacity>
        <TText variant="title" weight="extraBold" style={{ marginLeft: 6 }}>Payer un transfert</TText>
      </View>
      <ScrollView contentContainerStyle={{ padding: spacing.lg }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <View style={[styles.brownCard, { backgroundColor: "#54280f" }]}>
          <Ionicons name="arrow-up-circle" size={36} color="white" />
          <TText weight="extraBold" color="white" style={{ fontSize: 16, marginTop: 8 }}>Payer un retrait ou transfert</TText>
          <TText variant="caption" color="rgba(255,255,255,0.85)" style={{ marginTop: 4 }}>
            Saisissez le code de retrait fourni par le client.
          </TText>
        </View>
        <View style={styles.formCard}>
          <Input label="Code de retrait" value={code} onChangeText={setCode} icon="key" autoCapitalize="characters" maxLength={12} placeholder="Ex : AB12CD34" />
          <Button title="Valider et payer" icon="cash" loading={busy} disabled={!code.trim() || code.trim().length < 6} onPress={() => { setErr(null); setPinModal(true); }} style={{ marginTop: 14, backgroundColor: paybidColors.status.error }} />
          <TouchableOpacity onPress={() => router.push("/paybid/scan" as any)} style={{ marginTop: 12, alignItems: "center" }}>
            <TText variant="caption" weight="extraBold" color={paybidColors.primary.base}>
              <Ionicons name="qr-code" size={14} />  Ou scanner le QR du client
            </TText>
          </TouchableOpacity>
        </View>
      </ScrollView>
      <PinGate
        visible={pinModal}
        title="Confirmer le paiement"
        subtitle={`Remise d'espèces au client — code ${code.trim().toUpperCase()}`}
        onSuccess={() => {}}
        returnPinToCaller={submit}
        submitError={err}
        onCancel={() => setPinModal(false)}
        allowBiometric
      />
      </WebShell>
    </SafeAreaView>
    </OperatorGate>
  );
}

const makeStyles = (c: typeof paybidColors) => StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", padding: spacing.lg, paddingBottom: 0 },
  backBtn: { padding: 6 },
  brownCard: { padding: spacing.lg, borderRadius: radii.xxl, marginBottom: spacing.md, alignItems: "flex-start" },
  formCard: { backgroundColor: c.neutrals.surface, padding: spacing.lg, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border },
});
