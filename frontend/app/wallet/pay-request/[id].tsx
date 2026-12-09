/**
 * /wallet/pay-request/[id] — Récapitulatif d'une demande de paiement (payeur).
 *
 * Pré-rempli depuis le serveur : identité du destinataire et du payeur,
 * montant demandé (devise destinataire), débit converti (devise payeur,
 * taux FX réel), frais = 0. Confirmation par PIN via PinGate →
 * POST /wallet/payment-requests/{id}/pay → virement immédiat.
 * Après succès : propose d'ajouter le destinataire aux contacts s'il n'y
 * figure pas encore.
 */
import React, { useEffect, useState } from "react";
import { t, useLocale } from "../../../src/i18n";
import { View, StyleSheet, TouchableOpacity, ActivityIndicator, Modal } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { goBack } from "../../../src/utils/goBack";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../../src/components/Screen";
import { TText } from "../../../src/components/TText";
import { Button } from "../../../src/components/Button";
import { PinGate } from "../../../src/components/PinGate";
import { api, apiError } from "../../../src/api";
import { showToast } from "../../../src/toastBus";
import { useAuth } from "../../../src/store";
import { financialOpsBlockedMsg, isFullyVerified } from "../../../src/utils/verification";
import { formatMoney } from "../../../src/utils/money";
import { spacing, radii } from "../../../src/theme";
import { useThemedColors } from "../../../src/themeContext";

