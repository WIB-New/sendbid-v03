/**
 * /wallet/request — Demande de paiement (request money).
 *
 * Le destinataire saisit un montant → une demande PENDING (15 min) est créée
 * avec un QR sendbid.app/payreq/{id}. Partage possible :
 *  - vers un contact SENDBID (notification in-app chez le payeur)
 *  - par saisie du numéro de compte (SBTag / email / téléphone)
 * Le statut est pollé toutes les 5 s : PAID → succès, EXPIRED → relance.
 */
import React, { useEffect, useRef, useState } from "react";
import { t, useLocale, localeTag } from "../../src/i18n";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { View, StyleSheet, TouchableOpacity, Modal, FlatList, ActivityIndicator, Share, Platform } from "react-native";
import { useRouter } from "expo-router";
import { goBack } from "../../src/utils/goBack";
import { Ionicons } from "@expo/vector-icons";
import QRCode from "react-native-qrcode-svg";
import * as Clipboard from "expo-clipboard";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { api, apiError } from "../../src/api";
import { showToast } from "../../src/toastBus";
import { confirmAction } from "../../src/confirm";
import { useAuth } from "../../src/store";
import { financialOpsBlockedMsg, isFullyVerified } from "../../src/utils/verification";
import { currencyLabel, formatMoney } from "../../src/utils/money";
import { spacing, radii } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";

