import React, { useCallback, useState } from "react";
import { confirmAction } from "../src/confirm";
import { showToast } from "../src/toastBus";
import { validatePhone } from "../src/phoneValidation";
import { t, useLocale } from "../src/i18n";
import { View, StyleSheet, ScrollView, TouchableOpacity, Platform, Modal, KeyboardAvoidingView } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { goBack } from "../src/utils/goBack";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../src/components/TText";
import { Button } from "../src/components/Button";
import { Input } from "../src/components/Input";
import { PinGate } from "../src/components/PinGate";
import { api } from "../src/api";
import { colors, spacing, radii } from "../src/theme";
import { useThemedColors } from "../src/themeContext";

// v8 — Refonte accordéon (Phase 2 Message 676) :
//  • 3 sections repliables (Cartes / Portefeuilles mobiles / PayPal)
//  • Chaque section affiche 2 éléments par défaut + bouton « Voir tout » vers /payment-methods/list?type=…
//  • Header sticky avec totaux par type
//  • Ajout inline conservé (modal MoMo + PIN)

const MOBILE_PROVIDERS = [
  { id: "orange_money", name: "Orange Money", colors: ["#FF7900", "#F59E0B"], shortName: "Orange", icon: "flash" },
  { id: "wave", name: "Wave", colors: ["#1DCDFE", "#0EA5E9"], shortName: "Wave", icon: "water" },
  { id: "mtn_momo", name: "MTN MoMo", colors: ["#FFCC00", "#F59E0B"], shortName: "MTN", icon: "phone-portrait" },
  { id: "moov_money", name: "Moov Money", colors: ["#0066CC", "#003D80"], shortName: "Moov", icon: "planet" },
  { id: "free_money", name: "Free Money", colors: ["#E2001A", "#B91C1C"], shortName: "Free", icon: "gift" },
  { id: "airtel_money", name: "Airtel Money", colors: ["#ED1C24", "#DC2626"], shortName: "Airtel", icon: "radio" },
  { id: "mpesa", name: "M-Pesa", colors: ["#4BB543", "#16A34A"], shortName: "M-Pesa", icon: "leaf" },
  { id: "tigo_pesa", name: "Tigo Pesa", colors: ["#0033A0", "#1D4ED8"], shortName: "Tigo", icon: "cash" },
  { id: "vodafone_cash", name: "Vodafone Cash", colors: ["#E60000", "#B91C1C"], shortName: "Vodafone", icon: "wallet" },
  { id: "express_union", name: "Express Union", colors: ["#0072CE", "#0369A1"], shortName: "Express U", icon: "send" },
];

const PREVIEW_COUNT = 2;

const showAlert = (title: string, msg?: string) => {
  if (Platform.OS === "web") (window as any).alert(msg ? `${title}\n\n${msg}` : title);
  else showToast(msg ? `${title} — ${msg}` : title, "info");
};
const maskPhone = (phone?: string) => {
  if (!phone) return "";
  const digits = String(phone).replace(/\D/g, "");
  if (digits.length <= 6) return phone;
  return `${digits.slice(0, 3)} ••• ${digits.slice(-3)}`;
};

const confirmAsync = (title: string, msg: string): Promise<boolean> =>
  new Promise((resolve) => {
    confirmAction(title, msg, () => resolve(true), "Supprimer", "Annuler", () => resolve(false));
  });
const promptAsync = (msg: string): Promise<string | null> =>
  new Promise((resolve) => {
    if (Platform.OS === "web") resolve((window as any).prompt(msg));
    else resolve(null);
  });

