import React, { useEffect, useState } from "react";
import { countryName } from "../../src/utils/countryNames";
import { t, useLocale, localeTag } from "../../src/i18n";
import { View, StyleSheet, TouchableOpacity, ScrollView, Linking, Platform, Share } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { goBack } from "../../src/utils/goBack";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import QRCode from "react-native-qrcode-svg";
import { SafeAreaView } from "react-native-safe-area-context";
import { TText } from "../../src/components/TText";
import { Button } from "../../src/components/Button";
import { SendBidLogo } from "../../src/components/Logo";
import { api, apiError, BASE } from "../../src/api";
import { useAuth } from "../../src/store";
import { colors, spacing, radii } from "../../src/theme";
import { fmtAmount, fmtRateStrongToWeak, modeLabel } from "../../src/txLabels";
import { useThemedColors } from "../../src/themeContext";
import { ccy } from "../../src/utils/money";
/**
 * Official Receipt v4.0 — matches "29 Reçu de transfert":
 * - Dark hero "Reçu officiel" + SENDBID logo
 * - White paper-like card with receipt rows (Référence, Date, Statut)
 * - Sections: EXPÉDITEUR, BÉNÉFICIAIRE, FINANCIER (Montant, Taux, Frais, REÇU)
 * - Signed QR code
 * - Actions: "Partager" + "PDF"
 */
