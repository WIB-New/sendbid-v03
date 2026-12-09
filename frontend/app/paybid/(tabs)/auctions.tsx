import React, { useCallback, useEffect, useRef, useState } from "react";
import { t, useLocale } from "../../../src/i18n";
import { countryName } from "../../../src/utils/countryNames";
import { View, StyleSheet, FlatList, RefreshControl, TouchableOpacity, Alert, TextInput } from "react-native";
import CenteredModal from "../../../src/components/CenteredModal";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../../src/components/TText";
import { paymentFeedback } from "../../../src/scanFeedback";
import { showToast } from "../../../src/toastBus";
import { Button } from "../../../src/components/Button";
import { api, apiError, wsUrl } from "../../../src/api";
import { useAuth } from "../../../src/store";
import { useThemedPaybidColors } from "../../../src/themeContext";
import { fmtAmount, amountDecimals } from "../../../src/txLabels";
import { paybidColors } from "../../../src/paybidTheme";
import { spacing, radii } from "../../../src/theme";
import { useAutoRefresh } from "../../../src/hooks/useAutoRefresh";
import WebShell from "../../../src/components/WebShell";
import { currencyLabel, ccy } from "../../../src/utils/money";

const MODE_LABEL: Record<string, string> = { cash: t("tpl.modeCash"), bank: "Virement", momo: "Portefeuille mobile" };
const modeLabel = (m: string) => MODE_LABEL[String(m || "").toLowerCase()] || t("tpl.modeCash");
const fmtRecv = (v: any, ccy: string) => `${Number(v || 0).toLocaleString("fr-FR", { minimumFractionDigits: amountDecimals(ccy), maximumFractionDigits: amountDecimals(ccy) })} ${currencyLabel(ccy)}`;

