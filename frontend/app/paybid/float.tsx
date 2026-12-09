import React, { useCallback, useEffect, useState } from "react";
import { t, useLocale } from "../../src/i18n";
import { useFocusEffect } from "expo-router"; // même source que les autres écrans — le hook @react-navigation/native plantait l'écran en build release
import { View, StyleSheet, TouchableOpacity, RefreshControl, ScrollView } from "react-native";
import { showToast } from "../../src/toastBus";
import CenteredModal from "../../src/components/CenteredModal";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { api, apiError } from "../../src/api";
import { PinGate } from "../../src/components/PinGate";
import { OperatorGate } from "../../src/components/OperatorGate";
import { useThemedPaybidColors } from "../../src/themeContext";
import WebShell from "../../src/components/WebShell";
import { paybidColors } from "../../src/paybidTheme";
import { spacing, radii } from "../../src/theme";
import { txLabel } from "../../src/txLabels";
import { currencyLabel } from "../../src/utils/money";

/**
 * PAYBID Float — Déclaration et gestion des espèces en caisse (v02).
 *
 * Logique métier :
 * - La caisse est un COMPTE COMMUN d'agence : tous les guichets opèrent
 *   sur le même solde, chaque mouvement reste attribué à un guichet.
 * - Chaque paiement à un bénéficiaire débite la caisse en devise locale.
 * - L'agence déclare ses approvisionnements physiques (cash-in).
 * - L'agence remet les excédents (settlement) : collecte par le partenaire
 *   de zone ou dépôt bancaire avec preuve.
 * - Solde insuffisant = impossible de compléter un transfert.
 * - Seuil 20 % : alerte + demande automatique de réapprovisionnement
 *   au partenaire de zone (voir onglet Gestion).
 */
