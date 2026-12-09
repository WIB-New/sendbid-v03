/**
 * /paybid/transfer/[id].tsx — Détail de mission agent style Wise (Item 7).
 *
 * Aligné sur la mise en page Sendbid /wallet/op/[id] :
 *   - Hero gradient PAYBID avec icône statut + montant à remettre en grand
 *   - Pill catégorie + nom du bénéficiaire
 *   - Onglets "Mises à jour" (timeline) / "Informations" (détails complets)
 *   - Boutons d'actions de contact (Appel · WhatsApp · Chat · Itinéraire)
 *   - CTAs Démarrer la livraison / Confirmer remise (code 10 chiffres)
 */
import React, { useEffect, useMemo, useState } from "react";
import { t as ti, useLocale } from "../../../src/i18n";
import { countryName } from "../../../src/utils/countryNames";
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  Linking,
} from "react-native";
import { showToast } from "../../../src/toastBus";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { goBack } from "../../../src/utils/goBack";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../../src/components/TText";
import { Input } from "../../../src/components/Input";
import { Button } from "../../../src/components/Button";
import { PinGate } from "../../../src/components/PinGate";
import ConfirmModal from "../../../src/components/ConfirmModal";
import { paymentFeedback } from "../../../src/scanFeedback";
import { api, apiError } from "../../../src/api";
import { useAuth } from "../../../src/store";
import { useThemedPaybidColors } from "../../../src/themeContext";
import { paybidColors } from "../../../src/paybidTheme";
import { spacing, radii } from "../../../src/theme";
import { amountDecimals } from "../../../src/txLabels";
import WebShell from "../../../src/components/WebShell";
import { useAutoRefresh } from "../../../src/hooks/useAutoRefresh";
import { currencyLabel, ccy } from "../../../src/utils/money";

const openExternal = async (
  kind: "phone" | "sms" | "whatsapp" | "maps",
  target: string
) => {
  const cleanTarget = (target || "").trim();
  if (!cleanTarget) {
    showToast(kind === "maps" ? "Adresse indisponible" : "Numéro indisponible", "error");
    return;
  }
  let url = "";
  if (kind === "phone") url = `tel:${cleanTarget}`;
  else if (kind === "sms") url = `sms:${cleanTarget}`;
  else if (kind === "whatsapp") {
    const clean = cleanTarget.replace(/[^\d+]/g, "");
    url =
      Platform.OS === "web"
        ? `https://wa.me/${clean.replace("+", "")}`
        : `whatsapp://send?phone=${clean.replace("+", "")}`;
  } else if (kind === "maps") {
    const q = encodeURIComponent(cleanTarget);
    url =
      Platform.OS === "ios"
        ? `http://maps.apple.com/?daddr=${q}`
        : `https://www.google.com/maps/dir/?api=1&destination=${q}`;
  }
  // canOpenURL est non fiable pour tel:/sms:/whatsapp:// sur Android (queries
  // non déclarées) — on tente openURL directement puis on bascule sur wa.me.
  try {
    await Linking.openURL(url);
  } catch {
    if (kind === "whatsapp") {
      try {
        await Linking.openURL(`https://wa.me/${cleanTarget.replace(/[^\d]/g, "")}`);
        return;
      } catch {}
    }
    showToast("Impossible d'ouvrir cette action", "error");
  }
};

function fmtDate(iso?: string) {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    return (
      d.toLocaleDateString("fr-FR", {
        day: "numeric",
        month: "long",
        year: "numeric",
      }) +
      " à " +
      d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
    );
  } catch {
    return iso;
  }
}

const modeLabel = (m: string) => ({ cash: ti("tpl.modeCash"), bank: ti("tpl.modeBank"), momo: ti("tpl.modeMomo") } as Record<string, string>)[String(m || "").toLowerCase()] || ti("tpl.modeCash");
const fmtRecv = (v: any, ccy: string) => `${Number(v || 0).toLocaleString("fr-FR", { minimumFractionDigits: amountDecimals(ccy), maximumFractionDigits: amountDecimals(ccy) })} ${currencyLabel(ccy)}`;

