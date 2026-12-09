/**
 * Wallet Operation Detail — style Wise
 * - Header gradient avec icône flèche directionnelle + montant en grand
 * - Pill catégorie + nom expéditeur/destinataire
 * - 2 onglets : "Mises à jour" (timeline ✓) / "Informations" (détails + coordonnées bancaires)
 * - 3 actions : Répéter ce transfert / Notez l'appli / Partager avec le bénéficiaire
 * - Bouton Télécharger la confirmation de transfert (PDF via /api/transfers/{id}/receipt-pdf)
 */
import React, { useEffect, useMemo, useState } from "react";
import { t, useLocale, localeTag } from "../../../src/i18n";
import { countryName } from "../../../src/utils/countryNames";
import { View, StyleSheet, ScrollView, TouchableOpacity, Platform, Share, Linking, Modal } from "react-native";
import * as Clipboard from "expo-clipboard";
import { showToast } from "../../../src/toastBus";
import { useLocalSearchParams, useRouter } from "expo-router";
import { goBack } from "../../../src/utils/goBack";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { TText } from "../../../src/components/TText";
import { api } from "../../../src/api";
import { useAuth, useDraft } from "../../../src/store"; // useDraft pour "Répéter ce transfert" (Lot 2.5)
import { colors, spacing, radii } from "../../../src/theme";
import { useThemedColors } from "../../../src/themeContext";
import { txLabel, modeLabel, fmtRate, fmtRateStrongToWeak } from "../../../src/txLabels";
import { currencyLabel } from "../../../src/utils/money";

const INCOMING_TYPES = ["recharge", "recharge_qr", "recharge_card", "recharge_momo", "recharge_paypal", "p2p_in", "transfer_release", "refund"];

function fmtDate(iso?: string) {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    return d.toLocaleDateString(localeTag(), { day: "numeric", month: "long", year: "numeric" }) +
      " à " + d.toLocaleTimeString(localeTag(), { hour: "2-digit", minute: "2-digit" });
  } catch { return iso; }
}

// Maquette : « Date » et « Heure » en lignes séparées
function fmtDay(iso?: string) {
  if (!iso) return "—";
  try { return new Date(iso).toLocaleDateString(localeTag(), { day: "numeric", month: "short", year: "numeric" }); }
  catch { return iso; }
}
function fmtTime(iso?: string) {
  if (!iso) return "—";
  try { return new Date(iso).toLocaleTimeString(localeTag(), { hour: "2-digit", minute: "2-digit" }); }
  catch { return "—"; }
}

