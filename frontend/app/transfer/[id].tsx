import React, { useEffect, useMemo, useState } from "react";
import { countryName } from "../../src/utils/countryNames";
import { confirmAction } from "../../src/confirm";
import { showToast } from "../../src/toastBus";
import { t, useLocale, localeTag } from "../../src/i18n";
import { View, StyleSheet, TouchableOpacity, Linking, Platform, ScrollView, Share, Modal, TextInput } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { goBack } from "../../src/utils/goBack";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import QRCode from "react-native-qrcode-svg";
import { SafeAreaView } from "react-native-safe-area-context";
import { AgentLevelBadge } from "../../src/components/AgentLevelBadge";
import { TText } from "../../src/components/TText";
import { Button } from "../../src/components/Button";
import { VerticalProgress, type ProgressStep } from "../../src/components/VerticalProgress";
import { api, BASE } from "../../src/api";
import { useAuth } from "../../src/store";
import { colors, spacing, radii } from "../../src/theme";
import { fmtAmount, fmtRateStrongToWeak } from "../../src/txLabels";
import { useThemedColors } from "../../src/themeContext";
import { ccy } from "../../src/utils/money";
import { RateAgent } from "../../src/components/RateAgent";
/**
 * Détail Transfert v6.4 — Timelines conditionnelles selon delivery_mode
 *  - CASH (Espèces) : 1) Créé 2) Fonds payés 3) Agent sélectionné 4) Retiré — libellés par viewer (expéditeur/bénéficiaire)
 *  - BANK (Virement) : 1) Créé 2) Fonds débités 3) Virement bancaire en cours 4) Argent remis à la banque
 *  - MOMO (Mobile) : 1) Créé 2) Fonds débités 3) Portefeuille mobile en cours 4) Argent déposé sur le portefeuille mobile
 */

type Mode = "cash" | "bank" | "momo";

const ORDER_FULL = ["DRAFT", "PENDING_PAYMENT", "BIDDING", "AGENT_ASSIGNED", "NOTIFIED", "PROCESSING", "COMPLETED"];

function s(idx: number, cur: number, status: string): ProgressStep["state"] {
  if (["FAILED", "EXPIRED", "CANCELLED_USER", "CANCELED"].includes(status)) return idx <= cur ? "failed" : "pending";
  if (idx < cur) return "completed";
  if (idx === cur) return "active";
  return "pending";
}

function fmt(iso?: string) {
  return iso ? new Date(iso).toLocaleString(localeTag()) : undefined;
}

/** Même helper que la vue agent PAYBID : ouvre tel / whatsapp vers un numéro. */
const openExternal = async (kind: "phone" | "whatsapp", target?: string) => {
  if (!target) { showToast(t("txTrack.agentPhoneUnavailable"), "error"); return; }
  let url = "";
  if (kind === "phone") url = `tel:${target}`;
  else {
    const clean = target.replace(/[^\d+]/g, "");
    url = Platform.OS === "web"
      ? `https://wa.me/${clean.replace("+", "")}`
      : `whatsapp://send?phone=${clean.replace("+", "")}`;
  }
  try {
    const ok = await Linking.canOpenURL(url);
    if (ok) await Linking.openURL(url);
    else if (kind === "whatsapp") await Linking.openURL(`https://wa.me/${target.replace(/[^\d]/g, "")}`);
    else showToast("Impossible d'ouvrir ce lien", "error");
  } catch {
    showToast("Impossible d'ouvrir cette action", "error");
  }
};

/**
 * v7 — Résolveur de timestamp robuste.
 * Le backend n'expose pas tous les champs (`paid_at`, `notified_at`…) et utilise
 * `agent_assigned_at` au lieu de `assigned_at`. Cette fonction prend une liste de
 * clefs candidates dans l'ordre de préférence et renvoie la première date valide.
 * Si AUCUNE clef n'est trouvée et que `fallbackToCreated` est vrai (par défaut),
 * on retombe sur `created_at` pour TOUJOURS afficher une date sous chaque étape complétée/active.
 */
function pickTs(tx: any, keys: string[], opts?: { fallbackToCreated?: boolean }): string | undefined {
  const fallback = opts?.fallbackToCreated !== false;
  for (const k of keys) {
    const v = tx?.[k];
    if (v) return fmt(v);
  }
  return fallback ? fmt(tx?.created_at) : undefined;
}

