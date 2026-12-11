import React, { useCallback, useState, useEffect } from "react";
import { t, useLocale } from "../../../src/i18n";
import { countryName } from "../../../src/utils/countryNames";
import { View, StyleSheet, ScrollView, RefreshControl, TouchableOpacity, Image, Animated, Easing, useWindowDimensions } from "react-native";
import { showToast } from "../../../src/toastBus";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { useAutoRefresh } from "../../../src/hooks/useAutoRefresh";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../../src/components/TText";
import { SendBidLogo } from "../../../src/components/Logo";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api, apiError } from "../../../src/api";
import { useAuth } from "../../../src/store";
import { useThemedPaybidColors } from "../../../src/themeContext";
import { paybidColors } from "../../../src/paybidTheme";
import { spacing, radii, shadows } from "../../../src/theme";
import { amountDecimals } from "../../../src/txLabels";
import WebShell from "../../../src/components/WebShell";
import { ccy } from "../../../src/utils/money";
import UpdateChecker from "../../../src/components/UpdateChecker";

// SERVICES — une destination unique par bouton, et uniquement des destinations
// absentes du reste de la page : "Offres", "Transferts" et "Profil" étaient
// déjà accessibles via le CTA live, "Voir plus", l'avatar et la tab bar.
const SERVICES = () => [
  { key: "sbtag",   label: "Mon PBTag",      icon: "qr-code-outline"     as const, route: "/sbtag" },
  { key: "scan",    label: "Scanner QR",     icon: "scan-outline"        as const, route: "/paybid/scan" },
  { key: "cash",    label: t("objUi.declareCash"), icon: "cash-outline"      as const, route: "/paybid/cash" },
  { key: "caisse",  label: "Ma caisse",      icon: "business-outline"    as const, route: "/paybid/float" },
  { key: "gains",   label: "Mes gains",      icon: "trophy-outline"      as const, route: "/paybid/(tabs)/earnings" },
];

