/**
 * /paybid/(tabs)/profile.tsx — Profil agent style Sendbid Wise/Revolut (Item 8).
 *
 * Fusion du profil Sendbid + infos métier agent (rating, transfers, badge, agence,
 * KYC tier, disponibilité, modes de remise). Inspiré /app/(tabs)/profile.tsx.
 *
 * Structure :
 *   - LinearGradient PAYBID en fond plein écran (#54280f)
 *   - Hero card (orange) : avatar + nom + ID + chips KYC/Niveau
 *   - Stats agent (rating, transferts, jours actifs)
 *   - Section "Mon agence" : nom, ville, adresse, modes de remise, disponibilité
 *   - Section "Hub" : Compte / Paramètres / Aide
 *   - Sessions actives + déconnexion globale
 *   - À propos PAYBID + socials
 */
import React, { useCallback, useState } from "react";
import { countryName } from "../../../src/utils/countryNames";
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Image,
  Alert,
  Platform,
  ScrollView,
  Linking,
  Switch,
  ActivityIndicator,
} from "react-native";
import Constants from "expo-constants";
import { useThemedPaybidColors } from "../../../src/themeContext";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../../src/components/TText";
import { api, apiError } from "../../../src/api";
import { useAuth } from "../../../src/store";
import { AgentLevelBadge } from "../../../src/components/AgentLevelBadge";
// theme hook intentionally not imported here — `paybidColors` is used statically.
import { paybidColors } from "../../../src/paybidTheme";
import CenteredModal from "../../../src/components/CenteredModal";
import ConfirmModal from "../../../src/components/ConfirmModal";
import { showToast } from "../../../src/toastBus";

const APP_VERSION = Constants.expoConfig?.version || "1.0.0";

function isNewerVersion(latest: string, current: string): boolean {
  const l = (latest || "").split(".").map((n) => parseInt(n, 10) || 0);
  const c = (current || "").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(l.length, c.length); i++) {
    if ((l[i] || 0) > (c[i] || 0)) return true;
    if ((l[i] || 0) < (c[i] || 0)) return false;
  }
  return false;
}
import { useLocale } from "../../../src/i18n";
import { spacing, radii } from "../../../src/theme";
import WebShell from "../../../src/components/WebShell";

const SOCIALS: { icon: keyof typeof Ionicons.glyphMap; url: string }[] = [
  { icon: "logo-facebook", url: "https://facebook.com/paybid" },
  { icon: "logo-twitter", url: "https://twitter.com/paybid" },
  { icon: "logo-instagram", url: "https://instagram.com/paybid" },
  { icon: "logo-linkedin", url: "https://linkedin.com/company/paybid" },
];

