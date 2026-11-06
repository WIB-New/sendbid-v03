import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, StyleSheet, FlatList, RefreshControl, TouchableOpacity, Alert } from "react-native";
import CenteredModal from "../../../src/components/CenteredModal";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../../src/components/TText";
import { Input } from "../../../src/components/Input";
import { paymentFeedback } from "../../../src/scanFeedback";
import { showToast } from "../../../src/toastBus";
import { Button } from "../../../src/components/Button";
import { api, apiError, wsUrl } from "../../../src/api";
import { PinGate } from "../../../src/components/PinGate";
import { useAuth } from "../../../src/store";
import { useThemedPaybidColors } from "../../../src/themeContext";
import { fmtAmount } from "../../../src/txLabels";
import { paybidColors } from "../../../src/paybidTheme";
import { spacing, radii } from "../../../src/theme";

const MODE_LABEL: Record<string, string> = { cash: "Espèces", bank: "Virement", momo: "Portefeuille mobile" };
const modeLabel = (m: string) => MODE_LABEL[String(m || "").toLowerCase()] || "Espèces";
const fmtRecv = (v: any, ccy: string) => `${Number(v || 0).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${ccy}`;

export default function PaybidAuctions() {
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const token = useAuth((s) => s.token);
  const [list, setList] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<"all" | "city">("city");
  const [bidOpen, setBidOpen] = useState<any | null>(null);
  const [feePct, setFeePct] = useState("1.50");
  const [eta, setEta] = useState("30");
  const [err, setErr] = useState<string | null>(null);
  const [wsAlive, setWsAlive] = useState(false);
  // Confirmation commission — données structurées (titre + lignes label/valeur)
  const [commission, setCommission] = useState<{ title: string; rows: { label: string; value: string }[]; note?: string } | null>(null);
  const [pinBidOpen, setPinBidOpen] = useState(false);
  const [pendingAccept, setPendingAccept] = useState(false);
  const [busyAct, setBusyAct] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const act = async (kind: "accept" | "decline") => {
    if (!bidOpen || busyAct) return;
    if (kind === "accept") { setPinBidOpen(true); setPendingAccept(true); return; } // PIN requis
    setBusyAct(kind);
    setErr(null);
    try {
      await api.post(`/agent/auctions/${bidOpen.id}/decline`);
      setBidOpen(null);
      load();
    } catch (e: any) {
      setErr(apiError(e));
    } finally {
      setBusyAct(null);
    }
  };

  // Appelé après validation PIN — acceptation directe de l'offre
  const doAccept = async () => {
    setPendingAccept(false);
    if (!bidOpen || busyAct) return;
    setBusyAct("accept");
    setErr(null);
    try {
      const { data } = await api.post(`/agent/auctions/${bidOpen.id}/accept`);
      paymentFeedback(); // bip + vibration : l'agent vient d'être assigné
      setBidOpen(null);
      setCommission({
        title: "Offre acceptée",
        rows: [
          { label: "Statut", value: "Vous êtes assigné à cette remise" },
          { label: "Taux de frais", value: `${Number(data?.fee_percent || bidOpen.fee_percent || 0).toFixed(2)} %` },
        ],
        note: "Retrouvez ce transfert dans l'onglet Transferts pour coordonner la remise.",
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
      const { data } = await api.get("/agent/auctions", { params: { only_same_city: filter === "city" } });
      const items = data || [];
      // Filtre « Ma ville » vide → bascule automatiquement sur « Toutes »
      // plutôt qu'une liste vide trompeuse (les offres d'autres villes
      // restent acceptables par l'agent).
      if (filter === "city" && items.length === 0) {
        const { data: all } = await api.get("/agent/auctions");
        setList(all || []);
        setFilter("all");
      } else {
        setList(items);
      }
    } catch (e: any) {
      setErr(e?.response?.data?.detail || "Impossible de charger les offres. Tirez pour réessayer.");
    } finally {
      setRefreshing(false);
    }
  }, [filter]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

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
    } else if (!live && list.length >= 0) {
      setBidOpen(null);
      showToast("Cette offre vient d'être prise par un autre agent ou a expiré.", "error");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list]);

  const submitBid = async () => {
    if (busyAct) return;
    setErr(null);
    // === CAP DUR CÔTÉ CLIENT ===
    // Spec : aucune offre supérieure au taux client (fee_percent du transfert).
    const clientMax = parseFloat(String(bidOpen?.fee_percent ?? 99));
    const proposed = parseFloat(feePct);
    if (isNaN(proposed) || proposed <= 0) {
      setErr("Saisissez un pourcentage valide (> 0).");
      return;
    }
    if (isNaN(clientMax) || proposed >= clientMax) {
      // Plafond MASQUÉ — l'agent ne doit jamais voir le % fixé par l'expéditeur.
      setErr("Offre refusée : votre proposition dépasse le plafond fixé pour ce transfert. Proposez moins.");
      return;
    }
    const etaNum = parseInt(eta, 10);
    const etaSafe = isNaN(etaNum) || etaNum < 1 ? 30 : Math.min(etaNum, 1440);
    if (!bidOpen?.id) {
      setErr("Offre expirée — fermez et rouvrez la carte.");
      return;
    }
    setBusyAct("bid");
    try {
      const { data } = await api.post(`/agent/auctions/${bidOpen.id}/bid`, { transfer_id: bidOpen.id, bid_fee_percent: proposed, eta_minutes: etaSafe });
      paymentFeedback(); // bip + vibration : enchère confirmée après PIN
      const c = data?.commission;
      const cur = c?.currency || bidOpen?.send_currency || "EUR";
      setCommission({
        title: "Offre envoyée",
        rows: [
          { label: "Votre taux", value: `${proposed.toFixed(2)} %` },
          { label: "Délai annoncé", value: `${etaSafe} min` },
          ...(c ? [
            { label: "Commission entreprise", value: `${Number(c.company_share).toFixed(2)} ${cur}` },
            { label: "Votre gain net si sélectionné", value: `${Number(c.agent_net).toFixed(2)} ${cur}` },
          ] : []),
        ],
        note: "L'attribution finale a lieu à la fin du round selon les autres offres.",
      });
      setBidOpen(null); load();
    } catch (e: any) { setErr(apiError(e)); }
    finally { setBusyAct(null); }
  };

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: paybidColors.neutrals.background }}>
      <View style={styles.header}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <TText variant="title" weight="extraBold">Offres en direct</TText>
          <View style={[styles.liveBadge, { backgroundColor: wsAlive ? paybidColors.status.success : paybidColors.neutrals.textTertiary }]}>
            <View style={[styles.liveDot, { backgroundColor: "white" }]} />
            <TText variant="label" weight="bold" color="white" style={{ marginLeft: 4 }}>{wsAlive ? "LIVE" : "Synchro…"}</TText>
          </View>
        </View>
        <TText variant="caption" color={paybidColors.neutrals.textSecondary}>Posez votre offre dans la fenêtre de 60s · Synchro temps réel</TText>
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
            <Ionicons name="flash-off-outline" size={36} color={paybidColors.neutrals.textTertiary} />
            <TText color={paybidColors.neutrals.textSecondary} align="center" style={{ marginTop: 8 }}>
              {"Aucune offre ouverte pour le moment.\nLes enchères apparaissent dès qu'un client initie un transfert — restez en ligne."}
            </TText>
          </View>
        }
        renderItem={({ item }) => (
          <TouchableOpacity style={styles.card} onPress={() => { setBidOpen(item); setFeePct(""); }}>
            <View style={styles.cardTop}>
              <View style={styles.flag}><TText weight="bold">{item.beneficiary?.full_name?.[0] || "?"}</TText></View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <TText weight="extraBold">{item.beneficiary?.full_name || "—"}</TText>
                <TText variant="caption" color={paybidColors.neutrals.textSecondary}>{item.destination_country} · {modeLabel(item.delivery_mode)}{item.vip_delivery ? " · VIP" : ""}</TText>
              </View>
              {item.same_city ? <View style={styles.cityBadge}><Ionicons name="location" size={12} color="white" /><TText variant="label" weight="bold" color="white" style={{ marginLeft: 4 }}>Ma ville</TText></View> : null}
            </View>
            <View style={styles.cardBody}>
              <View>
                <TText variant="label" color={paybidColors.neutrals.textTertiary}>Le client envoie</TText>
                <TText variant="title" weight="extraBold" color={paybidColors.primary.base}>{fmtAmount(Number(item.send_amount), item.send_currency)} {item.send_currency || "EUR"}</TText>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <TText variant="label" color={paybidColors.neutrals.textTertiary}>Le bénéficiaire reçoit</TText>
                <TText variant="title" weight="extraBold">{fmtRecv(item.receive_amount, item.destination_currency)}</TText>
              </View>
            </View>
            <View style={styles.cardFoot}>
              <TText variant="caption" color={paybidColors.neutrals.textSecondary}>Round {item.auction_round || 1}/5 · Enchère descendante</TText>
              <TText variant="caption" weight="bold" color={paybidColors.primary.base}>Enchérir →</TText>
            </View>
          </TouchableOpacity>
        )}
      />

      <CenteredModal visible={!!bidOpen && !pinBidOpen} onClose={() => setBidOpen(null)} colors={paybidColors}>
          <View>
            {/* Titre modale + badge round — identifié en un coup d'œil */}
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.sm }}>
              <TText variant="subtitle" weight="extraBold">Offre de transfert</TText>
              <View style={{ backgroundColor: paybidColors.overlays.primarySoft, borderRadius: radii.full, paddingHorizontal: 10, paddingVertical: 4 }}>
                <TText variant="label" weight="extraBold" color={paybidColors.primary.base}>Round {bidOpen?.auction_round || 1}/5</TText>
              </View>
            </View>
            {/* Bénéficiaire — avatar initiale + localisation */}
            <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: paybidColors.neutrals.background, borderRadius: radii.lg, padding: spacing.md, marginBottom: spacing.md }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: paybidColors.primary.base, alignItems: "center", justifyContent: "center" }}>
                <TText weight="extraBold" color="white" style={{ fontSize: 18 }}>{(bidOpen?.beneficiary?.full_name || "?")[0]}</TText>
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <TText weight="extraBold" numberOfLines={1}>{bidOpen?.beneficiary?.full_name || "Bénéficiaire"}</TText>
                <TText variant="caption" color={paybidColors.neutrals.textSecondary} numberOfLines={1}>
                  {bidOpen?.destination_city || bidOpen?.beneficiary?.city || "—"} · {bidOpen?.destination_country} · {modeLabel(bidOpen?.delivery_mode)}
                </TText>
              </View>
            </View>
            {/* Montants — 2 colonnes : envoi | remise */}
            <View style={{ flexDirection: "row", gap: 8, marginBottom: spacing.md }}>
              <View style={{ flex: 1, backgroundColor: paybidColors.neutrals.background, borderRadius: radii.lg, padding: 12, alignItems: "center" }}>
                <TText variant="label" color={paybidColors.neutrals.textTertiary}>Le client envoie</TText>
                <TText weight="extraBold" color={paybidColors.primary.base} style={{ fontSize: 16, marginTop: 3 }} adjustsFontSizeToFit numberOfLines={1}>
                  {fmtAmount(Number(bidOpen?.send_amount), bidOpen?.send_currency)} {bidOpen?.send_currency || "EUR"}
                </TText>
              </View>
              <View style={{ flex: 1, backgroundColor: paybidColors.overlays.successSoft, borderRadius: radii.lg, padding: 12, alignItems: "center" }}>
                <TText variant="label" color={paybidColors.status.success}>Vous remettez</TText>
                <TText weight="extraBold" color={paybidColors.status.success} style={{ fontSize: 16, marginTop: 3 }} adjustsFontSizeToFit numberOfLines={1}>
                  {fmtRecv(bidOpen?.receive_amount, bidOpen?.destination_currency)}
                </TText>
              </View>
            </View>
            {/* Concurrence — dynamique : meilleure offre en direct */}
            <View style={{ backgroundColor: paybidColors.overlays.pendingSoft, borderColor: paybidColors.status.pending, borderWidth: 1, borderRadius: 8, padding: 10, marginBottom: spacing.md }}>
              <TText variant="caption" weight="extraBold" color={paybidColors.overlays.onPendingSoft}>
                Enchère descendante — proposez votre taux le plus compétitif.
              </TText>
              {bidOpen?.best_bid_fee != null ? (
                <TText variant="label" weight="bold" color={paybidColors.status.error} style={{ marginTop: 4 }}>
                  ⚡ Meilleure offre actuelle : {Number(bidOpen.best_bid_fee).toFixed(2)}% — un autre agent propose moins. Votre offre doit être strictement inférieure.
                </TText>
              ) : (
                <TText variant="label" color={paybidColors.overlays.onPendingSoft} style={{ marginTop: 2 }}>
                  Aucune offre pour l'instant — vous pouvez être le premier.
                </TText>
              )}
            </View>
            {/* Champs compacts côte à côte — pro */}
            <View style={{ flexDirection: "row", gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Input
                  label="Votre taux (%)"
                  value={feePct}
                  onChangeText={(v) => {
                    // Pas d'auto-clamp vers le plafond client — ça révélait sa
                    // valeur. Le plafond reste interne : on valide à l'envoi.
                    setFeePct(v.replace(",", ".").replace(/[^0-9.]/g, ""));
                  }}
                  keyboardType="decimal-pad"
                  icon="trending-down-outline"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Input label="ETA (min)" value={eta} onChangeText={setEta} keyboardType="number-pad" icon="time-outline" />
              </View>
            </View>
            {err ? <TText color={paybidColors.status.error} style={{ marginBottom: 6 }}>{err}</TText> : null}
            {/* 3 actions : enchérir / accepter direct / décliner */}
            <Button title="Enchérir — envoyer mon offre" onPress={() => { setPendingAccept(false); setPinBidOpen(true); }} icon="flash" style={{ backgroundColor: paybidColors.primary.base }} />
            <Button
              title="Accepter au taux plafond"
              icon="checkmark-circle-outline"
              variant="outline"
              loading={busyAct === "accept"}
              onPress={() => act("accept")}
              style={{ marginTop: 8 }}
            />
            <TouchableOpacity
              onPress={() => act("decline")}
              disabled={busyAct === "decline"}
              style={{ alignSelf: "center", marginTop: 10 }}
            >
              <TText color={paybidColors.status.error} weight="semiBold">{busyAct === "decline" ? "Refus…" : "Décliner cette offre"}</TText>
            </TouchableOpacity>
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

      <PinGate
        visible={pinBidOpen}
        title="Confirmer votre offre"
        subtitle="Cette enchère vous engage — confirmez avec votre empreinte ou votre code PIN"
        onSuccess={() => { setPinBidOpen(false); pendingAccept ? doAccept() : submitBid(); }}
        onCancel={() => { setPinBidOpen(false); setPendingAccept(false); }}
        allowBiometric
      />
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
  cardBody: { flexDirection: "row", justifyContent: "space-between", marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: c.neutrals.border },
  cardFoot: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: c.neutrals.border },
  empty: { alignItems: "center", padding: 40 },
  modalBg: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  sheet: { backgroundColor: c.neutrals.surface, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg },
});
