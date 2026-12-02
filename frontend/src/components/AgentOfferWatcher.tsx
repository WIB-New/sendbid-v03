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
import { countryName } from "../utils/countryNames";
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
  const [pending, setPending] = useState<any[]>([]);
  const [now, setNow] = useState(Date.now());
  const shownRef = useRef<Set<string>>(new Set());
  const wsRef = useRef<WebSocket | null>(null);

  const isAgent = ["agent", "super_agent", "agent_admin"].includes(role || "");
  const onAuctionsScreen = (pathname || "").includes("auctions");
  const onAuthScreen = /\/(login|signup|onboarding)$/.test(pathname);
  useEffect(() => { shownRef.current.clear(); setOffer(null); setPending([]); }, [token]);
  useEffect(() => {
    if (offer || !pending.length) return;
    const [next, ...rest] = pending;
    setPending(rest);
    if (next.popupDeadline > Date.now()) { setOffer(next); setNow(Date.now()); }
  }, [offer, pending]);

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
    setOffer(null); setPending([]);
    if (!token || !isAgent || onAuctionsScreen || onAuthScreen) return;
    let alive = true;
    let retry: any = null;
    const refresh = async (transferId?: string) => {
      try {
        const [{ data }, { data: me }] = await Promise.all([
          api.get("/agent/auctions", { __silent: true } as any),
          api.get("/agent/me", { __silent: true } as any),
        ]);
        if (!alive) return;
        const agent = me?.agent;
        if (!agent || ["controller", "partner"].includes(agent.agent_type) || ["pending_verification", "rejected", "suspended"].includes(agent.status) || agent.suspended || Number(agent.kyc_tier || 0) < 3 || agent.has_overdue_transfer) {
          setOffer(null); setPending([]); return;
        }
        const items = Array.isArray(data) ? data : [];
        const time = Date.now();
        const fresh: any[] = [];
        for (const item of items) {
          if (transferId ? item.id !== transferId : !item.invited_for_current_round) continue;
          const key = `${item.id}:${item.auction_round || 1}`;
          if (shownRef.current.has(key)) continue;
          const started = Date.parse(item.bidding_started_at || "");
          const deadline = item.round_expires_in_sec != null
            ? time + Number(item.round_expires_in_sec) * 1000
            : Number.isFinite(started) ? started + (item.auction_round || 1) * ROUND_SECONDS * 1000 : time + ROUND_SECONDS * 1000;
          if (!Number.isFinite(deadline) || deadline <= time) continue;
          shownRef.current.add(key);
          fresh.push({ ...item, popupDeadline: deadline });
        }
        setOffer((current: any) => current && items.some((item: any) => item.id === current.id && item.auction_round === current.auction_round) ? current : null);
        setPending((current) => [...current.filter((entry) => items.some((item: any) => item.id === entry.id && item.auction_round === entry.auction_round)), ...fresh]);
      } catch {}
    };
    const poll = setInterval(() => refresh(), 15000);
    refresh();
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
            if (msg.transfer_id) await refresh(msg.transfer_id);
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
      clearInterval(poll);
      if (retry) clearTimeout(retry);
      try { wsRef.current?.close(); } catch {}
    };
  }, [token, isAgent, onAuctionsScreen, onAuthScreen]);

  const secsLeft = () => {
    return Math.max(0, Math.ceil(((offer?.popupDeadline || now) - now) / 1000));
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
          { l: "Destination", v: `${(offer.beneficiary?.city || "—")} · ${countryName(offer.destination_country) || ""}` },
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
