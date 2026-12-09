/**
 * /paybid/(tabs)/account.tsx — Onglet "Gestion" (PAYBID v02).
 *
 * Structure (de haut en bas) :
 *   - En-tête "Mon agence" + soldes CAISSE (espèces) / PORTEFEUILLE MOBILE
 *   - Alerte seuil 20 % : quand la caisse tombe à 20 % du float du matin,
 *     une demande de réapprovisionnement est envoyée AUTOMATIQUEMENT au
 *     partenaire de zone (1×/jour, sans action manuelle) + bandeau visible.
 *   - "Besoin en caisse" / "Besoin en wallet" → demandes poussées au
 *     partenaire de zone (réservé au niveau agence : un guichet ne peut pas
 *     demander de recharge — compte commun, item 4).
 *   - "Mon encours" : avance plateforme → demande via /paybid/loan-request.
 *   - "Guichets" : liste des guichets ; un clic = opérations de ce guichet
 *     uniquement (le solde est unique et partagé — pas de solde par guichet).
 *   - "Dashboard du jour" : encaissé / décaissé / rechargé du jour +
 *     ventilation par guichet.
 *   - "Mouvements" : encaissements / décaissements.
 *   - "Opérations en Caisse" : Encaisser / Décaisser / Règlement / Déclaration.
 */
import React, { useCallback, useState } from "react";
import { t, useLocale } from "../../../src/i18n";
import { View, StyleSheet, ScrollView, RefreshControl, TouchableOpacity } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { useAutoRefresh } from "../../../src/hooks/useAutoRefresh";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../../src/components/TText";
import { Button } from "../../../src/components/Button";
import CenteredModal from "../../../src/components/CenteredModal";
import { api, apiError } from "../../../src/api";
import { useAuth } from "../../../src/store";
import { paybidColors } from "../../../src/paybidTheme";
import { spacing, radii } from "../../../src/theme";
import { formatMoney, maskMoney, ccy } from "../../../src/utils/money";
import { useThemedPaybidColors } from "../../../src/themeContext";
import WebShell from "../../../src/components/WebShell";

const LOW_CASH_RATIO = 0.2;
const todayKey = () => new Date().toISOString().slice(0, 10);
const isToday = (d?: string) => !!d && new Date(d).toISOString().slice(0, 10) === todayKey();

