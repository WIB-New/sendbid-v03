/**
 * /paybid/cash.tsx — Déclarer les espèces & gestion exhaustive de la caisse
 *
 * Conforme à la demande utilisateur (item 3) :
 *   - Calcul/affichage de toutes les informations pertinentes :
 *     • Solde caisse réel
 *     • Crédit (recharges totales)
 *     • Encours (prêts/facilité de caisse actifs)
 *     • Analyse (entrées/sorties du jour, balance nette)
 *   - Historique complet des opérations espèces
 *   - CTA principal : déclarer une nouvelle entrée d'espèces
 */
import React, { useCallback, useState } from "react";
import { View, StyleSheet, ScrollView, RefreshControl, TouchableOpacity, Platform } from "react-native";
import { showToast } from "../../src/toastBus";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { PinGate } from "../../src/components/PinGate";
import { api, apiError } from "../../src/api";
import { paybidColors } from "../../src/paybidTheme";
import { spacing, radii } from "../../src/theme";
import { formatMoney } from "../../src/utils/money";
import { txLabel } from "../../src/txLabels";
import { useThemedPaybidColors } from "../../src/themeContext";
import CenteredModal from "../../src/components/CenteredModal";

// Item 9 — Types de mouvements considérés comme "gestion des espèces".
// Tous les autres (commissions, transferts, gains) sont exclus de cette vue.
const CASH_MOVEMENT_TYPES = new Set([
  "declare", "recharge", "cash_recharge",
  "deposit", "withdraw", "agency_cashin", "agency_cashout",
  "cashin", "cashout", "float_topup", "float_payout",
  "verser_siege", "cash_in", "cash_out",
]);

function isCashMovement(t: { type?: string }): boolean {
  const type = (t.type || "").toLowerCase();
  return CASH_MOVEMENT_TYPES.has(type) || type.includes("cash") || type.includes("declare") || type.includes("recharge");
}

type FloatTx = { id: string; type: string; amount: number; currency: string; created_at: string; note?: string; counterparty?: string };

