import React, { useState } from "react";
import { View, StyleSheet, TouchableOpacity, Image, Alert, Platform, ScrollView, Linking, Modal, ActivityIndicator } from "react-native";
import Constants from "expo-constants";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { TText } from "../../src/components/TText";
import { SendBidLogo } from "../../src/components/Logo";
import { useAuth } from "../../src/store";
import { t, useLocale } from "../../src/i18n";
import { spacing, radii, lightPaletteRef } from "../../src/theme";
import { useThemeTokens } from "../../src/themeContext";
import { api } from "../../src/api";
import { showToast } from "../../src/toastBus";
import { confirmAction } from "../../src/confirm";
import { useVerifPopup } from "../../src/uiState";
import { isFullyVerified } from "../../src/utils/verification";

const APP_VERSION = Constants.expoConfig?.version || "1.0.0";
const APP_VARIANT = Constants.expoConfig?.extra?.appVariant || "sendbid";

function isNewerVersion(latest: string, current: string): boolean {
  const pa = String(latest || "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = String(current || "").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const a = pa[i] || 0, b = pb[i] || 0;
    if (a > b) return true;
    if (a < b) return false;
  }
  return false;
}

/**
 * Profil v6.0 — Pure Fintech Design (Revolut/Wise/N26 inspired)
 * - Fond plein dégradé sombre (Imperial Blue → Navy Black)
 * - Cartes blanches arrondies (radius 24) flottant sur le gradient
 * - Sections groupées avec titre "chip" pill au-dessus de chaque card
 * - Aucune section Bénéficiaire (gérée via Transfert / Wallet / Services)
 * - Sessions actives en bas avec zone de danger
 * Ce design devient la référence visuelle GLOBALE de l'app.
 */
type Row = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  route?: string;
  tint?: string;
  onPress?: () => void;
  danger?: boolean;
};

const SOCIALS: { icon: keyof typeof Ionicons.glyphMap; url: string }[] = [
  { icon: "logo-facebook", url: "https://facebook.com/sendbid" },
  { icon: "logo-twitter", url: "https://twitter.com/sendbid" },
  { icon: "logo-instagram", url: "https://instagram.com/sendbid" },
  { icon: "logo-linkedin", url: "https://linkedin.com/company/sendbid" },
  { icon: "logo-tiktok", url: "https://tiktok.com/@sendbid" },
  { icon: "logo-snapchat", url: "https://snapchat.com/add/sendbid" },
];

