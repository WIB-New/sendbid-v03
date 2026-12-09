/**
 * /paybid/agency/transfer.tsx — Transfert au comptoir.
 * Client walk-in : il remet ses espèces à l'agent, qui crée le transfert
 * à sa place (bénéficiaire + destination + montant). La caisse de l'agent
 * augmente, le transfert part en enchère côté destination.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { t, useLocale } from "../../../src/i18n";
import { View, StyleSheet, ScrollView, TouchableOpacity, KeyboardAvoidingView, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { goBack } from "../../../src/utils/goBack";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../../src/components/TText";
import { Input } from "../../../src/components/Input";
import { Button } from "../../../src/components/Button";
import { PinGate } from "../../../src/components/PinGate";
import { api, apiError } from "../../../src/api";
import { showToast } from "../../../src/toastBus";
import { paybidColors } from "../../../src/paybidTheme";
import { useThemedPaybidColors } from "../../../src/themeContext";
import { spacing, radii } from "../../../src/theme";
import { ccy, currencyLabel, formatMoney } from "../../../src/utils/money";
import { CountryFlag } from "../../../src/components/CountryFlag";
import { useKeyboardPadding } from "../../../src/useKeyboardPadding";
import WebShell from "../../../src/components/WebShell";
import { OperatorGate } from "../../../src/components/OperatorGate";

type Corridor = {
  country_code: string;
  country_name?: string;
  flag?: string;
  currency: string;
  fx_rate_eur: number;
  fee_percent_min: number;
  fee_percent_max: number;
  momo_available?: boolean;
};

export default function PaybidCounterTransfer() {
  useLocale((st) => st.locale);
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const router = useRouter();

  const [corridors, setCorridors] = useState<Corridor[]>([]);
  const [country, setCountry] = useState<Corridor | null>(null);
  const [countryDD, setCountryDD] = useState(false);
  const [senderName, setSenderName] = useState("");
  const [senderPhone, setSenderPhone] = useState("");
  const [benName, setBenName] = useState("");
  const [benPhone, setBenPhone] = useState("");
  const [benCity, setBenCity] = useState("");
  const [amount, setAmount] = useState("");
  const [feeInput, setFeeInput] = useState("1");
  const [floatCcy, setFloatCcy] = useState("XOF");
  const [rate, setRate] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pinModal, setPinModal] = useState(false);
  const kbPadding = useKeyboardPadding();

  useEffect(() => {
    Promise.all([
      api.get("/corridors", { __silent: true } as any),
      api.get("/agent/float", { __silent: true } as any).catch(() => ({ data: { items: [] } })),
    ]).then(([rc, f]) => {
      const list: Corridor[] = rc.data?.corridors || rc.data || [];
      setCorridors(list.filter((c) => c.currency));
      const first = (f.data?.items || [])[0];
      if (first?.currency) setFloatCcy(first.currency);
    }).catch(() => {});
  }, []);

  // Taux serveur dès que le pays est choisi — la caisse est en devise locale
  useEffect(() => {
    if (!country?.currency || !floatCcy) { setRate(null); return; }
    if (country.currency === floatCcy) { setRate(1); return; }
    api.get("/transfers/fx-rate", { params: { from_currency: floatCcy, to_currency: country.currency }, __silent: true } as any)
      .then(({ data }) => setRate(Number(data?.rate) || null))
      .catch(() => setRate(null));
  }, [country?.currency, floatCcy]);

  const amtNum = parseFloat(amount.replace(",", ".").replace(/\s/g, "")) || 0;
  const feePct = parseFloat(feeInput.replace(",", ".")) || 0;
  const receive = rate && amtNum > 0 ? amtNum * rate : null;
  const feeAmt = amtNum > 0 ? Math.round(amtNum * feePct) / 100 : 0;
  const total = amtNum + feeAmt;

  const valid = useMemo(() =>
    !!country && !!senderName.trim() && !!benName.trim() && !!benPhone.trim() &&
    amtNum > 0 && !!rate && feePct >= (country?.fee_percent_min ?? 0.5) && feePct <= (country?.fee_percent_max ?? 10),
    [country, senderName, benName, benPhone, amtNum, rate, feePct]);

  const submit = async (pin: string, transactionToken?: string) => {
    if (busy || !country) return;
    setBusy(true);
    setErr(null);
    try {
      const { data } = await api.post("/agent/transfers/create", {
        destination_country: country.country_code,
        destination_currency: country.currency,
        send_amount: amtNum,
        fee_percent: feePct,
        beneficiary: { full_name: benName.trim(), phone: benPhone.trim(), city: benCity.trim() || undefined },
        sender_name: senderName.trim(),
        sender_phone: senderPhone.trim() || undefined,
        pin: pin || undefined,
        transaction_token: transactionToken,
      });
      setPinModal(false);
      showToast(t("pbOps.transferCreatedTpl", { ref: data.reference, amount: formatMoney(data.total_collected, data.send_currency), code: data.withdrawal_code }), "success");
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
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => goBack(router)} style={styles.backBtn}>
            <Ionicons name="chevron-back" size={24} color={paybidColors.neutrals.textPrimary} />
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 6 }}>
            <TText variant="title" weight="extraBold">Faire un transfert</TText>
            <TText variant="caption" color={paybidColors.neutrals.textSecondary}>{t("pbOps.sendUnregistered")}</TText>
          </View>
        </View>
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: kbPadding + spacing.xxxl }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>

          <View style={styles.formCard}>
            <TText variant="label" weight="extraBold" color={paybidColors.neutrals.textSecondary} style={{ marginBottom: 8 }}>{t("clean.senderCounter")}</TText>
            <Input label={t("pbOps.senderFullName")} value={senderName} onChangeText={setSenderName} icon="person" />
            <Input label={t("acct.phoneOptional")} value={senderPhone} onChangeText={setSenderPhone} icon="call" keyboardType="phone-pad" />
          </View>

          <View style={styles.formCard}>
            <TText variant="label" weight="extraBold" color={paybidColors.neutrals.textSecondary} style={{ marginBottom: 8 }}>{t("clean.beneficiaryCaps")}</TText>
            <Input label="Nom complet" value={benName} onChangeText={setBenName} icon="person-outline" />
            <Input label={t("ops.phone")} value={benPhone} onChangeText={setBenPhone} icon="call-outline" keyboardType="phone-pad" />
            <Input label="Ville (optionnel)" value={benCity} onChangeText={setBenCity} icon="location-outline" />
            <TouchableOpacity style={styles.countryBtn} onPress={() => setCountryDD((v) => !v)}>
              {country
                ? <CountryFlag code={country.country_code} size={18} />
                : <Ionicons name="flag-outline" size={16} color={paybidColors.neutrals.textSecondary} />}
              <TText variant="body" weight="semiBold" style={{ flex: 1, marginLeft: 8 }} color={country ? paybidColors.neutrals.textPrimary : paybidColors.neutrals.textTertiary}>
                {country ? `${country.country_name || country.country_code} — ${ccy(country.currency)}` : "Pays de destination"}
              </TText>
              <Ionicons name={countryDD ? "chevron-up" : "chevron-down"} size={16} color={paybidColors.neutrals.textTertiary} />
            </TouchableOpacity>
            {countryDD ? (
              <View style={styles.countryList}>
                <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled">
                {corridors.map((c) => (
                  <TouchableOpacity key={c.country_code} style={styles.countryRow} onPress={() => { setCountry(c); setCountryDD(false); setFeeInput(String(c.fee_percent_min ?? 1)); }}>
                    <CountryFlag code={c.country_code} size={18} />
                    <TText variant="body" weight="semiBold" style={{ flex: 1, marginLeft: 10 }}>{c.country_name || c.country_code}</TText>
                    <TText variant="label" color={paybidColors.neutrals.textSecondary}>{ccy(c.currency)}</TText>
                  </TouchableOpacity>
                ))}
                </ScrollView>
              </View>
            ) : null}
          </View>

          <View style={styles.formCard}>
            <TText variant="label" weight="extraBold" color={paybidColors.neutrals.textSecondary} style={{ marginBottom: 8 }}>MONTANT REMIS EN ESPÈCES ({currencyLabel(floatCcy)})</TText>
            <Input label={t("tpl.amountHandedByClient", { ccy: currencyLabel(floatCcy) })} value={amount} onChangeText={setAmount} icon="cash-outline" keyboardType="decimal-pad" />
            {/* Montants rapides (maquette : chips 10k/25k/50k/100k) */}
            <View style={{ flexDirection: "row", gap: 8, marginBottom: 10 }}>
              {[10_000, 25_000, 50_000, 100_000].map((v) => {
                const on = amount === String(v);
                return (
                  <TouchableOpacity key={v} onPress={() => setAmount(String(v))} style={[styles.quickChip, on && styles.quickChipOn]}>
                    <TText variant="label" weight="bold" color={on ? "white" : paybidColors.neutrals.textPrimary}>{v.toLocaleString("fr-FR")}</TText>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Input label={`Frais (${country ? `${country.fee_percent_min}–${country.fee_percent_max}` : "?"} %)`} value={feeInput} onChangeText={setFeeInput} icon="pricetag-outline" keyboardType="decimal-pad" />
            {receive != null ? (
              <View style={styles.quoteBox}>
                <Row label={t("transferFlow.theyReceive")} value={`${formatMoney(receive, country?.currency || "")}`} bold />
                <Row label="Frais" value={formatMoney(feeAmt, floatCcy)} />
                <Row label={t("pbOps.totalToCollect")} value={formatMoney(total, floatCcy)} bold />
                {rate && rate !== 1 ? (
                  <TText variant="label" color={paybidColors.neutrals.textTertiary} style={{ marginTop: 4 }}>
                    1 {currencyLabel(floatCcy)} = {rate.toFixed(4)} {country?.currency}
                  </TText>
                ) : null}
              </View>
            ) : null}
            {err ? <TText color={paybidColors.status.error} style={{ marginTop: 6 }}>{err}</TText> : null}
            <Button
              title={t("pbOps.collectAndSend")}
              icon="send"
              loading={busy}
              disabled={!valid}
              onPress={() => { setErr(null); setPinModal(true); }}
              style={{ marginTop: 14, backgroundColor: paybidColors.accent.base }}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      <PinGate
        visible={pinModal}
        title={t("pbOps.confirmTransfer")}
        subtitle={`Encaissement de ${formatMoney(total, floatCcy)} au comptoir`}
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

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 }}>
      <TText variant="caption" color="#6B5640">{label}</TText>
      <TText variant="caption" weight={bold ? "extraBold" : "semiBold"}>{value}</TText>
    </View>
  );
}

const makeStyles = (c: typeof paybidColors) => StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", padding: spacing.lg, paddingBottom: 0 },
  backBtn: { padding: 6 },
  brownCard: { padding: spacing.lg, borderRadius: radii.xxl, marginBottom: spacing.md, alignItems: "flex-start" },
  formCard: { backgroundColor: c.neutrals.surface, padding: spacing.lg, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, marginBottom: spacing.md },
  countryBtn: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: c.neutrals.border, borderRadius: radii.lg, padding: 12, marginTop: 4 },
  countryList: { borderWidth: 1, borderColor: c.neutrals.border, borderRadius: radii.lg, marginTop: 6, maxHeight: 220 },
  countryRow: { flexDirection: "row", alignItems: "center", padding: 10, borderBottomWidth: 1, borderBottomColor: c.neutrals.border },
  quoteBox: { marginTop: 10, padding: 10, borderRadius: radii.lg, backgroundColor: c.neutrals.background },
  quickChip: { flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: radii.md, backgroundColor: c.neutrals.surface, borderWidth: 1, borderColor: c.neutrals.border },
  quickChipOn: { backgroundColor: c.accent.base, borderColor: c.accent.base },
});
