/**
 * /paybid/cash-recharge.tsx — Demande de trésorerie au partenaire de zone (v02).
 *
 * Deux usages, pilotés par le paramètre `kind` :
 *   - kind=cash   → « Besoin en caisse » : le partenaire de zone livre des
 *                   espèces à l'agence (cas B — excédent de wallet, manque de cash).
 *   - kind=wallet → « Besoin en wallet » : l'agence dépose des espèces auprès
 *                   du partenaire de zone, qui crédite le portefeuille mobile.
 *
 * Chaque demande expose un statut clair : envoyée / en cours / livrée / vérifiée.
 * Les demandes récentes sont listées sous le formulaire.
 */
import React, { useCallback, useEffect, useState } from "react";
import { t, useLocale } from "../../src/i18n";
import { View, StyleSheet, ScrollView, TouchableOpacity, RefreshControl } from "react-native";
import { showToast } from "../../src/toastBus";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { goBack } from "../../src/utils/goBack";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { api, apiError } from "../../src/api";
import { paybidColors } from "../../src/paybidTheme";
import { spacing, radii } from "../../src/theme";
import { formatMoney } from "../../src/utils/money";
import { useThemedPaybidColors } from "../../src/themeContext";
import WebShell from "../../src/components/WebShell";
import { OperatorGate } from "../../src/components/OperatorGate";

