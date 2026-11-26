/**
 * Wallet Operation Detail — style Wise
 * - Header gradient avec icône flèche directionnelle + montant en grand
 * - Pill catégorie + nom expéditeur/destinataire
 * - 2 onglets : "Mises à jour" (timeline ✓) / "Informations" (détails + coordonnées bancaires)
 * - 3 actions : Répéter ce transfert / Notez l'appli / Partager avec le bénéficiaire
 * - Bouton Télécharger la confirmation de transfert (PDF via /api/transfers/{id}/receipt-pdf)
 */
import React, { useEffect, useMemo, useState } from "react";
import { View, StyleSheet, ScrollView, TouchableOpacity, Platform, Share, Linking, Modal } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { goBack } from "../../../src/utils/goBack";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { TText } from "../../../src/components/TText";
import { api } from "../../../src/api";
import { useAuth, useDraft } from "../../../src/store"; // useDraft pour "Répéter ce transfert" (Lot 2.5)
import { colors, spacing, radii } from "../../../src/theme";
import { useThemedColors } from "../../../src/themeContext";
import { txLabel, modeLabel, fmtRate } from "../../../src/txLabels";

const INCOMING_TYPES = ["recharge", "recharge_qr", "recharge_card", "recharge_momo", "recharge_paypal", "p2p_in", "transfer_release", "refund"];

function fmtDate(iso?: string) {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    return d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) +
      " à " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  } catch { return iso; }
}

