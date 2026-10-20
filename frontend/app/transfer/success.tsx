import React, { useEffect, useState } from "react";
import { useLocale } from "../../src/i18n";
import { View, StyleSheet, TouchableOpacity, Share, Platform, ScrollView, Animated, Easing } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { SafeAreaView } from "react-native-safe-area-context";
import { TText } from "../../src/components/TText";
import { StatusChip } from "../../src/components/StatusChip";
import { api } from "../../src/api";
import { colors, spacing, radii } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
/**
 * Transfer Success v4.0 — matches the "22 Transfer Success" wireframe:
 * - Dark navy hero + big green checkmark
 * - Transaction details table (# Transaction, Montant, Bénéficiaire, Fonds disponibles, Statut)
 * - Highlighted "CODE DE RETRAIT UNIQUE" card with copy/share + instruction
 * - Signed QR (HMAC-SHA256) area
 * - Two CTAs: "Suivre mon transfert" (navy) + "Nouveau transfert" (teal)
 */
export default function TransferSuccess() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const { transfer_id } = useLocalSearchParams<{ transfer_id: string }>();
  const router = useRouter();
  const [t, setT] = useState<any>(null);

  useEffect(() => {
    if (!transfer_id) return;
    api.get(`/transfers/${transfer_id}`).then((r) => setT(r.data));
  }, [transfer_id]);

  if (!t) return null;

  const copyCode = async () => {
    try {
      await Clipboard.setStringAsync(t.withdrawal_code || "");
      if (Platform.OS === "web") (window as any).alert?.("Code copié dans le presse-papiers");
    } catch {
      // Fallback web : navigator.clipboard
      if (Platform.OS === "web" && (navigator as any)?.clipboard) {
        try { await (navigator as any).clipboard.writeText(t.withdrawal_code || ""); (window as any).alert?.("Code copié"); } catch {}
      }
    }
  };
  const share = async () => {
    const msg = `Transfert SENDBID\nCode retrait : ${t.withdrawal_code}\nMontant : ${Number(t.receive_amount).toFixed(2)} ${t.destination_currency || "EUR"}`;
    try {
      if (Platform.OS === "web" && (navigator as any)?.share) {
        await (navigator as any).share({ title: "Transfert SENDBID", text: msg });
        return;
      }
      await Share.share({ message: msg });
    } catch {
      if (Platform.OS === "web") (window as any).alert?.(msg);
    }
  };

  const goTrack = () => {
    if (t.delivery_mode === "cash") {
      // "Poursuivre mon transfert" → écran live des offres agents
      router.replace(`/transfer/live-offers?transfer_id=${t.id}`);
    } else {
      router.replace(`/transfer/${t.id}`);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.primary.base }}>
      <LinearGradient colors={[colors.primary.base, colors.primary.dark]} style={styles.hero}>
        <SafeAreaView edges={["top"]}>
          <View style={styles.heroTop}>
            <TouchableOpacity onPress={() => router.replace("/(tabs)")}>
              <Ionicons name="close" size={22} color="white" />
            </TouchableOpacity>
            <TText variant="body" weight="extraBold" color="white">Transfert initié</TText>
            <View style={{ width: 22 }} />
          </View>
          <View style={styles.heroBody}>
            <LinearGradient colors={colors.gradients.success} style={styles.checkCircle}>
              <Ionicons name="checkmark" size={52} color="white" />
            </LinearGradient>
            <TText variant="title" weight="extraBold" color="white" align="center" style={{ marginTop: spacing.md }}>
              Transfert créé
            </TText>
            <TText variant="caption" color="rgba(255,255,255,0.9)" align="center" style={{ marginTop: 6, lineHeight: 18 }}>
              Votre transfert doit être confié à l&apos;agent le plus proche de vous. Nous recherchons actuellement les agents disponibles.
            </TText>
            <AnimatedGlobe />
          </View>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView style={styles.card} contentContainerStyle={styles.cardInner} showsVerticalScrollIndicator={false}>
        {/* Transaction details */}
        <View style={styles.detailsBox}>
          <Row label="# Transaction" value={`#${(t.reference || t.id).slice(-10).toUpperCase()}`} mono />
          <Row label="Montant envoyé" value={`${Number(t.send_amount).toFixed(2)} ${t.send_currency || t.source_currency || "EUR"}`} />
          <Row
            label="Bénéficiaire"
            value={t.beneficiary?.full_name || "—"}
            sub={t.destination_country}
          />
          <Row label="Statut" value={t.status || "BIDDING"} tint={colors.status.success} last statusBadge={(t.status || "BIDDING") as any} />
        </View>

        {/* CTAs — v13 : sur UNE MÊME LIGNE (spec utilisateur) */}
        <View style={{ flexDirection: "row", gap: 8, marginTop: spacing.xl }}>
          <TouchableOpacity
            testID="success-track"
            onPress={goTrack}
            style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", backgroundColor: colors.primary.base, paddingVertical: 12, paddingHorizontal: 6, borderRadius: radii.lg, gap: 5 }}
            activeOpacity={0.85}
          >
            <Ionicons name={t.delivery_mode === "cash" ? "arrow-forward" : "eye-outline"} size={15} color="white" />
            <TText variant="label" weight="extraBold" color="white" numberOfLines={1} style={{ fontSize: 12, flexShrink: 1 }}>
              {t.delivery_mode === "cash" ? "Poursuivre" : "Suivre transfert"}
            </TText>
          </TouchableOpacity>
          <TouchableOpacity
            testID="success-new"
            onPress={() => router.replace("/transfer/new")}
            style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.primary.base, paddingVertical: 12, paddingHorizontal: 6, borderRadius: radii.lg, gap: 5 }}
            activeOpacity={0.85}
          >
            <Ionicons name="add" size={15} color={colors.primary.base} />
            <TText variant="label" weight="extraBold" color={colors.primary.base} numberOfLines={1} style={{ fontSize: 12, flexShrink: 1 }}>
              Nouveau transfert
            </TText>
          </TouchableOpacity>
        </View>

        {/* Code de retrait — EN BAS DE PAGE (dernier élément), copier/partager */}
        <View style={styles.codeCard}>
          <View style={styles.codeHeader}>
            <Ionicons name="key" size={16} color={colors.status.success} />
            <TText variant="label" weight="extraBold" style={{ marginLeft: 6, letterSpacing: 1, color: colors.status.success }}>
              CODE DE RETRAIT UNIQUE
            </TText>
          </View>
          <TText variant="display" weight="extraBold" align="center" style={styles.codeValue}>
            {t.withdrawal_code}
          </TText>
          <TText variant="caption" color={colors.neutrals.textSecondary} align="center">
            À transmettre à <TText variant="caption" weight="bold">{t.beneficiary?.full_name || "votre bénéficiaire"}</TText>
          </TText>
          <TText variant="label" color={colors.neutrals.textTertiary} align="center" style={{ marginTop: 4 }}>
            À usage unique
          </TText>

          <View style={styles.codeActionsRow}>
            <TouchableOpacity testID="copy-code" style={styles.smallBtn} onPress={copyCode}>
              <Ionicons name="copy-outline" size={18} color={colors.status.success} />
              <TText variant="caption" weight="semiBold" style={{ marginLeft: 6, color: colors.status.success }}>Copier</TText>
            </TouchableOpacity>
            <TouchableOpacity testID="share-code" style={styles.smallBtn} onPress={share}>
              <Ionicons name="share-social-outline" size={18} color={colors.status.success} />
              <TText variant="caption" weight="semiBold" style={{ marginLeft: 6, color: colors.status.success }}>Partager</TText>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>

      {/* FAB chat flottant — préremplit message avec code de retrait */}
      <TouchableOpacity
        testID="success-chat-fab"
        style={styles.chatFab}
        onPress={async () => {
          const phone = (t.beneficiary?.phone || "").replace(/\D/g, "");
          const msg = `Bonjour ${t.beneficiary?.full_name || ""}, voici votre code de retrait SENDBID : ${t.withdrawal_code}. Référence : #${(t.reference || t.id).slice(-8).toUpperCase()}`;
          if (Platform.OS !== "web" && phone) {
            const wa = `whatsapp://send?phone=${phone}&text=${encodeURIComponent(msg)}`;
            try { const { Linking } = require("react-native"); await Linking.openURL(wa); return; } catch {}
          }
          try { await Share.share({ message: msg }); } catch {}
        }}
      >
        <LinearGradient colors={colors.gradients.success} style={styles.chatFabInner}>
          <Ionicons name="chatbubble-ellipses" size={26} color="white" />
        </LinearGradient>
      </TouchableOpacity>
    </View>
  );
}

