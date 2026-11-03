/**
 * Wallet Operation Detail — style Wise
 * - Header gradient avec icône flèche directionnelle + montant en grand
 * - Pill catégorie + nom expéditeur/destinataire
 * - 2 onglets : "Mises à jour" (timeline ✓) / "Informations" (détails + coordonnées bancaires)
 * - 3 actions : Répéter ce transfert / Notez l'appli / Partager avec le bénéficiaire
 * - Bouton Télécharger la confirmation de transfert (PDF via /api/transfers/{id}/receipt-pdf)
 */
import React, { useEffect, useMemo, useState } from "react";
import { View, StyleSheet, ScrollView, TouchableOpacity, Platform, Share, Linking } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { TText } from "../../../src/components/TText";
import { api } from "../../../src/api";
import { useAuth, useDraft } from "../../../src/store"; // useDraft pour "Répéter ce transfert" (Lot 2.5)
import { colors, spacing, radii } from "../../../src/theme";
import { useThemedColors } from "../../../src/themeContext";
import { txLabel } from "../../../src/txLabels";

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
    if (transfer) {
      events.push({ label: "Vous avez créé ce transfert", date: transfer.created_at, done: true });
      events.push({ label: "Fonds bloqués sur escrow", date: transfer.escrowed_at || transfer.created_at, done: !!transfer.escrowed_at || !!transfer.created_at });
      if (transfer.status === "EXPIRED" || transfer.refunded) {
        events.push({ label: "Aucun agent disponible — enchère expirée", date: transfer.expired_at || transfer.refunded_at, done: true });
        events.push({ label: "Montant remboursé sur votre wallet", date: transfer.refunded_at || tx.created_at, done: !!transfer.refunded || tx.type === "refund" });
      } else {
        events.push({ label: "Agent sélectionné", date: transfer.agent_assigned_at, done: !!transfer.agent_id });
        events.push({ label: "Transfert envoyé au bénéficiaire", date: transfer.delivered_at, done: transfer.status === "COMPLETED" });
        events.push({ label: "Transfert terminé", date: transfer.completed_at || transfer.delivered_at, done: transfer.status === "COMPLETED" });
      }
    } else {
      events.push({ label: "Opération créée", date: tx.created_at, done: true });
      // La tx wallet existe ⇒ l'argent est déjà crédité/débité. On ne marque
      // "non validée" que pour les statuts explicitement non finaux — un
      // status absent/null ne doit plus laisser l'étape décochée.
      const st = String(tx.status || "COMPLETED").toUpperCase();
      events.push({ label: "Opération validée", date: tx.created_at, done: !["FAILED", "PENDING"].includes(st) });
    }
    return events;
  }, [tx, transfer]);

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

  const rateApp = () => {
    const storeUrl = Platform.OS === "ios"
      ? "https://apps.apple.com/app/sendbid/id0000000000"
      : "https://play.google.com/store/apps/details?id=app.sendbid.sendfloo";
    if (Platform.OS === "web" && typeof window !== "undefined") window.open(storeUrl, "_blank");
    else Linking.openURL(storeUrl);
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
    } catch {}
  };

  if (err) {
    return (
      <View style={{ flex: 1, backgroundColor: themed.neutrals.background }}>
        <SafeAreaView edges={["top"]} style={{ padding: spacing.lg }}>
          <TouchableOpacity onPress={() => router.back()}><Ionicons name="chevron-back" size={24} color={themed.neutrals.textPrimary} /></TouchableOpacity>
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
            <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
              <Ionicons name="chevron-back" size={22} color="white" />
            </TouchableOpacity>
            <TText variant="body" weight="extraBold" color="white" style={{ flex: 1 }} align="center">
              {isIncoming ? "Détail de la réception" : "Détail de l'envoi"}
            </TText>
            <View style={{ width: 36 }} />
          </View>

          <View style={styles.heroBody}>
            <View style={styles.heroIcon}>
              <Ionicons name={isIncoming ? "arrow-down" : "arrow-up"} size={32} color="white" />
            </View>
            <TText variant="caption" color="rgba(255,255,255,0.85)" style={{ marginTop: 10 }}>
              {isIncoming ? "Argent reçu" : "Envoyés"}
            </TText>
            <TText variant="display" weight="extraBold" color={isIncoming ? colors.accent.base : "white"} style={{ marginTop: 4 }}>
              {isIncoming ? "+ " : "− "}{Math.abs(amount).toFixed(2)} {txCcy}
            </TText>
            <TText variant="caption" color="rgba(255,255,255,0.85)" style={{ marginTop: 2 }}>
              {isIncoming ? "Reçu de" : "Envoyé à"} {counterpart}
            </TText>
            <View style={styles.pill}>
              <Ionicons name={isIncoming ? "add-circle" : "apps"} size={12} color="white" />
              <TText variant="label" weight="bold" color="white" style={{ marginLeft: 4 }}>{txCategory}</TText>
            </View>
          </View>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView style={styles.card} contentContainerStyle={styles.cardInner}>
        {/* Tabs Mises à jour / Informations */}
        <View style={styles.tabsRow}>
          {(["updates", "info"] as const).map((t) => (
            <TouchableOpacity
              key={t}
              testID={`tab-${t}`}
              onPress={() => setTab(t)}
              style={[styles.tab, tab === t && styles.tabActive]}
            >
              <TText variant="caption" weight="extraBold" color={tab === t ? colors.primary.base : themed.neutrals.textSecondary}>
                {t === "updates" ? "Mises à jour" : "Informations"}
              </TText>
            </TouchableOpacity>
          ))}
        </View>

        {tab === "updates" ? (
          <View style={{ marginTop: spacing.md }}>
            <TText variant="title" weight="extraBold" style={{ marginBottom: spacing.md }}>
              Calendrier de transfert
            </TText>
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

            {/* === Actions sous la timeline (Mises à jour uniquement) === */}
            {transfer ? (
              <TouchableOpacity onPress={repeatTransfer} style={styles.actionRow}>
                <Ionicons name="refresh-circle" size={20} color={colors.accent.dark} />
                <TText variant="body" weight="extraBold" color={colors.status.success} style={{ marginLeft: 10 }}>Répéter ce transfert</TText>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity onPress={rateApp} style={styles.linkRow}>
              <Ionicons name="star-outline" size={16} color={colors.accent.dark} />
              <TText variant="caption" weight="extraBold" color={colors.accent.dark} style={{ marginLeft: 6 }}>Noter l&apos;appli</TText>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={{ marginTop: spacing.md }}>
            <TText variant="title" weight="extraBold" style={{ marginBottom: spacing.md }}>
              Détails de la transaction
            </TText>
            <KV label={isIncoming ? "Vous avez reçu" : "Vous avez envoyé"} value={`${amount.toFixed(2)} ${txCcy}`} bold />
            {transfer ? (
              transfer.status === "EXPIRED" || transfer.refunded ? (
                <>
                  <KV label="Montant remboursé" value={`${Math.abs(amount).toFixed(2)} ${txCcy}`} bold />
                  <KV label="Raison" value="Aucun agent disponible — enchère expirée" />
                  <KV label="Transfert d'origine" value={transfer.id.slice(0, 8).toUpperCase()} />
                  <KV label="Destination" value={transfer.destination_country || "—"} />
                  <KV label="Bénéficiaire prévu" value={transfer.beneficiary?.full_name || "—"} />
                  <KV label="Remboursé le" value={fmtDate(transfer.refunded_at || tx.created_at)} />
                  <KV label="Statut" value="Complété" />
                </>
              ) : (
              <>
                <KV label="Frais SENDBID" value={`${Number(transfer.fee_amount || 0).toFixed(2)} ${txCcy}`} />
                <KV label={`${counterpart} a reçu`} value={`${Number(transfer.receive_amount || 0).toFixed(2)} ${transfer.destination_currency || ""}`} bold />
                <KV label="Référence" value={transfer.id.slice(0, 8).toUpperCase()} />
                <KV label="Date" value={fmtDate(transfer.created_at)} />

                <TText variant="caption" weight="extraBold" color={themed.neutrals.textSecondary} style={{ marginTop: spacing.lg, marginBottom: 6, letterSpacing: 0.4 }}>
                  COORDONNÉES DU BÉNÉFICIAIRE
                </TText>
                <KV label="Nom" value={transfer.beneficiary?.full_name || "—"} />
                {transfer.beneficiary?.iban ? <KV label="IBAN" value={transfer.beneficiary.iban} /> : null}
                {transfer.beneficiary?.bic ? <KV label="BIC / SWIFT" value={transfer.beneficiary.bic} /> : null}
                {transfer.beneficiary?.bank_name ? <KV label="Banque" value={transfer.beneficiary.bank_name} /> : null}
                {transfer.beneficiary?.email ? <KV label="Email" value={transfer.beneficiary.email} /> : null}
                {transfer.beneficiary?.phone ? <KV label="Téléphone" value={transfer.beneficiary.phone} /> : null}
              </>
              )
            ) : (
              <>
                <KV label="Type" value={txCategory} />
                <KV label={isIncoming ? "Expéditeur" : "Destinataire"} value={counterpart} />
                {tx?.note ? <KV label="Note" value={tx.note} /> : null}
                {tx?.counterpart_currency && tx?.counterpart_currency !== tx?.currency && tx?.counterpart_amount ? (
                  <KV label="Contrepartie reçue" value={`${Number(tx.counterpart_amount).toFixed(2)} ${tx.counterpart_currency}`} />
                ) : null}
                <KV label="Référence" value={tx.id.slice(0, 8).toUpperCase()} />
                <KV label="Date" value={fmtDate(tx.created_at)} />
                <KV label="Statut" value={{ COMPLETED: "Complété", SUCCESS: "Complété", PENDING: "En cours", FAILED: "Échoué" }[String(tx.status || "").toUpperCase()] || "Complété"} />
              </>
            )}

            {/* === Actions exclusives à l'onglet Informations ===
                "Partager avec le bénéficiaire" n'a de sens que pour l'EXPÉDITEUR —
                le destinataire d'un P2P entrant ne doit pas voir cette option. */}
            {!isIncoming ? (
              <TouchableOpacity onPress={shareWithBen} style={styles.linkRow}>
                <Ionicons name="share-social-outline" size={16} color={colors.accent.dark} />
                <TText variant="caption" weight="extraBold" color={colors.accent.dark} style={{ marginLeft: 6 }}>Partager avec le bénéficiaire</TText>
              </TouchableOpacity>
            ) : null}
            {transfer ? (
              <TouchableOpacity onPress={downloadPdf} style={styles.pdfBtn} testID="download-pdf">
                <Ionicons name="download-outline" size={18} color={colors.primary.base} />
                <TText variant="caption" weight="extraBold" color={colors.primary.base} style={{ marginLeft: 8 }}>
                  Télécharger la confirmation de transfert
                </TText>
              </TouchableOpacity>
            ) : null}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function KV({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  return (
    <View style={styles.kv}>
      <TText variant="caption" color={colors.neutrals.textSecondary} style={{ flex: 1 }}>{label}</TText>
      <TText variant="caption" weight={bold ? "extraBold" : "semiBold"} style={{ flex: 1, textAlign: "right" }} numberOfLines={2}>{value}</TText>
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

  // Bouton vert allégé/éclairci pour "Répéter ce transfert"
  actionRow: { flexDirection: "row", alignItems: "center", padding: spacing.md, marginTop: spacing.md, backgroundColor: c.overlays.successSoft, borderRadius: radii.xl, borderWidth: 1, borderColor: c.overlays.successSoft },

  // Lien simple (pas de fond) pour "Noter l'appli" et "Partager"
  linkRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 12, marginTop: 8 },

  pdfBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", padding: spacing.md, marginTop: spacing.md, borderRadius: radii.full, borderWidth: 1.5, borderStyle: "dashed", borderColor: c.primary.base + "55", backgroundColor: c.neutrals.surface },
});