const statusMeta = (): Record<
  string,
  { label: string; icon: any; color: string }
> => ({
  BIDDING: { label: ti("objUi.auctionsOngoing"), icon: "flash", color: paybidColors.status.pending },
  NOTIFIED: { label: ti("objUi.beneficiaryNotified"), icon: "notifications", color: paybidColors.status.info },
  PENDING_PAYMENT: { label: ti("objUi.awaitingPayment"), icon: "time", color: paybidColors.status.pending },
  AGENT_ASSIGNED: { label: ti("objUi.toStart"), icon: "hourglass", color: paybidColors.status.pending },
  PROCESSING: { label: ti("objUi.inProgress"), icon: "sync", color: paybidColors.status.info },
  READY_FOR_PICKUP: { label: ti("objUi.readyForPickup"), icon: "cube", color: paybidColors.primary.base },
  PARTIALLY_PAID: { label: ti("objUi.partialHandover"), icon: "pie-chart", color: paybidColors.status.pending },
  AWAITING_ADJUSTMENT: { label: ti("objUi.adjustInProgress"), icon: "time", color: paybidColors.status.pending },
  COMPLETED: { label: ti("objUi.done"), icon: "checkmark-done-circle", color: paybidColors.status.success },
  ABSORBED: { label: ti("objUi.platformHandover"), icon: "shield-checkmark", color: paybidColors.status.info },
  CANCELLED_USER: { label: ti("objUi.cancelled"), icon: "close-circle", color: paybidColors.status.error },
  CANCELED: { label: ti("objUi.cancelled"), icon: "close-circle", color: paybidColors.status.error },
  EXPIRED: { label: ti("objUi.expired"), icon: "time-outline", color: paybidColors.neutrals.textTertiary },
  FAILED: { label: ti("objUi.failed"), icon: "alert-circle", color: paybidColors.status.error },
  DRAFT: { label: ti("objUi.draft"), icon: "document-outline", color: paybidColors.neutrals.textTertiary },
});

