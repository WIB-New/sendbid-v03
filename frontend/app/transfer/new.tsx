import React, { useEffect, useMemo, useState } from "react";
import { countryName } from "../../src/utils/countryNames";
import { requestBeneficiary } from "../../src/pickBenBus";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { t, useLocale } from "../../src/i18n";
import { View, StyleSheet, TouchableOpacity, Modal, FlatList, TextInput, InteractionManager } from "react-native";
import { useLocalSearchParams, useRouter, useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { StepIndicator } from "../../src/components/StepIndicator";
import { api } from "../../src/api";
import { showToast } from "../../src/toastBus";
import { flagEmoji } from "../../src/utils/dialCodes";
import { useAuth, useDraft } from "../../src/store";
import { amountDecimals, fmtRate, fmtRateStrongToWeak, modeLabel } from "../../src/txLabels";
import { colors, spacing, radii } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { currencyLabel, ccy } from "../../src/utils/money";

// Modes de livraison — même structure que la page Accueil
const DELIVERY_MODES = () => [
  { key: "cash", label: t("objUi.cash"), icon: "cash-outline" as const },
  { key: "bank", label: "Virement bancaire", icon: "business-outline" as const },
  { key: "momo", label: t("objUi.mobileWallet"), icon: "phone-portrait-outline" as const },
];
const PURPOSES = ["Aide familiale", "Épargne", "Éducation", "Investissement", "Autres"];
const SOURCES = ["Salaire", "Autres revenus", "Économies", "Investissements", "Emprunts et découverts bancaires", "Autre"];
const PURPOSE_KEYS: Record<string, string> = {
  "Aide familiale": "purposeFamily", "Épargne": "purposeSavings", "Éducation": "purposeEducation",
  "Investissement": "purposeInvestment", "Autres": "purposeOther",
};
const SOURCE_KEYS: Record<string, string> = {
  "Salaire": "sourceSalary", "Autres revenus": "sourceOtherIncome", "Économies": "sourceSavings",
  "Investissements": "sourceInvestments", "Emprunts et découverts bancaires": "sourceLoans", "Autre": "sourceOther",
};

// Montant minimum d'envoi par devise du portefeuille — aligné sur
// MIN_SEND_AMOUNTS du backend (transfers/core.py).
const MIN_SEND_AMOUNTS: Record<string, number> = {
  EUR: 5, USD: 5, GBP: 5, CHF: 5, CAD: 5,
  XAF: 500, XOF: 500, NGN: 2000, GHS: 50,
  KES: 500, MAD: 50, TZS: 10000, UGX: 15000,
  RWF: 5000, DOP: 250, INR: 400,
};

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
  capital?: string;
  cities?: string[];
};

