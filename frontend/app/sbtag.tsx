import React, { useState, useRef } from "react";
import { showToast } from "../src/toastBus";
import { View, StyleSheet, TouchableOpacity, Share, ScrollView, Modal, Platform } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { goBack } from "../src/utils/goBack";
import { Ionicons } from "@expo/vector-icons";
import QRCode from "react-native-qrcode-svg";
import * as Clipboard from "expo-clipboard";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as MediaLibrary from "expo-media-library";
import Constants from "expo-constants";
import { TText } from "../src/components/TText";
import { Button } from "../src/components/Button";
import { useAuth } from "../src/store";
import { BASE } from "../src/api";
import { spacing, radii } from "../src/theme";
import { useThemedColors } from "../src/themeContext";

// SBTag v3 — Phase 3 Message 676 :
//  • Thème dynamique via useThemedColors() : bleu Sendbid ou marron Paybid
//  • Pay link pointe vers le VRAI backend (page /pay/{tag} servie par
//    le serveur — sendbid.app n'existe pas : le lien partagé était mort).
//  • Nom d'app dynamique (SBTag / PBTag) selon variant
const APP_VARIANT = Constants.expoConfig?.extra?.appVariant;
const IS_PAYBID = APP_VARIANT === "paybid";
const APP_NAME = IS_PAYBID ? "PAYBID" : "SENDBID";
const TAG_LABEL = IS_PAYBID ? "Mon PBTag" : "Mon SBTag";
const TAG_SHORT = IS_PAYBID ? "PBTag" : "SBTag";
// Boss PayBid : QR et actions en MARRON (pas orange) — trois couleurs seulement.
const ACTION_COLOR = IS_PAYBID ? "#4E1E00" : null;