export default function PaybidTransferDetail() {
  useLocale((st) => st.locale);
  const colors = useThemedPaybidColors();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [t, setT] = useState<any>(null);
  const [tab, setTab] = useState<"updates" | "info">("updates");
  const [code, setCode] = useState("");
  const [verified, setVerified] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pinModal, setPinModal] = useState(false);
  const [confirmStart, setConfirmStart] = useState(false);
  const [agentType, setAgentType] = useState((useAuth.getState().user as any)?.agent_type || "");

  const load = async () => {
    try {
      const r = await api.get(`/transfers/${id}`);
      setT(r.data);
      if (!agentType) {
        api.get("/agent/me", { __silent: true } as any)
          .then((m: any) => setAgentType(m.data?.agent?.agent_type || "own"))
          .catch(() => {});
      }
    } catch (e: any) {
      setErr(apiError(e) || "Impossible de charger ce transfert.");
    }
  };
  useEffect(() => {
    load();
  }, [id]);
  // Suivi live : le statut peut changer sans action de l'agent (annulation
  // client, passage READY_FOR_PICKUP…) — poll silencieux toutes les 15s.
  useAutoRefresh(load, 15000);

  const start = async () => {
    setBusy(true);
    try {
      await api.post(`/agent/transfers/${id}/start`, {}, { __silent: true } as any);
      await load();
    } catch (e: any) {
      showToast(apiError(e), "error");
    } finally {
      setBusy(false);
    }
  };
  const complete = () => setPinModal(true); // PIN obligatoire — remise d'espèces

  // Étape 1 : vérifie le code et affiche l'identité du bénéficiaire AVANT
  // la remise — l'agent confirme visuellement que c'est la bonne personne.
  const verifyCode = async () => {
    setBusy(true);
    setErr(null);
    try {
      const { data } = await api.post(`/agent/transfers/${id}/verify-code`, { code }, { __silent: true } as any);
      setVerified(data);
    } catch (e: any) {
      const msg = apiError(e);
      setErr(msg);
      showToast(msg, "error");
      setVerified(null);
    } finally {
      setBusy(false);
    }
  };

  const doComplete = async (pin: string, transactionToken?: string) => {
    setBusy(true);
    setErr(null);
    try {
      const { data } = await api.post(`/agent/transfers/${id}/complete`, {
        code, pin: pin || undefined, transaction_token: transactionToken,
      });
      setPinModal(false);
      paymentFeedback(); // bip + vibration : remise confirmée
      showToast(
        // earned = montant en devise wallet (earned_eur est la référence EUR,
        // l'afficher avec le code devise du wallet mélangeait les unités)
        t("tpl.transferDoneEarnedFull", { amount: `${Number(data?.earned ?? data?.earned_eur ?? 0).toFixed(2)} ${ccy(data?.currency || "EUR")}` }),
        "success"
      );
      goBack(router);
    } catch (e: any) {
      const msg = apiError(e);
      setErr(msg);
      showToast(msg, "error");
    } finally {
      setBusy(false);
    }
  };

  const timeline = useMemo(() => {
    if (!t) return [];
    const items: { label: string; date?: string; done: boolean; tone?: "ok" | "warn" | "info" }[] = [
      { label: ti("objUi.transferCreated"), date: t.created_at, done: true },
      { label: ti("objUi.agentAssignedYou"), date: t.agent_assigned_at, done: !!t.agent_id },
    ];
    // Statuts terminaux : la mission est close — on affiche l'événement final
    // réel au lieu d'étapes « En attente » fantômes qui ne se fermeront jamais.
    const TERMINAL_TONES: Record<string, "warn" | "info"> = {
      ABSORBED: "info", CANCELLED_USER: "warn", CANCELED: "warn", EXPIRED: "warn", FAILED: "warn",
    };
    const terminal = TERMINAL_TONES[t.status];
    if (terminal) {
      items.push({
        label: t.status === "ABSORBED" ? "Mission clôturée — remise par la plateforme" : statusMeta()[t.status].label,
        date: t.absorbed_at || t.cancelled_at || t.updated_at,
        done: true,
        tone: terminal,
      });
      return items;
    }
    items.push({
      label: ti("objUi.deliveryStarted"),
      date: t.started_at,
      done: ["PROCESSING", "READY_FOR_PICKUP", "PARTIALLY_PAID", "COMPLETED"].includes(t.status),
    });
    if (t.status === "PARTIALLY_PAID") {
      items.push({ label: ti("objUi.partialHandover"), date: t.completed_at || t.updated_at, done: true });
      items.push({ label: ti("objUi.remainderToHand"), done: false });
    } else {
      items.push({ label: ti("objUi.handoverDone"), date: t.completed_at, done: t.status === "COMPLETED" });
    }
    return items;
  }, [t]);

  if (!t) {
    if (err) {
      return (
        <View style={{ flex: 1, backgroundColor: colors.neutrals.background, justifyContent: "center", alignItems: "center", padding: 24 }}>
          <Ionicons name="alert-circle-outline" size={40} color={colors.status.error} />
          <TText variant="body" weight="semiBold" color={colors.status.error} align="center" style={{ marginTop: 12 }}>{err}</TText>
          <Button title={t("ops.retry")} icon="refresh" onPress={() => { setErr(null); load(); }} style={{ marginTop: 20 }} />
        </View>
      );
    }
    return null;
  }
  const isSupervisor = ["controller", "partner"].includes(agentType);
  const canStart = !isSupervisor && ["AGENT_ASSIGNED"].includes(t.status);
  const canComplete = !isSupervisor && ["PROCESSING", "READY_FOR_PICKUP"].includes(t.status);
  const status = statusMeta()[t.status] || { label: t.status, icon: "ellipse", color: colors.neutrals.textSecondary };
  const bgGradient = canStart
    ? paybidColors.gradients.hero
    : t.status === "COMPLETED"
    ? ([paybidColors.status.success, paybidColors.status.success, paybidColors.status.success] as [string, string, string])
    : paybidColors.gradients.hero;

  return (
    <View style={{ flex: 1, backgroundColor: colors.neutrals.background }}>
      <WebShell background={paybidColors.primary.dark} maxWidth={640}>
      {/* ===== Hero ===== */}
      <LinearGradient colors={bgGradient} style={styles.hero}>
        <SafeAreaView edges={["top", "bottom"]}>
          <View style={styles.heroTop}>
            <TouchableOpacity
              onPress={() => goBack(router)}
              style={styles.iconBtn}
              testID="paybid-detail-back"
            >
              <Ionicons name="chevron-back" size={22} color="white" />
            </TouchableOpacity>
            <TText variant="title" weight="extraBold" color="white">
              Détail mission
            </TText>
            <View style={styles.iconBtnGhost} />
          </View>
          <View style={styles.statusIconWrap}>
            <View
              style={[
                styles.statusIcon,
                { backgroundColor: "rgba(255,255,255,0.16)" },
              ]}
            >
              <Ionicons name={status.icon} size={36} color="white" />
            </View>
          </View>
          <View style={{ alignItems: "center", marginTop: spacing.md }}>
            <TText
              variant="label"
              color="rgba(255,255,255,0.78)"
              style={{ letterSpacing: 1 }}
            >
              MONTANT À REMETTRE
            </TText>
            <TText
              variant="display"
              weight="extraBold"
              color="white"
              style={{ marginTop: 4 }}
            >
              {Number(t.receive_amount || 0).toLocaleString("fr-FR", { minimumFractionDigits: amountDecimals(t.destination_currency), maximumFractionDigits: amountDecimals(t.destination_currency) })}{" "}
              <TText
                variant="title"
                weight="bold"
                color="rgba(255,255,255,0.85)"
              >
                {ccy(t.destination_currency)}
              </TText>
            </TText>
            <View style={styles.statusPill}>
              <Ionicons name={status.icon} size={12} color="white" />
              <TText
                variant="label"
                weight="bold"
                color="white"
                style={{ marginLeft: 4 }}
              >
                {status.label}
              </TText>
            </View>
          </View>
          <View style={{ alignItems: "center", marginTop: 8 }}>
            <TText variant="caption" color="rgba(255,255,255,0.85)">
              {t.beneficiary?.full_name || "—"} · {countryName(t.destination_country)} ·{" "}
              {modeLabel(t.delivery_mode)}
              
            </TText>
          </View>
        </SafeAreaView>
      </LinearGradient>

      {/* ===== Carte blanche scrollable ===== */}
      <ScrollView
        style={[
          styles.card,
          { backgroundColor: colors.neutrals.background },
        ]}
        contentContainerStyle={styles.cardInner}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        {/* ===== Quick contact buttons ===== */}
        {t.beneficiary?.phone ? (
          <View style={styles.contactRow}>
            <ContactBtn
              icon="call"
              label="Appeler"
              color={paybidColors.primary.base}
              onPress={() => openExternal("phone", t.beneficiary.phone)}
            />
            <ContactBtn
              icon="logo-whatsapp"
              label="WhatsApp"
              color="#25D366"
              onPress={() => openExternal("whatsapp", t.beneficiary.phone)}
            />
            <ContactBtn
              icon="chatbubbles"
              label="Chat"
              color={paybidColors.accent.base}
              onPress={() => router.push(`/chat/${t.id}` as any)}
            />
            {(t.beneficiary?.city || t.beneficiary?.address) ? (
              <ContactBtn
                icon="navigate"
                label={t("ops.route")}
                color={paybidColors.status.pending}
                onPress={() =>
                  openExternal(
                    "maps",
                    `${t.beneficiary.address || ""} ${t.beneficiary.city || ""} ${countryName(t.destination_country) || ""}`.trim()
                  )
                }
              />
            ) : null}
          </View>
        ) : null}

        {/* ===== Action principale — remise à confirmer (AVANT les tabs :
            c'est le but de l'écran, elle ne doit pas être masquée par la
            timeline ni par le clavier) ===== */}
        {canStart ? (
          <Button
            testID="paybid-detail-start"
            title={t("ops.startDelivery")}
            icon="play"
            onPress={() => setConfirmStart(true)}
            loading={busy}
            style={{ backgroundColor: paybidColors.primary.base, marginBottom: spacing.md }}
          />
        ) : null}
        {canComplete ? (
          <View
            style={[
              styles.box,
              {
                backgroundColor: colors.neutrals.surface,
                borderColor: colors.status.success,
                borderWidth: 1.5,
                marginBottom: spacing.md,
              },
            ]}
          >
            <TText weight="extraBold" style={{ marginBottom: 8 }}>
              Confirmer la remise
            </TText>
            <TText
              variant="caption"
              color={colors.neutrals.textSecondary}
              style={{ marginBottom: 12 }}
            >
              Le bénéficiaire vous communique le code à 10 chiffres reçu par
              l&apos;expéditeur.
            </TText>
            <Input
              label={t("ops.code10")}
              value={code}
              onChangeText={(v) => { setCode(v); setVerified(null); }}
              keyboardType="number-pad"
              maxLength={10}
              icon="keypad-outline"
            />
            {err ? (
              <TText
                color={paybidColors.status.error}
                style={{ marginTop: 6 }}
              >
                {err}
              </TText>
            ) : null}
            {verified ? (
              <View style={{ marginTop: 10, padding: spacing.md, borderRadius: radii.lg, backgroundColor: colors.overlays.successSoft, borderWidth: 1, borderColor: colors.status.success }}>
                <TText variant="caption" weight="extraBold" color={colors.status.success} style={{ marginBottom: 6, letterSpacing: 0.5 }}>
                  IDENTITÉ À VÉRIFIER
                </TText>
                <TText weight="extraBold">{verified.beneficiary?.full_name || "—"}</TText>
                {verified.beneficiary?.phone ? <TText variant="caption" color={colors.neutrals.textSecondary}>{verified.beneficiary.phone}</TText> : null}
                {verified.beneficiary?.city ? <TText variant="caption" color={colors.neutrals.textSecondary}>{verified.beneficiary.city}</TText> : null}
                <TText weight="extraBold" color={paybidColors.primary.base} style={{ marginTop: 6 }}>
                  À remettre : {Number(verified.amount || 0).toLocaleString("fr-FR", { minimumFractionDigits: amountDecimals(verified.currency), maximumFractionDigits: amountDecimals(verified.currency) })} {ccy(verified.currency)}
                </TText>
                <TText variant="label" color={colors.neutrals.textTertiary} style={{ marginTop: 6 }}>
                  Vérifiez la pièce d'identité de la personne devant vous avant de remettre les espèces.
                </TText>
              </View>
            ) : null}
            <Button
              testID="paybid-detail-complete"
              title={verified ? "J'ai remis l'argent" : t("tpl.verifyCode")}
              icon={verified ? "checkmark" : "search"}
              onPress={verified ? complete : verifyCode}
              loading={busy}
              disabled={code.length < 10 || busy}
              style={{
                backgroundColor: paybidColors.status.success,
                marginTop: 10,
              }}
            />
          </View>
        ) : null}

        {/* ===== Tabs ===== */}
        <View style={styles.tabRow}>
          <TouchableOpacity
            testID="tab-updates"
            onPress={() => setTab("updates")}
            style={[
              styles.tab,
              tab === "updates" && {
                borderBottomColor: paybidColors.primary.base,
              },
            ]}
          >
            <TText
              weight="extraBold"
              color={
                tab === "updates"
                  ? paybidColors.primary.base
                  : colors.neutrals.textSecondary
              }
            >
              Mises à jour
            </TText>
          </TouchableOpacity>
          <TouchableOpacity
            testID="tab-info"
            onPress={() => setTab("info")}
            style={[
              styles.tab,
              tab === "info" && {
                borderBottomColor: paybidColors.primary.base,
              },
            ]}
          >
            <TText
              weight="extraBold"
              color={
                tab === "info"
                  ? paybidColors.primary.base
                  : colors.neutrals.textSecondary
              }
            >
              Informations
            </TText>
          </TouchableOpacity>
        </View>

        {/* ===== Tab content ===== */}
        {tab === "updates" ? (
          <View
            style={[
              styles.box,
              {
                backgroundColor: colors.neutrals.surface,
                borderColor: colors.neutrals.border,
              },
            ]}
          >
            {timeline.map((ev, i) => {
              const dotColor = !ev.done
                ? colors.neutrals.border
                : ev.tone === "warn"
                ? colors.status.error
                : ev.tone === "info"
                ? colors.status.info
                : paybidColors.status.success;
              return (
              <View key={i} style={styles.tlRow}>
                <View style={[styles.tlDot, { backgroundColor: dotColor }]}>
                  {ev.done ? (
                    <Ionicons
                      name={ev.tone === "warn" ? "close" : ev.tone === "info" ? "shield-checkmark" : "checkmark"}
                      size={14}
                      color="white"
                    />
                  ) : null}
                </View>
                {i < timeline.length - 1 ? (
                  <View style={[styles.tlLine, { backgroundColor: dotColor }]} />
                ) : null}
                <View style={{ flex: 1, marginLeft: 12, paddingBottom: 14 }}>
                  <TText
                    variant="body"
                    weight={ev.done ? "extraBold" : "semiBold"}
                    color={
                      ev.done
                        ? colors.neutrals.textPrimary
                        : colors.neutrals.textTertiary
                    }
                  >
                    {ev.label}
                  </TText>
                  <TText variant="caption" color={colors.neutrals.textTertiary}>
                    {ev.done ? fmtDate(ev.date) : "En attente"}
                  </TText>
                </View>
              </View>
            );})}
          </View>
        ) : (
          <View
            style={[
              styles.box,
              {
                backgroundColor: colors.neutrals.surface,
                borderColor: colors.neutrals.border,
              },
            ]}
          >
            <Row
              label={t("ops.beneficiary")}
              value={t.beneficiary?.full_name || "—"}
              bold
            />
            <Row
              label={t("ops.phone")}
              value={t.beneficiary?.phone || "—"}
            />
            {t.beneficiary?.city || t.beneficiary?.address ? (
              <Row
                label="Ville / Adresse"
                value={[t.beneficiary.address, t.beneficiary.city]
                  .filter(Boolean)
                  .join(", ")}
              />
            ) : null}
            <Row
              label="Pays / Devise"
              value={`${countryName(t.destination_country)} · ${ccy(t.destination_currency)}`}
            />
            <Row label="Mode" value={modeLabel(t.delivery_mode)} />
            <Row
              label={t("ops.amountToHand")}
              value={fmtRecv(t.receive_amount, t.destination_currency)}
              bold
            />
            <Row
              label={ti("clean.yourCommission")}
              value={t.selected_bid?.bid_fee_percent != null
                ? `+${(Number(t.send_amount || 0) * Number(t.selected_bid.bid_fee_percent) / 100).toFixed(2)} ${ccy(t.send_currency || "EUR")}`
                : "—"}
              tint={paybidColors.primary.base}
            />
            {/* Code retrait : JAMAIS affiché à l'agent (champ masqué côté
                serveur) — le bénéficiaire le présente, l'agent le saisit.
                L'afficher ici rendait toute l'étape verify-code inutile. */}
            {t.beneficiary?.bank_account ? (
              <Row
                label="Compte bancaire"
                value={t.beneficiary.bank_account}
                mono
              />
            ) : null}
            {t.beneficiary?.momo_number ? (
              <Row
                label="Portefeuille mobile"
                value={`${t.beneficiary.momo_operator} ${t.beneficiary.momo_number}`}
                mono
              />
            ) : null}
            <Row label={t("ops.reference")} value={t.id} mono />
            <Row label={t("ops.createdOn")} value={fmtDate(t.created_at)} />
          </View>
        )}

        <View style={{ height: spacing.xxxl }} />
      </ScrollView>

      <PinGate
        visible={pinModal}
        title={t("ops.confirmHandover")}
        subtitle={t("ops.handoverSubtitle")}
        returnPinToCaller={(pin: string, transactionToken?: string) => doComplete(pin, transactionToken)}
        onSuccess={() => {}}
        onCancel={() => setPinModal(false)}
        submitError={err}
        allowBiometric
      />
      {/* Confirmation démarrage — le client est notifié que vous partez */}
      <ConfirmModal
        visible={confirmStart}
        title={t("ops.startDeliveryQ")}
        message="Le client sera notifié que vous partez remettre les espèces au bénéficiaire."
        confirmLabel={t("tpl.start")}
        icon="bicycle-outline"
        busy={busy}
        onConfirm={() => { setConfirmStart(false); start(); }}
        onCancel={() => setConfirmStart(false)}
      />
      </WebShell>
    </View>
  );
}