// Cas 1 — Espèces standard (4 étapes) — libellés adaptés au viewer
// (expéditeur ou bénéficiaire) selon la demande produit.
function buildCashStandard(tx: any, v: "sender" | "beneficiary" = "sender"): ProgressStep[] {
  const status = tx.status as string;
  let cur = 0;
  if (status === "PENDING_PAYMENT") cur = 1;
  else if (["BIDDING", "AGENT_ASSIGNED"].includes(status)) cur = 2;
  // READY_FOR_PICKUP (agent a démarré) + PARTIALLY_PAID (versement partiel)
  // appartiennent à l'étape remise — avant ils retombaient sur cur=0 et la
  // timeline régressait visuellement à « Transfert créé ».
  else if (["PROCESSING", "NOTIFIED", "READY_FOR_PICKUP", "PARTIALLY_PAID", "ABSORBED", "AWAITING_ADJUSTMENT"].includes(status)) cur = 3;
  else if (status === "COMPLETED") cur = 4;
  else if (["FAILED", "EXPIRED", "CANCELLED_USER", "CANCELED"].includes(status)) cur = -1;

  const ref = (tx.reference || tx.id || "").slice(-8).toUpperCase();
  const agentId = tx.agent_snapshot?.profile_id || "—";
  const agentLoc = `${tx.agent_snapshot?.city || "—"}${tx.agent_snapshot?.country ? ", " + tx.agent_snapshot.country : ""}`;
  const benName = tx.beneficiary?.full_name || "—";

  // Helper : ne retourner un timestamp QUE pour les étapes complétées ou actives
  const ts = (idx: number, keys: string[]) => {
    const st = s(idx, cur, status);
    if (st === "pending") return undefined;
    return pickTs(tx, keys);
  };

  return [
    { key: "init", label: "Transfert créé", description: `Référence ${ref}`, state: s(0, cur, status), timestamp: fmt(tx.created_at) },
    v === "beneficiary"
      ? { key: "pay", label: "Fonds envoyés", description: "L'expéditeur a payé le transfert", state: s(1, cur, status), timestamp: ts(1, ["paid_at", "processing_at", "agent_assigned_at", "assigned_at", "completed_at"]) }
      : { key: "pay", label: "Fonds reçus", description: "Le montant a été débité de votre compte", state: s(1, cur, status), timestamp: ts(1, ["paid_at", "processing_at", "agent_assigned_at", "assigned_at", "completed_at"]) },
    { key: "agent", label: "Transfert confié à un agent", description: cur >= 2 ? `${agentId}\n${agentLoc} a accepté ${v === "beneficiary" ? "de vous remettre l'argent" : "le transfert"}` : "En attente de la sélection d'un agent", state: s(2, cur, status), timestamp: ts(2, ["agent_assigned_at", "assigned_at", "processing_at", "completed_at"]) },
    v === "beneficiary"
      ? { key: "done", label: "Vous avez retiré l'argent", description: cur >= 4 ? "Retrait confirmé auprès de l'agent" : "En attente de votre retrait auprès de l'agent", state: s(3, cur, status), timestamp: ts(3, ["completed_at", "processing_at"]) }
      : { key: "done", label: "Fonds retirés par le bénéficiaire", description: cur >= 4 ? `Argent récupéré par ${benName}` : "En attente du retrait par le bénéficiaire", state: s(3, cur, status), timestamp: ts(3, ["completed_at", "processing_at"]) },
  ];
}

// Cas 3 — Virement bancaire (3 étapes)
function buildBank(tx: any, v: "sender" | "beneficiary" = "sender"): ProgressStep[] {
  const status = tx.status as string;
  let cur = 0;
  if (status === "PENDING_PAYMENT") cur = 1;
  else if (["BIDDING", "AGENT_ASSIGNED", "NOTIFIED", "PROCESSING", "READY_FOR_PICKUP", "PARTIALLY_PAID", "COMPLETED", "ABSORBED", "AWAITING_ADJUSTMENT"].includes(status)) cur = 2;
  else if (["FAILED", "EXPIRED", "CANCELLED_USER", "CANCELED"].includes(status)) cur = -1;

  const ref = (tx.reference || tx.id || "").slice(-8).toUpperCase();
  const ts = (idx: number, keys: string[]) => {
    const st = s(idx, cur, status);
    if (st === "pending") return undefined;
    return pickTs(tx, keys);
  };
  return [
    { key: "init", label: "Transfert créé", description: `Référence ${ref}`, state: s(0, cur, status), timestamp: fmt(tx.created_at) },
    v === "beneficiary"
      ? { key: "pay", label: "Fonds envoyés", description: "L'expéditeur a payé le transfert", state: s(1, cur, status), timestamp: ts(1, ["paid_at", "processing_at", "agent_assigned_at", "assigned_at", "completed_at"]) }
      : { key: "pay", label: "Fonds reçus", description: "Le montant a été débité de votre compte", state: s(1, cur, status), timestamp: ts(1, ["paid_at", "processing_at", "agent_assigned_at", "assigned_at", "completed_at"]) },
    { key: "sent", label: v === "beneficiary" ? "Envoyé sur votre compte" : "Envoyé à la banque du bénéficiaire", description: "Un délai supplémentaire peut être nécessaire pour créditer le compte du bénéficiaire.", state: s(2, cur, status), timestamp: ts(2, ["completed_at", "processing_at", "agent_assigned_at", "assigned_at"]) },
  ];
}

// Cas 4 — Portefeuille mobile (3 étapes)
function buildMomo(tx: any, v: "sender" | "beneficiary" = "sender"): ProgressStep[] {
  const status = tx.status as string;
  let cur = 0;
  if (status === "PENDING_PAYMENT") cur = 1;
  else if (["BIDDING", "AGENT_ASSIGNED", "NOTIFIED", "PROCESSING", "READY_FOR_PICKUP", "PARTIALLY_PAID", "COMPLETED", "ABSORBED", "AWAITING_ADJUSTMENT"].includes(status)) cur = 2;
  else if (["FAILED", "EXPIRED", "CANCELLED_USER", "CANCELED"].includes(status)) cur = -1;

  const ref = (tx.reference || tx.id || "").slice(-8).toUpperCase();
  const ts = (idx: number, keys: string[]) => {
    const st = s(idx, cur, status);
    if (st === "pending") return undefined;
    return pickTs(tx, keys);
  };
  return [
    { key: "init", label: "Transfert créé", description: `Référence ${ref}`, state: s(0, cur, status), timestamp: fmt(tx.created_at) },
    v === "beneficiary"
      ? { key: "pay", label: "Fonds envoyés", description: "L'expéditeur a payé le transfert", state: s(1, cur, status), timestamp: ts(1, ["paid_at", "processing_at", "agent_assigned_at", "assigned_at", "completed_at"]) }
      : { key: "pay", label: "Fonds reçus", description: "Le montant a été débité de votre compte", state: s(1, cur, status), timestamp: ts(1, ["paid_at", "processing_at", "agent_assigned_at", "assigned_at", "completed_at"]) },
    { key: "sent", label: v === "beneficiary" ? "Envoyé sur votre téléphone" : "Envoyé sur le téléphone du bénéficiaire", description: "Un délai supplémentaire peut être nécessaire pour créditer le compte du bénéficiaire.", state: s(2, cur, status), timestamp: ts(2, ["completed_at", "processing_at", "agent_assigned_at", "assigned_at"]) },
  ];
}