export default function RequestMoney() {
  useLocale((st) => st.locale);
  const insets = useSafeAreaInsets();
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const router = useRouter();
  const wallet = useAuth((s) => s.wallet);
  const user = useAuth((s) => s.user);
  const refreshMe = useAuth((s) => s.refreshMe);

  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [req, setReq] = useState<any | null>(null);

  // Partage
  const [contacts, setContacts] = useState<any[]>([]);
  const [contactsOpen, setContactsOpen] = useState(false);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [manualId, setManualId] = useState("");
  const [sharedTo, setSharedTo] = useState<string[]>([]);
  const [pendingList, setPendingList] = useState<any[]>([]);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ccy = wallet?.currency || "EUR";
  const amt = parseFloat((amount || "").replace(",", ".")) || 0;

  // Reprise des demandes PENDING existantes : une demande créée puis quittée
  // ne doit pas devenir inaccessible — on les liste pour les rouvrir.
  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get("/wallet/payment-requests", { params: { dir: "out" }, __silent: true } as any);
        setPendingList((data?.items || []).filter((r: any) => r.status === "PENDING"));
      } catch {}
    })();
  }, []);

  // Poll du statut tant que la demande est PENDING
  useEffect(() => {
    if (!req || req.status !== "PENDING") return;
    pollRef.current = setInterval(async () => {
      try {
        const { data } = await api.get(`/wallet/payment-requests/${req.id}`, { __silent: true } as any);
        if (data.status !== "PENDING") {
          setReq((r: any) => ({ ...r, status: data.status, payer_name: data.payer_name }));
          if (data.status === "PAID") refreshMe().catch(() => {});
        }
      } catch {}
    }, 5000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [req?.id, req?.status]);

  const create = async () => {
    if (!isFullyVerified(user)) { setErr(financialOpsBlockedMsg()); return; }
    if (amt <= 0) { setErr("Saisissez un montant valide."); return; }
    setBusy(true); setErr(null);
    try {
      const { data } = await api.post("/wallet/payment-requests", { amount: amt, note: note.trim() || undefined }, { __silent: true } as any);
      setReq(data);
    } catch (e: any) { setErr(apiError(e)); }
    finally { setBusy(false); }
  };

  const shareTo = async (identifier: string, label?: string) => {
    try {
      const { data } = await api.post(`/wallet/payment-requests/${req.id}/share`, { recipient_identifier: identifier }, { __silent: true } as any);
      setSharedTo((p) => [...p, data.shared_with || label || identifier]);
      showToast(t("payReq.sentTo", { to: data.shared_with }), "success");
    } catch (e: any) { showToast(apiError(e), "error"); }
  };

  const openContacts = async () => {
    setContactsOpen(true);
    if (contacts.length || contactsLoading) return;
    setContactsLoading(true);
    try {
      const { data } = await api.get("/contacts", { __silent: true } as any);
      setContacts(data || []);
    } catch {} finally { setContactsLoading(false); }
  };

  const cancel = () => {
    confirmAction("Annuler cette demande ?", "Le lien de paiement ne pourra plus être utilisé.", async () => {
      try {
        await api.post(`/wallet/payment-requests/${req.id}/cancel`, {}, { __silent: true } as any);
        setReq((r: any) => ({ ...r, status: "CANCELLED" }));
        showToast(t("payReq.cancelled"), "success");
      } catch (e: any) { showToast(apiError(e), "error"); }
    }, "Annuler la demande");
  };

  const shareLink = async () => {
    const msg = `${user?.full_name} vous demande ${formatMoney(req.amount, req.currency)} via SENDBID : ${req.pay_link}`;
    try {
      if (Platform.OS === "web") {
        await Clipboard.setStringAsync(msg);
        showToast(t("payReq.linkCopied"), "success");
      } else {
        await Share.share({ message: msg });
      }
    } catch {}
  };

  /* ---------- États terminaux ---------- */
  if (req && req.status === "PAID") {
    return (
      <Screen title={t("payReq.title")} back hero scroll={false}>
        <View style={styles.endCard}>
          <View style={[styles.endIcon, { backgroundColor: "#10B981" }]}>
            <Ionicons name="checkmark" size={40} color="white" />
          </View>
          <TText variant="title" weight="extraBold" align="center" style={{ marginTop: 14 }}>{t("payReq.received")}</TText>
          <TText variant="body" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 6 }}>
            {req.payer_name || "Le payeur"} a payé votre demande de {formatMoney(req.amount, req.currency)}
          </TText>
          <Button title={t("payReq.backToWallet")} icon="wallet" onPress={() => goBack(router)} style={{ marginTop: spacing.lg }} />
        </View>
      </Screen>
    );
  }

  if (req && (req.status === "EXPIRED" || req.status === "CANCELLED")) {
    return (
      <Screen title={t("payReq.title")} back hero scroll={false}>
        <View style={styles.endCard}>
          <View style={[styles.endIcon, { backgroundColor: "#EF4444" }]}>
            <Ionicons name="time" size={40} color="white" />
          </View>
          <TText variant="title" weight="extraBold" align="center" style={{ marginTop: 14 }}>
            {req.status === "EXPIRED" ? "Demande expirée" : "Demande annulée"}
          </TText>
          <TText variant="body" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 6 }}>
            {req.status === "EXPIRED" ? "Le délai de 15 minutes est dépassé. Créez une nouvelle demande." : "Vous avez annulé cette demande."}
          </TText>
          <Button title="Nouvelle demande" icon="refresh" onPress={() => { setReq(null); setSharedTo([]); setErr(null); }} style={{ marginTop: spacing.lg }} />
        </View>
      </Screen>
    );
  }

  /* ---------- Demande active : QR + partage ---------- */
  if (req) {
    return (
      <Screen title={t("payReq.title")} back hero scroll>
        <View style={styles.heroCard}>
          <Ionicons name="qr-code" size={26} color="white" />
          <View style={{ flex: 1, marginLeft: 14 }}>
            <TText variant="caption" weight="extraBold" color="rgba(255,255,255,0.85)" style={{ letterSpacing: 1 }}>DEMANDE EN ATTENTE • 15 MIN</TText>
            <TText variant="title" weight="extraBold" color="white" style={{ marginTop: 2 }}>{formatMoney(req.amount, req.currency)}</TText>
            <TText variant="label" color="rgba(255,255,255,0.85)">{t("payReq.scanOrShare")}</TText>
          </View>
        </View>

        <View style={styles.qrCard}>
          <QRCode value={req.pay_link} size={190} color={colors.primary.base} backgroundColor="white" />
          <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 10 }}>
            Le payeur scanne ce code pour ouvrir le récapitulatif
          </TText>
        </View>

        {/* Partage */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHead}>
            <Ionicons name="share-social" size={16} color={colors.primary.base} />
            <TText variant="caption" weight="extraBold" color={colors.primary.base} style={{ marginLeft: 6, letterSpacing: 0.5 }}>{t("clean.shareRequest")}</TText>
          </View>
          <Button testID="req-share-contact" title="Choisir un contact SENDBID" icon="people" onPress={openContacts} variant="outline" />
          <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
            <View style={{ flex: 1 }}>
              <Input testID="req-share-manual" placeholder={t("payReq.manualPh")} value={manualId} onChangeText={setManualId} icon="at-outline" autoCapitalize="none" />
            </View>
            <TouchableOpacity
              testID="req-share-send"
              onPress={() => { if (manualId.trim()) shareTo(manualId.trim()); }}
              style={[styles.sendBtn, !manualId.trim() && { opacity: 0.4 }]}
              disabled={!manualId.trim()}
            >
              <Ionicons name="send" size={18} color="white" />
            </TouchableOpacity>
          </View>
          <TouchableOpacity testID="req-share-link" onPress={shareLink} style={{ marginTop: 10, alignSelf: "center" }}>
            <TText variant="caption" weight="bold" color={colors.primary.base}>
              {Platform.OS === "web" ? "Copier le lien de la demande" : "Partager le lien…"}
            </TText>
          </TouchableOpacity>
          {sharedTo.length > 0 && (
            <View style={styles.sharedBox}>
              {sharedTo.map((n, i) => (
                <View key={i} style={styles.sharedRow}>
                  <Ionicons name="checkmark-circle" size={14} color={colors.status.success} />
                  <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginLeft: 6 }}>Envoyée à {n}</TText>
                </View>
              ))}
            </View>
          )}
        </View>

        <TouchableOpacity testID="req-cancel" onPress={cancel} style={{ alignSelf: "center", paddingVertical: 14 }}>
          <TText variant="caption" weight="semiBold" color={colors.status.error}>{t("payReq.cancel")}</TText>
        </TouchableOpacity>

        {/* Modale contacts */}
        <Modal visible={contactsOpen} transparent animationType="slide" onRequestClose={() => setContactsOpen(false)}>
          <View style={styles.backdrop}>
            <View style={[styles.sheet, { backgroundColor: colors.neutrals.surface, paddingBottom: spacing.lg + insets.bottom }]}>
              <View style={styles.sheetHead}>
                <TText variant="subtitle" weight="extraBold">{t("payReq.sendToContact")}</TText>
                <TouchableOpacity onPress={() => setContactsOpen(false)}><Ionicons name="close" size={22} color={colors.neutrals.textSecondary} /></TouchableOpacity>
              </View>
              {contactsLoading ? <ActivityIndicator color={colors.primary.base} style={{ marginVertical: 20 }} /> : (
                <FlatList
                  data={contacts}
                  keyExtractor={(c) => c.id}
                  style={{ maxHeight: 360 }}
                  ListEmptyComponent={<TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginVertical: 16 }}>{t("payReq.noContact")}</TText>}
                  renderItem={({ item }) => (
                    <TouchableOpacity
                      testID={`req-contact-${item.id}`}
                      style={styles.contactRow}
                      onPress={() => { shareTo(item.profile_id || item.phone || item.email, item.full_name); setContactsOpen(false); }}
                    >
                      <View style={styles.avatarSm}><TText weight="extraBold" color="white">{(item.full_name || "?").charAt(0).toUpperCase()}</TText></View>
                      <View style={{ flex: 1, marginLeft: 10 }}>
                        <TText weight="bold">{item.full_name}</TText>
                        <TText variant="label" color={colors.neutrals.textSecondary}>@{item.profile_id || item.phone || item.email}</TText>
                      </View>
                      <Ionicons name="send" size={16} color={colors.primary.base} />
                    </TouchableOpacity>
                  )}
                />
              )}
            </View>
          </View>
        </Modal>
      </Screen>
    );
  }

  /* ---------- Saisie du montant ---------- */
  return (
    <Screen title="Demander un paiement" back hero scroll={false}>
      <View style={styles.heroCard}>
        <Ionicons name="cash" size={26} color="white" />
        <View style={{ flex: 1, marginLeft: 14 }}>
          <TText variant="caption" weight="extraBold" color="rgba(255,255,255,0.85)" style={{ letterSpacing: 1 }}>{t("clean.payReqFree")}</TText>
          <TText variant="label" color="rgba(255,255,255,0.85)" style={{ marginTop: 2 }}>
            Générez un QR ou envoyez une demande — le payeur confirme avec son PIN.
          </TText>
        </View>
      </View>

      {pendingList.length > 0 && (
        <View style={styles.sectionCard}>
          <View style={styles.sectionHead}>
            <Ionicons name="time" size={16} color={colors.primary.base} />
            <TText variant="caption" weight="extraBold" color={colors.primary.base} style={{ marginLeft: 6, letterSpacing: 0.5 }}>DEMANDES EN COURS</TText>
          </View>
          {pendingList.map((r) => (
            <TouchableOpacity
              key={r.id}
              testID={`req-resume-${r.id}`}
              style={styles.pendingRow}
              onPress={() => { setReq(r); setSharedTo([]); }}
            >
              <View style={{ flex: 1 }}>
                <TText weight="bold">{formatMoney(r.amount, r.currency)}</TText>
                <TText variant="label" color={colors.neutrals.textSecondary}>
                  {r.note || "Demande de paiement"} — expire à {new Date(r.expires_at).toLocaleTimeString(localeTag(), { hour: "2-digit", minute: "2-digit" })}
                </TText>
              </View>
              <Ionicons name="qr-code" size={20} color={colors.primary.base} />
            </TouchableOpacity>
          ))}
        </View>
      )}

      <View style={styles.sectionCard}>
        <View style={styles.sectionHead}>
          <Ionicons name="calculator" size={16} color={colors.primary.base} />
          <TText variant="caption" weight="extraBold" color={colors.primary.base} style={{ marginLeft: 6, letterSpacing: 0.5 }}>MONTANT DEMANDÉ ({currencyLabel(ccy)})</TText>
        </View>
        <Input testID="req-amount" label="Montant" value={amount} onChangeText={setAmount} icon="cash-outline" keyboardType="decimal-pad" placeholder={`0.00 ${currencyLabel(ccy)}`} />
        <Input testID="req-note" label="Motif (optionnel)" value={note} onChangeText={setNote} icon="chatbox-outline" placeholder="Ex : remboursement repas" />
        {err ? (
          <View style={styles.errRow}>
            <Ionicons name="alert-circle" size={15} color={colors.status.error} />
            <TText variant="caption" color={colors.status.error} style={{ marginLeft: 6, flexShrink: 1 }}>{err}</TText>
          </View>
        ) : null}
        <Button testID="req-create" title="Demander un paiement" icon="qr-code" onPress={create} loading={busy} disabled={amt <= 0 || busy} style={{ marginTop: 8 }} />
      </View>
    </Screen>
  );
}