export default function PayRequestScreen() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const user = useAuth((s) => s.user);
  const refreshMe = useAuth((s) => s.refreshMe);

  const [req, setReq] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [pinOpen, setPinOpen] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payErr, setPayErr] = useState<string | null>(null);
  const [done, setDone] = useState<any | null>(null);
  const [contactPrompt, setContactPrompt] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get(`/wallet/payment-requests/${id}`, { __silent: true } as any);
        setReq(data);
        if (data.is_owner) setErr(t("clean.ownRequest"));
        else if (data.status === "EXPIRED") setErr(t("misc2.reqExpired"));
        else if (data.status === "CANCELLED") setErr(t("misc2.reqCancelled"));
        else if (data.status === "PAID") setErr(t("misc2.reqPaid"));
      } catch (e: any) {
        setErr(apiError(e));
      } finally { setLoading(false); }
    })();
  }, [id]);

  const pay = async (pin: string, transactionToken?: string) => {
    if (paying) return;
    setPaying(true); setPayErr(null);
    try {
      const { data } = await api.post(`/wallet/payment-requests/${id}/pay`, {
        pin: pin || undefined, transaction_token: transactionToken,
      }, { __silent: true } as any);
      await refreshMe();
      setPinOpen(false);
      setDone(data);
      // Ajout contact : proposé seulement si le destinataire n'y figure pas déjà
      try {
        const { data: contacts } = await api.get("/contacts", { __silent: true } as any);
        const pid = (data.requester_profile_id || "").toLowerCase();
        const exists = (contacts || []).some((c: any) =>
          (c.profile_id || "").toLowerCase() === pid && pid);
        if (!exists && pid) setContactPrompt(true);
      } catch {}
    } catch (e: any) {
      const msg = apiError(e);
      setPayErr(msg);
      if (e?.response?.status === 410 || e?.response?.status === 409) {
        setPinOpen(false); setErr(msg);
      }
    } finally { setPaying(false); }
  };

  const addContact = async () => {
    try {
      await api.post("/contacts", { full_name: done.requester_name, profile_id: done.requester_profile_id }, { __silent: true } as any);
      showToast(t("misc2.addedToContacts", { name: done.requester_name }), "success");
    } catch (e: any) { showToast(apiError(e), "error"); }
    finally { setContactPrompt(false); }
  };

  /* ---------- Rendus ---------- */
  if (loading) {
    return (
      <Screen title={t("misc2.payreqTitle")} back hero scroll={false}>
        <ActivityIndicator color={colors.primary.base} style={{ marginTop: 60 }} size="large" />
      </Screen>
    );
  }

  if (err || !req) {
    return (
      <Screen title={t("misc2.payreqTitle")} back hero scroll={false}>
        <View style={styles.endCard}>
          <View style={[styles.endIcon, { backgroundColor: "#EF4444" }]}>
            <Ionicons name="alert" size={36} color="white" />
          </View>
          <TText variant="title" weight="extraBold" align="center" style={{ marginTop: 14 }}>Demande indisponible</TText>
          <TText variant="body" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 6 }}>{err || "Introuvable"}</TText>
          <Button title="Retour" icon="arrow-back" onPress={() => goBack(router)} variant="outline" style={{ marginTop: spacing.lg }} />
        </View>
      </Screen>
    );
  }

  if (done) {
    return (
      <Screen title={t("misc2.paymentDone")} back hero scroll={false}>
        <View style={styles.endCard}>
          <View style={[styles.endIcon, { backgroundColor: "#10B981" }]}>
            <Ionicons name="checkmark" size={40} color="white" />
          </View>
          <TText variant="title" weight="extraBold" align="center" style={{ marginTop: 14 }}>{t("misc2.paymentSent")}</TText>
          <TText variant="body" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 6 }}>
            {formatMoney(done.paid_amount, done.paid_currency)} payés à {done.requester_name}
          </TText>
          <View style={styles.balanceChip}>
            <TText variant="caption" color={colors.status.success}>Nouveau solde</TText>
            <TText variant="title" weight="extraBold" color={colors.status.success}>{formatMoney(done.new_balance, done.paid_currency)}</TText>
          </View>
          <Button title={t("misc2.backToWallet")} icon="wallet" onPress={() => goBack(router)} style={{ marginTop: spacing.lg }} />
        </View>

        {/* Ajout automatique aux contacts (scénario alternatif de la story) */}
        <Modal visible={contactPrompt} transparent animationType="fade" onRequestClose={() => setContactPrompt(false)}>
          <View style={styles.backdrop}>
            <View style={[styles.promptSheet, { backgroundColor: colors.neutrals.surface }]}>
              <View style={styles.promptIcon}>
                <Ionicons name="person-add" size={26} color={colors.primary.base} />
              </View>
              <TText variant="subtitle" weight="extraBold" align="center" style={{ marginTop: 10 }}>
                Ajouter {done.requester_name} à vos contacts SENDBID ?
              </TText>
              <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 6 }}>
                Retrouvez-le facilement pour vos prochaines opérations.
              </TText>
              <Button testID="payreq-add-contact" title={t("misc2.addToContacts")} icon="person-add" onPress={addContact} style={{ marginTop: spacing.lg }} />
              <TouchableOpacity testID="payreq-skip-contact" onPress={() => setContactPrompt(false)} style={{ paddingVertical: 12 }}>
                <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary}>Plus tard</TText>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </Screen>
    );
  }

  const sameCcy = req.debit_currency === req.currency;

  return (
    <Screen title={t("misc2.confirmPayment")} back hero scroll>
      {/* Récap pré-rempli — identités des deux parties */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHead}>
          <Ionicons name="receipt" size={16} color={colors.primary.base} />
          <TText variant="caption" weight="extraBold" color={colors.primary.base} style={{ marginLeft: 6, letterSpacing: 0.5 }}>{t("clean.summaryCaps")}</TText>
        </View>

        <View style={styles.partyRow}>
          <View style={[styles.avatarSm, { backgroundColor: "#EF4444" }]}>
            <TText weight="extraBold" color="white">{(req.payer_name || "V").charAt(0).toUpperCase()}</TText>
          </View>
          <View style={{ flex: 1, marginLeft: 10 }}>
            <TText variant="label" color={colors.neutrals.textSecondary}>{t("clean.payerYou")}</TText>
            <TText weight="bold">{req.payer_name || user?.full_name}</TText>
            <TText variant="label" color={colors.neutrals.textSecondary}>@{req.payer_profile_id || user?.profile_id}</TText>
          </View>
          <Ionicons name="arrow-forward" size={18} color={colors.neutrals.textTertiary} />
        </View>

        <View style={[styles.partyRow, { marginTop: 10 }]}>
          <View style={[styles.avatarSm, { backgroundColor: "#10B981" }]}>
            <TText weight="extraBold" color="white">{(req.requester_name || "?").charAt(0).toUpperCase()}</TText>
          </View>
          <View style={{ flex: 1, marginLeft: 10 }}>
            <TText variant="label" color={colors.neutrals.textSecondary}>Destinataire</TText>
            <TText weight="bold">{req.requester_name}</TText>
            <TText variant="label" color={colors.neutrals.textSecondary}>@{req.requester_profile_id}</TText>
          </View>
        </View>

        <View style={styles.divider} />
        <KV label={t("misc2.amountRequested")} value={formatMoney(req.amount, req.currency)} colors={colors} />
        {!sameCcy && (
          <KV label={t("misc2.debitedWallet")} value={formatMoney(req.debit_amount, req.debit_currency)} sub={`Taux : 1 ${req.currency} ≈ ${req.fx_rate} ${req.debit_currency}`} colors={colors} />
        )}
        <KV label="Frais" value={formatMoney(0, req.debit_currency || req.currency)} sub="Virement P2P gratuit" colors={colors} />
        {req.note ? <KV label="Motif" value={req.note} colors={colors} /> : null}
        <View style={styles.totalRow}>
          <TText variant="body" weight="extraBold">{t("misc2.totalToPay")}</TText>
          <TText variant="title" weight="extraBold" color={colors.primary.base}>
            {formatMoney(req.debit_amount ?? req.amount, req.debit_currency || req.currency)}
          </TText>
        </View>
      </View>

      {/* Solde insuffisant → invite de recharge (scénario d'erreur de la story) */}
      {req.sufficient === false && (
        <View style={styles.warnCard}>
          <Ionicons name="warning" size={20} color="#B45309" />
          <View style={{ flex: 1, marginLeft: 10 }}>
            <TText variant="caption" weight="bold" color="#92400E">
              Solde insuffisant ({formatMoney(req.payer_balance || 0, req.debit_currency)} disponibles)
            </TText>
            <TText variant="label" color="#B45309" style={{ marginTop: 2 }}>{t("misc2.rechargeToPay")}</TText>
          </View>
        </View>
      )}
      {req.sufficient === false && (
        <Button title="Recharger mon wallet" icon="add-circle" variant="outline" onPress={() => router.push("/wallet/recharge" as any)} style={{ marginTop: 10 }} />
      )}

      {!isFullyVerified(user) && (
        <View style={styles.warnCard}>
          <Ionicons name="warning" size={20} color="#B45309" />
          <TText variant="caption" weight="bold" color="#92400E" style={{ flex: 1, marginLeft: 10 }}>{financialOpsBlockedMsg()}</TText>
        </View>
      )}

      <Button
        testID="payreq-confirm"
        title={`Payer ${formatMoney(req.debit_amount ?? req.amount, req.debit_currency || req.currency)}`}
        icon="lock-closed"
        onPress={() => setPinOpen(true)}
        disabled={req.sufficient === false || !isFullyVerified(user)}
        style={{ marginTop: spacing.lg }}
      />
      <TText variant="label" color={colors.neutrals.textTertiary} align="center" style={{ marginTop: 8 }}>
        Confirmation par votre code PIN à 6 chiffres — exécution immédiate
      </TText>

      <PinGate
        visible={pinOpen}
        title={t("misc2.confirmPayment")}
        subtitle={t("tpl.payRequestTo", { amount: formatMoney(req.debit_amount ?? req.amount, req.debit_currency || req.currency), name: req.requester_name })}
        returnPinToCaller={pay}
        submitError={payErr}
        onSuccess={() => setPinOpen(false)}
        onCancel={() => setPinOpen(false)}
      />
    </Screen>
  );
}