export default function PaybidProfile() {
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  useLocale((s) => s.locale);
  const router = useRouter();
  const logoutStore = useAuth((s) => s.logout);
  const [me, setMe] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [togglingAvail, setTogglingAvail] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<{ latest: string; url: string; notes: string } | null>(null);

  const checkUpdate = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      const { data } = await api.get("/app-version", { __silent: true, params: { variant: "paybid" } } as any);
      if (isNewerVersion(data?.latest_version, APP_VERSION)) {
        setUpdateInfo({ latest: data.latest_version, url: data.update_url, notes: data.notes || "" });
      } else {
        showToast(`PAYBID ${APP_VERSION} est à jour.`, "success");
      }
    } catch {
      showToast("Impossible de joindre le serveur. Vérifiez votre connexion.", "error");
    } finally {
      setCheckingUpdate(false);
    }
  };

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const r = await api.get("/agent/me");
      setMe(r.data);
    } catch (e: any) {
      setLoadError(e?.response ? apiError(e) : "Impossible de charger le profil. Réessayez.");
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const onLogout = async () => {
    if (busy) return;
    setBusy(true);
    // Vider la session AVANT de naviguer — sur web, un simple location.replace
    // recharge la page et hydrate() restaure le token persisté → la garde
    // _layout renvoie l'agent connecté → boucle de déconnexion.
    try {
      await logoutStore();
    } catch (e) {
      console.warn("logout err", e);
    }
    if (Platform.OS === "web" && typeof window !== "undefined") {
      try {
        window.location.replace("/paybid/login");
      } catch {
        router.replace("/paybid/login" as any);
      }
    } else {
      router.replace("/paybid/login" as any);
    }
    setBusy(false);
  };

  const toggleAvailability = async (next: boolean) => {
    if (togglingAvail) return;
    setTogglingAvail(true);
    try {
      await api.post("/agent/availability", { available: next }, { __silent: true } as any);
      await load();
    } catch (e: any) {
      showToast(e?.response ? apiError(e) : "Impossible de basculer", "error");
    } finally {
      setTogglingAvail(false);
    }
  };

  if (!me) return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: paybidColors.neutrals.background, justifyContent: "center", alignItems: "center", padding: spacing.lg }}>
      <Ionicons name={loadError ? "alert-circle-outline" : "person-outline"} size={40} color={loadError ? paybidColors.status.error : paybidColors.neutrals.textTertiary} />
      <TText variant="caption" color={loadError ? paybidColors.status.error : paybidColors.neutrals.textSecondary} align="center" style={{ marginTop: 10 }}>
        {loadError || "Chargement…"}
      </TText>
      {loadError ? (
        <TouchableOpacity onPress={load} style={{ marginTop: 12, paddingVertical: 10, paddingHorizontal: 20, borderRadius: 999, backgroundColor: paybidColors.primary.base }}>
          <TText variant="caption" weight="extraBold" color="white">Réessayer</TText>
        </TouchableOpacity>
      ) : null}
    </SafeAreaView>
  );
  const { user, agent, wallet } = me;

  const KYC: any = {
    0: { l: "Niveau 0", c: paybidColors.neutrals.textTertiary },
    1: { l: "Niveau 1", c: paybidColors.status.info },
    2: { l: "Niveau 2", c: paybidColors.status.success },
    3: { l: "Niveau 3", c: paybidColors.status.info },
  };
  const kyc = KYC[agent?.kyc_tier ?? user?.kyc_tier ?? 0] || KYC[0];

  // Sections "hub" cliquables (analogues à Sendbid)
  const SECTIONS: {
    title: string;
    subtitle: string;
    route: string;
    icon: any;
    tint: string;
  }[] = [
    {
      title: "Mes activités",
      subtitle: "Missions, transferts et historique des opérations",
      route: "/paybid/(tabs)/transfers",
      icon: "list",
      tint: paybidColors.primary.base,
    },
    {
      title: "Gestion de l'agence",
      subtitle: "Caisse commune, collaborateurs, encours et pilotage",
      route: "/paybid/(tabs)/account",
      icon: "briefcase",
      tint: paybidColors.primary.base,
    },
    {
      title: "Wallet",
      subtitle: "Solde, recharges et historique du portefeuille",
      route: "/paybid/(tabs)/wallet",
      icon: "wallet",
      tint: paybidColors.status.success,
    },
    {
      title: "Mon compte",
      subtitle: "Informations personnelles, ID profil, contact",
      route: "/profile-account",
      icon: "person-circle",
      tint: paybidColors.primary.base,
    },
    {
      title: "Paramètres",
      subtitle: "Langue, thème, notifications, sécurité",
      route: "/profile-settings",
      icon: "settings",
      tint: paybidColors.accent.base,
    },
    {
      title: "Niveau & récompenses",
      subtitle: "Programme de fidélité agent (Bronze → Platine)",
      route: "/profile-loyalty",
      icon: "trophy",
      tint: paybidColors.status.pending,
    },
    {
      title: "Centre d'aide",
      subtitle: "Parcours agent, agence, tickets support",
      route: "/paybid/help",
      icon: "help-circle",
      tint: paybidColors.status.success,
    },
  ];

  return (
    <LinearGradient
      colors={paybidColors.gradients.hero}
      style={{ flex: 1 }}
      start={{ x: 0, y: 0 }}
      end={{ x: 0, y: 1 }}
    >
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
      <WebShell background={paybidColors.neutrals.background}>
        {/* Header */}
        <View style={styles.header}>
          <TText variant="title" weight="extraBold" color="white">
            Profil
          </TText>
          <TouchableOpacity
            testID="paybid-profile-scan"
            onPress={() => router.push("/paybid/scan" as any)}
            style={styles.iconBtn}
          >
            <Ionicons name="qr-code-outline" size={20} color="white" />
          </TouchableOpacity>
        </View>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.scrollInner}
          showsVerticalScrollIndicator={false}
        >
          {/* ===== Hero card ===== */}
          <View
            style={[
              styles.userHero,
              { backgroundColor: paybidColors.primary.base },
            ]}
          >
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <View style={styles.avatarWrapBig}>
                {agent?.avatar_url ? (
                  <Image
                    source={{ uri: agent.avatar_url }}
                    style={styles.avatarBig}
                  />
                ) : (
                  <View
                    style={[styles.avatarBig, styles.avatarFallbackBig]}
                  >
                    <TText
                      variant="display"
                      weight="extraBold"
                      color="white"
                    >
                      {(agent?.full_name || user?.full_name || "?")
                        .charAt(0)
                        .toUpperCase()}
                    </TText>
                  </View>
                )}
                {agent?.available ? (
                  <View style={styles.onlineDot} />
                ) : null}
              </View>
              <View style={{ flex: 1, marginLeft: spacing.lg }}>
                <TText
                  variant="title"
                  weight="extraBold"
                  color="white"
                  numberOfLines={2}
                >
                  {agent?.full_name || user?.full_name}
                </TText>
                <TouchableOpacity testID="paybid-profile-sbtag" onPress={() => router.push("/sbtag" as any)} style={styles.idChip} activeOpacity={0.8}>
                  <Ionicons name="qr-code" size={10} color="white" />
                  <TText
                    variant="label"
                    weight="extraBold"
                    color="white"
                    style={{ marginLeft: 4, letterSpacing: 0.5 }}
                  >
                    @{user?.profile_id || "PB"}
                  </TText>
                  <Ionicons name="chevron-forward" size={10} color="white" style={{ marginLeft: 4 }} />
                </TouchableOpacity>
                <View style={styles.userMeta}>
                  <AgentLevelBadge
                    level={agent?.agent_level}
                    rating={agent?.rating || 0}
                    transfersCount={agent?.transfers_count || 0}
                    agentId={agent?.id || user?.id}
                    autoDetect
                  />
                  <View style={styles.kycChipDark}>
                    <Ionicons
                      name="shield-checkmark"
                      size={11}
                      color="white"
                    />
                    <TText
                      variant="label"
                      weight="bold"
                      style={{ marginLeft: 4, color: "white" }}
                    >
                      KYC {kyc.l}
                    </TText>
                  </View>
                </View>
              </View>
              <TouchableOpacity
                testID="paybid-profile-edit"
                onPress={() => router.push("/personal-info" as any)}
                style={styles.editBtnDark}
              >
                <Ionicons name="create-outline" size={20} color="white" />
              </TouchableOpacity>
            </View>

            {/* Stats agent en 3 colonnes */}
            <View style={styles.statsRow}>
              <Stat
                icon="star"
                color={paybidColors.status.pending}
                value={`${agent?.rating || 0}`}
                label="Note moy."
              />
              <Stat
                icon="checkmark-done"
                color={paybidColors.status.success}
                value={`${agent?.transfers_count || 0}`}
                label="Transferts"
              />
              <Stat
                icon="time"
                color={paybidColors.accent.light}
                value={`${agent?.days_active || 0}j`}
                label="Ancienneté"
              />
            </View>

            {/* Badge agent */}
            <View style={{ marginTop: 14, alignItems: "center" }}>
              <AgentLevelBadge
                rating={agent?.rating || 0}
                transfersCount={agent?.transfers_count || 0}
              />
            </View>
          </View>

          {/* ===== Disponibilité ===== */}
          <View style={[styles.card, { marginTop: spacing.lg }]}>
            <View style={[styles.row, { paddingVertical: 16 }]}>
              <View
                style={[
                  styles.rowIcon,
                  {
                    backgroundColor:
                      agent?.available !== false
                        ? "rgba(16,185,129,0.15)"
                        : "rgba(239,68,68,0.12)",
                  },
                ]}
              >
                <Ionicons
                  name={
                    agent?.available !== false
                      ? "radio-button-on"
                      : "radio-button-off"
                  }
                  size={20}
                  color={agent?.available !== false ? paybidColors.status.success : paybidColors.status.error}
                />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <TText variant="body" weight="extraBold">
                  Disponibilité
                </TText>
                <TText
                  variant="caption"
                  color={paybidColors.neutrals.textSecondary}
                  style={{ marginTop: 2 }}
                >
                  {agent?.available !== false
                    ? "En ligne — vous recevez des missions"
                    : "Hors-ligne — aucune nouvelle mission"}
                </TText>
              </View>
              <Switch
                testID="paybid-availability"
                value={agent?.available !== false}
                onValueChange={toggleAvailability}
                disabled={togglingAvail}
                trackColor={{
                  false: paybidColors.neutrals.border,
                  true: paybidColors.primary.base,
                }}
                thumbColor="white"
              />
            </View>
          </View>

          {/* ===== Mon agence ===== */}
          <SectionTitle label="MON AGENCE" />
          <View style={styles.card}>
            <DetailRow
              icon="business"
              label="Agence"
              value={(agent as any)?.agency_name || agent?.full_name || "—"}
              tint={paybidColors.primary.base}
            />
            <DetailRow
              icon="location"
              label="Ville"
              value={`${agent?.city || "—"}${agent?.country_code ? " (" + countryName(agent.country_code) + ")" : ""}`}
              tint={paybidColors.accent.base}
            />
            {agent?.address ? (
              <DetailRow
                icon="map"
                label="Adresse"
                value={agent.address}
                tint={paybidColors.status.info}
              />
            ) : null}
            <DetailRow
              icon="options"
              label="Modes de remise"
              value={(agent?.delivery_modes || [])
                .map((m: string) => ({ cash: "Espèces", bank: "Virement", momo: "Portefeuille mobile" }[String(m).toLowerCase()] || m))
                .join(" · ") || "—"}
              tint={paybidColors.status.pending}
            />
            <DetailRow
              icon="cash"
              label="Solde wallet"
              value={`${Number(wallet?.balance || 0).toFixed(2)} ${wallet?.currency || "EUR"}`}
              tint={paybidColors.status.success}
              last
            />
          </View>

          {/* ===== Hub sections ===== */}
          <SectionTitle label="MON COMPTE" />
          <View style={styles.card}>
            {SECTIONS.map((sec, i) => (
              <TouchableOpacity
                key={sec.title}
                testID={`paybid-hub-${sec.route.replace("/profile-", "")}`}
                onPress={() => router.push(sec.route as any)}
                activeOpacity={0.7}
                style={[
                  styles.row,
                  i < SECTIONS.length - 1 && styles.rowBorder,
                  { paddingVertical: 18 },
                ]}
              >
                <View
                  style={[
                    styles.rowIcon,
                    {
                      backgroundColor: sec.tint + "1A",
                      width: 44,
                      height: 44,
                      borderRadius: 22,
                    },
                  ]}
                >
                  <Ionicons name={sec.icon} size={22} color={sec.tint} />
                </View>
                <View style={{ flex: 1, marginLeft: 14 }}>
                  <TText variant="body" weight="extraBold">
                    {sec.title}
                  </TText>
                  <TText
                    variant="caption"
                    color={paybidColors.neutrals.textSecondary}
                    style={{ marginTop: 2 }}
                  >
                    {sec.subtitle}
                  </TText>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={20}
                  color={paybidColors.neutrals.textTertiary}
                />
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              testID="paybid-check-update"
              onPress={checkUpdate}
              activeOpacity={0.7}
              style={[
                styles.row,
                {
                  paddingVertical: 18,
                  borderTopWidth: 1,
                  borderTopColor: paybidColors.neutrals.border,
                },
              ]}
            >
              <View
                style={[
                  styles.rowIcon,
                  {
                    backgroundColor: paybidColors.overlays.primarySoft,
                    width: 44,
                    height: 44,
                    borderRadius: 22,
                  },
                ]}
              >
                <Ionicons name="cloud-download-outline" size={22} color={paybidColors.primary.base} />
              </View>
              <View style={{ flex: 1, marginLeft: 14 }}>
                <TText variant="body" weight="extraBold">
                  Mettre à jour l'application
                </TText>
                <TText
                  variant="caption"
                  color={paybidColors.neutrals.textSecondary}
                  style={{ marginTop: 2 }}
                >
                  Version {APP_VERSION} · Vérifier une nouvelle version
                </TText>
              </View>
              {checkingUpdate ? (
                <ActivityIndicator size="small" color={paybidColors.primary.base} />
              ) : (
                <Ionicons
                  name="chevron-forward"
                  size={20}
                  color={paybidColors.neutrals.textTertiary}
                />
              )}
            </TouchableOpacity>
          </View>

          {/* ===== Sessions ===== */}
          <SectionTitle label="SESSIONS ACTIVES" />
          <View style={styles.card}>
            <View style={[styles.row, { paddingVertical: 16 }]}>
              <View
                style={[
                  styles.rowIcon,
                  { backgroundColor: "rgba(16,185,129,0.18)" },
                ]}
              >
                <Ionicons name="phone-portrait" size={20} color={paybidColors.status.success} />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <TText variant="body" weight="semiBold">
                  Cet appareil
                </TText>
                <TText
                  variant="caption"
                  color={paybidColors.neutrals.textSecondary}
                >
                  {Platform.OS === "web" ? "Web" : Platform.OS} · Actif
                  maintenant
                </TText>
              </View>
              <View style={styles.activeChip}>
                <TText variant="label" weight="bold" color={paybidColors.status.success}>
                  Actif
                </TText>
              </View>
            </View>
            <TouchableOpacity
              testID="paybid-logout-all"
              style={styles.disconnectAllRow}
              onPress={() => setConfirmLogout(true)}
            >
              <View
                style={[
                  styles.rowIcon,
                  { backgroundColor: "rgba(239,68,68,0.12)" },
                ]}
              >
                <Ionicons name="log-out-outline" size={20} color={paybidColors.status.error} />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <TText variant="body" weight="semiBold" color={paybidColors.status.error}>
                  Se déconnecter
                </TText>
                <TText
                  variant="caption"
                  color={paybidColors.neutrals.textSecondary}
                  style={{ marginTop: 2 }}
                >
                  Quitter cette session
                </TText>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={paybidColors.neutrals.textTertiary}
              />
            </TouchableOpacity>
          </View>

          {/* ===== About PAYBID ===== */}
          <LinearGradient
            colors={["rgba(255,255,255,0.10)", "rgba(255,255,255,0.04)"]}
            style={styles.aboutCard}
          >
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <View style={styles.aboutLogo}>
                <Ionicons name="storefront" size={20} color="white" />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <TText variant="caption" weight="extraBold" color="white">
                  À propos de PAYBID
                </TText>
              </View>
            </View>
            <TText
              color="rgba(255,255,255,0.78)"
              style={{ marginTop: spacing.sm, fontSize: 11, lineHeight: 15 }}
            >
              PAYBID est l&apos;app compagnon des agents partenaires SENDBID. Elle
              vous met en relation avec les expéditeurs et bénéficiaires en
              temps réel pour les remises cash, virements et portefeuille mobile.
            </TText>
            <View style={styles.socialRow}>
              {SOCIALS.map((s) => (
                <TouchableOpacity
                  key={s.icon}
                  onPress={() => Linking.openURL(s.url)}
                  style={styles.socialBtn}
                >
                  <Ionicons name={s.icon} size={14} color="white" />
                </TouchableOpacity>
              ))}
            </View>
          </LinearGradient>

          {/* ===== Big logout ===== */}
          <TouchableOpacity
            testID="paybid-profile-logout"
            style={styles.logoutBtn}
            onPress={() => setConfirmLogout(true)}
            disabled={busy}
          >
            <Ionicons name="log-out-outline" size={22} color="white" />
            <TText
              variant="body"
              weight="extraBold"
              color="white"
              style={{ marginLeft: 8 }}
            >
              {busy ? "Déconnexion…" : "Se déconnecter"}
            </TText>
          </TouchableOpacity>
          <View style={{ height: spacing.xxxl }} />
        </ScrollView>
      </WebShell>
      </SafeAreaView>

      {/* ===== Confirmation déconnexion (action sensible) ===== */}
      <ConfirmModal
        visible={confirmLogout}
        title="Se déconnecter de PAYBID"
        message="Voulez-vous vraiment vous déconnecter ? Vous devrez vous reconnecter avec vos identifiants."
        confirmLabel="Se déconnecter"
        icon="log-out-outline"
        danger
        busy={busy}
        onConfirm={() => { setConfirmLogout(false); onLogout(); }}
        onCancel={() => setConfirmLogout(false)}
      />

      {/* ===== Popup mise à jour disponible ===== */}
      <CenteredModal visible={!!updateInfo} onClose={() => setUpdateInfo(null)}>
        <View style={{ alignItems: "center" }}>
          <View
            style={{
              width: 64,
              height: 64,
              borderRadius: 32,
              backgroundColor: paybidColors.overlays.primarySoft,
              alignItems: "center",
              justifyContent: "center",
              marginBottom: spacing.md,
            }}
          >
            <Ionicons name="rocket-outline" size={30} color={paybidColors.primary.base} />
          </View>
          <TText variant="title" weight="extraBold" align="center">
            Nouvelle version disponible
          </TText>
          <TText
            variant="body"
            color={paybidColors.neutrals.textSecondary}
            align="center"
            style={{ marginTop: 8 }}
          >
            PAYBID {updateInfo?.latest} est disponible. Vous utilisez la version {APP_VERSION}.
          </TText>
          {updateInfo?.notes ? (
            <TText
              variant="caption"
              color={paybidColors.neutrals.textSecondary}
              align="center"
              style={{ marginTop: 8 }}
            >
              {updateInfo.notes}
            </TText>
          ) : null}
          <TouchableOpacity
            testID="paybid-update-now-btn"
            style={{
              marginTop: spacing.lg,
              width: "100%",
              backgroundColor: paybidColors.primary.base,
              borderRadius: radii.lg,
              paddingVertical: 14,
              alignItems: "center",
            }}
            onPress={() => {
              const url = updateInfo?.url;
              setUpdateInfo(null);
              if (url) Linking.openURL(url).catch(() => showToast("Impossible d'ouvrir le lien.", "error"));
            }}
          >
            <TText variant="body" weight="extraBold" color="white">
              Télécharger maintenant
            </TText>
          </TouchableOpacity>
          <TouchableOpacity style={{ marginTop: 12, paddingVertical: 6 }} onPress={() => setUpdateInfo(null)}>
            <TText variant="body" weight="semiBold" color={paybidColors.neutrals.textSecondary}>
              Plus tard
            </TText>
          </TouchableOpacity>
        </View>
      </CenteredModal>
    </LinearGradient>
  );
}

function Stat({ icon, color, value, label }: any) {
  return (
    <View style={statStyles.cell}>
      <View
        style={[statStyles.iconWrap, { backgroundColor: "rgba(0,0,0,0.18)" }]}
      >
        <Ionicons name={icon} size={14} color={color} />
      </View>
      <TText variant="body" weight="extraBold" color="white">
        {value}
      </TText>
      <TText variant="label" color="rgba(255,255,255,0.78)">
        {label}
      </TText>
    </View>
  );
}

function SectionTitle({ label }: { label: string }) {
  return (
    <View style={{ paddingHorizontal: spacing.sm, marginTop: spacing.lg, marginBottom: 8 }}>
      <TText
        variant="caption"
        weight="extraBold"
        color="rgba(255,255,255,0.7)"
        style={{ letterSpacing: 0.8 }}
      >
        {label}
      </TText>
    </View>
  );
}

function DetailRow({ icon, label, value, tint, last }: any) {
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  return (

    <View
      style={[
        styles.row,
        !last && styles.rowBorder,
        { paddingVertical: 14 },
      ]}
    >
      <View
        style={[
          styles.rowIcon,
          { backgroundColor: (tint || paybidColors.accent.base) + "1A" },
        ]}
      >
        <Ionicons name={icon} size={18} color={tint || paybidColors.accent.base} />
      </View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <TText variant="caption" color={paybidColors.neutrals.textSecondary}>
          {label}
        </TText>
        <TText variant="body" weight="semiBold" style={{ marginTop: 2 }}>
          {value}
        </TText>
      </View>
    </View>
  );
}

const statStyles = StyleSheet.create({
  cell: {
    flex: 1,
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.15)",
    paddingVertical: 10,
    borderRadius: radii.lg,
    gap: 2,
  },
  iconWrap: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
});