export default function PaybidAccount() {
  useLocale((st) => st.locale);
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const wallet = useAuth((s) => s.wallet);
  const [refreshing, setRefreshing] = useState(false);
  const [showBalance, setShowBalance] = useState(true);
  const [floatData, setFloatData] = useState<any>({ balance: 0, currency: "XOF", agency_name: "—" });
  const [movements, setMovements] = useState<any[]>([]);
  const [operations, setOperations] = useState<any[]>([]);
  const [agencyOps, setAgencyOps] = useState<any[]>([]);
  const [detail, setDetail] = useState<any | null>(null);
  const [guichets, setGuichets] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [lowCashAlert, setLowCashAlert] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [agentType, setAgentType] = useState<string>((user as any)?.agent_type || "");

  const isSuperAgent = (user as any)?.role === "super_agent"
    || (user as any)?.agent_type === "super_agent"
    || (user as any)?.role === "agency_manager"
    || (user as any)?.role === "agent_admin";
  // Responsable + contrôleur + partenaire de zone : accès monitoring
  // (le partenaire supervise en lecture les guichets de sa zone).
  const canMonitor = isSuperAgent || ["super_agent", "agency", "controller", "partner"].includes(agentType);
  // Seul le responsable agit (création guichet, demandes caisse)
  const canManage = isSuperAgent || ["super_agent", "agency"].includes(agentType);
  const canOperate = !!agentType && !["controller", "partner"].includes(agentType);

  const load = useCallback(async () => {
    setRefreshing(true);
    setLoadError(null);
    try {
      const promises: Promise<any>[] = [
        api.get("/agent/float", { __silent: true } as any),
        api.get("/agent/float/movements?limit=50", { __silent: true } as any),
        api.get("/agent/transfers?limit=5", { __silent: true } as any),
        api.get("/agent/cash-recharge", { __silent: true } as any).catch(() => ({ data: { items: [] } })),
        api.get("/agent/me", { __silent: true } as any).catch(() => ({ data: null })),
      ];
      // cashboxes/operations renvoient 403 pour un simple guichet — le catch absorbe.
      // __silent: empêche le toast d'erreur intercepteur (l'échec est attendu).
      promises.push(api.get("/agent/agency/cashboxes", { __silent: true } as any).catch(() => ({ data: { cashboxes: [] } })));
      promises.push(api.get("/agent/agency/operations?limit=200", { __silent: true } as any).catch(() => ({ data: { items: [] } })));
      const [floatR, movR, opR, reqR, meR, cashboxR, agencyOpsR] = await Promise.all(promises);
      if (meR?.data?.agent?.agent_type) setAgentType(meR.data.agent.agent_type);
      const items = floatR.data?.items || [];
      const main = items[0] || { balance: 0, currency: "XOF" };
      setFloatData({
        balance: main.balance || 0,
        currency: main.currency || "XOF",
        agency_name: (user as any)?.agency_name || "Mon agence",
      });
      const movs = movR.data?.items || [];
      setMovements(movs);
      setOperations(opR.data?.items || opR.data || []);
      setRequests(reqR.data?.items || []);
      if (cashboxR) setGuichets(cashboxR.data?.cashboxes || []);
      if (agencyOpsR) setAgencyOps(agencyOpsR.data?.items || []);

      // ── Seuil 20 % — float du matin ≈ solde actuel − mouvements du jour ──
      const balance = Number(main.balance || 0);
      const dayNet = movs
        .filter((m: any) => isToday(m.created_at))
        .reduce((acc: number, m: any) => acc + (Number(m.amount_signed ?? m.amount ?? 0) || 0), 0);
      const morningFloat = balance - dayNet;
      if (canManage && morningFloat > 0 && balance <= morningFloat * LOW_CASH_RATIO) {
        const needed = Math.max(0, morningFloat - balance);
        const flag = `pb_replenish_${todayKey()}`;
        setLowCashAlert(
          `Caisse sous le seuil de 20 % (${formatMoney(balance, main.currency)} sur un float de ${formatMoney(morningFloat, main.currency)}). Une demande de réapprovisionnement est transmise automatiquement au partenaire de zone.`
        );
        // Envoi automatique 1×/jour — zéro action manuelle (item 5)
        try {
          const already = await AsyncStorage.getItem(flag);
          if (!already && needed > 0) {
            await api.post("/agent/cash-recharge", {
              amount: needed,
              method: "cash",
              kind: "cash",
              target: "zone_partner",
              auto: true,
              note: "Réapprovisionnement automatique — seuil 20 % atteint",
            }, { __silent: true } as any);
            await AsyncStorage.setItem(flag, "1");
          }
        } catch {}
      } else {
        setLowCashAlert(null);
      }
    } catch (e: any) {
      setLoadError(e?.response ? apiError(e) : "Impossible de charger les données de l'agence. Tirez pour réessayer.");
    } finally { setRefreshing(false); }
  }, [user, isSuperAgent, canManage]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useAutoRefresh(load, 20000);

  // ── Dashboard du jour ──
  const dashSource = canMonitor ? agencyOps : movements;
  const todayMovs = dashSource.filter((m: any) => isToday(m.created_at));
  const dayIn = todayMovs.reduce((a: number, m: any) => a + Math.max(0, Number(m.amount_signed ?? m.amount ?? 0)), 0);
  const dayOut = todayMovs.reduce((a: number, m: any) => a + Math.max(0, -Number(m.amount_signed ?? m.amount ?? 0)), 0);
  const dayReload = todayMovs
    .filter((m: any) => (m.type || m.movement_type) === "declare")
    .reduce((a: number, m: any) => a + Math.abs(Number(m.amount_signed ?? m.amount ?? 0)), 0);
  // Ventilation par guichet (compte commun, attribution par opération)
  const perGuichet: Record<string, { name: string; total: number }> = {};
  if (canMonitor) {
    for (const m of todayMovs) {
      const name = m.agent_name || "Guichet";
      const cur = perGuichet[m.agent_id || name] || { name, total: 0 };
      cur.total += Math.abs(Number(m.amount_signed ?? m.amount ?? 0));
      perGuichet[m.agent_id || name] = cur;
    }
  }

  const pendingReqs = requests.filter((r: any) => r.status !== "verified" && r.status !== "rejected").length;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: paybidColors.neutrals.background }} edges={["top", "left", "right"]}>
      <WebShell background={paybidColors.neutrals.background} maxWidth={640}>
      <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />} contentContainerStyle={{ padding: spacing.lg }}>
        <TText variant="title" weight="extraBold" style={{ marginBottom: spacing.md }}>Mon agence</TText>

        {loadError ? (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle" size={16} color={paybidColors.status.error} />
            <TText variant="caption" color={paybidColors.status.error} style={{ flex: 1, marginLeft: 8 }}>{loadError}</TText>
          </View>
        ) : null}

        {/* Alerte seuil 20 % — item 5 */}
        {lowCashAlert ? (
          <View style={styles.alertBox}>
            <Ionicons name="warning" size={16} color={paybidColors.overlays.onPendingSoft} />
            <TText variant="caption" color={paybidColors.overlays.onPendingSoft} style={{ flex: 1, marginLeft: 8 }}>{lowCashAlert}</TText>
          </View>
        ) : null}

        {/* Soldes — caisse physique + portefeuille mobile */}
        <View style={styles.cashCard}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <TText variant="caption" weight="extraBold" color="white" numberOfLines={1} style={{ flex: 1 }}>{floatData.agency_name}</TText>
            <View style={{ backgroundColor: "rgba(255,255,255,0.15)", borderRadius: radii.full, paddingHorizontal: 8, paddingVertical: 3, marginLeft: 8 }}>
              <TText variant="caption" color="rgba(255,255,255,0.85)" style={{ fontSize: 10 }}>ID: {(user as any)?.profile_id || ((user as any)?.id?.slice(0, 8)) || "—"}</TText>
            </View>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", marginTop: 14 }}>
            <Ionicons name="cash-outline" size={14} color="rgba(255,255,255,0.78)" style={{ marginRight: 6 }} />
            <TText variant="caption" weight="bold" color="rgba(255,255,255,0.78)" style={{ letterSpacing: 1, flex: 1 }}>
              CAISSE — ESPÈCES · COMPTE COMMUN
            </TText>
            <TouchableOpacity onPress={() => setShowBalance((v) => !v)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name={showBalance ? "eye" : "eye-off"} size={15} color="rgba(255,255,255,0.78)" />
            </TouchableOpacity>
          </View>
          <TText weight="extraBold" color="white" style={{ fontSize: 28, marginTop: 4, letterSpacing: 0.3 }} numberOfLines={1} adjustsFontSizeToFit>
            {showBalance ? formatMoney(floatData.balance, floatData.currency) : maskMoney(floatData.currency)}
          </TText>

          <View style={styles.walletLine}>
            <View style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
              <Ionicons name="phone-portrait-outline" size={13} color="rgba(255,255,255,0.7)" style={{ marginRight: 6 }} />
              <TText variant="caption" weight="bold" color="rgba(255,255,255,0.7)" style={{ letterSpacing: 1 }}>
                PORTEFEUILLE MOBILE
              </TText>
            </View>
            <TText weight="extraBold" color="white" style={{ fontSize: 16 }} numberOfLines={1}>
              {showBalance ? formatMoney(wallet?.balance || 0, wallet?.currency || "EUR") : maskMoney(wallet?.currency || "EUR")}
            </TText>
          </View>
        </View>

        {/* Demandes — responsable uniquement (guichet et contrôleur exclus) */}
        {canManage ? (
          <View style={styles.row3}>
            <ColorBtn icon="cash-outline" color={paybidColors.accent.base} label={t("paybidApp.cashNeed")} onPress={() => router.push("/paybid/cash-recharge?kind=cash" as any)} />
            <ColorBtn icon="wallet-outline" color={paybidColors.status.success} label={t("paybidApp.walletNeed")} onPress={() => router.push("/paybid/cash-recharge?kind=wallet" as any)} />
          </View>
        ) : (
          <View style={styles.infoBox}>
            <Ionicons name="information-circle" size={16} color={paybidColors.primary.base} />
            <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ flex: 1, marginLeft: 8 }}>
              Caisse et wallet communs à l&apos;agence — recharges gérées par le responsable.
            </TText>
          </View>
        )}

        {/* Mon encours — avance plateforme */}
        {canManage ? (
          <TouchableOpacity style={styles.encoursRow} activeOpacity={0.7} onPress={() => router.push("/paybid/loan-request" as any)}>
            <View style={[styles.encoursIcon, { backgroundColor: "rgba(245,158,11,0.14)" }]}>
              <Ionicons name="card-outline" size={18} color={paybidColors.status.pending} />
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <TText weight="extraBold" style={{ fontSize: 13 }}>Mon encours</TText>
              <TText variant="caption" color={paybidColors.neutrals.textSecondary}>
                Avance de la plateforme à l&apos;agence — ex. avance du matin remboursée en fin de journée
              </TText>
            </View>
            <TText variant="caption" weight="extraBold" color={paybidColors.primary.base}>Demander</TText>
            <Ionicons name="chevron-forward" size={14} color={paybidColors.neutrals.textTertiary} style={{ marginLeft: 4 }} />
          </TouchableOpacity>
        ) : null}

        {/* Opérations en Caisse — actions quotidiennes en premier */}
        {canOperate ? <>
        <SectionHeader label={t("paybidApp.cashOps")} />
        <View style={styles.opsGrid}>
          <OpTile icon="arrow-down-circle" color={paybidColors.status.success} label="Encaisser" hint="Recharger un compte client" onPress={() => router.push("/paybid/agency/cashin" as any)} />
          <OpTile icon="arrow-up-circle" color={paybidColors.status.error} label="Payer un transfert" hint="Retrait ou transfert cash" onPress={() => router.push("/paybid/agency/cashout" as any)} />
          <OpTile icon="business" color={paybidColors.status.pending} label={t("paybidApp.hqSettlement")} hint="Reverser le fonds de caisse" onPress={() => router.push("/paybid/float" as any)} />
          <OpTile icon="document-text" color={paybidColors.accent.base} label={t("paybidApp.cashDeclaration")} hint="Nouvelle entrée en caisse" onPress={() => router.push("/paybid/cash" as any)} />
        </View>
        </> : null}

        {/* Suivi des demandes vers le partenaire de zone */}
        {canMonitor && requests.length > 0 ? (
          <>
            <SectionHeader label={`Demandes en cours${pendingReqs ? ` (${pendingReqs})` : ""}`} />
            {requests.slice(0, 4).map((r: any) => (
              <View key={r.id} style={styles.reqRow}>
                <Ionicons
                  name={r.kind === "wallet" ? "wallet-outline" : "cash-outline"}
                  size={16} color={paybidColors.primary.base}
                />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <TText weight="semiBold" style={{ fontSize: 12 }}>
                    {r.kind === "wallet" ? "Besoin en wallet" : "Besoin en caisse"} — {formatMoney(r.amount || 0, r.currency || floatData.currency)}
                  </TText>
                  <TText variant="caption" color={paybidColors.neutrals.textSecondary}>
                    {r.created_at ? new Date(r.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—"}
                    {r.auto ? " · automatique" : ""}
                  </TText>
                </View>
                <View style={[styles.statusChip, { backgroundColor: statusColor(r.status) + "1A" }]}>
                  <TText variant="caption" weight="extraBold" color={statusColor(r.status)} style={{ fontSize: 10 }}>
                    {statusLabel(r.status)}
                  </TText>
                </View>
              </View>
            ))}
          </>
        ) : null}

        {/* Guichets — chaque guichet a son compte, sa caisse, ses opérations */}
        {canMonitor ? (
          <>
            <SectionHeader label="Collaborateurs" onSeeAll={() => router.push("/paybid/agency/guichets" as any)} seeAllLabel="Gérer" />
            {guichets.length === 0 ? <EmptyRow text="Aucun collaborateur rattaché" /> : (
              guichets.map((cb: any, idx: number) => (
                <TouchableOpacity
                  key={cb.id}
                  testID={`paybid-guichet-${idx}`}
                  onPress={() => router.push(`/paybid/cashbox/${cb.id}` as any)}
                  style={styles.cashboxRow}
                  activeOpacity={0.7}
                >
                  <View style={[styles.cashboxIcon, { backgroundColor: cb.available ? "rgba(16,185,129,0.15)" : "rgba(156,163,175,0.15)" }]}>
                    <Ionicons name="person" size={18} color={cb.available ? paybidColors.status.success : paybidColors.neutrals.textTertiary} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <TText weight="extraBold" style={{ fontSize: 13 }}>{`Collaborateur ${idx + 1}`}</TText>
                    <TText variant="caption" color={paybidColors.neutrals.textSecondary}>
                      {cb.full_name || "—"} · {cb.city || "—"}
                    </TText>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={paybidColors.neutrals.textTertiary} style={{ marginLeft: 4 }} />
                </TouchableOpacity>
              ))
            )}
          </>
        ) : null}

        {/* Dashboard du jour */}
        <SectionHeader label={t("paybidApp.dailyDashboard")} onSeeAll={canMonitor ? () => router.push("/paybid/agency-ops" as any) : undefined} seeAllLabel="Consolidé" />
        <View style={styles.dashCard}>
          <DashKpi label={t("paybidApp.cashedIn")} value={dayIn} currency={floatData.currency} color={paybidColors.status.success} icon="arrow-down" />
          <DashKpi label={t("paybidApp.cashedOut")} value={dayOut} currency={floatData.currency} color={paybidColors.status.error} icon="arrow-up" />
          <DashKpi label={t("paybidApp.recharged")} value={dayReload} currency={floatData.currency} color={paybidColors.accent.base} icon="add-circle" />
        </View>
        {canMonitor && Object.keys(perGuichet).length > 0 ? (
          <View style={{ marginTop: 6 }}>
            {Object.values(perGuichet).map((g) => (
              <View key={g.name} style={styles.perRow}>
                <TText variant="caption" weight="semiBold" style={{ flex: 1 }}>{g.name}</TText>
                <TText variant="caption" weight="extraBold">{formatMoney(g.total, floatData.currency)}</TText>
              </View>
            ))}
          </View>
        ) : null}

        {/* Mouvements — encaissements / décaissements */}
        <SectionHeader label="Mouvements" onSeeAll={() => router.push("/paybid/movements" as any)} />
        {movements.length === 0 ? <EmptyRow text="Aucun mouvement récent" /> : movements.slice(0, 5).map((m: any) => {
          const sign = Number(m.amount_signed || m.amount || 0);
          return (
            <TouchableOpacity key={m.id || `${m.created_at}-${m.amount}`} onPress={() => setDetail(m)} style={styles.histRow} activeOpacity={0.7}>
              <View style={[styles.histIcon, { backgroundColor: sign >= 0 ? paybidColors.overlays.successSoft : paybidColors.overlays.errorSoft }]}>
                <Ionicons name={sign >= 0 ? "arrow-down" : "arrow-up"} size={16} color={sign >= 0 ? paybidColors.status.success : paybidColors.status.error} />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <TText weight="semiBold" style={{ fontSize: 13 }} numberOfLines={1}>
                  {movementLabel(m)}
                  {m.agent_name ? ` · ${m.agent_name}` : ""}
                </TText>
                <TText variant="caption" color={paybidColors.neutrals.textSecondary}>
                  {m.created_at ? new Date(m.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : ""}
                </TText>
              </View>
              <TText weight="extraBold" color={sign >= 0 ? paybidColors.status.success : paybidColors.status.error} style={{ fontSize: 12 }}>
                {sign >= 0 ? "+" : ""}{formatMoney(Math.abs(sign), m.currency || floatData.currency)}
              </TText>
              <Ionicons name="chevron-forward" size={14} color={paybidColors.neutrals.textTertiary} style={{ marginLeft: 4 }} />
            </TouchableOpacity>
          );
        })}

        {/* Mes opérations (transferts) */}
        <SectionHeader label={t("paybidApp.myOps")} onSeeAll={() => router.push("/paybid/(tabs)/transfers" as any)} />
        {operations.length === 0 ? <EmptyRow text="Aucune opération récente" /> : operations.slice(0, 5).map((op: any) => (
          <TouchableOpacity key={op.id || op._id || `${op.created_at}-${op.amount}`} onPress={() => router.push(`/paybid/transfer/${op.id}` as any)} style={styles.histRow} activeOpacity={0.7}>
            <View style={[styles.histIcon, { backgroundColor: paybidColors.overlays.primarySoft }]}>
              <Ionicons name="paper-plane" size={16} color={paybidColors.primary.base} />
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <TText weight="semiBold" style={{ fontSize: 13 }}>{op.beneficiary?.full_name || "Bénéficiaire"}</TText>
              <TText variant="caption" color={paybidColors.neutrals.textSecondary}>
                {op.status || "—"} · {op.created_at ? new Date(op.created_at).toLocaleDateString("fr-FR") : ""}
              </TText>
            </View>
            {/* Commission calculée : agent_commission n'existe pas en base —
                gain brut = send_amount × bid_fee_percent (en devise d'envoi). */}
            <TText weight="extraBold" color={paybidColors.primary.base} style={{ fontSize: 12 }}>
              {op.selected_bid?.bid_fee_percent != null
                ? `+${formatMoney(Number(op.send_amount || 0) * Number(op.selected_bid.bid_fee_percent) / 100, op.send_currency || wallet?.currency || "EUR")}`
                : "—"}
            </TText>
            <Ionicons name="chevron-forward" size={14} color={paybidColors.neutrals.textTertiary} style={{ marginLeft: 4 }} />
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Modale détail mouvement — centrée, z-index garanti */}
      <CenteredModal visible={!!detail} onClose={() => setDetail(null)} colors={paybidColors}>
        {detail ? (
          <View style={{ alignItems: "center" }}>
            <TText variant="body" weight="extraBold" style={{ marginBottom: 12 }}>{t("paybidApp.movementDetail")}</TText>
            <View style={[styles.detailIcon, { alignSelf: "center", marginBottom: 12, backgroundColor: Number(detail.amount_signed ?? 0) >= 0 ? paybidColors.overlays.successSoft : paybidColors.overlays.errorSoft }]}>
              <Ionicons name={Number(detail.amount_signed ?? 0) >= 0 ? "arrow-down" : "arrow-up"} size={28} color={Number(detail.amount_signed ?? 0) >= 0 ? paybidColors.status.success : paybidColors.status.error} />
            </View>
            <TText weight="extraBold" align="center" style={{ fontSize: 24 }} color={Number(detail.amount_signed ?? 0) >= 0 ? paybidColors.status.success : paybidColors.status.error}>
              {Number(detail.amount_signed ?? 0) >= 0 ? "+" : ""}{formatMoney(Math.abs(Number(detail.amount_signed ?? detail.amount ?? 0)), detail.currency || floatData.currency)}
            </TText>
            <View style={{ marginTop: 14, width: "100%" }}>
              <DL label="Type" value={(detail.type || detail.movement_type || "—").replace(/_/g, " ")} />
              <DL label="Date" value={detail.created_at ? new Date(detail.created_at).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" }) : "—"} />
              <DL label="Devise" value={ccy(detail.currency) || "—"} />
              {detail.agent_name ? <DL label="Collaborateur" value={detail.agent_name} /> : null}
              {detail.reference ? <DL label={t("paybidApp.reference")} value={detail.reference} mono /> : null}
              {detail.note ? <DL label="Note" value={detail.note} /> : null}
              <DL label="ID" value={detail.id || "—"} mono />
            </View>
          </View>
        ) : null}
      </CenteredModal>
      </WebShell>
    </SafeAreaView>
  );
}

function statusLabel(s?: string) {
  switch ((s || "").toLowerCase()) {
    case "pending": return "Envoyée";
    case "in_progress": return "En cours";
    case "delivered": return "Livrée";
    case "verified": return "Vérifiée";
    case "rejected": return "Rejetée";
    default: return s || "—";
  }
}
function statusColor(s?: string) {
  switch ((s || "").toLowerCase()) {
    case "pending": return paybidColors.status.pending;
    case "in_progress": return paybidColors.accent.base;
    case "delivered": return paybidColors.status.success;
    case "verified": return paybidColors.status.success;
    case "rejected": return paybidColors.status.error;
    default: return paybidColors.neutrals.textTertiary;
  }
}

function ColorBtn({ icon, color, label, onPress }: any) {
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  return (

    <TouchableOpacity onPress={onPress} style={[styles.colorBtn, { backgroundColor: color }]} activeOpacity={0.85}>
      <Ionicons name={icon} size={18} color="white" />
      <TText variant="label" weight="extraBold" color="white" align="center" style={{ marginTop: 4, fontSize: 10 }} numberOfLines={2}>
        {label}
      </TText>
    </TouchableOpacity>
  );
}

function DashKpi({ label, value, currency, color, icon }: any) {
  return (
    <View style={{ flex: 1, alignItems: "center" }}>
      <Ionicons name={icon} size={16} color={color} />
      <TText weight="extraBold" style={{ fontSize: 13, marginTop: 4 }} numberOfLines={1} adjustsFontSizeToFit>
        {formatMoney(value, currency)}
      </TText>
      <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ marginTop: 2, fontSize: 10 }}>{label}</TText>
    </View>
  );
}

function OpTile({ icon, color, label, hint, onPress }: any) {
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  return (
    <TouchableOpacity onPress={onPress} style={styles.opTile} activeOpacity={0.75}>
      <View style={[styles.opTileIcon, { backgroundColor: color + "1A" }]}>
        <Ionicons name={icon} size={22} color={color} />
      </View>
      <TText weight="extraBold" style={{ fontSize: 13, marginTop: 10 }} numberOfLines={1}>{label}</TText>
      <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ fontSize: 11, marginTop: 2 }} numberOfLines={2}>{hint}</TText>
    </TouchableOpacity>
  );
}

