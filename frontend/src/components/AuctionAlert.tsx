/**
 * AuctionAlert — popup globale PAYBID pour les invitations d'enchère.
 *
 * Monté dans app/paybid/_layout.tsx : le WebSocket /api/ws/agent reste
 * connecté quel que soit l'écran affiché (accueil, transferts, caisse…).
 * Quand le moteur d'enchères invite l'agent (event "auction_invite"), une
 * carte centrée s'affiche immédiatement avec les infos clés de l'offre :
 *   destination · montant · frais client · gain net estimé · temps restant
 *
 * - Dédupliqué par transfer_id : une seule popup par transfert et par session.
 * - Bouton "Enchérir" → route vers l'onglet Enchères (la logique métier
 *   d'enchérissement reste inchangée, côté écran auctions).
 * - Reconnexion automatique si le socket se ferme.
 */
import React, { useEffect, useRef, useState } from "react";
import { View, StyleSheet, TouchableOpacity, Vibration } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "./TText";
import CenteredModal from "./CenteredModal";
import { api, apiError, wsUrl } from "../api";
import { showToast } from "../toastBus";
import { useAuth } from "../store";
import { useThemedPaybidColors } from "../themeContext";
import { spacing, radii } from "../theme";

type Invite = {
  transfer_id: string;
  round?: number;
  destination_country?: string;
  destination_city?: string;
  send_amount?: number;
  client_fee_pct?: number;
  commission?: { agent_net?: number; client_fee_amount?: number };
  delivery_mode?: string;
  vip_delivery?: boolean;
  vip_express?: boolean;
  expires_in_sec?: number;
};

const RECONNECT_MS = 5000;