export default function AgentFloat() {
  useLocale((st) => st.locale);
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const pc = useThemedPaybidColors();
  const router = useRouter();
  const [floats, setFloats] = useState<any[]>([]);
  const [moves, setMoves] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [showSettle, setShowSettle] = useState(false);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pinMode, setPinMode] = useState<"settle" | null>(null);
  const [dest, setDest] = useState<"supervisor" | "bank">("supervisor");

  const load = async () => {
    setRefreshing(true);
    setLoadError(null);
    try {
      const [fl, mv] = await Promise.all([
        api.get("/agent/float"),
        api.get("/agent/float/movements", { __silent: true, params: { limit: 30 } } as any),
      ]);
      setFloats(fl.data?.items || []);
      setMoves(mv.data?.items || []);
    } catch (e: any) {
      setLoadError(apiError(e) || "Impossible de charger la caisse. Tirez pour réessayer.");
    } finally { setRefreshing(false); }
  };
  useFocusEffect(useCallback(() => { load(); }, []));

  const currency = floats[0]?.currency || "XOF";
  const balance = floats[0]?.balance ?? 0;

  // « Aujourd'hui » — calculé sur les mouvements du jour (maquette Figma :
  // entrées / sorties / net / encours en 4 cases).
  const todayKey = new Date().toDateString();
  const todayMoves = moves.filter((m) => new Date(m.created_at).toDateString() === todayKey);
  const todayIn = todayMoves.filter((m) => Number(m.amount_signed ?? 0) > 0).reduce((s, m) => s + Number(m.amount_signed), 0);
  const todayOut = todayMoves.filter((m) => Number(m.amount_signed ?? 0) < 0).reduce((s, m) => s + Math.abs(Number(m.amount_signed)), 0);
  const encours = Number(floats[0]?.loan_balance || 0);
  const creditTotal = floats[0]?.total_credit_received;
  const [rulesOpen, setRulesOpen] = useState(false);

  const submit = async (pin?: string, transactionToken?: string) => {
    const v = parseFloat(amount.replace(",", "."));
    if (!isFinite(v) || v <= 0) { showToast("Saisir un montant positif.", "error"); return; }
    if (v > balance) { showToast(t("pbOps.overBalance", { balance: `${balance.toLocaleString("fr-FR")} ${currencyLabel(currency)}` }), "error"); return; }
    setBusy(true);
    try {
      const destLabel = dest === "bank" ? "Dépôt bancaire" : "Superviseur agence";
      const note = [destLabel, reason.trim()].filter(Boolean).join(" · ");
      await api.post("/agent/float/settle", { amount: v, currency, reason: note, pin: pin || undefined, transaction_token: transactionToken }, { __silent: true } as any);
      setAmount(""); setReason("");
      setShowSettle(false);
      await load();
    } catch (e: any) {
      showToast(apiError(e), "error");
    } finally { setBusy(false); }
  };

  const icon = (type: string) => {
    switch (type) {
      case "declare": return "cash" as const;
      case "payout": return "paper-plane-outline" as const;
      case "cashin": return "download-outline" as const;
      case "settlement": return "arrow-up-circle-outline" as const;
      default: return "swap-horizontal-outline" as const;
    }
  };
  const tint = (type: string) => type === "declare" || type === "cashin" ? paybidColors.primary.base : type === "settlement" || type === "payout" ? paybidColors.status.error : pc.primary.base;
  const label = (type: string) => txLabel({ type });

  return (
    <OperatorGate>
    <Screen title="Ma caisse" back scroll={false}>
      <WebShell background={paybidColors.neutrals.background}>
      <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />} contentContainerStyle={{ paddingBottom: spacing.xxxl }}>
        {loadError ? (
          <View style={{ flexDirection: "row", alignItems: "center", padding: 12, borderRadius: radii.lg, backgroundColor: paybidColors.overlays.errorSoft, borderWidth: 1, borderColor: paybidColors.status.error, marginTop: spacing.sm }}>
            <Ionicons name="alert-circle" size={16} color={paybidColors.status.error} />
            <TText variant="caption" color={paybidColors.status.error} style={{ flex: 1, marginLeft: 8 }}>{loadError}</TText>
          </View>
        ) : null}
        {/* Hero — carte marron signature (maquette Figma « Ma caisse ») */}
        <View style={[styles.hero, { backgroundColor: paybidColors.accent.base }]}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <TText variant="label" color="rgba(255,255,255,0.65)">CAISSE AGENCE</TText>
            <View style={styles.sharedPill}>
              <TText variant="label" weight="extraBold" color={paybidColors.accent.dark}>Compte commun</TText>
            </View>
          </View>
          <View style={{ flexDirection: "row", alignItems: "flex-end", marginTop: 8 }}>
            <TText serif weight="extraBold" color="white" style={{ fontSize: 34, lineHeight: 38 }}>
              {balance.toLocaleString("fr-FR")}
            </TText>
            <TText weight="extraBold" color="rgba(255,255,255,0.85)" style={{ marginLeft: 6, marginBottom: 4 }}>
              {currencyLabel(currency)}
            </TText>
          </View>
          <TText variant="caption" color="rgba(255,255,255,0.75)" style={{ marginTop: 6 }}>
            Espèces disponibles · partagées par les agents de l&apos;agence
          </TText>
          <TText variant="label" color={paybidColors.primary.light} style={{ marginTop: 4 }}>
            {floats[0]?.declared_at ? `Dernière déclaration : ${new Date(floats[0].declared_at).toLocaleDateString("fr-FR")}` : "Aucune déclaration enregistrée"}
          </TText>
        </View>

        {/* Deux actions — maquette : remise outline + déclaration pleine */}
        <View style={styles.btnRow}>
          <TouchableOpacity testID="float-settle-btn" style={[styles.action, styles.actionOutline]} onPress={() => setShowSettle(true)}>
            <Ionicons name="arrow-up-outline" size={16} color={paybidColors.accent.base} />
            <TText variant="caption" weight="extraBold" color={paybidColors.accent.base} style={{ marginLeft: 6 }}>{t("pbOps.excessHandover")}</TText>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.action, { backgroundColor: paybidColors.accent.base }]} onPress={() => router.push("/paybid/cash" as any)}>
            <Ionicons name="add" size={16} color="white" />
            <TText variant="caption" weight="extraBold" color="white" style={{ marginLeft: 6 }}>{t("pbOps.declareCash")}</TText>
          </TouchableOpacity>
        </View>

        {/* « Aujourd'hui » — grille 2×2 (maquette) */}
        <TText weight="extraBold" style={{ marginTop: spacing.lg, marginBottom: 8 }}>Aujourd&apos;hui</TText>
        <View style={styles.todayGrid}>
          <View style={styles.todayCell}>
            <TText variant="label" color={paybidColors.neutrals.textSecondary}>{t("pbOps.entriesDown")}</TText>
            <TText serif weight="extraBold" color={paybidColors.accent.base} style={{ fontSize: 18, marginTop: 4 }}>+{todayIn.toLocaleString("fr-FR")}</TText>
          </View>
          <View style={styles.todayCell}>
            <TText variant="label" color={paybidColors.neutrals.textSecondary}>Sorties ↑</TText>
            <TText serif weight="extraBold" color={paybidColors.accent.base} style={{ fontSize: 18, marginTop: 4 }}>−{todayOut.toLocaleString("fr-FR")}</TText>
          </View>
          <View style={styles.todayCell}>
            <TText variant="label" color={paybidColors.neutrals.textSecondary}>{t("pbOps.netDay")}</TText>
            <TText serif weight="extraBold" color={paybidColors.accent.base} style={{ fontSize: 18, marginTop: 4 }}>{todayIn - todayOut >= 0 ? "+" : "−"}{Math.abs(todayIn - todayOut).toLocaleString("fr-FR")}</TText>
          </View>
          <View style={styles.todayCell}>
            <TText variant="label" color={paybidColors.neutrals.textSecondary}>Encours</TText>
            <TText serif weight="extraBold" color={paybidColors.accent.base} style={{ fontSize: 18, marginTop: 4 }}>{encours.toLocaleString("fr-FR")}</TText>
          </View>
        </View>
        {creditTotal != null ? (
          <View style={styles.creditRow}>
            <TText variant="body" color={paybidColors.neutrals.textSecondary}>{t("pbOps.totalCreditReceived")}</TText>
            <TText weight="extraBold">{Number(creditTotal).toLocaleString("fr-FR")} {currencyLabel(currency)}</TText>
          </View>
        ) : null}

        {/* Règles métier — pliables (maquette : carte compacte « + ») */}
        <TouchableOpacity style={styles.infoCard} activeOpacity={0.8} onPress={() => setRulesOpen((o) => !o)}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <TText variant="caption" weight="bold" color={pc.accent.base}>{t("pbOps.cashRules")}</TText>
            <Ionicons name={rulesOpen ? "remove" : "add"} size={18} color={paybidColors.accent.base} />
          </View>
          {rulesOpen ? (
            <TText variant="label" color={paybidColors.neutrals.textSecondary} style={{ lineHeight: 17, marginTop: 8 }}>
              • La caisse est commune : tous les guichets opèrent sur le même solde, chaque opération reste attribuée à un guichet.{"\n"}
              • Chaque paiement ou encaissement client débite la caisse.{"\n"}
              • Sous 20 % du float du matin, une demande de réapprovisionnement part automatiquement au partenaire de zone.{"\n"}
              • En cas d&apos;excédent de cash : collecte par le partenaire de zone ou dépôt bancaire avec preuve (photo du bordereau).{"\n"}
              • Si la caisse est épuisée, l&apos;agence ne peut plus payer.
            </TText>
          ) : null}
        </TouchableOpacity>

        {/* Historique des mouvements */}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.lg, marginBottom: 8 }}>
          <TText weight="extraBold">{t("pbOps.recentMovements")}</TText>
          <TouchableOpacity onPress={() => router.push("/paybid/movements" as any)}>
            <TText variant="caption" weight="bold" color={paybidColors.accent.light}>Voir tout ›</TText>
          </TouchableOpacity>
        </View>
        <View style={styles.list}>
          {moves.length === 0 ? (
            <View style={{ padding: spacing.xl, alignItems: "center" }}>
              <Ionicons name="receipt-outline" size={28} color={paybidColors.neutrals.textTertiary} />
              <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ marginTop: 6 }}>{t("clean.noMovement")}</TText>
            </View>
          ) : moves.map((m, i) => (
            <View key={m.id} style={[styles.move, i < moves.length - 1 && styles.moveBorder]}>
              <View style={[styles.moveIcon, { backgroundColor: tint(m.type) + "1A" }]}>
                <Ionicons name={icon(m.type)} size={18} color={tint(m.type)} />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <TText variant="body" weight="semiBold">{label(m.type)}</TText>
                <TText variant="label" color={paybidColors.neutrals.textSecondary} numberOfLines={1}>{m.reason || "—"}</TText>
                <TText variant="label" color={paybidColors.neutrals.textTertiary}>{new Date(m.created_at).toLocaleString("fr-FR")}</TText>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <TText weight="bold" color={Number(m.amount_signed ?? 0) >= 0 ? paybidColors.primary.base : paybidColors.status.error}>
                  {Number(m.amount_signed ?? 0) >= 0 ? "+" : ""}{Number(m.amount_signed ?? 0).toLocaleString("fr-FR")}
                </TText>
                <TText variant="label" color={paybidColors.neutrals.textTertiary}>{m.balance_after != null ? Number(m.balance_after).toLocaleString("fr-FR") : "—"} {currencyLabel(m.currency)}</TText>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>

      {/* Modal Settlement — centrée */}
      <CenteredModal visible={showSettle && pinMode === null} onClose={() => setShowSettle(false)} colors={paybidColors}>
        <TText variant="subtitle" weight="extraBold" style={{ marginBottom: 2 }}>{t("pbOps.excessHandover")}</TText>
        <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ marginBottom: 12 }}>
          Disponible : {balance.toLocaleString("fr-FR")} {currencyLabel(currency)}
        </TText>
        {/* Montant + « Tout remettre » (maquette) */}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
          <TText variant="label" weight="extraBold" color={paybidColors.neutrals.textSecondary}>{t("paybidApp.amountToHand")}</TText>
          <TouchableOpacity onPress={() => setAmount(String(balance))}>
            <TText variant="label" weight="bold" color={paybidColors.accent.base} style={{ textDecorationLine: "underline" }}>Tout remettre</TText>
          </TouchableOpacity>
        </View>
        <Input testID="float-settle-amount" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" icon="arrow-up-circle-outline" placeholder="50 000" />
        {/* Destinataire de la remise (maquette : radios) */}
        <TText variant="label" weight="extraBold" color={paybidColors.neutrals.textSecondary} style={{ marginBottom: 6 }}>{t("pbOps.handoverRecipient")}</TText>
        {([
          { key: "supervisor" as const, icon: "person-outline" as const, title: "Superviseur agence", sub: "Collecte par le partenaire de zone" },
          { key: "bank" as const, icon: "business-outline" as const, title: t("objUi.bankDeposit"), sub: "Compte SENDBID — joindre le bordereau" },
        ]).map((opt) => {
          const on = dest === opt.key;
          return (
            <TouchableOpacity key={opt.key} style={[styles.destOpt, on && styles.destOptOn]} onPress={() => setDest(opt.key)} activeOpacity={0.8}>
              <View style={[styles.destIcon, on && { backgroundColor: paybidColors.accent.base }]}>
                <Ionicons name={opt.icon} size={16} color={on ? "white" : paybidColors.accent.base} />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <TText variant="body" weight="bold">{opt.title}</TText>
                <TText variant="label" color={paybidColors.neutrals.textSecondary}>{opt.sub}</TText>
              </View>
              <Ionicons name={on ? "checkmark-circle" : "ellipse-outline"} size={18} color={on ? paybidColors.accent.base : paybidColors.neutrals.textTertiary} />
            </TouchableOpacity>
          );
        })}
        <Input testID="float-settle-reason" label={t("pbOps.slipRef")} value={reason} onChangeText={setReason} icon="reader-outline" placeholder="BRD-…" />
        {/* Solde après remise (maquette : carte d'aperçu) */}
        {isFinite(parseFloat(amount.replace(",", "."))) ? (
          <View style={styles.afterCard}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <TText variant="caption" color={paybidColors.neutrals.textSecondary}>{t("pbOps.balanceAfter")}</TText>
              <TText variant="caption" weight="extraBold">{Math.max(0, balance - parseFloat(amount.replace(",", "."))).toLocaleString("fr-FR")} {currencyLabel(currency)}</TText>
            </View>
            <TText variant="label" color={paybidColors.neutrals.textSecondary} style={{ marginTop: 6 }}>
              🛡 Validation superviseur requise avant clôture de la journée.
            </TText>
          </View>
        ) : null}
        <Button testID="float-settle-submit" title={t("pbOps.submitHandover")} icon="arrow-forward" loading={busy} onPress={() => setPinMode("settle")} style={{ marginTop: spacing.md, backgroundColor: paybidColors.accent.base }} />
      </CenteredModal>

      <PinGate
        visible={pinMode !== null}
        title={t("pbOps.confirmPayment")}
        subtitle={t("pbOps.confirmPinBio")}
        returnPinToCaller={async (pin, transactionToken) => { setPinMode(null); await submit(pin, transactionToken); }}
        onSuccess={() => {}}
        onCancel={() => setPinMode(null)}
        allowBiometric
      />
      </WebShell>
    </Screen>
    </OperatorGate>
  );
}

