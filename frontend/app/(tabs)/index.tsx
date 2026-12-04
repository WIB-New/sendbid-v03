import React, { useCallback, useEffect, useState } from "react";
import { countryName } from "../../src/utils/countryNames";
import { View, StyleSheet, TouchableOpacity, RefreshControl, ScrollView, Image, Modal, FlatList, TextInput } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { useAutoRefresh } from "../../src/hooks/useAutoRefresh";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../src/components/TText";
import { SendBidLogo } from "../../src/components/Logo";
import { StatusChip } from "../../src/components/StatusChip";

import { useAuth, useDraft } from "../../src/store";
import { modeLabel, amountDecimals, fmtRateStrongToWeak } from "../../src/txLabels";
import { VerificationBanners } from "../../src/components/VerificationBanners";
import { api } from "../../src/api";
import { t, useLocale } from "../../src/i18n";
import { flagEmoji } from "../../src/utils/dialCodes";
import { CountryFlag } from "../../src/components/CountryFlag";
import { showToast } from "../../src/toastBus";
import { colors, spacing, radii } from "../../src/theme";
import { useThemeTokens } from "../../src/themeContext";
import { formatMoney } from "../../src/utils/money";

type Corridor = {
  country_code: string;
  country_name: string;
  currency: string;
  flag: string;
  fx_rate_eur: number;
  fx_margin_percent: number;
  fx_fixed: boolean;
  fee_percent_min: number;
  fee_percent_max: number;
  delivery_modes: string[];
  agents_count: number;
};

/** Police adaptative des boîtes de montant : réduit la taille quand le
 * nombre de caractères grandit — les gros montants CEMAC (9+ chiffres)
 * ne doivent jamais être tronqués. (Paliers relevés depuis le passage
 * des boîtes en pleine largeur.) */
const amountFontSize = (v: string): number => {
  const n = v.length;
  return n > 13 ? 18 : n > 10 ? 20 : n > 7 ? 22 : 24;
};

const MIN_SEND_AMOUNTS: Record<string, number> = {
  EUR: 5, USD: 5, GBP: 5, CHF: 5, CAD: 5,
  XAF: 500, XOF: 500, NGN: 2000, GHS: 50,
  KES: 500, MAD: 50, TZS: 10000, UGX: 15000,
  RWF: 5000, DOP: 250, INR: 400,
};