export default function PaymentMethods() {
  const insets = useSafeAreaInsets();
  useLocale((st) => st.locale);
  const themed = useThemedColors();
  const router = useRouter();
  const [methods, setMethods] = useState<any[]>([]);
  // Accordéon : sections ouvertes par défaut
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({ cards: true, momo: true, paypal: true });

  // Modal d'ajout Mobile Money (conservé)
  const [momoModalOpen, setMomoModalOpen] = useState(false);
  const [pplModalOpen, setPplModalOpen] = useState(false);
  const [pplBusy, setPplBusy] = useState(false);
  const [pplEmail, setPplEmail] = useState("");
  const [pickedProvider, setPickedProvider] = useState<any>(null);
  const [momoName, setMomoName] = useState("");
  const [momoPhone, setMomoPhone] = useState("");
  const [momoPinModal, setMomoPinModal] = useState(false);
  const [momoPinErr, setMomoPinErr] = useState<string | null>(null);
  const [momoLoading, setMomoLoading] = useState(false);
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);
  // Dispo par pays : une méthode non supportée dans le pays du user est
  // masquée — sauf s'il a déjà des comptes enregistrés (gestion/suppression).
  const [avail, setAvail] = useState<{ paypal?: boolean; momo?: boolean }>({});

  const load = useCallback(async () => {
    try { const r = await api.get("/payment-methods"); setMethods(r.data || []); } catch {}
    api.get("/payments/availability", { __silent: true } as any).then((r) => setAvail(r.data || {})).catch(() => {});
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const cards = methods.filter((m) => m.type === "card");
  const momos = methods.filter((m) => m.type === "momo");
  const paypals = methods.filter((m) => m.type === "paypal");

  const toggleSection = (key: string) => setOpenSections((s) => ({ ...s, [key]: !s[key] }));

  const submitMomo = async () => {
    if (!pickedProvider || !momoPhone.trim() || !momoName.trim()) {
      showAlert("Champ requis", "Renseignez votre nom & prénom, votre numéro et sélectionnez un opérateur.");
      return;
    }
    // Validation stricte du numéro : format + longueur selon le pays — on ne
    // fait pas confiance à la saisie libre (fraude + erreurs de saisie).
    const momoErr = validatePhone(momoPhone);
    if (momoErr) {
      showAlert("Numéro invalide", momoErr);
      return;
    }
    setMomoPinErr(null);
    // Fermer la modale momo AVANT d'ouvrir PinGate : PinGate est un overlay
    // absoluteFill qui s'affiche DERRIÈRE une Modal native encore ouverte
    // → le clavier PIN était invisible sur Android (ajout momo bloqué).
    setMomoModalOpen(false);
    setMomoPinModal(true);
  };

  const confirmMomoWithPin = async (pin: string, transactionToken?: string) => {
    setMomoLoading(true); setMomoPinErr(null);
    try {
      await api.post("/auth/verify-pin", { pin: pin || undefined, transaction_token: transactionToken });
      const { data } = await api.post("/payment-methods", {
        type: "momo",
        provider: pickedProvider.id,
        label: pickedProvider.name,
        full_name: momoName.trim(),
        phone: momoPhone.trim(),
      });
      setMomoPinModal(false);
      setMomoModalOpen(false);
      setPickedProvider(null);
      setMomoName(""); setMomoPhone("");
      await load();
      if (data?.id) {
        setRecentlyAddedId(data.id);
        showAlert("Portefeuille ajouté", `Votre portefeuille ${pickedProvider.name} a été enregistré avec succès.`);
        setTimeout(() => setRecentlyAddedId(null), 6000);
      }
    } catch (e: any) {
      const detail = e?.response?.data?.detail || "PIN incorrect ou erreur serveur.";
      setMomoPinErr(detail);
    } finally {
      setMomoLoading(false);
    }
  };

  const addPaypal = () => { setPplEmail(""); setPplModalOpen(true); };

  const submitPaypal = async () => {
    const email = pplEmail.trim();
    if (!/\S+@\S+\.\S+/.test(email)) { showAlert("Email invalide", "Saisissez une adresse PayPal valide."); return; }
    if (pplBusy) return;
    setPplBusy(true);
    try {
      await api.post("/payment-methods", { type: "paypal", label: "PayPal", email });
      setPplModalOpen(false);
      showToast("Compte PayPal ajouté.", "success");
      load();
    } catch (e: any) { showAlert("Erreur", e?.response?.data?.detail || "Impossible d'ajouter PayPal."); }
    finally { setPplBusy(false); }
  };

  const remove = async (m: any) => {
    const ok = await confirmAsync("Supprimer ce moyen de paiement ?", `${m.label || m.provider || m.type} sera retiré de votre compte.`);
    if (!ok) return;
    try {
      await api.delete(`/payment-methods/${m.id}`);
      showToast("Moyen de paiement supprimé.", "success");
      load();
    } catch { showToast("Suppression impossible — réessayez.", "error"); }
  };

  // Helpers de rendu par section
  const renderCardItem = (c: any, i: number, list: any[]) => (
    <View key={c.id} style={[styles.cRow, { backgroundColor: themed.neutrals.surface }, i < list.length - 1 && { borderBottomWidth: 1, borderBottomColor: themed.neutrals.border }]}>
      <View style={[styles.cIcon, { backgroundColor: themed.primary.base }]}>
        <Ionicons name="card" size={18} color="white" />
      </View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <TText variant="body" weight="extraBold" color={themed.neutrals.textPrimary}>{c.label || "Carte"} •••• {c.last4 || "—"}</TText>
        <TText variant="label" color={themed.neutrals.textSecondary}>Expire {c.exp_month || "—"}/{c.exp_year || "—"}</TText>
      </View>
      <TouchableOpacity testID={`rm-card-${c.id}`} onPress={() => remove(c)} style={[styles.roundBtnLight, { backgroundColor: themed.overlays.errorSoft }]}>
        <Ionicons name="trash-outline" size={16} color="#EF4444" />
      </TouchableOpacity>
    </View>
  );

  const renderMomoItem = (m: any, i: number, list: any[]) => {
    const provider = MOBILE_PROVIDERS.find((p) => p.id === m.provider);
    const isHighlighted = recentlyAddedId === m.id;
    return (
      <View
        key={m.id}
        style={[styles.cRow, { backgroundColor: themed.neutrals.surface }, i < list.length - 1 && { borderBottomWidth: 1, borderBottomColor: themed.neutrals.border },
          isHighlighted && { backgroundColor: "#FEF3C7", borderLeftWidth: 4, borderLeftColor: "#F59E0B" }]}
      >
        <LinearGradient colors={(provider?.colors || ["#F59E0B", "#D97706"]) as any} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cIcon}>
          <Ionicons name="phone-portrait" size={16} color="white" />
        </LinearGradient>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <TText variant="body" weight="extraBold" color={themed.neutrals.textPrimary}>{m.label || provider?.name || m.provider}</TText>
          <TText variant="label" color={themed.neutrals.textSecondary}>{maskPhone(m.phone) || "—"}</TText>
        </View>
        <TouchableOpacity testID={`rm-momo-${m.id}`} onPress={() => remove(m)} style={[styles.roundBtnLight, { backgroundColor: themed.overlays.errorSoft }]}>
          <Ionicons name="trash-outline" size={16} color="#EF4444" />
        </TouchableOpacity>
      </View>
    );
  };

  const renderPaypalItem = (p: any, i: number, list: any[]) => (
    <View key={p.id} style={[styles.cRow, { backgroundColor: themed.neutrals.surface }, i < list.length - 1 && { borderBottomWidth: 1, borderBottomColor: themed.neutrals.border }]}>
      <View style={[styles.cIcon, { backgroundColor: "#003087" }]}>
        <Ionicons name="logo-paypal" size={18} color="white" />
      </View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <TText variant="body" weight="extraBold" color={themed.neutrals.textPrimary}>{p.label || "PayPal"}</TText>
        <TText variant="label" color={themed.neutrals.textSecondary}>{p.email || "—"}</TText>
      </View>
      <TouchableOpacity testID={`rm-paypal-${p.id}`} onPress={() => remove(p)} style={[styles.roundBtnLight, { backgroundColor: themed.overlays.errorSoft }]}>
        <Ionicons name="trash-outline" size={16} color="#EF4444" />
      </TouchableOpacity>
    </View>
  );

  const renderSection = (opts: {
    key: string; title: string; count: number; icon: any; accent: string;
    items: any[]; renderItem: (m: any, i: number, list: any[]) => React.ReactNode;
    onAdd: () => void; addLabel: string; addTestID: string;
    emptyIcon: any; emptyText: string;
  }) => {
    const isOpen = openSections[opts.key];
    const preview = opts.items.slice(0, PREVIEW_COUNT);
    const hasMore = opts.items.length > PREVIEW_COUNT;
    return (
      <View style={[styles.section, { backgroundColor: themed.neutrals.surface, borderColor: themed.neutrals.border, borderLeftColor: opts.accent }]}>
        <TouchableOpacity onPress={() => toggleSection(opts.key)} style={styles.sectionHead} activeOpacity={0.7}>
          <View style={[styles.groupIcon, { backgroundColor: opts.accent }]}>
            <Ionicons name={opts.icon} size={18} color="white" />
          </View>
          <View style={{ flex: 1, marginLeft: 10 }}>
            <TText variant="body" weight="extraBold" color={themed.neutrals.textPrimary}>{opts.title}</TText>
            <TText variant="label" color={themed.neutrals.textSecondary}>
              {opts.count} enregistré{opts.count > 1 ? "s" : ""}
            </TText>
          </View>
          <Ionicons name={isOpen ? "chevron-up" : "chevron-down"} size={20} color={themed.neutrals.textSecondary} />
        </TouchableOpacity>

        {isOpen && (
          <>
            <View style={[styles.itemsList, { backgroundColor: themed.neutrals.background, borderColor: themed.neutrals.border }]}>
              {opts.items.length === 0 ? (
                <View style={styles.emptyRow}>
                  <Ionicons name={opts.emptyIcon} size={28} color={themed.neutrals.textTertiary} />
                  <TText variant="caption" color={themed.neutrals.textSecondary} style={{ marginTop: 6 }}>{opts.emptyText}</TText>
                </View>
              ) : preview.map((m, i) => opts.renderItem(m, i, preview))}
            </View>

            {hasMore && (
              <TouchableOpacity
                testID={`see-all-${opts.key}`}
                onPress={() => router.push({ pathname: "/payment-methods/list", params: { type: opts.key } } as any)}
                style={styles.seeAllBtn}
                activeOpacity={0.8}
              >
                <TText variant="caption" weight="extraBold" color={opts.accent}>
                  Voir tout ({opts.count})
                </TText>
                <Ionicons name="chevron-forward" size={16} color={opts.accent} style={{ marginLeft: 4 }} />
              </TouchableOpacity>
            )}

            <TouchableOpacity
              testID={opts.addTestID}
              onPress={opts.onAdd}
              style={[styles.addLink, { borderColor: opts.accent + "40" }]}
              activeOpacity={0.8}
            >
              <Ionicons name="add-circle" size={18} color={opts.accent} />
              <TText variant="caption" weight="extraBold" color={opts.accent} style={{ marginLeft: 8 }}>
                {opts.addLabel}
              </TText>
            </TouchableOpacity>
          </>
        )}
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: themed.primary.base }}>
      <LinearGradient colors={[themed.primary.base, themed.primary.dark]} style={styles.hero}>
        <SafeAreaView edges={["top"]}>
          <View style={styles.heroTop}>
            <TouchableOpacity onPress={() => goBack(router)} style={styles.iconBtn}>
              <Ionicons name="chevron-back" size={22} color="white" />
            </TouchableOpacity>
            <TText variant="body" weight="extraBold" color="white">Moyens de paiement</TText>
            <View style={{ width: 36 }} />
          </View>
          <View style={styles.heroSummary}>
            <View style={styles.summaryItem}>
              <TText variant="title" weight="extraBold" color="white">{cards.length}</TText>
              <TText variant="label" color="rgba(255,255,255,0.85)" style={{ marginTop: 2 }}>Cartes</TText>
            </View>
            <View style={styles.summaryDivider} />
            <View style={styles.summaryItem}>
              <TText variant="title" weight="extraBold" color="white">{momos.length}</TText>
              <TText variant="label" color="rgba(255,255,255,0.85)" style={{ marginTop: 2 }}>Portefeuilles mobiles</TText>
            </View>
            <View style={styles.summaryDivider} />
            <View style={styles.summaryItem}>
              <TText variant="title" weight="extraBold" color="white">{paypals.length}</TText>
              <TText variant="label" color="rgba(255,255,255,0.85)" style={{ marginTop: 2 }}>PayPal</TText>
            </View>
          </View>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView style={[styles.card, { backgroundColor: themed.neutrals.background }]} contentContainerStyle={styles.cardInner} showsVerticalScrollIndicator={false}>
        {renderSection({
          key: "cards", title: "Cartes bancaires", count: cards.length,
          icon: "card", accent: themed.primary.base,
          items: cards, renderItem: renderCardItem,
          onAdd: () => router.push("/payment-methods/add-card" as any),
          addLabel: "Ajouter une carte bancaire", addTestID: "add-card",
          emptyIcon: "card-outline", emptyText: "Aucune carte enregistrée",
        })}

        {(avail.momo !== false || momos.length > 0) && renderSection({
          key: "momo", title: "Portefeuilles mobiles", count: momos.length,
          icon: "phone-portrait", accent: "#F59E0B",
          items: momos, renderItem: renderMomoItem,
          onAdd: () => { setPickedProvider(null); setMomoPhone(""); setMomoModalOpen(true); },
          addLabel: "Ajouter un portefeuille mobile", addTestID: "add-momo",
          emptyIcon: "phone-portrait-outline", emptyText: "Aucun portefeuille mobile enregistré",
        })}

        {(avail.paypal !== false || paypals.length > 0) && renderSection({
          key: "paypal", title: "PayPal", count: paypals.length,
          icon: "logo-paypal", accent: "#003087",
          items: paypals, renderItem: renderPaypalItem,
          onAdd: addPaypal,
          addLabel: "Ajouter un compte Paypal", addTestID: "add-paypal",
          emptyIcon: "logo-paypal", emptyText: "Aucun compte PayPal enregistré",
        })}
      </ScrollView>

      {/* === Modal d'ajout Mobile Money === */}
      <Modal visible={momoModalOpen} transparent animationType="slide" onRequestClose={() => setMomoModalOpen(false)}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <TouchableOpacity activeOpacity={1} style={styles.modalOverlay} onPress={() => setMomoModalOpen(false)}>
          <TouchableOpacity activeOpacity={1} style={[styles.modalSheet, { backgroundColor: themed.neutrals.surface, paddingBottom: spacing.lg + insets.bottom }]} onPress={(e) => e.stopPropagation && e.stopPropagation()}>
            <View style={[styles.modalHandle, { backgroundColor: themed.neutrals.border }]} />
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <TText variant="subtitle" weight="extraBold" style={{ marginBottom: 4 }} color={themed.neutrals.textPrimary}>Ajouter un portefeuille mobile</TText>
            <TText variant="caption" color={themed.neutrals.textSecondary} style={{ marginBottom: spacing.md }}>
              Choisissez votre opérateur et saisissez votre numéro associé.
            </TText>

            <TText variant="caption" weight="extraBold" color={themed.neutrals.textSecondary} style={{ marginBottom: 8, letterSpacing: 0.4 }}>
              OPÉRATEUR
            </TText>
            <View style={styles.providersRow}>
              {MOBILE_PROVIDERS.map((p) => {
                const already = momos.find((m) => m.provider === p.id);
                const active = pickedProvider?.id === p.id;
                // Un utilisateur peut avoir plusieurs numéros chez le même
                // opérateur (ex. 2 comptes Orange Money) — on ne bloque plus.
                return (
                  <TouchableOpacity
                    key={p.id}
                    disabled={false}
                    onPress={() => setPickedProvider(p)}
                    style={[
                      styles.providerOpt,
                      { backgroundColor: themed.neutrals.background, borderColor: themed.neutrals.border },
                      active && { borderColor: p.colors[0], borderWidth: 2, backgroundColor: p.colors[0] + "12" },
                      already && { opacity: 0.85 },
                    ]}
                    testID={`pick-momo-${p.id}`}
                    activeOpacity={0.8}
                  >
                    <LinearGradient colors={p.colors as any} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.providerIcon}>
                      <Ionicons name={p.icon as any} size={18} color="white" />
                    </LinearGradient>
                    <TText variant="label" weight="extraBold" style={{ marginTop: 6, fontSize: 11 }} numberOfLines={1} color={themed.neutrals.textPrimary}>
                      {p.shortName}
                    </TText>
                    {already ? (
                      <TText variant="label" color={themed.neutrals.textTertiary} style={{ fontSize: 9, marginTop: 2 }}>+1 autre compte</TText>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>

            {pickedProvider ? (
              <View style={{ marginTop: spacing.md }}>
                <Input
                  label="Votre nom et prénom enregistrés à votre compte"
                  value={momoName}
                  onChangeText={setMomoName}
                  placeholder="Entrez votre nom et prénom"
                  icon="person-outline"
                  testID="momo-fullname"
                />
                <Input
                  label="Votre numéro de portefeuille mobile"
                  value={momoPhone}
                  onChangeText={setMomoPhone}
                  keyboardType="phone-pad"
                  icon="call-outline"
                  placeholder="Entrez votre numéro de téléphone"
                  testID="momo-phone"
                />
                <Button testID="momo-confirm" title="Confirmez l'ajout de votre compte" icon="checkmark-circle" onPress={submitMomo} disabled={!momoPhone.trim() || !momoName.trim()} />
              </View>
            ) : (
              <View style={{ marginTop: spacing.md, alignItems: "center" }}>
                <TText variant="caption" color={themed.neutrals.textSecondary}>
                  Sélectionnez un opérateur ci-dessus pour continuer.
                </TText>
              </View>
            )}

            <TouchableOpacity onPress={() => setMomoModalOpen(false)} style={{ alignSelf: "center", marginTop: 8, padding: 8 }}>
              <TText variant="caption" color={themed.neutrals.textSecondary}>Annuler</TText>
            </TouchableOpacity>
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
        </KeyboardAvoidingView>
      </Modal>

      {/* === Modal d'ajout PayPal === */}
      <Modal visible={pplModalOpen} transparent animationType="slide" onRequestClose={() => setPplModalOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <TouchableOpacity activeOpacity={1} style={styles.modalOverlay} onPress={() => setPplModalOpen(false)}>
          <TouchableOpacity activeOpacity={1} onPress={(e) => e.stopPropagation && e.stopPropagation()} style={[styles.modalSheet, { backgroundColor: themed.neutrals.surface, paddingBottom: spacing.lg + insets.bottom }]}>
            <View style={styles.modalHandle} />
            <Ionicons name="logo-paypal" size={30} color="#003087" style={{ alignSelf: "center" }} />
            <TText variant="subtitle" weight="extraBold" align="center" style={{ marginTop: 8 }}>
              Ajouter un compte PayPal
            </TText>
            <View style={{ marginTop: spacing.md }}>
              <Input
                testID="paypal-email"
                label="Email PayPal"
                value={pplEmail}
                onChangeText={setPplEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                icon="logo-paypal"
              />
            </View>
            <Button
              testID="paypal-add-submit"
              title="Enregistrer"
              icon="checkmark"
              onPress={submitPaypal}
              disabled={!/\S+@\S+\.\S+/.test(pplEmail.trim())}
              style={{ marginTop: spacing.sm }}
            />
            <TouchableOpacity onPress={() => setPplModalOpen(false)} style={{ alignSelf: "center", marginTop: 8, padding: 8 }}>
              <TText variant="caption" color={themed.neutrals.textSecondary}>Annuler</TText>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
        </KeyboardAvoidingView>
      </Modal>

      {/* Popup PIN */}
      <PinGate
        visible={momoPinModal}
        title="Ajouter le portefeuille mobile"
        subtitle={`Confirmez avec votre empreinte ou votre PIN pour ajouter ${pickedProvider?.name || "ce portefeuille"}`}
        onSuccess={() => {}}
        returnPinToCaller={confirmMomoWithPin}
        submitError={momoPinErr}
        onCancel={() => setMomoPinModal(false)}
        allowBiometric
      />
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: spacing.sm },
  heroSummary: { flexDirection: "row", alignItems: "center", justifyContent: "space-around", marginTop: spacing.md, paddingHorizontal: spacing.md },
  summaryItem: { alignItems: "center", flex: 1 },
  summaryDivider: { width: 1, height: 22, backgroundColor: "rgba(255,255,255,0.25)" },
  iconBtn: { width: 36, height: 36, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  card: { flex: 1, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, marginTop: -spacing.lg },
  cardInner: { padding: spacing.lg, paddingBottom: spacing.xxxl },

  section: {
    borderRadius: radii.lg,
    borderWidth: 1,
    borderLeftWidth: 3,
    padding: spacing.md,
    paddingVertical: 10,
    marginBottom: spacing.md,
    shadowColor: "#000",
    shadowOpacity: 0.03,
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 4,
    elevation: 1,
  },
  sectionHead: { flexDirection: "row", alignItems: "center", marginBottom: 6 },
  groupIcon: { width: 30, height: 30, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },

  itemsList: { borderRadius: radii.md, overflow: "hidden", borderWidth: 1 },
  emptyRow: { padding: spacing.md, alignItems: "center" },
  cRow: { flexDirection: "row", alignItems: "center", paddingVertical: 8, paddingHorizontal: spacing.md },
  cIcon: { width: 30, height: 30, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
  roundBtnLight: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },

  seeAllBtn: {
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 6,
  },

  addLink: {
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    width: 280,
    maxWidth: "100%",
    paddingVertical: 10,
    borderRadius: radii.full,
    borderWidth: 1.5,
    borderStyle: "dashed",
    backgroundColor: "transparent",
  },

  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  modalSheet: {
    borderTopLeftRadius: radii.xxl,
    borderTopRightRadius: radii.xxl,
    paddingHorizontal: spacing.lg,
    paddingTop: 8,
    paddingBottom: spacing.xl,
    maxHeight: "82%",
  },
  modalHandle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, marginBottom: 12 },
  providersRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  providerOpt: {
    width: "23%",
    alignItems: "center",
    paddingVertical: 10, paddingHorizontal: 4,
    borderRadius: radii.lg,
    borderWidth: 1.5,
  },
  providerIcon: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
});
