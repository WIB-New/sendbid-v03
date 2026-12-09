import React, { useEffect, useState } from "react";
import { showToast } from "../../src/toastBus";
import { t, useLocale } from "../../src/i18n";
import { View, StyleSheet, TouchableOpacity, ScrollView } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter, useLocalSearchParams } from "expo-router";
import { goBack } from "../../src/utils/goBack";
import { ccy as fmtCcy } from "../../src/utils/money";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { PinGate } from "../../src/components/PinGate";
import { api, apiError } from "../../src/api";
import { useAuth } from "../../src/store";
import { financialOpsBlockedMsg, isFullyVerified } from "../../src/utils/verification";
import { colors, spacing, radii } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
export default function BankTransfer() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const router = useRouter();
  const params = useLocalSearchParams<{ contact_name?: string; iban?: string; bank_name?: string; bic_swift?: string; currency?: string }>();
  const ccy = (params.currency as string) || "";
  const refreshMe = useAuth((s) => s.refreshMe);
  const user = useAuth((s) => s.user);
  const [wallet, setWallet] = useState<any>(null);
  const [amount, setAmount] = useState("");
  const [iban, setIban] = useState((params.iban as string) || "");
  const [holder, setHolder] = useState((params.contact_name as string) || "");
  const [bank, setBank] = useState((params.bank_name as string) || "");
  const [bic, setBic] = useState((params.bic_swift as string) || "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [saveBank, setSaveBank] = useState(true);
  const [savedBanks, setSavedBanks] = useState<any[]>([]);

  useEffect(() => {
    // __silent : les catch affichent leur propre toast — pas de double toast
    // de l'intercepteur axios.
    api.get("/wallet", { __silent: true } as any).then((r) => setWallet(r.data)).catch(() => {
      // Sans le solde on ne peut pas pré-valider — le backend refusera de
      // toute façon un dépassement, mais l'utilisateur doit être prévenu.
      showToast(t("bankFlow.balanceUnavailable"), "info");
    });
    api.get("/payment-methods", { __silent: true } as any).then((r) => setSavedBanks((r.data || []).filter((m: any) => m.type === "bank"))).catch(() => {
      showToast(t("bankFlow.accountsLoadFail"), "info");
    });
  }, []);

  // Solde du portefeuille de la devise affichée (pas toujours le principal).
  const currentWallet = wallet ? ((wallet.wallets || []).find((x: any) => x.currency === ccy) || wallet) : null;

  // Frais RÉELS du serveur (forfait bank converti dans la devise wallet) —
  // jamais un « Frais 1 EUR » codé en dur qui serait faux hors EUR.
  const amtNum = parseFloat(amount.replace(",", "."));
  const [quote, setQuote] = useState<{ fee: number; total: number } | null>(null);
  useEffect(() => {
    setQuote(null);
    if (!(amtNum > 0)) return;
    const t = setTimeout(() => {
      api.get("/wallet/withdraw-quote", { params: { method: "bank", amount: amtNum, currency: ccy || undefined }, __silent: true } as any)
        .then((r) => setQuote(r.data)).catch(() => setQuote(null));
    }, 350);
    return () => clearTimeout(t);
  }, [amtNum, ccy]);
  const fee = quote?.fee ?? null;

  const pickBank = (b: any) => {
    setIban(b.iban || "");
    setHolder(b.holder || "");
    setBank(b.bank_name || "");
    setBic(b.bic_swift || "");
    setErr(null);
  };

  // Le tap sur t("walletOps.submit") → ouvre le PIN-gate au lieu d'exécuter directement
  const onPressSubmit = () => {
    setErr(null);
    if (!isFullyVerified(user)) { setErr(financialOpsBlockedMsg()); return; }
    const v = parseFloat(amount.replace(",", "."));
    if (!v || v <= 0) { setErr("Montant invalide"); return; }
    if (!iban || !holder) { setErr("IBAN et titulaire requis"); return; }
    if (currentWallet && v + (fee ?? 0) > currentWallet.balance) { setErr("Solde insuffisant (frais inclus)"); return; }
    setPinOpen(true);
  };

  // Une fois le PIN validé, on exécute l'API. Le PIN est inclus dans le payload
  // pour respecter le contrat backend (BankWithdrawIn exige `pin`) + defence-in-depth.
  const submitWithPin = async (pin: string, transactionToken?: string) => {
    setPinOpen(false);
    const v = parseFloat(amount.replace(",", "."));
    setBusy(true);
    try {
      await api.post("/wallet/withdraw", {
        amount: v,
        method: "bank",
        currency: ccy || undefined,
        pin: pin || undefined,
        transaction_token: transactionToken,
        details: { iban, holder, bank, bic },
      }, { __silent: true } as any);
      // Enregistrer le compte bancaire pour les prochains virements
      // (demande explicite via la case à cocher — jamais silencieux).
      if (saveBank && iban) {
        const already = savedBanks.some((b: any) => (b.iban || "").replace(/\s+/g, "") === iban.replace(/\s+/g, ""));
        if (!already) {
          api.post("/payment-methods", {
            type: "bank", label: bank ? `${bank} •••• ${iban.slice(-4)}` : `Compte •••• ${iban.slice(-4)}`,
            holder, iban, bank_name: bank || undefined, bic_swift: bic || undefined, last4: iban.slice(-4),
          }, { __silent: true } as any).then(() => setSavedBanks((l) => [...l, { type: "bank", holder, iban, bank_name: bank, bic_swift: bic }])).catch(() => {
            showToast(t("bankFlow.accountNotSaved"), "info");
          });
        }
      }
      // Rafraîchir le solde localement + dans le store auth — le refetch
      // local est cosmétique (l'écran se ferme juste après) : on trace en
      // console au lieu d'un toast qui bruiserait le succès du virement.
      try {
        const r = await api.get("/wallet", { __silent: true } as any);
        setWallet(r.data);
      } catch (e) { console.warn("[bank-transfer] refetch wallet après virement", e); }
      await refreshMe();
      showToast(`${v.toFixed(2)} ${fmtCcy(ccy || wallet?.currency || "EUR")} ${t("walletOps2.willCredit")} ${iban.slice(-4).padStart(iban.length, "•")}`, "info");
      goBack(router);
    } catch (e: any) {
      setErr(apiError(e));
    } finally { setBusy(false); }
  };

  return (
    <Screen title={t("walletOps.bankTitle")} back hero scroll={false}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: spacing.xxxl }}>
        <LinearGradient colors={[colors.primary.base, colors.primary.base]} style={styles.balanceCard}>
          <TText variant="caption" color="rgba(255,255,255,0.7)">Solde Portefeuille disponible</TText>
          <TText variant="display" weight="extraBold" color="white" style={{ marginTop: 4 }}>
            {currentWallet ? `${(currentWallet.balance || 0).toFixed(2)} ${fmtCcy(currentWallet.currency || "EUR")}` : "…"}
          </TText>
          <View style={styles.infoRow}>
            <Ionicons name="information-circle-outline" size={14} color="rgba(255,255,255,0.7)" />
            <TText variant="label" color="rgba(255,255,255,0.7)" style={{ marginLeft: 6 }}>
              Délai 1-3 jours ouvrés{fee != null ? ` • Frais ${fee.toFixed(2)} ${fmtCcy(ccy || wallet?.currency || "EUR")}` : ""}
            </TText>
          </View>
        </LinearGradient>

        {/* Comptes bancaires enregistrés — pré-remplissage en un tap */}
        {savedBanks.length > 0 ? (
          <>
            <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6 }}>
              Comptes enregistrés
            </TText>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
              {savedBanks.map((b: any) => {
                const active = (b.iban || "").replace(/\s+/g, "") === iban.replace(/\s+/g, "") && !!b.iban;
                return (
                  <TouchableOpacity
                    key={b.id || b.iban}
                    onPress={() => pickBank(b)}
                    style={[styles.bankChip, active && { borderColor: colors.primary.base, backgroundColor: colors.overlays.primarySoft }]}
                  >
                    <Ionicons name="business-outline" size={15} color={colors.primary.base} />
                    <TText variant="label" weight="bold" style={{ marginLeft: 6 }} numberOfLines={1}>
                      {b.bank_name || t("bankFlow.defaultBank")} •••• {String(b.iban || "").slice(-4)}
                    </TText>
                    {active ? <Ionicons name="checkmark-circle" size={15} color={colors.primary.base} style={{ marginLeft: 4 }} /> : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        ) : null}

        <Input testID="bt-amount" label={t("bankFlow.amountLabel", { ccy: fmtCcy(ccy || wallet?.currency || "EUR") })} value={amount} onChangeText={setAmount} icon="cash-outline" keyboardType="decimal-pad" placeholder="100,00" />
        <Input testID="bt-holder" label={t("bankFlow.holderLabel")} value={holder} onChangeText={setHolder} icon="person-outline" placeholder="Aminata Diallo" />
        <Input testID="bt-iban" label="IBAN" value={iban} onChangeText={setIban} icon="card-outline" autoCapitalize="characters" placeholder="SN08 SN01 0152 0000 0012 3456 78" />
        <Input testID="bt-bank" label={t("bankFlow.bankNameLabel")} value={bank} onChangeText={setBank} icon="business-outline" placeholder={t("bankFlow.bankPh")} />
        <Input testID="bt-bic" label={t("bankFlow.bicLabel")} value={bic} onChangeText={setBic} icon="key-outline" autoCapitalize="characters" placeholder="ABSNSNDX" />

        <TouchableOpacity style={styles.saveCheck} onPress={() => setSaveBank((v) => !v)} activeOpacity={0.7}>
          <Ionicons name="bookmark-outline" size={18} color={colors.primary.base} />
          <TText variant="caption" color={colors.primary.base} weight="semiBold" style={{ marginLeft: 8, flex: 1 }}>
            Enregistrer ce compte bancaire pour mes prochains virements
          </TText>
          <Ionicons name={saveBank ? "checkbox" : "square-outline"} size={18} color={colors.primary.base} />
        </TouchableOpacity>

        {err ? <TText variant="caption" color={colors.status.error} style={{ marginTop: 8 }}>{err}</TText> : null}

        <Button testID="bt-submit" title={t("walletOps.submit")} icon="arrow-forward" onPress={onPressSubmit} loading={busy} style={{ marginTop: spacing.lg }} />
      </ScrollView>

      {/* PIN-gate avant exécution du virement bancaire — le PIN est envoyé au backend
           (BankWithdrawIn l'exige). On utilise returnPinToCaller pour récupérer le PIN saisi. */}
      <PinGate
        visible={pinOpen}
        title={t("walletOps.bankTitle")}
        subtitle={t("bankFlow.pinSub", { amount: amount || "0", ccy: fmtCcy(ccy || wallet?.currency || "EUR") })}
        onSuccess={() => {}}
        returnPinToCaller={submitWithPin}
        submitError={err}
        onCancel={() => setPinOpen(false)}
      />
    </Screen>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
  balanceCard: { borderRadius: radii.xxl, padding: spacing.lg, marginBottom: spacing.lg },
  infoRow: { flexDirection: "row", alignItems: "center", marginTop: spacing.md },
  saveCheck: { flexDirection: "row", alignItems: "center", padding: 14, backgroundColor: c.overlays.primarySoft, borderRadius: radii.lg, marginTop: spacing.sm },
  bankChip: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 9, borderRadius: radii.full, backgroundColor: c.neutrals.surface, borderWidth: 1.5, borderColor: c.neutrals.border },
});
