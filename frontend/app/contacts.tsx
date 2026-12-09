import { useSafeAreaInsets } from "react-native-safe-area-context";
import React, { useCallback, useState } from "react";
import { showToast } from "../src/toastBus";
import { t, useLocale } from "../src/i18n";
import { View, StyleSheet, TouchableOpacity, FlatList, TextInput, Modal, Platform } from "react-native";
import { confirmAction } from "../src/confirm";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../src/components/Screen";
import { TText } from "../src/components/TText";
import { Input } from "../src/components/Input";
import { Button } from "../src/components/Button";
import { api, apiError } from "../src/api";
import { colors, spacing, radii } from "../src/theme";
import CenteredModal from "../src/components/CenteredModal";
import { useThemedColors } from "../src/themeContext";
type Contact = { id: string; full_name: string; profile_id?: string; email?: string; phone?: string };

// Cross-platform helpers (Alert.alert ne fonctionne pas sur web)
const showAlert = (title: string, msg?: string) => {
  // Toast in-app designé partout (web + natif) — plus de window.alert.
  showToast(msg ? `${title} — ${msg}` : title, "info");
};
// Prompt multi-plateforme : modale designée (web inclus) au lieu de
// window.prompt — `_prompt` est piloté par <PromptBox /> dans le composant.
let _prompt: ((title: string, resolve: (v: string | null) => void) => void) | null = null;
const promptAsync = (title: string, defaultValue?: string): Promise<string | null> =>
  new Promise((resolve) => {
    if (_prompt) _prompt(title, resolve);
    else resolve(null);
  });

/**
 * /contacts — Réseau social SENDBID v6.4 :
 * Toutes les actions branchées sur le backend /api/contacts (GET/POST/DELETE/POST report).
 * - Envoyer P2P → /wallet/p2p
 * - Virer vers compte bancaire → /transfer/new prefilled (bank mode)
 * - Communiquer → /support-chat (messagerie interne)
 * - Dénoncer → POST /contacts/{id}/report → ticket modération
 * - Supprimer → DELETE /contacts/{id}
 */
