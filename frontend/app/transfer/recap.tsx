import React, { useEffect, useRef, useState } from "react";
import { countryName } from "../../src/utils/countryNames";
import { t } from "../../src/i18n";
import { View, StyleSheet, TouchableOpacity, InteractionManager, Modal, ActivityIndicator, Platform, TextInput } from "react-native";
import { useRouter } from "expo-router";
import { goBack } from "../../src/utils/goBack";
import * as WebBrowser from "expo-web-browser";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { Button } from "../../src/components/Button";
import { StepIndicator } from "../../src/components/StepIndicator";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PinGate } from "../../src/components/PinGate";
import { api, apiError } from "../../src/api";
import { showToast } from "../../src/toastBus";
import { useAuth, useDraft } from "../../src/store";
import { amountDecimals, fmtAmount, fmtRate, fmtRateStrongToWeak, modeLabel } from "../../src/txLabels";

const PURPOSE_KEYS: Record<string, string> = {
  "Aide familiale": "purposeFamily", "Épargne": "purposeSavings", "Éducation": "purposeEducation",
  "Investissement": "purposeInvestment", "Autres": "purposeOther",
};
const SOURCE_KEYS: Record<string, string> = {
  "Salaire": "sourceSalary", "Autres revenus": "sourceOtherIncome", "Économies": "sourceSavings",
  "Investissements": "sourceInvestments", "Emprunts et découverts bancaires": "sourceLoans", "Autre": "sourceOther",
};
import { financialOpsBlockedMsg, isFullyVerified } from "../../src/utils/verification";
import { colors, spacing, radii } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
import { useLocale } from "../../src/i18n";
export default function TransferStep3() {
  useLocale((st) => st.locale);
  const insets = useSafeAreaInsets();
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const router = useRouter();
  const draft = useDraft((s) => s.draft);
  const refreshMe = useAuth((s) => s.refreshMe);
  const wallet = useAuth((s) => s.wallet);
  const user = useAuth((s) => s.user);
  const sendCcy = wallet?.currency || "EUR";
  const [pinModal, setPinModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirmedTx, setConfirmedTx] = useState<any>(null);
  // ── Paiement par carte intégré (solde insuffisant) ──────────────────
  // Étapes visibles : débit carte → crédit wallet → finalisation transfert.
  const [cardPay, setCardPay] = useState<null | {
    sessionId: string;
    stage: "card" | "credit" | "transfer" | "done";
    creditedAmount?: number;
    creditedCurrency?: string;
  }>(null);
  const cardPollRef = useRef<any>(null);
  useEffect(() => () => { if (cardPollRef.current) clearTimeout(cardPollRef.current); }, []);
  // Hook placé AVANT le return conditionnel pour respecter rules-of-hooks
  const [knowBen, setKnowBen] = useState<null | boolean>(null);
  // ── Virement programmé : date + heure + récurrence → POST /scheduled-transfers
  const [schedModal, setSchedModal] = useState(false);
  const [schedDate, setSchedDate] = useState("");
  const [schedTime, setSchedTime] = useState("09:00");
  const [schedFreq, setSchedFreq] = useState<"once" | "weekly" | "monthly">("once");
  const [schedBusy, setSchedBusy] = useState(false);

  // Sentinel: redirect ONLY on truly cold mount (deep-link / refresh) without a draft.
  const hadDraftRef = useRef(false);
  // Le draft serveur n'est créé QU'UNE FOIS par session de validation.
  // IMPORTANT : ce useRef DOIT être avant le early-return ci-dessous —
  // quand useDraft.clear() vide le draft après succès, le composant re-render
  // → draft=null → return null → si un hook est après, React crash
  // ("Rendered fewer hooks than expected" = l'app qui se ferme).
  const draftIdRef = useRef<string | null>(null);
  useEffect(() => { if (draft) hadDraftRef.current = true; }, [draft]);
  useEffect(() => {
    if (!draft && !hadDraftRef.current) router.replace("/transfer/new");
  }, [draft, router]);

  if (!draft) {
    return null;
  }

  // Payload /transfers/draft — source unique (était dupliqué dans confirm()
  // et ensureServerDraft(), ce qui avait déjà causé l'oubli d'un champ).
  const buildDraftPayload = () => ({
    destination_country: draft.destination_country,
    destination_currency: draft.destination_currency,
    send_currency: wallet?.currency || "EUR",
    send_amount: draft.send_amount,
    receive_amount: draft.receive_amount,
    fx_rate: draft.fx_rate,
    // Le cap des bids agents est basé strictement sur ce pourcentage.
    fee_percent: draft.fee_percent,
    delivery_mode: draft.delivery_mode,
    beneficiary: draft.beneficiary,
    delivery_details: draft.delivery_details,
    purpose: draft.purpose,
    source_of_funds: draft.source_of_funds,
  });

  const fee = draft.fee_percent ? (draft.send_amount * draft.fee_percent) / 100 : 0;
  // "Autres frais" : placeholder réservé pour des frais additionnels futurs
  // (ex: marge de change, frais de réseau, frais bancaires destinataire…).
  // Pour l'instant 0,00 EUR — peut être branché sur draft.other_fees plus tard.
  const otherFees = (draft as any).other_fees ? Number((draft as any).other_fees) : 0;
  const total = draft.send_amount + fee + otherFees;
  const insufficient = !!wallet && wallet.balance < total;

  // Chaque retry PIN/biométrie réutilise le MÊME draft_id — l'idempotence
  // du endpoint /confirm (lookup par draft_id) garantit un seul transfert
  // même si le client retente après un timeout ou une coupure réseau.
  const confirm = async (pin: string, transactionToken?: string) => {
    if (loading) return; // anti double-soumission (double-tap sur Valider)
    if (!isFullyVerified(user)) {
      setErr(financialOpsBlockedMsg());
      return;
    }
    setLoading(true);
    setErr(null);
    try {
      if (!draftIdRef.current) {
        const draftRes = await api.post("/transfers/draft", buildDraftPayload(), { __silent: true } as any);
        draftIdRef.current = draftRes.data.id;
      }
      let confirmed;
      try {
        confirmed = await api.post("/transfers/confirm", {
          draft_id: draftIdRef.current,
          pin: pin || undefined,
          transaction_token: transactionToken,
        }, { __silent: true } as any);
      } catch (e: any) {
        // Timeout/réseau sans réponse → le serveur a peut-être déjà créé le
        // transfert. On vérifie les transferts récents AVANT de laisser un
        // retry recréer un draft — sinon on débitait le wallet 2 fois.
        if (!e?.response) {
          try {
            const recent = await api.get("/transfers", { params: { limit: 10 }, __silent: true } as any);
            const rows = recent.data?.items || (Array.isArray(recent.data) ? recent.data : []);
            const match = rows.find((x: any) =>
              Math.abs((x.send_amount || 0) - draft.send_amount) < 0.01 &&
              x.destination_currency === draft.destination_currency &&
              Date.now() - new Date(x.created_at).getTime() < 120000);
            if (match) { confirmed = { data: match }; }
          } catch {}
        }
        if (!confirmed) {
          if ([404, 409].includes(e?.response?.status)) draftIdRef.current = null;
          throw e;
        }
      }
      // Vider le brouillon : le transfert est créé, le formulaire ne doit
      // pas réapparaître pré-rempli si l'utilisateur en lance un nouveau.
      useDraft.getState().clear();
      const tid = confirmed.data.id;
      setPinModal(false);
      // PinGate est un OVERLAY (plus de Modal native) → la navigation vers la
      // page succès (globe animé) est sûre. InteractionManager attend la fin
      // du cycle de rendu pour démonter proprement l'overlay avant de pousser
      // la nouvelle route — refreshMe ensuite, en arrière-plan.
      InteractionManager.runAfterInteractions(() => {
        router.replace({ pathname: "/transfer/success", params: { transfer_id: tid } });
        refreshMe();
      });
    } catch (e: any) {
      setErr(apiError(e));
    } finally {
      setLoading(false);
    }
  };

  // ── Solde insuffisant → recharge carte + poursuite du transfert ──────
  // Flux : draft serveur → session Stripe (metadata transfer_payment) →
  // le webhook crédite le wallet PUIS finalise le transfert. Le client ne
  // fait que suivre la progression via /payments/checkout/status.
  const ensureServerDraft = async (): Promise<string> => {
    if (!draftIdRef.current) {
      const draftRes = await api.post("/transfers/draft", buildDraftPayload(), { __silent: true } as any);
      draftIdRef.current = draftRes.data.id;
    }
    return draftIdRef.current as string;
  };

  const pollCardSession = (sessionId: string, draftId: string, attempts = 0) => {
    if (attempts > 60) { setCardPay(null); setErr(t("transferFlow.errVerifyExpired")); return; }
    (async () => {
      try {
        const { data } = await api.get(`/payments/checkout/status/${sessionId}`, { __silent: true } as any);
        if (data.payment_status === "paid" && !data.credited) {
          setCardPay((s) => s && { ...s, stage: "credit" });
        }
        if (data.credited) {
          setCardPay((s) => s && { ...s, stage: "transfer", creditedAmount: data.amount, creditedCurrency: data.currency });
          // Le serveur finalise le transfert — on le retrouve par draft_id.
          try {
            const recent = await api.get("/transfers", { params: { limit: 10 }, __silent: true } as any);
            const rows = recent.data?.items || (Array.isArray(recent.data) ? recent.data : []);
            const match = rows.find((x: any) => x.draft_id === draftId);
            if (match) {
              setCardPay((s) => s && { ...s, stage: "done" });
              useDraft.getState().clear();
              setTimeout(() => {
                setCardPay(null);
                InteractionManager.runAfterInteractions(() => {
                  router.replace({ pathname: "/transfer/success", params: { transfer_id: match.id } });
                  refreshMe();
                });
              }, 1200);
              return;
            }
          } catch {}
        }
        if (data.status === "expired") { setCardPay(null); setErr(t("transferFlow.errPaySessionExpired")); return; }
      } catch {}
      cardPollRef.current = setTimeout(() => pollCardSession(sessionId, draftId, attempts + 1), 2000);
    })();
  };

  const payByCard = async () => {
    if (loading) return;
    if (!isFullyVerified(user)) { setErr(financialOpsBlockedMsg()); return; }
    setLoading(true);
    setErr(null);
    try {
      const draftId = await ensureServerDraft();
      const origin = Platform.OS === "web" && typeof window !== "undefined"
        ? window.location.origin
        : (process.env.EXPO_PUBLIC_BACKEND_URL || "").replace(/\/$/, "");
      const { data } = await api.post("/transfers/pay-with-card", { draft_id: draftId, origin_url: origin }, { __silent: true } as any);
      setCardPay({ sessionId: data.session_id, stage: "card" });
      if (data.url) {
        try { await WebBrowser.openBrowserAsync(data.url); } catch {}
      }
      pollCardSession(data.session_id, draftId);
    } catch (e: any) {
      setErr(apiError(e));
      if ([404, 409].includes(e?.response?.status)) draftIdRef.current = null;
    } finally {
      setLoading(false);
    }
  };

  const cancelCardPay = () => {
    if (cardPollRef.current) clearTimeout(cardPollRef.current);
    setCardPay(null);
    setErr(t("transferFlow.errCardInterrupted"));
  };

  // ── Virement programmé : envoie le draft au scheduler backend au lieu de
  // le confirmer tout de suite. Le serveur créera un brouillon frais (taux du
  // jour) à l'échéance et notifiera l'utilisateur pour confirmation PIN.
  const schedule = async () => {
    if (schedBusy) return;
    const when = new Date(`${schedDate}T${schedTime || "09:00"}:00`);
    if (!schedDate || Number.isNaN(when.getTime())) {
      showToast(t("finalBits.dateInvalid"), "error"); return;
    }
    if (when.getTime() <= Date.now()) {
      showToast(t("finalBits.dateFuture"), "error"); return;
    }
    setSchedBusy(true);
    try {
      await api.post("/scheduled-transfers", {
        draft: buildDraftPayload(),
        schedule_at: when.toISOString(),
        recurrence: schedFreq,
      });
      useDraft.getState().clear();
      setSchedModal(false);
      showToast(t("finalBits.scheduled"), "success");
      router.replace("/scheduled-transfers" as any);
    } catch (e: any) {
      showToast(apiError(e), "error");
    } finally {
      setSchedBusy(false);
    }
  };

  // Fallback inline : si la navigation vers /transfer/success n'a pas pu se
  // faire (routeur indisponible), l'utilisateur a quand même un écran succès.
  if (confirmedTx) {
    return (
      <Screen title={t("transferFlow.recap")} back={false} hero>
        <View style={{ alignItems: "center", paddingVertical: spacing.xl }}>
          <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: colors.status.success, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="checkmark" size={40} color="white" />
          </View>
          <TText variant="title" weight="extraBold" style={{ marginTop: spacing.md }}>{t("transferFlow.created")}</TText>
          <TText variant="body" weight="bold" color={colors.primary.base} style={{ marginTop: 6 }}>
            {fmtAmount(confirmedTx.receive_amount, confirmedTx.destination_currency)} {confirmedTx.destination_currency}
          </TText>
          {confirmedTx.withdrawal_code ? (
            <>
              <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: spacing.lg }}>
                {t("transferFlow.withdrawalCode")}
              </TText>
              <TText variant="title" weight="extraBold" style={{ letterSpacing: 3, marginTop: 4 }}>{confirmedTx.withdrawal_code}</TText>
            </>
          ) : null}
          {confirmedTx.status === "BIDDING" ? (
            <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: spacing.md }}>
              {t("transferFlow.biddingNote")}
            </TText>
          ) : null}
        </View>
        <Button title={t("transferFlow.follow")} icon="arrow-forward" onPress={() => router.replace(`/transfer/${confirmedTx.id}` as any)} />
        <Button title={t("transferFlow.backHome")} icon="home-outline" variant="outline" onPress={() => router.replace("/(tabs)" as any)} style={{ marginTop: 8 }} />
      </Screen>
    );
  }

  return (
    <Screen title={t("transferFlow.recap")} back hero footer={
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Button testID="transfer-edit" title={t("common.edit")} icon="create-outline" variant="outline" onPress={() => goBack(router)} style={{ flex: 1, minWidth: 0 }} />
        <TouchableOpacity
          testID="transfer-schedule"
          accessibilityLabel="Programmer"
          onPress={() => setSchedModal(true)}
          style={{ width: 50, borderRadius: radii.lg, borderWidth: 1.5, borderColor: colors.primary.base, alignItems: "center", justifyContent: "center", backgroundColor: colors.neutrals.surface }}
        >
          <Ionicons name="calendar-outline" size={22} color={colors.primary.base} />
        </TouchableOpacity>
        <Button testID="transfer-confirm" title={t("common.confirm")} icon="lock-closed" onPress={() => setPinModal(true)} disabled={insufficient || knowBen !== true} style={{ flex: 1, minWidth: 0 }} />
      </View>
    }>
      <StepIndicator step={2} total={2} />
      <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: spacing.lg }}>
        {t("transferFlow.step2Caption")}
      </TText>

      <View style={styles.heroBox}>
        <TText variant="caption" color={colors.neutrals.textSecondary}>
          {t("transferFlow.theyReceive")}
        </TText>
        <TText variant="display" weight="extraBold" color={colors.primary.base}>
          {fmtAmount(draft.receive_amount, draft.destination_currency)} {draft.destination_currency}
        </TText>
        <TText variant="caption" color={colors.neutrals.textSecondary}>
          {draft.beneficiary.full_name} • {draft.destination_country_name || countryName(draft.destination_country)}
        </TText>
        {/* Spec v6.4 : pour les remises en espèces, afficher la ville du bénéficiaire */}
        {draft.delivery_mode === "cash" && (draft.beneficiary?.city) ? (
          <TText variant="label" weight="extraBold" color={colors.neutrals.textPrimary} style={{ marginTop: 4 }}>
            <Ionicons name="location" size={12} color={colors.primary.base} /> {t("transferFlow.receiveIn", { city: draft.beneficiary.city })}
          </TText>
        ) : null}
      </View>

      <View style={[styles.box, { backgroundColor: colors.neutrals.surface }]}>
        <TText variant="caption" weight="extraBold" color={colors.neutrals.textSecondary} style={{ marginBottom: 8, letterSpacing: 0.5 }}>
          {t("transferFlow.detailHeader")}
        </TText>
        <Row label={t("transferFlow.amountSent")} value={`${draft.send_amount.toFixed(2)} ${sendCcy}`} />
        {/* Détail des frais toujours visible — pas de volet déroulant, le
            client doit voir la décomposition sans action supplémentaire. */}
        <Row label={t("transferFlow.feesPct", { pct: draft.fee_percent ?? 0 })} value={`${fmtAmount(fee, sendCcy)} ${sendCcy}`} />
        <Row label={t("transferFlow.otherFeesRow")} value={`${fmtAmount(otherFees, sendCcy)} ${sendCcy}`} />
        <View style={styles.divider} />
        <Row label={t("transferFlow.totalDebit")} value={`${total.toFixed(2)} ${sendCcy}`} bold />
      </View>

      <View style={[styles.box, { backgroundColor: colors.neutrals.surface }]}>
        <TText variant="caption" weight="extraBold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6, letterSpacing: 0.5 }}>
          {t("transferFlow.infoHeader")}
        </TText>
        <Row label={t("transferFlow.fxRateRow")} value={fmtRateStrongToWeak(draft.fx_rate, sendCcy, draft.destination_currency)} />
        <Row label={t("transferFlow.deliveryModeRow")} value={modeLabel(draft.delivery_mode)} />
        <Row label={t("transferFlow.purposeRowLbl")} value={t("transferFlow." + (PURPOSE_KEYS[draft.purpose] ?? "purposeOther"))} />
      </View>

      <View style={[styles.box, { backgroundColor: colors.overlays.successSoft, borderColor: colors.status.success + "33" }]}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Ionicons name="wallet-outline" size={20} color={colors.status.success} />
          <TText variant="body" weight="semiBold" style={{ marginLeft: 8 }}>
            {t("transferFlow.mainBalance", { balance: wallet?.balance.toFixed(2), ccy: sendCcy })}
          </TText>
        </View>
        {wallet && wallet.balance < total ? (
          <View style={{ marginTop: 6 }}>
            <TText variant="caption" color={colors.status.error} style={{ marginBottom: 6 }}>
              {t("transferFlow.insufficientMsg", { amount: (total - wallet.balance).toFixed(2), ccy: sendCcy })}
            </TText>
            <Button
              testID="recap-pay-card"
              title={t("transferFlow.payCardContinue")}
              icon="card-outline"
              onPress={payByCard}
              loading={loading}
            />
            <Button
              testID="recap-recharge"
              title={t("transferFlow.rechargeWallet")}
              icon="add-circle-outline"
              variant="outline"
              onPress={() => router.push("/wallet/recharge" as any)}
              style={{ marginTop: 8 }}
            />
          </View>
        ) : null}
      </View>

      {/* Disclaimer connaissance du bénéficiaire */}
      <View style={[styles.box, { backgroundColor: colors.neutrals.surface, borderColor: colors.neutrals.border }]}>
        <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 4 }}>
          <Ionicons name="alert-circle" size={16} color={colors.status.pending} />
          <TText weight="extraBold" color={colors.neutrals.textPrimary} style={{ marginLeft: 6, fontSize: 13 }}>{t("transferFlow.knowBenTitle")}</TText>
        </View>
        <TText style={{ fontSize: 11, lineHeight: 15 }} color={colors.neutrals.textSecondary}>
          {t("transferFlow.knowBenWarning")}
        </TText>
        <View style={{ flexDirection: "row", gap: 6, marginTop: 8 }}>
          <TouchableOpacity testID="know-ben-yes" onPress={() => setKnowBen(true)} style={[{ flex: 2, paddingVertical: 7, borderRadius: 999, alignItems: "center", borderWidth: 1.5 }, knowBen === true ? { backgroundColor: colors.status.success, borderColor: colors.status.success } : { borderColor: colors.neutrals.border, backgroundColor: colors.neutrals.surface }]}>
            <TText weight="extraBold" style={{ fontSize: 12 }} color={knowBen === true ? "white" : colors.neutrals.textPrimary}>{t("transferFlow.knowBenYes")}</TText>
          </TouchableOpacity>
          <TouchableOpacity testID="know-ben-no" onPress={() => setKnowBen(false)} style={[{ flex: 1, paddingVertical: 7, borderRadius: 999, alignItems: "center", borderWidth: 1.5 }, knowBen === false ? { backgroundColor: colors.status.error, borderColor: colors.status.error } : { borderColor: colors.neutrals.border, backgroundColor: colors.neutrals.surface }]}>
            <TText weight="extraBold" style={{ fontSize: 12 }} color={knowBen === false ? "white" : colors.neutrals.textPrimary}>{t("transferFlow.knowBenNo")}</TText>
          </TouchableOpacity>
        </View>
        {knowBen === false ? (
          <TText variant="caption" color={colors.status.error} style={{ marginTop: 6, fontSize: 11 }}>
            {t("transferFlow.knowBenBlocked")}
          </TText>
        ) : null}
      </View>

      {/* Maquette : paire « Modifier » / « Confirmer » côte à côte —
          Modifier renvoie au formulaire pour ajuster montant/bénéficiaire */}
      {err && err.toLowerCase().includes("insuffisant") ? (
        <Button
          testID="recap-recharge-after-fail"
          title={t("transferFlow.rechargeToContinue")}
          icon="add-circle-outline"
          variant="outline"
          onPress={() => router.push("/wallet/recharge" as any)}
          style={{ marginTop: 8 }}
        />
      ) : null}

      <PinGate
        visible={pinModal}
        title={t("transferFlow.pinTitle")}
        subtitle={t("transferFlow.pinSub")}
        onSuccess={() => {}}
        returnPinToCaller={confirm}
        submitError={err}
        onCancel={() => setPinModal(false)}
        allowBiometric
      />

      {/* Programmation : date + heure + récurrence → le backend déclenchera
          le transfert à l'échéance (notification + confirmation PIN). */}
      <Modal visible={schedModal} transparent animationType="fade" onRequestClose={() => setSchedModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.cardPaySheet, { marginBottom: insets.bottom }]}>
            <TText variant="title" weight="extraBold" align="center">Programmer ce virement</TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 6 }}>
              Le transfert sera préparé à la date choisie — vous le confirmerez alors avec votre PIN.
            </TText>
            <TText variant="label" weight="extraBold" color={colors.neutrals.textSecondary} style={{ marginTop: spacing.lg }}>DATE (AAAA-MM-JJ)</TText>
            <TextInput
              testID="sched-date"
              value={schedDate}
              onChangeText={setSchedDate}
              placeholder={new Date(Date.now() + 86400000).toISOString().slice(0, 10)}
              placeholderTextColor={colors.neutrals.textTertiary}
              keyboardType="numbers-and-punctuation"
              style={[styles.schedInput, { borderColor: colors.neutrals.border, color: colors.neutrals.textPrimary }]}
            />
            <TText variant="label" weight="extraBold" color={colors.neutrals.textSecondary} style={{ marginTop: spacing.md }}>HEURE</TText>
            <TextInput
              testID="sched-time"
              value={schedTime}
              onChangeText={setSchedTime}
              placeholder="09:00"
              placeholderTextColor={colors.neutrals.textTertiary}
              keyboardType="numbers-and-punctuation"
              style={[styles.schedInput, { borderColor: colors.neutrals.border, color: colors.neutrals.textPrimary }]}
            />
            <TText variant="label" weight="extraBold" color={colors.neutrals.textSecondary} style={{ marginTop: spacing.md }}>{t("clean.recurrenceCaps")}</TText>
            <View style={{ flexDirection: "row", gap: 8, marginTop: 6 }}>
              {([["once", "Une fois"], ["weekly", "Hebdo"], ["monthly", "Mensuel"]] as const).map(([k, lbl]) => (
                <TouchableOpacity
                  key={k}
                  testID={`sched-freq-${k}`}
                  onPress={() => setSchedFreq(k)}
                  style={{ flex: 1, paddingVertical: 9, borderRadius: 999, alignItems: "center", borderWidth: 1.5,
                    borderColor: schedFreq === k ? colors.primary.base : colors.neutrals.border,
                    backgroundColor: schedFreq === k ? colors.overlays.primarySoft : colors.neutrals.surface }}
                >
                  <TText weight="extraBold" style={{ fontSize: 12 }} color={schedFreq === k ? colors.primary.base : colors.neutrals.textSecondary}>{lbl}</TText>
                </TouchableOpacity>
              ))}
            </View>
            <Button testID="sched-submit" title="Programmer" icon="calendar" onPress={schedule} loading={schedBusy} style={{ marginTop: spacing.lg }} />
            <Button title={t("common.cancel")} variant="ghost" onPress={() => setSchedModal(false)} style={{ marginTop: 4 }} />
          </View>
        </View>
      </Modal>

      {/* Progression du paiement carte : débit carte → crédit wallet →
          finalisation automatique du transfert */}
      <Modal visible={!!cardPay} transparent animationType="fade" onRequestClose={cancelCardPay}>
        <View style={styles.modalOverlay}>
          <View style={[styles.cardPaySheet, { marginBottom: insets.bottom }]}>
            <TText variant="title" weight="extraBold" align="center">{t("transferFlow.paymentInProgress")}</TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 4, marginBottom: spacing.lg }}>
              {t("transferFlow.paymentAutoResume")}
            </TText>
            <PayStep
              done={!!cardPay && ["credit", "transfer", "done"].includes(cardPay.stage)}
              active={cardPay?.stage === "card"}
              label={t("transferFlow.cardDebit")}
            />
            <PayStep
              done={!!cardPay && ["transfer", "done"].includes(cardPay.stage)}
              active={cardPay?.stage === "credit"}
              label={cardPay?.creditedAmount
                ? t("transferFlow.walletCredited", { amount: Number(cardPay.creditedAmount).toFixed(2), ccy: cardPay.creditedCurrency || sendCcy })
                : t("transferFlow.walletCredit")}
            />
            <PayStep
              done={cardPay?.stage === "done"}
              active={cardPay?.stage === "transfer"}
              label={t("transferFlow.finalizing")}
            />
            {cardPay?.stage !== "done" ? (
              <TouchableOpacity onPress={cancelCardPay} style={{ marginTop: spacing.lg, alignSelf: "center" }}>
                <TText variant="caption" color={colors.neutrals.textSecondary}>{t("transferFlow.hidePayment")}</TText>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

function PayStep({ done, active, label }: { done: boolean; active: boolean; label: string }) {
  const colors = useThemedColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 10 }}>
      {done ? (
        <Ionicons name="checkmark-circle" size={22} color={colors.status.success} />
      ) : active ? (
        <ActivityIndicator size="small" color={colors.primary.base} />
      ) : (
        <Ionicons name="ellipse-outline" size={20} color={colors.neutrals.border} />
      )}
      <TText variant="body" weight={done || active ? "semiBold" : "regular"}
        color={done ? colors.status.success : active ? colors.neutrals.textPrimary : colors.neutrals.textSecondary}
        style={{ marginLeft: 10, flex: 1 }}>
        {label}
      </TText>
    </View>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 6 }}>
      <TText variant="body" color={colors.neutrals.textSecondary}>{label}</TText>
      <TText variant="body" weight={bold ? "extraBold" : "semiBold"} color={bold ? colors.primary.base : colors.neutrals.textPrimary}>
        {value}
      </TText>
    </View>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
  heroBox: {
    backgroundColor: c.overlays.primarySoft, padding: spacing.lg,
    borderRadius: radii.xl, alignItems: "center",
  },
  box: {
    backgroundColor: c.neutrals.surface, padding: spacing.lg,
    borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border,
    marginTop: spacing.md,
  },
  divider: { height: 1, backgroundColor: c.neutrals.border, marginVertical: 8 },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  modalSheet: {
    backgroundColor: c.neutrals.surface,
    borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl,
    padding: spacing.lg, paddingBottom: spacing.xl,
  },
  cardPaySheet: {
    backgroundColor: c.neutrals.surface,
    borderRadius: radii.xxl,
    padding: spacing.xl,
    marginHorizontal: spacing.lg,
    borderWidth: 1, borderColor: c.neutrals.border,
  },
  schedInput: {
    borderWidth: 1, borderRadius: radii.md, paddingHorizontal: 12,
    paddingVertical: 10, marginTop: 6, fontSize: 15,
  },
});
