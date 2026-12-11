import React, { useState } from "react";
import { View, StyleSheet, TouchableOpacity, Image, Platform, ScrollView } from "react-native";
import Constants from "expo-constants";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { TText } from "../../src/components/TText";
import { useAuth } from "../../src/store";
import { t, useLocale } from "../../src/i18n";
import { spacing, radii, lightPaletteRef } from "../../src/theme";
import { useThemeTokens } from "../../src/themeContext";
import { api } from "../../src/api";
import { useVerifPopup } from "../../src/uiState";
import { isFullyVerified } from "../../src/utils/verification";
import ConfirmModal from "../../src/components/ConfirmModal";
import CenteredModal from "../../src/components/CenteredModal";
import { checkForUpdate, APP_VERSIONS } from "../../src/appUpdate";
import { Linking, ActivityIndicator } from "react-native";

const APP_VERSION = APP_VERSIONS.sendbid;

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
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [pendingTransfers, setPendingTransfers] = useState(0);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<{ latest: string; url: string; notes: string } | null>(null);

  // « Mettre à jour l'application » — compare la version installée à
  // version.json (repo GitHub) et propose le téléchargement direct de l'APK.
  const checkUpdate = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      const upd = await checkForUpdate("sendbid");
      if (upd) {
        setUpdateInfo({ latest: upd.latest, url: upd.url, notes: upd.notes });
      } else {
        setUpdateInfo({ latest: "", url: "", notes: "" }); // modal « à jour »
      }
    } finally {
      setCheckingUpdate(false);
    }
  };
  const showVerifPopup = useVerifPopup((s) => s.show);

  useFocusEffect(React.useCallback(() => {
    refreshMe().catch(() => {});
    // Pastille rouge sur « Gérer les transferts » = transferts non terminés
    api.get("/transfers", { params: { limit: 50 }, __silent: true } as any).then(({ data }) => {
      const pending = (data || []).filter((tr: any) =>
        !["completed", "received", "cancelled", "expired", "refunded", "failed"].includes(String(tr.status || "").toLowerCase())
      ).length;
      setPendingTransfers(pending);
    }).catch(() => {});
  }, [refreshMe]));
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


  // Mes sections — RGPD retiré (l'action "Supprimer mon compte" est déplacée dans "Mon compte")
  const SECTIONS: { title: string; subtitle: string; route: string; icon: any; tint: string; badge?: string }[] = [
    { title: "Informations personnelles", subtitle: t("profileSections.accountSubtitle"), route: "/profile-account", icon: "person-outline", tint: colors.primary.base },
    { title: t("objUi.manageTransfers"), subtitle: t("objUi.historyBenefCaps"), route: "/profile-transfers", icon: "swap-horizontal-outline", tint: colors.primary.base },
    { title: t("objUi.paymentMethods"), subtitle: t("objUi.cardsStoredDesc"), route: "/payment-methods", icon: "card-outline", tint: colors.primary.base },
    { title: t("profile.settings"), subtitle: t("profileSections.settingsSubtitle"), route: "/profile-settings", icon: "settings-outline", tint: colors.primary.base },
    { title: t("profile.support"), subtitle: t("profileSections.supportSubtitle"), route: "/profile-help", icon: "headset-outline", tint: colors.primary.base },
    { title: t("objUi.legalInfoCgu"), subtitle: t("objUi.legalDocsFull"), route: "/legal", icon: "shield-checkmark-outline", tint: colors.primary.base },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.neutrals.background }}>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        {/* Header — avatar à gauche, icônes à droite (maquette) */}
        <View style={styles.header}>
          <View style={styles.avatar}>
            {user.avatar_url
              ? <Image source={{ uri: user.avatar_url }} style={styles.avatarImg} />
              : <TText variant="label" weight="extraBold" color="white">{(user.full_name || "?").trim().split(" ").map((w: string) => w[0]).slice(0, 2).join("").toUpperCase()}</TText>}
          </View>
          <View style={{ flex: 1 }} />
          <TouchableOpacity testID="profile-qr" accessibilityLabel="Mon QR SendBid" style={styles.iconBtn} activeOpacity={0.8} onPress={() => router.push("/sbtag" as any)}>
            <Ionicons name="qr-code-outline" size={20} color={colors.primary.base} />
          </TouchableOpacity>
          <TouchableOpacity testID="profile-notifications" accessibilityLabel="Notifications" style={styles.iconBtn} activeOpacity={0.8} onPress={() => router.push("/notifications" as any)}>
            <Ionicons name="notifications-outline" size={20} color={colors.primary.base} />
          </TouchableOpacity>
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollInner} showsVerticalScrollIndicator={false}>
          {/* Photo + nom + handle centré (maquette) */}
          <View style={{ alignItems: "center", marginTop: spacing.md }}>
            <View>
              <View style={styles.avatarBig}>
                {user.avatar_url
                  ? <Image source={{ uri: user.avatar_url }} style={styles.avatarImg} />
                  : <TText variant="display" weight="extraBold" color="white">{(user.full_name || "?").charAt(0).toUpperCase()}</TText>}
              </View>
              {(user.email_verified || user.phone_verified || (user.kyc_tier ?? 0) >= 1) && (
                <View style={styles.avatarVerified}>
                  <Ionicons name="checkmark" size={11} color="white" />
                </View>
              )}
            </View>
            <TText variant="title" weight="extraBold" style={{ marginTop: 12 }}>{user.full_name}</TText>
            <TouchableOpacity testID="profile-sbtag" onPress={() => router.push("/sbtag" as any)} activeOpacity={0.8} style={{ marginTop: 4 }}>
              <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary}>@{user.profile_id}</TText>
            </TouchableOpacity>
          </View>

          {/* Bandeau de vérification — conservé (point d'entrée popup OTP) */}
          {!isFullyVerified(user) && (
            <TouchableOpacity testID="profile-open-verification" onPress={() => showVerifPopup()} activeOpacity={0.85} style={styles.verifyBanner}>
              <View style={styles.verifyBannerIcon}>
                <Ionicons name="shield-checkmark-outline" size={20} color={colors.neutrals.textSecondary} />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <TText variant="body" weight="extraBold" color={colors.neutrals.textPrimary}>{t("home.unverifiedAccount")}</TText>
                <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 1 }}>{t("home.verifyEmailPhone")}</TText>
              </View>
              <View style={styles.verifyBannerCta}>
                <TText variant="label" weight="extraBold" color={colors.neutrals.textPrimary}>{t("home.verify")}</TText>
              </View>
            </TouchableOpacity>
          )}

          {/* Menu — lignes simples blanches (maquette) */}
          <View style={{ marginTop: spacing.lg, gap: spacing.sm }}>
            {SECTIONS.map((sec) => (
              <TouchableOpacity
                key={sec.title}
                testID={`profile-hub-${sec.route.replace("/profile-", "")}`}
                onPress={() => router.push(sec.route as any)}
                activeOpacity={0.7}
                accessibilityRole="button"
                style={styles.menuRow}
              >
                <View style={styles.menuIcon}>
                  <Ionicons name={sec.icon} size={19} color={colors.neutrals.textSecondary} />
                </View>
                <TText variant="body" weight="semiBold" style={{ flex: 1, marginLeft: 12 }}>{sec.title}</TText>
                {sec.title === "Gérer les transferts" && pendingTransfers > 0 ? <View style={styles.dot} /> : null}
                {sec.title === t("profile.support") ? (
                  <View style={styles.chip247}><TText variant="label" weight="bold" color={colors.neutrals.textSecondary}>24/7</TText></View>
                ) : null}
                <Ionicons name="chevron-forward" size={18} color={colors.neutrals.textTertiary} />
              </TouchableOpacity>
            ))}
          </View>

          {/* Mettre à jour l'application — vérification version.json */}
          <TouchableOpacity
            testID="profile-check-update"
            onPress={checkUpdate}
            activeOpacity={0.7}
            style={[styles.menuRow, { marginTop: spacing.sm }]}
          >
            <View style={styles.menuIcon}>
              <Ionicons name="cloud-download-outline" size={19} color={colors.neutrals.textSecondary} />
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <TText variant="body" weight="semiBold">Mettre à jour l'application</TText>
              <TText variant="label" color={colors.neutrals.textTertiary}>Version {APP_VERSION} installée</TText>
            </View>
            {checkingUpdate ? (
              <ActivityIndicator size="small" color={colors.primary.base} />
            ) : (
              <Ionicons name="chevron-forward" size={18} color={colors.neutrals.textTertiary} />
            )}
          </TouchableOpacity>

          {/* Se déconnecter — pilule rose (maquette) */}
          <TouchableOpacity testID="profile-logout" style={styles.logoutPill} onPress={() => setConfirmLogout(true)} disabled={busy} activeOpacity={0.8}>
            <Ionicons name="power-outline" size={16} color="#E11D48" />
            <TText variant="body" weight="bold" color="#E11D48" style={{ marginLeft: 6 }}>{busy ? t("common.loading") : t("common.logout")}</TText>
          </TouchableOpacity>

          <TText variant="label" color={colors.neutrals.textTertiary} align="center" style={{ marginTop: spacing.xl }}>
            SendBid v{APP_VERSION} · Agréé ACPR
          </TText>
          <View style={{ height: spacing.xxxl }} />
        </ScrollView>
        <CenteredModal visible={!!updateInfo} onClose={() => setUpdateInfo(null)}>
        <View style={{ alignItems: "center", paddingTop: spacing.sm }}>
          <View style={{ width: 64, height: 64, borderRadius: radii.full, backgroundColor: updateInfo?.latest ? "rgba(16,185,129,0.14)" : "rgba(2,42,107,0.10)", alignItems: "center", justifyContent: "center" }}>
            <Ionicons name={updateInfo?.latest ? "cloud-download" : "checkmark-circle"} size={30} color={updateInfo?.latest ? "#10B981" : colors.primary.base} />
          </View>
          <TText variant="subtitle" weight="extraBold" align="center" style={{ marginTop: spacing.md }}>
            {updateInfo?.latest ? "Nouvelle version disponible" : "Application à jour"}
          </TText>
          <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 6 }}>
            {updateInfo?.latest
              ? `SendBid ${updateInfo.latest} est disponible. Vous utilisez la version ${APP_VERSION}.`
              : `Vous utilisez la dernière version de SendBid (v${APP_VERSION}).`}
          </TText>
          {updateInfo?.notes ? (
            <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 8, fontStyle: "italic" }}>{updateInfo.notes}</TText>
          ) : null}
          {updateInfo?.latest ? (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => { if (updateInfo?.url) Linking.openURL(updateInfo.url).catch(() => {}); }}
              style={{ marginTop: spacing.lg, backgroundColor: "#10B981", borderRadius: radii.full, paddingVertical: 14, paddingHorizontal: 28, alignSelf: "stretch", flexDirection: "row", alignItems: "center", justifyContent: "center" }}
            >
              <Ionicons name="download" size={18} color="white" />
              <TText weight="extraBold" color="white" style={{ marginLeft: 8 }}>Télécharger la mise à jour</TText>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity onPress={() => setUpdateInfo(null)} style={{ marginTop: spacing.md, padding: 8 }}>
            <TText variant="caption" weight="semiBold" color={colors.neutrals.textTertiary}>Fermer</TText>
          </TouchableOpacity>
        </View>
      </CenteredModal>
      <ConfirmModal
          visible={confirmLogout}
          title={t("home.logoutConfirm")}
          message="Vous devrez vous reconnecter pour accéder à votre compte."
          confirmLabel="Se déconnecter"
          icon="power-outline"
          danger
          busy={busy}
          onConfirm={() => { setConfirmLogout(false); onLogout(); }}
          onCancel={() => setConfirmLogout(false)}
          colors={colors}
        />
      </SafeAreaView>
    </View>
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
  // Boss : même teinte que la carte bénéficiaire (#E2E8F5), sans bordure ;
  // la pillule « Vérifier » est légèrement plus foncée, dans le même ton.
  verifyBanner: { flexDirection: "row", alignItems: "center", backgroundColor: c.overlays.primarySoft, borderRadius: radii.xl, padding: 14, marginTop: spacing.lg },
  verifyBannerIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#D8E0EE", alignItems: "center", justifyContent: "center" },
  verifyBannerCta: { backgroundColor: "#C7D2E8", paddingHorizontal: 14, paddingVertical: 8, borderRadius: radii.full },
  avatarWrapBig: { position: "relative" },
  avatarBig: { width: 92, height: 92, borderRadius: 46, backgroundColor: c.primary.base, borderWidth: 3, borderColor: c.neutrals.surface, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  avatarVerified: { position: "absolute", bottom: 2, right: 2, width: 22, height: 22, borderRadius: 11, backgroundColor: "#10B981", borderWidth: 2, borderColor: "white", alignItems: "center", justifyContent: "center" },
  avatarFallbackBig: { alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.18)" },
  idChip: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", backgroundColor: "rgba(0,0,0,0.18)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: radii.full, marginTop: 6 },
  kycChipDark: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.22)" },
  lvlChipDark: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.full, backgroundColor: "rgba(0,0,0,0.22)" },
  editBtnDark: { width: 40, height: 40, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.22)", alignItems: "center", justifyContent: "center" },
  userRow: { flexDirection: "row", alignItems: "center" },
  avatarWrap: { position: "relative" },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: c.primary.dark, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  avatarImg: { width: "100%" as any, height: "100%" as any },
  menuRow: { flexDirection: "row", alignItems: "center", paddingVertical: 14, paddingHorizontal: 14, backgroundColor: c.neutrals.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: c.neutrals.border },
  menuIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: c.overlays.primarySoft, alignItems: "center", justifyContent: "center" },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: "#E11D48", marginRight: 8 },
  chip247: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.full, backgroundColor: c.neutrals.background, borderWidth: 1, borderColor: c.neutrals.border, marginRight: 8 },
  logoutPill: { flexDirection: "row", alignItems: "center", justifyContent: "center", alignSelf: "center", marginTop: spacing.xl, paddingHorizontal: 22, paddingVertical: 10, borderRadius: radii.full, backgroundColor: "#FDE7EC" },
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