const makeStyles = (c: typeof paybidColors) => StyleSheet.create({
  hero: { borderRadius: radii.xxl, padding: spacing.lg, marginTop: spacing.sm },
  sharedPill: { backgroundColor: c.primary.base, borderRadius: radii.full, paddingHorizontal: 10, paddingVertical: 4 },
  btnRow: { flexDirection: "row", gap: 10, marginTop: spacing.md },
  action: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 12, borderRadius: radii.full },
  actionOutline: { backgroundColor: c.neutrals.surface, borderWidth: 1, borderColor: c.accent.base },
  todayGrid: { flexDirection: "row", flexWrap: "wrap", backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, overflow: "hidden" },
  todayCell: { width: "50%", padding: 14 },
  creditRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: c.neutrals.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: c.neutrals.border, padding: 14, marginTop: 10 },
  infoCard: { backgroundColor: c.overlays.accentSoft, borderRadius: radii.lg, padding: spacing.md, marginTop: spacing.md },
  list: { backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, overflow: "hidden" },
  move: { flexDirection: "row", alignItems: "center", padding: 12 },
  moveBorder: { borderBottomWidth: 1, borderBottomColor: c.neutrals.border },
  moveIcon: { width: 36, height: 36, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
  destOpt: { flexDirection: "row", alignItems: "center", backgroundColor: c.neutrals.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: c.neutrals.border, padding: 12, marginBottom: 8 },
  destOptOn: { borderColor: c.accent.base, borderWidth: 1.5 },
  destIcon: { width: 32, height: 32, borderRadius: radii.full, backgroundColor: c.overlays.accentSoft, alignItems: "center", justifyContent: "center" },
  afterCard: { backgroundColor: c.neutrals.background, borderRadius: radii.lg, padding: 12, marginTop: 4 },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  sheet: { backgroundColor: c.neutrals.surface, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg, paddingBottom: spacing.xl },
});