export default function DeclareCashScreen() {
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const router = useRouter();
  const [data, setData] = useState<any>({ balance: 0, currency: "EUR", float_account: null });
  const [hist, setHist] = useState<FloatTx[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [showDeclareForm, setShowDeclareForm] = useState(false);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [pinModal, setPinModal] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // v9 — Détail du mouvement sélectionné (item 8 — clic sur chaque mouvement)
  const [detail, setDetail] = useState<FloatTx | null>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    setLoadError(null);
    try {
      const [floatR, movR] = await Promise.all([
        api.get("/agent/float"),
        api.get("/agent/float/movements?limit=50"),
      ]);
      // Le backend renvoie { items: [{ currency, balance, loan_balance? }, ...] }
      const items = floatR.data?.items || [];
      const main = items[0] || { balance: 0, currency: "XOF" };
      setData({ balance: main.balance, currency: main.currency, float_account: main });
      // Item 9 — Vue "gestion des espèces" : filtrer pour ne garder QUE les mouvements
      // liés au cash. Les commissions/transferts/gains sont exclus.
      const movs = (movR.data?.items || []).filter((m: any) => isCashMovement(m));
      setHist(movs.map((m: any) => ({
        id: m.id || m._id || String(Math.random()),
        type: m.type || m.movement_type || "operation",
        amount: Number(m.amount_signed ?? m.amount ?? 0) || 0,
        currency: m.currency || main.currency,
        created_at: m.created_at,
        note: m.reason || m.note,
      })));
    } catch (e: any) {
      setLoadError(e?.response?.data?.detail || "Impossible de charger la caisse. Tirez pour réessayer.");
    }
    finally { setRefreshing(false); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Calculs analytiques
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const todayHist = hist.filter((t) => new Date(t.created_at) >= today);
  const entriesToday = todayHist.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
  const exitsToday = todayHist.filter((t) => t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0);
  const netToday = entriesToday - exitsToday;
  const totalCredits = hist.filter((t) => ["declare", "recharge", "cashin"].includes(t.type)).reduce((s, t) => s + Math.abs(t.amount), 0);
  const totalEncours = Number(data?.float_account?.loan_balance || 0); // facilité caisse

  const submitDeclaration = () => {
    const v = parseFloat((amount || "").replace(",", "."));
    if (!isFinite(v) || v <= 0) { showToast("Montant invalide", "error"); return; }
    setPinModal(true); // PIN obligatoire — déclaration de caisse
  };

  const doDeclare = async (pin: string, transactionToken?: string) => {
    const v = parseFloat((amount || "").replace(",", "."));
    setBusy(true);
    try {
      await api.post("/agent/float/declare", { amount: v, note, pin: pin || undefined, transaction_token: transactionToken });
      setPinModal(false);
      setAmount(""); setNote(""); setShowDeclareForm(false);
      await load();
      showToast(`${v.toFixed(2)} ${data.currency} ajoutés à votre caisse.`, "success");
    } catch (e: any) {
      showToast(apiError(e), "error");
    } finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: paybidColors.neutrals.background }} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={paybidColors.neutrals.textPrimary} />
        </TouchableOpacity>
        <View>
          <TText variant="title" weight="extraBold">Déclarer les espèces</TText>
          <TText variant="caption" color={paybidColors.neutrals.textSecondary}>Gestion de la caisse agence</TText>
        </View>
      </View>

      <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />} contentContainerStyle={{ padding: spacing.lg }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {loadError ? (
          <View style={{ flexDirection: "row", alignItems: "center", padding: 12, borderRadius: radii.lg, backgroundColor: paybidColors.overlays.errorSoft, borderWidth: 1, borderColor: paybidColors.status.error, marginBottom: spacing.sm }}>
            <Ionicons name="alert-circle" size={16} color={paybidColors.status.error} />
            <TText variant="caption" color={paybidColors.status.error} style={{ flex: 1, marginLeft: 8 }}>{loadError}</TText>
          </View>
        ) : null}
        {/* Solde caisse — dégradé pro cohérent avec le hero PAYBID */}
        <LinearGradient colors={[paybidColors.primary.dark, paybidColors.primary.base]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.balanceCard}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <TText variant="caption" weight="bold" color="rgba(255,255,255,0.78)" style={{ letterSpacing: 1 }}>CAISSE AGENCE</TText>
            <View style={{ backgroundColor: "rgba(255,255,255,0.15)", borderRadius: radii.full, paddingHorizontal: 10, paddingVertical: 4, flexDirection: "row", alignItems: "center" }}>
              <Ionicons name="people" size={11} color="rgba(255,255,255,0.9)" />
              <TText variant="label" weight="bold" color="rgba(255,255,255,0.9)" style={{ marginLeft: 4, fontSize: 10 }}>COMPTE COMMUN</TText>
            </View>
          </View>
          <TText weight="extraBold" color="white" style={{ fontSize: 34, marginTop: 10 }} adjustsFontSizeToFit numberOfLines={1}>
            {formatMoney(data.balance || 0, data.currency || "EUR")}
          </TText>
          <TText variant="caption" color="rgba(255,255,255,0.78)" style={{ marginTop: 2 }}>Espèces disponibles — solde partagé par tous les guichets</TText>
        </LinearGradient>

        {/* CTA principal — action n°1 de l'écran, juste sous le solde */}
        <TouchableOpacity activeOpacity={0.85} onPress={() => setShowDeclareForm(true)}>
          <LinearGradient colors={[paybidColors.status.success, paybidColors.status.success]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.declareCta}>
            <Ionicons name="add-circle" size={26} color="white" />
            <TText weight="extraBold" color="white" style={{ marginLeft: 10, fontSize: 13 }}>Déclarer une nouvelle entrée d&apos;espèces</TText>
          </LinearGradient>
        </TouchableOpacity>

        {/* Section analyse — titre + KPIs groupés proprement */}
        <TText variant="caption" weight="bold" color={paybidColors.neutrals.textSecondary} style={{ letterSpacing: 1, marginTop: spacing.lg, marginBottom: 8 }}>ANALYSE DU JOUR</TText>
        <View style={styles.kpiGrid}>
          <KpiBox icon="arrow-down-circle" color={paybidColors.status.success} label="Entrées (jour)" value={formatMoney(entriesToday, data.currency, { withCurrency: false })} />
          <KpiBox icon="arrow-up-circle" color={paybidColors.status.error} label="Sorties (jour)" value={formatMoney(exitsToday, data.currency, { withCurrency: false })} />
          <KpiBox icon="trending-up" color={netToday >= 0 ? paybidColors.status.success : paybidColors.status.error} label="Net du jour" value={`${netToday >= 0 ? "+" : "-"}${formatMoney(Math.abs(netToday), data.currency, { withCurrency: false })}`} />
          <KpiBox icon="card" color={paybidColors.accent.base} label="Encours" value={formatMoney(totalEncours, data.currency, { withCurrency: false })} />
        </View>

        {/* Crédit total */}
        <View style={styles.summaryRow}>
          <TText variant="caption" weight="bold" color={paybidColors.neutrals.textSecondary}>Crédit total reçu</TText>
          <TText weight="extraBold">{formatMoney(totalCredits, data.currency)}</TText>
        </View>

        {/* Historique */}
        <View style={{ marginTop: spacing.lg }}>
          <TText variant="caption" weight="bold" color={paybidColors.neutrals.textSecondary} style={{ letterSpacing: 1, marginBottom: 8 }}>HISTORIQUE DES MOUVEMENTS</TText>
          {hist.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="document-outline" size={48} color={paybidColors.neutrals.textTertiary} />
              <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ marginTop: 8 }}>Aucun mouvement enregistré</TText>
            </View>
          ) : hist.map((t) => (
            <TouchableOpacity key={t.id} onPress={() => setDetail(t)} style={styles.histRow} activeOpacity={0.7}>
              <View style={[styles.histIcon, { backgroundColor: t.amount >= 0 ? paybidColors.overlays.successSoft : paybidColors.overlays.errorSoft }]}>
                <Ionicons name={t.amount >= 0 ? "arrow-down" : "arrow-up"} size={18} color={t.amount >= 0 ? paybidColors.status.success : paybidColors.status.error} />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <TText weight="semiBold" numberOfLines={1}>{txLabel(t)}</TText>
                <TText variant="caption" color={paybidColors.neutrals.textSecondary}>
                  {new Date(t.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}
                </TText>
                {t.counterparty ? <TText variant="caption" color={paybidColors.neutrals.textTertiary} numberOfLines={1}>{t.counterparty}</TText> : null}
                {t.note ? <TText variant="caption" color={paybidColors.neutrals.textTertiary} numberOfLines={2} style={{ marginTop: 2 }}>{t.note}</TText> : null}
              </View>
              <TText weight="extraBold" color={t.amount >= 0 ? paybidColors.status.success : paybidColors.status.error}>
                {t.amount >= 0 ? "+" : ""}{Number(t.amount || 0).toFixed(2)} {t.currency}
              </TText>
              <Ionicons name="chevron-forward" size={16} color={paybidColors.neutrals.textTertiary} style={{ marginLeft: 6 }} />
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      {/* Modale détail mouvement — centrée + sûre (z-index garanti) */}
      <CenteredModal visible={!!detail} onClose={() => setDetail(null)} colors={paybidColors}>
        {detail ? (
          <View style={{ alignItems: "center" }}>
            <TText variant="body" weight="extraBold" style={{ marginBottom: 12 }}>Détail du mouvement</TText>
            <View style={[styles.detailIcon, { backgroundColor: detail.amount >= 0 ? paybidColors.overlays.successSoft : paybidColors.overlays.errorSoft }]}>
              <Ionicons name={detail.amount >= 0 ? "arrow-down" : "arrow-up"} size={28} color={detail.amount >= 0 ? paybidColors.status.success : paybidColors.status.error} />
            </View>
            <TText weight="extraBold" align="center" style={{ fontSize: 28, marginTop: 8 }} color={detail.amount >= 0 ? paybidColors.status.success : paybidColors.status.error}>
              {detail.amount >= 0 ? "+" : ""}{Number(detail.amount || 0).toFixed(2)} {detail.currency}
            </TText>
            <View style={{ marginTop: 14, width: "100%" }}>
              <DetailLine label="Type" value={(detail.type || "—").replace(/_/g, " ")} />
              <DetailLine label="Date" value={new Date(detail.created_at).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" })} />
              <DetailLine label="Devise" value={detail.currency || "—"} />
              {detail.note ? <DetailLine label="Note" value={detail.note} /> : null}
              <DetailLine label="ID" value={detail.id} mono />
            </View>
          </View>
        ) : null}
      </CenteredModal>

      {/* Formulaire déclaration — modale centrée pro (plus de carte inline) */}
      <CenteredModal visible={showDeclareForm} onClose={() => { setShowDeclareForm(false); setAmount(""); setNote(""); }} colors={paybidColors}>
        <TText variant="subtitle" weight="extraBold" style={{ marginBottom: 6 }}>Nouvelle déclaration</TText>
        <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ marginBottom: 12 }}>
          Montant reçu en espèces — crédité sur la caisse commune.
        </TText>
        <Input testID="cash-amount" label={`Montant (${data.currency || "XOF"})`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" icon="cash-outline" />
        <Input testID="cash-note" label="Note (origine des fonds, optionnel)" value={note} onChangeText={setNote} icon="document-text-outline" />
        <Button testID="cash-submit" title="Valider la déclaration" icon="checkmark-circle" onPress={submitDeclaration} loading={busy} style={{ marginTop: spacing.md, backgroundColor: paybidColors.primary.base }} />
      </CenteredModal>
      <PinGate
        visible={pinModal}
        title="Déclarer la caisse"
        subtitle="Confirmez la déclaration avec votre empreinte ou votre code PIN"
        returnPinToCaller={(pin: string, transactionToken?: string) => doDeclare(pin, transactionToken)}
        onSuccess={() => {}}
        onCancel={() => setPinModal(false)}
        allowBiometric
      />
    </SafeAreaView>
  );
}

function KpiBox({ icon, color, label, value }: any) {
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  return (
    <View style={styles.kpiBox}>
      <View style={[styles.kpiIconWrap, { backgroundColor: color + "1A" }]}>
        <Ionicons name={icon} size={18} color={color} />
      </View>
      <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ marginTop: 8 }}>{label}</TText>
      <TText weight="extraBold" style={{ marginTop: 2, fontSize: 16 }} adjustsFontSizeToFit numberOfLines={1}>{value}</TText>
    </View>
  );
}