function SectionHeader({ label, onSeeAll, seeAllLabel = "Voir tout" }: any) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: spacing.lg, marginBottom: 8 }}>
      <TText variant="caption" weight="extraBold" color={paybidColors.neutrals.textSecondary} style={{ letterSpacing: 0.8, textTransform: "uppercase" }}>{label}</TText>
      {onSeeAll ? <TouchableOpacity onPress={onSeeAll}><TText variant="caption" weight="bold" color={paybidColors.primary.base}>{seeAllLabel}</TText></TouchableOpacity> : null}
    </View>
  );
}

function EmptyRow({ text }: any) {
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  return (
    <View style={styles.empty}>
      <Ionicons name="checkmark-done-circle" size={18} color={paybidColors.neutrals.textTertiary} />
      <TText variant="caption" color={paybidColors.neutrals.textTertiary} style={{ marginLeft: 6 }}>{text}</TText>
    </View>
  );
}

const MOVEMENT_LABELS: Record<string, string> = {
  declare: "Déclaration d'espèces",
  cashin: "Encaissement",
  cashout: "Paiement transfert",
  recharge: "Recharge",
  replenishment: "Réapprovisionnement",
  settlement: "Règlement siège",
  commission: "Commission",
  transfer: "Transfert",
};
function movementLabel(m: any) {
  const raw = String(m?.type || m?.movement_type || "");
  return MOVEMENT_LABELS[raw.toLowerCase()] || raw.replace(/_/g, " ") || "—";
}