function statusHero(s: string) {
  switch (s) {
    case "COMPLETED": return { color: "#04d46f", dark: "#028a49", label: "TERMINÉ", icon: "checkmark-circle" as const };
    case "FAILED": return { color: "#EF4444", dark: "#991B1B", label: "ÉCHEC", icon: "close-circle" as const };
    case "EXPIRED": return { color: "#F59E0B", dark: "#92400E", label: "EXPIRÉ", icon: "hourglass" as const };
    case "CANCELLED_USER": return { color: "#6B7280", dark: "#374151", label: "ANNULÉ", icon: "ban" as const };
    case "BIDDING": return { color: "#3B82F6", dark: "#1E40AF", label: "ENCHÈRE", icon: "trending-up" as const };
    case "AGENT_ASSIGNED":
    case "PROCESSING":
    case "READY_FOR_PICKUP":
    case "PARTIALLY_PAID": return { color: "#8B5CF6", dark: "#5B21B6", label: "EN COURS", icon: "sync" as const };
    default: return { color: "#F59E0B", dark: "#92400E", label: "EN ATTENTE", icon: "time" as const };
  }
}

export default function TransferDetail() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const token = useAuth((s) => s.token);
  const me = useAuth((s) => s.user);
  const [tx, setTx] = useState<any>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  // Statuts où l'expéditeur peut encore annuler (aucun agent assigné)
  const CANCELLABLE = ["BIDDING", "PENDING_PAYMENT", "NOTIFIED", "CREATED", "PENDING", "AWAITING_ADJUSTMENT", "PROCESSING"];
  const [relaunching, setRelaunching] = useState(false);
  const [relaunchOpen, setRelaunchOpen] = useState(false);
  const [relaunchFee, setRelaunchFee] = useState("");
  // Relance après épuisement des rounds : on propose +1% de frais par défaut
  // pour rendre l'offre plus attractive — jamais de remboursement automatique.
  const relaunchTx = () => {
    const suggested = Math.min(15, Number(tx?.fee_percent || 2) + 1);
    setRelaunchFee(suggested.toFixed(1));
    setRelaunchOpen(true);
  };
  // "Modifier le montant" = annuler (remboursé) + recommencer pré-rempli —
  // un escrow en vol ne se retouche jamais, on le solde et on en recrée un.
  const editAmount = async () => {
    setRelaunching(true);
    try {
      await api.post(`/transfers/${id}/cancel`, {}, { __silent: true } as any);
      setRelaunchOpen(false);
      router.push({
        pathname: "/transfer/new" as any,
        params: {
          beneficiary_id: tx?.beneficiary?.id || "",
          send_amount: String(tx?.send_amount || ""),
          fee_percent: String(tx?.fee_percent || ""),
          mode: tx?.delivery_mode || "",
        },
      });
      showToast(t("txTrack.cancelledRefunded"), "success");
    } catch (e: any) {
      showToast(e?.response?.data?.detail || "Annulation impossible — réessayez.", "error");
    } finally { setRelaunching(false); }
  };
  const submitRelaunch = async () => {
    const fee = parseFloat(String(relaunchFee).replace(",", "."));
    if (!fee || fee < 0.5 || fee > 15) {
      showToast("Frais invalide — entrez un pourcentage entre 0,5 et 15.", "error");
      return;
    }
    setRelaunching(true);
    try {
      await api.post(`/transfers/${id}/relaunch`, { fee_percent: fee }, { __silent: true } as any);
      showToast(t("txTrack.relaunchedAt", { fee: fee.toFixed(1) }), "success");
      setRelaunchOpen(false);
      load();
    } catch (e: any) {
      showToast(e?.response?.data?.detail || "Relance impossible pour le moment.", "error");
    } finally { setRelaunching(false); }
  };
  const cancelTx = () => {
    // confirmAction : fonctionne sur web + natif (Alert.alert muet sur web).
    confirmAction(
      "Annuler le transfert ?",
      "Le montant et les frais seront intégralement remboursés sur votre wallet.",
      async () => {
        setCancelling(true);
        try {
          const r = await api.post(`/transfers/${id}/cancel`, {}, { __silent: true } as any);
          showToast(t("txTrack.cancelledRefundAmt", { amount: Number(r.data?.refunded || 0).toFixed(2) }), "success");
          load();
        } catch (e: any) {
          showToast(e?.response?.data?.detail || "Annulation impossible pour le moment.", "error");
        } finally { setCancelling(false); }
      },
      "Oui, annuler",
      "Non, garder"
    );
    
  };
  const load = () => {
    if (!id) {
      setLoadErr("Identifiant de transfert manquant.");
      return;
    }
    // __silent : le catch affiche loadErr à l'écran — pas de double toast.
    api
      .get(`/transfers/${id}`, { __silent: true } as any)
      .then((r) => {
        setTx(r.data);
        setLoadErr(null);
      })
      .catch((e) => {
        const status = e?.response?.status;
        const detail = e?.response?.data?.detail;
        setLoadErr(
          status === 404
            ? "Transfert introuvable."
            : status === 401
            ? "Vous n'êtes pas autorisé à voir ce transfert."
            : detail || "Impossible de charger le transfert. Réessayez.",
        );
      });
  };
  useEffect(load, [id]);

  // Poll léger : l'écran de suivi doit refléter les changements de statut en
  // temps réel (agent assigné, remise…) — sinon l'utilisateur reste sur un
  // « En cours » périmé. 10 s suffisent ; arrêt dès statut terminal.
  useEffect(() => {
    const TERMINAL = ["COMPLETED", "FAILED", "CANCELLED_USER", "CANCELLED", "EXPIRED", "REFUNDED"];
    const iv = setInterval(() => {
      const st = String(tx?.status || "").toUpperCase();
      if (tx && TERMINAL.includes(st)) return;
      load();
    }, 10000);
    return () => clearInterval(iv);
  }, [id, tx?.status]);

  const mode: Mode = useMemo(() => {
    const m = String(tx?.delivery_mode || "cash").toLowerCase();
    return (m === "bank" || m === "momo" ? m : "cash") as Mode;
  }, [tx?.delivery_mode]);

  if (!tx) {
    // v6.5 — affichage explicite de l'erreur de chargement (au lieu d'un écran blanc)
    if (loadErr) {
      return (
        <View style={{ flex: 1, backgroundColor: colors.neutrals.background }}>
          <SafeAreaView edges={["top"]} style={{ padding: spacing.lg }}>
            <TouchableOpacity onPress={() => goBack(router)} style={{ marginBottom: spacing.md }}>
              <Ionicons name="chevron-back" size={26} color={colors.neutrals.textPrimary} />
            </TouchableOpacity>
            <View style={{ alignItems: "center", marginTop: spacing.xxl }}>
              <Ionicons name="warning-outline" size={56} color={colors.status.pending} />
              <TText variant="title" weight="extraBold" align="center" style={{ marginTop: spacing.md }}>
                Impossible d&apos;afficher le détail
              </TText>
              <TText
                variant="caption"
                color={colors.neutrals.textSecondary}
                align="center"
                style={{ marginTop: 8, maxWidth: 320 }}
              >
                {loadErr}
              </TText>
              <Button
                testID="detail-retry"
                title={t("txTrack.retry")}
                icon="refresh"
                onPress={load}
                style={{ marginTop: spacing.lg, minWidth: 200 }}
              />
              <TouchableOpacity onPress={() => goBack(router)} style={{ marginTop: spacing.md }}>
                <TText variant="caption" weight="bold" color={colors.primary.base}>
                  ← Retour aux transferts
                </TText>
              </TouchableOpacity>
            </View>
          </SafeAreaView>
        </View>
      );
    }
    return null;
  }

  const hero = statusHero(tx.status);
  const downloadReceipt = () => {
    const url = `${BASE}/api/transfers/${id}/receipt-pdf${token ? `?token=${encodeURIComponent(token)}` : ""}`;
    Linking.openURL(url).catch(() => {
      showToast(t("txTrack.pdfFail"), "error");
    });
  };
  const shareTransfer = async () => {
    try {
      await Share.share({ message: `SENDBID Transfert ${tx.reference || tx.id}\n${tx.receive_amount} ${tx.destination_currency} à ${tx.beneficiary?.full_name}\nStatut : ${hero.label}` });
    } catch {}
  };
  // Perspective du viewer : bénéficiaire ou expéditeur — les libellés de la
  // progression s'adaptent (ex. "Vous avez retiré" chez le bénéficiaire).
  const isBenView = !!me && !!tx && (
    tx.beneficiary_user_id === me.id ||
    (!!tx.beneficiary?.phone && String(tx.beneficiary.phone) === String(me.phone || ""))
  ) && tx.user_id !== me.id;
  const v: "sender" | "beneficiary" = isBenView ? "beneficiary" : "sender";

  // Sélection de la timeline selon le mode de remise et le niveau de service
  let steps: ProgressStep[];
  if (mode === "bank") steps = buildBank(tx, v);
  else if (mode === "momo") steps = buildMomo(tx, v);
  else steps = buildCashStandard(tx, v);
  const activeIdx = steps.findIndex((s) => s.state === "active");

  return (
    <View style={{ flex: 1, backgroundColor: colors.primary.base }}>
      <LinearGradient colors={[hero.dark, colors.primary.dark]} style={styles.hero}>
        <SafeAreaView edges={["top"]}>
          <View style={styles.heroTop}>
            <TouchableOpacity onPress={() => goBack(router)} style={styles.backBtn}>
              <Ionicons name="chevron-back" size={22} color="white" />
            </TouchableOpacity>
            <TText variant="body" weight="extraBold" color="white">{t("txTrack.detailTitle")}</TText>
            <TouchableOpacity onPress={shareTransfer} style={styles.backBtn}>
              <Ionicons name="share-social-outline" size={18} color="white" />
            </TouchableOpacity>
          </View>

          <View style={styles.statusChip}>
            <Ionicons name={hero.icon} size={14} color="white" />
            <TText variant="label" weight="extraBold" color="white" style={{ marginLeft: 6, letterSpacing: 1 }}>
              {hero.label}
            </TText>
          </View>

          <TText variant="display" weight="extraBold" color="white" align="center" style={{ marginTop: spacing.md }}>
            {fmtAmount(Number(tx.receive_amount), tx.destination_currency)} {tx.destination_currency}
          </TText>
          <TText variant="caption" color="rgba(255,255,255,0.75)" align="center" style={{ marginTop: 2 }}>
            ≈ {Number(tx.send_amount).toFixed(2)} {ccy(tx.send_currency || tx.source_currency || "EUR")} envoyé · {fmtRateStrongToWeak(Number(tx.fx_rate || 0), tx.send_currency || tx.source_currency || "EUR", tx.destination_currency || "")}
          </TText>
          <TouchableOpacity onPress={() => Clipboard.setStringAsync(tx.reference || tx.id)} style={styles.refChip}>
            <Ionicons name="pricetag-outline" size={12} color="rgba(255,255,255,0.85)" />
            <TText variant="label" weight="semiBold" color="rgba(255,255,255,0.9)" style={{ marginLeft: 4 }}>
              Ref #{(tx.reference || tx.id).slice(-10).toUpperCase()}
            </TText>
          </TouchableOpacity>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView style={styles.card} contentContainerStyle={styles.cardInner} showsVerticalScrollIndicator={false}>
        {/* Actors: Cash → Expéditeur/Bénéficiaire/Payeur, Bank/MoMo → seulement Expéditeur/Bénéficiaire */}
        <View style={styles.actorsBox}>
          <ActorRow
            label={t("clean.senderCaps")}
            name={tx.sender_snapshot?.full_name || "Vous"}
            sub={countryName(tx.sender_snapshot?.country) || "—"}
            color={colors.status.info}
          />
          <Separator />
          <ActorRow
            label={t("clean.beneficiaryCaps")}
            name={tx.beneficiary?.full_name || "—"}
            sub={`${tx.beneficiary?.city ? tx.beneficiary.city + " · " : ""}${countryName(tx.destination_country)} · ${mode === "cash" ? "ESPÈCES" : mode === "bank" ? "VIREMENT BANCAIRE" : "PORTEFEUILLE MOBILE"}`}
            color={colors.status.success}
          />
          {mode === "cash" ? (
            <>
              <Separator />
              <ActorRow
                label="AGENT"
                name={tx.agent_snapshot?.full_name || tx.agent_snapshot?.profile_id || (tx.status === "BIDDING" ? "En attente…" : "—")}
                sub={tx.agent_snapshot?.city || (tx.status === "BIDDING" ? "Sélection en cours" : "—")}
                color={colors.status.pending}
                rating={tx.agent_snapshot?.rating}
                agentLevel={tx.agent_snapshot?.agent_level}
                transfersCount={tx.agent_snapshot?.transfers_count}
              />
            </>
          ) : null}
        </View>

        {/* ===== Contacter l'agent — mêmes canaux que la vue agent PAYBID
            (Appeler / WhatsApp / Chat interne). Visibles dès qu'un agent est assigné. */}
        {mode === "cash" && tx.agent_snapshot ? (
          <View style={styles.contactRow}>
            <ContactBtn
              icon="call" label="Appeler" color={colors.primary.base}
              disabled={!tx.agent_snapshot?.phone}
              onPress={() => openExternal("phone", tx.agent_snapshot?.phone)}
            />
            <ContactBtn
              icon="logo-whatsapp" label="WhatsApp" color="#25D366"
              disabled={!tx.agent_snapshot?.phone}
              onPress={() => openExternal("whatsapp", tx.agent_snapshot?.phone)}
            />
            <ContactBtn
              icon="chatbubble-ellipses" label="Chat" color={colors.status.info}
              onPress={() => router.push(`/chat/${tx.id}` as any)}
            />
          </View>
        ) : null}

        {/* Notation de l'agent — visible uniquement quand le transfert est
            COMPLETED avec agent assigné (le composant s'auto-masque sinon). */}
        {mode === "cash" ? <RateAgent transfer={tx} /> : null}

        {/* Financial details */}
        <TText variant="label" weight="extraBold" color={colors.neutrals.textSecondary} style={styles.sectionTitle}>
          FINANCIER
        </TText>
        <View style={styles.finBox}>
          <FinRow label={t("txTrack.amountSent")} value={`${Number(tx.send_amount).toFixed(2)} ${ccy(tx.send_currency || tx.source_currency || "EUR")}`} />
          <FinRow label="Taux" value={fmtRateStrongToWeak(Number(tx.fx_rate || 0), tx.send_currency || tx.source_currency || "EUR", tx.destination_currency || "")} />
          <FinRow label={t("transferFlow.fees")} value={`${Number(tx.fee_amount).toFixed(2)} ${ccy(tx.send_currency || tx.source_currency || "EUR")}`} />
          <FinRow label={t("txTrack.totalDebited")} value={`${Number(tx.total_amount).toFixed(2)} ${ccy(tx.send_currency || tx.source_currency || "EUR")}`} bold />
          <FinRow label={t("txTrack.benReceives")} value={`${fmtAmount(Number(tx.receive_amount), tx.destination_currency)} ${tx.destination_currency}`} tint={colors.status.success} bold last />
        </View>

        {/* Dates */}
        <TText variant="label" weight="extraBold" color={colors.neutrals.textSecondary} style={styles.sectionTitle}>
          DATES
        </TText>
        <View style={styles.finBox}>
          <FinRow label={t("txTrack.sentOn")} value={new Date(tx.created_at).toLocaleString(localeTag())} />
          {mode === "cash" && tx.assigned_at ? <FinRow label={t("txTrack.agentAssigned")} value={new Date(tx.assigned_at).toLocaleString(localeTag())} /> : null}
          {tx.completed_at ? <FinRow label={t("txTrack.deliveredOn")} value={new Date(tx.completed_at).toLocaleString(localeTag())} tint={colors.status.success} /> : null}
          <FinRow label="Mode" value={mode === "cash" ? "ESPÈCES" : mode === "bank" ? "VIREMENT BANCAIRE" : "PORTEFEUILLE MOBILE"} last />
        </View>

        {/* Progression */}
        {/* Sort des fonds sur transfert expiré/annulé + relance */}
        {tx.status === "EXPIRED" ? (
          <View style={{ backgroundColor: colors.overlays.pendingSoft, borderRadius: radii.xl, padding: spacing.md, marginBottom: spacing.md, borderWidth: 1, borderColor: colors.status.pending }}>
            <TText variant="body" weight="extraBold" color={colors.status.pending}>
              Fonds remboursés sur votre wallet
            </TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 4 }}>
              Aucun agent n'a accepté ce transfert. Le montant total (envoi + frais) a été recrédité automatiquement{tx.expired_at ? ` — expiration le ${fmt(tx.expired_at)}` : ""}.
            </TText>
            <TouchableOpacity
              testID="detail-relaunch"
              onPress={() => router.replace({ pathname: "/transfer/new", params: { beneficiary_id: tx.beneficiary?.id || "", send_amount: String(tx.send_amount || ""), mode: tx.delivery_mode || "cash" } } as any)}
              style={{ marginTop: 10, flexDirection: "row", alignItems: "center", justifyContent: "center", backgroundColor: colors.primary.base, paddingVertical: 11, borderRadius: radii.lg, gap: 6 }}
            >
              <Ionicons name="refresh" size={16} color="white" />
              <TText weight="extraBold" color="white">{t("txTrack.relaunchTransfer")}</TText>
            </TouchableOpacity>
          </View>
        ) : null}
        {tx.status === "ABSORBED" ? (
          <View style={{ backgroundColor: colors.overlays.successSoft, borderRadius: radii.xl, padding: spacing.md, marginBottom: spacing.md, borderWidth: 1, borderColor: colors.status.success }}>
            <TText variant="body" weight="extraBold" color={colors.status.success}>{t("txTrack.platformHandled")}</TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 4 }}>
              SENDBID traite votre transfert directement — délai de remise étendu.
            </TText>
          </View>
        ) : null}

        {/* Recherche en cours — retour vers l'écran live (globe).
            Si l'utilisateur ferme l'app pendant l'enchère, il retrouve
            ici le bouton pour revenir sur la recherche en temps réel. */}
        {mode === "cash" && tx.status === "BIDDING" ? (
          <TouchableOpacity
            onPress={() => router.push({ pathname: "/transfer/live-offers", params: { transfer_id: tx.id } } as any)}
            style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", backgroundColor: colors.primary.base, paddingVertical: 12, borderRadius: radii.lg, gap: 8, marginBottom: spacing.md }}
          >
            <Ionicons name="radio" size={17} color="white" />
            <TText weight="extraBold" color="white">{t("txTrack.viewLiveOffers")}</TText>
          </TouchableOpacity>
        ) : null}

        <TText variant="label" weight="extraBold" color={colors.neutrals.textSecondary} style={styles.sectionTitle}>
          PROGRESSION
        </TText>
        <View style={styles.progressBox}>
          <VerticalProgress steps={steps} />
        </View>


        {/* Withdrawal code reminder for active cash transfers */}
        {mode === "cash" && !["COMPLETED", "EXPIRED", "FAILED", "CANCELLED_USER"].includes(tx.status) && tx.withdrawal_code ? (
          <TouchableOpacity onPress={() => Clipboard.setStringAsync(tx.withdrawal_code)} style={styles.codeStrip}>
            <Ionicons name="key" size={16} color={colors.status.success} />
            <View style={{ flex: 1, marginLeft: 8 }}>
              <TText variant="label" color={colors.status.success}>{t("txTrack.withdrawalCode")}</TText>
              <TText weight="extraBold" style={styles.codeStripValue}>{tx.withdrawal_code}</TText>
            </View>
            <Ionicons name="copy-outline" size={16} color={colors.status.success} />
          </TouchableOpacity>
        ) : null}

        {/* QR de retrait — l'expéditeur peut le partager au bénéficiaire */}
        {mode === "cash" && !["COMPLETED", "EXPIRED", "FAILED", "CANCELLED_USER"].includes(tx.status) && tx.qr_token ? (
          <View style={{ alignItems: "center", marginTop: spacing.md }}>
            <View style={{ backgroundColor: "white", padding: 10, borderRadius: radii.md, borderWidth: 1, borderColor: colors.neutrals.border }}>
              <QRCode value={tx.qr_token} size={150} backgroundColor="white" color="#0A0E2E" />
            </View>
            <TText variant="caption" color={colors.neutrals.textTertiary} align="center" style={{ marginTop: 6 }}>
              À faire scanner par l'agent PAYBID (ou partagez le code au bénéficiaire)
            </TText>
          </View>
        ) : null}

        {/* Actions — v5 : 3 boutons mini-pills compacts STRICTEMENT alignés sur UNE ligne.
            On utilise flex:1 sur chaque bouton, numberOfLines={1}, des labels courts,
            paddings réduits et une icône 13px. La ligne tient sur tous les écrans ≥ 320px. */}
        <View style={{ marginTop: spacing.lg, flexDirection: "row", alignItems: "stretch", gap: 6 }}>
          <TouchableOpacity
            testID="detail-receipt"
            onPress={() => router.push({ pathname: "/transfer/receipt", params: { transfer_id: tx.id } } as any)}
            style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", backgroundColor: colors.primary.base, paddingVertical: 10, paddingHorizontal: 4, borderRadius: 10, gap: 4 }}
          >
            <Ionicons name="document-text-outline" size={13} color="white" />
            <TText variant="label" weight="bold" color="white" numberOfLines={1} style={{ fontSize: 11, flexShrink: 1 }}>{t("txTrack.receipt")}</TText>
          </TouchableOpacity>
          <TouchableOpacity
            testID="detail-pdf"
            onPress={downloadReceipt}
            style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.primary.base, paddingVertical: 10, paddingHorizontal: 4, borderRadius: 10, gap: 4 }}
          >
            <Ionicons name="download-outline" size={13} color={colors.primary.base} />
            <TText variant="label" weight="bold" color={colors.primary.base} numberOfLines={1} style={{ fontSize: 11, flexShrink: 1 }}>PDF</TText>
          </TouchableOpacity>
        </View>
        {mode === "cash" && ["BIDDING", "AGENT_ASSIGNED", "PROCESSING", "READY_FOR_PICKUP", "PARTIALLY_PAID"].includes(tx.status) ? (
          <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
            <Button testID="detail-chat" title="Chat" icon="chatbubbles-outline" variant="outline" onPress={() => router.push(`/chat/${tx.id}` as any)} style={{ flex: 1 }} />
          </View>
        ) : null}
        {tx.status === "BIDDING" && tx.searching ? (
          <View style={{ marginTop: 12, backgroundColor: colors.overlays.infoSoft, borderRadius: radii.lg, padding: 14, borderWidth: 1, borderColor: colors.status.info }}>
            <TText variant="body" weight="extraBold" color={colors.neutrals.textPrimary}>Recherche d&apos;un agent en cours</TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 4 }}>
              Nous revenons vers vous dès qu&apos;un agent est assigné. Vous pouvez annuler pour être remboursé.
            </TText>
          </View>
        ) : null}
        {tx.status === "AWAITING_ADJUSTMENT" ? (
          <View style={{ marginTop: 12, backgroundColor: colors.overlays.pendingSoft, borderRadius: radii.lg, padding: 14, borderWidth: 1, borderColor: colors.status.pending }}>
            <TText variant="body" weight="extraBold" color={colors.neutrals.textPrimary}>{t("clean.noAgentAvail")}</TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 4 }}>
              Vos fonds restent réservés. Augmentez vos frais pour relancer la recherche, ou annulez pour être remboursé.
            </TText>
            <Button
              testID="detail-relaunch"
              title={t("txTrack.relaunchOfferFees")}
              icon="refresh-outline"
              loading={relaunching}
              onPress={relaunchTx}
              style={{ marginTop: 10 }}
            />
          </View>
        ) : null}
        {tx.status === "PROCESSING" && mode !== "cash" ? (
          <View style={{ marginTop: 12, backgroundColor: colors.overlays.infoSoft, borderRadius: radii.lg, padding: 14, borderWidth: 1, borderColor: colors.status.info }}>
            <TText variant="body" weight="extraBold" color={colors.neutrals.textPrimary}>{t("txTrack.settlementInProgress")}</TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 4 }}>
              {mode === "momo"
                ? "Le dépôt mobile money vers le bénéficiaire est en cours de traitement. Vous serez notifié dès qu'il est crédité."
                : "Le virement vers le compte du bénéficiaire est traité par nos équipes (1–3 jours ouvrés). Vous serez notifié à la réception."}
            </TText>
          </View>
        ) : null}
        {CANCELLABLE.includes(tx.status) ? (
          <Button
            testID="detail-cancel"
            title={t("txTrack.cancelTransfer")}
            icon="close-circle-outline"
            variant="outline"
            loading={cancelling}
            onPress={cancelTx}
            style={{ marginTop: 12, borderColor: colors.status.error }}
            textColor={colors.status.error}
          />
        ) : null}
      </ScrollView>

      {/* Modale relance — saisie manuelle des frais (pré-remplie avec la suggestion) */}
      <Modal visible={relaunchOpen} transparent animationType="fade" onRequestClose={() => setRelaunchOpen(false)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center", padding: spacing.lg }}>
          <View style={{ width: "100%", maxWidth: 380, backgroundColor: colors.neutrals.surface, borderRadius: radii.xxl, padding: spacing.xl }}>
            <TText variant="title" weight="extraBold">{t("txTrack.relaunchYourOffer")}</TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 8, lineHeight: 18 }}>
              Aucun agent n'a répondu. Augmentez vos frais pour attirer plus d'agents — vos fonds restent réservés, aucun débit supplémentaire.
            </TText>
            <TText variant="label" weight="bold" style={{ marginTop: spacing.lg }}>{t("txTrack.proposedFees")}</TText>
            <TextInput
              value={relaunchFee}
              onChangeText={setRelaunchFee}
              keyboardType="decimal-pad"
              maxLength={5}
              style={{ marginTop: 8, borderWidth: 1.5, borderColor: colors.neutrals.border, borderRadius: radii.lg, paddingHorizontal: 14, paddingVertical: 12, fontSize: 18, fontWeight: "700", color: colors.neutrals.textPrimary, textAlign: "center" }}
            />
            <TText variant="label" color={colors.neutrals.textTertiary} align="center" style={{ marginTop: 6 }}>Entre 0,5 % et 15 %</TText>
            <Button title="Relancer l'offre" onPress={submitRelaunch} loading={relaunching} style={{ marginTop: spacing.lg }} />
            <TouchableOpacity onPress={editAmount} style={{ alignSelf: "center", marginTop: 12, padding: 6 }}>
              <TText variant="caption" weight="bold" color={colors.primary.base}>{t("txTrack.editAmountRestart")}</TText>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setRelaunchOpen(false)} style={{ alignSelf: "center", marginTop: 8, padding: 6 }}>
              <TText variant="body" weight="semiBold" color={colors.neutrals.textSecondary}>Retour</TText>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function ContactBtn({ icon, label, color, onPress, disabled }: { icon: any; label: string; color: string; onPress: () => void; disabled?: boolean }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.85}
      style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", backgroundColor: color, paddingVertical: 12, borderRadius: radii.lg, gap: 6, opacity: disabled ? 0.4 : 1 }}
    >
      <Ionicons name={icon} size={16} color="white" />
      <TText variant="label" weight="extraBold" color="white">{label}</TText>
    </TouchableOpacity>
  );
}