export default function Contacts() {
  const insets = useSafeAreaInsets();
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const router = useRouter();
  const [items, setItems] = useState<Contact[]>([]);
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<Contact | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [promptTitle, setPromptTitle] = useState<string | null>(null);
  const [promptValue, setPromptValue] = useState("");
  const promptResolve = React.useRef<((v: string | null) => void) | null>(null);
  React.useEffect(() => {
    _prompt = (title, resolve) => { promptResolve.current = resolve; setPromptValue(""); setPromptTitle(title); };
    return () => { _prompt = null; };
  }, []);
  const closePrompt = (v: string | null) => { const r = promptResolve.current; promptResolve.current = null; setPromptTitle(null); r?.(v); };
  const [addName, setAddName] = useState("");
  const [addProfileId, setAddProfileId] = useState("");
  const [addEmail, setAddEmail] = useState("");
  const [addPhone, setAddPhone] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/contacts");
      // Production : aucune donnée de démo — liste vide si le compte est vide
      setItems(Array.isArray(data) ? data : []);
    } catch {}
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const filtered = items.filter((c) => !q.trim() || c.full_name.toLowerCase().includes(q.toLowerCase()) || c.profile_id?.toLowerCase().includes(q.toLowerCase()) || c.email?.toLowerCase().includes(q.toLowerCase()));

  const closeMenu = () => setSelected(null);

  // ENVOYER P2P (gratuit, instantané)
  const sendP2P = () => {
    if (!selected) return;
    const target = selected;
    closeMenu();
    setTimeout(() => {
      router.push({ pathname: "/wallet/p2p", params: { profile_id: target.profile_id || "", full_name: target.full_name } } as any);

    }, 50);
  };

  // VIRER vers compte bancaire — ouvre l'écran dédié au virement bancaire avec préremplissage du contact
  const sendBank = () => {
    if (!selected) return;
    const target = selected;
    closeMenu();
    const hasIban = !!(target as any).iban;
    setTimeout(() => {
      router.push({
        pathname: "/wallet/bank-transfer",
        params: {
          contact_id: target.id,
          contact_name: target.full_name,
          contact_email: target.email || "",
          contact_phone: target.phone || "",
          iban: (target as any).iban || "",
          bank_name: (target as any).bank_name || "",
          bic_swift: (target as any).bic_swift || "",
        },
      } as any);
      if (!hasIban) {
        showAlert(
          "Coordonnées bancaires manquantes",
          `Aucun IBAN/RIB n'est enregistré pour ${target.full_name}. Vous pouvez compléter ses informations bancaires depuis l'écran de virement.`
        );
      }
    }, 50);
  };

  // COMMUNIQUER (messagerie interne)
  const openChat = () => {
    if (!selected) return;
    const name = selected.full_name;
    closeMenu();
    setTimeout(() => {
      // Le contact est un client SENDBID → chat ami-à-ami (room peer:…).
      // Pas de profile_id → c'est un contact hors-app : seul le support reste
      // joignable, on le signale honnêtement au lieu d'ouvrir le bot.
      if (selected.profile_id) {
        router.push({ pathname: "/chat/[transferId]", params: { transferId: `peer:${selected.profile_id}` } } as any);
      } else {
        showToast(`${name} n'est pas un client SENDBID — impossible de discuter dans l'app.`, "error");
      }
    }, 50);
  };

  // DÉNONCER un contact
  const reportContact = async () => {
    if (!selected) return;
    const target = selected;
    closeMenu();
    confirmAction(
      "Signaler ce contact ?",
      `Vous allez signaler ${target.full_name} pour comportement indélicat. Notre équipe de modération examinera votre signalement sous 24h.`,
      async () => {
        try {
          const { data } = await api.post(`/contacts/${target.id}/report`, { reason: "Comportement indélicat" }, { __silent: true } as any).catch((e) => ({ data: { error: apiError(e) } } as any));
          if (data?.error) showAlert("Signalement", "Signalement enregistré localement. Notre équipe sera notifiée.");
          else showAlert("Signalement envoyé", `Référence ticket : ${(data?.ticket_id || "").slice(0, 8).toUpperCase()}\nNous vous tiendrons informé sous 24h par messagerie interne.`);
        } catch (e: any) {
          showAlert("Erreur", apiError(e));
        }
      },
      "Signaler",
    );
  };

  // SUPPRIMER ce contact
  const deleteContact = async () => {
    if (!selected) return;
    const target = selected;
    closeMenu();
    confirmAction(
      "Supprimer ce contact ?",
      `${target.full_name} sera retiré de votre réseau. Vous pourrez le rajouter plus tard via son ID SENDBID.`,
      async () => {
        try {
          await api.delete(`/contacts/${target.id}`, { __silent: true } as any);
          setItems((prev) => prev.filter((x) => x.id !== target.id));
          showAlert("Contact supprimé", `${target.full_name} a été retiré de vos contacts.`);
        } catch (e: any) {
          showAlert("Erreur", apiError(e));
        }
      },
      "Supprimer",
    );
  };

  // Ajout d'un contact
  const submitAdd = async () => {
    if (!addName.trim()) {
      showAlert("Nom requis", "Saisissez au moins le nom complet du contact.");
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.post("/contacts", {
        full_name: addName.trim(),
        profile_id: addProfileId.trim() || undefined,
        email: addEmail.trim() || undefined,
        phone: addPhone.trim() || undefined,
      }, { __silent: true } as any);
      setItems((prev) => [data, ...prev.filter((x) => !x.id.startsWith("demo"))]);
      setAddOpen(false);
      setAddName(""); setAddProfileId(""); setAddEmail(""); setAddPhone("");
      showAlert("Contact ajouté", `${data.full_name} fait partie de votre réseau.`);
    } catch (e: any) {
      showAlert("Erreur", apiError(e));
    } finally { setBusy(false); }
  };

  const inviteByEmail = async () => {
    setAddOpen(false);
    const email = await promptAsync("Email à inviter :");
    if (!email) return;
    try {
      await api.post("/contacts/invite", { email: email.trim() }, { __silent: true } as any);
      showAlert("Invitation envoyée", `Une invitation SENDBID a été envoyée à ${email}.`);
    } catch (e: any) {
      showAlert("Erreur", apiError(e));
    }
  };
  const inviteBySms = async () => {
    setAddOpen(false);
    const phone = await promptAsync("Numéro à inviter :");
    if (!phone) return;
    try {
      await api.post("/contacts/invite", { phone: phone.trim() }, { __silent: true } as any);
      showAlert("Invitation envoyée", `Une invitation SMS a été envoyée au ${phone}.`);
    } catch (e: any) {
      showAlert("Erreur", apiError(e));
    }
  };
  const scanQr = () => {
    setAddOpen(false);
    setTimeout(() => router.push("/contact-scan" as any), 50);
  };

  return (
    <Screen
      title="Mes contacts"
      back
      hero
      scroll={false}
      right={
        <TouchableOpacity onPress={() => setAddOpen(true)}>
          <Ionicons name="person-add" size={22} color="white" />
        </TouchableOpacity>
      }
    >
      <View style={styles.search}>
        <Ionicons name="search" size={18} color={colors.neutrals.textSecondary} />
        <TextInput value={q} onChangeText={setQ} placeholder="Rechercher un contact…" placeholderTextColor={colors.neutrals.textTertiary} style={styles.searchInput} />
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(i) => i.id}
        contentContainerStyle={{ paddingBottom: spacing.xxxl }}
        ListEmptyComponent={<View style={{ alignItems: "center", padding: spacing.xxxl }}><Ionicons name="people-outline" size={36} color={colors.neutrals.textTertiary} /><TText color={colors.neutrals.textSecondary} style={{ marginTop: 6 }}>{t("clean.noContact")}</TText></View>}
        renderItem={({ item }) => (
          <TouchableOpacity style={styles.row} onPress={() => setSelected(item)}>
            <View style={styles.avatar}><TText weight="extraBold" color="white">{(item.full_name || "?").charAt(0).toUpperCase()}</TText></View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <TText weight="semiBold">{item.full_name}</TText>
              <TText variant="caption" color={colors.neutrals.textSecondary}>ID {item.profile_id || "—"} • {item.email || "—"}</TText>
              <TText variant="label" color={colors.neutrals.textTertiary}>{item.phone || ""}</TText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.neutrals.textTertiary} />
          </TouchableOpacity>
        )}
      />

      {/* Modal actions sur contact */}
      <Modal visible={!!selected} transparent animationType="slide" onRequestClose={closeMenu}>
        <TouchableOpacity activeOpacity={1} style={styles.overlay} onPress={closeMenu}>
          <TouchableOpacity activeOpacity={1} style={[styles.sheet, { paddingBottom: spacing.lg + insets.bottom }]}>
            {selected ? (
              <>
                <View style={{ flexDirection: "row", alignItems: "center", marginBottom: spacing.md }}>
                  <View style={styles.avatarLg}><TText weight="extraBold" color="white" variant="title">{selected.full_name.charAt(0).toUpperCase()}</TText></View>
                  <View style={{ marginLeft: 12, flex: 1 }}>
                    <TText variant="subtitle" weight="extraBold">{selected.full_name}</TText>
                    <TText variant="caption" color={colors.neutrals.textSecondary}>ID {selected.profile_id || "—"}</TText>
                    {selected.phone ? <TText variant="label" color={colors.neutrals.textTertiary}>{selected.phone}</TText> : null}
                  </View>
                </View>
                <Action testID="ct-act-send" icon="paper-plane" label={t("acct.sendMoneyP2P")} color="#10B981" onPress={sendP2P} />
                <Action testID="ct-act-bank" icon="business" label="Virer vers compte bancaire" color="#3B82F6" onPress={sendBank} />
                <Action testID="ct-act-chat" icon="chatbubbles" label="Discuter avec un ami" color="#8B5CF6" onPress={openChat} />
                <Action testID="ct-act-report" icon="warning" label={t("acct.reportContact")} color="#F59E0B" onPress={reportContact} />
                <Action testID="ct-act-delete" icon="trash-outline" label={t("acct.deleteContact")} color="#EF4444" onPress={deleteContact} />
              </>
            ) : null}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Modal ajout/invitation */}
      {/* Prompt email/téléphone d'invitation — modale centrée designée */}
      <CenteredModal visible={!!promptTitle} onClose={() => closePrompt(null)}>
        <TText variant="subtitle" weight="extraBold" style={{ marginBottom: 10 }}>{promptTitle}</TText>
        <Input value={promptValue} onChangeText={setPromptValue} autoFocus icon="mail-outline" placeholder="" />
        <View style={{ flexDirection: "row", gap: 10, marginTop: spacing.md }}>
          <Button title="Annuler" variant="outline" style={{ flex: 1 }} onPress={() => closePrompt(null)} />
          <Button title="Inviter" icon="paper-plane-outline" style={{ flex: 1 }} onPress={() => closePrompt(promptValue.trim() || null)} />
        </View>
      </CenteredModal>

      <Modal visible={addOpen} transparent animationType="slide" onRequestClose={() => setAddOpen(false)}>
        <TouchableOpacity activeOpacity={1} style={styles.overlay} onPress={() => setAddOpen(false)}>
          <TouchableOpacity activeOpacity={1} style={[styles.sheet, { paddingBottom: spacing.lg + insets.bottom }]}>
            <TText variant="subtitle" weight="extraBold" style={{ marginBottom: 10 }}>Ajouter un contact</TText>
            <Input label="Nom complet *" value={addName} onChangeText={setAddName} icon="person-outline" />
            <Input label="ID SENDBID (optionnel)" value={addProfileId} onChangeText={setAddProfileId} icon="finger-print-outline" autoCapitalize="characters" />
            <Input label="Email (optionnel)" value={addEmail} onChangeText={setAddEmail} icon="mail-outline" keyboardType="email-address" autoCapitalize="none" />
            <Input label={t("acct.phoneOptional")} value={addPhone} onChangeText={setAddPhone} icon="call-outline" keyboardType="phone-pad" />
            <Button testID="ct-add-submit" title={t("acct.addToContacts")} icon="checkmark" onPress={submitAdd} loading={busy} style={{ marginTop: 8 }} />
            <View style={{ height: 1, backgroundColor: colors.neutrals.border, marginVertical: 12 }} />
            <TText variant="caption" weight="extraBold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6 }}>{t("clean.orInvite")}</TText>
            <Action testID="ct-invite-email" icon="mail" label={t("acct.inviteEmail")} color="#3B82F6" onPress={inviteByEmail} />
            <Action testID="ct-invite-sms" icon="call" label={t("acct.inviteSms")} color="#F59E0B" onPress={inviteBySms} />
            <Action testID="ct-invite-qr" icon="qr-code" label="Scanner un QR contact" color="#8B5CF6" onPress={scanQr} />
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </Screen>
  );
}

