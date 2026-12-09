/**
 * /paybid/agency/cashout.tsx — Décaissement client (payer retrait / transfert).
 */
import React, { useState } from "react";
import { t, useLocale } from "../../../src/i18n";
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
  useLocale((st) => st.locale);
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
      showToast(t("pbOps.withdrawalValidated", { amount: formatMoney(amt, cur) }), "success");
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
        <View style={{ flex: 1, marginLeft: 6 }}>
          <TText variant="title" weight="extraBold">Payer un transfert</TText>
          <TText variant="caption" color={paybidColors.neutrals.textSecondary}>{t("pbOps.enterClientCode")}</TText>
        </View>
      </View>
      <ScrollView contentContainerStyle={{ padding: spacing.lg }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <View style={styles.formCard}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <TText variant="label" weight="extraBold" color={paybidColors.neutrals.textSecondary}>{t("pbOps.withdrawalCodeLbl")}</TText>
            <TText variant="label" color={paybidColors.neutrals.textTertiary}>{code.length}/10 caractères</TText>
          </View>
          <Input value={code} onChangeText={(t) => setCode(t.toUpperCase())} icon="key" autoCapitalize="characters" maxLength={10} placeholder="EX : SB7K29QX94" />
          <TText variant="label" color={paybidColors.neutrals.textTertiary} style={{ marginTop: 6 }}>
            10 caractères fournis par SMS
          </TText>
          <View style={{ alignItems: "center", marginTop: 16 }}>
            <Button
              testID="cashout-validate"
              title={t("pbOps.validatePay")}
              icon="card-outline"
              loading={busy}
              disabled={!code.trim() || code.trim().length < 10}
              onPress={() => { setErr(null); setPinModal(true); }}
              style={{ alignSelf: "center", paddingHorizontal: 28, borderRadius: radii.full, backgroundColor: paybidColors.accent.base }}
            />
          </View>
          <TouchableOpacity onPress={() => router.push("/paybid/scan" as any)} style={{ marginTop: 14, alignItems: "center" }}>
            <TText variant="caption" weight="extraBold" color={paybidColors.primary.base}>
              <Ionicons name="qr-code" size={14} />  Ou scanner le QR du client
            </TText>
          </TouchableOpacity>
        </View>
      </ScrollView>
      <PinGate
        visible={pinModal}
        title={t("misc2.confirmPayment")}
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
  backBtn: { width: 40, height: 40, borderRadius: radii.full, backgroundColor: c.neutrals.surface, borderWidth: 1, borderColor: c.neutrals.border, alignItems: "center", justifyContent: "center" },
  formCard: { backgroundColor: c.neutrals.surface, padding: spacing.lg, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border },
});