export default function OfficialReceipt() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const { transfer_id } = useLocalSearchParams<{ transfer_id: string }>();
  const router = useRouter();
  const token = useAuth((s) => s.token);
  const [tx, setTx] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!transfer_id) return;
    api.get(`/transfers/${transfer_id}`, { __silent: true } as any)
      .then((r) => setTx(r.data))
      .catch((e: any) => setErr(apiError(e) || "Reçu indisponible"));
  }, [transfer_id]);

  // Sans catch l'écran restait blanc à l'infini en cas d'erreur — on
  // affiche l'erreur avec un retour au lieu d'un écran vide.
  if (err) return (
    <View style={{ flex: 1, backgroundColor: colors.neutrals.background, alignItems: "center", justifyContent: "center", padding: spacing.xl }}>
      <Ionicons name="receipt-outline" size={56} color={colors.neutrals.textTertiary} />
      <TText variant="body" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 14, maxWidth: 300 }}>{err}</TText>
      <Button title="Retour" icon="arrow-back" variant="secondary" onPress={() => goBack(router)} style={{ marginTop: 22 }} />
    </View>
  );
  if (!tx) return null;

  const status = tx.status as string;
  const statusColor = status === "COMPLETED" ? colors.status.success : status === "FAILED" ? colors.status.error : colors.status.pending;
  const statusLabel = status === "COMPLETED" ? "Terminé" : status === "FAILED" ? "Échec" : "En cours";

  const share = async () => {
    try {
      await Share.share({
        message: `${t("tpl.receiptShare")}\nRef ${(tx.reference || tx.id).slice(-10).toUpperCase()}\n${Number(tx.send_amount).toFixed(2)} ${ccy(tx.send_currency || tx.source_currency || "EUR")} → ${fmtAmount(Number(tx.receive_amount), tx.destination_currency)} ${ccy(tx.destination_currency)}\n${t("tpl.beneficiaryColon", { name: tx.beneficiary?.full_name })}\n${t("tpl.statusColon", { status: statusLabel })}`,
      });
    } catch {}
  };

  const downloadPDF = () => {
    const url = `${BASE}/api/transfers/${tx.id}/receipt-pdf${token ? `?token=${encodeURIComponent(token)}` : ""}`;
    Linking.openURL(url);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.primary.base }}>
      <LinearGradient colors={[colors.primary.base, colors.primary.dark]} style={styles.hero}>
        <SafeAreaView edges={["top"]}>
          <View style={styles.heroTop}>
            <TouchableOpacity onPress={() => goBack(router)} style={styles.iconBtn}>
              <Ionicons name="chevron-back" size={22} color="white" />
            </TouchableOpacity>
            <TText variant="body" weight="extraBold" color="white">{t("txTrack.officialReceipt")}</TText>
            <TouchableOpacity onPress={share} style={styles.iconBtn}>
              <Ionicons name="share-social-outline" size={18} color="white" />
            </TouchableOpacity>
          </View>
          <View style={styles.heroBody}>
            <View style={styles.logoChip}><SendBidLogo size={36} /></View>
            <TText variant="subtitle" weight="extraBold" color="white" style={{ marginTop: 8, letterSpacing: 1 }}>
              SENDBID
            </TText>
            <TText variant="label" color="rgba(255,255,255,0.7)" style={{ marginTop: 2, fontStyle: "italic" }}>
              Transférez. Simplement.
            </TText>
          </View>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView style={styles.sheet} contentContainerStyle={styles.sheetInner} showsVerticalScrollIndicator={false}>
        {/* Paper receipt */}
        <View style={styles.paper}>
          {/* Top notch jagged edges */}
          <NotchRow top />

          {/* Header block */}
          <View style={styles.paperHead}>
            <View>
              <TText variant="label" color={colors.neutrals.textTertiary} style={{ letterSpacing: 1 }}>{t("clean.referenceCaps")}</TText>
              <TText variant="body" weight="extraBold" style={styles.mono}>
                #{(tx.reference || tx.id).slice(-10).toUpperCase()}
              </TText>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <TText variant="label" color={colors.neutrals.textTertiary} style={{ letterSpacing: 1 }}>STATUT</TText>
              <View style={{ flexDirection: "row", alignItems: "center", marginTop: 4 }}>
                <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
                <TText variant="caption" weight="extraBold" color={statusColor}>{statusLabel}</TText>
              </View>
            </View>
          </View>

          <Divider />

          <PaperRow label={t("txTrack.issueDate")} value={new Date(tx.created_at).toLocaleString(localeTag())} />
          {tx.completed_at ? (
            <PaperRow label={t("txTrack.deliveredOn")} value={new Date(tx.completed_at).toLocaleString(localeTag())} />
          ) : null}
          <PaperRow label={t("txTrack.deliveryModeLbl")} value={modeLabel(tx.delivery_mode)} />

          <Divider />

          {/* EXPÉDITEUR */}
          <SectionTitle label={t("clean.senderCaps")} icon="person-outline" color={colors.status.info} />
          <PaperRow label="Nom" value={tx.sender_snapshot?.full_name || "—"} />
          <PaperRow label="Pays" value={countryName(tx.sender_snapshot?.country) || "—"} />

          <Divider />

          {/* BÉNÉFICIAIRE */}
          <SectionTitle label={t("clean.beneficiaryCaps")} icon="people-outline" color={colors.status.success} />
          <PaperRow label="Nom" value={tx.beneficiary?.full_name || "—"} />
          <PaperRow label="Pays" value={countryName(tx.destination_country) || "—"} />
          {tx.beneficiary?.phone ? <PaperRow label={t("txTrack.phoneLbl")} value={tx.beneficiary.phone} /> : null}

          <Divider />

          {/* FINANCIER */}
          <SectionTitle label="FINANCIER" icon="cash-outline" color={colors.status.pending} />
          <PaperRow label={t("txTrack.amountSent")} value={`${Number(tx.send_amount).toFixed(2)} ${ccy(tx.send_currency || tx.source_currency || "EUR")}`} />
          <PaperRow label={t("txTrack.fxRateLbl")} value={fmtRateStrongToWeak(Number(tx.fx_rate || 0), tx.send_currency || tx.source_currency || "EUR", tx.destination_currency || "")} />
          <PaperRow label={t("transferFlow.fees")} value={`${Number(tx.fee_amount).toFixed(2)} ${ccy(tx.send_currency || tx.source_currency || "EUR")}`} />
          <PaperRow label={t("txTrack.totalDebited")} value={`${Number(tx.total_amount).toFixed(2)} ${ccy(tx.send_currency || tx.source_currency || "EUR")}`} bold />
          <View style={styles.receivedRow}>
            <TText variant="caption" weight="extraBold" color={colors.neutrals.textSecondary}>{t("clean.receivedByBeneficiary")}</TText>
            <TText variant="title" weight="extraBold" color={colors.status.success} style={{ marginTop: 4 }}>
              {fmtAmount(Number(tx.receive_amount), tx.destination_currency)} {tx.destination_currency}
            </TText>
          </View>

          <Divider />

          {/* QR */}
          <View style={styles.qrWrap}>
            <View style={styles.qrBox}>
              {Platform.OS === "web" || !tx.qr_token ? (
                <Ionicons name="qr-code" size={140} color={colors.neutrals.textPrimary} />
              ) : (
                <QRCode value={tx.qr_token} size={140} backgroundColor="white" color={colors.neutrals.textPrimary} />
              )}
            </View>
            <View style={{ flex: 1, marginLeft: 14 }}>
              <TText variant="label" weight="extraBold" color={colors.neutrals.textSecondary} style={{ letterSpacing: 1 }}>
                CODE DE VÉRIFICATION
              </TText>
              <TText variant="title" weight="extraBold" style={[styles.mono, { marginTop: 2, letterSpacing: 4 }]}>
                {tx.withdrawal_code}
              </TText>
              <TText variant="label" color={colors.neutrals.textTertiary} style={{ marginTop: 4 }}>
                Signature HMAC-SHA256 · à usage unique
              </TText>
            </View>
          </View>

          {/* Footer legal */}
          <Divider />
          <TText variant="label" color={colors.neutrals.textTertiary} align="center" style={{ marginTop: 8 }}>
            Document généré électroniquement — aucune signature manuscrite requise.
          </TText>
          <TText variant="label" color={colors.neutrals.textTertiary} align="center">
            SENDBID SAS · RCS Paris · Licence PSP · support@sendbid.app
          </TText>

          <NotchRow />
        </View>

        {/* Actions */}
        <View style={{ flexDirection: "row", gap: 12, marginTop: spacing.lg }}>
          <Button
            testID="receipt-share"
            title="Partager"
            icon="share-social-outline"
            variant="outline"
            onPress={share}
            style={{ flex: 1 }}
          />
          <Button
            testID="receipt-pdf"
            title="PDF"
            icon="download-outline"
            onPress={downloadPDF}
            style={{ flex: 1, backgroundColor: colors.accent.base }}
          />
        </View>
      </ScrollView>
    </View>
  );
}