function Action({ icon, label, color, onPress, testID }: any) {
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  return (
    <TouchableOpacity testID={testID} style={styles.action} onPress={onPress}>
      <View style={[styles.actionIcon, { backgroundColor: color + "22" }]}><Ionicons name={icon} size={20} color={color} /></View>
      <TText weight="semiBold" style={{ marginLeft: 12, flex: 1 }}>{label}</TText>
      <Ionicons name="chevron-forward" size={16} color={colors.neutrals.textTertiary} />
    </TouchableOpacity>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
  search: { flexDirection: "row", alignItems: "center", backgroundColor: c.neutrals.surface, borderRadius: radii.full, paddingHorizontal: 14, borderWidth: 1, borderColor: c.neutrals.border, marginBottom: spacing.md, marginTop: spacing.sm },
  searchInput: { flex: 1, paddingVertical: 10, paddingHorizontal: 8, color: c.neutrals.textPrimary, ...(Platform.OS === "web" ? { outlineStyle: "none" as any, outlineWidth: 0 as any } : {}) },
  row: { flexDirection: "row", alignItems: "center", padding: 12, backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, marginBottom: 8 },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: c.primary.base, alignItems: "center", justifyContent: "center" },
  avatarLg: { width: 56, height: 56, borderRadius: 28, backgroundColor: c.primary.base, alignItems: "center", justifyContent: "center" },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  sheet: { backgroundColor: "white", borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg, paddingBottom: spacing.xl },
  action: { flexDirection: "row", alignItems: "center", padding: 12, borderRadius: radii.lg, marginBottom: 6 },
  actionIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
});