export default function AuctionAlert() {
  const paybidColors = useThemedPaybidColors();
  const router = useRouter();
  const token = useAuth((s) => s.token);
  const user = useAuth((s) => s.user);
  const [invite, setInvite] = useState<Invite | null>(null);
  const [remaining, setRemaining] = useState<number>(0);
  const seenRef = useRef<Set<string>>(new Set());
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const aliveRef = useRef(true);

  const isAgent = !!token && (user as any)?.role === "agent";

  // ── Connexion WebSocket globale (toute la session PAYBID) ──
  useEffect(() => {
    aliveRef.current = true;
    if (!isAgent) return;

    const connect = () => {
      if (!aliveRef.current) return;
      try {
        const ws = new WebSocket(wsUrl("/api/ws/agent", token!));
        wsRef.current = ws;
        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            if (msg.event === "auction_invite" && msg.transfer_id) {
              if (seenRef.current.has(msg.transfer_id)) return;
              seenRef.current.add(msg.transfer_id);
              setInvite(msg as Invite);
              setRemaining(msg.expires_in_sec || 60);
              try { Vibration.vibrate([0, 250, 120, 250]); } catch {}
            }
          } catch {}
        };
        const retry = () => {
          if (!aliveRef.current) return;
          retryRef.current = setTimeout(connect, RECONNECT_MS);
        };
        ws.onclose = retry;
        ws.onerror = () => { try { ws.close(); } catch {} };
      } catch {
        retryRef.current = setTimeout(connect, RECONNECT_MS);
      }
    };
    connect();

    return () => {
      aliveRef.current = false;
      if (retryRef.current) clearTimeout(retryRef.current);
      try { wsRef.current?.close(); } catch {}
    };
  }, [isAgent, token]);

  // ── Compte à rebours de la fenêtre d'enchère ──
  useEffect(() => {
    if (!invite || remaining <= 0) return;
    const t = setTimeout(() => setRemaining((r) => Math.max(0, r - 1)), 1000);
    return () => clearTimeout(t);
  }, [invite, remaining]);

  // Invite expirée → refermer la popup
  useEffect(() => {
    if (invite && remaining === 0) {
      const t = setTimeout(() => setInvite(null), 3000);
      return () => clearTimeout(t);
    }
  }, [invite, remaining]);

  // TOUS les hooks AVANT tout return conditionnel — un useState après
  // `if (!isAgent) return null` faisait crasher l'app au login
  // ("Rendered more hooks than during the previous render").
  const [busy, setBusy] = useState<string | null>(null);

  if (!isAgent) return null;

  const goAuctions = () => {
    setInvite(null);
    router.push("/paybid/(tabs)/auctions" as any);
  };

  const decline = async () => {
    if (!invite || busy) return;
    setBusy("decline");
    try {
      await api.post(`/agent/auctions/${invite.transfer_id}/decline`);
    } catch {}
    setBusy(null);
    setInvite(null);
  };

  const accept = async () => {
    if (!invite || busy) return;
    setBusy("accept");
    try {
      await api.post(`/agent/auctions/${invite.transfer_id}/accept`);
      setInvite(null);
      router.push("/paybid/(tabs)/transfers" as any);
    } catch (e: any) {
      setBusy(null);
      showToast(apiError(e), "error");
      setInvite(null);
      router.push("/paybid/(tabs)/auctions" as any);
    }
  };

  const comm = invite?.commission || {};
  const gainNet = comm.agent_net != null ? Number(comm.agent_net) : null;

  return (
    <CenteredModal
      visible={!!invite}
      onClose={() => setInvite(null)}
      colors={paybidColors as any}
      disableBackdropClose
    >
      {invite ? (
        <View style={{ alignItems: "center" }}>
          <LinearGradient
            colors={[paybidColors.primary.base, paybidColors.primary.dark]}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
            style={styles.badge}
          >
            <Ionicons name="flash" size={30} color="white" />
          </LinearGradient>

          <TText variant="subtitle" weight="extraBold" align="center" style={{ marginTop: spacing.sm }}>
            Nouvelle enchère disponible
          </TText>
          <TText variant="caption" color={paybidColors.neutrals.textSecondary} align="center" style={{ marginTop: 2 }}>
            Round {invite.round || 1} — expire dans {remaining}s
          </TText>

          <View style={[styles.infoCard, { borderColor: paybidColors.neutrals.border, backgroundColor: paybidColors.overlays?.primarySoft || "rgba(84,40,15,0.06)" }]}>
            <InfoRow icon="location" label="Destination"
              value={`${invite.destination_city ? invite.destination_city + ", " : ""}${invite.destination_country || "—"}`} colors={paybidColors} />
            <InfoRow icon="cash" label="Montant à remettre"
              value={`${Number(invite.send_amount || 0).toLocaleString("fr-FR")}`} colors={paybidColors} />
            {/* client_fee_pct jamais affiché à l'agent — seul le système connaît
                le pourcentage de l'expéditeur ; l'agent ne voit que son gain net. */}
            {gainNet != null ? (
              <InfoRow icon="trophy" label="Gain net estimé (80 %)"
                value={`~ ${gainNet.toFixed(2)} €`} colors={paybidColors} />
            ) : null}
            {invite.vip_delivery || invite.vip_express ? (
              <View style={styles.vipChip}>
                <Ionicons name="star" size={12} color="#F59E0B" />
                <TText variant="label" weight="extraBold" color="#F59E0B" style={{ marginLeft: 4 }}>LIVRAISON VIP</TText>
              </View>
            ) : null}
          </View>

          <TouchableOpacity onPress={goAuctions} activeOpacity={0.85} style={{ width: "100%", marginTop: spacing.md }}>
            <LinearGradient
              colors={["#FFA500", "#F59E0B"]}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
              style={styles.cta}
            >
              <Ionicons name="flash" size={18} color="white" />
              <TText weight="extraBold" color="white" style={{ marginLeft: 8 }}>Enchérir maintenant</TText>
            </LinearGradient>
          </TouchableOpacity>

          <View style={{ flexDirection: "row", gap: 8, width: "100%", marginTop: 8 }}>
            <TouchableOpacity onPress={accept} disabled={!!busy} activeOpacity={0.85} style={{ flex: 1 }}>
              <View style={[styles.cta2, { borderColor: paybidColors.status.success, backgroundColor: "transparent" }]}>
                <Ionicons name="checkmark" size={16} color={paybidColors.status.success} />
                <TText weight="extraBold" color={paybidColors.status.success} style={{ marginLeft: 6 }}>
                  {busy === "accept" ? "…" : "Accepter"}
                </TText>
              </View>
            </TouchableOpacity>
            <TouchableOpacity onPress={decline} disabled={!!busy} activeOpacity={0.85} style={{ flex: 1 }}>
              <View style={[styles.cta2, { borderColor: paybidColors.status.error, backgroundColor: "transparent" }]}>
                <Ionicons name="close" size={16} color={paybidColors.status.error} />
                <TText weight="extraBold" color={paybidColors.status.error} style={{ marginLeft: 6 }}>
                  {busy === "decline" ? "…" : "Décliner"}
                </TText>
              </View>
            </TouchableOpacity>
          </View>

          <TouchableOpacity onPress={() => setInvite(null)} style={{ marginTop: spacing.sm, padding: 8 }}>
            <TText variant="caption" weight="semiBold" color={paybidColors.neutrals.textTertiary}>Plus tard</TText>
          </TouchableOpacity>
        </View>
      ) : null}
    </CenteredModal>
  );
}

function InfoRow({ icon, label, value, colors }: any) {
  return (
    <View style={styles.infoRow}>
      <Ionicons name={icon} size={14} color={colors.primary.base} />
      <TText variant="caption" color={colors.neutrals.textSecondary} style={{ flex: 1, marginLeft: 8 }}>{label}</TText>
      <TText variant="caption" weight="extraBold">{value}</TText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { width: 60, height: 60, borderRadius: 30, alignItems: "center", justifyContent: "center" },
  infoCard: { width: "100%", borderWidth: 1, borderRadius: radii.lg, padding: 12, marginTop: spacing.md },
  infoRow: { flexDirection: "row", alignItems: "center", paddingVertical: 4 },
  vipChip: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", marginTop: 6, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: "rgba(245,158,11,0.12)" },
  cta: { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 14, borderRadius: radii.xl },
  cta2: { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 12, borderRadius: radii.xl, borderWidth: 1.5 },
});