export default function Profile() {
  // Abonnement i18n pour re-render sur changement de locale
  useLocale((s) => s.locale);
  const router = useRouter();
  const { tokens } = useThemeTokens();
  const colors = tokens;
  const styles = makeStyles(tokens);
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const refreshMe = useAuth((s) => s.refreshMe);
  const [busy, setBusy] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<{ latest: string; url: string; notes: string } | null>(null);
  const showVerifPopup = useVerifPopup((s) => s.show);

  const checkUpdate = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      const { data } = await api.get("/app-version", { params: { variant: APP_VARIANT } });
      if (isNewerVersion(data?.latest_version, APP_VERSION)) {
        setUpdateInfo({ latest: data.latest_version, url: data.update_url, notes: data.notes || "" });
      } else {
        showToast(t("profile.upToDate"), "success");
      }
    } catch {
      showToast("Impossible de joindre le serveur. Vérifiez votre connexion.", "error");
    } finally { setCheckingUpdate(false); }
  };

  useFocusEffect(React.useCallback(() => { refreshMe().catch(() => {}); }, [refreshMe]));
  if (!user) return null;

  const onLogout = async () => {
    if (busy) return;
    setBusy(true);
    // Ordre critique : vider le store AVANT de naviguer — sinon la garde
    // _layout lance sa propre redirection pendant que le replace démonte
    // l'écran profil → crash natif Android (fermeture brutale de l'app).
    // Vider le store/system AVANT de naviguer — sinon la session persistée
    // (AsyncStorage) est restaurée au rechargement et la garde _layout
    // renvoie l'utilisateur connecté → boucle de déconnexion.
    try { await logout(); } catch (e) { console.warn("logout err", e); }
    if (Platform.OS === "web" && typeof window !== "undefined") {
      try { window.location.replace("/welcome"); } catch { router.replace("/welcome"); }
    } else {
      router.replace("/welcome");
    }
    setBusy(false);
  };

  const KYC = {
    0: { l: "Niveau 0", c: "#9CA3AF", b: "rgba(156,163,175,0.18)" },
    1: { l: "Niveau 1", c: "#60A5FA", b: "rgba(96,165,250,0.18)" },
    2: { l: "Niveau 2", c: "#34D399", b: "rgba(52,211,153,0.18)" },
    3: { l: "Niveau 3", c: "#A78BFA", b: "rgba(167,139,250,0.18)" },
  } as any;
  const kyc = KYC[user.kyc_tier ?? 1] || KYC[1];

  // Type de compte : pour afficher uniquement le bon écran KYC (personne physique vs entreprise)
  const isCorporate = (user as any)?.account_type === "corporate" || (user as any)?.is_corporate === true;

  // Mes sections — RGPD retiré (l'action "Supprimer mon compte" est déplacée dans "Mon compte")
  const SECTIONS: { title: string; subtitle: string; route: string; icon: any; tint: string; badge?: string }[] = [
    { title: "Informations personnelles", subtitle: t("profileSections.accountSubtitle"), route: "/profile-account", icon: "person-outline", tint: colors.primary.base },
    { title: "Gérer les transferts", subtitle: "Historique, bénéficiaires et plafonds", route: "/profile-transfers", icon: "swap-horizontal-outline", tint: colors.primary.base },
    { title: "Moyens de paiement", subtitle: "Cartes et moyens de paiement enregistrés", route: "/payment-methods", icon: "card-outline", tint: colors.primary.base },
    { title: t("profile.settings"), subtitle: t("profileSections.settingsSubtitle"), route: "/profile-settings", icon: "settings-outline", tint: colors.primary.base },
    { title: t("profile.support"), subtitle: t("profileSections.supportSubtitle"), route: "/profile-help", icon: "headset-outline", tint: colors.primary.base },
    { title: "Informations légales & CGU", subtitle: "Conditions et documents légaux", route: "/legal", icon: "shield-checkmark-outline", tint: colors.primary.base },
  ];

  return (
    <LinearGradient colors={[colors.neutrals.background, colors.neutrals.background]} style={{ flex: 1 }} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }}>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        {/* Header */}
        <View style={styles.header}>
          <TText variant="title" weight="extraBold" color={colors.primary.base}>{t("profile.title")}</TText>
          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            <TouchableOpacity testID="profile-qr" accessibilityLabel="Mon QR SendBid" style={styles.iconBtn} activeOpacity={0.8} onPress={() => router.push("/sbtag" as any)}>
              <Ionicons name="qr-code-outline" size={20} color={colors.primary.base} />
            </TouchableOpacity>
            <TouchableOpacity testID="profile-notifications" accessibilityLabel="Notifications" style={styles.iconBtn} activeOpacity={0.8} onPress={() => router.push("/notifications" as any)}>
              <Ionicons name="notifications-outline" size={20} color={colors.primary.base} />
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollInner} showsVerticalScrollIndicator={false}>
          {/* User Hero Card — dégradé fintech */}
          <LinearGradient colors={[colors.primary.base, colors.primary.dark]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.userHero}>
            <View style={styles.heroCircle1} />
            <View style={styles.heroCircle2} />
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <View style={styles.avatarWrapBig}>
                {user.avatar_url ? (
                  <Image source={{ uri: user.avatar_url }} style={styles.avatarBig} />
                ) : (
                  <View style={[styles.avatarBig, styles.avatarFallbackBig]}>
                    <TText variant="display" weight="extraBold" color="white">{(user.full_name || "?").charAt(0).toUpperCase()}</TText>
                  </View>
                )}
                {user.kyc_tier >= 2 && (
                  <View style={styles.avatarVerified}>
                    <Ionicons name="checkmark" size={10} color="white" />
                  </View>
                )}
              </View>
              <View style={{ flex: 1, marginLeft: spacing.lg }}>
                <TText variant="title" weight="extraBold" color="white" numberOfLines={2}>{user.full_name}</TText>
                <TouchableOpacity testID="profile-sbtag" onPress={() => router.push("/sbtag" as any)} style={styles.idChip} activeOpacity={0.8}>
                  <Ionicons name="qr-code" size={10} color="white" />
                  <TText variant="label" weight="extraBold" color="white" style={{ marginLeft: 4, letterSpacing: 0.5 }}>
                    @{user.profile_id}
                  </TText>
                  <Ionicons name="chevron-forward" size={10} color="white" style={{ marginLeft: 4 }} />
                </TouchableOpacity>
                <View style={[styles.userMeta, { marginTop: 10 }]}>
                  <View style={[styles.kycChipDark]}>
                    <Ionicons name="shield-checkmark" size={11} color="white" />
                    <TText variant="label" weight="bold" style={{ marginLeft: 4, color: "white" }}>KYC {kyc.l}</TText>
                  </View>
                  <View style={styles.lvlChipDark}>
                    <Ionicons name="trophy" size={11} color="#FCD34D" />
                    <TText variant="label" weight="bold" style={{ marginLeft: 4, color: "white" }}>{user.loyalty_level || "Bronze"}</TText>
                  </View>
                </View>
              </View>
              <TouchableOpacity onPress={() => router.push("/personal-info" as any)} style={styles.editBtnDark}>
                <Ionicons name="create-outline" size={20} color="white" />
              </TouchableOpacity>
            </View>

            {/* Coordonnées du compte — badges vérifiés */}
            <View style={styles.heroDivider} />
            <View style={styles.heroContacts}>
              {user.email ? (
                <View style={styles.contactChip}>
                  <Ionicons name="mail-outline" size={12} color="rgba(255,255,255,0.9)" />
                  <TText variant="label" weight="semiBold" color="white" numberOfLines={1} style={{ marginLeft: 5, flexShrink: 1 }}>{user.email}</TText>
                  {user.email_verified ? <Ionicons name="checkmark-circle" size={12} color="#BBF7D0" style={{ marginLeft: 4 }} /> : null}
                </View>
              ) : null}
              {user.phone ? (
                <View style={styles.contactChip}>
                  <Ionicons name="call-outline" size={12} color="rgba(255,255,255,0.9)" />
                  <TText variant="label" weight="semiBold" color="white" numberOfLines={1} style={{ marginLeft: 5 }}>{user.phone}</TText>
                  {user.phone_verified ? <Ionicons name="checkmark-circle" size={12} color="#BBF7D0" style={{ marginLeft: 4 }} /> : null}
                </View>
              ) : null}
            </View>
          </LinearGradient>

          {/* Bandeau de vérification — point d'entrée manuel vers la popup OTP */}
          {!isFullyVerified(user) && (
            <TouchableOpacity
              testID="profile-open-verification"
              onPress={() => showVerifPopup()}
              activeOpacity={0.85}
              style={styles.verifyBanner}
            >
              <View style={styles.verifyBannerIcon}>
                <Ionicons name="shield-checkmark-outline" size={20} color="#B45309" />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <TText variant="body" weight="extraBold" color="#92400E">Compte non vérifié</TText>
                <TText variant="caption" color="#B45309" style={{ marginTop: 1 }}>
                  Vérifiez votre email et votre téléphone
                </TText>
              </View>
              <View style={styles.verifyBannerCta}>
                <TText variant="label" weight="extraBold" color="white">Vérifier</TText>
              </View>
            </TouchableOpacity>
          )}

          {/* Sections — Toutes les têtes regroupées dans un seul conteneur cliquable */}
          <View style={{ marginTop: spacing.lg, gap: spacing.sm }}>
            {SECTIONS.map((sec) => (
              <TouchableOpacity
                key={sec.title}
                testID={`profile-hub-${sec.route.replace("/profile-", "")}`}
                onPress={() => router.push(sec.route as any)}
                activeOpacity={0.7}
                accessibilityRole="button"
                style={[styles.row, { paddingVertical: 16, backgroundColor: colors.neutrals.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.neutrals.border }]}
              >
                <View style={[styles.rowIcon, { backgroundColor: sec.tint + "1A", width: 44, height: 44, borderRadius: 22 }]}>
                  <Ionicons name={sec.icon} size={22} color={sec.tint} />
                </View>
                <View style={{ flex: 1, marginLeft: 14 }}>
                  <TText variant="body" weight="extraBold">{sec.title}</TText>
                  <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 2 }}>{sec.subtitle}</TText>
                </View>
                {sec.badge ? (
                  <View style={[styles.rowBadge, { backgroundColor: sec.tint + "14" }]}>
                    <TText variant="label" weight="bold" color={sec.tint}>{sec.badge}</TText>
                  </View>
                ) : null}
                <Ionicons name="chevron-forward" size={20} color={colors.neutrals.textTertiary} />
              </TouchableOpacity>
            ))}
          </View>

          {/* Mise à jour de l'application */}
          <View style={[styles.card, { marginTop: spacing.lg }]}>
            <TouchableOpacity testID="profile-check-update" onPress={checkUpdate} disabled={checkingUpdate} activeOpacity={0.7} style={[styles.row, { paddingVertical: 16 }]}>
              <View style={[styles.rowIcon, { backgroundColor: colors.overlays.primarySoft, width: 44, height: 44, borderRadius: 22 }]}>
                {checkingUpdate ? <ActivityIndicator size="small" color={colors.primary.light} /> : <Ionicons name="cloud-download-outline" size={22} color={colors.primary.light} />}
              </View>
              <View style={{ flex: 1, marginLeft: 14 }}>
                <TText variant="body" weight="extraBold">{t("profile.checkUpdate")}</TText>
                <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 2 }}>
                  {t("profile.checkUpdateSubtitle", { version: APP_VERSION })}
                </TText>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.neutrals.textTertiary} />
            </TouchableOpacity>
          </View>

          {/* Sessions actives — Zone de danger */}
          <View style={{ marginTop: spacing.lg }}>
            <View style={styles.sectionHead}>
              <TText variant="caption" weight="extraBold" color={colors.neutrals.textSecondary} style={{ letterSpacing: 0.8 }}>
                SESSIONS ACTIVES
              </TText>
            </View>
            <View style={styles.card}>
              <View style={[styles.row, { paddingVertical: 16 }]}>
                <View style={[styles.rowIcon, { backgroundColor: colors.overlays.successSoft }]}>
                  <Ionicons name="phone-portrait" size={20} color={colors.status.success} />
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <TText variant="body" weight="semiBold">{t("profile.thisDevice")}</TText>
                  <TText variant="caption" color={colors.neutrals.textSecondary}>{Platform.OS === "web" ? "Web" : Platform.OS} • {t("profile.activeNow")}</TText>
                </View>
                <View style={styles.activeChip}><TText variant="label" weight="bold" color={colors.status.success}>{t("profile.active")}</TText></View>
              </View>
              <TouchableOpacity
                testID="logout-all-devices"
                style={styles.disconnectAllRow}
                onPress={() => confirmAction(t("profile.confirmLogoutTitle"), t("profile.confirmLogoutMsg"), onLogout, t("common.confirm"), t("common.cancel"))}
              >
                <View style={[styles.rowIcon, { backgroundColor: colors.overlays.errorSoft }]}>
                  <Ionicons name="log-out-outline" size={20} color={colors.status.error} />
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <TText variant="body" weight="semiBold" color={colors.status.error}>{t("profile.disconnectAllDevices")}</TText>
                  <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 2 }}>{t("profile.disconnectAllSubtitle")}</TText>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.neutrals.textTertiary} />
              </TouchableOpacity>
            </View>
          </View>

          {/* À propos card — gradient sombre (texte compact, icônes sociaux réduites) */}
          <LinearGradient colors={[colors.primary.base, colors.primary.dark]} style={styles.aboutCard}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <View style={styles.aboutLogo}><SendBidLogo size={28} /></View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <TText variant="caption" weight="extraBold" color="white">{t("profile.aboutSendbid")}</TText>
              </View>
            </View>
            <TText color="rgba(255,255,255,0.78)" style={{ marginTop: spacing.sm, fontSize: 11, lineHeight: 15 }}>
              {t("profile.aboutDescription")}
            </TText>
            <View style={styles.socialRow}>
              {SOCIALS.map((s) => (
                <TouchableOpacity key={s.icon} onPress={() => Linking.openURL(s.url)} style={styles.socialBtn}>
                  <Ionicons name={s.icon} size={14} color="white" />
                </TouchableOpacity>
              ))}
            </View>
          </LinearGradient>

          {/* Logout big button */}
          <TouchableOpacity testID="profile-logout" style={styles.logoutBtn} onPress={onLogout} disabled={busy}>
            <Ionicons name="log-out-outline" size={22} color="white" />
            <TText variant="body" weight="extraBold" color="white" style={{ marginLeft: 8 }}>{busy ? t("common.loading") : t("common.logout")}</TText>
          </TouchableOpacity>
          <TText variant="label" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: spacing.lg }}>
            SENDBID • v{APP_VERSION}
          </TText>
          <View style={{ height: spacing.xxxl }} />
        </ScrollView>
      </SafeAreaView>

      {/* Popup mise à jour disponible */}
      <Modal visible={!!updateInfo} transparent animationType="fade" onRequestClose={() => setUpdateInfo(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalIconWrap}>
              <Ionicons name="rocket-outline" size={30} color={colors.primary.light} />
            </View>
            <TText variant="title" weight="extraBold" align="center">{t("profile.updateAvailableTitle")}</TText>
            <TText variant="body" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 8 }}>
              {t("profile.updateAvailableMsg", { latest: updateInfo?.latest || "" })}
            </TText>
            {updateInfo?.notes ? (
              <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 8 }}>{updateInfo.notes}</TText>
            ) : null}
            <TouchableOpacity
              testID="update-now-btn"
              style={styles.modalPrimaryBtn}
              onPress={() => {
                const url = updateInfo?.url;
                setUpdateInfo(null);
                if (url) Linking.openURL(url).catch(() => showToast("Impossible d'ouvrir le lien.", "error"));
              }}
            >
              <TText variant="body" weight="extraBold" color="white">{t("profile.updateNow")}</TText>
            </TouchableOpacity>
            <TouchableOpacity style={{ marginTop: 12, paddingVertical: 6 }} onPress={() => setUpdateInfo(null)}>
              <TText variant="body" weight="semiBold" color={colors.neutrals.textSecondary}>{t("profile.later")}</TText>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </LinearGradient>
  );
}