function PaperRow({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  return (
    <View style={styles.prow}>
      <TText variant="caption" color={colors.neutrals.textSecondary}>{label}</TText>
      <TText variant="caption" weight={bold ? "extraBold" : "semiBold"}>{value}</TText>
    </View>
  );
}

function SectionTitle({ label, icon, color }: { label: string; icon: keyof typeof Ionicons.glyphMap; color: string }) {
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  return (
    <View style={styles.secTitle}>
      <View style={[styles.secIcon, { backgroundColor: color + "22" }]}>
        <Ionicons name={icon} size={12} color={color} />
      </View>
      <TText variant="label" weight="extraBold" style={{ marginLeft: 6, letterSpacing: 1, color }}>
        {label}
      </TText>
    </View>
  );
}

function Divider() { const colors = useThemedColors(); const styles = makeStyles(colors); return <View style={styles.divider} />; }

function NotchRow({ top }: { top?: boolean }) {
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  return (
    <View style={[styles.notchRow, top ? { top: -10 } : { bottom: -10 }]}>
      {Array.from({ length: 16 }).map((_, i) => (
        <View key={i} style={styles.notch} />
      ))}
    </View>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
  hero: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: spacing.sm },
  iconBtn: { width: 36, height: 36, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  heroBody: { alignItems: "center", marginTop: spacing.md },
  logoChip: { width: 56, height: 56, borderRadius: radii.lg, backgroundColor: "rgba(255,255,255,0.15)", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.18)" },
  sheet: { flex: 1, backgroundColor: c.neutrals.background },
  sheetInner: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  paper: {
    backgroundColor: c.neutrals.surface,
    borderRadius: 16,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
    position: "relative",
    shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 24, shadowOffset: { width: 0, height: 12 },
    elevation: 4,
  },
  paperHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  statusDot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  divider: { height: 1, backgroundColor: c.neutrals.border, marginVertical: spacing.md, borderStyle: "dashed", borderWidth: 0.5, borderColor: c.neutrals.border },
  prow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 4 },
  secTitle: { flexDirection: "row", alignItems: "center", marginBottom: 8 },
  secIcon: { width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  receivedRow: { backgroundColor: c.overlays.successSoft, padding: spacing.md, borderRadius: radii.lg, alignItems: "center", marginTop: 8 },
  qrWrap: { flexDirection: "row", alignItems: "center" },
  qrBox: { width: 140, height: 140, backgroundColor: "white", padding: 6, borderWidth: 1, borderColor: c.neutrals.border, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  mono: { fontFamily: Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" }) },
  notchRow: { position: "absolute", left: 8, right: 8, flexDirection: "row", justifyContent: "space-between" },
  notch: { width: 8, height: 8, borderRadius: 4, backgroundColor: c.neutrals.background },
});