export default function PaybidAuctions() {
  useLocale((st) => st.locale);
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const token = useAuth((s) => s.token);
  const [list, setList] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const params = useLocalSearchParams<{ filter?: string }>();
  const [filter, setFilter] = useState<"all" | "city">(params.filter === "all" ? "all" : "city");
  const [bidOpen, setBidOpen] = useState<any | null>(null);
  const [feePct, setFeePct] = useState("1.50");
  const [eta, setEta] = useState("30");
  const [err, setErr] = useState<string | null>(null);
  const [wsAlive, setWsAlive] = useState(false);
  const [agentMe, setAgentMe] = useState<any | null>(null);
  const [deadlines, setDeadlines] = useState<Record<string, number>>({});
  const [now, setNow] = useState(Date.now());
  // Confirmation commission — données structurées (titre + lignes label/valeur)
  const [commission, setCommission] = useState<{ title: string; rows: { label: string; value: string }[]; note?: string } | null>(null);
  const [busyAct, setBusyAct] = useState<string | null>(null);
  // Résultats d'enchère dédiés (maquettes « Offre remportée » / « Offre surenchérie »)
  const [result, setResult] = useState<{ type: "won" | "outbid"; data?: any } | null>(null);
  const myBids = useRef<Record<string, number>>({});
  const router = useRouter();
  const [validationReq, setValidationReq] = useState<"idle" | "sending" | "sent">("idle");
  const wsRef = useRef<WebSocket | null>(null);

  const act = async (kind: "accept" | "decline") => {
    if (!bidOpen || busyAct) return;
    if (kind === "accept") {
      if (!bidOpen.searching && secsLeft(bidOpen) === 0) {
        setErr(t("paybidApp.windowClosed"));
        return;
      }
      doAccept(); return;
    }
    setBusyAct(kind);
    setErr(null);
    try {
      await api.post(`/agent/auctions/${bidOpen.id}/decline`, {}, { __silent: true } as any);
      setBidOpen(null);
      load();
    } catch (e: any) {
      setErr(apiError(e));
    } finally {
      setBusyAct(null);
    }
  };

  // Enchères SANS code PIN (demande boss : « ça va bloquer les gens ») —
  // acceptation directe de l'offre, sans gate préalable.
  const doAccept = async () => {
    if (!bidOpen || busyAct) return;
    setBusyAct("accept");
    setErr(null);
    try {
      const { data } = await api.post(`/agent/auctions/${bidOpen.id}/accept`, {}, { __silent: true } as any);
      paymentFeedback(); // bip + vibration : l'agent vient d'être assigné
      setBidOpen(null);
      setCommission({
        title: t("objUi.offerAccepted"),
        rows: [
          { label: "Statut", value: "Vous êtes assigné à cette remise" },
          { label: t("objUi.feeRate"), value: `${Number(data?.fee_percent || 0).toFixed(2)} %` },
        ],
        note: t("objUi.findInTransfersTab"),
      });
      load();
    } catch (e: any) {
      setErr(apiError(e));
    } finally {
      setBusyAct(null);
    }
  };

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const { data } = await api.get("/agent/auctions", { params: { only_same_city: filter === "city" }, __silent: true } as any);
      const items = data || [];
      fetchedAt.current = Date.now();
      // « Ma ville » vide → on RESTE sur l'onglet avec un état vide clair.
      // L'ancien fallback rebasculait silencieusement sur « Toutes » → le
      // filtre paraissait ne pas fonctionner (captures utilisateur).
      // Tri : offres où l'agent est invité CE round en premier (c'est lui que
      // le moteur attend), puis les autres — la liste serveur étant par date.
      setList([...items].sort((a: any, b: any) => Number(b.invited_for_current_round ? 1 : 0) - Number(a.invited_for_current_round ? 1 : 0)));
    } catch (e: any) {
      setErr(apiError(e));
    } finally {
      setRefreshing(false);
    }
  }, [filter]);
  // L'écran est un onglet qui reste monté : le CTA « Offres en temps réel »
  // passe ?filter=city — on resynchronise le filtre à chaque navigation.
  useEffect(() => {
    if (params.filter === "city" || params.filter === "all") setFilter(params.filter);
  }, [params.filter]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  // Fallback polling : si le WS temps réel est indisponible, les nouvelles
  // offres continuent d'arriver (sinon l'agent ne voit rien sans refresh manuel).
  useAutoRefresh(load, 15000);

  // Profil agent chargé une fois — sert à bloquer l'UI quand l'agent est
  // inéligible (KYC<3, suspendu, remise en retard) AVANT qu'il ne remplisse
  // le formulaire et saisisse son PIN pour rien.
  const refreshAgentMe = useCallback(async () => {
    try {
      const { data } = await api.get("/agent/me", { __silent: true } as any);
      setAgentMe(data?.agent || data || null);
    } catch (e) {
      setErr(apiError(e));
    }
  }, []);

  useEffect(() => {
    refreshAgentMe();
  }, [refreshAgentMe]);

  // Re-vérifier l'éligibilité à chaque ouverture du modal — un compte validé
  // par l'admin PENDANT que l'app est ouverte doit être débloqué sans
  // avoir à tuer/relaunch l'app.
  useEffect(() => {
    if (bidOpen) refreshAgentMe();
  }, [bidOpen, refreshAgentMe]);

  const agentCountry = String(agentMe?.country_code || agentMe?.country || "").toUpperCase();
  const eligible = !!agentMe && !["controller", "partner"].includes(agentMe.agent_type) && !["pending_verification", "rejected", "suspended"].includes(agentMe.status) && !agentMe.suspended && Number(agentMe.kyc_tier || 0) >= 3 && !agentMe.has_overdue_transfer;
  const ineligibleReason = !agentMe ? "Vérification de votre éligibilité en cours. Réessayez si votre profil ne se charge pas."
    : ["controller", "partner"].includes(agentMe.agent_type) ? "Votre profil permet la supervision, sans enchérir."
    : ["pending_verification", "rejected", "suspended"].includes(agentMe.status) ? "Votre compte doit être validé et actif pour enchérir. Contactez le support agent."
    : agentMe.suspended ? "Compte suspendu — contactez le support."
    : Number(agentMe.kyc_tier || 0) < 3 ? t("tpl.kycRequiredAuctionFull", { tier: agentMe.kyc_tier || 0 })
    : agentMe.has_overdue_transfer ? "Vous avez une remise en retard — régularisez avant d'enchérir."
    : null;

  // Horloge 1s pour le countdown des rounds (fenêtre d'enchère = 60s).
  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, []);

  const ROUND_SECONDS = 60;
  // Timestamp de référence du dernier fetch — round_expires_in_sec est relatif
  // au moment de la réponse serveur, pas à maintenant.
  const fetchedAt = useRef(Date.now());
  const secsLeft = (item: any): number | null => {
    // 1) deadline live poussée par le WS (round_started)
    const dl = deadlines[item?.id];
    if (dl) return Math.max(0, Math.round((dl - now) / 1000));
    // 2) round_expires_in_sec du serveur — fiable car calculé sur la vraie deadline
    if (item?.round_expires_in_sec != null) {
      const left = Math.round(item.round_expires_in_sec - (now - fetchedAt.current) / 1000);
      return Math.max(0, left);
    }
    // 3) fallback approximatif : début + round×60s
    if (item?.bidding_started_at) {
      const est = new Date(item.bidding_started_at).getTime() + (item.auction_round || 1) * ROUND_SECONDS * 1000;
      return Math.max(0, Math.round((est - now) / 1000));
    }
    return null;
  };

  // === WebSocket bidirectionnel PAYBID — invitations temps réel + reconnexion ===
  useEffect(() => {
    if (!token) return;
    let alive = true;
    let retryTimer: any = null;
    const connect = () => {
      if (!alive) return;
      try {
        const url = wsUrl("/api/ws/agent", token);
        const ws = new WebSocket(url);
        wsRef.current = ws;
        ws.onopen = () => setWsAlive(true);
        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            if (msg.event === "round_started" && msg.transfer_id && msg.duration_sec) {
              setDeadlines((d) => ({ ...d, [msg.transfer_id]: Date.now() + msg.duration_sec * 1000 }));
            }
            // « Offre remportée » — le canal WS est par agent : l'event
            // agent_assigned n'arrive qu'au gagnant → résultat dédié.
            if (msg.event === "agent_assigned" && msg.transfer_id) {
              paymentFeedback();
              setResult({ type: "won", data: msg });
            }
            // « Offre surenchérie » — un concurrent sous-coupe mon dernier
            // taux soumis sur cette offre (suivi local dans myBids).
            if (msg.event === "new_bid" && msg.transfer_id) {
              const mine = myBids.current[msg.transfer_id];
              const fee = Number(msg.fee_percent ?? msg.best_bid_fee ?? msg.bid_fee_percent);
              if (mine != null && Number.isFinite(fee) && fee < mine) {
                setResult({ type: "outbid", data: { newFee: fee, myFee: mine } });
              }
            }
            if (msg.event === "auction_invite" || msg.event === "new_bid" || msg.event === "agent_assigned" || msg.event === "round_started" || msg.event === "auction_closed" || msg.event === "auction_expired") {
              load();
            }
          } catch {}
        };
        ws.onerror = () => { try { ws.close(); } catch {} };
        ws.onclose = () => {
          setWsAlive(false);
          if (alive) retryTimer = setTimeout(connect, 5000); // reconnexion auto
        };
      } catch {
        if (alive) retryTimer = setTimeout(connect, 5000);
      }
    };
    connect();
    return () => {
      alive = false;
      if (retryTimer) clearTimeout(retryTimer);
      try { wsRef.current?.close(); } catch {}
    };
  }, [token, load]);

  // === Modale DYNAMIQUE ===
  // bidOpen est un snapshot : on le re-synchronise sur `list` à chaque refresh
  // WS (nouvelle enchère concurrente, round suivant…). Si l'offre disparaît
  // (prise par un autre agent / expirée), la modale se ferme d'elle-même.
  useEffect(() => {
    if (!bidOpen?.id) return;
    const live = list.find((x) => x.id === bidOpen.id);
    if (live && live !== bidOpen) {
      setBidOpen(live); // best_bid_fee à jour en direct
    } else if (!live && list.length > 0) {
      // list.length > 0 (pas >= 0) : une réponse transitoirement vide (reload
      // filtré, race WS) ne doit PAS fermer la modale — l'offre réapparaîtra
      // au prochain fetch et se re-synchronisera via `live` ci-dessus.
      setBidOpen(null);
      showToast(t("clean.offerTaken"), "error");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list]);

  const submitBid = async () => {
    if (busyAct) return;
    // Garde fenêtre : si le round a expiré pendant la saisie, le serveur
    // rejetterait — on prévient avant l'appel réseau.
    if (bidOpen && !bidOpen.searching && secsLeft(bidOpen) === 0) {
      setErr(t("paybidApp.windowClosed"));
      return;
    }
    setErr(null);
    // Le plafond (taux fixé par l'expéditeur) n'est JAMAIS envoyé au client :
    // la validation min/max se fait côté serveur, qui répond par un message
    // générique sans révéler la valeur du plafond.
    const proposed = parseFloat(feePct);
    if (isNaN(proposed) || proposed <= 0) {
      setErr("Saisissez un pourcentage valide (> 0).");
      return;
    }
    const etaNum = parseInt(eta, 10);
    const etaSafe = isNaN(etaNum) || etaNum < 1 ? 30 : Math.min(etaNum, 1440);
    if (!bidOpen?.id) {
      setErr(t("paybidApp.offerExpired"));
      return;
    }
    setBusyAct("bid");
    try {
      const { data } = await api.post(`/agent/auctions/${bidOpen.id}/bid`, { transfer_id: bidOpen.id, bid_fee_percent: proposed, eta_minutes: etaSafe }, { __silent: true } as any);
      paymentFeedback(); // bip + vibration : enchère confirmée
      myBids.current[bidOpen.id] = proposed; // suivi pour le résultat « surenchérie »
      const c = data?.commission;
      const cur = c?.currency || bidOpen?.send_currency || "EUR";
      setCommission({
        title: t("objUi.offerSent"),
        rows: [
          { label: "Votre taux", value: `${proposed.toFixed(2)} %` },
          { label: t("objUi.announcedDelay"), value: `${etaSafe} min` },
          ...(c ? [
            { label: "Commission entreprise", value: `${Number(c.company_share).toFixed(2)} ${currencyLabel(cur)}` },
            { label: t("objUi.yourNetGain"), value: `${Number(c.agent_net).toFixed(2)} ${currencyLabel(cur)}` },
          ] : []),
        ],
        note: t("objUi.finalAllocationNote"),
      });
      setBidOpen(null); load();
    } catch (e: any) { setErr(apiError(e)); }
    finally { setBusyAct(null); }
  };

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: paybidColors.neutrals.background }}>
      <WebShell background={paybidColors.neutrals.background}>
      <View style={styles.header}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <TText variant="title" weight="extraBold">Offres en direct</TText>
          <View style={[styles.liveBadge, { backgroundColor: wsAlive ? paybidColors.status.success : paybidColors.neutrals.textTertiary }]}>
            <View style={[styles.liveDot, { backgroundColor: "white" }]} />
            <TText variant="label" weight="bold" color="white" style={{ marginLeft: 4 }}>{wsAlive ? "LIVE" : "Synchro…"}</TText>
          </View>
        </View>
        <TText variant="caption" color={paybidColors.neutrals.textSecondary}>
          {list.length} offre{list.length > 1 ? "s" : ""} disponible{list.length > 1 ? "s" : ""} · non encore acceptée{list.length > 1 ? "s" : ""}
        </TText>
        {/* Note maquette — mécanique de l'enchère rappelée sous le titre */}
        <View style={styles.infoBanner}>
          <Ionicons name="trending-down" size={14} color={paybidColors.accent.base} />
          <TText variant="label" color={paybidColors.accent.light} style={{ marginLeft: 6 }}>{t("paybidApp.descendingAuction")}</TText>
        </View>
      </View>
      <View style={styles.tabsRow}>
        {[{k:"city",l:"Ma ville"},{k:"all",l:"Toutes"}].map((t) => (
          <TouchableOpacity key={t.k} style={[styles.tab, filter === t.k && styles.tabActive]} onPress={() => setFilter(t.k as any)}>
            <TText weight="bold" color={filter === t.k ? "white" : paybidColors.neutrals.textPrimary}>{t.l}</TText>
          </TouchableOpacity>
        ))}
      </View>
      <FlatList
        data={list}
        keyExtractor={(i) => i.id}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 30 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} tintColor={paybidColors.primary.base} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name={filter === "city" ? "location-outline" : "flash-off-outline"} size={36} color={paybidColors.neutrals.textTertiary} />
            <TText color={paybidColors.neutrals.textSecondary} align="center" style={{ marginTop: 8 }}>
              {filter === "city"
                ? "Aucune offre dans votre ville pour le moment.\nConsultez « Toutes » pour les offres des autres villes de votre pays."
                : "Aucune offre ouverte pour le moment.\nLes enchères apparaissent dès qu'un client initie un transfert — restez en ligne."}
            </TText>
          </View>
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={[
              styles.card,
              secsLeft(item) === 0 && !item.searching ? { opacity: 0.55 } : null,
              item.invited_for_current_round ? { borderColor: paybidColors.primary.base, borderWidth: 2 } : null,
            ]}
            onPress={() => {
              // 0s SANS searching = round mort (entre la fin et la décision
              // du moteur) — bloquer évite un rejet serveur certain.
              // 0s AVEC searching = recherche élargie, nouvelle fenêtre
              // imminente — l'offre reste enchérissable (BIDDING côté serveur).
              if (secsLeft(item) === 0 && !item.searching) { showToast(t("clean.offerExpired"), "error"); return; }
              setBidOpen(item); setFeePct("");
            }}
          >
            <View style={styles.cardTop}>
              <View style={styles.flag}><TText weight="bold">{item.beneficiary?.full_name?.[0] || "?"}</TText></View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <TText weight="extraBold" style={{ flexShrink: 1 }} numberOfLines={1}>{item.beneficiary?.full_name || "—"}</TText>
                  {item.invited_for_current_round ? (
                    <View style={styles.cityBadge}><Ionicons name="flash" size={11} color="white" /><TText variant="label" weight="bold" color="white" style={{ marginLeft: 3 }}>{t("paybidApp.guest")}</TText></View>
                  ) : item.same_city ? (
                    <View style={[styles.cityBadge, { backgroundColor: paybidColors.accent.base }]}><Ionicons name="location" size={11} color="white" /><TText variant="label" weight="bold" color="white" style={{ marginLeft: 3 }}>Ma ville</TText></View>
                  ) : agentCountry && String(item.destination_country || "").toUpperCase() !== agentCountry ? (
                    <View style={[styles.cityBadge, { backgroundColor: paybidColors.accent.light }]}><Ionicons name="earth" size={11} color="white" /><TText variant="label" weight="bold" color="white" style={{ marginLeft: 3 }}>Couverture</TText></View>
                  ) : secsLeft(item) != null && secsLeft(item)! <= 20 && secsLeft(item)! > 0 ? (
                    <View style={styles.soonBadge}><TText variant="label" weight="bold" color={paybidColors.accent.base}>Fin proche</TText></View>
                  ) : null}
                </View>
                <TText variant="caption" color={paybidColors.neutrals.textSecondary} numberOfLines={1}>
                  {countryName(item.destination_country)} · {modeLabel(item.delivery_mode)} · Round {Math.min(item.auction_round || 1, 5)}/5
                </TText>
              </View>
              {/* Chrono circulaire — signature maquette */}
              <View style={[styles.timerRing, secsLeft(item) != null && secsLeft(item)! <= 20 && secsLeft(item)! > 0 ? { borderColor: paybidColors.status.error } : null]}>
                <TText variant="label" weight="extraBold" color={paybidColors.accent.base}>
                  {secsLeft(item) != null ? `${Math.floor(secsLeft(item)! / 60)}:${String(secsLeft(item)! % 60).padStart(2, "0")}` : "—"}
                </TText>
              </View>
            </View>
            {/* Panneau interne beige — montant à remettre / taux */}
            <View style={styles.innerPanel}>
              <View style={{ flex: 1 }}>
                <TText variant="label" color={paybidColors.neutrals.textTertiary}>{t("paybidApp.amountToHand")}</TText>
                <TText serif weight="extraBold" color={paybidColors.accent.base} style={{ fontSize: 16 }}>{fmtRecv(item.receive_amount, item.destination_currency)}</TText>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <TText variant="label" color={paybidColors.neutrals.textTertiary}>Taux</TText>
                {item.best_bid_fee != null ? (
                  <TText weight="bold" color={paybidColors.status.error}>Meilleure : {Number(item.best_bid_fee).toFixed(2)}%</TText>
                ) : (
                  <TText weight="bold" color={paybidColors.accent.light}>{t("clean.toPropose")}</TText>
                )}
              </View>
            </View>
            <View style={styles.cardFoot}>
              <View style={{ flex: 1 }}>
                <TText variant="caption" color={paybidColors.neutrals.textSecondary}>
                  {item.searching
                    ? "Recherche élargie — nouvelle fenêtre imminente"
                    : (item.auction_round || 1) > 5
                      ? "Contre-enchère"
                      : `${modeLabel(item.delivery_mode)} · Round ${Math.min(item.auction_round || 1, 5)}/5`}
                </TText>
                <TText variant="label" color={paybidColors.neutrals.textTertiary} style={{ marginTop: 2 }}>
                  Le client envoie {fmtAmount(Number(item.send_amount), item.send_currency)} {ccy(item.send_currency || "EUR")}
                </TText>
              </View>
              <View style={[styles.bidCta, { backgroundColor: eligible && !(secsLeft(item) === 0 && !item.searching) ? paybidColors.accent.base : paybidColors.neutrals.textTertiary }]}>
                <Ionicons name={secsLeft(item) === 0 && !item.searching ? "time-outline" : "flash"} size={13} color={paybidColors.primary.base} />
                <TText variant="label" weight="extraBold" color="white" style={{ marginLeft: 4 }}>{secsLeft(item) === 0 && !item.searching ? t("tpl.expiredF") : t("tpl.bid")}</TText>
              </View>
            </View>
          </TouchableOpacity>
        )}
      />

      <CenteredModal visible={!!bidOpen} onClose={() => setBidOpen(null)} colors={paybidColors}>
          <View>
            {/* Titre modale + badge round — identifié en un coup d'œil */}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: spacing.md, paddingRight: 28 }}>
              <TText variant="subtitle" weight="extraBold" style={{ flexShrink: 1 }}>{t("paybidApp.transferOffer")}</TText>
              <View style={{ backgroundColor: paybidColors.overlays.primarySoft, borderRadius: radii.full, paddingHorizontal: 10, paddingVertical: 4 }}>
                <TText variant="label" weight="extraBold" color={paybidColors.primary.base}>{(bidOpen?.auction_round || 1) > 5 ? "Contre-enchère" : `Round ${Math.min(bidOpen?.auction_round || 1, 5)}/5`}</TText>
              </View>
              {/* Countdown LIVE dans la modale — l'agent voit la fenêtre se
                  fermer pendant qu'il remplit le formulaire (évite les
                  rejets « round terminé » côté serveur). */}
              {bidOpen && !bidOpen.searching && secsLeft(bidOpen) != null ? (
                <View style={{ backgroundColor: secsLeft(bidOpen)! <= 10 ? paybidColors.overlays.errorSoft : paybidColors.overlays.pendingSoft, borderRadius: radii.full, paddingHorizontal: 10, paddingVertical: 4 }}>
                  <TText variant="label" weight="extraBold" color={secsLeft(bidOpen)! <= 10 ? paybidColors.status.error : paybidColors.status.pending}>
                    {secsLeft(bidOpen)! > 0 ? `${secsLeft(bidOpen)}s` : t("tpl.expiredF")}
                  </TText>
                </View>
              ) : null}
            </View>
            {/* Bénéficiaire — avatar initiale + localisation */}
            <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: paybidColors.neutrals.background, borderRadius: radii.lg, padding: spacing.md, marginBottom: spacing.md }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: paybidColors.primary.base, alignItems: "center", justifyContent: "center" }}>
                <TText weight="extraBold" color="white" style={{ fontSize: 18 }}>{(bidOpen?.beneficiary?.full_name || "?")[0]}</TText>
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <TText weight="extraBold" numberOfLines={1}>{bidOpen?.beneficiary?.full_name || "Bénéficiaire"}</TText>
                <TText variant="caption" color={paybidColors.neutrals.textSecondary} numberOfLines={1}>
                  {bidOpen?.destination_city || bidOpen?.beneficiary?.city || "—"} · {countryName(bidOpen?.destination_country)} · {modeLabel(bidOpen?.delivery_mode)}
                </TText>
              </View>
            </View>
            {/* Montants — 2 colonnes : envoi | remise */}
            <View style={{ flexDirection: "row", gap: 8, marginBottom: spacing.md }}>
              <View style={{ flex: 1, backgroundColor: paybidColors.neutrals.background, borderRadius: radii.lg, padding: 12, alignItems: "center" }}>
                <TText variant="label" color={paybidColors.neutrals.textTertiary}>{t("clean.clientSends")}</TText>
                <TText weight="extraBold" color={paybidColors.primary.base} style={{ fontSize: 16, marginTop: 3 }} adjustsFontSizeToFit numberOfLines={1}>
                  {fmtAmount(Number(bidOpen?.send_amount), bidOpen?.send_currency)} {ccy(bidOpen?.send_currency || "EUR")}
                </TText>
              </View>
              <View style={{ flex: 1, backgroundColor: paybidColors.overlays.successSoft, borderRadius: radii.lg, padding: 12, alignItems: "center" }}>
                <TText variant="label" color={paybidColors.status.success}>{t("clean.youHand")}</TText>
                <TText weight="extraBold" color={paybidColors.status.success} style={{ fontSize: 16, marginTop: 3 }} adjustsFontSizeToFit numberOfLines={1}>
                  {fmtRecv(bidOpen?.receive_amount, bidOpen?.destination_currency)}
                </TText>
              </View>
            </View>
            {/* Concurrence — une ligne compacte */}
            {bidOpen?.best_bid_fee != null ? (
              <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: paybidColors.overlays.pendingSoft, borderRadius: radii.lg, paddingHorizontal: 12, paddingVertical: 8, marginBottom: spacing.md }}>
                <Ionicons name="flash" size={14} color={paybidColors.status.error} />
                <TText variant="label" weight="bold" color={paybidColors.status.error} style={{ marginLeft: 6, flex: 1 }}>
                  Meilleure offre : {Number(bidOpen.best_bid_fee).toFixed(2)}% — la vôtre doit être inférieure
                </TText>
              </View>
            ) : null}
            {/* Éligibilité — si l'agent ne peut pas enchérir : notice claire
                seule, le formulaire est masqué (modal épuré, pas de champs grisés) */}
            {!eligible && ineligibleReason ? (
              <View style={{ backgroundColor: paybidColors.overlays.errorSoft || "#F0E0D6", borderWidth: 1, borderColor: paybidColors.status.error, borderRadius: radii.lg, padding: spacing.md, marginBottom: spacing.md }}>
                <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 6 }}>
                  <Ionicons name="lock-closed" size={16} color={paybidColors.status.error} />
                  <TText variant="caption" weight="extraBold" color={paybidColors.status.error} style={{ marginLeft: 8 }}>{t("paybidApp.auctionUnavailable")}</TText>
                </View>
                <TText variant="caption" color={paybidColors.neutrals.textPrimary} style={{ lineHeight: 19 }}>{ineligibleReason}</TText>

                {/* Actions selon la cause — l'agent ne doit jamais rester bloqué sans chemin */}
                {!agentMe ? (
                  <Button title={t("paybidApp.retry")} variant="outline" icon="refresh" style={{ marginTop: spacing.md }} onPress={() => refreshAgentMe()} />
                ) : agentMe.has_overdue_transfer ? (
                  <Button title={t("paybidApp.fixLateTransfer")} icon="arrow-forward" style={{ marginTop: spacing.md, backgroundColor: paybidColors.primary.base }}
                    onPress={() => { setBidOpen(null); router.push("/paybid/(tabs)/transfers" as any); }} />
                ) : ["controller", "partner"].includes(agentMe.agent_type) ? null : ["suspended", "rejected"].includes(agentMe.status) || agentMe.suspended ? (
                  <Button title={t("paybidApp.contactSupport")} variant="outline" icon="chatbubble-ellipses-outline" style={{ marginTop: spacing.md }}
                    onPress={() => { setBidOpen(null); router.push("/support-chat" as any); }} />
                ) : validationReq === "sent" ? (
                  <View style={{ flexDirection: "row", alignItems: "center", marginTop: spacing.md, backgroundColor: paybidColors.overlays.successSoft, borderRadius: radii.lg, padding: 10 }}>
                    <Ionicons name="checkmark-circle" size={16} color={paybidColors.status.success} />
                    <TText variant="label" weight="bold" color={paybidColors.status.success} style={{ marginLeft: 6, flex: 1 }}>
                      Demande envoyée — vous serez notifié dès activation. Rouvrez ce modal dans quelques instants.
                    </TText>
                  </View>
                ) : (
                  <View style={{ gap: 8, marginTop: spacing.md }}>
                    <Button
                      title={validationReq === "sending" ? "Envoi…" : "Demander la validation de mon compte"}
                      icon="shield-checkmark-outline"
                      loading={validationReq === "sending"}
                      style={{ backgroundColor: paybidColors.primary.base }}
                      onPress={async () => {
                        if (validationReq !== "idle") return;
                        setValidationReq("sending");
                        try {
                          const { data } = await api.post("/agent/request-validation", {}, { __silent: true } as any);
                          setValidationReq("sent");
                          if (data?.already_approved) refreshAgentMe();
                        } catch (e: any) {
                          setValidationReq("idle");
                          setErr(apiError(e));
                        }
                      }}
                    />
                    <TouchableOpacity onPress={() => { setBidOpen(null); router.push("/support-chat" as any); }} style={{ alignSelf: "center", paddingVertical: 4 }}>
                      <TText variant="label" weight="semiBold" color={paybidColors.neutrals.textSecondary}>{t("paybidApp.questionSupport")}</TText>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            ) : null}
            {eligible ? (<>
            {/* Taux de commission — stepper −/+ façon maquette */}
            <TText variant="label" weight="extraBold" color={paybidColors.neutrals.textSecondary} style={{ marginBottom: 6 }}>{t("paybidApp.yourCommissionRate")}</TText>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: spacing.md }}>
              <TouchableOpacity
                style={styles.stepBtn}
                onPress={() => setFeePct((v) => Math.max(0.1, (parseFloat(v) || 1.5) - 0.1).toFixed(1))}
              >
                <Ionicons name="remove" size={18} color={paybidColors.accent.base} />
              </TouchableOpacity>
              <View style={styles.stepInput}>
                <TextInput
                  value={feePct}
                  onChangeText={(v) => {
                    // Pas d'auto-clamp vers le plafond client — ça révélait sa
                    // valeur. Le plafond reste interne : on valide à l'envoi.
                    setFeePct(v.replace(",", ".").replace(/[^0-9.]/g, ""));
                  }}
                  keyboardType="decimal-pad"
                  style={{ flex: 1, textAlign: "center", fontSize: 20, fontWeight: "800", color: paybidColors.neutrals.textPrimary, paddingVertical: 0 }}
                />
                <TText weight="extraBold" color={paybidColors.neutrals.textSecondary}>%</TText>
              </View>
              <TouchableOpacity
                style={[styles.stepBtn, { backgroundColor: paybidColors.accent.base }]}
                onPress={() => setFeePct((v) => ((parseFloat(v) || 1.5) + 0.1).toFixed(1))}
              >
                <Ionicons name="add" size={18} color="white" />
              </TouchableOpacity>
            </View>
            {/* Délai de remise — chips (maquette : 15/30/45/60 min) */}
            <TText variant="label" weight="extraBold" color={paybidColors.neutrals.textSecondary} style={{ marginBottom: 6 }}>{t("paybidApp.deliveryTime")}</TText>
            <View style={{ flexDirection: "row", gap: 8, marginBottom: spacing.md }}>
              {[15, 30, 45, 60].map((m) => {
                const on = eta === String(m);
                return (
                  <TouchableOpacity key={m} onPress={() => setEta(String(m))} style={[styles.etaChip, on && styles.etaChipOn]}>
                    <TText variant="label" weight="bold" color={on ? "white" : paybidColors.neutrals.textPrimary}>{m} min</TText>
                  </TouchableOpacity>
                );
              })}
            </View>
            {/* Gain estimé (maquette : ligne en bas, serif) */}
            {bidOpen?.receive_amount ? (
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.sm }}>
                <TText variant="caption" color={paybidColors.neutrals.textSecondary}>{t("paybidApp.estimatedGain")}</TText>
                <TText serif weight="extraBold" color={paybidColors.accent.base} style={{ fontSize: 18 }}>
                  {((parseFloat(feePct) || 0) / 100 * Number(bidOpen.receive_amount)).toLocaleString("fr-FR", { maximumFractionDigits: 0 })} {bidOpen.destination_currency}
                </TText>
              </View>
            ) : null}
            {err ? <TText color={paybidColors.status.error} style={{ marginBottom: 6 }}>{err}</TText> : null}
            {/* 3 actions : enchérir / accepter direct / décliner */}
            <View style={{ gap: spacing.md, marginTop: spacing.md }}>
              <Button title={t("paybidApp.bidNow")} disabled={!eligible || (bidOpen ? secsLeft(bidOpen) === 0 && !bidOpen.searching : false)} loading={busyAct === "bid"} onPress={submitBid} icon="flash" style={{ backgroundColor: paybidColors.primary.base }} />
              <Button
                title={t("paybidApp.acceptCapRate")}
                icon="checkmark-circle-outline"
                variant="outline"
                disabled={!eligible}
                loading={busyAct === "accept"}
                onPress={() => act("accept")}
              />
              <TouchableOpacity
                onPress={() => act("decline")}
                disabled={busyAct === "decline"}
                hitSlop={{ top: 8, bottom: 8, left: 16, right: 16 }}
                style={{ alignSelf: "center", paddingVertical: 6 }}
              >
                <TText color={paybidColors.neutrals.textSecondary} weight="semiBold">{busyAct === "decline" ? "Refus…" : "Décliner cette offre"}</TText>
              </TouchableOpacity>
            </View>
            </>) : (
              <TouchableOpacity
                onPress={() => act("decline")}
                disabled={busyAct === "decline"}
                hitSlop={{ top: 8, bottom: 8, left: 16, right: 16 }}
                style={{ alignSelf: "center", paddingVertical: 6, marginTop: spacing.sm }}
              >
                <TText color={paybidColors.neutrals.textSecondary} weight="semiBold">{busyAct === "decline" ? "Refus…" : "Décliner cette offre"}</TText>
              </TouchableOpacity>
            )}
          </View>
      </CenteredModal>

      {/* Modal de confirmation — enchère envoyée ou offre acceptée, données structurées */}
      <CenteredModal visible={!!commission} onClose={() => setCommission(null)} colors={paybidColors}>
          <View>
            <View style={{ alignItems: "center", marginBottom: spacing.md }}>
              <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: paybidColors.overlays.successSoft, alignItems: "center", justifyContent: "center" }}>
                <Ionicons name="checkmark-circle" size={44} color={paybidColors.status.success} />
              </View>
              <TText variant="subtitle" weight="extraBold" align="center" style={{ marginTop: 10 }}>{commission?.title || "Confirmé"}</TText>
            </View>
            <View style={{ backgroundColor: paybidColors.neutrals.background, borderRadius: radii.lg, padding: spacing.md }}>
              {(commission?.rows || []).map((r, i) => (
                <View key={i} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 8, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: paybidColors.neutrals.border }}>
                  <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ flex: 1 }}>{r.label}</TText>
                  <TText variant="caption" weight="extraBold" style={{ flexShrink: 1, textAlign: "right" }}>{r.value}</TText>
                </View>
              ))}
            </View>
            {commission?.note ? (
              <TText variant="label" color={paybidColors.neutrals.textTertiary} align="center" style={{ marginTop: 10 }}>{commission.note}</TText>
            ) : null}
            <Button title="J'ai compris" onPress={() => setCommission(null)} style={{ marginTop: spacing.md, backgroundColor: paybidColors.primary.base }} />
          </View>
      </CenteredModal>

      {/* Résultats d'enchère dédiés (maquettes) : « Offre remportée » quand le
          moteur m'assigne, « Offre surenchérie » quand un concurrent
          sous-coupe mon taux — tous deux poussés par le WS, pas par une
          action utilisateur. */}
      <CenteredModal visible={!!result} onClose={() => setResult(null)} colors={paybidColors}>
          <View style={{ alignItems: "center" }}>
            <View style={{ width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center", backgroundColor: result?.type === "won" ? paybidColors.overlays.successSoft : paybidColors.overlays.pendingSoft }}>
              <Ionicons name={result?.type === "won" ? "trophy" : "trending-down"} size={36} color={result?.type === "won" ? paybidColors.status.success : paybidColors.status.pending} />
            </View>
            <TText variant="subtitle" weight="extraBold" align="center" style={{ marginTop: 10 }}>
              {result?.type === "won" ? "Offre remportée !" : "Offre surenchérie"}
            </TText>
            <TText variant="caption" color={paybidColors.neutrals.textSecondary} align="center" style={{ marginTop: 6 }}>
              {result?.type === "won"
                ? "Le client vous a choisi — la remise vous est assignée. Retrouvez la mission dans l'onglet Transferts."
                : `Un concurrent propose ${Number(result?.data?.newFee || 0).toFixed(2)} % — votre taux : ${Number(result?.data?.myFee || 0).toFixed(2)} %. Vous pouvez surenchérir si le round est encore ouvert.`}
            </TText>
            {result?.type === "won" ? (
              <Button title="Voir la mission" icon="arrow-forward" onPress={() => { setResult(null); router.push("/paybid/(tabs)/transfers" as any); }} style={{ marginTop: spacing.md, alignSelf: "stretch", backgroundColor: paybidColors.primary.base }} />
            ) : (
              <>
                <Button title="Voir les offres" onPress={() => { setResult(null); load(); }} style={{ marginTop: spacing.md, alignSelf: "stretch", backgroundColor: paybidColors.primary.base }} />
                <TouchableOpacity onPress={() => setResult(null)} style={{ marginTop: 8, padding: 6 }}>
                  <TText variant="caption" color={paybidColors.neutrals.textTertiary}>Fermer</TText>
                </TouchableOpacity>
              </>
            )}
          </View>
      </CenteredModal>

      </WebShell>
    </SafeAreaView>
  );
}

