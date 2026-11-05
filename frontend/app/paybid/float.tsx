import React, { useCallback, useEffect, useState } from "react";
import { useFocusEffect } from "expo-router"; // même source que les autres écrans — le hook @react-navigation/native plantait l'écran en build release
import { View, StyleSheet, TouchableOpacity, RefreshControl, ScrollView } from "react-native";
import { showToast } from "../../src/toastBus";
import CenteredModal from "../../src/components/CenteredModal";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { api, apiError } from "../../src/api";
import { PinGate } from "../../src/components/PinGate";
import { useThemedPaybidColors } from "../../src/themeContext";
import { paybidColors } from "../../src/paybidTheme";
import { spacing, radii } from "../../src/theme";
import { txLabel } from "../../src/txLabels";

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
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const pc = useThemedPaybidColors();
  const router = useRouter();
  const [floats, setFloats] = useState<any[]>([]);
  const [moves, setMoves] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [showDeclare, setShowDeclare] = useState(false);
  const [showSettle, setShowSettle] = useState(false);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pinMode, setPinMode] = useState<"declare" | "settle" | null>(null);

  const load = async () => {
    setRefreshing(true);
    setLoadError(null);
    try {
      const [fl, mv] = await Promise.all([
        api.get("/agent/float"),
        api.get("/agent/float/movements", { params: { limit: 30 } }),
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

  const submit = async (mode: "declare" | "settle", pin?: string, transactionToken?: string) => {
    const v = parseFloat(amount.replace(",", "."));
    if (!isFinite(v) || v <= 0) { showToast("Saisir un montant positif.", "error"); return; }
    if (mode === "settle" && v > balance) { showToast(`Versement supérieur au solde de caisse (${balance.toLocaleString("fr-FR")} ${currency}).`, "error"); return; }
    setBusy(true);
    try {
      const path = mode === "declare" ? "/agent/float/declare" : "/agent/float/settle";
      await api.post(path, { amount: v, currency, reason, pin: pin || undefined, transaction_token: transactionToken });
      setAmount(""); setReason("");
      setShowDeclare(false); setShowSettle(false);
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
    <Screen title="Gestion des espèces" back scroll={false}>
      <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />} contentContainerStyle={{ paddingBottom: spacing.xxxl }}>
        {loadError ? (
          <View style={{ flexDirection: "row", alignItems: "center", padding: 12, borderRadius: radii.lg, backgroundColor: paybidColors.overlays.errorSoft, borderWidth: 1, borderColor: paybidColors.status.error, marginTop: spacing.sm }}>
            <Ionicons name="alert-circle" size={16} color={paybidColors.status.error} />
            <TText variant="caption" color={paybidColors.status.error} style={{ flex: 1, marginLeft: 8 }}>{loadError}</TText>
          </View>
        ) : null}
        {/* Hero — solde float */}
        <LinearGradient colors={[pc.primary.dark, pc.primary.base, pc.primary.dark]} style={styles.hero}>
          <TText variant="caption" color="rgba(255,255,255,0.7)" weight="semiBold">CAISSE AGENCE — COMPTE COMMUN</TText>
          <TText variant="display" weight="extraBold" color="white" style={{ marginTop: 4 }}>
            {balance.toLocaleString("fr-FR")} {currency}
          </TText>
          <TText variant="caption" color="rgba(255,255,255,0.85)">
            {floats[0]?.declared_at ? `Déclaré le ${new Date(floats[0].declared_at).toLocaleDateString("fr-FR")}` : "Aucune déclaration enregistrée"}
          </TText>
          <View style={styles.btnRow}>
            <TouchableOpacity testID="float-declare-btn" style={[styles.action, { backgroundColor: "rgba(255,255,255,0.22)" }]} onPress={() => setShowDeclare(true)}>
              <Ionicons name="cash" size={18} color="white" />
              <TText variant="caption" weight="extraBold" color="white" style={{ marginLeft: 6 }}>Déclarer espèces</TText>
            </TouchableOpacity>
            <TouchableOpacity testID="float-settle-btn" style={[styles.action, { backgroundColor: "rgba(255,255,255,0.12)" }]} onPress={() => setShowSettle(true)}>
              <Ionicons name="arrow-up-circle-outline" size={18} color="white" />
              <TText variant="caption" weight="extraBold" color="white" style={{ marginLeft: 6 }}>Remise d&apos;excédent</TText>
            </TouchableOpacity>
          </View>
        </LinearGradient>

        {/* Règles métier */}
        <View style={styles.infoCard}>
          <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 6 }}>
            <Ionicons name="information-circle" size={16} color={pc.primary.base} />
            <TText variant="caption" weight="bold" color={pc.primary.base} style={{ marginLeft: 6 }}>Règles métier</TText>
          </View>
          <TText variant="label" color="#6B5A48" style={{ lineHeight: 17 }}>
            • La caisse est commune : tous les guichets opèrent sur le même solde, chaque opération reste attribuée à un guichet.{"\n"}
            • Chaque paiement ou encaissement client débite la caisse.{"\n"}
            • Sous 20 % du float du matin, une demande de réapprovisionnement part automatiquement au partenaire de zone.{"\n"}
            • En cas d&apos;excédent de cash : collecte par le partenaire de zone ou dépôt bancaire avec preuve (photo du bordereau).{"\n"}
            • Si la caisse est épuisée, l&apos;agence ne peut plus payer.
          </TText>
        </View>

        {/* Historique des mouvements */}
        <TText variant="label" weight="extraBold" color="#6B5A48" style={{ marginTop: spacing.lg, marginBottom: 8, letterSpacing: 1 }}>MOUVEMENTS RÉCENTS</TText>
        <View style={styles.list}>
          {moves.length === 0 ? (
            <View style={{ padding: spacing.xl, alignItems: "center" }}>
              <Ionicons name="receipt-outline" size={28} color="#C7B5A3" />
              <TText variant="caption" color="#6B5A48" style={{ marginTop: 6 }}>Aucun mouvement</TText>
            </View>
          ) : moves.map((m, i) => (
            <View key={m.id} style={[styles.move, i < moves.length - 1 && styles.moveBorder]}>
              <View style={[styles.moveIcon, { backgroundColor: tint(m.type) + "1A" }]}>
                <Ionicons name={icon(m.type)} size={18} color={tint(m.type)} />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <TText variant="body" weight="semiBold">{label(m.type)}</TText>
                <TText variant="label" color="#6B5A48" numberOfLines={1}>{m.reason || "—"}</TText>
                <TText variant="label" color="#A89078">{new Date(m.created_at).toLocaleString("fr-FR")}</TText>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <TText weight="bold" color={Number(m.amount_signed ?? 0) >= 0 ? paybidColors.primary.base : paybidColors.status.error}>
                  {Number(m.amount_signed ?? 0) >= 0 ? "+" : ""}{Number(m.amount_signed ?? 0).toLocaleString("fr-FR")}
                </TText>
                <TText variant="label" color="#A89078">{m.balance_after != null ? Number(m.balance_after).toLocaleString("fr-FR") : "—"} {m.currency}</TText>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>

      {/* Modal Déclaration — centrée (safe-area + clavier) */}
      <CenteredModal visible={showDeclare && pinMode === null} onClose={() => setShowDeclare(false)} colors={paybidColors}>
        <TText variant="subtitle" weight="extraBold" style={{ marginBottom: 6 }}>Déclarer un approvisionnement</TText>
        <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ marginBottom: 14 }}>
          Vous venez de recevoir physiquement un nouvel approvisionnement en espèces.
        </TText>
        <Input testID="float-declare-amount" label={`Montant en ${currency}`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" icon="cash-outline" />
        <Input testID="float-declare-reason" label="Référence (optionnel)" value={reason} onChangeText={setReason} icon="reader-outline" />
        <Button testID="float-declare-submit" title="Confirmer la déclaration" icon="checkmark-circle" loading={busy} onPress={() => setPinMode("declare")} style={{ marginTop: spacing.md }} />
      </CenteredModal>

      {/* Modal Settlement — centrée */}
      <CenteredModal visible={showSettle && pinMode === null} onClose={() => setShowSettle(false)} colors={paybidColors}>
        <TText variant="subtitle" weight="extraBold" style={{ marginBottom: 6 }}>Remise d&apos;excédent de cash</TText>
        <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ marginBottom: 14 }}>
          Espèces excédentaires remises au collecteur du partenaire de zone ou déposées à la banque (joignez la référence du bordereau de dépôt).
        </TText>
        <Input testID="float-settle-amount" label={`Montant versé en ${currency}`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" icon="arrow-up-circle-outline" />
        <Input testID="float-settle-reason" label="Référence (bordereau, coursier…)" value={reason} onChangeText={setReason} icon="reader-outline" />
        <Button testID="float-settle-submit" title="Confirmer le versement" icon="send" loading={busy} onPress={() => setPinMode("settle")} style={{ marginTop: spacing.md, backgroundColor: paybidColors.status.error }} />
      </CenteredModal>

      <PinGate
        visible={pinMode !== null}
        title={pinMode === "declare" ? "Confirmer la déclaration" : "Confirmer le versement"}
        subtitle="Confirmez avec votre empreinte ou votre code PIN"
        returnPinToCaller={async (pin, transactionToken) => { const m = pinMode; setPinMode(null); if (m) await submit(m, pin, transactionToken); }}
        onSuccess={() => {}}
        onCancel={() => setPinMode(null)}
        allowBiometric
      />
    </Screen>
  );
}

const makeStyles = (c: typeof paybidColors) => StyleSheet.create({
  hero: { borderRadius: radii.xxl, padding: spacing.lg, marginTop: spacing.sm },
  btnRow: { flexDirection: "row", gap: 10, marginTop: spacing.md },
  action: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 12, borderRadius: radii.full },
  infoCard: { backgroundColor: c.overlays.pendingSoft, borderRadius: radii.lg, padding: spacing.md, marginTop: spacing.md, borderWidth: 1, borderColor: c.neutrals.borderStrong },
  list: { backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: "#EED9BF", overflow: "hidden" },
  move: { flexDirection: "row", alignItems: "center", padding: 12 },
  moveBorder: { borderBottomWidth: 1, borderBottomColor: "#F5E8D4" },
  moveIcon: { width: 36, height: 36, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  sheet: { backgroundColor: c.neutrals.surface, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg, paddingBottom: spacing.xl },
});