function ActorRow({ label, name, sub, color, rating, agentLevel, transfersCount }: { label: string; name: string; sub: string; color: string; rating?: number; agentLevel?: string; transfersCount?: number }) {
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  return (
    <View style={styles.actorRow}>
      <View style={[styles.actorAvatar, { backgroundColor: color + "22", borderColor: color }]}>
        <TText variant="body" weight="extraBold" color={color}>{name.charAt(0).toUpperCase()}</TText>
      </View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <TText variant="label" weight="extraBold" color={colors.neutrals.textTertiary} style={{ letterSpacing: 1 }}>{label}</TText>
        <TText variant="body" weight="extraBold">{name}</TText>
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6, marginTop: 2 }}>
          <TText variant="label" color={colors.neutrals.textSecondary}>{sub}</TText>
          {label === "AGENT" && (agentLevel || (rating !== undefined && transfersCount !== undefined)) ? (
            <AgentLevelBadge level={agentLevel} rating={rating || 0} transfersCount={transfersCount || 0} compact />
          ) : null}
        </View>
      </View>
      {rating ? (
        <View style={styles.ratingChip}>
          <Ionicons name="star" size={12} color={colors.status.pending} />
          <TText variant="label" weight="extraBold" style={{ marginLeft: 2 }}>{Number(rating).toFixed(1)}</TText>
        </View>
      ) : null}

    </View>
  );
}

