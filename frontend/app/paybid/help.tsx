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
      { q: "Agence ou agent commerce — quelle différence ?", a: "L'agence est une structure physique avec des guichets et des guichetiers, supervisée par un super agent ou un partenaire de zone. L'agent commerce est indépendant : il opère depuis son propre fonds, sans guichet, et peut rattacher des agents mobiles. Les deux créditent des comptes SENDBID par QR." },
      { q: "Agent mobile — comment ça marche ?", a: "L'agent mobile se déplace vers le client. Il est obligatoirement rattaché à un parent (agence, agent commerce ou partenaire) qui supervise ses opérations et sa caisse." },
      { q: "Guichetier — quels droits ?", a: "Le guichetier est affecté à un guichet par le responsable d'agence (affectation datée, non nominative). Il encaisse et décaisse sur le float de son guichet — il ne peut ni créer de guichet ni gérer l'agence." },
    ],
  },
  {
    title: t("objUi.counterOps"),
    items: [
      { q: "Recharger un compte client (encaisser)", a: "Encaisser → saisissez le montant d'espèces reçu → présentez le QR au client → il le scanne dans SENDBID et valide par son PIN → vous finalisez. Le numéro du client n'est jamais saisi. Le QR est valable 5 minutes." },
      { q: "Payer un retrait (décaisser)", a: "Payer un transfert → saisissez le code de retrait donné par le client (ou scannez son QR) → confirmez par votre PIN → remettez les espèces. Ne payez jamais sans code valide." },
      { q: "Caisse et float — les règles", a: "La caisse est un compte commun à l'agence : tous les guichets opèrent sur le même solde, chaque opération reste attribuée à son auteur. Un paiement supérieur au solde est refusé. En dessous de 20 % du float du matin, une demande de réapprovisionnement part automatiquement au partenaire de zone." },
    ],
  },
  {
    title: t("objUi.auctionsMissions"),
    items: [
      { q: "Comment fonctionnent les offres ?", a: "Quand un client SENDBID confirme un transfert, les agents de la zone reçoivent l'offre en temps réel. Vous posez votre meilleur taux dans la fenêtre de 60 secondes — la meilleure enchère gagne et vous êtes assigné à la remise." },
      { q: "Pourquoi je ne peux pas enchérir ?", a: "Trois conditions : compte approuvé, KYC niveau 3 (validation de votre agence par la plateforme), aucune remise en retard. Vérifiez le bandeau d'état sur l'accueil." },
      { q: "Une remise en retard — que faire ?", a: "Finalisez-la en priorité : détail de la mission dans Transferts → contacter le client → remise des espèces → saisie du code de confirmation. Une remise en retard bloque vos nouvelles enchères." },
    ],
  },
  {
    title: t("objUi.accountSecurity"),
    items: [
      { q: "Validation KYC de votre compte", a: "Votre compte agent est validé par la plateforme (KYC niveau 3). En attente : vérifiez que vos pièces d'identité et d'activité sont complètes dans Profil, puis contactez le support si le délai dépasse 48 h." },
      { q: "Sécurité du compte", a: "Ne partagez jamais votre PIN ni vos identifiants. La plateforme ne vous les demandera jamais par téléphone ou SMS. En cas de suspicion, changez votre mot de passe et contactez le support immédiatement." },
  const QUICK_SUBJECTS = () => CK_SUBJECTS = [
  { label: t("objUi.floatDispute"), icon: "cash-outline" },
  { label: t("objUi.agencyCreation"), icon: "business-outline" },
  { label: t("objUi.creditIncident"), icon: "warning-outline" },
  { label: "Autre demande", icon: "chatbubble-ellipses-outline" },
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

          <TouchableOpacity style={styles.chatCta} onPress={() => openChat("Autre demande")}>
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