export default function SBTagPage() {
  const colors = useThemedColors();
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const [showInfo, setShowInfo] = useState(false);
  const qrRef = useRef<any>(null);

  if (!user) return null;

  const sbtag = user.profile_id || "SB000000";
  // BASE = l'URL réelle du backend (EXPO_PUBLIC_BACKEND_URL) — la page
  // /pay/{tag} est servie par le serveur (deep link + instructions).
  const payLink = `${BASE}/pay/${sbtag}`;
  const initials = (user.full_name || "U")
    .split(" ")
    .filter(Boolean)
    .map((s: string) => s[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const onShare = async () => {
    try {
      await Share.share({
        title: `${TAG_LABEL} ${APP_NAME}`,
        message: `Envoyez-moi de l'argent via ${APP_NAME} — mon ${TAG_SHORT} : ${sbtag}\nLien : ${payLink}`,
      });
    } catch {}
  };

  const onCopy = async () => {
    await Clipboard.setStringAsync(payLink);
    showToast("Copié — Le lien de paiement a été copié dans le presse-papiers.", "success");
  };

  const onDownload = async () => {
    try {
      if (Platform.OS === "web") {
        const ref = qrRef.current;
        if (!ref?.toDataURL) {
          showToast("Impossible — Composant QR non prêt — réessayez dans 1 seconde.", "error");
          return;
        }
        ref.toDataURL((b64: string) => {
          const dataUrl = `data:image/png;base64,${b64}`;
          const a = document.createElement("a");
          a.href = dataUrl;
          a.download = `${TAG_SHORT.toLowerCase()}-${sbtag}.png`;
          document.body.appendChild(a); a.click(); a.remove();
        });
        return;
      }
      const ref = qrRef.current;
      if (!ref?.toDataURL) {
        return onShare();
      }
      ref.toDataURL(async (b64: string) => {
        const uri = `${FileSystem.cacheDirectory}${TAG_SHORT.toLowerCase()}-${sbtag}.png`;
        await FileSystem.writeAsStringAsync(uri, b64, { encoding: FileSystem.EncodingType.Base64 });
        try {
          const { status, canAskAgain } = await MediaLibrary.requestPermissionsAsync();
          if (status === "granted") {
            await MediaLibrary.saveToLibraryAsync(uri);
            showToast(`QR code ${TAG_SHORT} enregistré dans votre galerie.`, "success");
            return;
          }
          if (await Sharing.isAvailableAsync()) {
            await Sharing.shareAsync(uri, { dialogTitle: `Enregistrer mon QR ${TAG_SHORT}`, mimeType: "image/png" });
          } else if (!canAskAgain) {
            showToast("Permission refusée — Autorisez l'accès aux médias dans les paramètres pour enregistrer le QR.", "error");
          }
        } catch {
          if (await Sharing.isAvailableAsync()) {
            await Sharing.shareAsync(uri, { dialogTitle: `Enregistrer mon QR ${TAG_SHORT}`, mimeType: "image/png" });
          }
        }
      });
    } catch (e: any) {
      showToast("Téléchargement impossible — essayez le bouton Partager.", "error");
    }
  };

  const onScan = () => router.push("/qrscan" as any);

  // Couleur d'accent secondaire pour le pill/avatar (vert pour Sendbid, ocre pour Paybid)
  const ACCENT = IS_PAYBID ? "#E5A443" : "#04d46f";
  const ACCENT_DARK = IS_PAYBID ? "#B45309" : "#04ba28";

  return (
    <View style={[styles.bg, { backgroundColor: colors.primary.base }]}>
      <LinearGradient colors={[colors.primary.base, colors.primary.dark] as any} style={styles.hero}>
        <SafeAreaView edges={["top"]}>
          <View style={styles.heroTop}>
            <TouchableOpacity onPress={() => goBack(router)} style={styles.iconBtn}>
              <Ionicons name="chevron-back" size={20} color="white" />
            </TouchableOpacity>
            <TText variant="title" weight="extraBold" color="white">{TAG_LABEL}</TText>
            <TouchableOpacity onPress={() => setShowInfo(true)} style={styles.iconBtn}>
              <Ionicons name="information-circle-outline" size={22} color="white" />
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView style={[styles.card, { backgroundColor: colors.neutrals.background }]} contentContainerStyle={styles.cardInner} showsVerticalScrollIndicator={false}>
        {/* Avatar + nom */}
        <View style={styles.avatarBox}>
          <LinearGradient colors={[ACCENT, ACCENT_DARK] as any} style={[styles.avatarCircle, { shadowColor: ACCENT_DARK }]}>
            <TText variant="title" weight="extraBold" color="white">{initials}</TText>
          </LinearGradient>
          <TText variant="title" weight="extraBold" align="center" style={{ marginTop: 10 }} color={colors.neutrals.textPrimary}>
            {user.full_name}
          </TText>
          <View style={[styles.sbtagPill, { backgroundColor: colors.primary.base + "22" }]}>
            <Ionicons name="pricetag" size={14} color={colors.primary.base} />
            <TText variant="caption" weight="extraBold" color={colors.primary.base} style={{ marginLeft: 6, letterSpacing: 1 }}>
              @{sbtag}
            </TText>
          </View>
        </View>

        {/* Texte explicatif */}
        <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 12, marginBottom: spacing.lg, paddingHorizontal: spacing.md }}>
          Votre {TAG_SHORT} est votre identifiant unique {APP_NAME}. Partagez-le pour recevoir des paiements ou scanner celui d&apos;un proche pour lui envoyer de l&apos;argent.
        </TText>

        {/* QR code */}
        <View style={[styles.qrBox, { backgroundColor: colors.neutrals.surface, borderColor: colors.neutrals.border }]}>
          <View style={[styles.qrInner, { borderColor: colors.primary.base + "22" }]}>
            <QRCode
              value={payLink}
              size={IS_PAYBID ? 168 : 200}
              color={IS_PAYBID ? "#4E1E00" : colors.primary.base}
              backgroundColor="white"
              getRef={(c) => { qrRef.current = c; }}
            />
          </View>
          <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 12 }}>
            Lien de paiement
          </TText>
          <TouchableOpacity onPress={onCopy} style={styles.linkRow}>
            <TText variant="caption" weight="bold" color={colors.primary.base} numberOfLines={1}>
              {payLink}
            </TText>
            <Ionicons name="copy-outline" size={14} color={colors.primary.base} style={{ marginLeft: 6 }} />
          </TouchableOpacity>
        </View>

        {/* Actions principales */}
        <View style={styles.actionsRow}>
          <ActionBtn testID="sbtag-share" icon="share-social-outline" label="Partager" color={ACTION_COLOR || colors.primary.base} colors={colors} onPress={onShare} />
          <ActionBtn testID="sbtag-download" icon="download-outline" label="Télécharger" color={ACTION_COLOR || ACCENT_DARK} colors={colors} onPress={onDownload} />
          <ActionBtn testID="sbtag-scan" icon="scan-outline" label="Scanner" color={ACTION_COLOR || colors.primary.dark} colors={colors} onPress={onScan} />
        </View>

        {/* Actions secondaires */}
        <TouchableOpacity testID="sbtag-request" style={[styles.bigBtn, { backgroundColor: colors.neutrals.surface, borderColor: colors.neutrals.border }]} onPress={onShare}>
          <View style={[styles.bigIcon, { backgroundColor: ACTION_COLOR || ACCENT_DARK }]}>
            <Ionicons name="arrow-down-circle" size={22} color="white" />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <TText weight="extraBold" color={colors.neutrals.textPrimary}>Demander un paiement</TText>
            <TText variant="caption" color={colors.neutrals.textSecondary}>Partagez votre {TAG_SHORT} pour recevoir de l&apos;argent</TText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.neutrals.textTertiary} />
        </TouchableOpacity>

        <TouchableOpacity testID="sbtag-send" style={[styles.bigBtn, { backgroundColor: colors.neutrals.surface, borderColor: colors.neutrals.border }]} onPress={() => router.push("/wallet/p2p" as any)}>
          <View style={[styles.bigIcon, { backgroundColor: ACTION_COLOR || colors.primary.base }]}>
            <Ionicons name="paper-plane" size={22} color="white" />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <TText weight="extraBold" color={colors.neutrals.textPrimary}>Envoyer un paiement</TText>
            <TText variant="caption" color={colors.neutrals.textSecondary}>Saisissez un {TAG_SHORT}, email ou téléphone</TText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.neutrals.textTertiary} />
        </TouchableOpacity>
      </ScrollView>

      {/* Info modal */}
      <Modal visible={showInfo} transparent animationType="fade" onRequestClose={() => setShowInfo(false)}>
        <TouchableOpacity activeOpacity={1} style={styles.modalBg} onPress={() => setShowInfo(false)}>
          <View style={[styles.modalCard, { backgroundColor: colors.neutrals.surface }]}>
            <Ionicons name="information-circle" size={32} color={colors.primary.base} style={{ alignSelf: "center" }} />
            <TText variant="subtitle" weight="extraBold" align="center" style={{ marginTop: 8 }} color={colors.neutrals.textPrimary}>
              Qu&apos;est-ce que le {TAG_SHORT} ?
            </TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 10, lineHeight: 18 }}>
              Le {TAG_SHORT} est votre identifiant unique {APP_NAME} (ex : @{sbtag}). Il remplace votre numéro de téléphone ou votre email pour recevoir des paiements de manière simple et sécurisée.{"\n\n"}
              • Partagez-le par message ou réseaux sociaux{"\n"}
              • Présentez le QR code pour un paiement en personne{"\n"}
              • Aucune information bancaire n&apos;est exposée
            </TText>
            <Button title="Compris" onPress={() => setShowInfo(false)} style={{ marginTop: spacing.lg, backgroundColor: colors.primary.base }} />
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

