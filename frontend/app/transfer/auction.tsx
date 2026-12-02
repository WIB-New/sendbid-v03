/**
 * Offres en temps réel de nos meilleurs agents — Spec §8.
 * - Bandeau bleu dégradé, Tour [n]/5, icône LIVE, compteur 60s, message dynamique
 * - Animation cursor live + zone de défilement horizontal des offres reçues
 * - Bloc résultat final d'assignation (fond transparent, bordure discrète)
 * - Cas cash standard : retrait en agence, code à usage unique
 * - Actions : Détails du transfert, Aller à l'accueil, Support d'urgence
 */
import React, { useEffect, useRef, useState } from "react";
import { countryName } from "../../src/utils/countryNames";
import { showToast } from "../../src/toastBus";
import { t, useLocale } from "../../src/i18n";
import { View, StyleSheet, TouchableOpacity, ScrollView, Animated, Easing } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../src/components/Screen";
import { AgentLevelBadge } from "../../src/components/AgentLevelBadge";
import { TText } from "../../src/components/TText";
import { Button } from "../../src/components/Button";
import { api, wsUrl } from "../../src/api";
import { useAuth, useDraft } from "../../src/store";
import { colors, spacing, radii } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
const ROUND_DURATION = 60; // v13 — Spec utilisateur : 60s par tour (laisse plus de temps aux agents)