export default function PaybidDashboard() {
  useLocale((st) => st.locale);
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const router = useRouter();
  // Bandeau KYC responsive : CTA sous le texte sur petit écran (< 380px)
  const { width: winW } = useWindowDimensions();
  const narrow = winW < 380;
  const userId = useAuth((s) => s.user?.id);
  const kycDismissKey = `pb_kyc_banner_dismissed_at:${userId || "anonymous"}`;
  const [data, setData] = useState<any>(null);
  const [float, setFloat] = useState<{ balance: number; currency: string } | null>(null);
  const [walletBal, setWalletBal] = useState<{ balance: number; currency: string } | null>(null);
  const [agentMe, setAgentMe] = useState<any | null>(null);
  // Collaborateurs de l'agence — null = pas d'accès (guichetier simple) → section masquée
  const [collabs, setCollabs] = useState<any[] | null>(null);
  // Transferts à payer de l'agence (responsable) — maquette R04
  const [agencyToPay, setAgencyToPay] = useState<any[] | null>(null);
  const [available, setAvailable] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showBalance, setShowBalance] = useState(true);
  // Bandeau KYC fermable — réapparaît 24 h plus tard tant que le compte n'est
  // pas validé ; disparaît définitivement une fois KYC 3 / approved.
  const [kycBannerHidden, setKycBannerHidden] = useState(false);
  const [pulse] = useState(new Animated.Value(0.4));

  // Animation discrète "live" pour le badge offres
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: false }),
        Animated.timing(pulse, { toValue: 0.4, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: false }),
      ]),
    ).start();
  }, []);

  // Compteur d'offres REELLES — meme source /agent/auctions que la page
  // offres (filtrage metier pays/zone/declinees), sinon l'accueil affichait
  // « 3 offres ouvertes » alors que la page offres etait vide (preview
  // dashboard non filtree).
  const [liveAuctions, setLiveAuctions] = useState<any[] | null>(null);
  const load = useCallback(async () => {
    setRefreshing(true);
    setLoadError(null);
    try {
      const [{ data: d }, { data: f }, { data: me }, { data: g }] = await Promise.all([
        api.get("/agent/dashboard", { __silent: true } as any),
        api.get("/agent/float", { __silent: true } as any).catch(() => ({ data: { items: [] } })),
        api.get("/agent/me", { __silent: true } as any).catch(() => ({ data: null })),
        // Réservé responsable/contrôleur — 403 silencieux pour les autres profils
        api.get("/agent/guichets", { __silent: true } as any).catch(() => ({ data: null })),
      ]);
      // Offres reellement encherissables — filtrage metier strict du backend
      api.get("/agent/auctions", { __silent: true } as any)
        .then(({ data: la }) => setLiveAuctions(Array.isArray(la) ? la : (la?.items || [])))
        .catch(() => setLiveAuctions(null));
      setData(d);
      setAvailable(d.agent?.available !== false);
      const first = (f.items || [])[0];
      if (first) setFloat({ balance: first.balance || 0, currency: first.currency || "XOF" });
      if (me?.wallet) setWalletBal({ balance: me.wallet.balance || 0, currency: me.wallet.currency || "EUR" });
      setAgentMe(me?.agent || null);
      setCollabs(g?.items ? g.items : null);
      // « Transferts à payer » — uniquement pour les superviseurs de l'agence
      if (["super_agent", "agency", "agent_admin", "agency_manager"].includes(me?.agent?.agent_type)) {
        api.get("/agent/agency/transfers", { params: { tab: "payable", limit: 3 }, __silent: true } as any)
          .then(({ data: tp }) => setAgencyToPay(tp?.items || []))
          .catch(() => setAgencyToPay(null));
      } else {
        setAgencyToPay(null);
      }
      // Réaffichage différé du bandeau KYC : masqué 24 h après fermeture.
      try {
        const ts = await AsyncStorage.getItem(kycDismissKey);
        setKycBannerHidden(!!ts && Date.now() - Number(ts) < 24 * 3600 * 1000);
      } catch {}
    } catch (e: any) {
      setLoadError(e?.response ? apiError(e) : t("tpl.cannotLoadBoard"));
    }
    setRefreshing(false);
  }, [kycDismissKey]);
  const dismissKycBanner = async () => {
    setKycBannerHidden(true);
    try { await AsyncStorage.setItem(kycDismissKey, String(Date.now())); } catch {}
  };
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useAutoRefresh(load, 20000);

  const toggleAvail = async () => {
    const next = !available;
    setAvailable(next);
    try { await api.post("/agent/availability", { available: next }, { __silent: true } as any); }
    catch (e: any) {
      setAvailable(!next);
      showToast(e?.response ? apiError(e) : "Impossible de changer la disponibilité.", "error");
    }
  };

  if (!data) return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: paybidColors.neutrals.background }}>
      <WebShell background={paybidColors.neutrals.background}>
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center", padding: spacing.lg }}>
          <Ionicons name="cloud-offline-outline" size={40} color={paybidColors.neutrals.textTertiary} />
          <TText variant="caption" color={paybidColors.neutrals.textSecondary} align="center" style={{ marginTop: 10 }}>
            {loadError || "Chargement…"}
          </TText>
          {loadError ? (
            <TouchableOpacity onPress={load} style={{ marginTop: 12, paddingVertical: 10, paddingHorizontal: 20, borderRadius: 999, backgroundColor: paybidColors.primary.base }}>
              <TText variant="caption" weight="extraBold" color="white">{t("finalBits.retry")}</TText>
            </TouchableOpacity>
          ) : null}
        </View>
      </WebShell>
    </SafeAreaView>
  );
  const { agent = {}, stats = {}, active_transfers = [], auctions_preview = [] } = data;
  const unread = (data?.unread_notifs as number) || 0;
  // Source de verite : /agent/auctions — la preview dashboard ignore les
  // regles metier (pays/zone/declinees) et affichait un faux compteur.
  const bidsCount = liveAuctions !== null ? liveAuctions.length : auctions_preview.length;
  const hasLiveBids = bidsCount > 0;

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: paybidColors.neutrals.background }}>
      <UpdateChecker accent="#F59E0B" variant="paybid" />
      <WebShell background={paybidColors.neutrals.background}>
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} tintColor={paybidColors.primary.base} />}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 30 }}
        showsVerticalScrollIndicator={false}
      >
        {/* ===== Header (parité SendBID) ===== */}
        <View style={styles.header}>
          <TouchableOpacity style={styles.avatar} onPress={() => router.push("/paybid/(tabs)/profile")}>
            {agent.avatar_url ? <Image source={{ uri: agent.avatar_url }} style={styles.avatarImg} /> : <Ionicons name="person" size={20} color={paybidColors.primary.base} />}
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <TText variant="caption" color={paybidColors.neutrals.textSecondary}>Bonjour</TText>
            <TText variant="subtitle" weight="extraBold">{(agent.full_name || "Agent").split(" ")[0]}</TText>
          </View>
          <SendBidLogo size={32} brand="paybid" />
          <TouchableOpacity onPress={() => router.push("/notifications" as any)} style={styles.notifBtn}>
            <Ionicons name="notifications-outline" size={20} color={paybidColors.neutrals.textPrimary} />
            {unread > 0 ? <View style={styles.badge}><TText variant="label" weight="bold" color="white">{unread > 9 ? "9+" : unread}</TText></View> : null}
          </TouchableOpacity>
        </View>

        {/* ===== Bandeau statut agent — rappel visible dès l'accueil quand le
            compte n'est pas pleinement validé (enchères exigent KYC 3). ===== */}
        {agentMe && !kycBannerHidden && (agentMe.suspended || agentMe.status !== "approved" || Number(agentMe.kyc_tier || 0) < 3) ? (
          <View style={[styles.kycBanner, { borderColor: agentMe.suspended ? paybidColors.status.error : paybidColors.status.pending, backgroundColor: agentMe.suspended ? paybidColors.overlays.errorSoft : paybidColors.overlays.pendingSoft }, narrow && { alignItems: "flex-start" }]}>
            <Ionicons name={agentMe.suspended ? "ban" : "shield-checkmark-outline"} size={20} color={agentMe.suspended ? paybidColors.status.error : paybidColors.status.pending} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <TText variant="label" weight="extraBold" color={agentMe.suspended ? paybidColors.status.error : "#92400E"}>
                {agentMe.suspended ? "Compte suspendu" : agentMe.status === "rejected" ? "Vérification refusée" : "Compte en cours de validation"}
              </TText>
              <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ marginTop: 2 }}>
                {agentMe.suspended
                  ? "Contactez le support pour régulariser votre situation."
                  : t("tpl.kycProgressFull", { tier: agentMe.kyc_tier ?? 0 })}
              </TText>
              {narrow ? (
                <TouchableOpacity onPress={() => router.push(agentMe.suspended ? "/support-chat" as any : "/paybid/kyc" as any)} style={[styles.kycBannerCta, { backgroundColor: paybidColors.primary.base, marginLeft: 0, marginTop: 8, alignSelf: "flex-start" }]}>
                  <TText variant="label" weight="extraBold" color="white">{agentMe.status === "rejected" ? "Contester" : agentMe.suspended ? "Contacter le support" : "Suivre mon dossier"}</TText>
                </TouchableOpacity>
              ) : null}
            </View>
            {!narrow ? (
              <TouchableOpacity onPress={() => router.push(agentMe.suspended ? "/support-chat" as any : "/paybid/kyc" as any)} style={[styles.kycBannerCta, { backgroundColor: paybidColors.primary.base }]}>
                <TText variant="label" weight="extraBold" color="white">{agentMe.status === "rejected" ? "Contester" : agentMe.suspended ? "Contacter le support" : "Suivre mon dossier"}</TText>
              </TouchableOpacity>
            ) : null}
            {/* Compte suspendu : bandeau non fermable — l'agent doit régulariser.
                Autres cas : fermable 24 h (rappel non agressif). */}
            {!agentMe.suspended ? (
              <TouchableOpacity onPress={dismissKycBanner} style={{ marginLeft: 8, padding: 4 }} hitSlop={8}>
                <Ionicons name="close" size={16} color={paybidColors.neutrals.textTertiary} />
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {/* ===== Hero agence (maquette Figma) — carte marron avec deux
            panneaux internes : CAISSE (sombre) + PORTEFEUILLE (ambre) ===== */}
        <View style={[styles.heroCard, shadows.lg, { backgroundColor: paybidColors.accent.base }]}>
          <View style={styles.heroTopRow}>
            <View style={styles.logoChip}><Ionicons name="business" size={20} color="white" /></View>
            <View style={{ marginLeft: spacing.sm, flex: 1 }}>
              <TText variant="label" color="rgba(255,255,255,0.7)">Mon agence</TText>
              <TText weight="extraBold" color="white" numberOfLines={1}>
                {agent.agency_name || (agent.agent_type === "own" ? "Commerce indépendant" : `Agence ${agent.city || ""}`)}
              </TText>
            </View>
            {/* Œil de masquage au niveau de la carte — il contrôle les DEUX
                soldes (caisse + portefeuille), pas juste les espèces. */}
            <TouchableOpacity onPress={() => setShowBalance(s => !s)} style={[styles.eyeBtn, { marginRight: 8 }]}>
              <Ionicons name={showBalance ? "eye" : "eye-off"} size={14} color="white" />
            </TouchableOpacity>
            {/* Toggle dispo */}
            <TouchableOpacity onPress={toggleAvail} style={[styles.statusPill, { backgroundColor: available ? "rgba(229,164,67,0.32)" : "rgba(255,255,255,0.18)" }]}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: available ? paybidColors.primary.base : paybidColors.neutrals.textTertiary, marginRight: 6 }} />
              <TText variant="label" weight="extraBold" color="white">{available ? "EN LIGNE" : "HORS LIGNE"}</TText>
            </TouchableOpacity>
          </View>

          {/* Boss : les deux types de comptes côte à côte — CAISSE à gauche
              (espèces, compte commun de l'agence), PORTEFEUILLE à droite
              (carte ambre, texte marron — signature visuelle Figma). */}
          <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
            <View style={styles.heroPanelDark}>
              <TText variant="label" color="rgba(255,255,255,0.6)">CAISSE</TText>
              <View style={{ flexDirection: "row", alignItems: "flex-end", marginTop: 4 }}>
                <TText serif weight="extraBold" color="white" style={{ fontSize: 22 }} numberOfLines={1} adjustsFontSizeToFit>
                  {showBalance ? (float ? Number(float.balance || 0).toLocaleString("fr-FR") : "—") : "••••••"}
                </TText>
                <TText variant="label" weight="semiBold" color="rgba(255,255,255,0.75)" style={{ marginLeft: 4, marginBottom: 3 }}>
                  {ccy(float?.currency || "XOF")}
                </TText>
              </View>
              <TText variant="label" color="rgba(255,255,255,0.55)" style={{ marginTop: 4 }}>{t("finalBits.cashShared")}</TText>
            </View>
            <View style={styles.heroPanelAmber}>
              <TText variant="label" color="rgba(36,18,5,0.65)">PORTEFEUILLE{walletBal?.currency ? ` ${walletBal.currency}` : ""}</TText>
              <TText serif weight="extraBold" color={paybidColors.accent.dark} style={{ fontSize: 22, marginTop: 4 }} numberOfLines={1} adjustsFontSizeToFit>
                {showBalance ? (walletBal ? Number(walletBal.balance || 0).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—") : "••••••"}
              </TText>
              <TText variant="label" color="rgba(36,18,5,0.6)" style={{ marginTop: 4 }}>Wallet agent</TText>
            </View>
          </View>

          {/* Collaborateurs — maquette : avatars empilés + compteur + « Gérer » */}
          {collabs !== null && collabs.length > 0 ? (
            <View style={styles.heroCollabRow}>
              <View style={{ flexDirection: "row", marginRight: 10 }}>
                {collabs.slice(0, 3).map((g: any, i: number) => (
                  <View key={g.id || i} style={[styles.heroCollabAvatar, { marginLeft: i === 0 ? 0 : -8, backgroundColor: i % 2 ? "rgba(255,255,255,0.85)" : paybidColors.primary.base }]}>
                    <TText variant="label" weight="extraBold" color={i % 2 ? paybidColors.accent.base : "white"}>
                      {(g.full_name || g.label || "?").split(" ").map((w: string) => w[0]).join("").slice(0, 2).toUpperCase()}
                    </TText>
                  </View>
                ))}
              </View>
              <TText variant="label" color="rgba(255,255,255,0.85)" style={{ flex: 1 }}>
                Collaborateurs : {collabs.filter((g: any) => g.available && g.active !== false).length} en activité
              </TText>
              <TouchableOpacity onPress={() => router.push("/paybid/agency/guichets" as any)}>
                <TText variant="label" weight="extraBold" color={paybidColors.primary.base}>{t("finalBits.manage")}</TText>
              </TouchableOpacity>
            </View>
          ) : (
            /* Stats row dans la carte — repli quand pas d'équipe visible */
            <View style={styles.kpiRow}>
              <View style={styles.kpiCol}>
                <TText variant="caption" color="rgba(255,255,255,0.75)">Gains 7j</TText>
                <TText weight="extraBold" color="white" style={{ fontSize: 14 }}>{Number(stats.week_earnings_eur || 0).toFixed(2)} €</TText>
              </View>
              <View style={styles.kpiSep} />
              <View style={styles.kpiCol}>
                <TText variant="caption" color="rgba(255,255,255,0.75)">{t("clean.done7d")}</TText>
                <TText weight="extraBold" color="white" style={{ fontSize: 14 }}>{stats.week_completed || 0}</TText>
              </View>
              <View style={styles.kpiSep} />
              <View style={styles.kpiCol}>
                <TText variant="caption" color="rgba(255,255,255,0.75)">Note</TText>
                <TText weight="extraBold" color="white" style={{ fontSize: 14 }}>{stats.rating || "—"}/5</TText>
              </View>
            </View>
          )}
        </View>

        {/* ===== Bannière offres (maquette Figma) — carte ambre douce :
            icône flash sur carré marron + compteur + chevron ===== */}
        <TouchableOpacity activeOpacity={0.85} onPress={() => router.push("/paybid/(tabs)/auctions" as any)} style={{ marginTop: spacing.lg }}>
          <View style={styles.liveCta}>
            <View style={styles.liveIconWrap}>
              <Ionicons name="flash" size={22} color={paybidColors.primary.base} />
              {hasLiveBids ? (
                <Animated.View style={[styles.liveBlinker, { opacity: pulse }]} />
              ) : null}
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <TText weight="extraBold" color={paybidColors.accent.dark}>
                {hasLiveBids ? `${bidsCount} offre${bidsCount > 1 ? "s" : ""} ouverte${bidsCount > 1 ? "s" : ""}` : "Offres en temps réel"}
              </TText>
              <TText variant="caption" color={paybidColors.accent.light}>
                {hasLiveBids ? "Enchérissez avant la fin du chrono" : "Aucune offre ouverte — soyez prêt"}
              </TText>
            </View>
            <Ionicons name="chevron-forward" size={20} color={paybidColors.accent.light} />
          </View>
        </TouchableOpacity>

        {/* ===== Transferts assignés — à payer (missions) ===== */}
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <TText variant="caption" weight="bold" style={{ fontSize: 12 }}>Transferts à payer{active_transfers.length > 0 ? ` (${active_transfers.length})` : ""}</TText>
            <TouchableOpacity onPress={() => router.push("/paybid/(tabs)/transfers" as any)}>
              <TText variant="caption" weight="bold" color={paybidColors.primary.base}>Voir plus</TText>
            </TouchableOpacity>
          </View>
          {active_transfers.length === 0 ? (
            <View style={styles.emptyCompact}>
              <Ionicons name="checkmark-done-circle-outline" size={18} color={paybidColors.neutrals.textTertiary} />
              <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ marginLeft: 8 }}>{t("finalBits.noMission")}</TText>
            </View>
          ) : (
            active_transfers.slice(0, 5).map((t: any) => (
              <TouchableOpacity
                key={t.id}
                style={styles.row}
                onPress={() => router.push({ pathname: "/paybid/transfer/[id]" as any, params: { id: t.id } })}
              >
                <View style={[styles.rowIcon, { backgroundColor: paybidColors.overlays.primarySoft }]}>
                  <Ionicons name="paper-plane" size={16} color={paybidColors.primary.base} />
                </View>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <TText weight="semiBold">{t.beneficiary?.full_name || "—"}</TText>
                  <TText variant="label" color={paybidColors.neutrals.textSecondary}>
                    {countryName(t.destination_country)} · {{ cash: t("tpl.modeCash"), bank: "Virement", momo: "Portefeuille mobile" }[String(t.delivery_mode || "").toLowerCase() as string] || t("tpl.modeCash")}
                  </TText>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <TText serif weight="bold" color={paybidColors.accent.base}>{Number(t.receive_amount || 0).toLocaleString("fr-FR", { minimumFractionDigits: amountDecimals(t.destination_currency), maximumFractionDigits: amountDecimals(t.destination_currency) })} {ccy(t.destination_currency)}</TText>
                  <TText variant="label" weight="bold" color={paybidColors.primary.base} style={{ marginTop: 2 }}>Payer ›</TText>
                </View>
              </TouchableOpacity>
            ))
          )}
        </View>

        {/* ===== Collaborateurs de l'agence (demande boss : visibles sur l'accueil) ===== */}
        {collabs !== null ? (
          <View style={styles.section}>
            <View style={styles.sectionHead}>
              <TText variant="caption" weight="bold" style={{ fontSize: 12 }}>Collaborateurs{collabs.length > 0 ? ` (${collabs.length})` : ""}</TText>
              <TouchableOpacity onPress={() => router.push("/paybid/agency/guichets" as any)}>
                <TText variant="caption" weight="bold" color={paybidColors.primary.base}>{t("finalBits.manage")}</TText>
              </TouchableOpacity>
            </View>
            {collabs.length === 0 ? (
              <TouchableOpacity style={styles.empty} onPress={() => router.push("/paybid/agency/guichets" as any)} activeOpacity={0.8}>
                <Ionicons name="people-outline" size={32} color={paybidColors.neutrals.textTertiary} />
                <TText variant="body" color={paybidColors.neutrals.textSecondary} style={{ marginTop: 6 }}>{t("clean.noCollaborator")}</TText>
              </TouchableOpacity>
            ) : (
              collabs.slice(0, 4).map((g: any) => (
                <TouchableOpacity
                  key={g.id}
                  style={styles.row}
                  onPress={() => router.push("/paybid/agency/guichets" as any)}
                >
                  <View style={[styles.rowIcon, { backgroundColor: paybidColors.overlays.primarySoft }]}>
                    <Ionicons name="storefront" size={16} color={paybidColors.accent.base} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <TText weight="semiBold">{g.label || g.full_name || "—"}</TText>
                    <TText variant="label" color={paybidColors.neutrals.textSecondary}>
                      {g.full_name || ""}
                    </TText>
                  </View>
                  <View style={[styles.collabDot, { backgroundColor: g.active === false ? paybidColors.neutrals.textTertiary : g.available ? paybidColors.primary.base : paybidColors.neutrals.textTertiary }]} />
                  <TText variant="label" color={paybidColors.neutrals.textSecondary}>
                    {g.active === false ? "Inactif" : g.available ? "En ligne" : "Hors ligne"}
                  </TText>
                </TouchableOpacity>
              ))
            )}
          </View>
        ) : null}

        {/* ===== Opérations au guichet — encaissement / décaissement =====
            Un contrôleur supervise sans opérer : actions masquées pour lui. */}
        {!["controller", "partner"].includes(agent.agent_type) ? (
        <View style={styles.section}>
          <TText variant="caption" weight="bold" style={styles.sectionTitle}>{agent.agent_type === "own" ? "Opérations caisse" : "Opérations au guichet"}</TText>
          <View style={styles.guichetOpsRow}>
            {([
              { label: "Encaisser", sub: "Recharger un compte client", icon: "download-outline" as const, route: "/paybid/agency/cashin" },
              { label: "Payer un transfert", sub: "Retrait ou transfert cash au client", icon: "push-outline" as const, route: "/paybid/agency/cashout" },
              { label: "Faire un transfert", sub: "Client au comptoir sans compte", icon: "paper-plane-outline" as const, route: "/paybid/agency/transfer" },
            ]).map((op) => (
              <TouchableOpacity key={op.route} style={styles.guichetOpBtn} activeOpacity={0.75} onPress={() => router.push(op.route as any)}>
                <View style={styles.guichetOpIcon}>
                  <Ionicons name={op.icon} size={22} color={paybidColors.accent.base} />
                </View>
                <TText weight="extraBold" align="center" style={styles.guichetOpTitle} numberOfLines={2}>{op.label}</TText>
                <TText variant="label" color={paybidColors.neutrals.textSecondary} align="center" style={styles.guichetOpSub} numberOfLines={2}>{op.sub}</TText>
              </TouchableOpacity>
            ))}
          </View>
        </View>
        ) : null}

        {/* ===== Transferts à payer (maquette R04 — responsable agence) ===== */}
        {agencyToPay !== null && agencyToPay.length > 0 ? (
          <View style={styles.section}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <TText variant="caption" weight="bold" style={styles.sectionTitle}>Transferts à payer ({agencyToPay.length})</TText>
              <TouchableOpacity onPress={() => router.push("/paybid/(tabs)/transfers" as any)}>
                <TText variant="label" weight="bold" color={paybidColors.primary.base}>Voir tout</TText>
              </TouchableOpacity>
            </View>
            {agencyToPay.map((item: any) => (
              <TouchableOpacity key={item.id} activeOpacity={0.8} onPress={() => router.push({ pathname: "/paybid/transfer/[id]" as any, params: { id: item.id } })}
                style={{ flexDirection: "row", alignItems: "center", backgroundColor: paybidColors.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: paybidColors.neutrals.border, padding: 12, marginTop: 8 }}>
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: paybidColors.overlays.primarySoft, alignItems: "center", justifyContent: "center" }}>
                  <TText weight="extraBold" color={paybidColors.primary.base}>{String(item.beneficiary?.full_name || "?").trim().charAt(0).toUpperCase()}</TText>
                </View>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <TText weight="extraBold" numberOfLines={1}>{item.sender_name || item.sender?.full_name || "Client"} → {item.beneficiary?.full_name || "—"}</TText>
                  <TText variant="caption" color={paybidColors.neutrals.textSecondary} numberOfLines={1}>
                    {item.assigned_agent_name ? `${item.assigned_agent_name} · ` : ""}{countryName(item.destination_country)}
                  </TText>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <TText weight="extraBold" color={paybidColors.accent.base}>
                    {Number(item.receive_amount || 0).toLocaleString("fr-FR")} {item.destination_currency}
                  </TText>
                  <TText variant="label" weight="bold" color={paybidColors.primary.base}>Payer ›</TText>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}

        {/* Quick actions SUPPRIMÉES — chaque bouton dupliquait un raccourci
            SERVICES ou une opération guichet déjà présente (Scanner ×2,
            Déclarer ×2, Verser au siège ×2, Gains ×3). */}

        {/* ===== Services — raccourcis compacts (parité SendBID) ===== */}
        <View style={styles.section}>
          <TText variant="caption" weight="bold" style={styles.sectionTitle}>Services</TText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
            {SERVICES().filter((s) => !["controller", "partner"].includes(agent.agent_type) || !["scan", "cash", "caisse"].includes(s.key)).map((s) => (
              <TouchableOpacity
                key={s.key}
                testID={`paybid-service-${s.key}`}
                onPress={() => router.push(s.route as any)}
                activeOpacity={0.7}
                style={styles.serviceShortcut}
              >
                <View style={styles.serviceShortcutIcon}>
                  <Ionicons name={s.icon} size={20} color={paybidColors.primary.base} />
                </View>
                <TText variant="label" weight="semiBold" align="center" style={{ marginTop: 6 }} numberOfLines={2}>{s.label}</TText>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      </ScrollView>
      </WebShell>
    </SafeAreaView>
  );
}


const makeStyles = (c: typeof paybidColors) => StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", marginBottom: spacing.md, gap: 8 },
  avatar: { width: 44, height: 44, borderRadius: radii.full, backgroundColor: c.overlays.primarySoft, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  avatarImg: { width: "100%", height: "100%" },
  notifBtn: { width: 40, height: 40, borderRadius: radii.full, backgroundColor: c.neutrals.surface, borderWidth: 1, borderColor: c.neutrals.border, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: 4, right: 4, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: c.status.error, alignItems: "center", justifyContent: "center" },
  kycBanner: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: radii.xl, padding: 12, marginBottom: spacing.sm },
  kycBannerCta: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: radii.full, marginLeft: 8 },

  // Hero CAISSE card
  heroCard: { borderRadius: radii.xxl, paddingHorizontal: spacing.md, paddingVertical: spacing.md, overflow: "hidden" },
  heroPanelDark: { flex: 1, backgroundColor: "rgba(255,255,255,0.10)", borderRadius: radii.lg, padding: 12 },
  heroPanelAmber: { flex: 1, backgroundColor: paybidColors.primary.base, borderRadius: radii.lg, padding: 12 },
  heroCollabRow: { flexDirection: "row", alignItems: "center", marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.15)" },
  heroCollabAvatar: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: paybidColors.accent.base },
  heroTopRow: { flexDirection: "row", alignItems: "center" },
  heroTitle: { fontSize: 18, letterSpacing: 0.3 },
  logoChip: { width: 40, height: 40, borderRadius: radii.md, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" },
  statusPill: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  balanceLabelRow: { flexDirection: "row", alignItems: "center", marginTop: 10 },
  balanceRow: { flexDirection: "row", alignItems: "baseline", marginTop: 2 },
  balanceHuge: { fontSize: 30, lineHeight: 36, includeFontPadding: false },
  walletRow: { flexDirection: "row", alignItems: "center", marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.15)" },
  eyeBtn: { marginLeft: 8, width: 22, height: 22, borderRadius: 11, backgroundColor: "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center" },
  kpiRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "rgba(255,255,255,0.08)", borderRadius: radii.lg, padding: 10, marginTop: 12 },
  kpiCol: { flex: 1, alignItems: "center" },
  kpiSep: { width: 1, height: 28, backgroundColor: "rgba(255,255,255,0.18)" },

  // Sections — rythme vertical uniforme
  section: { marginTop: spacing.lg },
  sectionTitle: { fontSize: 12, marginBottom: 8 },
  sectionHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },

  // Opérations au guichet — hauteur égale, textes alignés
  guichetOpsRow: { flexDirection: "row", gap: 10, alignItems: "stretch" },
  guichetOpBtn: { flex: 1, alignItems: "center", paddingVertical: 14, paddingHorizontal: 8, minHeight: 116, backgroundColor: c.neutrals.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: c.neutrals.border },
  guichetOpIcon: { width: 44, height: 44, borderRadius: radii.md, backgroundColor: c.overlays.accentSoft, alignItems: "center", justifyContent: "center" },
  guichetOpTitle: { fontSize: 12.5, marginTop: 6, minHeight: 30, textAlignVertical: "center" },
  guichetOpSub: { marginTop: 2, minHeight: 28 },

  // Quick actions transparentes
  // quickRow/quickBtn/quickIcon supprimés — la rangée d'actions dupliquait
  // les raccourcis SERVICES et les opérations guichet (item ergonomie).

  // Bannière offres — carte ambre douce (maquette Figma)
  liveCta: { flexDirection: "row", alignItems: "center", padding: 14, borderRadius: radii.xl, backgroundColor: c.overlays.successSoft },
  liveIconWrap: { width: 44, height: 44, borderRadius: radii.md, backgroundColor: paybidColors.accent.base, alignItems: "center", justifyContent: "center" },
  liveBlinker: { position: "absolute", width: 14, height: 14, borderRadius: 7, backgroundColor: paybidColors.status.error, top: -2, right: -2, borderWidth: 2, borderColor: c.neutrals.surface },

  // Mes missions
  row: { flexDirection: "row", alignItems: "center", padding: 10, backgroundColor: c.neutrals.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: c.neutrals.border, marginBottom: 8 },
  rowIcon: { width: 36, height: 36, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
  empty: { alignItems: "center", padding: spacing.lg, backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border },
  emptyCompact: { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 10, paddingHorizontal: 12, backgroundColor: c.neutrals.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: c.neutrals.border },
  collabDot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },

  // Services — raccourcis compacts (parité SendBID)
  serviceShortcut: { alignItems: "center", width: 72 },
  serviceShortcutIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.overlays.primarySoft, alignItems: "center", justifyContent: "center" },
});