const makeStyles = (c: typeof paybidColors) => StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  scrollInner: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: 30,
  },
  userHero: {
    borderRadius: radii.xxl,
    padding: spacing.xl,
    marginTop: spacing.sm,
  },
  avatarWrapBig: { position: "relative" },
  avatarBig: {
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  avatarFallbackBig: {
    alignItems: "center",
    justifyContent: "center",
  },
  onlineDot: {
    position: "absolute",
    bottom: 4,
    right: 4,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: c.status.success,
    borderWidth: 3,
    borderColor: c.primary.base,
  },
  idChip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    backgroundColor: "rgba(0,0,0,0.22)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
    marginTop: 6,
  },
  userMeta: {
    flexDirection: "row",
    marginTop: 10,
    gap: 6,
    flexWrap: "wrap",
    alignItems: "center",
  },
  kycChipDark: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.full,
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  editBtnDark: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    backgroundColor: "rgba(255,255,255,0.22)",
    alignItems: "center",
    justifyContent: "center",
  },
  statsRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: spacing.lg,
  },
  card: {
    backgroundColor: c.neutrals.surface,
    borderRadius: radii.xxl,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
  },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: c.neutrals.border },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
  },
  activeChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.full,
    backgroundColor: "rgba(16,185,129,0.15)",
  },
  disconnectAllRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: c.neutrals.border,
  },
  aboutCard: {
    borderRadius: radii.xxl,
    padding: spacing.md,
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  aboutLogo: {
    width: 36,
    height: 36,
    borderRadius: radii.lg,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  socialRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: spacing.sm,
  },
  socialBtn: {
    width: 28,
    height: 28,
    borderRadius: radii.full,
    backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.status.error,
    paddingVertical: 16,
    borderRadius: radii.xxl,
    marginTop: spacing.lg,
  },
});