const makeStyles = (colors: any) => StyleSheet.create({
  heroCard: { flexDirection: "row", alignItems: "center", backgroundColor: colors.primary.base, borderRadius: radii.xl, padding: spacing.lg, marginTop: spacing.sm },
  sectionCard: { backgroundColor: colors.neutrals.surface, borderRadius: radii.xl, padding: spacing.lg, marginTop: spacing.lg },
  sectionHead: { flexDirection: "row", alignItems: "center", marginBottom: 12 },
  qrCard: { backgroundColor: colors.neutrals.surface, borderRadius: radii.xl, padding: spacing.xl, marginTop: spacing.lg, alignItems: "center" },
  endCard: { backgroundColor: colors.neutrals.surface, borderRadius: radii.xl, padding: spacing.xxl, marginTop: spacing.xl, alignItems: "center" },
  endIcon: { width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center" },
  sendBtn: { width: 50, borderRadius: radii.lg, backgroundColor: colors.primary.base, alignItems: "center", justifyContent: "center" },
  sharedBox: { marginTop: 12, gap: 4 },
  sharedRow: { flexDirection: "row", alignItems: "center" },
  errRow: { flexDirection: "row", alignItems: "center", marginTop: 8 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg, paddingBottom: spacing.xxl },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  contactRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10 },
  avatarSm: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.primary.base, alignItems: "center", justifyContent: "center" },
  pendingRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.neutrals.border },
});