function ContactBtn({ icon, label, color, onPress }: any) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[styles.contactBtn, { backgroundColor: color }]}
    >
      <Ionicons name={icon} size={20} color="white" />
      <TText
        variant="label"
        weight="bold"
        color="white"
        style={{ marginTop: 4 }}
      >
        {label}
      </TText>
    </TouchableOpacity>
  );
}

function Row({ label, value, bold, tint, mono }: any) {
  return (
    <View style={styles.row}>
      <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ flexShrink: 0, marginRight: spacing.sm }}>
        {label}
      </TText>
      <TText
        weight={bold ? "extraBold" : "semiBold"}
        color={tint || (bold ? paybidColors.primary.base : paybidColors.neutrals.textPrimary)}
        style={[{ flex: 1, flexShrink: 1, textAlign: "right" }, mono ? { fontVariant: ["tabular-nums"] } : null]}
      >
        {mono ? String(value).replace(/-/g, "-\u200B") : value}
      </TText>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xxl + 16,
  },
  heroTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: spacing.sm,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: radii.full,
    backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  iconBtnGhost: { width: 36, height: 36 },
  statusIconWrap: { alignItems: "center", marginTop: spacing.lg },
  statusIcon: {
    width: 78,
    height: 78,
    borderRadius: 39,
    alignItems: "center",
    justifyContent: "center",
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radii.full,
    backgroundColor: "rgba(255,255,255,0.18)",
    marginTop: 10,
  },
  card: {
    flex: 1,
    borderTopLeftRadius: radii.xxl,
    borderTopRightRadius: radii.xxl,
    marginTop: -spacing.lg,
  },
  cardInner: { padding: spacing.lg },
  contactRow: { flexDirection: "row", gap: 6, marginBottom: spacing.md },
  contactBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radii.lg,
    alignItems: "center",
  },
  tabRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: paybidColors.neutrals.border,
    marginBottom: spacing.md,
  },
  tab: {
    flex: 1,
    paddingVertical: 12,
    alignItems: "center",
    borderBottomWidth: 3,
    borderBottomColor: "transparent",
  },
  box: {
    padding: spacing.lg,
    borderRadius: radii.xl,
    borderWidth: 1,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 8,
  },
  tlRow: { flexDirection: "row", position: "relative" },
  tlDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  tlLine: {
    position: "absolute",
    left: 10,
    top: 22,
    bottom: 0,
    width: 2,
  },
});