const makeStyles = (c: typeof paybidColors) => StyleSheet.create({
  header: { padding: spacing.lg },
  liveBadge: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingVertical: 4, borderRadius: radii.full },
  liveDot: { width: 6, height: 6, borderRadius: 3 },
  tabsRow: { flexDirection: "row", gap: 8, paddingHorizontal: spacing.lg, marginBottom: 8 },
  tab: { flex: 1, paddingVertical: 10, borderRadius: radii.full, backgroundColor: c.neutrals.surface, borderWidth: 1.5, borderColor: c.neutrals.border, alignItems: "center" },
  tabActive: { backgroundColor: c.primary.base, borderColor: c.primary.base },
  card: { backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, padding: spacing.md, marginBottom: 10 },
  cardTop: { flexDirection: "row", alignItems: "center" },
  flag: { width: 40, height: 40, borderRadius: radii.full, backgroundColor: c.overlays.primarySoft, alignItems: "center", justifyContent: "center" },
  cityBadge: { flexDirection: "row", alignItems: "center", backgroundColor: c.primary.base, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radii.full },
  soonBadge: { backgroundColor: c.overlays.successSoft, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radii.full },
  infoBanner: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", backgroundColor: c.overlays.successSoft, borderRadius: radii.full, paddingHorizontal: 12, paddingVertical: 6, marginTop: 8 },
  timerRing: { width: 42, height: 42, borderRadius: 21, borderWidth: 2, borderColor: c.primary.base, alignItems: "center", justifyContent: "center", marginLeft: 8 },
  innerPanel: { flexDirection: "row", alignItems: "center", backgroundColor: c.overlays.accentSoft, borderRadius: radii.lg, padding: 12, marginTop: 10 },
  cardBody: { flexDirection: "row", justifyContent: "space-between", marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: c.neutrals.border },
  cardFoot: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: c.neutrals.border },
  bidCta: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 8, borderRadius: radii.full },
  empty: { alignItems: "center", padding: 40 },
  stepBtn: { width: 36, height: 36, borderRadius: radii.md, backgroundColor: c.overlays.accentSoft, alignItems: "center", justifyContent: "center" },
  stepInput: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderWidth: 1.5, borderColor: c.neutrals.border, borderRadius: radii.md, paddingVertical: 10 },
  etaChip: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: radii.full, borderWidth: 1, borderColor: c.neutrals.border, backgroundColor: c.neutrals.surface },
  etaChipOn: { backgroundColor: c.accent.base, borderColor: c.accent.base },
  modalBg: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  sheet: { backgroundColor: c.neutrals.surface, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg },
});