function ActionBtn({ testID, icon, label, color, colors, onPress }: { testID: string; icon: any; label: string; color: string; colors: any; onPress: () => void }) {
  return (
    <TouchableOpacity testID={testID} onPress={onPress} style={[styles.actionBtn, { backgroundColor: colors.neutrals.surface, borderColor: colors.neutrals.border }]} activeOpacity={0.85}>
      <View style={[styles.actionIcon, { backgroundColor: color }]}>
        <Ionicons name={icon} size={20} color="white" />
      </View>
      <TText variant="label" weight="extraBold" align="center" style={{ marginTop: 6 }} color={colors.neutrals.textPrimary}>{label}</TText>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1 },
  hero: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl + 8 },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: spacing.sm },
  iconBtn: { width: 36, height: 36, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  card: { flex: 1, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, marginTop: -spacing.lg },
  cardInner: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  avatarBox: { alignItems: "center", marginTop: spacing.sm },
  avatarCircle: { width: 80, height: 80, borderRadius: 40, alignItems: "center", justifyContent: "center", elevation: 4, shadowOpacity: 0.4, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  sbtagPill: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, marginTop: 8 },
  qrBox: { borderRadius: radii.xl, padding: spacing.lg, alignItems: "center", borderWidth: 1 },
  qrInner: { padding: 12, backgroundColor: "white", borderRadius: radii.lg, borderWidth: 2 },
  linkRow: { flexDirection: "row", alignItems: "center", marginTop: 4, paddingHorizontal: 12 },
  actionsRow: { flexDirection: "row", justifyContent: "space-between", gap: 8, marginTop: spacing.lg },
  actionBtn: { flex: 1, alignItems: "center", borderRadius: radii.xl, borderWidth: 1, paddingVertical: spacing.md },
  actionIcon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  bigBtn: { flexDirection: "row", alignItems: "center", borderRadius: radii.xl, borderWidth: 1, padding: spacing.md, marginTop: spacing.md },
  bigIcon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  modalBg: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center", padding: spacing.lg },
  modalCard: { width: "100%", maxWidth: 380, borderRadius: radii.xxl, padding: spacing.lg },
});
