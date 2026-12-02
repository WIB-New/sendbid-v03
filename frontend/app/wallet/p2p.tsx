import React, { useEffect, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { t, useLocale } from "../../src/i18n";
import { View, StyleSheet, Modal, TouchableOpacity, Alert, Platform, FlatList, ActivityIndicator } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { PinGate } from "../../src/components/PinGate";
import { PhoneFieldSplit } from "../../src/components/PhoneFieldSplit";
import { api, apiError } from "../../src/api";
import { showToast } from "../../src/toastBus";
import { useAuth } from "../../src/store";
import { FINANCIAL_OPS_BLOCKED_MSG, isFullyVerified } from "../../src/utils/verification";
import { colors, spacing, radii } from "../../src/theme";
import { formatMoney } from "../../src/utils/money";
import { useThemedColors } from "../../src/themeContext";
// Virement P2P gratuit v6.4 — refonte design lisible (hero gradient + cards séparées,
// solde en évidence, contrastes corrects, layout aéré).
export default function P2P() {
  const insets = useSafeAreaInsets();
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const wallet = useAuth((s) => s.wallet);
  const user = useAuth((s) => s.user);
  const refreshMe = useAuth((s) => s.refreshMe);
  const params = useLocalSearchParams<{ profile_id?: string; full_name?: string; target?: string; currency?: string }>();
  const router = useRouter();
  const [recipient, setRecipient] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [pinModal, setPinModal] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState<{ amount: number; balance: number } | null>(null);
  const [benOpen, setBenOpen] = useState(false);
  const [bens, setBens] = useState<any[]>([]);
  const [benLoading, setBenLoading] = useState(false);

  // Pré-remplir si destination passée en paramètre (contacts ou scan QR/SBTag)
  useEffect(() => {
    const target = params.target || params.profile_id;
    if (target) setRecipient(String(target));
    if (params.full_name) setRecipientName(String(params.full_name));
  }, [params.profile_id, params.full_name, params.target]);

  // Vérification du destinataire AVANT le PIN : si l'identifiant ressemble à
  // un SBTag/PBTag, on le résout tout de suite (nom affiché, "introuvable"
  // signalé immédiatement — pas après la saisie du code).
  const [tagStatus, setTagStatus] = useState<"idle" | "checking" | "found" | "notfound">("idle");
  useEffect(() => {
    const tag = recipient.trim().replace(/^@/, "");
    if (!/^[A-Za-z]{2}\d{4,}$/.test(tag)) { setTagStatus("idle"); return; }
    let alive = true;
    setTagStatus("checking");
    const t = setTimeout(async () => {
      try {
        const { data } = await api.get(`/users/by-tag/${encodeURIComponent(tag)}`, { __silent: true } as any);
        if (!alive) return;
        setTagStatus("found");
        if (data?.full_name) setRecipientName(data.full_name);
      } catch (e: any) {
        if (!alive) return;
        setTagStatus(e?.response?.status === 404 ? "notfound" : "idle");
      }
    }, 400);
    return () => { alive = false; clearTimeout(t); };
  }, [recipient]);

  const openBeneficiaries = async () => {
    setBenOpen(true);
    if (bens.length || benLoading) return;
    setBenLoading(true);
    try {
      const r = await api.get("/beneficiaries", { __silent: true } as any);
      setBens((r.data || []).filter((b: any) => b.phone));
    } catch (e: any) {
      setErr(apiError(e));
    } finally {
      setBenLoading(false);
    }
  };

  const pickBeneficiary = (b: any) => {
    setRecipient(String(b.phone));
    setRecipientName(String(b.full_name || ""));
    setBenOpen(false);
  };

  // Devise du portefeuille débité — carte sélectionnée dans l'onglet
  // Portefeuille (?currency=XXX), sinon principal. Le solde affiché est
  // celui du BON portefeuille (pas toujours le principal).
  const walletCcy = (params.currency as string) || wallet?.currency || "EUR";
  const selWallet = ((wallet as any)?.wallets || []).find((w: any) => w.currency === walletCcy);
  const balance = selWallet ? (selWallet.balance || 0) : (wallet?.balance || 0);
  // Maquette : les francs CFA s'affichent « F CFA » (pas le code ISO XAF/XOF)
  const dispCcy = (walletCcy === "XAF" || walletCcy === "XOF") ? "F CFA" : walletCcy;
  const fmt = (n: number) => formatMoney(n, walletCcy, { withCurrency: false });
  const sendAmt = parseFloat(amount.replace(",", ".")) || 0;
  const insufficient = sendAmt > balance;
  const canSend = recipient.trim().length >= 3 && sendAmt > 0 && !insufficient && tagStatus !== "notfound" && tagStatus !== "checking";

  const submit = async (pin: string, transactionToken?: string) => {
    if (loading) return; // anti double-soumission
    setErr(null);
    if (!isFullyVerified(user)) {
      setErr(FINANCIAL_OPS_BLOCKED_MSG);
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.post("/wallet/p2p", {
        recipient_identifier: recipient,
        amount: sendAmt,
        note,
        currency: walletCcy,
        pin: pin || undefined,
        transaction_token: transactionToken,
      }, { __silent: true } as any);
      await refreshMe();
      setPinModal(false);
      setSuccess({ amount: sendAmt, balance: data.new_balance });
    } catch (e: any) {
      const msg = apiError(e);
      setErr(msg);
      showToast(msg, "error");
    } finally {
      setLoading(false);
    }
  };

  const reset = () => {
    setSuccess(null); setRecipient(""); setRecipientName(""); setAmount(""); setNote("");
  };

  return (
    <Screen title="Virement P2P gratuit" back hero scroll={true} footer={success ? undefined : (
      <Button
        testID="p2p-send"
        title="Envoyer"
        icon="paper-plane"
        onPress={() => { setErr(null); setPinModal(true); }}
        disabled={!canSend}
      />
    )}>
      {/* Hero card — solde + label */}
      <View style={styles.heroCard}>
        <View style={styles.heroIcon}>
          <Ionicons name="git-compare" size={26} color="white" />
        </View>
        <View style={{ flex: 1, marginLeft: 14 }}>
          <TText variant="caption" weight="extraBold" color="rgba(255,255,255,0.85)" style={{ letterSpacing: 1 }}>
            P2P • GRATUIT • INSTANTANÉ
          </TText>
          <TText variant="title" weight="extraBold" color="white" style={{ marginTop: 2 }}>
            Solde : {fmt(balance)} {dispCcy}
          </TText>
          <TText variant="label" color="rgba(255,255,255,0.85)" style={{ marginTop: 2 }}>
            Envoyez à un autre utilisateur — aucun frais.
          </TText>
        </View>
      </View>

      {success ? (
        // Écran de succès
        <View style={styles.successCard}>
          <View style={styles.successIcon}>
            <Ionicons name="checkmark-circle" size={48} color="white" />
          </View>
          <TText variant="title" weight="extraBold" align="center" style={{ marginTop: 12 }}>
            Virement effectué !
          </TText>
          <TText variant="body" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 4 }}>
            {fmt(success.amount)} {dispCcy} envoyés à {recipientName || recipient}
          </TText>
          <View style={styles.balanceChip}>
            <TText variant="caption" color={colors.status.success}>{t("walletOps.newBalance")}</TText>
            <TText variant="title" weight="extraBold" color={colors.status.success}>{fmt(success.balance)} {dispCcy}</TText>
          </View>
          <Button testID="p2p-new" title="Nouveau virement" icon="add-circle-outline" onPress={reset} variant="outline" style={{ marginTop: spacing.md }} />
        </View>
      ) : (
        <>
          {/* Section destinataire */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionHead}>
              <Ionicons name="person" size={16} color={colors.primary.base} />
              <TText variant="caption" weight="extraBold" color={colors.primary.base} style={{ marginLeft: 6, letterSpacing: 0.5 }}>DESTINATAIRE</TText>
            </View>
            {recipientName || (recipient && !recipient.startsWith("+")) ? (
              <View style={styles.contactPreview}>
                <View style={styles.avatarSm}><TText weight="extraBold" color="white">{(recipientName || recipient).charAt(0).toUpperCase()}</TText></View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <TText weight="extraBold">{recipientName || recipient}</TText>
                  <TText variant="label" color={colors.neutrals.textSecondary}>{recipient}</TText>
                </View>
                <TouchableOpacity onPress={() => { setRecipientName(""); setRecipient(""); }} style={styles.clearChip}>
                  <Ionicons name="close" size={14} color={colors.neutrals.textSecondary} />
                </TouchableOpacity>
              </View>
            ) : (
              <>
                <PhoneFieldSplit
                  testID="p2p-recipient"
                  label="Numéro de téléphone du destinataire"
                  value={recipient.startsWith("+") ? recipient : ""}
                  onChange={setRecipient}
                />
                <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
                  <TouchableOpacity testID="p2p-pick-ben" onPress={openBeneficiaries} style={styles.pickChip}>
                    <Ionicons name="people-outline" size={15} color={colors.primary.base} />
                    <TText variant="caption" weight="semiBold" color={colors.primary.base} style={{ marginLeft: 6 }}>
                      Bénéficiaire
                    </TText>
                  </TouchableOpacity>
                  <TouchableOpacity testID="p2p-scan" onPress={() => router.push("/contact-scan" as any)} style={styles.pickChip}>
                    <Ionicons name="scan-outline" size={15} color={colors.primary.base} />
                    <TText variant="caption" weight="semiBold" color={colors.primary.base} style={{ marginLeft: 6 }}>
                      Scanner un SBTag
                    </TText>
                  </TouchableOpacity>
                </View>
              </>
            )}
            {/* Statut du destinataire SBTag — vérifié immédiatement, avant le PIN */}
            {tagStatus === "checking" ? (
              <View style={{ flexDirection: "row", alignItems: "center", marginTop: 6 }}>
                <ActivityIndicator size={12} color={colors.primary.base} />
                <TText variant="label" color={colors.neutrals.textSecondary} style={{ marginLeft: 6 }}>Vérification du destinataire…</TText>
              </View>
            ) : tagStatus === "found" ? (
              <View style={{ flexDirection: "row", alignItems: "center", marginTop: 6 }}>
                <Ionicons name="checkmark-circle" size={14} color={colors.status.success} />
                <TText variant="label" color={colors.status.success} style={{ marginLeft: 6 }}>
                  Destinataire vérifié{recipientName ? ` — ${recipientName}` : ""}
                </TText>
              </View>
            ) : tagStatus === "notfound" ? (
              <View style={{ flexDirection: "row", alignItems: "center", marginTop: 6 }}>
                <Ionicons name="alert-circle" size={14} color={colors.status.error} />
                <TText variant="label" color={colors.status.error} style={{ marginLeft: 6 }}>
                  Destinataire introuvable — vérifiez le SBTag
                </TText>
              </View>
            ) : null}
          </View>

          {/* Section montant */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionHead}>
              <Ionicons name="cash" size={16} color={colors.primary.base} />
              <TText variant="caption" weight="extraBold" color={colors.primary.base} style={{ marginLeft: 6, letterSpacing: 0.5 }}>MONTANT À ENVOYER</TText>
            </View>
            <Input
              testID="p2p-amount"
              label={`Montant (${dispCcy})`}
              value={amount}
              onChangeText={setAmount}
              keyboardType="decimal-pad"
              icon="cash-outline"
              placeholder="0,00"
            />
            {insufficient ? (
              <View style={styles.warnInline}>
                <Ionicons name="alert-circle" size={14} color={colors.status.error} />
                <TText variant="label" color={colors.status.error} style={{ marginLeft: 6 }}>Solde insuffisant. Disponible : {fmt(balance)} {dispCcy}</TText>
              </View>
            ) : null}
            <Input
              testID="p2p-note"
              label="Note ou message (optionnel)"
              value={note}
              onChangeText={setNote}
              icon="create-outline"
              placeholder="Ex : Remboursement dîner"
            />
          </View>

          {/* Récapitulatif */}
          {sendAmt > 0 ? (
            <View style={styles.recapCard}>
              <View style={styles.recapRow}>
                <TText variant="caption" color={colors.neutrals.textSecondary}>Montant envoyé</TText>
                <TText weight="extraBold">{fmt(sendAmt)} {dispCcy}</TText>
              </View>
              <View style={styles.recapRow}>
                <TText variant="caption" color={colors.neutrals.textSecondary}>Frais</TText>
                <View style={styles.freeChip}>
                  <Ionicons name="gift" size={10} color={colors.status.success} />
                  <TText variant="label" weight="extraBold" color={colors.status.success} style={{ marginLeft: 3 }}>{t("walletOps.free")}</TText>
                </View>
              </View>
              <View style={[styles.recapRow, { borderTopWidth: 1, borderTopColor: colors.neutrals.border, paddingTop: 10, marginTop: 6 }]}>
                <TText weight="extraBold">Total à débiter</TText>
                <TText weight="extraBold" color={colors.primary.base}>{fmt(sendAmt)} {dispCcy}</TText>
              </View>
            </View>
          ) : null}

          {err ? <TText variant="caption" color={colors.status.error} style={{ marginTop: 8, textAlign: "center" }}>{err}</TText> : null}

        </>
      )}

      <Modal visible={benOpen} animationType="slide" onRequestClose={() => setBenOpen(false)}>
        <View style={{ flex: 1, backgroundColor: colors.neutrals.background, paddingTop: Math.max(insets.top, 12), paddingBottom: insets.bottom }}>
          <View style={{ flexDirection: "row", alignItems: "center", padding: 14 }}>
            <TouchableOpacity onPress={() => setBenOpen(false)} style={{ padding: 6 }}>
              <Ionicons name="close" size={26} color={colors.neutrals.textPrimary} />
            </TouchableOpacity>
            <TText weight="extraBold" style={{ marginLeft: 8 }}>Choisir un bénéficiaire</TText>
          </View>
          {benLoading ? (
            <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 24 }}>Chargement…</TText>
          ) : bens.length === 0 ? (
            <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 24 }}>
              Aucun bénéficiaire avec numéro de téléphone.
            </TText>
          ) : (
            <FlatList
              data={bens}
              keyExtractor={(b) => String(b.id)}
              renderItem={({ item }) => (
                <TouchableOpacity
                  testID={`p2p-ben-${item.id}`}
                  onPress={() => pickBeneficiary(item)}
                  style={{ flexDirection: "row", alignItems: "center", paddingVertical: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: colors.neutrals.border }}
                >
                  <View style={styles.avatarSm}><TText weight="extraBold" color="white">{String(item.full_name || "?").charAt(0).toUpperCase()}</TText></View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <TText weight="semiBold">{item.full_name}</TText>
                    <TText variant="label" color={colors.neutrals.textSecondary}>{item.phone}</TText>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.neutrals.textTertiary} />
                </TouchableOpacity>
              )}
            />
          )}
        </View>
      </Modal>

      <PinGate
        visible={pinModal}
        title="Confirmer le virement"
        subtitle={`Envoyer ${fmt(sendAmt)} ${dispCcy} à ${recipientName || recipient}`}
        onSuccess={() => {}}
        returnPinToCaller={submit}
        submitError={err}
        onCancel={() => setPinModal(false)}
        allowBiometric
      />
    </Screen>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
  heroCard: { flexDirection: "row", alignItems: "center", backgroundColor: c.primary.base, borderRadius: radii.xxl, padding: spacing.lg, marginBottom: spacing.lg },
  heroIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center" },
  sectionCard: { backgroundColor: c.neutrals.surface, borderRadius: radii.xxl, borderWidth: 1, borderColor: c.neutrals.border, padding: spacing.md, marginBottom: spacing.md },
  sectionHead: { flexDirection: "row", alignItems: "center", marginBottom: 10 },
  contactPreview: { flexDirection: "row", alignItems: "center", backgroundColor: c.overlays.primarySoft, borderRadius: radii.lg, padding: 12 },
  avatarSm: { width: 40, height: 40, borderRadius: 20, backgroundColor: c.primary.base, alignItems: "center", justifyContent: "center" },
  clearChip: { width: 28, height: 28, borderRadius: 14, backgroundColor: c.neutrals.surface, alignItems: "center", justifyContent: "center" },
  warnInline: { flexDirection: "row", alignItems: "center", backgroundColor: c.status.error + "22", borderRadius: radii.lg, padding: 8, marginTop: 4, marginBottom: 8 },
  pickChip: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 8, borderRadius: radii.full, borderWidth: 1, borderColor: c.primary.base + "55", backgroundColor: c.overlays.primarySoft },
  recapCard: { backgroundColor: c.neutrals.surface, borderRadius: radii.xxl, borderWidth: 1, borderColor: c.neutrals.border, padding: spacing.md, marginBottom: spacing.sm },
  recapRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 6 },
  freeChip: { flexDirection: "row", alignItems: "center", backgroundColor: c.overlays.successSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.full },
  successCard: { backgroundColor: c.neutrals.surface, borderRadius: radii.xxl, padding: spacing.xl, alignItems: "center", borderWidth: 1, borderColor: c.neutrals.border },
  successIcon: { width: 80, height: 80, borderRadius: 40, backgroundColor: c.accent.base, alignItems: "center", justifyContent: "center" },
  balanceChip: { backgroundColor: c.overlays.successSoft, borderRadius: radii.lg, padding: 12, marginTop: spacing.md, alignItems: "center", alignSelf: "stretch" },
  modal: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: { backgroundColor: c.neutrals.surface, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg, paddingBottom: spacing.xl },
  modalIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: c.primary.base, alignItems: "center", justifyContent: "center", alignSelf: "center" },
});