const makeStyles = (c: typeof lightPaletteRef) => StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  iconBtn: { width: 40, height: 40, borderRadius: radii.full, backgroundColor: c.neutrals.surface, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: c.neutrals.border },
  scrollInner: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: 30 },
  userCard: { backgroundColor: c.neutrals.surface, borderRadius: radii.xxl, padding: spacing.lg },
  userHero: { borderRadius: radii.xxl, padding: spacing.xl, marginTop: spacing.sm, overflow: "hidden" },
  heroCircle1: { position: "absolute", width: 200, height: 200, borderRadius: 100, backgroundColor: "rgba(255,255,255,0.08)", top: -80, right: -60 },
  heroCircle2: { position: "absolute", width: 130, height: 130, borderRadius: 65, backgroundColor: "rgba(0,0,0,0.06)", bottom: -50, left: -40 },
  heroDivider: { height: 1, backgroundColor: "rgba(255,255,255,0.20)", marginTop: spacing.lg, marginBottom: spacing.md },
  heroContacts: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  contactChip: { flexDirection: "row", alignItems: "center", backgroundColor: "rgba(0,0,0,0.18)", paddingHorizontal: 10, paddingVertical: 5, borderRadius: radii.full },
  verifyBanner: { flexDirection: "row", alignItems: "center", backgroundColor: "#FFFBEB", borderRadius: radii.xl, padding: 14, marginTop: spacing.lg, borderWidth: 1, borderColor: "#FDE68A" },
  verifyBannerIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#FEF3C7", alignItems: "center", justifyContent: "center" },
  verifyBannerCta: { backgroundColor: "#D97706", paddingHorizontal: 14, paddingVertical: 8, borderRadius: radii.full },
  avatarWrapBig: { position: "relative" },
  avatarBig: { width: 92, height: 92, borderRadius: 46, backgroundColor: "rgba(255,255,255,0.18)", borderWidth: 3, borderColor: "rgba(255,255,255,0.35)" },
  avatarVerified: { position: "absolute", bottom: 2, right: 2, width: 22, height: 22, borderRadius: 11, backgroundColor: "#10B981", borderWidth: 2, borderColor: "white", alignItems: "center", justifyContent: "center" },
  avatarFallbackBig: { alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.18)" },
  idChip: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", backgroundColor: "rgba(0,0,0,0.18)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: radii.full, marginTop: 6 },
  kycChipDark: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.22)" },
  lvlChipDark: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.full, backgroundColor: "rgba(0,0,0,0.22)" },
  editBtnDark: { width: 40, height: 40, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.22)", alignItems: "center", justifyContent: "center" },
  userRow: { flexDirection: "row", alignItems: "center" },
  avatarWrap: { position: "relative" },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: c.primary.base + "22" },
  avatarFallback: { alignItems: "center", justifyContent: "center", backgroundColor: c.primary.base },
  userMeta: { flexDirection: "row", marginTop: 6, gap: 6 },
  kycChip: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.full },
  lvlChip: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.full, backgroundColor: c.overlays.goldSoft },
  editBtn: { width: 36, height: 36, borderRadius: radii.full, backgroundColor: c.overlays.primarySoft, alignItems: "center", justifyContent: "center" },
  sectionHead: { paddingHorizontal: spacing.sm, marginBottom: 8 },
  card: { backgroundColor: c.neutrals.surface, borderRadius: radii.xxl, overflow: "hidden", shadowColor: "#000", shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.15, shadowRadius: 20, elevation: 8 },
  rowBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.full, marginRight: 8 },
  tocChip: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.full, backgroundColor: c.overlays.primarySoft, borderWidth: 1, borderColor: c.primary.base + "33" },
  unifiedCard: { paddingTop: 4, paddingBottom: 4 },
  innerSectionHead: { paddingHorizontal: spacing.md, paddingTop: 14, paddingBottom: 8, borderTopWidth: 6, borderTopColor: c.neutrals.border },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.md, paddingVertical: 14 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: c.neutrals.border },
  rowIcon: { width: 36, height: 36, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
  activeChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.full, backgroundColor: c.overlays.successSoft },
  disconnectAllRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.md, paddingVertical: 14, borderTopWidth: 1, borderTopColor: c.neutrals.border },
  dangerZone: { padding: spacing.md, borderTopWidth: 1, borderTopColor: c.neutrals.border, backgroundColor: c.overlays.errorSoft },
  dangerBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 12, marginTop: 8, backgroundColor: c.neutrals.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: c.status.error },
  aboutCard: { borderRadius: radii.xxl, padding: spacing.md, marginTop: spacing.md, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)" },
  aboutLogo: { width: 36, height: 36, borderRadius: radii.lg, backgroundColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center" },
  socialRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: spacing.sm },
  socialBtn: { width: 28, height: 28, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  logoutBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", backgroundColor: c.status.error, paddingVertical: 16, borderRadius: radii.xxl, marginTop: spacing.lg },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center", padding: spacing.lg },
  modalCard: { width: "100%", maxWidth: 380, backgroundColor: c.neutrals.surface, borderRadius: radii.xxl, padding: spacing.xl, alignItems: "center" },
  modalIconWrap: { width: 64, height: 64, borderRadius: 32, backgroundColor: c.overlays.primarySoft, alignItems: "center", justifyContent: "center", marginBottom: spacing.md },
  modalPrimaryBtn: { marginTop: spacing.lg, width: "100%", backgroundColor: c.primary.base, borderRadius: radii.lg, paddingVertical: 14, alignItems: "center" },
});