export default function WalletOperationDetail() {
  const themed = useThemedColors();
  const colors = themed;
  const styles = makeStyles(themed);
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const setDraft = useDraft((s) => s.setDraft); // Lot 2.5 — "Répéter ce transfert"
  const [tx, setTx] = useState<any | null>(null);
  const [transfer, setTransfer] = useState<any | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<"updates" | "info">("updates");
  const [shareSheet, setShareSheet] = useState(false);

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const { data } = await api.get("/wallet/transactions");
        const found = (data || []).find((t: any) => t.id === id);
        if (!found) { setErr("Opération introuvable"); return; }
        setTx(found);
        // Si la transaction est liée à un transfert, on charge ses détails (bénéficiaire, IBAN, etc.)
        const linkedId = found.transfer_id || found.ref_transfer_id;
        if (linkedId) {
          try { const r = await api.get(`/transfers/${linkedId}`); setTransfer(r.data); } catch {}
        }
      } catch (e: any) {
        setErr(e?.response?.data?.detail || "Erreur de chargement");
      }
    })();
  }, [id]);

  const isIncoming = useMemo(() => tx ? INCOMING_TYPES.includes(tx.type) : false, [tx]);
  const isRecharge = useMemo(() => tx ? (tx.type || "").startsWith("recharge") || (tx.type || "").includes("topup") : false, [tx]);
  const isWithdraw = useMemo(() => tx ? (tx.type || "").includes("withdraw") : false, [tx]);
  // Spec réunion : le « Calendrier » (mises à jour) n'existe que côté ÉMETTEUR.
  // À la réception une seule action a eu lieu → détail seul, pas de timeline.
  // Exception : l'ajout/recharge garde sa timeline (création → validation).
  const hasTimeline = !isIncoming || isRecharge;
  const amount = Number(tx?.amount || 0);
  const txCcy = tx?.currency || transfer?.send_currency || transfer?.source_currency || "EUR";
  const counterpart = transfer?.beneficiary?.full_name || tx?.counterparty || tx?.counterpart_name || tx?.peer_name || (isIncoming ? "SENDBID" : "SENDBID");
  const txCategory = useMemo(() => {
    if (!tx) return "Général";
    // Libellé métier fourni par le backend (propre, FR) — prioritaire
    if (tx.label) return tx.label;
    if (tx.type.startsWith("recharge")) return "Argent ajouté";
    return txLabel(tx);
  }, [tx]);

  // Timeline mises à jour
  const timeline = useMemo(() => {
    if (!tx) return [];
    const events: Array<{ label: string; date?: string; done: boolean }> = [];
    const ccy = tx.currency || transfer?.send_currency || "EUR";
    const ccyName = ccy === "EUR" ? "euros" : ccy;
    const isBank = String(transfer?.delivery_mode || "").toLowerCase() === "bank";
    if (transfer) {
      events.push({ label: "Vous avez créé le transfert", date: transfer.created_at, done: true });
      events.push({ label: `Fonds débités de votre compte en ${ccyName}`, date: transfer.confirmed_at || transfer.created_at, done: true });
      if (transfer.status === "EXPIRED" || transfer.refunded) {
        events.push({ label: "Aucun agent disponible — enchère expirée", date: transfer.expired_at || transfer.refunded_at, done: true });
        events.push({ label: "Montant remboursé sur votre wallet", date: transfer.refunded_at || tx.created_at, done: !!transfer.refunded || tx.type === "refund" });
      } else {
        if (!isBank) {
          events.push({ label: "Agent sélectionné pour la remise", date: transfer.agent_assigned_at, done: !!transfer.agent_id });
        }
        events.push({
          // Maquette : « Votre transfert est envoyé »
          label: isBank ? "Transfert envoyé à la banque du bénéficiaire" : "Votre transfert est envoyé",
          date: transfer.delivered_at || transfer.agent_assigned_at,
          done: transfer.status === "COMPLETED" || !!transfer.agent_id,
        });
        events.push({
          // Maquette : « Transfert envoyé au bénéficiaire en attente de retrait »
          label: isBank ? "Fonds reçus par la banque du bénéficiaire" : "Remise effectuée au bénéficiaire",
          date: transfer.completed_at || transfer.delivered_at,
          done: transfer.status === "COMPLETED",
        });
      }
    } else if (isWithdraw) {
      // Maquette « Étapes d'exécution » — parcours retrait espèces/virement :
      // demande → débit → code généré & envoyé → code validé par l'agent.
      const st = String(tx.status || "COMPLETED").toUpperCase();
      const done = !["FAILED", "PENDING"].includes(st);
      events.push({ label: "Demande de retrait initiée", date: tx.created_at, done: true });
      events.push({ label: `Fonds débités de votre compte en ${ccyName}`, date: tx.created_at, done: true });
      events.push({ label: "Code de retrait généré et envoyé", date: tx.code_generated_at || tx.created_at, done: !!(tx.withdrawal_code || done) });
      events.push({ label: "Code validé par l'agent — espèces remises", date: tx.completed_at || tx.paid_at, done });
    } else if (isRecharge) {
      // Maquette « Calendrier de l'opération » — parcours recharge :
      // demande → paiement validé (3D Secure / opérateur) → fonds reçus → validée.
      const st = String(tx.status || "COMPLETED").toUpperCase();
      const done = !["FAILED", "PENDING"].includes(st);
      const ty = String(tx.type || "").toLowerCase();
      const payStep = ty.includes("card") ? "Paiement par carte validé (3D Secure)"
        : ty.includes("momo") ? "Paiement Mobile Money validé"
        : ty.includes("paypal") ? "Paiement PayPal validé"
        : "Paiement encaissé par l'agent";
      events.push({ label: "Demande de recharge initiée", date: tx.created_at, done: true });
      events.push({ label: payStep, date: tx.paid_at || tx.created_at, done });
      events.push({ label: `Fonds reçus sur votre compte en ${ccyName}`, date: tx.created_at, done });
      events.push({ label: `Recharge validée de +${Math.abs(amount).toFixed(2)} ${ccy}`, date: tx.created_at, done });
    } else {
      events.push({ label: "Vous avez créé l'envoi", date: tx.created_at, done: true });
      // La tx wallet existe ⇒ l'argent est déjà crédité/débité. On ne marque
      // "non validée" que pour les statuts explicitement non finaux — un
      // status absent/null ne doit plus laisser l'étape décochée.
      const st = String(tx.status || "COMPLETED").toUpperCase();
      events.push({ label: `Fonds débités de votre compte en ${ccyName}`, date: tx.created_at, done: !["FAILED", "PENDING"].includes(st) });
    }
    return events;
  }, [tx, transfer, isRecharge, isWithdraw]);

  // Maquette retrait : badge « Temps total : 10 min » — durée entre la
  // demande et la validation agent (première / dernière étape datées).
  const withdrawElapsedMin = useMemo(() => {
    if (!isWithdraw) return null;
    const ds = timeline
      .map((e) => (e.date ? new Date(e.date).getTime() : NaN))
      .filter((n) => !isNaN(n));
    if (ds.length < 2) return null;
    const min = Math.round((Math.max(...ds) - Math.min(...ds)) / 60000);
    return min > 0 ? min : null;
  }, [timeline, isWithdraw]);

  const downloadPdf = async () => {
    if (!transfer?.id) return;
    try {
      const token = await AsyncStorage.getItem("sb_token");
      const base = (process.env.EXPO_PUBLIC_BACKEND_URL || "").replace(/\/$/, "");
      const url = `${base}/api/transfers/${transfer.id}/receipt-pdf?token=${encodeURIComponent(token || "")}`;
      if (Platform.OS === "web") {
        if (typeof window !== "undefined") window.open(url, "_blank");
      } else {
        await Linking.openURL(url);
      }
    } catch (e) {
      console.warn("[downloadPdf]", e);
    }
  };

  const repeatTransfer = () => {
    if (!transfer) return;
    // v2 (Lot 2.5) — "Répéter ce transfert" : on hydrate le brouillon avec TOUTES les
    // données du transfert source, puis on saute directement à l'écran de récapitulatif/PIN
    // (au lieu de refaire le parcours new → recap). L'utilisateur n'a plus qu'à confirmer.
    const draft = {
      // Source / financier
      send_amount: Number(transfer.send_amount || 0),
      receive_amount: Number(transfer.receive_amount || 0),
      send_currency: transfer.send_currency || transfer.source_currency || "EUR",
      source_currency: transfer.source_currency || "EUR",
      destination_currency: transfer.destination_currency || "",
      destination_country: transfer.destination_country || "",
      fx_rate: Number(transfer.fx_rate || 0),
      fee_percent: Number(transfer.fee_percent || 0),
      fee_amount: Number(transfer.fee_amount || 0),
      total_amount: Number(transfer.total_amount || transfer.send_amount || 0),
      // Bénéficiaire
      beneficiary: transfer.beneficiary,
      beneficiary_id: transfer.beneficiary?.id,
      // Livraison
      delivery_mode: transfer.delivery_mode || "cash",
      // Métadonnée
      repeated_from: transfer.id,
    };
    setDraft(draft);
    router.push("/transfer/recap" as any);
  };

  const shareWithBen = async () => {
    if (!tx) return;
    const txt = `Bonjour ${counterpart},\n\nJe viens de t'envoyer ${amount.toFixed(2)} ${txCcy} via SENDBID.\nRéférence : ${tx.id.slice(0, 8).toUpperCase()}\n\nL'argent sera disponible sous peu.`;
    try {
      if (Platform.OS === "web" && (navigator as any).share) {
        await (navigator as any).share({ title: "Transfert SENDBID", text: txt });
      } else if (Platform.OS !== "web") {
        await Share.share({ message: txt, title: "Transfert SENDBID" });
      } else if (typeof window !== "undefined") {
        (window as any).alert(txt);
      }
      setShareSheet(false);
    } catch {}
  };

  if (err) {
    return (
      <View style={{ flex: 1, backgroundColor: themed.neutrals.background }}>
        <SafeAreaView edges={["top"]} style={{ padding: spacing.lg }}>
          <TouchableOpacity onPress={() => goBack(router)}><Ionicons name="chevron-back" size={24} color={themed.neutrals.textPrimary} /></TouchableOpacity>
          <TText style={{ marginTop: 12 }}>{err}</TText>
        </SafeAreaView>
      </View>
    );
  }
  if (!tx) return null;

  const heroColors: [string, string] = isIncoming
    ? [colors.primary.base, colors.status.info]
    : [colors.primary.base, colors.primary.dark];

  return (
    <View style={{ flex: 1, backgroundColor: themed.neutrals.background }}>
      <LinearGradient colors={heroColors} style={styles.hero}>
        <SafeAreaView edges={["top"]}>
          <View style={styles.heroTop}>
            <TouchableOpacity onPress={() => goBack(router)} style={styles.iconBtn}>
              <Ionicons name="chevron-back" size={22} color="white" />
            </TouchableOpacity>
            <TText variant="body" weight="extraBold" color="white" style={{ flex: 1 }} align="center">
              {transfer ? "Détail de la transaction" : "Détail de l'opération"}
            </TText>
            <View style={{ width: 36 }} />
          </View>

          <View style={styles.heroBody}>
            <View style={styles.heroIcon}>
              <Ionicons name={isIncoming ? "arrow-down" : "arrow-up"} size={32} color="white" />
            </View>
            {/* Maquettes : « REÇU » / « ENVOYÉ » / « RETRAIT » /
                « RECHARGE RÉUSSIE! » au-dessus du montant */}
            <TText variant="label" weight="bold" color="rgba(255,255,255,0.7)" style={{ marginTop: 12, letterSpacing: 1.5 }}>
              {isWithdraw ? "RETRAIT" : isRecharge ? "RECHARGE RÉUSSIE!" : isIncoming ? "REÇU" : "ENVOYÉ"}
            </TText>
            <TText variant="display" weight="extraBold" color="white" style={{ marginTop: 4 }}>
              {isIncoming ? "+" : "−"} {Math.abs(amount).toFixed(2)} {txCcy}
            </TText>
            <TText variant="caption" color="rgba(255,255,255,0.85)" style={{ marginTop: 2 }}>
              {counterpart}
            </TText>
            {/* Chip mode — maquettes : « Portefeuille mobile », « Transfert »,
                « Virement Sendbid », « Retrait d'espèces », « Recharge par
                carte bancaire » */}
            <View style={styles.heroModeChip}>
              <TText variant="label" weight="semiBold" color="white">
                {isWithdraw
                  ? ((tx?.type || "").includes("bank") ? "Retrait virement" : "Retrait d'espèces")
                  : isRecharge
                  ? ((tx?.type || "").includes("card") ? "Recharge par carte bancaire" : (tx?.type || "").includes("momo") ? "Recharge Mobile Money" : (tx?.type || "").includes("paypal") ? "Recharge PayPal" : txCategory)
                  : transfer
                  ? (modeLabel(transfer.delivery_mode) === "Virement bancaire" ? "Virement Sendbid" : modeLabel(transfer.delivery_mode))
                  : txCategory}
              </TText>
            </View>
          </View>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView style={styles.card} contentContainerStyle={styles.cardInner}>
        {/* Tabs visibles uniquement côté émetteur (ou recharge) — à la réception
            il n'y a ni « mises à jour » ni onglets, seulement le détail. */}
        {hasTimeline ? (
        <View style={styles.tabsRow}>
          {(["updates", "info"] as const).map((t) => (
            <TouchableOpacity
              key={t}
              testID={`tab-${t}`}
              onPress={() => setTab(t)}
              style={[styles.tab, tab === t && styles.tabActive]}
            >
              <TText variant="caption" weight="extraBold" color={tab === t ? colors.primary.base : themed.neutrals.textSecondary}>
                {t === "updates" ? "Mise à jour" : "Informations"}
              </TText>
            </TouchableOpacity>
          ))}
        </View>
        ) : null}

        {hasTimeline && tab === "updates" ? (
          <View style={{ marginTop: spacing.md }}>
            {/* Maquettes : « Calendrier de l'envoi » (transfert),
                « Calendrier de l'opération » (recharge), « Étapes
                d'exécution » (retrait) + badge « 4/5 terminées » */}
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.md }}>
              <TText variant="title" weight="extraBold">
                {isWithdraw ? "Étapes d'exécution" : transfer ? "Calendrier de l'envoi" : "Calendrier de l'opération"}
              </TText>
              <View style={styles.progressBadge}>
                <Ionicons name={isWithdraw && withdrawElapsedMin ? "time-outline" : "checkmark-done"} size={12} color={colors.status.success} />
                <TText variant="label" weight="bold" color={colors.status.success} style={{ marginLeft: 4 }}>
                  {isWithdraw && withdrawElapsedMin
                    ? `Temps total : ${withdrawElapsedMin} min`
                    : `${timeline.filter((e) => e.done).length}/${timeline.length} terminées`}
                </TText>
              </View>
            </View>
            {/* v2 — alignement typographique sur l'onglet "Informations" :
                  même variant caption pour labels & dates, même séparateur ligne,
                  même padding vertical 8px. Les flèches (icônes ✓ / cercle) sont conservées. */}
            {timeline.map((e, i) => {
              const isLast = i === timeline.length - 1;
              return (
                <View key={i} style={styles.timelineRow}>
                  <View style={styles.timelineIconCol}>
                    <Ionicons
                      name={e.done ? "checkmark-circle" : "ellipse-outline"}
                      size={16}
                      color={e.done ? colors.accent.base : colors.neutrals.textTertiary}
                    />
                    {!isLast ? <View style={styles.timelineBar} /> : null}
                  </View>
                  <View style={styles.timelineContent}>
                    <TText variant="caption" color={colors.neutrals.textSecondary} style={{ flex: 1 }}>
                      {e.label}
                    </TText>
                    <TText
                      variant="caption"
                      weight={e.done ? "extraBold" : "semiBold"}
                      style={{ flex: 1, textAlign: "right" }}
                      numberOfLines={2}
                    >
                      {e.date ? fmtDate(e.date) : "—"}
                    </TText>
                  </View>
                </View>
              );
            })}

            {/* Encarts info des maquettes sous la timeline : sécurité
                (retrait), taux garanti (transfert) */}
            {isWithdraw ? (
              <View style={styles.infoNote}>
                <Ionicons name="shield-checkmark-outline" size={16} color={colors.status.info} />
                <View style={{ flex: 1, marginLeft: 8 }}>
                  <TText variant="label" weight="extraBold" color={colors.status.info}>Vérification de sécurité générée</TText>
                  <TText variant="label" color={colors.neutrals.textSecondary} style={{ marginTop: 2 }}>
                    Votre code de retrait sert de preuve — ne le communiquez qu'à l'agent au moment de la remise.
                  </TText>
                </View>
              </View>
            ) : null}
            {transfer?.fx_rate ? (
              <View style={styles.infoNote}>
                <Ionicons name="lock-closed-outline" size={16} color={colors.status.info} />
                <View style={{ flex: 1, marginLeft: 8 }}>
                  <TText variant="label" weight="extraBold" color={colors.status.info}>Taux garanti</TText>
                  <TText variant="label" color={colors.neutrals.textSecondary} style={{ marginTop: 2 }}>
                    1 {txCcy} = {fmtRate(transfer.fx_rate)} {transfer.destination_currency || ""} — taux figé à la création du transfert.
                  </TText>
                </View>
              </View>
            ) : null}

            {/* === Actions sous la timeline (maquette) : Répéter cet envoi,
                Partager avec le bénéficiaire, Besoin d'aide === */}
            {transfer ? (
              <TouchableOpacity onPress={repeatTransfer} style={styles.actionRow}>
                <Ionicons name="refresh-circle" size={20} color={colors.accent.dark} />
                <TText variant="body" weight="extraBold" color={colors.status.success} style={{ marginLeft: 10 }}>Répéter cet envoi</TText>
              </TouchableOpacity>
            ) : null}
            {!isIncoming ? (
              <TouchableOpacity onPress={() => setShareSheet(true)} style={styles.linkRow}>
                <Ionicons name="share-social-outline" size={16} color={colors.accent.dark} />
                <TText variant="caption" weight="extraBold" color={colors.accent.dark} style={{ marginLeft: 6 }}>Partager avec le bénéficiaire</TText>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity onPress={() => router.push("/support" as any)} style={styles.linkRow}>
              <Ionicons name="help-buoy-outline" size={16} color={colors.accent.dark} />
              <TText variant="caption" weight="extraBold" color={colors.accent.dark} style={{ marginLeft: 6 }}>Besoin d&apos;aide ?</TText>
            </TouchableOpacity>
          </View>
        ) : !hasTimeline ? null : null}
        {!hasTimeline || tab === "info" ? (
          <View style={{ marginTop: spacing.md }}>
            {/* Maquettes : « Détails du transfert » / « Détail de l'envoi » /
                « Détails de l'opération » + badge statut (« Disponible »,
                « Complété ») */}
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.md }}>
              <TText variant="title" weight="extraBold">
                {transfer ? (isIncoming ? "Détails du transfert" : "Détail de l'envoi") : "Détails de l'opération"}
              </TText>
              <View style={[styles.progressBadge, { backgroundColor: colors.overlays.successSoft }]}>
                <TText variant="label" weight="bold" color={colors.status.success}>
                  {transfer?.status === "COMPLETED" || tx?.status === "COMPLETED" || !transfer ? "Complété" : "En cours"}
                </TText>
              </View>
            </View>
            <KV label={isIncoming ? "Vous avez reçu" : "Vous avez envoyé"} value={`${isIncoming ? "" : "− "}${Math.abs(amount).toFixed(2)} ${txCcy}`} bold />
            {transfer ? (
              transfer.status === "EXPIRED" || transfer.refunded ? (
                <>
                  <KV label="Montant remboursé" value={`${Math.abs(amount).toFixed(2)} ${txCcy}`} bold />
                  <KV label="Raison" value="Aucun agent disponible — enchère expirée" />
                  <KV label="Transfert d'origine" value={transfer.id.slice(0, 8).toUpperCase()} pill />
                  <KV label="Destination" value={transfer.destination_country || "—"} />
                  <KV label="Bénéficiaire prévu" value={transfer.beneficiary?.full_name || "—"} />
                  <KV label="Remboursé le" value={fmtDate(transfer.refunded_at || tx.created_at)} />
                  <KV label="Statut" value="Complété" />
                </>
              ) : (
              <>
                {/* Libellés maquette : Mode de remise, Opérateur, N° de
                    téléphone, Motif de l'opération, Origine des fonds,
                    Taux, Bénéficiaire reçoit, Code de retrait */}
                <KV label="Mode de remise" value={modeLabel(transfer.delivery_mode)} />
                {(transfer.delivery_details?.momo_operator || transfer.beneficiary?.momo_operator) ? (
                  <KV label="Opérateur" value={transfer.delivery_details?.momo_operator || transfer.beneficiary?.momo_operator} />
                ) : null}
                {(transfer.delivery_details?.phone || transfer.beneficiary?.phone) ? (
                  <KV label="N° de téléphone" value={transfer.delivery_details?.phone || transfer.beneficiary?.phone} />
                ) : null}
                <KV label="Bénéficiaire reçoit" value={`${Number(transfer.receive_amount || 0).toLocaleString("fr-FR", { minimumFractionDigits: 2 })} ${transfer.destination_currency || ""}`} bold />
                {transfer.fx_rate ? (
                  <KV label="Taux" value={`1 ${txCcy} = ${fmtRate(transfer.fx_rate)} ${transfer.destination_currency || ""}`} />
                ) : null}
                <KV label="Frais" value={`${Number(transfer.fee_amount || 0).toFixed(2)} ${txCcy}`} />
                {transfer.purpose ? <KV label="Motif de l'opération" value={transfer.purpose} /> : null}
                {transfer.source_of_funds ? <KV label="Origine des fonds" value={transfer.source_of_funds} /> : null}
                {transfer.withdrawal_code ? <KV label="Code de retrait" value={transfer.withdrawal_code} pill /> : null}
                <KV label="Référence" value={transfer.reference || transfer.id.slice(0, 8).toUpperCase()} pill />
                <KV label="N° de transaction" value={tx.id.slice(0, 12).toUpperCase()} pill />
                <KV label="Date" value={fmtDate(transfer.created_at)} />

                {/* Maquette : « RIB de l'émetteur » / « Coordonnées
                    bancaires » — IBAN affiché en pill surligné */}
                {(transfer.beneficiary?.iban || transfer.beneficiary?.bank_name || transfer.delivery_details?.bank_account) ? (
                  <>
                    <TText variant="caption" weight="extraBold" color={themed.neutrals.textSecondary} style={{ marginTop: spacing.lg, marginBottom: 6, letterSpacing: 0.4 }}>
                      COORDONNÉES BANCAIRES
                    </TText>
                    <KV label="Titulaire" value={transfer.beneficiary?.full_name || "—"} />
                    {transfer.beneficiary?.bank_name ? <KV label="Banque" value={transfer.beneficiary.bank_name} /> : null}
                    {(transfer.beneficiary?.iban || transfer.delivery_details?.bank_account) ? (
                      <KV label="IBAN" value={transfer.beneficiary?.iban || transfer.delivery_details?.bank_account} pill />
                    ) : null}
                    {transfer.beneficiary?.bic ? <KV label="BIC / SWIFT" value={transfer.beneficiary.bic} /> : null}
                    {transfer.beneficiary?.email ? <KV label="Email" value={transfer.beneficiary.email} /> : null}
                  </>
                ) : null}
              </>
              )
            ) : isWithdraw ? (
              <>
                {/* Retrait — maquette : « Montants & Frais » puis « Opération
                    & Point de service » */}
                <TText variant="caption" weight="extraBold" color={themed.neutrals.textSecondary} style={{ marginBottom: 6, letterSpacing: 0.4 }}>
                  MONTANTS &amp; FRAIS
                </TText>
                <KV label="Montant envoyé" value={`${Math.abs(amount).toFixed(2)} ${txCcy}`} bold />
                <KV label="Frais de retrait" value={`${Number(tx.fee || 0).toFixed(2)} ${txCcy}`} />
                <KV label="Total débité du compte" value={`${(Math.abs(amount) + Number(tx.fee || 0)).toFixed(2)} ${txCcy}`} bold />
                <TText variant="caption" weight="extraBold" color={themed.neutrals.textSecondary} style={{ marginTop: spacing.lg, marginBottom: 6, letterSpacing: 0.4 }}>
                  OPÉRATION &amp; POINT DE SERVICE
                </TText>
                {counterpart && counterpart !== "SENDBID" ? <KV label="Géré par" value={counterpart} /> : null}
                <KV label="Référence guichet" value={tx.reference || tx.id.slice(0, 8).toUpperCase()} pill />
                <KV label="N° de transaction" value={tx.id.slice(0, 12).toUpperCase()} pill />
                <KV label="Date et heure" value={fmtDate(tx.created_at)} />
                <KV label="Statut" value={["FAILED", "PENDING"].includes(String(tx.status || "COMPLETED").toUpperCase()) ? "En cours de clôture" : "Complété"} />
              </>
            ) : isRecharge ? (
              <>
                {/* Recharge — maquette : Montant rechargé, Provenance,
                    Moyen utilisé, Référence, N° de l'opération, Date */}
                <KV label="Montant rechargé" value={`${Math.abs(amount).toFixed(2)} ${txCcy}`} bold />
                {Number(tx.fee || 0) > 0 ? (
                  <KV label="Frais" value={`${Number(tx.fee).toFixed(2)} ${txCcy}`} />
                ) : null}
                {counterpart && counterpart !== "SENDBID" ? <KV label="Provenance" value={counterpart} /> : null}
                {(tx.payment_method?.label || tx.method_label) ? (
                  <KV label="Moyen utilisé" value={tx.payment_method?.label || tx.method_label} pill />
                ) : null}
                <KV label="Référence" value={tx.reference || tx.id.slice(0, 8).toUpperCase()} pill />
                <KV label="N° de l'opération" value={tx.id.slice(0, 12).toUpperCase()} pill />
                <KV label="Date de l'opération" value={fmtDate(tx.created_at)} />
                {(tx.sender_iban || tx.sender_bank_name || tx.payment_method?.iban) ? (
                  <>
                    <TText variant="caption" weight="extraBold" color={themed.neutrals.textSecondary} style={{ marginTop: spacing.lg, marginBottom: 6, letterSpacing: 0.4 }}>
                      RIB DE L'ÉMETTEUR
                    </TText>
                    {tx.sender_name ? <KV label="Titulaire" value={tx.sender_name} /> : null}
                    {tx.sender_bank_name ? <KV label="Banque" value={tx.sender_bank_name} /> : null}
                    {(tx.sender_iban || tx.payment_method?.iban) ? <KV label="IBAN" value={tx.sender_iban || tx.payment_method?.iban} pill /> : null}
                    {tx.sender_bic ? <KV label="BIC / SWIFT" value={tx.sender_bic} /> : null}
                  </>
                ) : null}
              </>
            ) : (
              <>
                <KV label={isIncoming ? "Émetteur" : "Destinataire"} value={counterpart} />
                <KV label={isIncoming ? "Montant reçu" : "Montant envoyé"} value={`${Math.abs(amount).toFixed(2)} ${txCcy}`} bold />
                {isIncoming ? <KV label="Frais" value={`0.00 ${txCcy}`} /> : null}
                {tx?.note ? <KV label="Motif de l'opération" value={tx.note} /> : null}
                {tx?.counterpart_currency && tx?.counterpart_currency !== tx?.currency && tx?.counterpart_amount ? (
                  <KV label="Contrepartie reçue" value={`${Number(tx.counterpart_amount).toFixed(2)} ${tx.counterpart_currency}`} />
                ) : null}
                <KV label="Référence" value={tx.reference || tx.id.slice(0, 8).toUpperCase()} pill />
                <KV label="N° de l'opération" value={tx.id.slice(0, 12).toUpperCase()} pill />
                <KV label={isIncoming ? "Reçu le" : "Date"} value={fmtDate(tx.created_at)} />
              </>
            )}

            {/* === Actions bas de page (maquettes) : CTA vert « Partager le
                reçu » + lien « Besoin d'aide ? » === */}
            <TouchableOpacity
              testID="share-receipt"
              onPress={() => { if (transfer && !isIncoming) setShareSheet(true); else shareWithBen(); }}
              style={styles.shareCta}
            >
              <Ionicons name="share-social-outline" size={18} color="white" />
              <TText variant="body" weight="extraBold" color="white" style={{ marginLeft: 8 }}>Partager le reçu</TText>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => router.push(`/wallet?convert=1&from=${encodeURIComponent(txCcy)}` as any)} style={styles.exchangeBtn} testID="exchange-currency">
              <Ionicons name="swap-horizontal" size={18} color={colors.primary.base} />
              <TText variant="caption" weight="extraBold" color={colors.primary.base} style={{ marginLeft: 8 }}>
                Échanger la devise
              </TText>
            </TouchableOpacity>
            {transfer ? (
              <TouchableOpacity onPress={downloadPdf} style={styles.pdfBtn} testID="download-pdf">
                <Ionicons name="download-outline" size={18} color={colors.primary.base} />
                <TText variant="caption" weight="extraBold" color={colors.primary.base} style={{ marginLeft: 8 }}>
                  Télécharger la confirmation de transfert
                </TText>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity onPress={() => router.push("/support" as any)} style={styles.linkRow}>
              <Ionicons name="help-buoy-outline" size={16} color={colors.accent.dark} />
              <TText variant="caption" weight="extraBold" color={colors.accent.dark} style={{ marginLeft: 6 }}>Besoin d&apos;aide ?</TText>
            </TouchableOpacity>
          </View>
        ) : null}
      </ScrollView>

      {/* Bottom-sheet — « Aidez {bénéficiaire} à suivre son virement » :
          explique le partage puis lance le partage natif (message pré-rempli). */}
      <Modal visible={shareSheet} transparent animationType="slide" onRequestClose={() => setShareSheet(false)}>
        <TouchableOpacity style={styles.sheetOverlay} activeOpacity={1} onPress={() => setShareSheet(false)} />
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetIcon}>
            <Ionicons name="navigate-outline" size={26} color={colors.primary.base} />
          </View>
          <TText variant="subtitle" weight="extraBold" align="center" style={{ marginTop: 12 }}>
            Aidez {counterpart} à suivre son virement
          </TText>
          <TText variant="caption" color={themed.neutrals.textSecondary} align="center" style={{ marginTop: 8, lineHeight: 19 }}>
            Envoyez-lui le message de suivi : il saura exactement où en est son argent et quand le récupérer.
          </TText>
          <View style={styles.sheetPreview}>
            <Ionicons name="chatbubble-ellipses-outline" size={18} color={themed.neutrals.textSecondary} />
            <TText variant="caption" color={themed.neutrals.textSecondary} style={{ marginLeft: 10, flex: 1 }}>
              {"«"} Je viens de t'envoyer {Math.abs(amount).toFixed(2)} {txCcy} via SENDBID. Référence : {tx.id.slice(0, 8).toUpperCase()} {"»"}
            </TText>
          </View>
          <TouchableOpacity onPress={shareWithBen} style={styles.sheetCta} testID="share-ben">
            <TText variant="body" weight="extraBold" color="white">Partager le suivi</TText>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setShareSheet(false)} style={styles.sheetCancel}>
            <TText variant="caption" weight="semiBold" color={themed.neutrals.textSecondary}>Plus tard</TText>
          </TouchableOpacity>
        </View>
      </Modal>
    </View>
  );
}