function DetailLine({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: paybidColors.neutrals.border }}>
      <TText variant="caption" color={paybidColors.neutrals.textSecondary}>{label}</TText>
      <TText weight="semiBold" style={[{ flexShrink: 1, textAlign: "right", marginLeft: 8 }, mono ? { fontVariant: ["tabular-nums"] } : null]} numberOfLines={2}>{value}</TText>
    </View>
  );
}

const makeStyles = (c: typeof paybidColors) => StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", padding: spacing.lg, paddingBottom: 0 },
  backBtn: { padding: 6, marginRight: 8 },
  balanceCard: { padding: spacing.lg, borderRadius: radii.xxl, marginBottom: spacing.md, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
  kpiGrid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4, marginBottom: spacing.md },
  kpiBox: { width: "48%", padding: 12, borderRadius: radii.lg, backgroundColor: c.neutrals.surface, borderWidth: 1, borderColor: c.neutrals.border, marginBottom: 8, minHeight: 88, marginHorizontal: "1%" },
  kpiIconWrap: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  summaryRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: c.neutrals.surface, padding: 14, borderRadius: radii.lg, marginBottom: spacing.md, borderWidth: 1, borderColor: c.neutrals.border },
  declareCta: { flexDirection: "row", alignItems: "center", padding: 16, borderRadius: radii.xl },
  formCard: { backgroundColor: c.neutrals.surface, padding: spacing.lg, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, marginBottom: spacing.md },
  histRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10, paddingHorizontal: 12, backgroundColor: c.neutrals.surface, borderRadius: radii.lg, marginBottom: 8, borderWidth: 1, borderColor: c.neutrals.border },
  histIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  detailIcon: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  empty: { alignItems: "center", padding: 40 },
  // Modale détail mouvement (v9)
  modalOverlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "center", alignItems: "center", padding: spacing.lg, zIndex: 99 },
  modalCard: { width: "100%", maxWidth: 420, backgroundColor: c.neutrals.surface, borderRadius: radii.xxl, padding: spacing.lg, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 10 },
});