function Separator() { const colors = useThemedColors(); const styles = makeStyles(colors); return <View style={styles.separator} />; }

function FinRow({ label, value, bold, tint, last }: { label: string; value: string; bold?: boolean; tint?: string; last?: boolean }) {
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  return (
    <View style={[styles.finRow, !last && { borderBottomWidth: 1, borderBottomColor: colors.neutrals.border }]}>
      <TText variant="caption" color={colors.neutrals.textSecondary}>{label}</TText>
      <TText variant="caption" weight={bold ? "extraBold" : "semiBold"} color={tint || colors.neutrals.textPrimary}>{value}</TText>
    </View>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
  hero: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: spacing.sm },
  backBtn: { width: 36, height: 36, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  statusChip: {
    alignSelf: "center", flexDirection: "row", alignItems: "center",
    paddingHorizontal: 12, paddingVertical: 5, borderRadius: radii.full,
    backgroundColor: "rgba(16,185,129,0.22)", borderWidth: 1, borderColor: "rgba(255,255,255,0.25)",
    marginTop: spacing.lg,
  },
  refChip: { alignSelf: "center", flexDirection: "row", alignItems: "center", backgroundColor: "rgba(255,255,255,0.1)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: radii.full, marginTop: 10 },
  card: { flex: 1, backgroundColor: c.neutrals.background, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, marginTop: -spacing.lg },
  cardInner: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  actorsBox: { backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, paddingHorizontal: spacing.md },
  contactRow: { flexDirection: "row", gap: 8, marginTop: spacing.md },
  actorRow: { flexDirection: "row", alignItems: "center", paddingVertical: 12 },
  actorAvatar: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", borderWidth: 2 },
  separator: { height: 1, backgroundColor: c.neutrals.border },
  ratingChip: { flexDirection: "row", alignItems: "center", backgroundColor: c.overlays.goldSoft, paddingHorizontal: 6, paddingVertical: 2, borderRadius: radii.full },
  sectionTitle: { letterSpacing: 1, marginTop: spacing.lg, marginBottom: 8, marginLeft: 4 },
  finBox: { backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, paddingHorizontal: spacing.md },
  finRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 12 },
  progressBox: { backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, padding: spacing.md },
  codeStrip: { flexDirection: "row", alignItems: "center", backgroundColor: c.overlays.successSoft, borderWidth: 1, borderColor: c.status.success, borderRadius: radii.xl, padding: spacing.md, marginTop: spacing.md },
  codeStripValue: { letterSpacing: 4, color: c.status.success, fontFamily: Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" }) },

});