function DL({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: paybidColors.neutrals.border }}>
      <TText variant="caption" color={paybidColors.neutrals.textSecondary}>{label}</TText>
      <TText weight="semiBold" style={[{ flexShrink: 1, textAlign: "right", marginLeft: 8 }, mono ? { fontVariant: ["tabular-nums"] } : null]} numberOfLines={2}>{value}</TText>
    </View>
  );
}

const makeStyles = (c: typeof paybidColors) => StyleSheet.create({
  cashCard: { padding: spacing.lg, borderRadius: radii.xxl, marginBottom: spacing.md, backgroundColor: c.accent.base },
  walletLine: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.2)" },
  alertBox: { flexDirection: "row", alignItems: "flex-start", padding: 12, borderRadius: radii.lg, backgroundColor: c.overlays.pendingSoft, borderWidth: 1, borderColor: c.status.pending, marginBottom: spacing.sm },
  errorBox: { flexDirection: "row", alignItems: "flex-start", padding: 12, borderRadius: radii.lg, backgroundColor: c.overlays.errorSoft, borderWidth: 1, borderColor: c.status.error, marginBottom: spacing.sm },
  infoBox: { flexDirection: "row", alignItems: "flex-start", padding: 12, borderRadius: radii.lg, backgroundColor: c.overlays.primarySoft, marginBottom: spacing.sm },
  row3: { flexDirection: "row", gap: 6, marginBottom: spacing.sm, marginTop: spacing.sm },
  colorBtn: { flex: 1, paddingVertical: 10, paddingHorizontal: 4, borderRadius: radii.lg, alignItems: "center", justifyContent: "center" },
  encoursRow: { flexDirection: "row", alignItems: "center", padding: 12, backgroundColor: c.neutrals.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: c.neutrals.border, marginTop: spacing.sm },
  encoursIcon: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  reqRow: { flexDirection: "row", alignItems: "center", padding: 10, backgroundColor: c.neutrals.surface, borderRadius: radii.lg, marginBottom: 6, borderWidth: 1, borderColor: c.neutrals.border },
  statusChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.full },
  dashCard: { flexDirection: "row", backgroundColor: c.neutrals.surface, padding: 14, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border },
  perRow: { flexDirection: "row", alignItems: "center", paddingVertical: 8, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: c.neutrals.border },
  histRow: { flexDirection: "row", alignItems: "center", paddingVertical: 8, paddingHorizontal: 10, backgroundColor: c.neutrals.surface, borderRadius: radii.lg, marginBottom: 6, borderWidth: 1, borderColor: c.neutrals.border },
  histIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  opsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  opTile: { flexBasis: "47%", flexGrow: 1, backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, padding: 14 },
  opTileIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  empty: { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 14, paddingHorizontal: 16, backgroundColor: c.neutrals.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: c.neutrals.border },
  cashboxRow: { flexDirection: "row", alignItems: "center", padding: 12, backgroundColor: c.neutrals.surface, borderRadius: radii.lg, marginBottom: 6, borderWidth: 1, borderColor: c.neutrals.border },
  cashboxIcon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  detailIcon: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
});