export default function WalletOperationDetail() {
  useLocale((st: any) => st.locale);
  const insets = useSafeAreaInsets();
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
        // Endpoint dédié /wallet/transactions/{id} — avant on chargeait les
        // 50 dernières opérations puis on cherchait l'ID dedans : toute
        // opération plus ancienne affichait « introuvable » à tort.
        const { data } = await api.get(`/wallet/transactions/${id}`, { __silent: true } as any);
        setTx(data);
        // Le détail embarque déjà le transfert rattaché (tx.transfer) —
        // sinon repli sur l'ancien champ de jointure.
        if (data.transfer) { setTransfer(data.transfer); }
        else {
          const linkedId = data.transfer_id || data.ref_transfer_id;
          if (linkedId) {
            try { const r = await api.get(`/transfers/${linkedId}`, { __silent: true } as any); setTransfer(r.data); } catch {}
          }
        }
      } catch (e: any) {
        setErr(e?.response?.data?.detail || "Opération introuvable ou indisponible");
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
    const events: Array<{ label: string; sub?: string; date?: string; done: boolean }> = [];
    const ccy = tx.currency || transfer?.send_currency || "EUR";
    const ccyName = ccy === "EUR" ? t("tpl.euros") : ccy;
    const isBank = String(transfer?.delivery_mode || "").toLowerCase() === "bank";
    if (transfer) {
      events.push({ label: t("objUi.youCreatedTransfer"), date: transfer.created_at, done: true });
      events.push({ label: t("tpl.fundsDebitedIn", { ccy: ccyName }), date: transfer.confirmed_at || transfer.created_at, done: true });
      if (transfer.status === "EXPIRED" || transfer.refunded) {
        events.push({ label: t("objUi.noAgentExpired"), date: transfer.expired_at || transfer.refunded_at, done: true });
        events.push({ label: t("objUi.amountRefunded"), date: transfer.refunded_at || tx.created_at, done: !!transfer.refunded || tx.type === "refund" });
      } else {
        const isCash = String(transfer?.delivery_mode || "").toLowerCase() === "cash";
        if (isCash) {
          events.push({ label: t("objUi.withdrawCodeSent"), date: transfer.code_generated_at || transfer.agent_assigned_at, done: !!transfer.agent_id });
        } else if (!isBank) {
          events.push({ label: t("objUi.agentSelectedDelivery"), date: transfer.agent_assigned_at, done: !!transfer.agent_id });
        }
        if (isBank) {
          // Maquette TxVirementMaj : étape intermédiaire virement —
          // « Les fonds en euros ont été envoyés » avant l'envoi à la banque.
          events.push({
            label: t("tpl.fundsSentIn", { ccy: ccyName }),
            date: transfer.agent_assigned_at || transfer.confirmed_at,
            done: transfer.status === "COMPLETED" || !!transfer.agent_id,
          });
        }
        events.push({
          // Maquette : « Fonds envoyés en euros » (virement : banque)
          label: isBank ? t("tpl.transferSentToBank")
            : String(transfer?.delivery_mode || "").toLowerCase() === "cash"
              ? t("tpl.transferAvailableFor", { name: transfer?.beneficiary?.full_name || t("tpl.theBeneficiary") })
              : t("tpl.fundsSentIn", { ccy: ccyName }),
          date: transfer.delivered_at || transfer.agent_assigned_at,
          done: transfer.status === "COMPLETED" || !!transfer.agent_id,
        });
        events.push({
          // Maquette : « Votre transfert est terminé » + sous-titre
          // « Au bénéficiaire : {nom} »
          label: isBank ? t("tpl.fundsReceivedByBank") : t("tpl.yourTransferDone"),
          sub: transfer?.beneficiary?.full_name ? t("tpl.toBeneficiary", { name: transfer.beneficiary.full_name }) : undefined,
          date: transfer.completed_at || transfer.delivered_at,
          done: transfer.status === "COMPLETED",
        });
      }
    } else if (isWithdraw) {
      // Maquette « Étapes d'exécution » — parcours retrait espèces/virement :
      // demande → débit → code généré & envoyé → code validé par l'agent.
      const st = String(tx.status || "COMPLETED").toUpperCase();
      const done = !["FAILED", "PENDING"].includes(st);
      const wAgency = tx.agent_snapshot?.agency_name || tx.agent_snapshot?.agency || tx.agency_name || "PayBid";
      events.push({ label: t("objUi.withdrawInitiated"), sub: t("tpl.mobileAppSub"), date: tx.created_at, done: true });
      events.push({ label: t("objUi.fundsReserved"), sub: t("tpl.escrowSub"), date: tx.created_at, done: true });
      events.push({ label: t("objUi.withdrawCodeGenerated"), sub: t("tpl.validatedForAgency", { agency: wAgency }), date: tx.code_generated_at || tx.created_at, done: !!(tx.withdrawal_code || done) });
      events.push({ label: t("objUi.cashHandedByAgent"), sub: `${t("tpl.guichetSub", { agency: wAgency })} • ${Math.abs(Number(tx.amount || 0)).toLocaleString(localeTag())} ${currencyLabel(ccy)}`, date: tx.completed_at || tx.paid_at, done });
    } else if (isRecharge) {
      // Maquette « Calendrier de l'opération » — parcours recharge :
      // demande → paiement validé (3D Secure / opérateur) → fonds reçus → validée.
      const st = String(tx.status || "COMPLETED").toUpperCase();
      const done = !["FAILED", "PENDING"].includes(st);
      const ty = String(tx.type || "").toLowerCase();
      const payStep = ty.includes("card") ? t("tpl.cardPaymentValidated")
        : ty.includes("momo") ? t("tpl.momoPaymentValidated")
        : ty.includes("paypal") ? t("tpl.paypalPaymentValidated")
        : t("tpl.paymentCollectedByAgent");
      events.push({ label: t("objUi.cashinInitiated"), date: tx.created_at, done: true });
      events.push({ label: payStep, date: tx.paid_at || tx.created_at, done });
      events.push({ label: t("tpl.fundsReceivedIn", { ccy: ccyName }), date: tx.created_at, done });
      events.push({ label: t("tpl.walletCredited", { amount: `+${Math.abs(amount).toFixed(2)} ${currencyLabel(ccy)}` }), date: tx.created_at, done });
    } else {
      events.push({ label: t("objUi.youCreatedSend"), date: tx.created_at, done: true });
      // La tx wallet existe ⇒ l'argent est déjà crédité/débité. On ne marque
      // "non validée" que pour les statuts explicitement non finaux — un
      // status absent/null ne doit plus laisser l'étape décochée.
      const st = String(tx.status || "COMPLETED").toUpperCase();
      events.push({ label: t("tpl.fundsDebitedIn", { ccy: ccyName }), date: tx.created_at, done: !["FAILED", "PENDING"].includes(st) });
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

  // Maquette : lien de suivi public partagé au bénéficiaire
  // Pas de page publique de suivi (/suivi n'existe pas) — on partage la
  // référence réelle du transfert, la seule info vérifiable.
  const transferRef = (transfer?.reference || tx?.reference || (transfer?.id || tx?.id || "").replace(/-/g, "").slice(0, 10).toUpperCase());
  const trackUrl = t("tpl.refShort", { ref: transferRef });

  const shareWithBen = async () => {
    if (!tx) return;
    const montant = `${Math.abs(amount).toFixed(2)} ${txCcy}`;
    const dateOp = fmtDate(tx.created_at);
    let txt: string;
    if (isIncoming) {
      // Réception : preuve de bonne réception — logique « share receipt »
      // des apps existantes (on confirme à l'expéditeur, on ne prétend pas envoyer).
      txt = t("tpl.confirmReception", { amount: montant, ref: transferRef, date: dateOp });
    } else if (transfer) {
      txt = t("tpl.sentNotice", { name: counterpart, amount: montant, ref: transferRef });
    } else {
      const typeOp = isWithdraw ? t("tpl.typeWithdrawal") : isRecharge ? t("tpl.typeRecharge") : t("tpl.typeOperation");
      txt = t("tpl.receiptBody", { type: typeOp, amount: montant, ref: transferRef, date: dateOp });
    }
    try {
      if (Platform.OS === "web" && (navigator as any).share) {
        await (navigator as any).share({ title: "Transfert SENDBID", text: txt });
      } else if (Platform.OS !== "web") {
        await Share.share({ message: txt, title: "Transfert SENDBID" });
      } else if (typeof window !== "undefined") {
        // Web sans API share : copie dans le presse-papiers + toast,
        // jamais de popup navigateur.
        await Clipboard.setStringAsync(txt);
        showToast(t("opDetail.msgCopied"), "success");
      }
      setShareSheet(false);
    } catch {}
  };

  const copyTrackLink = async () => {
    try {
      await Clipboard.setStringAsync(transferRef);
      showToast(t("opDetail.refCopied"), "success");
    } catch {
      showToast("Copie impossible", "error");
    }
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

  // Maquette réception espèces : badge ambre « À retirer » tant que le
  // bénéficiaire n'a pas retiré les fonds (au lieu de « En cours »).
  const pendingPickup = !!(transfer && isIncoming && transfer.delivery_mode === "cash"
    && transfer.status !== "COMPLETED" && transfer.status !== "EXPIRED" && !transfer.refunded);
  const statusBadge = pendingPickup
    ? { text: t("tpl.toWithdraw"), bg: colors.overlays.pendingSoft, fg: colors.status.pending }
    : { text: (transfer?.status === "COMPLETED" || tx?.status === "COMPLETED" || !transfer ? t("tpl.completed") : "En cours"),
        bg: colors.overlays.successSoft, fg: colors.status.success };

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
              {isWithdraw ? "RETRAIT" : isRecharge ? t("tpl.rechargeSuccess") : isIncoming ? "REÇU" : t("tpl.sentUpper")}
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
                  ? ((tx?.type || "").includes("bank") ? "Retrait virement" : t("tpl.cashWithdrawalLabel"))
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
          {(["updates", "info"] as const).map((k) => (
            <TouchableOpacity
              key={k}
              testID={`tab-${k}`}
              onPress={() => setTab(k)}
              style={[styles.tab, tab === k && styles.tabActive]}
            >
              <TText variant="caption" weight="extraBold" color={tab === k ? colors.primary.base : themed.neutrals.textSecondary}>
                {k === "updates" ? t("tpl.update") : t("tpl.informations")}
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
                    ? t("tpl.totalTimeMin", { min: withdrawElapsedMin })
                    : t("tpl.stepsDone", { done: timeline.filter((e) => e.done).length, total: timeline.length })}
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
                  {/* Maquette : label puis date en petit juste en dessous */}
                  <View style={styles.timelineContent}>
                    <TText variant="caption" weight="semiBold" color={colors.neutrals.textPrimary}>
                      {e.label}
                    </TText>
                    {e.sub ? (
                      <TText variant="label" color={colors.neutrals.textSecondary} style={{ marginTop: 2 }}>
                        {e.sub}
                      </TText>
                    ) : null}
                    <TText variant="label" color={colors.neutrals.textSecondary} style={{ marginTop: 2 }}>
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
                  <TText variant="label" weight="extraBold" color={colors.status.info}>{t("opDetail.securityCheck")}</TText>
                  <TText variant="label" color={colors.neutrals.textSecondary} style={{ marginTop: 2 }}>
                    Présentation de la pièce d'identité confirmée.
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
                    {fmtRateStrongToWeak(transfer.fx_rate, txCcy, transfer.destination_currency || "")} — taux figé à la création du transfert.
                  </TText>
                </View>
              </View>
            ) : null}

            {/* === Actions sous la timeline (maquette) : Répéter cet envoi,
                Partager avec le bénéficiaire, Besoin d'aide === */}
            {transfer ? (
              <TouchableOpacity onPress={repeatTransfer} style={styles.actionRow}>
                <Ionicons name="refresh-circle" size={20} color={colors.accent.dark} />
                <TText variant="body" weight="extraBold" color={colors.status.success} style={{ marginLeft: 10 }}>Repasser cet envoi</TText>
              </TouchableOpacity>
            ) : null}
            {!isIncoming ? (
              <TouchableOpacity onPress={() => setShareSheet(true)} style={styles.linkRow}>
                <Ionicons name="share-social-outline" size={16} color={colors.accent.dark} />
                <TText variant="caption" weight="extraBold" color={colors.accent.dark} style={{ marginLeft: 6 }}>{t("opDetail.shareWithBen")}</TText>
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
              <View style={[styles.progressBadge, { backgroundColor: statusBadge.bg }]}>
                <TText variant="label" weight="bold" color={statusBadge.fg}>
                  {statusBadge.text}
                </TText>
              </View>
            </View>
            {/* Maquette réception : sous le montant reçu, la contrepartie
                en devise de destination (« + 98 390,50 F CFA ») */}
            <KV label={isIncoming ? t("tpl.youReceived") : "Vous avez envoyé"} value={`${isIncoming ? "" : "− "}${Math.abs(amount).toFixed(2)} ${txCcy}`} bold
              sub={isIncoming && transfer?.receive_amount ? `+ ${Number(transfer.receive_amount).toLocaleString(localeTag(), { minimumFractionDigits: 2 })} ${transfer.destination_currency || ""}` : undefined} />
            {transfer ? (
              transfer.status === "EXPIRED" || transfer.refunded ? (
                <>
                  <KV label={t("opDetail.refundedAmount")} value={`${Math.abs(amount).toFixed(2)} ${txCcy}`} bold />
                  <KV label="Raison" value="Aucun agent disponible — enchère expirée" />
                  <KV label="Transfert d'origine" value={transfer.id.slice(0, 8).toUpperCase()} pill />
                  <KV label="Destination" value={countryName(transfer.destination_country) || "—"} />
                  <KV label={t("opDetail.intendedBen")} value={transfer.beneficiary?.full_name || "—"} />
                  <KV label={t("opDetail.refundedOn")} value={fmtDate(transfer.refunded_at || tx.created_at)} />
                  <KV label="Statut" value={t("tpl.completed")} />
                </>
              ) : (
              <>
                {/* Libellés maquette : Mode de remise, Opérateur, N° de
                    téléphone, Motif de l'opération, Origine des fonds,
                    Taux, Bénéficiaire reçoit, Code de retrait */}
                {!isIncoming ? (
                  <>
                    <KV label={t("opDetail.benReceives")} value={`${Number(transfer.receive_amount || 0).toLocaleString(localeTag(), { minimumFractionDigits: 2 })} ${transfer.destination_currency || ""}`} bold />
                    {transfer.fx_rate ? (
                      <KV label="Taux" value={fmtRateStrongToWeak(transfer.fx_rate, txCcy, transfer.destination_currency || "")} />
                    ) : null}
                    <KV label="Frais" value={`${Number(transfer.fee_amount || 0).toFixed(2)} ${txCcy}`} />
                  </>
                ) : null}
                <KV label={t("opDetail.deliveryMode")} value={modeLabel(transfer.delivery_mode)} />
                {/* Maquette réception espèces : « Agence ou agent de dépôt »
                    (« Partenaire PayBid » + agence en sous-ligne) */}
                {isIncoming && transfer.delivery_mode === "cash" && (transfer.agent_snapshot || transfer.agent_id) ? (
                  <KV label={t("opDetail.withdrawAgency")}
                    value={transfer.agent_snapshot?.full_name || "Partenaire PayBid"}
                    sub={transfer.agent_snapshot?.agency_name || transfer.agent_snapshot?.agency || transfer.agent_snapshot?.city} />
                ) : null}
                {(transfer.delivery_details?.momo_operator || transfer.beneficiary?.momo_operator) ? (
                  <KV label={t("opDetail.operatorLbl")} value={transfer.delivery_details?.momo_operator || transfer.beneficiary?.momo_operator} />
                ) : null}
                {(transfer.delivery_details?.phone || transfer.beneficiary?.phone) ? (
                  <KV label={t("opDetail.phoneNumberLbl")} value={transfer.delivery_details?.phone || transfer.beneficiary?.phone} />
                ) : null}
                {transfer.purpose ? <KV label={t("opDetail.transferPurpose")} value={transfer.purpose} /> : null}
                {transfer.source_of_funds ? <KV label={t("clean.sourceOfFunds")} value={countryName(transfer.source_of_funds) || transfer.source_of_funds} /> : null}
                {transfer.withdrawal_code ? <KV label={t("opDetail.withdrawalCode")} value={transfer.withdrawal_code} pill /> : null}
                <KV label={t("opDetail.transferNo")} value={`#${(transfer.reference || `SBD${transfer.id.slice(0, 8)}`).toUpperCase()}`} pill />
                {!isIncoming ? <KV label={t("opDetail.transactionNo")} value={tx.id.slice(0, 12).toUpperCase()} pill /> : null}
                {/* Maquette : « Date » et « Heure » en lignes séparées */}
                <KV label="Date" value={fmtDay(transfer.created_at)} />
                <KV label="Heure" value={fmtTime(transfer.created_at)} />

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
                      <KV label="IBAN" value={(() => {
                        const raw = String(transfer.beneficiary?.iban || transfer.delivery_details?.bank_account || "").replace(/\s/g, "");
                        return raw.length > 8 ? `${raw.slice(0, 4)} **** ${raw.slice(-4)}` : raw;
                      })()} pill />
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
                <KV label={t("opDetail.withdrawnAmount")} value={`${Math.abs(amount).toFixed(2)} ${txCcy}`} bold />
                <KV label={t("opDetail.serviceFee")} value={`${Number(tx.fee ?? tx.meta?.fee ?? 0).toFixed(2)} ${txCcy}`} />
                <KV label={t("opDetail.totalDebited")} value={`${(Math.abs(amount) + Number(tx.fee ?? tx.meta?.fee ?? 0)).toFixed(2)} ${txCcy}`} bold />
                <TText variant="caption" weight="extraBold" color={themed.neutrals.textSecondary} style={{ marginTop: spacing.lg, marginBottom: 6, letterSpacing: 0.4 }}>
                  OPÉRATION &amp; POINT DE SERVICE
                </TText>
                {(tx.agent_snapshot?.agency_name || tx.agent_snapshot?.agency || tx.agency_name || counterpart) ? <KV label={t("opDetail.withdrawPoint")} value={tx.agent_snapshot?.agency_name || tx.agent_snapshot?.agency || tx.agency_name || counterpart} sub="Partenaire PayBid" /> : null}
                <KV label={t("opDetail.counterRef")} value={tx.reference || tx.id.slice(0, 8).toUpperCase()} pill />
                <KV label={t("opDetail.transactionNo")} value={tx.id.slice(0, 12).toUpperCase()} pill />
                <KV label={t("opDetail.dateTime")} value={fmtDate(tx.created_at)} />
                <KV label="Statut" value={(() => { const st = String(tx.status || "COMPLETED").toUpperCase(); return st === "COMPLETED" ? "Remis au client" : st === "FAILED" ? t("tpl.failedRefunded") : "En cours"; })()} />
              </>
            ) : isRecharge ? (
              <>
                {/* Recharge — maquette : Montant rechargé, Provenance,
                    Moyen utilisé, Référence, N° de l'opération, Date */}
                <KV label={t("opDetail.rechargedAmount")} value={`${Math.abs(amount).toFixed(2)} ${txCcy}`} bold />
                {Number(tx.fee ?? tx.meta?.fee ?? 0) > 0 ? (
                  <KV label="Frais" value={`${Number(tx.fee ?? tx.meta?.fee ?? 0).toFixed(2)} ${txCcy}`} />
                ) : null}
                {counterpart && counterpart !== "SENDBID" ? <KV label="Provenance" value={counterpart} /> : null}
                {(tx.payment_method?.label || tx.method_label) ? (
                  <KV label={t("opDetail.methodUsed")} value={tx.payment_method?.label || tx.method_label} pill />
                ) : null}
                <KV label={t("opDetail.referenceLbl")} value={tx.reference || tx.id.slice(0, 8).toUpperCase()} pill />
                <KV label={t("opDetail.operationNo")} value={tx.id.slice(0, 12).toUpperCase()} pill />
                <KV label={t("opDetail.operationDate")} value={fmtDate(tx.created_at)} />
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
                <KV label={isIncoming ? t("tpl.senderCap") : "Destinataire"} value={counterpart} />
                <KV label={isIncoming ? "Montant reçu" : "Montant envoyé"} value={`${Math.abs(amount).toFixed(2)} ${txCcy}`} bold />
                {isIncoming ? <KV label="Frais" value={`0.00 ${txCcy}`} /> : null}
                {tx?.note ? <KV label={t("opDetail.operationPurpose")} value={tx.note} /> : null}
                {tx?.counterpart_currency && tx?.counterpart_currency !== tx?.currency && tx?.counterpart_amount ? (
                  <KV label={t("opDetail.counterpartReceived")} value={`${Number(tx.counterpart_amount).toFixed(2)} ${tx.counterpart_currency}`} />
                ) : null}
                <KV label={t("opDetail.referenceLbl")} value={tx.reference || tx.id.slice(0, 8).toUpperCase()} pill />
                <KV label={t("opDetail.operationNo")} value={tx.id.slice(0, 12).toUpperCase()} pill />
                <KV label={isIncoming ? t("tpl.receivedOn") : "Date"} value={fmtDate(tx.created_at)} />
              </>
            )}

            {/* === Actions bas de page (maquettes) : CTA vert « Partager le
                reçu » + lien « Besoin d'aide ? » === */}
            {!isIncoming ? (
              <TouchableOpacity
                testID="share-receipt"
                onPress={() => { if (transfer) setShareSheet(true); else shareWithBen(); }}
                style={styles.shareCta}
              >
                <Ionicons name="share-social-outline" size={18} color="white" />
                <TText variant="body" weight="extraBold" color="white" style={{ marginLeft: 8 }}>{t("opDetail.shareReceipt")}</TText>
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
            <TouchableOpacity onPress={() => router.push("/support" as any)} style={styles.linkRow}>
              <Ionicons name="help-buoy-outline" size={16} color={colors.accent.dark} />
              <TText variant="caption" weight="extraBold" color={colors.accent.dark} style={{ marginLeft: 6 }}>Besoin d&apos;aide ?</TText>
            </TouchableOpacity>
          </View>
        ) : null}
      </ScrollView>

      {/* Bottom-sheet maquette — « Aidez {bénéficiaire} à suivre son
          virement » : lien de suivi en pill + « Copier le lien » +
          « Options de partage » */}
      <Modal visible={shareSheet} transparent animationType="slide" onRequestClose={() => setShareSheet(false)}>
        <TouchableOpacity style={styles.sheetOverlay} activeOpacity={1} onPress={() => setShareSheet(false)} />
        <View style={[styles.sheet, { paddingBottom: spacing.lg + insets.bottom }]}>
          <View style={styles.sheetHandle} />
          <TouchableOpacity onPress={() => setShareSheet(false)} style={styles.sheetClose}>
            <Ionicons name="close" size={20} color={themed.neutrals.textSecondary} />
          </TouchableOpacity>
          <TText variant="subtitle" weight="extraBold" style={{ marginTop: 4 }}>
            Aidez {counterpart} à suivre son virement !
          </TText>
          <TText variant="caption" color={themed.neutrals.textSecondary} style={{ marginTop: 8, lineHeight: 19 }}>
            Offrez à {counterpart} un peu de tranquillité d&apos;esprit : partagez-lui le lien ci-dessous pour lui permettre de suivre son virement en toute sécurité.
          </TText>
          <View style={styles.sheetLink}>
            <Ionicons name="receipt-outline" size={16} color={themed.neutrals.textSecondary} />
            <TText variant="caption" weight="semiBold" color={themed.neutrals.textSecondary} style={{ marginLeft: 8, flex: 1 }} numberOfLines={1}>
              {trackUrl}
            </TText>
          </View>
          <View style={styles.sheetBtnRow}>
            <TouchableOpacity onPress={copyTrackLink} style={styles.sheetBtnOutline} testID="copy-track-link">
              <Ionicons name="copy-outline" size={16} color={colors.neutrals.textPrimary} />
              <TText variant="caption" weight="extraBold" color={colors.neutrals.textPrimary} style={{ marginLeft: 6 }}>{t("opDetail.copyLink")}</TText>
            </TouchableOpacity>
            <TouchableOpacity onPress={shareWithBen} style={styles.sheetBtnGreen} testID="share-ben">
              <TText variant="caption" weight="extraBold" color="white">{t("opDetail.shareOptions")}</TText>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function KV({ label, value, sub, bold, pill }: { label: string; value: string; sub?: string; bold?: boolean; pill?: boolean }) {
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  return (
    <View style={styles.kv}>
      <TText variant="caption" color={colors.neutrals.textSecondary} style={{ flex: 1 }}>{label}</TText>
      {/* Maquettes : les références/numéros sont surlignés dans une pill
          verte claire ; `sub` = ligne secondaire sous la valeur
          (« Agence Douala Akwa », « + 98 390,50 F CFA ») */}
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
        {sub ? (
          <TText variant="label" color={colors.neutrals.textSecondary} style={{ textAlign: "right", marginTop: 2 }}>
            {sub}
          </TText>
        ) : null}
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
    paddingVertical: 8,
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

  // CTA vert « Partager le reçu » — petite pilule centrée (maquettes),
  // pas pleine largeur.
  shareCta: { flexDirection: "row", alignItems: "center", justifyContent: "center", alignSelf: "center", backgroundColor: c.status.success, borderRadius: radii.full, paddingVertical: 12, paddingHorizontal: spacing.xl, marginTop: spacing.lg },

  // Bouton vert allégé/éclairci pour "Répéter ce transfert"
  actionRow: { flexDirection: "row", alignItems: "center", padding: spacing.md, marginTop: spacing.md, backgroundColor: c.overlays.successSoft, borderRadius: radii.xl, borderWidth: 1, borderColor: c.overlays.successSoft },

  // Lien simple (pas de fond) pour "Noter l'appli" et "Partager"
  linkRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 12, marginTop: 8 },

  pdfBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", alignSelf: "center", paddingVertical: 12, paddingHorizontal: spacing.xl, marginTop: spacing.md, borderRadius: radii.full, borderWidth: 1.5, borderStyle: "dashed", borderColor: c.primary.base + "55", backgroundColor: c.neutrals.surface },

  // Bouton « Échanger la devise » — mène à la modale Convertir du portefeuille
  exchangeBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", alignSelf: "center", paddingVertical: 12, paddingHorizontal: spacing.xl, marginTop: spacing.md, borderRadius: radii.full, borderWidth: 1.5, borderColor: c.primary.base, backgroundColor: c.overlays.primarySoft },

  // Bottom-sheet « Partager le suivi avec le bénéficiaire »
  sheetOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { backgroundColor: c.neutrals.surface, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg, paddingBottom: spacing.xxl, marginTop: -spacing.lg },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: c.neutrals.border, alignSelf: "center", marginBottom: spacing.md },
  sheetClose: { position: "absolute", top: 14, right: 16, width: 32, height: 32, borderRadius: 16, backgroundColor: c.neutrals.background, alignItems: "center", justifyContent: "center" },
  // Pill grise affichant le lien de suivi (maquette bottom-sheet)
  sheetLink: { flexDirection: "row", alignItems: "center", backgroundColor: c.neutrals.background, borderRadius: radii.lg, paddingHorizontal: spacing.md, paddingVertical: 12, marginTop: spacing.md },
  sheetBtnRow: { flexDirection: "row", gap: 10, marginTop: spacing.md },
  sheetBtnOutline: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: c.neutrals.border, borderRadius: radii.full, paddingVertical: 12 },
  sheetBtnGreen: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", backgroundColor: c.status.success, borderRadius: radii.full, paddingVertical: 12 },
});
