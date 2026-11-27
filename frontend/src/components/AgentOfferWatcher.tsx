/**
 * AgentOfferWatcher — popup global des offres d'enchère PAYBID.
 *
 * Monté dans le layout des tabs : écoute le WS /api/ws/agent quelle que soit
 * la page affichée. Quand une invitation d'enchère arrive, un popup s'affiche
 * par-dessus l'écran courant (accueil, transferts, gestion…) avec le détail
 * de l'offre et un compte à rebours de 60 s — bouton « Enchérir » → onglet Offres.
 *
 * Suppression du bruit : pas de popup quand l'agent est déjà sur l'écran
 * Offres (il la voit dans la liste), ni pour une offre déjà ignorée.
 */
import React, { useEffect, useRef, useState } from "react";
import { View, TouchableOpacity, StyleSheet } from "react-native";
import { useRouter, usePathname } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import CenteredModal from "./CenteredModal";
import { TText } from "./TText";
import { api, wsUrl } from "../api";
import { useAuth } from "../store";
import { useThemedPaybidColors } from "../themeContext";
import { paybidColors as staticColors } from "../paybidTheme";
import { spacing, radii } from "../theme";
import { formatMoney } from "../utils/money";

const ROUND_SECONDS = 60;

export default function AgentOfferWatcher() {
  const paybidColors = useThemedPaybidColors();
  const token = useAuth((s) => s.token);
  const role = (useAuth((s) => s.user) as any)?.role;
  const router = useRouter();
  const pathname = usePathname();
  const [offer, setOffer] = useState<any | null>(null);
  const [now, setNow] = useState(Date.now());
  const shownRef = useRef<Set<string>>(new Set());
  const wsRef = useRef<WebSocket | null>(null);

  const isAgent = ["agent", "super_agent", "agent_admin"].includes(role || "");
  const onAuctionsScreen = (pathname || "").includes("auctions");
  const onAuthScreen = /\/(login|signup)$/.test(pathname);
  useEffect(() => { shownRef.current.clear(); setOffer(null); }, [token]);

  // Horloge locale pour le countdown du popup
  useEffect(() => {
    if (!offer) return;
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, [offer]);

  // Auto-fermeture quand le round est expiré
  useEffect(() => {
    if (offer && secsLeft() <= 0) setOffer(null);
  }, [now, offer]);

  useEffect(() => {
    setOffer(null);
    if (!token || !isAgent || onAuctionsScreen || onAuthScreen) return;
    let alive = true;
    let retry: any = null;
    const connect = () => {
      if (!alive) return;
      try {
        const ws = new WebSocket(wsUrl("/api/ws/agent", token));
        wsRef.current = ws;
        ws.onmessage = async (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            if (msg.event !== "auction_invite" && msg.event !== "round_started") return;
            if (onAuctionsScreen) return; // déjà visible dans la liste
            const { data } = await api.get("/agent/auctions", { __silent: true } as any);
            const items = Array.isArray(data) ? data : [];
            const found = items.find((it: any) => it.id === msg.transfer_id);
            if (!alive || !found) return;
            const key = `${found.id}:${found.auction_round || 1}`;
            if (shownRef.current.has(key)) return;
            shownRef.current.add(key);
            setOffer(found);
            setNow(Date.now());
          } catch {}
        };
        ws.onclose = () => { if (alive) retry = setTimeout(connect, 8000); };
        ws.onerror = () => { try { ws.close(); } catch {} };
      } catch {
        if (alive) retry = setTimeout(connect, 8000);
      }
    };
    connect();
    return () => {
      alive = false;
      if (retry) clearTimeout(retry);
      try { wsRef.current?.close(); } catch {}
    };
  }, [token, isAgent, onAuctionsScreen, onAuthScreen]);

  const secsLeft = () => {
    if (!offer?.bidding_started_at) return ROUND_SECONDS;
    const dl = new Date(offer.bidding_started_at).getTime() + (offer.auction_round || 1) * ROUND_SECONDS * 1000;
    return Math.max(0, Math.round((dl - now) / 1000));
  };

  if (!offer) return null;

  return (
    <CenteredModal visible onClose={() => setOffer(null)} colors={paybidColors} maxWidth={400}>
      <View style={{ alignItems: "center", paddingTop: 4 }}>
        <View style={[styles.iconWrap, { backgroundColor: paybidColors.overlays.pendingSoft }]}>
          <Ionicons name="flash" size={30} color={paybidColors.status.pending} />
        </View>
        <TText variant="subtitle" weight="extraBold" style={{ marginTop: 10 }}>
          Nouvelle offre{offer.auction_round > 1 ? ` — round ${offer.auction_round}` : ""}
        </TText>
        <View style={[styles.chip, { backgroundColor: secsLeft() <= 15 ? paybidColors.status.error : paybidColors.status.pending }]}>
          <Ionicons name="time-outline" size={14} color="white" />
          <TText variant="label" weight="extraBold" color="white" style={{ marginLeft: 4 }}>{secsLeft()}s</TText>
        </View>
      </View>
      <View style={[styles.card, { borderColor: paybidColors.neutrals.border }]}>
        {[
          { l: "Montant à remettre", v: `${formatMoney(offer.receive_amount || 0)} ${offer.destination_currency || ""}` },
          { l: "Envoyé par le client", v: `${formatMoney(offer.send_amount || 0)} ${offer.send_currency || ""}` },
          { l: "Destination", v: `${(offer.beneficiary?.city || "—")} · ${offer.destination_country || ""}` },
          { l: "Mode", v: offer.delivery_mode === "cash" ? "Espèces" : offer.delivery_mode || "—" },
          offer.best_bid_fee != null ? { l: "Meilleure offre", v: `${Number(offer.best_bid_fee).toFixed(2)} %` } : null,
        ].filter(Boolean).map((r: any) => (
          <View key={r.l} style={styles.row}>
            <TText variant="caption" color={paybidColors.neutrals.textSecondary}>{r.l}</TText>
            <TText variant="body" weight="bold">{r.v}</TText>
          </View>
        ))}
      </View>
      <TouchableOpacity
        style={[styles.cta, { backgroundColor: paybidColors.primary.base }]}
        onPress={() => { setOffer(null); router.push("/paybid/(tabs)/auctions" as any); }}
      >
        <Ionicons name="hammer" size={18} color="white" />
        <TText weight="extraBold" color="white" style={{ marginLeft: 8 }}>Enchérir maintenant</TText>
      </TouchableOpacity>
      <TouchableOpacity style={{ alignSelf: "center", marginTop: 10, padding: 6 }} onPress={() => setOffer(null)}>
        <TText variant="caption" color={paybidColors.neutrals.textSecondary}>Plus tard</TText>
      </TouchableOpacity>
    </CenteredModal>
  );
}

const styles = StyleSheet.create({
  iconWrap: { width: 56, height: 56, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
  chip: { flexDirection: "row", alignItems: "center", borderRadius: radii.full, paddingHorizontal: 10, paddingVertical: 4, marginTop: 8 },
  card: { borderWidth: 1, borderRadius: radii.lg, padding: spacing.md, marginTop: spacing.md },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 5 },
  cta: { flexDirection: "row", alignItems: "center", justifyContent: "center", borderRadius: radii.full, paddingVertical: 13, marginTop: spacing.md },
});