export default function PaybidCashRecharge() {
  useLocale((st) => st.locale);
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const router = useRouter();
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  const isWallet = kind === "wallet";
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [requests, setRequests] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const title = isWallet ? "Besoin en wallet" : "Besoin en caisse";
  const icon = isWallet ? "wallet" : "cash";
  const heroText = isWallet
    ? "Recharge du portefeuille mobile : déposez des espèces auprès de votre partenaire de zone — il crédite votre wallet après vérification."
    : "Votre partenaire de zone livre les espèces à votre agence dans l'heure. Vous suivez l'état de la demande ci-dessous.";

  const load = useCallback(async () => {
    setRefreshing(true);
    setLoadError(null);
    try {
      const r = await api.get("/agent/cash-recharge");
      setRequests(r.data?.items || []);
    } catch (e: any) { setLoadError(apiError(e)); }
    finally { setRefreshing(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const submit = async () => {
    const n = parseFloat(amount.replace(",", "."));
    if (!Number.isFinite(n) || n <= 0) { showToast("Montant invalide", "error"); return; }
    setBusy(true);
    try {
      const { data: created } = await api.post("/agent/cash-recharge", {
        amount: n,
        method: "cash",
        kind: isWallet ? "wallet" : "cash",
        target: "zone_partner",
        note: note.trim() || undefined,
      });
      const reqCcy = created?.currency || "XOF";
      showToast(
        isWallet
          ? `Demande de recharge wallet de ${formatMoney(n, reqCcy)} transmise à votre partenaire de zone.`
          : `Demande de ${formatMoney(n, reqCcy)} en espèces transmise — livraison sous une heure.`,
        "success"
      );
      setAmount(""); setNote(""); load();
    } catch (e: any) {
      showToast(apiError(e), "error");
    } finally { setBusy(false); }
  };

  const mine = requests.filter((r: any) => (r.kind || "cash") === (isWallet ? "wallet" : "cash"));

  return (
    <OperatorGate>
    <SafeAreaView style={{ flex: 1, backgroundColor: paybidColors.neutrals.background }} edges={["top", "left", "right", "bottom"]}>
      <WebShell background={paybidColors.neutrals.background}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => goBack(router)} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={paybidColors.neutrals.textPrimary} />
        </TouchableOpacity>
        <TText variant="title" weight="extraBold" style={{ marginLeft: 6 }}>{title}</TText>
      </View>
      <ScrollView contentContainerStyle={{ padding: spacing.lg }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <View style={[styles.brownCard, { backgroundColor: "#4E1E00" }]}>
          <Ionicons name={icon} size={36} color="white" />
          <TText weight="extraBold" color="white" style={{ fontSize: 16, marginTop: 8 }}>{title}</TText>
          <TText variant="caption" color="rgba(255,255,255,0.85)" style={{ marginTop: 4 }}>{heroText}</TText>
        </View>

        <View style={styles.formCard}>
          <Input label={t("pbOps.amountLocalCcy")} value={amount} onChangeText={setAmount} icon="cash" keyboardType="decimal-pad" placeholder="0,00" />
          <View style={{ marginTop: 12 }}>
            <Input label="Note (optionnel)" value={note} onChangeText={setNote} icon="document-text" multiline placeholder={t("pbOps.reasonLabel")} />
          </View>
          <Button title={t("pbOps.sendToZonePartner")} icon="send" loading={busy} disabled={!amount} onPress={submit} style={{ marginTop: 14, backgroundColor: paybidColors.primary.base }} />
        </View>

        {/* Suivi des demandes — statuts : envoyée / en cours / livrée / vérifiée */}
        <TText variant="body" weight="extraBold" style={{ marginTop: spacing.lg, marginBottom: 8 }}>{t("pbOps.requestsTracking")}</TText>
        {mine.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name={loadError ? "alert-circle-outline" : "receipt-outline"} size={26} color={loadError ? paybidColors.status.error : paybidColors.neutrals.textTertiary} />
            <TText variant="caption" color={loadError ? paybidColors.status.error : paybidColors.neutrals.textTertiary} align="center" style={{ marginTop: 6 }}>
              {loadError || "Aucune demande pour le moment"}
            </TText>
          </View>
        ) : mine.map((r: any) => (
          <View key={r.id} style={styles.reqRow}>
            <View style={{ flex: 1 }}>
              <TText weight="semiBold" style={{ fontSize: 13 }}>
                {formatMoney(r.amount || 0, r.currency || "XOF")}
              </TText>
              <TText variant="caption" color={paybidColors.neutrals.textSecondary}>
                {r.created_at ? new Date(r.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—"}
                {r.note ? ` · ${r.note}` : ""}
              </TText>
            </View>
            <View style={[styles.statusChip, { backgroundColor: statusColor(r.status) + "1A" }]}>
              <TText variant="caption" weight="extraBold" color={statusColor(r.status)} style={{ fontSize: 10 }}>
                {statusLabel(r.status)}
              </TText>
            </View>
          </View>
        ))}
      </ScrollView>
      </WebShell>
    </SafeAreaView>
    </OperatorGate>
  );
}

function statusLabel(s?: string) {
  switch ((s || "").toLowerCase()) {
    case "pending": return "Envoyée";
    case "in_progress": return "En cours";
    case "delivered": return "Livrée";
    case "verified": return "Vérifiée";
    case "rejected": return "Rejetée";
    default: return s || "—";
  }
}
function statusColor(s?: string) {
  switch ((s || "").toLowerCase()) {
    case "pending": return paybidColors.status.pending;
    case "in_progress": return paybidColors.accent.base;
    case "delivered": return paybidColors.status.success;
    case "verified": return paybidColors.status.success;
    case "rejected": return paybidColors.status.error;
    default: return paybidColors.neutrals.textTertiary;
  }
}

const makeStyles = (c: typeof paybidColors) => StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", padding: spacing.lg, paddingBottom: 0 },
  backBtn: { padding: 6 },
  brownCard: { padding: spacing.lg, borderRadius: radii.xxl, marginBottom: spacing.md, alignItems: "flex-start" },
  formCard: { backgroundColor: c.neutrals.surface, padding: spacing.lg, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border },
  reqRow: { flexDirection: "row", alignItems: "center", padding: 10, backgroundColor: c.neutrals.surface, borderRadius: radii.lg, marginBottom: 6, borderWidth: 1, borderColor: c.neutrals.border },
  statusChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.full },
  empty: { alignItems: "center", padding: 16 },
});
