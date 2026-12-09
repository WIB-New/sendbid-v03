/**
 * /paybid/loan-request.tsx — Mon encours (avance de la plateforme à l'agence).
 *
 * Exemple métier : avance du matin remboursée en fin de journée.
 * Affiche le montant demandé, la liste des demandes en cours et leur statut.
 */
import React, { useCallback, useEffect, useState } from "react";
import { t, useLocale } from "../../src/i18n";
import { View, StyleSheet, ScrollView, TouchableOpacity, RefreshControl } from "react-native";
import { showToast } from "../../src/toastBus";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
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

export default function PaybidLoanRequest() {
  useLocale((st) => st.locale);
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const router = useRouter();
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [requests, setRequests] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    setLoadError(null);
    try {
      const r = await api.get("/agent/loan-request", { __silent: true } as any);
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
      await api.post("/agent/loan-request", { amount: n, reason: reason.trim() || undefined }, { __silent: true } as any);
      showToast(t("clean.loanSent"), "success");
      setAmount(""); setReason(""); load();
    } catch (e: any) {
      showToast(apiError(e), "error");
    } finally { setBusy(false); }
  };

  const current = requests
    .filter((r: any) => r.status !== "rejected" && r.status !== "repaid")
    .reduce((a: number, r: any) => a + Number(r.amount || 0), 0);

  return (
    <OperatorGate>
    <SafeAreaView style={{ flex: 1, backgroundColor: paybidColors.neutrals.background }} edges={["top", "left", "right", "bottom"]}>
      <WebShell background={paybidColors.neutrals.background}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => goBack(router)} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={paybidColors.neutrals.textPrimary} />
        </TouchableOpacity>
        <TText variant="title" weight="extraBold" style={{ marginLeft: 6 }}>Mon encours</TText>
      </View>
      <ScrollView contentContainerStyle={{ padding: spacing.lg }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <View style={[styles.brownCard, { backgroundColor: "#4E1E00" }]}>
          <Ionicons name="card" size={36} color="white" />
          <TText variant="caption" weight="bold" color="rgba(255,255,255,0.78)" style={{ letterSpacing: 1, marginTop: 8 }}>
            ENCOURS EN COURS
          </TText>
          <TText weight="extraBold" color="white" style={{ fontSize: 22, marginTop: 2 }}>
            {formatMoney(current, requests[0]?.currency || "XOF")}
          </TText>
          <TText variant="caption" color="rgba(255,255,255,0.85)" style={{ marginTop: 4 }}>
            Avances de la plateforme à l&apos;agence — ex. avance du matin remboursée en fin de journée.
          </TText>
        </View>

        <View style={styles.formCard}>
          <Input label={t("misc2.amountRequested")} value={amount} onChangeText={setAmount} icon="cash" keyboardType="decimal-pad" placeholder="0,00" />
          <View style={{ marginTop: 10 }}>
            <Input label="Motif (optionnel)" value={reason} onChangeText={setReason} icon="chatbubble" multiline placeholder="Pourquoi cet encours ?" />
          </View>
          <Button title={t("pbOps.submitRequest")} icon="send" loading={busy} disabled={!amount} onPress={submit} style={{ marginTop: 14, backgroundColor: paybidColors.primary.base }} />
        </View>

        <TText variant="body" weight="extraBold" style={{ marginTop: spacing.lg, marginBottom: 8 }}>Mes demandes</TText>
        {requests.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name={loadError ? "alert-circle-outline" : "receipt-outline"} size={26} color={loadError ? paybidColors.status.error : paybidColors.neutrals.textTertiary} />
            <TText variant="caption" color={loadError ? paybidColors.status.error : paybidColors.neutrals.textTertiary} align="center" style={{ marginTop: 6 }}>
              {loadError || "Aucune demande pour le moment"}
            </TText>
          </View>
        ) : requests.map((r: any) => (
          <View key={r.id} style={styles.reqRow}>
            <View style={{ flex: 1 }}>
              <TText weight="semiBold" style={{ fontSize: 13 }}>{formatMoney(r.amount || 0, r.currency || "XOF")}</TText>
              <TText variant="caption" color={paybidColors.neutrals.textSecondary}>
                {r.created_at ? new Date(r.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—"}
                {r.reason ? ` · ${r.reason}` : ""}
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
    case "approved": return t("tpl.granted");
    case "repaid": return t("tpl.repaid");
    case "rejected": return t("tpl.rejectedF");
    default: return s || "—";
  }
}
function statusColor(s?: string) {
  switch ((s || "").toLowerCase()) {
    case "pending": return paybidColors.status.pending;
    case "approved": return paybidColors.status.success;
    case "repaid": return paybidColors.status.success;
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