function AnimatedGlobe() {
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const rotation = React.useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const animation = Animated.loop(
      Animated.timing(rotation, {
        toValue: 1,
        duration: 5000,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    animation.start();
    return () => animation.stop();
  }, [rotation]);
  const rotate = rotation.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  return (
    <View style={styles.globeWrap}>
      <Ionicons name="earth" size={48} color="white" />
      <View style={styles.globeOrbit} />
      <Animated.View style={[styles.participantsOrbit, { transform: [{ rotate }] }]}>
        <View style={[styles.participantDot, styles.senderDot]}><Ionicons name="person" size={13} color={colors.primary.base} /></View>
        <View style={[styles.participantDot, styles.agentDot]}><Ionicons name="storefront" size={13} color={colors.primary.base} /></View>
        <View style={[styles.participantDot, styles.receiverDot]}><Ionicons name="person-circle" size={14} color={colors.primary.base} /></View>
      </Animated.View>
    </View>
  );
}

function Row({ label, value, sub, tint, last, mono, statusBadge }: { label: string; value: string; sub?: string; tint?: string; last?: boolean; mono?: boolean; statusBadge?: string }) {
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  return (
    <View style={[styles.row, !last && styles.rowSep]}>
      <TText variant="caption" color={colors.neutrals.textSecondary}>{label}</TText>
      <View style={{ alignItems: "flex-end", maxWidth: "60%" }}>
        {statusBadge ? (
          <StatusChip status={statusBadge} />
        ) : (
          <TText variant="caption" weight="extraBold" align="right" style={mono ? styles.mono : undefined} color={tint}>
            {value}
          </TText>
        )}
        {sub ? (<TText variant="label" color={colors.neutrals.textTertiary}>{sub}</TText>) : null}
      </View>
    </View>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
  hero: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  heroTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingTop: spacing.sm },
  heroBody: { alignItems: "center", marginTop: spacing.lg },
  globeWrap: { width: 112, height: 112, borderRadius: 56, marginTop: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.1)" },
  globeOrbit: { position: "absolute", width: 94, height: 38, borderRadius: 47, borderWidth: 1, borderColor: "rgba(255,255,255,0.45)", transform: [{ rotate: "-18deg" }] },
  participantsOrbit: { position: "absolute", width: 104, height: 104 },
  participantDot: { position: "absolute", width: 26, height: 26, borderRadius: 13, backgroundColor: "white", alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: c.status.success },
  senderDot: { top: -2, left: 39 },
  agentDot: { right: -2, top: 48 },
  receiverDot: { bottom: -2, left: 15 },
  checkCircle: {
    width: 100, height: 100, borderRadius: 50,
    alignItems: "center", justifyContent: "center",
    shadowColor: c.status.success, shadowOpacity: 0.4, shadowRadius: 16, shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  card: {
    flex: 1, backgroundColor: c.neutrals.background,
    borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl,
    marginTop: -spacing.lg,
  },
  cardInner: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  detailsBox: {
    backgroundColor: c.neutrals.surface,
    borderRadius: radii.xl,
    borderWidth: 1, borderColor: c.neutrals.border,
    paddingHorizontal: spacing.md,
  },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 12 },
  rowSep: { borderBottomWidth: 1, borderBottomColor: c.neutrals.border },
  mono: { fontFamily: Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" }) },
  codeCard: {
    marginTop: spacing.lg,
    backgroundColor: c.overlays.successSoft,
    borderWidth: 1.5, borderColor: c.status.success,
    borderRadius: radii.xl,
    padding: spacing.lg,
    alignItems: "center",
  },
  codeHeader: { flexDirection: "row", alignItems: "center" },
  codeValue: {
    letterSpacing: 6, marginVertical: 8, color: c.status.success,
    fontFamily: Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" }),
  },
  codeActionsRow: { flexDirection: "row", gap: 12, marginTop: 14 },
  smallBtn: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 14, paddingVertical: 8,
    backgroundColor: c.neutrals.surface, borderRadius: radii.full,
    borderWidth: 1, borderColor: c.status.success,
  },
  qrBox: {
    marginTop: spacing.lg,
    backgroundColor: c.neutrals.surface,
    borderWidth: 1, borderColor: c.neutrals.border,
    borderRadius: radii.xl,
    padding: spacing.lg,
    alignItems: "center",
  },
  qrWebFallback: { width: 180, height: 180, backgroundColor: c.neutrals.surface, padding: 8, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: c.neutrals.border, borderRadius: radii.md },
  infoBox: {
    flexDirection: "row", alignItems: "flex-start",
    marginTop: spacing.lg,
    backgroundColor: c.overlays.primarySoft,
    borderRadius: radii.lg, padding: spacing.md,
    borderWidth: 1, borderColor: c.primary.base + "33",
  },
  chatFab: { position: "absolute", right: 20, bottom: 24, width: 60, height: 60, borderRadius: 30, elevation: 6 },
  chatFabInner: { width: 60, height: 60, borderRadius: 30, alignItems: "center", justifyContent: "center" },
});