function KV({ label, value, bold, pill }: { label: string; value: string; bold?: boolean; pill?: boolean }) {
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  return (
    <View style={styles.kv}>
      <TText variant="caption" color={colors.neutrals.textSecondary} style={{ flex: 1 }}>{label}</TText>
      {/* Maquettes : les références/numéros sont surlignés dans une pill
          verte claire */}
      <View style={pill ? styles.kvPill : { flex: 1 }}>
        <TText
          variant="caption"
          weight={bold || pill ? "extraBold" : "semiBold"}
          color={pill ? colors.status.success : colors.neutrals.textPrimary}
          style={pill ? undefined : { textAlign: "right" }}
          numberOfLines={2}
        >
          {value}
        </TText>
      </View>
    </View>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
  hero: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  heroTop: { flexDirection: "row", alignItems: "center", paddingTop: spacing.sm },
  iconBtn: { width: 36, height: 36, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" },
  heroBody: { alignItems: "center", marginTop: spacing.md },
  heroIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" },
  pill: { flexDirection: "row", alignItems: "center", backgroundColor: "rgba(255,255,255,0.22)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: radii.full, marginTop: 10 },

  card: { flex: 1, backgroundColor: c.neutrals.background, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, marginTop: -spacing.lg },
  cardInner: { padding: spacing.lg, paddingBottom: spacing.xxxl },

  tabsRow: { flexDirection: "row", backgroundColor: c.neutrals.border, borderRadius: radii.full, padding: 4 },
  tab: { flex: 1, paddingVertical: 10, borderRadius: radii.full, alignItems: "center" },
  tabActive: { backgroundColor: c.neutrals.surface, shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },

  timeRow: { flexDirection: "row", alignItems: "flex-start" },
  timeBar: { width: 2, flex: 1, backgroundColor: c.neutrals.border, marginTop: 2 },

  // v2 — Timeline alignée sur le style KV de l'onglet "Informations"
  // (paddingVertical 8, séparateur ligne bottom, label gauche / valeur droite)
  timelineRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    borderBottomWidth: 1,
    borderBottomColor: c.neutrals.border,
  },
  timelineIconCol: {
    width: 22,
    alignItems: "center",
    paddingTop: 10,
  },
  timelineBar: {
    width: 2,
    flex: 1,
    backgroundColor: c.neutrals.border,
    marginTop: 2,
    minHeight: 20,
  },
  timelineContent: {
    flex: 1,
    marginLeft: 8,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 8,
    gap: 12,
  },

  kv: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.neutrals.border, gap: 12 },
  // Pill verte surlignant références et numéros (maquettes détail opération)
  kvPill: { backgroundColor: c.overlays.successSoft, borderRadius: radii.full, paddingHorizontal: 8, paddingVertical: 3, alignSelf: "flex-end" },

  // Hero — libellé mode sous le nom (maquette : chip « Virement Sendbid »…)
  heroModeChip: { marginTop: 8, backgroundColor: "rgba(255,255,255,0.18)", borderRadius: radii.full, paddingHorizontal: 12, paddingVertical: 5 },

  // Badge progression « 4/5 terminées » (maquette Calendrier de l'envoi)
  progressBadge: { flexDirection: "row", alignItems: "center", backgroundColor: c.overlays.successSoft, borderRadius: radii.full, paddingHorizontal: 8, paddingVertical: 3 },

  // Encart info bleu sous la timeline (« Vérification de sécurité », « Taux garanti »)
  infoNote: { flexDirection: "row", alignItems: "flex-start", backgroundColor: c.overlays.infoSoft, borderRadius: radii.lg, padding: spacing.md, marginTop: spacing.md },

  // CTA vert « Partager le reçu »
  shareCta: { flexDirection: "row", alignItems: "center", justifyContent: "center", backgroundColor: c.status.success, borderRadius: radii.full, paddingVertical: 14, marginTop: spacing.lg },

  // Bouton vert allégé/éclairci pour "Répéter ce transfert"
  actionRow: { flexDirection: "row", alignItems: "center", padding: spacing.md, marginTop: spacing.md, backgroundColor: c.overlays.successSoft, borderRadius: radii.xl, borderWidth: 1, borderColor: c.overlays.successSoft },

  // Lien simple (pas de fond) pour "Noter l'appli" et "Partager"
  linkRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 12, marginTop: 8 },

  pdfBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", padding: spacing.md, marginTop: spacing.md, borderRadius: radii.full, borderWidth: 1.5, borderStyle: "dashed", borderColor: c.primary.base + "55", backgroundColor: c.neutrals.surface },

  // Bouton « Échanger la devise » — mène à la modale Convertir du portefeuille
  exchangeBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", padding: spacing.md, marginTop: spacing.md, borderRadius: radii.full, borderWidth: 1.5, borderColor: c.primary.base, backgroundColor: c.overlays.primarySoft },

  // Bottom-sheet « Partager le suivi avec le bénéficiaire »
  sheetOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { backgroundColor: c.neutrals.surface, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg, paddingBottom: spacing.xxl, marginTop: -spacing.lg },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: c.neutrals.border, alignSelf: "center", marginBottom: spacing.md },
  sheetIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: c.overlays.primarySoft, alignItems: "center", justifyContent: "center", alignSelf: "center" },
  sheetPreview: { flexDirection: "row", alignItems: "flex-start", backgroundColor: c.neutrals.background, borderRadius: radii.lg, padding: spacing.md, marginTop: spacing.md },
  sheetCta: { backgroundColor: c.primary.base, borderRadius: radii.full, paddingVertical: 14, alignItems: "center", marginTop: spacing.lg },
  sheetCancel: { alignItems: "center", paddingVertical: 12 },
});