export default function Home() {
  const insets = useSafeAreaInsets();
  // Abonnement Zustand pour forcer un re-render à chaque changement de locale
  useLocale((s) => s.locale);
  const user = useAuth((s) => s.user);
  const wallet = useAuth((s) => s.wallet);
  const refreshMe = useAuth((s) => s.refreshMe);
  const setDraft = useDraft((s) => s.setDraft);
  const router = useRouter();
  const { tokens } = useThemeTokens();
  const colors = tokens;
  const styles = makeStyles(tokens);
  const walletCcy = wallet?.currency || "EUR";

  const [operations, setOperations] = useState<any[]>([]);
  const [receivedTransfers, setReceivedTransfers] = useState<any[]>([]);
  const [unread, setUnread] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  // === Envoi direct (SF-SB-06) — pays + montant + conversion sur l'accueil ===
  const [corridors, setCorridors] = useState<Corridor[]>([]);
  const [country, setCountry] = useState<Corridor | null>(null);
  const [sendAmountStr, setSendAmountStr] = useState("");
  const [fxRate, setFxRate] = useState<number | null>(null);
  const [fxLoading, setFxLoading] = useState(false);
  // Bénéficiaire présélectionné — son pays détermine la devise destination
  const [bens, setBens] = useState<any[]>([]);
  const [selBen, setSelBen] = useState<any>(null);
  const [showBen, setShowBen] = useState(false);
  const [benSearch, setBenSearch] = useState("");

  const load = useCallback(async () => {
    setRefreshing(true);
    await refreshMe();
    try {
      const [tRes, nRes, cRes, bRes] = await Promise.all([
        api.get("/transfers", { params: { limit: 5 }, __silent: true } as any).catch(() => ({ data: [] })),
        api.get("/notifications", { __silent: true } as any).catch(() => ({ data: [] })),
        api.get("/corridors", { __silent: true } as any).catch(() => ({ data: { corridors: [] } })),
        api.get("/beneficiaries", { __silent: true } as any).catch(() => ({ data: [] })),
      ]);
      setBens(bRes.data || []);
      // "Mes transferts" (maquette) : envoyés + reçus. Avatar = initiales,
      // sous-titre = date, montant signé ±, chip statut.
      const tx = (tRes.data || []).map((t: any) => ({
        id: t.id,
        kind: "transfer",
        title: t.beneficiary?.full_name || `Transfert ${countryName(t.destination_country) || ""}`.trim(),
        status: t.status,
        amount: -Math.abs(t.send_amount || 0),
        currency: t.send_currency || wallet?.currency || "EUR",
        ts: t.created_at || Date.now(),
        route: `/transfer/${t.id}`,
      }));
      setOperations(tx.slice(0, 5));
      setUnread((nRes.data || []).filter((x: any) => !x.read).length);
      const list: Corridor[] = cRes.data?.corridors || [];
      setCorridors(list);
      // Pas de présélection : le champ pays reste vide tant que
      // l'utilisateur n'a pas choisi de destination.
      api.get("/transfers/for-me", { __silent: true } as any).then((r) => {
        const rec = r.data || [];
        setReceivedTransfers(rec);
        // Les transferts reçus apparaissent aussi dans "Mes transferts"
        // (montant +vert, chip "Reçu") — fusionnés et triés par date.
        const recOps = rec.map((t: any) => ({
          id: `r-${t.id}`,
          kind: "transfer",
          title: t.sender_name || "Transfert reçu",
          // "Reçu" seulement quand c'est terminé — sinon le vrai statut
          // (ex. "Prêt à retirer") qui est plus parlant pour l'utilisateur.
          status: t.status === "COMPLETED" ? "RECEIVED" : t.status,
          amount: Math.abs(t.receive_amount || t.send_amount || 0),
          currency: t.receive_currency || t.destination_currency || "XAF",
          ts: t.created_at || Date.now(),
          route: `/transfer/received?expand=${t.id}`,
        }));
        setOperations((prev) => [...prev.filter((o) => o.kind === "transfer" && !String(o.id).startsWith("r-")), ...recOps]
          .sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime()).slice(0, 5));
      }).catch(() => {});
    } catch {}
    setRefreshing(false);
  }, [refreshMe]);

  useFocusEffect(useCallback(() => { load(); }, [load]));
  useAutoRefresh(load, 20000);

  // Taux croisé serveur : walletCcy → devise destination (même logique que transfer/new)
  useEffect(() => {
    if (!country) { setFxRate(null); return; }
    let alive = true;
    setFxLoading(true);
    setFxRate(null);
    api.get("/transfers/fx-rate", { params: { from_currency: walletCcy, to_currency: country.currency }, __silent: true } as any)
      .then((r) => { if (alive) setFxRate(Number(r.data?.rate) || null); })
      .catch(() => { if (alive) setFxRate(null); })
      .finally(() => { if (alive) setFxLoading(false); });
    return () => { alive = false; };
  }, [country?.country_code, walletCcy]);

  const sendAmt = parseFloat(String(sendAmountStr).replace(",", ".")) || 0;
  const receiveAmt = sendAmt > 0 && fxRate ? sendAmt * fxRate : 0;
  const insufficient = !!wallet && sendAmt > 0 && wallet.balance < sendAmt;
  const minSend = MIN_SEND_AMOUNTS[walletCcy] ?? 1;

  const goSend = () => {
    if (sendAmt <= 0) return showToast("Saisissez un montant à envoyer.", "error");
    if (sendAmt < minSend) return showToast(`Le montant minimum d'envoi est de ${minSend} ${walletCcy}.`, "error");
    if (insufficient) return showToast("Solde insuffisant — rechargez votre portefeuille.", "error");
    if (country && (!fxRate || fxRate <= 0)) return showToast("Taux de change indisponible. Réessayez.", "error");
    // Pré-remplit le brouillon : l'écran /transfer/new reprend pays, montant
    // et taux — il ne reste au client que le bénéficiaire, le mode et les frais.
    // Sans bénéficiaire/pays, seul le montant est pré-rempli — la destination
    // se choisit dans /transfer/new.
    setDraft({
      send_amount: sendAmt,
      send_currency: walletCcy,
      ...(country ? {
        destination_country: country.country_code,
        destination_country_name: country.country_name,
        destination_currency: country.currency,
        receive_amount: receiveAmt,
        fx_rate: fxRate,
        fx_fixed: country.fx_fixed,
        delivery_mode: country.delivery_modes?.[0] || "cash",
      } : {}),
    });
    // Bénéficiaire déjà choisi → /transfer/new le présélectionne et saute l'étape
    router.push({ pathname: "/transfer/new", params: selBen ? { beneficiary_id: selBen.id } : {} } as any);
  };

  // Choisir un bénéficiaire = choisir son pays (un bénéficiaire appartient à un pays)
  const pickBen = (b: any) => {
    setSelBen(b);
    const corr = corridors.find((x) => x.country_code === b.country);
    if (corr) setCountry(corr);
    setShowBen(false);
    setBenSearch("");
  };

  if (!user) return null;

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: tokens.neutrals.background }}>
      <ScrollView
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 30 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} tintColor={colors.primary.base} />}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        // @ts-ignore — inset clavier auto (iOS 13+ / Android)
        automaticallyAdjustKeyboardInsets
      >
        {/* Header — maquette : avatar initiales + "Bonjour, Prénom" + icônes claires + logo teal */}
        <View style={styles.header}>
          <TouchableOpacity testID="home-avatar" style={styles.avatar} onPress={() => router.push("/(tabs)/profile")}>
            {user.avatar_url
              ? <Image source={{ uri: user.avatar_url }} style={styles.avatarImg} />
              : <TText variant="label" weight="extraBold" color={colors.primary.base}>{(user.full_name || "?").trim().split(" ").map((w: string) => w[0]).slice(0, 2).join("").toUpperCase()}</TText>}
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <TText variant="caption" color={colors.neutrals.textSecondary}>{t("home.hello")},</TText>
            <TText variant="subtitle" weight="extraBold">{user.full_name.split(" ")[0]}</TText>
          </View>
          <TouchableOpacity testID="home-profile-qr" accessibilityLabel="Mon QR SendBid" onPress={() => router.push("/sbtag")} style={styles.notifBtn}>
            <Ionicons name="qr-code-outline" size={18} color={colors.neutrals.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity testID="home-notifications" onPress={() => router.push("/notifications")} style={styles.notifBtn}>
            <Ionicons name="notifications-outline" size={18} color={colors.neutrals.textPrimary} />
            {unread > 0 ? (
              <View style={styles.badge}>
                <TText variant="label" weight="bold" color="white">{unread > 9 ? "9+" : unread}</TText>
              </View>
            ) : null}
          </TouchableOpacity>
          <View style={styles.logoBox}>
            <SendBidLogo size={20} />
          </View>
        </View>

        {/* Alertes de vérification — bandeaux en haut de page qui défilent
            avec le contenu (remplacent les pop-ups automatiques). */}
        <View style={{ marginTop: spacing.md }}>
          <VerificationBanners />
        </View>

        {/* === Bannière "Transfert reçu" === */}
        {receivedTransfers.length > 0 ? (
          <TouchableOpacity
            testID="home-received-banner"
            activeOpacity={0.85}
            onPress={() => router.push("/transfer/received" as any)}
            style={{
              marginTop: spacing.md, flexDirection: "row", alignItems: "center",
              backgroundColor: colors.overlays.successSoft,
              borderWidth: 1.5, borderColor: colors.status.success,
              borderRadius: radii.xl, padding: 12,
            }}
          >
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.status.success, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="cash-outline" size={20} color="white" />
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <TText weight="extraBold" color={colors.status.success}>
                {receivedTransfers.length === 1 ? "Vous avez un transfert en attente" : `Vous avez ${receivedTransfers.length} transferts en attente`}
              </TText>
              <TText variant="caption" color={colors.neutrals.textSecondary}>
                Voir mon code de retrait
              </TText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.status.success} />
          </TouchableOpacity>
        ) : null}

        {/* === CARTE ENVOI DIRECT — le cœur de l'accueil (SF-SB-06) === */}
        <View style={styles.sendCard}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <TText variant="body" weight="extraBold">Envoyer de l'argent</TText>
            <TouchableOpacity
              testID="home-pick-beneficiary"
              onPress={() => setShowBen(true)}
              style={[styles.benChip, selBen && { backgroundColor: colors.overlays.successSoft }]}
              activeOpacity={0.8}
            >
              <Ionicons name={selBen ? "checkmark-circle" : "person-outline"} size={14} color={selBen ? colors.status.success : colors.primary.base} />
              <TText variant="label" weight="bold" color={selBen ? colors.status.success : colors.primary.base} style={{ marginLeft: 5 }} numberOfLines={1}>
                {selBen ? selBen.full_name : "Choisir bénéficiaire"}
              </TText>
              <Ionicons name="chevron-down" size={12} color={selBen ? colors.status.success : colors.primary.base} style={{ marginLeft: 4 }} />
            </TouchableOpacity>
          </View>

          {/* Bénéficiaire choisi → son pays s'affiche en lecture seule (un
              bénéficiaire appartient à un pays). Sinon le pays se choisira
              dans /transfer/new — pas de sélecteur de pays sur l'accueil. */}
          {selBen ? (
            <View style={styles.countrySelector}>
              <View style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
                {country ? <CountryFlag code={country.country_code} size={18} /> : null}
                <TText weight="semiBold" color={colors.neutrals.textPrimary} style={{ marginLeft: 8 }}>
                  {country ? country.country_name : countryName(selBen.country)}
                </TText>
              </View>
              <TouchableOpacity onPress={() => setSelBen(null)} hitSlop={8}>
                <Ionicons name="close-circle" size={18} color={colors.neutrals.textTertiary} />
              </TouchableOpacity>
            </View>
          ) : null}

          {/* Deux boîtes empilées : envoi ↔ réception (pattern remittance
              standard — pleine largeur, plus de montants tronqués) */}
          <View style={{ marginTop: spacing.sm }}>
            {/* Vous envoyez — devise du wallet */}
            <View style={styles.amountCard}>
              <TText variant="label" color={colors.neutrals.textSecondary} numberOfLines={1}>
                Vous envoyez · {walletCcy}
              </TText>
              <View style={{ flexDirection: "row", alignItems: "center", marginTop: 8 }}>
                <TextInput
                  testID="home-send-amount"
                  value={sendAmountStr}
                  onChangeText={setSendAmountStr}
                  keyboardType="decimal-pad"
                  placeholder="0,00"
                  placeholderTextColor={colors.neutrals.textTertiary}
                  style={[styles.amountInput, { fontSize: amountFontSize(sendAmountStr), color: insufficient ? colors.status.error : colors.neutrals.textPrimary }]}
                />
                {/* flexShrink:0 — le champ ne doit pas pousser le drapeau
                    hors de la carte (min-width intrinsèque de <input> sur web) */}
                <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 0, marginLeft: 6 }}>
                  <CountryFlag currency={walletCcy} size={22} />
                </View>
              </View>
            </View>

            {/* Swap — chevauche la jonction des deux boîtes */}
            <View style={styles.swapIconRow}>
              <View style={styles.swapIcon}>
                <Ionicons name="swap-vertical" size={16} color="white" />
              </View>
            </View>

            {/* Bénéficiaire — pays + devise destination */}
            <View style={styles.amountCard}>
              <TText variant="label" color={colors.neutrals.textSecondary} numberOfLines={1}>
                Bénéficiaire · {country?.currency || "—"}
              </TText>
              <View style={{ flexDirection: "row", alignItems: "center", marginTop: 8 }}>
                <TText weight="extraBold" numberOfLines={1}
                  color={receiveAmt > 0 ? colors.neutrals.textPrimary : colors.neutrals.textTertiary}
                  style={{ flex: 1, fontSize: amountFontSize(String(Math.round(receiveAmt))) }}>
                  {receiveAmt > 0 ? formatMoney(receiveAmt, country?.currency || "", { withCurrency: false }) : "—"}
                </TText>
                <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 0, marginLeft: 6 }}>
                  {country ? <CountryFlag code={country.country_code} size={22} /> : null}
                </View>
              </View>
            </View>
          </View>

          {/* Taux de change */}
          <View style={styles.fxBox}>
            <Ionicons name="refresh" size={14} color={colors.primary.base} />
            <TText variant="caption" weight="semiBold" color={colors.primary.base} style={{ marginLeft: 6 }}>
              {country
                ? fxLoading
                  ? "Chargement du taux…"
                  : fxRate
                    ? `${fmtRateStrongToWeak(fxRate, walletCcy, country.currency)}${country.fx_fixed ? " • parité fixe" : ""}`
                    : "Taux indisponible"
                : "Choisissez un bénéficiaire"}
            </TText>
          </View>

          {insufficient ? (
            <View style={styles.insufficientRow}>
              <Ionicons name="alert-circle" size={14} color={colors.status.error} />
              <TText variant="caption" color={colors.status.error} style={{ marginLeft: 6, flex: 1 }}>
                Solde insuffisant — rechargez votre portefeuille
              </TText>
              <TouchableOpacity onPress={() => router.push("/wallet/recharge" as any)}>
                <TText variant="caption" weight="extraBold" color={colors.primary.base}>Recharger</TText>
              </TouchableOpacity>
            </View>
          ) : null}

          <TouchableOpacity
            testID="home-send-cta"
            onPress={goSend}
            disabled={sendAmt <= 0}
            activeOpacity={0.85}
            style={[styles.sendCta, sendAmt <= 0 && { opacity: 0.5 }]}
          >
            <TText variant="body" weight="extraBold" color="white">Envoyer de l'argent</TText>
            <Ionicons name="arrow-forward" size={18} color="white" style={{ marginLeft: 10 }} />
          </TouchableOpacity>
        </View>

        {/* Dernières opérations — carte blanche (maquette) */}
        <View style={{ marginTop: spacing.xl }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: spacing.sm }}>
            <TText variant="subtitle" weight="semiBold">Mes transferts</TText>
            <TouchableOpacity testID="home-see-all" onPress={() => router.push("/(tabs)/transfers" as any)}>
              <TText variant="caption" weight="bold" color={colors.primary.base}>Voir tout</TText>
            </TouchableOpacity>
          </View>
          {operations.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="diamond-outline" size={36} color={colors.neutrals.textTertiary} />
              <TText variant="body" color={colors.neutrals.textSecondary} style={{ marginTop: 8 }}>Aucune opération pour l&apos;instant</TText>
            </View>
          ) : (
            <View style={{ gap: spacing.sm }}>
              {operations.slice(0, 3).map((op) => {
                const initials = (op.title || "?").trim().split(" ").map((w: string) => w[0]).slice(0, 2).join("").toUpperCase();
                const d = new Date(op.ts);
                const dateStr = `${d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })}, ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
                return (
                  <TouchableOpacity key={`${op.kind}-${op.id}`} testID={`op-${op.id}`} style={styles.txRow} onPress={() => router.push(op.route as any)} activeOpacity={0.7}>
                    <View style={styles.txAvatar}>
                      <TText variant="body" weight="medium" color={colors.primary.base} style={{ fontSize: 15 }}>{initials}</TText>
                    </View>
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <TText variant="body" weight="semiBold" numberOfLines={1}>{op.title}</TText>
                      <TText variant="caption" color={colors.neutrals.textSecondary} numberOfLines={1}>{dateStr}</TText>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <TText variant="body" weight="bold" color={op.amount >= 0 ? colors.status.success : colors.neutrals.textPrimary}>
                        {op.amount >= 0 ? "+" : "−"}{formatMoney(Math.abs(op.amount), op.currency, { withCurrency: false })} {op.currency}
                      </TText>
                      {op.status ? <View style={{ marginTop: 4 }}><StatusChip status={op.status} /></View> : null}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>

      </ScrollView>

      {/* === Sélecteur de bénéficiaire — remplit aussi le pays destination === */}
      <Modal visible={showBen} transparent animationType="slide" onRequestClose={() => setShowBen(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { paddingBottom: spacing.xl + insets.bottom }]}>
            <View style={styles.modalHeader}>
              <TText variant="subtitle" weight="extraBold">Choisir un bénéficiaire</TText>
              <TouchableOpacity onPress={() => setShowBen(false)}>
                <Ionicons name="close" size={22} color={colors.neutrals.textPrimary} />
              </TouchableOpacity>
            </View>
            <View style={styles.searchBox}>
              <Ionicons name="search" size={16} color={colors.neutrals.textTertiary} />
              <TextInput
                value={benSearch}
                onChangeText={setBenSearch}
                placeholder="Rechercher un bénéficiaire"
                placeholderTextColor={colors.neutrals.textTertiary}
                style={styles.searchInput}
              />
            </View>
            <FlatList
              data={bens.filter((b) => !benSearch.trim() || (b.full_name || "").toLowerCase().includes(benSearch.trim().toLowerCase()))}
              keyExtractor={(b) => String(b.id)}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item: b }) => (
                <TouchableOpacity style={styles.countryRow} onPress={() => pickBen(b)}>
                  <View style={styles.benAvatar}>
                    <TText weight="extraBold" color="white">{(b.full_name || "?").charAt(0).toUpperCase()}</TText>
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <TText weight="semiBold" numberOfLines={1}>{b.full_name}</TText>
                    <TText variant="label" color={colors.neutrals.textSecondary} numberOfLines={1}>
                      {[b.city, corridors.find((x) => x.country_code === b.country)?.country_name || countryName(b.country)].filter(Boolean).join(", ")}
                    </TText>
                  </View>
                  {selBen?.id === b.id ? <Ionicons name="checkmark-circle" size={20} color={colors.primary.base} /> : null}
                </TouchableOpacity>
              )}
              ListEmptyComponent={
                <View style={{ alignItems: "center", paddingVertical: 20 }}>
                  <TText variant="caption" color={colors.neutrals.textSecondary}>Aucun bénéficiaire enregistré</TText>
                  <TouchableOpacity onPress={() => { setShowBen(false); router.push("/beneficiaries/add" as any); }} style={{ marginTop: 10 }}>
                    <TText variant="caption" weight="bold" color={colors.primary.base}>+ Ajouter un bénéficiaire</TText>
                  </TouchableOpacity>
                </View>
              }
            />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center" },
  avatar: { width: 44, height: 44, borderRadius: radii.full, backgroundColor: c.overlays.primarySoft, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  avatarImg: { width: "100%", height: "100%" },
  notifBtn: { width: 38, height: 38, borderRadius: radii.full, backgroundColor: c.neutrals.surface, borderWidth: 1, borderColor: c.neutrals.border, alignItems: "center", justifyContent: "center", marginLeft: 8 },
  logoBox: { width: 38, height: 38, borderRadius: 12, backgroundColor: "#14B8A6", alignItems: "center", justifyContent: "center", marginLeft: 8 },
  badge: { position: "absolute", top: 6, right: 6, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: c.status.error, alignItems: "center", justifyContent: "center" },
  balancePill: {
    flexDirection: "row", alignItems: "center", marginTop: spacing.lg,
    backgroundColor: c.neutrals.surface, borderWidth: 1, borderColor: c.neutrals.border,
    borderRadius: radii.lg, paddingVertical: 10, paddingHorizontal: 14,
  },

  // === Carte envoi direct ===
  benChip: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.full, backgroundColor: c.overlays.primarySoft, maxWidth: 180 },
  sendCta: { flexDirection: "row", alignItems: "center", justifyContent: "center", alignSelf: "center", marginTop: spacing.md, paddingHorizontal: 28, paddingVertical: 12, borderRadius: radii.full, backgroundColor: "#0E9F6E" },
  benAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: c.primary.base, alignItems: "center", justifyContent: "center" },
  sendCard: {
    marginTop: spacing.md,
    backgroundColor: c.neutrals.surface,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: c.neutrals.border,
    padding: spacing.lg,
  },
  amountCard: {
    backgroundColor: c.neutrals.surface,
    borderRadius: radii.lg, borderWidth: 1, borderColor: c.neutrals.border,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2,
  },
  countrySelector: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    borderWidth: 1.5, borderColor: c.neutrals.border, borderRadius: radii.lg,
    paddingVertical: 12, paddingHorizontal: 14, marginTop: spacing.md,
  },
  amountBox: {
    borderWidth: 1, borderColor: c.neutrals.border, borderRadius: radii.lg,
    paddingVertical: 10, paddingHorizontal: 14,
  },
  amountRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 2 },
  amountInput: { flex: 1, minWidth: 0, fontSize: 22, fontWeight: "800", paddingVertical: 2 },
  receiveValue: { flex: 1, fontSize: 22 },
  swapIconRow: { alignItems: "center", marginVertical: -8, zIndex: 2 },
  swapIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: c.primary.base, alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: c.neutrals.surface },
  fxBox: { flexDirection: "row", alignItems: "center", marginTop: spacing.sm },
  insufficientRow: { flexDirection: "row", alignItems: "center", marginTop: spacing.sm },

  walletQuickRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 5, borderRadius: radii.xl, paddingVertical: 2, paddingHorizontal: 8 },
  walletQuickBtn: { flex: 1, alignItems: "center", backgroundColor: "transparent", paddingVertical: 2, borderRadius: radii.lg },
  walletQuickIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },

  empty: { alignItems: "center", paddingVertical: spacing.xxl, backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, marginTop: 12 },
  txRow: { flexDirection: "row", alignItems: "center", backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, padding: 12 },
  txAvatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: c.overlays.primarySoft, alignItems: "center", justifyContent: "center" },
  txIcon: { width: 40, height: 40, borderRadius: radii.full, backgroundColor: c.overlays.primarySoft, alignItems: "center", justifyContent: "center" },

  // Modal pays
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  modalSheet: { backgroundColor: c.neutrals.surface, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg, maxHeight: "75%", paddingBottom: spacing.xl },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.md },
  searchBox: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: c.neutrals.border, borderRadius: radii.lg, paddingHorizontal: 12, paddingVertical: 8, marginBottom: spacing.sm },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 14, color: c.neutrals.textPrimary, paddingVertical: 4 },
  countryRow: { flexDirection: "row", alignItems: "center", paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.neutrals.border },
});