function KV({ label, value, sub, colors }: any) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", paddingVertical: 7 }}>
      <TText variant="caption" color={colors.neutrals.textSecondary}>{label}</TText>
      <View style={{ alignItems: "flex-end", maxWidth: "60%" }}>
        <TText variant="caption" weight="bold">{value}</TText>
        {sub ? <TText variant="label" color={colors.neutrals.textTertiary}>{sub}</TText> : null}
      </View>
    </View>
  );
}

const makeStyles = (colors: any) => StyleSheet.create({
  sectionCard: { backgroundColor: colors.neutrals.surface, borderRadius: radii.xl, padding: spacing.lg, marginTop: spacing.lg },
  sectionHead: { flexDirection: "row", alignItems: "center", marginBottom: 12 },
  partyRow: { flexDirection: "row", alignItems: "center", backgroundColor: colors.neutrals.bg, borderRadius: radii.lg, padding: 10 },
  avatarSm: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  divider: { height: 1, backgroundColor: colors.neutrals.border, marginVertical: 12 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.neutrals.border },
  warnCard: { flexDirection: "row", alignItems: "center", backgroundColor: "#FFFBEB", borderRadius: radii.lg, padding: 12, marginTop: spacing.lg, borderWidth: 1, borderColor: "#FDE68A" },
  endCard: { backgroundColor: colors.neutrals.surface, borderRadius: radii.xl, padding: spacing.xxl, marginTop: spacing.xl, alignItems: "center" },
  endIcon: { width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center" },
  balanceChip: { alignItems: "center", marginTop: spacing.md, backgroundColor: "#ECFDF5", borderRadius: radii.lg, paddingHorizontal: 18, paddingVertical: 10 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center", padding: spacing.lg },
  promptSheet: { width: "100%", maxWidth: 380, borderRadius: radii.xxl, padding: spacing.xl, alignItems: "center" },
  promptIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: "#022a6b1A", alignItems: "center", justifyContent: "center" },
});