export default function TransferStep1() {
  useLocale((st) => st.locale);
  const insets = useSafeAreaInsets();
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const router = useRouter();
  const params = useLocalSearchParams<{ beneficiary_id?: string; send_amount?: string; fee_percent?: string; mode?: string }>();
  const setDraft = useDraft((s) => s.setDraft);
  const wallet = useAuth((s) => s.wallet);
  const user = useAuth((s) => s.user);
  // Devise d'envoi = devise locale du portefeuille (ex. XAF pour un compte CM)
  const walletCcy = wallet?.currency || "EUR";

  const [corridors, setCorridors] = useState<Corridor[]>([]);
  const [country, setCountry] = useState<Corridor | null>(null);
  const [showCountry, setShowCountry] = useState(false);
  const [beneficiaries, setBeneficiaries] = useState<any[]>([]);
  const [selectedBen, setSelectedBen] = useState<any>(null);

  // Saisie bidirectionnelle des montants (identique à Accueil)
  const [sendAmountStr, setSendAmountStr] = useState(params.send_amount || "");
  const [receiveAmountStr, setReceiveAmountStr] = useState("");
  const [editing, setEditing] = useState<"send" | "receive">("send");
  // Montant déjà saisi à l'étape précédente (accueil ou relance) → résumé
  // compact en lecture seule au lieu de re-poser les deux champs.
  const [amountLocked, setAmountLocked] = useState(false);

  const [mode, setMode] = useState(params.mode || "cash");
  const [feeInput, setFeeInput] = useState(params.fee_percent || "1");
  const [purpose, setPurpose] = useState(PURPOSES[0]);
  const [source, setSource] = useState(SOURCES[0]);
  const [showPurpose, setShowPurpose] = useState(false);
  const [showSource, setShowSource] = useState(false);
  const [search, setSearch] = useState("");
  const [benQuery, setBenQuery] = useState("");
  const [err, setErr] = useState<string | null>(null);
  // Taux croisé serveur (walletCcy → devise destination). null = pas encore chargé.
  const [fxRate, setFxRate] = useState<number | null>(null);

  // Reset du formulaire quand on revient sans brouillon — le transfert
  // précédent est terminé, les anciennes valeurs ne doivent pas réapparaître.
  useFocusEffect(
    useCallback(() => {
      const d = useDraft.getState().draft;
      if (!d) {
        setSelectedBen(null); setBenQuery("");
        setCountry(null); setMode(params.mode || "cash");
        setPurpose(PURPOSES[0]); setSource(SOURCES[0]);
        setSendAmountStr(params.send_amount || ""); setReceiveAmountStr("");
        setFeeInput(params.fee_percent || "1"); setErr(null);
        setAmountLocked(!!params.send_amount);
      } else {
        // Un brouillon existe (ex. sauvegardé avant un scan SBTag) → on
        // restaure le formulaire au lieu de laisser les champs vides.
        const c = corridors.find((x) => x.country_code === d.destination_country);
        if (c) setCountry(c);
        if (d.delivery_mode) setMode(d.delivery_mode);
        if (d.send_amount != null) setSendAmountStr(String(d.send_amount));
        if (d.receive_amount != null) setReceiveAmountStr(String(d.receive_amount));
        if (d.fee_percent != null) setFeeInput(String(d.fee_percent));
        if (d.purpose) setPurpose(d.purpose);
        if (d.source_of_funds) setSource(d.source_of_funds);
        if (d.beneficiary) setSelectedBen(d.beneficiary);
        setAmountLocked(d.send_amount != null);
      }
      // Rafraîchit la liste au retour de /beneficiaries/add et présélectionne
      // la fiche fraîchement enregistrée via last_ben_id.
      api.get("/beneficiaries").then(async (rb) => {
        const bens = rb.data || [];
        setBeneficiaries(bens);
        // Retour de /beneficiaries/add : présélectionne la fiche fraîchement
        // créée (last_ben_id posé par l'écran d'ajout — nouvelle fiche OU
        // existante en cas de doublon téléphone).
        const lastId = await AsyncStorage.getItem("last_ben_id");
        if (lastId) {
          await AsyncStorage.removeItem("last_ben_id");
          const newest = bens.find((b: any) => b.id === lastId) ||
            [...bens].sort((a: any, b: any) =>
              String(b.created_at || "").localeCompare(String(a.created_at || "")))[0];
          if (newest) {
            setSelectedBen(newest);
            const c = corridors.find((x) => x.country_code === newest.country);
            if (c) setCountry(c);
            const dm = String(newest.default_delivery_mode || "cash").toLowerCase();
            if (["cash", "bank", "momo"].includes(dm)) setMode(dm);
          }
        }
      }).catch(() => {});
    }, [params.send_amount, params.fee_percent, params.mode, corridors])
  );

  // Suggestions dynamiques par préfixe nom/prénom (insensible casse)
  const benSuggestions = useMemo(() => {
    const q = (benQuery || "").trim().toLowerCase();
    if (!q) return [] as any[];
    return beneficiaries
      .filter((b: any) => {
        const name = String(b.full_name || "").toLowerCase();
        const first = String(b.first_name || "").toLowerCase();
        const last = String(b.last_name || "").toLowerCase();
        const phoneDigits = String(b.phone || "").replace(/\D/g, "");
        const qDigits = q.replace(/\D/g, "");
        return name.includes(q) || first.startsWith(q) || last.startsWith(q)
          || (qDigits.length >= 2 && phoneDigits.includes(qDigits));
      })
      .slice(0, 8);
  }, [benQuery, beneficiaries]);

  // Choisir un bénéficiaire = verrouiller son pays de destination (un
  // bénéficiaire appartient à un pays — même règle que l'accueil).
  const applyBen = (b: any) => {
    setSelectedBen(b);
    setBenQuery("");
    const c = corridors.find((x) => x.country_code === String(b.country || "").toUpperCase());
    if (c) setCountry(c);
  };

  // Vérifier si les données du bénéficiaire correspondent au mode choisi
  const benDataMissing = useMemo(() => {
    if (!selectedBen) return null;
    if (mode === "bank") {
      const hasBank = selectedBen.iban || selectedBen.bank_account;
      if (!hasBank) return t("transferFlow.missingBank");
    }
    if (mode === "momo") {
      const hasMomo = (selectedBen.momo_phone || selectedBen.momo_number) && selectedBen.momo_operator;
      if (!hasMomo) return t("transferFlow.missingMomo");
    }
    if (mode === "cash") {
      if (!selectedBen.phone) return t("transferFlow.missingPhone");
    }
    return null;
  }, [selectedBen, mode]);

  useEffect(() => {
    // Charger corridors + bénéficiaires en parallèle
    Promise.all([api.get("/corridors"), api.get("/beneficiaries")])
      .then(([rc, rb]) => {
        const list: Corridor[] = rc.data?.corridors || [];
        const bens = rb.data || [];
        setCorridors(list);
        setBeneficiaries(bens);
        // Pré-sélection si beneficiary_id passé en param
        if (params.beneficiary_id) {
          const found = bens.find((b: any) => b.id === params.beneficiary_id);
          if (found) {
            setSelectedBen(found);
            const c = list.find((x) => x.country_code === found.country);
            if (c) setCountry(c);
            const dm = String(found.default_delivery_mode || "cash").toLowerCase();
            if (["cash", "bank", "momo"].includes(dm)) setMode(dm);
            return;
          }
        }
      })
      .catch(() => {});
  }, [params.beneficiary_id]);

  // Taux croisé serveur : walletCcy → devise destination (pivot EUR côté backend)
  useEffect(() => {
    if (!country) { setFxRate(null); return; }
    let alive = true;
    setFxRate(null);
    api.get("/transfers/fx-rate", { params: { from_currency: walletCcy, to_currency: country.currency }, __silent: true } as any)
      .then((r) => { if (alive) setFxRate(Number(r.data?.rate) || null); })
      .catch(() => { if (alive) { setFxRate(null); setErr(t("transferFlow.errNoRate")); } });
    return () => { alive = false; };
  }, [country?.country_code, walletCcy]);

  // Taux effectif : serveur en priorité, fallback corridor (wallet EUR uniquement)
  const effRate = fxRate ?? 0;

  // Conversion synchrone — recalcul immédiat à chaque frappe
  const syncFromSend = (v: string, rate = effRate) => {
    const s = parseFloat(String(v).replace(",", ".")) || 0;
    setReceiveAmountStr(s > 0 && rate ? (s * rate).toFixed(amountDecimals(country?.currency)) : "");
  };
  const syncFromReceive = (v: string, rate = effRate) => {
    const r = parseFloat(String(v).replace(",", ".")) || 0;
    setSendAmountStr(r > 0 && rate ? (r / rate).toFixed(amountDecimals(walletCcy)) : "");
  };

  // Quand le pays ou le taux change : reconvertir le montant déjà saisi
  useEffect(() => {
    if (!country || !effRate) return;
    syncFromSend(sendAmountStr);
    // Si le mode courant n'est pas supporté par ce corridor, fallback
    if (!country.delivery_modes.includes(mode)) {
      setMode(country.delivery_modes[0] || "cash");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [country, effRate]);



  const sendAmt = parseFloat(sendAmountStr || "0") || 0;
  const receiveAmt = parseFloat(receiveAmountStr || "0") || 0;
  const feePercent = parseFloat(feeInput.replace(",", ".")) || 0;
  const feeAmount = sendAmt * feePercent / 100;

  const next = () => {
    setErr(null);
    const fail = (message: string) => {
      setErr(message);
      showToast(message, "error");
    };
    if (!country) return fail(t("transferFlow.errSelectCountry"));
    if (!Number.isFinite(effRate) || effRate <= 0) return fail(t("transferFlow.errNoRateShort"));
    if (sendAmt <= 0) return fail(t("transferFlow.errInvalidAmount"));
    const minSend = MIN_SEND_AMOUNTS[walletCcy] ?? 1;
    if (sendAmt < minSend) return fail(t("transferFlow.errMinSend", { min: minSend, ccy: currencyLabel(walletCcy) }));
    if (!selectedBen) return fail(t("transferFlow.errSelectBen"));
    if (String(selectedBen.country || "").toUpperCase() !== country.country_code.toUpperCase()) {
      return fail(t("transferFlow.errBenCountry", { name: selectedBen.full_name, country: country.country_name }));
    }
    // Bornes du corridor (backend /transfers/draft applique le même contrôle
    // pour TOUS les modes — le cash seul était vérifié ici avec 0.5–10 en dur).
    const feeMin = Number(country.fee_percent_min ?? 0.5);
    const feeMax = Number(country.fee_percent_max ?? 10);
    if (feePercent < feeMin || feePercent > feeMax) {
      return fail(t("transferFlow.errFeeRangeBounds", { min: feeMin, max: feeMax }));
    }
    if (!country.delivery_modes.includes(mode)) {
      return fail(t("transferFlow.errModeUnavailable", { mode, country: country.country_name }));
    }
    if (benDataMissing) return fail(benDataMissing);
    const deliveryDetails = mode === "cash"
      ? { city: selectedBen.city, phone: selectedBen.phone }
      : mode === "bank"
      ? { bank_name: selectedBen.bank_name, bank_account: selectedBen.bank_account || selectedBen.iban }
      : { momo_operator: selectedBen.momo_operator, momo_number: selectedBen.momo_phone || selectedBen.momo_number };
    setDraft({
      destination_country: country.country_code,
      destination_country_name: country.country_name,
      destination_currency: country.currency,
      send_amount: sendAmt,
      receive_amount: receiveAmt,
      fx_rate: effRate,
      fx_fixed: country.fx_fixed,
      send_currency: walletCcy,
      delivery_mode: mode,
      beneficiary: selectedBen,
      fee_percent: feePercent,
      purpose,
      source_of_funds: source,
      delivery_details: deliveryDetails,
    });
    router.push("/transfer/recap");
  };

  const filtered = corridors.filter(
    (c) => !search || c.country_name.toLowerCase().includes(search.toLowerCase()) || c.country_code.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <Screen title={t("transferFlow.newTitle")} back hero footer={
      <Button testID="transfer-next-1" title={t("common.continue")} onPress={next} icon="arrow-forward" />
    }>
      <StepIndicator step={1} total={2} />
      <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: spacing.md }}>
        {t("transferFlow.step1Caption")}
      </TText>

      {/* Pays ou destination (maquette boss) — sur une ligne : pays local +
          devise + drapeau de l'expéditeur À GAUCHE, pays du bénéficiaire +
          devise + drapeau À DROITE. Le côté droit ouvre le sélecteur. */}
      <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6 }}>
        {t("transferFlow.countryLabel")}
      </TText>
      <View style={styles.corridorRow}>
        <View style={styles.corridorSide}>
          <TText weight="semiBold" numberOfLines={1}>
            {flagEmoji(user?.country || "")} {countryName(user?.country || "") || "—"}
          </TText>
          <TText variant="label" color={colors.neutrals.textSecondary} numberOfLines={1}>{currencyLabel(walletCcy)}</TText>
        </View>
        <Ionicons name="arrow-forward" size={18} color={colors.neutrals.textTertiary} />
        <TouchableOpacity testID="transfer-country" style={[styles.corridorSide, { alignItems: "flex-end" }]} onPress={() => setShowCountry(true)}>
          <TText weight="semiBold" numberOfLines={1} color={country ? colors.neutrals.textPrimary : colors.neutrals.textTertiary}>
            {country ? `${country.flag || flagEmoji(country.country_code) || ""} ${country.country_name}` : t("transferFlow.select")}
          </TText>
          <TText variant="label" color={colors.neutrals.textSecondary} numberOfLines={1}>
            {country ? country.currency : t("transferFlow.currencyPh")}
          </TText>
        </TouchableOpacity>
      </View>

      {/* === {t("transferFlow.howMuch")} — résumé si déjà saisi à
          l'accueil, sinon saisie bidirectionnelle === */}
      <TText variant="body" weight="extraBold" style={{ marginTop: spacing.md }}>
        {t("transferFlow.howMuch")}
      </TText>
      {amountLocked && sendAmt > 0 ? (
        <View style={styles.amountSummary}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <TText variant="title" weight="extraBold" numberOfLines={1}>
              {sendAmountStr} <TText variant="body" weight="bold" color={colors.neutrals.textSecondary}>{currencyLabel(walletCcy)}</TText>
            </TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 4 }} numberOfLines={1}>
              Le bénéficiaire reçoit ≈ {receiveAmountStr || "—"} {ccy(country?.currency)}
            </TText>
          </View>
          <TouchableOpacity testID="amount-edit" onPress={() => setAmountLocked(false)} style={styles.amountEditBtn} hitSlop={8}>
            <Ionicons name="create-outline" size={14} color={colors.primary.base} />
            <TText variant="label" weight="extraBold" color={colors.primary.base}>{t("common.edit")}</TText>
          </TouchableOpacity>
        </View>
      ) : (
      <View style={styles.amountsRow}>
        <View style={styles.amountBoxHalf}>
          <TText variant="label" color={colors.neutrals.textSecondary} style={{ marginBottom: 4 }}>
            {t("transferFlow.youSend")}
          </TText>
          <View style={styles.amountInner}>
            <Input
              testID="transfer-send"
              value={sendAmountStr}
              onChangeText={(v) => { setEditing("send"); setSendAmountStr(v); syncFromSend(v); }}
              keyboardType="decimal-pad"
              style={{ marginBottom: 0 } as any}
            />
            <View style={styles.currencyChip}>
              <TText variant="caption" weight="extraBold">{currencyLabel(walletCcy)}</TText>
            </View>
          </View>
        </View>

        <View style={styles.amountBoxHalf}>
          <TText variant="label" color={colors.neutrals.textSecondary} style={{ marginBottom: 4 }}>
            Le bénéficiaire reçoit
          </TText>
          <View style={styles.amountInner}>
            <View
              testID="transfer-receive"
              style={[styles.receiveDisplay, { marginBottom: 0 }]}
            >
              <TText variant="body" weight="semiBold">{receiveAmountStr || "—"}</TText>
            </View>
            <View style={styles.currencyChip}>
              <TText variant="caption" weight="extraBold">{ccy(country?.currency) || "—"}</TText>
            </View>
          </View>
        </View>
      </View>
      )}
      <View style={styles.fxBox}>
        <Ionicons name="swap-horizontal" size={14} color={colors.primary.base} />
        <TText variant="caption" weight="semiBold" color={colors.primary.base} style={{ marginLeft: 6 }}>
          {country
            ? effRate
              ? fmtRateStrongToWeak(effRate, walletCcy, country.currency) +
                ` ${country.fx_fixed ? t("transferFlow.fixedParity") : t("transferFlow.variableRate")}`
              : t("transferFlow.rateLoading")
            : t("transferFlow.rateSelectCountry")}
        </TText>
      </View>

      {/* === Mode de remise — chips horizontaux === */}
      <TText variant="body" weight="extraBold" style={{ marginTop: spacing.lg }}>
        {t("transferFlow.deliveryQuestion")}
      </TText>
      <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
        {/* Les modes indisponibles pour le pays (ex. pas d'opérateur
            mobile money) sont MASQUÉS, pas seulement désactivés. */}
        {DELIVERY_MODES().filter((m) => !country || country.delivery_modes.includes(m.key)).map((m) => {
          const active = mode === m.key;
          return (
            <TouchableOpacity
              key={m.key}
              testID={`transfer-mode-${m.key}`}
              style={[
                styles.modeChip,
                active && { backgroundColor: colors.primary.base, borderColor: colors.primary.base },
              ]}
              onPress={() => setMode(m.key)}
            >
              <Ionicons name={m.icon} size={16} color={active ? "white" : colors.primary.base} />
              <TText
                variant="label"
                weight="bold"
                color={active ? "white" : colors.neutrals.textPrimary}
                numberOfLines={2}
                style={{ marginLeft: 4, flexShrink: 1, fontSize: 10.5, textAlign: "center" }}
              >
                {t("delivery." + m.key)}
              </TText>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Bandeau bloquant (maquette) — affiché DÈS que le mode choisi ne
          peut pas être utilisé pour ce bénéficiaire, sous les chips de mode. */}
      {selectedBen && benDataMissing ? (
        <View style={styles.modeBlockedBanner}>
          <View style={styles.modeBlockedIcon}>
            <Ionicons name="alert" size={18} color="white" />
          </View>
          <View style={{ flex: 1, marginLeft: 10 }}>
            <TText variant="label" weight="extraBold" color={colors.status.error}>
              {modeLabel(mode)} {t("transferFlow.unavailable")}
            </TText>
            <TText variant="label" color={colors.status.error} style={{ marginTop: 2 }}>
              {benDataMissing}
            </TText>
            <TouchableOpacity
              testID="ben-update-info"
              style={styles.modeBlockedBtn}
              onPress={() => router.push({ pathname: "/beneficiaries/add", params: { edit_id: selectedBen.id } } as any)}
            >
              <Ionicons name="create-outline" size={13} color={colors.status.error} />
              <TText variant="label" weight="extraBold" color={colors.status.error} style={{ marginLeft: 4 }}>
                {t("transferFlow.updateInfo")}
              </TText>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {/* === Frais du transfert — remise en espèces uniquement (enchère à la baisse) === */}
      {mode === "cash" ? (
        <View style={styles.feeSection}>
          <View style={{ flex: 1 }}>
            <TText variant="body" weight="extraBold">{t("transferFlow.transferFees")}</TText>
            <TText variant="label" color={colors.neutrals.textSecondary} style={{ marginTop: 3 }}>{t("transferFlow.feeHint")}</TText>
          </View>
          <View style={styles.feeInputRow}>
            <View style={styles.feeControl}>
              <TextInput
                testID="fee-custom"
                value={feeInput}
                onChangeText={(value) => setFeeInput(value.replace(/[^0-9.,]/g, ""))}
                keyboardType="decimal-pad"
                style={[styles.feeTextInput, { color: colors.neutrals.textPrimary }]}
                placeholder="1"
                placeholderTextColor={colors.neutrals.textTertiary}
              />
              <View style={styles.percentBox}>
                <TText variant="body" weight="extraBold" color={colors.primary.base}>%</TText>
              </View>
            </View>
          </View>
          <View style={styles.feePreview}>
            <TText variant="caption" color={colors.neutrals.textSecondary}>{t("transferFlow.estimatedFees")}</TText>
            <TText variant="body" weight="extraBold" color={colors.primary.base}>{feeAmount.toFixed(2)} {currencyLabel(walletCcy)}</TText>
          </View>
        </View>
      ) : null}

      {/* === Bénéficiaire — recherche dynamique === */}
      <TText variant="body" weight="extraBold" style={{ marginTop: spacing.lg }}>
        {t("transferFlow.whoReceive")}
      </TText>
      {selectedBen ? (
        <View style={styles.selectedBenRow}>
          <View style={styles.benAvatar}>
            <TText weight="extraBold" color="white">{(selectedBen.full_name || "?").charAt(0).toUpperCase()}</TText>
          </View>
          <View style={{ flex: 1, marginLeft: 10 }}>
            <TText variant="body" weight="extraBold">{selectedBen.full_name}</TText>
            <TText variant="caption" color={colors.neutrals.textSecondary}>
              {selectedBen.phone || selectedBen.city || countryName(selectedBen.country)}
            </TText>
          </View>
          <TouchableOpacity testID="ben-clear" onPress={() => { setSelectedBen(null); setBenQuery(""); }} style={styles.clearBtn}>
            <Ionicons name="close" size={16} color={colors.neutrals.textSecondary} />
          </TouchableOpacity>
        </View>
      ) : (
        <View style={{ marginTop: 8 }}>
          <Input
            testID="ben-search-input"
            value={benQuery}
            onChangeText={setBenQuery}
            placeholder={t("transferFlow.benSearchPh")}
            icon="search-outline"
            style={{ marginBottom: 0 } as any}
          />
          {benQuery.trim().length > 0 ? (
            <View style={styles.suggestBox}>
              {benSuggestions.length === 0 ? (
                <View style={{ padding: spacing.md }}>
                  <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: 8 }}>
                    {t("transferFlow.noBenFound", { q: benQuery })}
                  </TText>
                  <TouchableOpacity
                    testID="ben-create-new"
                    style={styles.createBenBtn}
                    onPress={() => router.push({ pathname: "/beneficiaries/add" } as any)}
                  >
                    <Ionicons name="person-add" size={16} color="white" />
                    <TText variant="label" weight="extraBold" color="white" style={{ marginLeft: 6 }}>
                      {t("transferFlow.createBen")}
                    </TText>
                  </TouchableOpacity>
                </View>
              ) : (
                benSuggestions.map((b: any, idx: number) => (
                  <TouchableOpacity
                    key={b.id}
                    testID={`ben-suggest-${b.id}`}
                    onPress={() => applyBen(b)}
                    style={[styles.suggestRow, idx < benSuggestions.length - 1 && styles.suggestRowSep]}
                  >
                    <View style={styles.benAvatarSm}>
                      <TText variant="caption" weight="extraBold" color="white">{(b.full_name || "?").charAt(0).toUpperCase()}</TText>
                    </View>
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <TText variant="body" weight="semiBold">{b.full_name}</TText>
                      <TText variant="label" color={colors.neutrals.textSecondary}>
                        {b.phone || `${countryName(b.country)}${b.city ? ` · ${b.city}` : ""}`}{b.default_delivery_mode ? ` · ${modeLabel(b.default_delivery_mode)}` : ""}
                      </TText>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={colors.neutrals.textTertiary} />
                  </TouchableOpacity>
                ))
              )}
            </View>
          ) : (
            <TouchableOpacity testID="ben-pick-list" style={styles.linkRow} onPress={() => {
              const cc = country?.country_code ? `?country=${country.country_code}` : "";
              requestBeneficiary().then((b) => { if (b) applyBen(b); });
              router.push(`/beneficiaries/pick${cc}` as any);
            }}>
              <Ionicons name="people-outline" size={16} color={colors.primary.base} />
              <TText variant="caption" weight="extraBold" color={colors.primary.base} style={{ marginLeft: 6 }}>
                {t("transferFlow.seeAllBen", { count: beneficiaries.length })}
              </TText>
            </TouchableOpacity>
          )}
        </View>
      )}


      <View style={styles.complianceRow}>
        <View style={{ flex: 1 }}>
          <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6 }}>{t("transferFlow.purposeLabel")}</TText>
          <TouchableOpacity testID="purpose-dropdown" style={styles.compactDropdown} onPress={() => setShowPurpose(true)}>
            <TText variant="caption" weight="semiBold" numberOfLines={1} style={{ flex: 1 }}>{t("transferFlow." + (PURPOSE_KEYS[purpose] ?? "purposeOther"))}</TText>
            <Ionicons name="chevron-down" size={16} color={colors.neutrals.textSecondary} />
          </TouchableOpacity>
        </View>
        <View style={{ flex: 1 }}>
          <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6 }}>{t("transferFlow.sourceLabel")}</TText>
          <TouchableOpacity testID="source-dropdown" style={styles.compactDropdown} onPress={() => setShowSource(true)}>
            <TText variant="caption" weight="semiBold" numberOfLines={1} style={{ flex: 1 }}>{t("transferFlow." + (SOURCE_KEYS[source] ?? "sourceOther"))}</TText>
            <Ionicons name="chevron-down" size={16} color={colors.neutrals.textSecondary} />
          </TouchableOpacity>
        </View>
      </View>

      {err ? (
        <View style={{ flexDirection: "row", alignItems: "flex-start", backgroundColor: colors.overlays.errorSoft, borderWidth: 1, borderColor: colors.status.error + "55", borderRadius: radii.lg, padding: 10, marginTop: 8 }}>
          <Ionicons name="alert-circle" size={16} color={colors.status.error} />
          <TText variant="caption" color={colors.status.error} style={{ flex: 1, marginLeft: 6 }}>{err}</TText>
        </View>
      ) : null}


      <Modal visible={showPurpose} transparent animationType="slide" onRequestClose={() => setShowPurpose(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowPurpose(false)}>
          <TouchableOpacity activeOpacity={1} style={styles.choiceSheet}>
            <TText variant="subtitle" weight="extraBold" style={{ marginBottom: 12 }}>{t("transferFlow.purposeLabel")}</TText>
            {PURPOSES.map((item) => (
              <TouchableOpacity key={item} style={styles.choiceRow} onPress={() => { setPurpose(item); setShowPurpose(false); }}>
                <TText weight={purpose === item ? "extraBold" : "semiBold"} style={{ flex: 1 }}>{t("transferFlow." + (PURPOSE_KEYS[item] ?? "purposeOther"))}</TText>
                {purpose === item ? <Ionicons name="checkmark-circle" size={20} color={colors.primary.base} /> : null}
              </TouchableOpacity>
            ))}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      <Modal visible={showSource} transparent animationType="slide" onRequestClose={() => setShowSource(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowSource(false)}>
          <TouchableOpacity activeOpacity={1} style={styles.choiceSheet}>
            <TText variant="subtitle" weight="extraBold" style={{ marginBottom: 12 }}>{t("transferFlow.sourceLabel")}</TText>
            {SOURCES.map((item) => (
              <TouchableOpacity key={item} style={styles.choiceRow} onPress={() => { setSource(item); setShowSource(false); }}>
                <TText weight={source === item ? "extraBold" : "semiBold"} style={{ flex: 1 }}>{t("transferFlow." + (SOURCE_KEYS[item] ?? "sourceOther"))}</TText>
                {source === item ? <Ionicons name="checkmark-circle" size={20} color={colors.primary.base} /> : null}
              </TouchableOpacity>
            ))}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Country picker modal */}
      <Modal visible={showCountry} transparent animationType="slide" onRequestClose={() => setShowCountry(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowCountry(false)}>
          <TouchableOpacity activeOpacity={1} style={[styles.modalSheetTall, { paddingBottom: spacing.lg + insets.bottom }]}>
            <TText variant="subtitle" weight="bold">{t("transferFlow.destCountry")}</TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: 12 }}>
              {t("transferFlow.countriesAvailable", { count: corridors.length })}
            </TText>
            <Input testID="country-search" value={search} onChangeText={setSearch} placeholder={t("transferFlow.searchPh")} icon="search-outline" />
            <FlatList
              data={filtered}
              keyExtractor={(i) => i.country_code}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => (
                <TouchableOpacity testID={`country-${item.country_code}`} style={styles.modalRow} onPress={() => {
                  // Changer de pays désélectionne un bénéficiaire qui
                  // n'y appartient pas — un bénéficiaire est lié à un pays.
                  if (selectedBen && String(selectedBen.country || "").toUpperCase() !== item.country_code.toUpperCase()) {
                    showToast(t("transferFlow.benNotInCountry", { name: selectedBen.full_name, country: item.country_name }), "info");
                    setSelectedBen(null);
                  }
                  setCountry(item); setShowCountry(false); setSearch("");
                }}>
                  {/* v2 — fallback flagEmoji + fontSize 22 + style emoji-friendly pour garantir l'affichage sur toutes les plateformes */}
                  <TText style={{ fontSize: 22, marginRight: 10 }}>{item.flag || flagEmoji(item.country_code)}</TText>
                  <View style={{ flex: 1 }}>
                    <TText weight="semiBold">{item.country_name}</TText>
                    <TText variant="caption" color={colors.neutrals.textSecondary}>{item.capital || "—"} • {currencyLabel(item.currency)}</TText>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.neutrals.textTertiary} />
                </TouchableOpacity>
              )}
            />
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

    </Screen>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
  selector: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    backgroundColor: c.neutrals.background,
    borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border,
    paddingHorizontal: spacing.lg, height: 52,
  },
  corridorRow: {
    flexDirection: "row", alignItems: "center", gap: 10,
    backgroundColor: c.neutrals.background,
    borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border,
    paddingHorizontal: spacing.lg, paddingVertical: 12,
  },
  corridorSide: { flex: 1, minWidth: 0 },
  amountsRow: { flexDirection: "row", gap: 10, marginTop: 8 },
  amountSummary: {
    flexDirection: "row", alignItems: "center", gap: 10, marginTop: 8,
    backgroundColor: c.overlays.primarySoft, borderWidth: 1, borderColor: c.primary.base + "33",
    borderRadius: radii.xl, paddingHorizontal: spacing.md, paddingVertical: 12,
  },
  amountEditBtn: { flexDirection: "row", alignItems: "center", gap: 3, alignSelf: "flex-start" },
  amountBoxHalf: { flex: 1 },
  amountInner: { flexDirection: "row", alignItems: "center", gap: 6 },
  receiveDisplay: {
    flex: 1,
    height: 56,
    borderWidth: 1, borderColor: c.neutrals.border, borderRadius: radii.xl,
    backgroundColor: c.neutrals.surface,
    paddingHorizontal: spacing.lg,
    flexDirection: "row", alignItems: "center",
  },
  currencyChip: {
    backgroundColor: c.overlays.primarySoft, paddingHorizontal: 10, paddingVertical: 6,
    borderRadius: radii.full, marginBottom: 12,
  },
  fxBox: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: c.overlays.primarySoft, padding: 10,
    borderRadius: radii.lg, marginTop: 4,
  },
  feeSection: { marginTop: spacing.md, backgroundColor: c.neutrals.surface, borderWidth: 1, borderColor: c.neutrals.border, borderRadius: radii.xl, padding: spacing.md },
  feeInputRow: { marginTop: 10 },
  feeControl: { height: 50, flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: c.neutrals.border, borderRadius: radii.lg, backgroundColor: c.neutrals.background, paddingRight: 6, overflow: "hidden" },
  feeTextInput: { flex: 1, minWidth: 0, height: "100%", paddingHorizontal: 14, fontSize: 17, fontWeight: "700" },
  percentBox: { width: 42, height: 38, borderRadius: radii.md, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: c.primary.base + "33", backgroundColor: c.overlays.primarySoft },
  feePreview: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: c.overlays.primarySoft, borderRadius: radii.lg, padding: 10, marginTop: 8 },
  complianceRow: { flexDirection: "row", gap: 10, marginTop: spacing.lg },
  compactDropdown: { height: 48, flexDirection: "row", alignItems: "center", backgroundColor: c.neutrals.surface, borderWidth: 1, borderColor: c.neutrals.border, borderRadius: radii.lg, paddingHorizontal: 10 },
  choiceSheet: { backgroundColor: c.neutrals.surface, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg, maxHeight: "80%" },
  choiceRow: { flexDirection: "row", alignItems: "center", paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: c.neutrals.border },
  modeChip: {
    flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center",
    paddingVertical: 10, paddingHorizontal: 4, borderRadius: radii.lg,
    backgroundColor: c.neutrals.surface, borderWidth: 1.5, borderColor: c.neutrals.border,
    minHeight: 44,
  },

  svcCard: {
    flex: 1,
    backgroundColor: c.neutrals.surface,
    paddingVertical: 12, paddingHorizontal: 8,
    borderRadius: radii.lg, borderWidth: 1.5, borderColor: c.neutrals.border,
    alignItems: "center", justifyContent: "flex-start",
    minHeight: 120,
  },
  svcCardActiveGreen: { borderColor: c.accent.base, backgroundColor: c.accent.base + "12" },
  svcCardActiveOrange: { borderColor: c.status.pending, backgroundColor: c.status.pending + "12" },
  svcIcon: { width: 40, height: 40, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
  tagPill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: radii.full },

  selectedBenRow: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: c.overlays.primarySoft, borderRadius: radii.xl,
    borderWidth: 1.5, borderColor: c.primary.base, padding: 10, marginTop: 8,
  },
  benAvatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: c.primary.base, alignItems: "center", justifyContent: "center" },
  benAvatarSm: { width: 32, height: 32, borderRadius: 16, backgroundColor: c.primary.base, alignItems: "center", justifyContent: "center" },
  clearBtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: c.neutrals.surface, alignItems: "center", justifyContent: "center" },
  suggestBox: { backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, marginTop: 6, overflow: "hidden" },
  suggestRow: { flexDirection: "row", alignItems: "center", padding: 10 },
  suggestRowSep: { borderBottomWidth: 1, borderBottomColor: c.neutrals.border },
  createBenBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", backgroundColor: c.primary.base, paddingVertical: 10, borderRadius: radii.full, alignSelf: "flex-start", paddingHorizontal: 14 },
  linkRow: { flexDirection: "row", alignItems: "center", marginTop: 8, marginLeft: 4 },

  // Bandeau bloquant rouge (maquette) — mode inutilisable pour le bénéficiaire
  modeBlockedBanner: { flexDirection: "row", alignItems: "flex-start", backgroundColor: c.overlays.errorSoft, borderWidth: 1, borderColor: c.status.error + "55", borderRadius: radii.lg, padding: 12, marginTop: 10 },
  modeBlockedIcon: { width: 28, height: 28, borderRadius: 14, backgroundColor: c.status.error, alignItems: "center", justifyContent: "center" },
  modeBlockedBtn: { flexDirection: "row", alignItems: "center", backgroundColor: c.neutrals.surface, borderWidth: 1, borderColor: c.status.error + "55", borderRadius: radii.full, alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 5, marginTop: 6 },

  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  modalSheet: { backgroundColor: c.neutrals.surface, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg, maxHeight: "70%" },
  modalSheetTall: { backgroundColor: c.neutrals.surface, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg, maxHeight: "85%", height: "85%" },
  modalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.neutrals.border },
});