export default function LiveAuction() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const { transfer_id } = useLocalSearchParams<{ transfer_id: string }>();
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const wallet = useAuth((s) => s.wallet);
  const [bids, setBids] = useState<any[]>([]);
  const [secondsLeft, setSecondsLeft] = useState(ROUND_DURATION);
  const [round, setRound] = useState(1);
  const [roundEndedNoOffer, setRoundEndedNoOffer] = useState(false);
  const [status, setStatus] = useState("BIDDING");
  const [transfer, setTransfer] = useState<any>(null);
  const [loadErr, setLoadErr] = useState(false);
  const sendCcy = transfer?.send_currency || wallet?.currency || "EUR";
  const [assignedAgent, setAssignedAgent] = useState<any>(null);
  const cursorX = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0.5)).current;

  // Re-vérifie un statut d'échec avant de l'afficher : une enchère peut avoir
  // été relancée entre le broadcast/stockage de l'échec et la lecture.
  // Sans ce garde-fou, un signal périmé affiche "Enchère expirée" alors que
  // le transfert est reparti — puis un refresh montre le bon état.
  const verifyTerminalStatus = async (st: string) => {
    try {
      const r = await api.get(`/transfers/${transfer_id}`, { __silent: true } as any);
      const live = String(r.data?.status || "").toUpperCase();
      if (live === st) {
        setStatus(st as any);
        setTransfer(r.data);
      } else {
        // Statut périmé ignoré — le transfert a changé d'état depuis
        setTransfer(r.data);
      }
    } catch {
      // En cas d'erreur réseau, on applique quand même le signal reçu
      setStatus(st as any);
    }
  };

  // === Chargement initial + WebSocket ===
  useEffect(() => {
    if (!transfer_id) return;
    // Snapshot initial : si transfert déjà assigné/expiré, on calque le state directement
    api.get(`/transfers/${transfer_id}`, { __silent: true } as any).then(r => {
      const tr = r.data;
      setTransfer(tr);
      const st = String(tr?.status || "").toUpperCase();
      if (st === "AGENT_ASSIGNED" || st === "ASSIGNED" || st === "IN_PROGRESS" || st === "DELIVERED" || st === "COMPLETED") {
        setStatus("ASSIGNED");
        setAssignedAgent(tr?.assigned_agent || tr?.agent || null);
        // Si pas d'objet agent dans la réponse, on récupère via l'endpoint dédié
        if (!(tr?.assigned_agent || tr?.agent) && tr?.agent_id) {
          api.get(`/agents/${tr.agent_id}`, { __silent: true } as any).catch(() => null).then((ag) => ag && setAssignedAgent(ag.data));
        }
      } else if (st === "ABSORBED" || st === "EXPIRED") verifyTerminalStatus(st);
      else if (st === "BIDDING" && tr?.searching) setStatus("SEARCHING");
      else if (typeof tr?.auction_round === "number") setRound(tr.auction_round);
    }).catch(() => setLoadErr(true));
    api.get(`/transfers/${transfer_id}/bids`, { __silent: true } as any).then(r => setBids(r.data || [])).catch(() => {});

    let ws: WebSocket | null = null;
    (async () => {
      const token = await AsyncStorage.getItem("sb_token");
      const url = wsUrl(`/api/ws/auction/${transfer_id}`, token);
      ws = new WebSocket(url);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.event === "snapshot") setBids(msg.bids || []);
          else if (msg.event === "new_bid") {
            setBids(prev => [...prev.filter(b => b.id !== msg.bid.id), msg.bid].sort((a, b) => a.bid_fee_percent - b.bid_fee_percent));
            setRoundEndedNoOffer(false); // dès qu'une offre arrive, on masque l'état "fin de tour sans offre"
            // La mise en concurrence est masquée au client (arbitrage C6) :
            // pas de toast révélant les offres — les bids restent en state
            // pour la logique de relance/expiration.
          }
          else if (msg.event === "round_started") {
            // Un nouveau cycle démarre → on repasse en affichage live même
            // si l'enchère était en pause « recherche prolongée ».
            setStatus("BIDDING");
            if (typeof msg.round === "number") setRound(msg.round);
            setSecondsLeft(msg.duration_sec || ROUND_DURATION);
            setRoundEndedNoOffer(false);
          } else if (msg.event === "round_forced") {
            // Le serveur a interrompu le tour actuel suite à la demande "Contacter d'autres agents"
            if (typeof msg.next_round === "number") setRound(msg.next_round);
            setSecondsLeft(ROUND_DURATION);
            setRoundEndedNoOffer(false);
          } else if (msg.event === "round_ended" || msg.event === "round_completed") {
            // Fin de tour : si toujours aucune offre, on autorise le bouton "Contacter d'autres agents"
            setBids(prev => {
              if (prev.length === 0) setRoundEndedNoOffer(true);
              return prev;
            });
          } else if (msg.event === "round_ended_early") {
            // FAST-FINISH : tous les agents ont répondu et il y a au moins une offre satisfaisante.
            // On termine immédiatement le compteur visuel pour que l'utilisateur voie la sélection arriver.
            setSecondsLeft(0);
            // Affiche brièvement un état "Sélection en cours..." via une ré-utilisation du flag existant
            // (l'event agent_assigned arrivera juste après pour finaliser).
          } else if (msg.event === "agent_assigned") {
            setStatus("ASSIGNED");
            showToast("Un agent PAYBID a été assigné à votre transfert", "success");
            api.get(`/transfers/${transfer_id}`, { __silent: true } as any).then(r => {
              setTransfer(r.data);
              setAssignedAgent(r.data?.assigned_agent || r.data?.agent || null);
            }).catch(() => {});
          } else if (msg.event === "auction_expired") verifyTerminalStatus("EXPIRED");
          else if (msg.event === "auction_absorbed") verifyTerminalStatus("ABSORBED");
          else if (msg.event === "auction_searching") setStatus("SEARCHING");
        } catch {}
      };
    })();
    return () => { ws?.close(); };
  }, [transfer_id]);

  // === Tick countdown ===
  useEffect(() => {
    if (status !== "BIDDING") return;
    const i = setInterval(() => setSecondsLeft(s => Math.max(0, s - 1)), 1000);
    return () => clearInterval(i);
  }, [status]);

  // === Animation cursor (ligne live) ===
  useEffect(() => {
    if (status !== "BIDDING") return;
    Animated.loop(
      Animated.sequence([
        Animated.timing(cursorX, { toValue: 1, duration: 1800, easing: Easing.linear, useNativeDriver: false }),
        Animated.timing(cursorX, { toValue: 0, duration: 0, useNativeDriver: false }),
      ]),
    ).start();
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 800, useNativeDriver: false }),
        Animated.timing(pulse, { toValue: 0.5, duration: 800, useNativeDriver: false }),
      ]),
    ).start();
  }, [status]);

  if (!transfer) return <Screen title="Traitement de votre transfert" back>{loadErr
    ? <><TText>Impossible de charger le transfert — vérifiez votre connexion.</TText><Button title="Réessayer" variant="outline" onPress={() => { setLoadErr(false); api.get(`/transfers/${transfer_id}`, { __silent: true } as any).then(r => setTransfer(r.data)).catch(() => setLoadErr(true)); }} style={{ marginTop: 12 }} /></>
    : <TText>Chargement…</TText>}</Screen>;

  const pct = (secondsLeft / ROUND_DURATION) * 100;
  const isCash = transfer.delivery_mode === "cash";

  return (
    <Screen title="Traitement de votre transfert" back scroll={false} contentStyle={{ padding: 0 }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 120, paddingHorizontal: 10, paddingTop: 8 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {/* ======================= BANNIÈRE TRAITEMENT (mise en concurrence masquée — C6) ======================= */}
        {status === "BIDDING" ? (
          <LinearGradient colors={["#01155F", "#022a6b", "#052080"]} start={{x:0,y:0}} end={{x:1,y:1}} style={styles.banner}>
            <View style={styles.bannerHeader}>
              <View style={styles.tourBadge}>
                <Ionicons name="time-outline" size={14} color="white" />
                <TText variant="caption" weight="extraBold" color="white" style={{ marginLeft: 6, letterSpacing: 1.2 }}>
                  TRAITEMENT EN COURS
                </TText>
              </View>
              <Animated.View style={[styles.liveBadge, { opacity: pulse }]}>
                <View style={styles.liveDot} />
                <TText variant="caption" weight="extraBold" color="white" style={{ marginLeft: 6, letterSpacing: 1 }}>LIVE</TText>
              </Animated.View>
            </View>

            <View style={styles.countdownRow}>
              <TText weight="extraBold" color="white" style={styles.bigCountdown}>{secondsLeft}</TText>
              <TText variant="body" weight="semiBold" color="rgba(255,255,255,0.85)" style={{ marginLeft: 4, marginBottom: 6 }}>s</TText>
            </View>

            <TText variant="body" weight="semiBold" color="rgba(255,255,255,0.92)" align="center">
              Le transfert est en cours de traitement.
            </TText>

            {/* Animation cursor / ligne live discrète */}
            <View style={styles.cursorTrack}>
              <Animated.View style={[styles.cursorBar, { left: cursorX.interpolate({ inputRange: [0, 1], outputRange: ["0%", "92%"] }) }]} />
              <View style={[styles.cursorTrackInner, { width: `${pct}%` }]} />
            </View>
          </LinearGradient>
        ) : null}

        {/* ======================= BLOC DU MILIEU — INFOS CLIENT ======================= */}
        {status === "BIDDING" && transfer ? (
          <View style={styles.clientInfoCard}>
            <View style={styles.clientInfoHeader}>
              <View style={styles.clientAvatar}>
                <Ionicons name="person" size={18} color="white" />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <TText variant="label" color="rgba(255,255,255,0.78)" style={{ fontSize: 10, letterSpacing: 1 }}>CLIENT</TText>
                <TText variant="body" weight="extraBold" color="white" numberOfLines={1}>
                  {user?.first_name || ""} {user?.last_name || user?.full_name || ""}
                </TText>
              </View>
            </View>
            <View style={styles.clientInfoGrid}>
              <View style={styles.clientInfoCell}>
                <TText variant="label" color="rgba(255,255,255,0.7)" style={{ fontSize: 10 }}>Montant envoyé</TText>
                <TText variant="body" weight="extraBold" color="white" style={{ marginTop: 2 }}>
                  {Number(transfer.send_amount || 0).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} {sendCcy}
                </TText>
              </View>
              <View style={styles.clientInfoCell}>
                <TText variant="label" color="rgba(255,255,255,0.7)" style={{ fontSize: 10 }}>Frais</TText>
                <TText variant="body" weight="extraBold" color="#FCD34D" style={{ marginTop: 2 }}>
                  {Number(transfer.fee_percent || 0).toFixed(2)} %
                </TText>
              </View>
              <View style={styles.clientInfoCell}>
                <TText variant="label" color="rgba(255,255,255,0.7)" style={{ fontSize: 10 }}>Frais (montant)</TText>
                <TText variant="body" weight="extraBold" color="#FCD34D" style={{ marginTop: 2 }}>
                  {((Number(transfer.send_amount || 0) * Number(transfer.fee_percent || 0)) / 100).toFixed(2)} {sendCcy}
                </TText>
              </View>
            </View>
          </View>
        ) : null}

        {/* ======================= ÉTAT DE RECHERCHE (offres agents masquées au client) ======================= */}
        {status === "BIDDING" ? (
          <View style={styles.emptyBidsCard}>
            <Ionicons name="hourglass-outline" size={36} color={colors.neutrals.textTertiary} style={{ alignSelf: "center" }} />
            <TText variant="body" weight="extraBold" align="center" style={{ marginTop: spacing.sm }}>
              {roundEndedNoOffer ? "La recherche prend plus de temps que prévu" : "Traitement en cours…"}
            </TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 4, lineHeight: 16 }}>
              {roundEndedNoOffer
                ? "Aucun agent disponible n'a encore répondu.\nVous pouvez étendre la recherche à d'autres agents à proximité."
                : "Les agents disponibles dans le pays du bénéficiaire reçoivent votre demande.\nVous serez notifié dès qu'un agent est assigné."}
            </TText>
            {/* Bouton "Contacter d'autres agents" UNIQUEMENT à la fin d'un tour sans réponse */}
            {roundEndedNoOffer ? (
              <TouchableOpacity
                onPress={async () => {
                  try {
                    await api.post(`/transfers/${transfer.id}/next-round`, {}, { __silent: true } as any);
                    setRoundEndedNoOffer(false);
                    showToast("Recherche étendue — d'autres agents à proximité sont contactés.", "success");
                  } catch (e: any) {
                    showToast("Impossible d'étendre la recherche — réessayez.", "error");
                  }
                }}
                style={styles.forceRoundBtn}
              >
                <Ionicons name="megaphone" size={16} color="white" />
                <TText weight="extraBold" color="white" style={{ marginLeft: 8 }}>Contacter d&apos;autres agents à proximité</TText>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {/* ======================= RECHERCHE PROLONGÉE — jamais d'échec visible ======================= */}
        {status === "SEARCHING" ? (
          <View style={styles.emptyBidsCard}>
            <Ionicons name="time-outline" size={36} color={colors.primary.base} style={{ alignSelf: "center" }} />
            <TText variant="body" weight="extraBold" align="center" style={{ marginTop: spacing.sm }}>
              Recherche d&apos;un agent en cours
            </TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 4, lineHeight: 16 }}>
              Nous revenons vers vous dès qu&apos;un agent est assigné.{"\n"}
              Vous pouvez quitter cette page — vous serez notifié.
            </TText>
          </View>
        ) : null}

        {/* ======================= BLOC RÉSULTAT FINAL D'ASSIGNATION ======================= */}
        {status === "ASSIGNED" && (assignedAgent || transfer.assigned_agent) ? (
          <AssignmentBlock transfer={transfer} agent={assignedAgent || transfer.assigned_agent} router={router} isCash={isCash} />
        ) : null}

        {/* ABSORBED / EXPIRED states */}
        {status === "ABSORBED" || status === "EXPIRED" ? (
          <View style={[styles.banner, { backgroundColor: status === "ABSORBED" ? "#0B3D24" : "#3D1414" }]}>
            <Ionicons name={status === "ABSORBED" ? "shield-checkmark" : "alert-circle"} size={36} color="white" style={{ alignSelf: "center" }} />
            <TText variant="subtitle" weight="extraBold" color="white" align="center" style={{ marginTop: 10 }}>
              {status === "ABSORBED" ? "Pris en charge par la plateforme" : "Enchère expirée"}
            </TText>
            <TText variant="caption" color="rgba(255,255,255,0.85)" align="center" style={{ marginTop: 8, lineHeight: 18 }}>
              {status === "ABSORBED"
                ? "Aucun agent disponible dans les frais souhaités — SENDBID prend en charge votre transfert directement. Délai de remise étendu."
                : "Aucun agent n'a accepté votre transfert. Vous pouvez relancer avec des frais plus attractifs ou modifier les paramètres."}
            </TText>
            {status === "EXPIRED" ? (
              <TouchableOpacity
                style={{ marginTop: 14, backgroundColor: "white", paddingVertical: 10, paddingHorizontal: 22, borderRadius: radii.full, alignSelf: "center" }}
                onPress={async () => {
                  try {
                    setStatus("BIDDING");
                    await api.post(`/transfers/${transfer.id}/retry-auction`, {}, { __silent: true } as any);
                    showToast("Enchère relancée — les agents sont à nouveau invités.", "success");
                  } catch (e: any) {
                    setStatus("EXPIRED");
                    showToast(e?.response?.data?.detail || "Relance impossible", "error");
                  }
                }}
              >
                <TText weight="extraBold" color="#3D1414">Relancer l'enchère</TText>
              </TouchableOpacity>
            ) : null}
            {status === "EXPIRED" ? (
              <TouchableOpacity
                style={{ marginTop: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.5)", paddingVertical: 10, paddingHorizontal: 22, borderRadius: radii.full, alignSelf: "center" }}
                onPress={() => {
                  // "Modifier puis relancer" : on réhydrate le brouillon avec les
                  // données du transfert expiré → l'utilisateur ajuste les frais
                  // ou le bénéficiaire dans le récap, puis confirme (PIN) ce qui
                  // crée un NOUVEAU transfert et relance une enchère propre.
                  useDraft.getState().setDraft({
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
                    beneficiary: transfer.beneficiary,
                    beneficiary_id: transfer.beneficiary?.id,
                    delivery_mode: transfer.delivery_mode || "cash",
                  });
                  router.push("/transfer/recap" as any);
                }}
              >
                <TText weight="extraBold" color="white">Modifier puis relancer</TText>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {/* ======================= ACTIONS SUPPLÉMENTAIRES ======================= */}
        <View style={styles.actions}>
          <Button title={t("transferFlow.details")} icon="document-text-outline" variant="outline"
            onPress={() => router.push({ pathname: "/transfer/[id]" as any, params: { id: transfer.id } })} />
          <TouchableOpacity onPress={() => router.replace("/(tabs)")} style={styles.linkRow}>
            <Ionicons name="home-outline" size={16} color={colors.primary.base} />
            <TText weight="semiBold" color={colors.primary.base} style={{ marginLeft: 6 }}>Aller à l&apos;accueil</TText>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.push("/support" as any)} style={styles.linkRow}>
            <Ionicons name="warning-outline" size={16} color={colors.status.error} />
            <TText weight="semiBold" color={colors.status.error} style={{ marginLeft: 6 }}>Contacter le support en urgence</TText>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </Screen>
  );
}

// === Bloc résultat assignation ===
function AssignmentBlock({ transfer, agent, router, isCash }: any) {
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const sendCcy = transfer?.send_currency || "EUR";
  const agentPhone = agent?.phone || transfer?.agent_phone;
  const callAgent = () => {
    if (!agentPhone) {
      showToast("Cet agent n'a pas de numéro de téléphone public — utilisez le chat ou WhatsApp.", "error");
      return;
    }
    router.push({
      pathname: "/transfer/call",
      params: { transfer_id: transfer?.id, phone: agentPhone, name: agent?.full_name || "Agent PAYBID" },
    });
  };

  return (
    <View style={styles.assignBlock}>
      <View style={styles.assignTopRow}>
        <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.overlays.primarySoft, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="checkmark-circle" size={24} color={colors.status.success} />
        </View>
        <View style={{ flex: 1, marginLeft: 10 }}>
          <TText variant="label" color={colors.neutrals.textSecondary} style={{ letterSpacing: 0.3 }}>VOTRE TRANSFERT A ÉTÉ CONFIÉ À</TText>
          <TText variant="subtitle" weight="extraBold">@{agent?.profile_id || agent?.id?.slice(0, 8) || "agent"}</TText>
        </View>
      </View>

      <View style={{ marginTop: 14, gap: 8 }}>
        <Row label="Frais à payer" value={`${Number(transfer.fee_amount || 0).toFixed(2)} ${sendCcy} (${Number(transfer.fee_percent || 0).toFixed(2)}%)`} icon="cash-outline" />
        <Row label="Agence" value={agent?.agency_name || "—"} icon="business-outline" />
        <Row label="Adresse" value={agent?.agency_address || "—"} icon="location-outline" />
        <Row label="Ville" value={`${agent?.city || ""}${agent?.country_code ? ` · ${countryName(agent.country_code)}` : ""}`} icon="navigate-outline" />
        <Row label="Responsable" value={agent?.full_name || "—"} icon="person-outline" />
        <Row label="Téléphone" value={agent?.phone || "—"} icon="call-outline" last />
      </View>

      <TouchableOpacity onPress={callAgent} style={[styles.callBtn, !agentPhone && { opacity: 0.55 }]}>
        <Ionicons name="call" size={18} color="white" />
        <TText weight="extraBold" color="white" style={{ marginLeft: 8 }}>
          {agentPhone ? "Appeler l'agent" : "Appel indisponible"}
        </TText>
      </TouchableOpacity>
      {!agentPhone ? (
        <TText variant="label" color={colors.neutrals.textTertiary} align="center" style={{ marginTop: 4 }}>
          Contactez l&apos;agent via le chat du transfert ou WhatsApp
        </TText>
      ) : null}

      {/* Cas retrait standard cash */}
      {isCash ? (
        <View style={styles.subBlock}>
          <TText variant="caption" weight="extraBold" color={colors.neutrals.textSecondary} style={{ letterSpacing: 0.5, marginBottom: 8 }}>
            RETRAIT EN AGENCE
          </TText>
          <Row label="Montant à retirer" value={`${Number(transfer.receive_amount).toLocaleString("fr-FR")} ${transfer.destination_currency}`} icon="wallet-outline" />
          <Row label="Statut" value="Disponible · paiement confirmé" tint={colors.status.success} icon="checkmark-circle-outline" />
          <View style={styles.reminderBox}>
            <Ionicons name="notifications-outline" size={14} color={colors.status.info} />
            <TText variant="label" color={colors.neutrals.textSecondary} style={{ marginLeft: 8, flex: 1 }}>
              Rappels automatiques envoyés à l&apos;expéditeur et au bénéficiaire.
            </TText>
          </View>
        </View>
      ) : null}

    </View>
  );
}

function Row({ label, value, tint, icon, last }: any) {
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  return (
    <View style={[styles.row, !last && styles.rowSep]}>
      {icon ? <Ionicons name={icon} size={16} color={colors.neutrals.textSecondary} style={{ marginRight: 8 }} /> : null}
      <TText variant="label" color={colors.neutrals.textSecondary} style={{ flex: 1 }}>{label}</TText>
      <TText variant="caption" weight="extraBold" color={tint || colors.neutrals.textPrimary}>{value}</TText>
    </View>
  );
}

// === Carte agent détaillée — affichée pendant la phase BIDDING pour chaque offre reçue ===
function AgentBidCard({ bid, transfer, isBest }: any) {
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const sendCcy = transfer?.send_currency || "EUR";
  const fxRate = Number(bid?.fx_rate || transfer?.fx_rate || 1) || 1;
  const receiveAmount = Number(transfer?.send_amount || 0) * fxRate;
  const feeAmount = (Number(transfer?.send_amount || 0) * Number(bid?.bid_fee_percent || 0)) / 100;
  const rating = Number(bid?.agent_rating || 4.5);
  const completed = Number(bid?.agent_completed_transfers || bid?.completed_count || 0);
  const distanceKm = bid?.agent_distance_km;
  const etaMin = Number(bid?.eta_minutes || bid?.travel_minutes || 0);
  const deliveryMode = transfer?.delivery_mode || "cash";
  const modeLabel: Record<string, string> = { cash: "Cash", bank: "Banque", momo: "Mobile Money" };
  const stars = Array.from({ length: 5 }).map((_, i) => i < Math.round(rating));

  return (
    <View style={[styles.agentCard, isBest && styles.agentCardBest]}>
      {isBest ? (
        <View style={styles.bestBadge}>
          <Ionicons name="trophy" size={11} color="white" />
          <TText variant="label" weight="extraBold" color="white" style={{ marginLeft: 4, fontSize: 10, letterSpacing: 0.8 }}>MEILLEURE OFFRE</TText>
        </View>
      ) : null}
      {/* En-tête : pseudo + profile id + score */}
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <View style={styles.agentAvatar}>
          <Ionicons name="person" size={20} color={colors.primary.base} />
        </View>
        <View style={{ flex: 1, marginLeft: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
            <TText variant="body" weight="extraBold" color={colors.neutrals.textPrimary} numberOfLines={1} style={{ flexShrink: 1 }}>
              @{bid?.agent_pseudonym || bid?.agent_name || "Agent"}
            </TText>
            <AgentLevelBadge
              level={bid?.agent_level}
              rating={rating}
              transfersCount={completed}
              compact
            />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", marginTop: 2 }}>
            <TText variant="caption" color={colors.neutrals.textSecondary}>{bid?.agent_profile_id || `PB${(bid?.agent_id || "").slice(0, 6).toUpperCase()}`}</TText>
            <TText variant="caption" color={colors.neutrals.textTertiary} style={{ marginHorizontal: 6 }}>•</TText>
            <View style={{ flexDirection: "row" }}>
              {stars.map((on, i) => (
                <Ionicons key={i} name={on ? "star" : "star-outline"} size={11} color={colors.status.pending} />
              ))}
            </View>
            <TText variant="caption" weight="bold" color={colors.neutrals.textSecondary} style={{ marginLeft: 4 }}>{rating.toFixed(1)}</TText>
          </View>
          <TText variant="label" color={colors.neutrals.textTertiary} style={{ marginTop: 2 }}>
            {completed} transferts complétés
          </TText>
        </View>
        <View style={styles.feeBadge}>
          <TText variant="caption" color={colors.neutrals.textSecondary} style={{ fontSize: 10 }}>{t("transferFlow.fees")}</TText>
          <TText variant="subtitle" weight="extraBold" color={colors.primary.base}>{Number(bid.bid_fee_percent).toFixed(2)}%</TText>
        </View>
      </View>

      {/* Grille détails : taux, montant reçu, frais agent (% + montant), délai, méthode, proximité */}
      <View style={styles.detailGrid}>
        <DetailCell label="Taux de change" value={`1 ${sendCcy} = ${fxRate.toFixed(2)}`} icon="trending-up" />
        <DetailCell label="Montant reçu" value={`${receiveAmount.toLocaleString("fr-FR", { maximumFractionDigits: 0 })} ${transfer?.destination_currency || ""}`} icon="cash" highlight />
        <DetailCell label="Frais (montant)" value={`${(feeAmount * fxRate).toLocaleString("fr-FR", { maximumFractionDigits: 0 })} ${transfer?.destination_currency || ""}`} icon="card" />
        <DetailCell label="Délai remise" value={etaMin > 0 ? `~${etaMin} min` : "—"} icon="time" />
        <DetailCell label="Mode" value={modeLabel[deliveryMode] || deliveryMode} icon="briefcase" />
        <DetailCell
          label="Proximité"
          value={distanceKm != null ? `${Number(distanceKm).toFixed(1)} km` : "—"}
          sublabel={etaMin > 0 ? `Itinéraire ${Math.round(etaMin / 2)} min` : undefined}
          icon="location"
        />
      </View>
    </View>
  );
}

function DetailCell({ label, value, sublabel, icon, highlight }: any) {
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  return (
    <View style={[styles.detailCell, highlight && styles.detailCellHighlight]}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Ionicons name={icon} size={11} color={colors.neutrals.textSecondary} />
        <TText variant="label" color={colors.neutrals.textSecondary} style={{ marginLeft: 4, fontSize: 10 }}>{label}</TText>
      </View>
      <TText variant="caption" weight="extraBold" color={highlight ? colors.primary.base : colors.neutrals.textPrimary} style={{ marginTop: 2 }}>{value}</TText>
      {sublabel ? <TText variant="label" color={colors.neutrals.textTertiary} style={{ fontSize: 9, marginTop: 1 }}>{sublabel}</TText> : null}
    </View>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
  banner: { borderRadius: radii.xxl, padding: spacing.lg, marginTop: spacing.sm, overflow: "hidden", shadowColor: "#022a6b", shadowOpacity: 0.3, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 8 },
  bannerHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  tourBadge: { flexDirection: "row", alignItems: "center", backgroundColor: c.accent.base + "40", borderWidth: 1, borderColor: c.accent.base, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  liveBadge: { flexDirection: "row", alignItems: "center", backgroundColor: "rgba(239,68,68,0.92)", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "white" },
  countdownRow: { flexDirection: "row", alignItems: "flex-end", justifyContent: "center", marginTop: 18, marginBottom: 6 },
  bigCountdown: { fontSize: 72, lineHeight: 78, includeFontPadding: false },
  cursorTrack: { height: 5, backgroundColor: "rgba(255,255,255,0.18)", borderRadius: 3, marginTop: 16, position: "relative", overflow: "hidden" },
  cursorTrackInner: { height: 5, backgroundColor: "rgba(16,185,129,0.9)", borderRadius: 3 },
  cursorBar: { position: "absolute", top: -3, width: 12, height: 12, borderRadius: 6, backgroundColor: c.accent.base, shadowColor: c.accent.base, shadowOpacity: 0.7, shadowRadius: 6 },
  bidChip: { flexDirection: "row", alignItems: "center", backgroundColor: "rgba(255,255,255,0.12)", borderWidth: 1, borderColor: "rgba(255,255,255,0.25)", borderRadius: radii.lg, paddingHorizontal: 12, paddingVertical: 8, minWidth: 120 },
  bidChipDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: c.accent.base },

  assignBlock: { borderWidth: 1, borderColor: c.neutrals.border, borderRadius: radii.xxl, padding: spacing.lg, marginTop: spacing.md, backgroundColor: "transparent" },
  assignTopRow: { flexDirection: "row", alignItems: "center" },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 8 },
  rowSep: { borderBottomWidth: 1, borderBottomColor: "rgba(0,0,0,0.04)" },
  callBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", backgroundColor: c.accent.base, paddingVertical: 12, borderRadius: 999, marginTop: 14 },
  subBlock: { marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: c.neutrals.border },
  reminderBox: { flexDirection: "row", alignItems: "center", backgroundColor: c.overlays.infoSoft, padding: 10, borderRadius: radii.lg, marginTop: 8 },

  actions: { marginTop: spacing.xl, gap: 10 },
  linkRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 8 },

  // === Aucune offre reçue ===
  emptyBidsCard: { backgroundColor: c.neutrals.surface, borderWidth: 1, borderColor: c.neutrals.border, borderRadius: radii.xxl, padding: spacing.lg, marginTop: spacing.md },
  forceRoundBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", backgroundColor: c.primary.base, paddingVertical: 12, borderRadius: radii.lg, marginTop: spacing.md },

  // === Bloc Milieu — Infos Client (entre bannière et cartes agent) ===
  clientInfoCard: {
    backgroundColor: "#0F1F4E",
    borderRadius: radii.lg,
    padding: spacing.sm,
    marginTop: spacing.sm,
    borderWidth: 1,
    borderColor: "rgba(61,82,213,0.45)",
  },
  clientInfoHeader: { flexDirection: "row", alignItems: "center", marginBottom: 6 },
  clientAvatar: { width: 28, height: 28, borderRadius: 14, backgroundColor: "#052080", alignItems: "center", justifyContent: "center" },
  clientInfoGrid: { flexDirection: "row", borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.12)", paddingTop: 6 },
  clientInfoCell: { flex: 1, alignItems: "flex-start", paddingHorizontal: 3 },
  agentCard: { backgroundColor: c.neutrals.surface, borderWidth: 1, borderColor: c.neutrals.border, borderRadius: radii.lg, padding: 10, marginBottom: 8, position: "relative" },
  agentCardBest: { borderColor: c.primary.base, borderWidth: 2 },
  bestBadge: { position: "absolute", top: -8, left: 10, flexDirection: "row", alignItems: "center", backgroundColor: c.primary.base, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999 },
  agentAvatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: c.overlays.primarySoft, alignItems: "center", justifyContent: "center" },
  feeBadge: { alignItems: "flex-end", paddingLeft: 6 },
  detailGrid: { flexDirection: "row", flexWrap: "wrap", marginTop: 6, marginHorizontal: -2 },
  detailCell: { width: "33.33%", paddingHorizontal: 2, paddingVertical: 3 },

  detailCellHighlight: { /* mise en relief subtile */ },
});
