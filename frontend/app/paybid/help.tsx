/**
 * /paybid/help.tsx — Centre d'aide PAYBID (spec D3-09 : aide propre à
 * l'univers agent, distincte de la FAQ client SENDBID).
 *
 * Contenu : parcours agent, agence vs commerce, caisse/float, enchères,
 * opérations guichet, KYC. Les sujets sensibles (litige float, création
 * d'agence, incident de crédit) ouvrent le chat — les tickets agents vont
 * automatiquement dans la file « Agent » avec escalade manager (backend).
 */
import React, { useState } from "react";
import { t, useLocale } from "../../src/i18n";
import { View, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { goBack } from "../../src/utils/goBack";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../src/components/TText";
import { paybidColors } from "../../src/paybidTheme";
import { spacing, radii } from "../../src/theme";
import { useThemedPaybidColors } from "../../src/themeContext";
import WebShell from "../../src/components/WebShell";

const SECTIONS = () => [
  {
    title: t("objUi.yourNetworkRole"),
    items: [
      { q: t("objUi.faq1q"), a: t("objUi.faq1a") },
      { q: t("objUi.faq2q"), a: t("objUi.faq2a") },
      { q: t("objUi.faq3q"), a: t("objUi.faq3a") },
    ],
  },
  {
    title: t("objUi.counterOps"),
    items: [
      { q: t("objUi.faq4q"), a: t("objUi.faq4a") },
      { q: t("objUi.faq5q"), a: t("objUi.faq5a") },
      { q: t("objUi.faq6q"), a: t("objUi.faq6a") },
    ],
  },
  {
    title: t("objUi.auctionsMissions"),
    items: [
      { q: t("objUi.faq7q"), a: t("objUi.faq7a") },
      { q: t("objUi.faq8q"), a: t("objUi.faq8a") },
      { q: t("objUi.faq9q"), a: t("objUi.faq9a") },
    ],
  },
  {
    title: t("objUi.accountSecurity"),
    items: [
      { q: t("objUi.faq10q"), a: t("objUi.faq10a") },
      { q: t("objUi.faq11q"), a: t("objUi.faq11a") },
    ],
  },
];

const QUICK_SUBJECTS = () => [
  { label: t("objUi.floatDispute"), icon: "cash-outline" },
  { label: t("objUi.agencyCreation"), icon: "business-outline" },
  { label: t("objUi.creditIncident"), icon: "warning-outline" },
  { label: t("objUi.otherRequest"), icon: "chatbubble-ellipses-outline" },
];

export default function PaybidHelp() {
  useLocale((st) => st.locale);
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);

  const openChat = (subject: string) =>
    router.push({ pathname: "/support-chat" as any, params: { subject } } as any);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: paybidColors.neutrals.background }} edges={["top", "left", "right", "bottom"]}>
      <WebShell background={paybidColors.neutrals.background}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => goBack(router)} style={styles.backBtn}>
            <Ionicons name="chevron-back" size={24} color={paybidColors.neutrals.textPrimary} />
          </TouchableOpacity>
          <TText variant="title" weight="extraBold" style={{ marginLeft: 6 }}>Centre d'aide</TText>
        </View>
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xxxl }}>
          <View style={[styles.heroCard, { backgroundColor: "#4E1E00" }]}>
            <Ionicons name="help-buoy" size={34} color="white" />
            <TText weight="extraBold" color="white" style={{ fontSize: 16, marginTop: 8 }}>Aide agent PAYBID</TText>
            <TText variant="caption" color="rgba(255,255,255,0.85)" style={{ marginTop: 4 }}>
              Parcours agent, agence, caisse et enchères — tout ce qu'il faut savoir.
            </TText>
          </View>

          {/* Sujets sensibles → chat (file « Agent », escalade manager) */}
          <TText variant="label" weight="extraBold" color={paybidColors.neutrals.textSecondary} style={{ marginBottom: 8 }}>
            Ouvrir un ticket agent
          </TText>
          <View style={styles.subjectsRow}>
            {QUICK_SUBJECTS().map((s) => (
              <TouchableOpacity key={s.label} style={styles.subjectBtn} onPress={() => openChat(s.label)}>
                <Ionicons name={s.icon as any} size={18} color={paybidColors.primary.base} />
                <TText variant="caption" weight="bold" style={{ marginTop: 4 }} align="center">{s.label}</TText>
              </TouchableOpacity>
            ))}
          </View>

          {SECTIONS().map((sec) => (
            <View key={sec.title} style={{ marginTop: spacing.lg }}>
              <TText variant="label" weight="extraBold" color={paybidColors.neutrals.textSecondary} style={{ marginBottom: 8 }}>
                {sec.title.toUpperCase()}
              </TText>
              <View style={styles.faqCard}>
                {sec.items.map((it, i) => {
                  const key = `${sec.title}-${i}`;
                  const isOpen = open === key;
                  return (
                    <View key={key} style={i > 0 ? styles.faqBorder : undefined}>
                      <TouchableOpacity style={styles.faqRow} onPress={() => setOpen(isOpen ? null : key)}>
                        <TText variant="body" weight="bold" style={{ flex: 1 }}>{it.q}</TText>
                        <Ionicons name={isOpen ? "chevron-up" : "chevron-down"} size={18} color={paybidColors.neutrals.textTertiary} />
                      </TouchableOpacity>
                      {isOpen ? (
                        <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ paddingHorizontal: 12, paddingBottom: 12 }}>
                          {it.a}
                        </TText>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </View>
          ))}

          <TouchableOpacity style={styles.chatCta} onPress={() => openChat(t("objUi.otherRequest"))}>
            <Ionicons name="chatbubbles" size={20} color="white" />
            <TText weight="extraBold" color="white" style={{ marginLeft: 8 }}>{t("adminOps.chatAgentSupport")}</TText>
          </TouchableOpacity>
        </ScrollView>
      </WebShell>
    </SafeAreaView>
  );
}

const makeStyles = (c: typeof paybidColors) => StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", padding: spacing.lg, paddingBottom: 0 },
  backBtn: { padding: 6 },
  heroCard: { padding: spacing.lg, borderRadius: radii.xxl, marginBottom: spacing.lg, alignItems: "flex-start" },
  subjectsRow: { flexDirection: "row", gap: 8 },
  subjectBtn: { flex: 1, backgroundColor: c.neutrals.surface, borderWidth: 1, borderColor: c.neutrals.border, borderRadius: radii.lg, paddingVertical: 12, alignItems: "center" },
  faqCard: { backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, overflow: "hidden" },
  faqRow: { flexDirection: "row", alignItems: "center", padding: 12 },
  faqBorder: { borderTopWidth: 1, borderTopColor: c.neutrals.border },
  chatCta: { flexDirection: "row", alignItems: "center", justifyContent: "center", backgroundColor: c.primary.base, borderRadius: radii.full, paddingVertical: 14, marginTop: spacing.xl },
});
