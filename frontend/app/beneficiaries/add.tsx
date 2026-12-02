import { useSafeAreaInsets } from "react-native-safe-area-context";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { showToast } from "../../src/toastBus";
import { validatePhone, normalizePhone } from "../../src/phoneValidation";
import { useLocale } from "../../src/i18n";
import { View, StyleSheet, TouchableOpacity, FlatList, Modal, ScrollView } from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { goBack } from "../../src/utils/goBack";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { PhoneFieldSplit } from "../../src/components/PhoneFieldSplit";
import { api, apiError } from "../../src/api";
import { CountryFlag } from "../../src/components/CountryFlag";
import { colors, spacing, radii } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
import { useToast } from "../../src/components/Toast";
import AsyncStorage from "@react-native-async-storage/async-storage";
// v6.4 — Bénéficiaire enrichi : Country/City autocomplete (pas de texte libre),
// IBAN/RIB pour Bank, Opérateur+Téléphone pour MoMo, boutons Relation compacts.
const RELATIONS = ["Famille", "Ami", "Conjoint", "Enfant", "Parent", "Collègue", "Autre"];
const MOMO_OPERATORS = [
  { key: "wave", label: "Wave" },
  { key: "orange_money", label: "Orange Money" },
  { key: "mtn_momo", label: "MTN MoMo" },
  { key: "moov_money", label: "Moov Money" },
  { key: "free_money", label: "Free Money" },
  { key: "airtel_money", label: "Airtel Money" },
  { key: "tigo_pesa", label: "Tigo Pesa" },
  { key: "m_pesa", label: "M-Pesa" },
];
const DELIVERY_MODES = [
  { key: "cash", label: "Espèces", icon: "cash-outline" as const },
  { key: "bank", label: "Virement bancaire", icon: "business-outline" as const },
  { key: "momo", label: "Portefeuille mobile", icon: "phone-portrait-outline" as const },
];

type Corridor = {
  country_code: string;
  country_name: string;
  flag: string;
  capital?: string;
  cities?: string[];
  delivery_modes: string[];
};

export default function AddBeneficiary() {
  const insets = useSafeAreaInsets();
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const { toast } = useToast();
  const router = useRouter();
  const params = useLocalSearchParams<{ edit_id?: string; return_to?: string; sbtag?: string }>();
  const editId = params.edit_id || null;
  const [editLoaded, setEditLoaded] = useState(false);
  const [corridors, setCorridors] = useState<Corridor[]>([]);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState<Corridor | null>(null);
  const [city, setCity] = useState<string>("");
  const [address, setAddress] = useState("");
  const [poBox, setPoBox] = useState("");
  const [accountHolder, setAccountHolder] = useState("");
  const [idType, setIdType] = useState("Carte nationale d'identité");
  const [idNumber, setIdNumber] = useState("");
  const [relation, setRelation] = useState("Famille");
  const [defaultMode, setDefaultMode] = useState<"cash" | "bank" | "momo">("cash");
  // Bank fields
  const [bankName, setBankName] = useState("");
  const [iban, setIban] = useState("");
  const [bicSwift, setBicSwift] = useState("");
  // Mobile money fields
  const [momoOperator, setMomoOperator] = useState<string>("");
  const [momoPhone, setMomoPhone] = useState("");
  // Modals
  const [showCountry, setShowCountry] = useState(false);
  const [showCity, setShowCity] = useState(false);
  const [showOperator, setShowOperator] = useState(false);
  const [searchCountry, setSearchCountry] = useState("");
  const [searchCity, setSearchCity] = useState("");
  const [busy, setBusy] = useState(false);
  // Auto-détection par email (boss) : dès qu'un email valide est saisi, on
  // vérifie si un compte SENDBID existe → « on a trouvé cette personne ».
  const [emailMatch, setEmailMatch] = useState<any | null>(null);
  const [emailMatchDismissed, setEmailMatchDismissed] = useState(false);
  const [emailChecking, setEmailChecking] = useState(false);
  // auto-submit après scan SBTag (mode transfert) — déclenché une seule fois
  // quand prénom+nom+pays+téléphone+ville sont tous remplis par le pré-fill.
  const autoSubmit = useRef(false);

  useEffect(() => {
    api.get("/corridors").then((r) => {
      const list: Corridor[] = r.data?.corridors || [];
      setCorridors(list);
    }).catch(() => {});
  }, []);

  // Pré-remplissage via SBTag : le tag scanné (client SENDBID existant)
  // résout nom, téléphone, pays et ville → création rapide du bénéficiaire.
  useEffect(() => {
    if (!params.sbtag || editId) return;
    api.get(`/users/by-tag/${params.sbtag}`, { __silent: true } as any)
      .then((r) => {
        const u = r.data || {};
        const parts = String(u.full_name || "").trim().split(/\s+/);
        setFirstName(parts[0] || "");
        setLastName(parts.slice(1).join(" ") || "");
        if (u.email) setEmail(u.email);
        if (u.address) setAddress(u.address);
        const c = corridors.find((x) => x.country_code === u.country);
        if (c) setCountry(c);
        if (u.phone) {
          // Le numéro SBTag est international (+237…). On retire l'indicatif
          // du pays — le champ le préfixe déjà, sinon il s'affichait doublé.
          const digits = String(u.phone).replace(/\D/g, "");
          const dial = String((c as any)?.dial_code || (c as any)?.phone_prefix || "").replace(/\D/g, "");
          const national = dial && digits.startsWith(dial) ? digits.slice(dial.length) : String(u.phone).replace(/^\+/, "");
          setPhone(national);
          setMomoPhone(national); // même numéro pré-rempli pour le mode MoMo
        }
        if (u.city) setCity(u.city);
        showToast(`${u.full_name || "Utilisateur"} identifié via son SBTag`, "success");
        // auto=1 (scan depuis le flow de transfert) : si tous les champs requis
        // sont remplis, on enregistre le bénéficiaire sans attendre — sinon le
        // formulaire reste pré-rempli pour compléter manuellement (ex. ville).
        if ((params as any).auto === "1") {
          autoSubmit.current = true;
        }
      })
      .catch((e: any) => showToast(apiError(e), "error"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.sbtag, corridors, editId]);

  // Mode édition : pré-remplir le formulaire avec les infos connues du
  // bénéficiaire (venant de "Mettre à jour les informations").
  useEffect(() => {
    if (!editId || editLoaded) return;
    api.get(`/beneficiaries/${editId}`, { __silent: true } as any)
      .then((r) => {
        const b = r.data || {};
        setFirstName(b.first_name || String(b.full_name || "").split(" ")[0] || "");
        setLastName(b.last_name || String(b.full_name || "").split(" ").slice(1).join(" ") || "");
        setEmail(b.email || "");
        setPhone(b.phone || "");
        setAddress(b.address || "");
        setPoBox(b.po_box || b.postal_code || "");
        setAccountHolder(b.account_holder || "");
        setIdType(b.id_type || "Carte nationale d'identité");
        setIdNumber(b.id_number || "");
        setRelation(b.relation || "Famille");
        const dm = String(b.default_delivery_mode || "cash").toLowerCase();
        if (["cash", "bank", "momo"].includes(dm)) setDefaultMode(dm as any);
        setBankName(b.bank_name || "");
        setIban(b.iban || "");
        setBicSwift(b.bic_swift || "");
        setMomoOperator(b.momo_operator || "");
        setMomoPhone(b.momo_phone || "");
        const c = corridors.find((x) => x.country_code === b.country);
        if (c) setCountry(c);
        if (b.city) setCity(b.city);
        setEditLoaded(true);
      })
      .catch(() => { showToast("Impossible de charger le bénéficiaire", "error"); setEditLoaded(true); });
  }, [editId, corridors, editLoaded]);

  // Vérification email → si un compte existe, proposition de confirmation.
  useEffect(() => {
    const em = email.trim().toLowerCase();
    if (editId || emailMatchDismissed || !/^\S+@\S+\.\S+$/.test(em)) { setEmailMatch(null); return; }
    let alive = true;
    setEmailChecking(true);
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.get(`/users/by-email/${encodeURIComponent(em)}`, { __silent: true } as any);
        if (!alive) return;
        // Ne pas proposer si le formulaire est déjà rempli avec exactement ces infos
        setEmailMatch(data || null);
      } catch {
        if (alive) setEmailMatch(null);
      } finally {
        if (alive) setEmailChecking(false);
      }
    }, 600);
    return () => { alive = false; clearTimeout(timer); setEmailChecking(false); };
  }, [email, editId, emailMatchDismissed]);

  // Confirmation « c'est bien cette personne » → on remplit tout d'un coup.
  const confirmEmailMatch = () => {
    if (!emailMatch) return;
    const parts = String(emailMatch.full_name || "").trim().split(/\s+/);
    if (parts[0]) setFirstName(parts[0]);
    if (parts.length > 1) setLastName(parts.slice(1).join(" "));
    if (emailMatch.phone) {
      const digits = String(emailMatch.phone).replace(/\D/g, "");
      const c = corridors.find((x) => x.country_code === emailMatch.country);
      const dial = String((c as any)?.dial_code || "").replace(/\D/g, "");
      const national = dial && digits.startsWith(dial) ? digits.slice(dial.length) : String(emailMatch.phone).replace(/^\+/, "");
      setPhone(national);
      setMomoPhone(national);
    }
    const ctry = corridors.find((x) => x.country_code === emailMatch.country);
    if (ctry) setCountry(ctry);
    if (emailMatch.city) setCity(emailMatch.city);
    setEmailMatch(null);
    showToast(`${emailMatch.full_name || "Utilisateur"} confirmé — informations remplies automatiquement`, "success");
  };

  const cityOptions: string[] = useMemo(() => {
    if (!country) return [];
    const list = country.cities || [];
    return country.capital && !list.includes(country.capital) ? [country.capital, ...list] : list;
  }, [country]);

  const filteredCountries = corridors.filter((c) =>
    !searchCountry || c.country_name.toLowerCase().includes(searchCountry.toLowerCase()) || c.country_code.toLowerCase().includes(searchCountry.toLowerCase())
  );
  const filteredCities = cityOptions.filter((c) => !searchCity || c.toLowerCase().includes(searchCity.toLowerCase()));

  // When country changes, reset city if not in new country, and adjust default mode if not supported
  useEffect(() => {
    if (!country) return;
    if (city && !cityOptions.includes(city)) setCity("");
    if (!country.delivery_modes.includes(defaultMode)) {
      setDefaultMode((country.delivery_modes[0] as any) || "cash");
    }
  }, [country]);

  const submit = async () => {
    if (!firstName || !lastName || !country || !phone) {
      showToast("Champs requis — Prénom, nom, pays et téléphone sont obligatoires.", "error");
      return;
    }
    if (!city) {
      showToast("Ville requise — Sélectionnez la ville du bénéficiaire.", "error");
      return;
    }
    if (defaultMode === "bank" && (!iban || !bankName)) {
      showToast("Coordonnées bancaires — IBAN et nom de la banque sont requis pour un virement bancaire.", "error");
      return;
    }
    if (defaultMode === "momo" && (!momoOperator || !momoPhone)) {
      showToast("Mobile Money — Opérateur et numéro de téléphone sont requis.", "error");
      return;
    }
    // Validation stricte du numéro : format + longueur par pays de
    // destination — on ne fait pas confiance à la saisie libre.
    const phoneErr = validatePhone(phone, country.country_code);
    if (phoneErr) {
      showToast(`Téléphone invalide — ${phoneErr}`, "error");
      return;
    }
    if (defaultMode === "momo") {
      const momoErr = validatePhone(momoPhone, country.country_code);
      if (momoErr) {
        showToast(`Numéro mobile money invalide — ${momoErr}`, "error");
        return;
      }
    }
    setBusy(true);
    try {
      const body = {
        full_name: `${firstName} ${lastName}`.trim(),
        first_name: firstName,
        last_name: lastName,
        email: email || undefined,
        phone,
        country: country.country_code,
        city,
        address,
        po_box: poBox,
        postal_code: poBox,
        relation,
        default_delivery_mode: defaultMode,
        bank_name: defaultMode === "bank" ? bankName : undefined,
        iban: defaultMode === "bank" ? iban : undefined,
        bic_swift: defaultMode === "bank" ? bicSwift : undefined,
        account_holder: defaultMode === "bank" ? accountHolder : undefined,
        id_type: defaultMode === "cash" ? idType : undefined,
        id_number: defaultMode === "cash" ? idNumber : undefined,
        momo_operator: defaultMode === "momo" ? momoOperator : undefined,
        momo_phone: defaultMode === "momo" ? momoPhone : undefined,
      };
      if (editId) {
        await api.put(`/beneficiaries/${editId}`, body, { __silent: true } as any);
        await AsyncStorage.setItem("last_ben_id", String(editId));
      } else {
        const r = await api.post("/beneficiaries", body, { __silent: true } as any);
        // L'endpoint renvoie la fiche existante (already_exists) si le
        // téléphone est déjà enregistré → on garde SON id pour que le
        // transfert sélectionne le bon bénéficiaire, pas un doublon.
        if (r?.data?.id) await AsyncStorage.setItem("last_ben_id", String(r.data.id));
        if (r?.data?.already_exists) {
          toast(`« ${firstName} ${lastName} » est déjà dans vos bénéficiaires — sélectionné à la place du doublon.`, "info");
          if (params.return_to || (params as any).auto === "1") goBack(router); else router.replace("/beneficiaries" as any);
          return;
        }
      }
      toast(editId ? `Bénéficiaire « ${firstName} ${lastName} » mis à jour.` : `Bénéficiaire « ${firstName} ${lastName} » créé.`, "success");
      // Depuis la liste ou l'accueil → retour direct à la liste (jamais le
      // formulaire vide). Depuis le flow transfert/scan → back vers l'écran appelant.
      if (params.return_to || (params as any).auto === "1" || editId) goBack(router); else router.replace("/beneficiaries" as any);
    } catch (e: any) {
      toast(apiError(e), "error");
    } finally { setBusy(false); }
  };

  // Auto-enregistrement post-scan : dès que le pré-remplissage SBTag couvre
  // tous les champs requis, on soumet tout seul et on revient à l'écran
  // précédent (le flow de transfert). S'il manque la ville, le formulaire
  // reste ouvert pré-rempli — le flag reste armé pour partir dès qu'elle
  // est choisie.
  useEffect(() => {
    if (!autoSubmit.current || busy || editId) return;
    if (firstName && lastName && phone && country && city) {
      autoSubmit.current = false;
      submit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstName, lastName, phone, country, city, busy]);

  const operatorLabel = MOMO_OPERATORS.find((o) => o.key === momoOperator)?.label || "Sélectionner un opérateur";

  return (
    <Screen title={editId ? "Modifier le bénéficiaire" : "Nouveau bénéficiaire"} back hero>
      <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: spacing.md }}>
        Renseignez les informations du bénéficiaire. Pays et ville sont en sélection guidée.
      </TText>


      {/* Identité */}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}><Input testID="ben-first" label="Prénom *" value={firstName} onChangeText={setFirstName} icon="person-outline" placeholder="Aminata" /></View>
        <View style={{ flex: 1 }}><Input testID="ben-last" label="Nom *" value={lastName} onChangeText={setLastName} icon="person-outline" placeholder="Diallo" /></View>
      </View>
      <Input testID="ben-email" label="Email" value={email} onChangeText={(v) => { setEmail(v); setEmailMatchDismissed(false); }} icon="mail-outline" keyboardType="email-address" autoCapitalize="none" placeholder="aminata@exemple.com" />
      {emailChecking ? (
        <TText variant="label" color={colors.neutrals.textTertiary} style={{ marginBottom: 6 }}>Vérification du compte…</TText>
      ) : null}
      {emailMatch ? (
        <View style={{ backgroundColor: colors.overlays.successSoft, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.status.success + "66", padding: 12, marginBottom: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Ionicons name="person-circle-outline" size={22} color={colors.status.success} />
            <View style={{ flex: 1, marginLeft: 8 }}>
              <TText variant="caption" weight="extraBold" color={colors.status.success}>Nous avons trouvé cette personne sur SENDBID</TText>
              <TText variant="body" weight="semiBold" style={{ marginTop: 2 }}>{emailMatch.full_name}</TText>
              <TText variant="label" color={colors.neutrals.textSecondary}>{emailMatch.phone}{emailMatch.city ? ` • ${emailMatch.city}` : ""}</TText>
            </View>
          </View>
          <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 6 }}>Est-ce bien cette personne ?</TText>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 8, justifyContent: "center" }}>
            <Button testID="ben-emailmatch-yes" title="Oui, c'est elle" icon="checkmark" onPress={confirmEmailMatch} />
            <Button testID="ben-emailmatch-no" title="Non" variant="outline" onPress={() => { setEmailMatch(null); setEmailMatchDismissed(true); }} />
          </View>
        </View>
      ) : null}
      <PhoneFieldSplit
        testID="ben-phone"
        label="Numéro de téléphone *"
        value={phone}
        onChange={setPhone}
        countryHint={country?.country_code}
        placeholder="77 123 45 67"
        onCountryAutoFilled={(code) => {
          const selected = corridors.find((item) => item.country_code === code);
          if (selected) setCountry(selected);
        }}
      />

      <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6 }}>Pays *</TText>
      <TouchableOpacity testID="ben-country-pick" style={styles.selector} onPress={() => setShowCountry(true)}>
        {country ? (
          <View style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
            <CountryFlag code={country.country_code} size={20} />
            <TText variant="body" weight="semiBold" style={{ marginLeft: 8 }}>{country.country_name}</TText>
          </View>
        ) : (
          <TText variant="body" color={colors.neutrals.textTertiary}>Sélectionner un pays</TText>
        )}
        <Ionicons name="chevron-down" size={18} color={colors.neutrals.textSecondary} />
      </TouchableOpacity>

      <View style={[styles.twoColumns, { marginTop: spacing.md }]}>
        <View style={{ flex: 1 }}>
          <Input testID="ben-pobox" label="Code postal" value={poBox} onChangeText={setPoBox} icon="mail-open-outline" placeholder="10200" keyboardType="number-pad" />
        </View>
        <View style={{ flex: 1 }}>
          <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6 }}>Ville *</TText>
          <TouchableOpacity
            testID="ben-city-pick"
            style={[styles.selector, !country && { opacity: 0.5 }]}
            onPress={() => country && setShowCity(true)}
            disabled={!country}
          >
            <TText variant="body" weight={city ? "semiBold" : "regular"} color={city ? colors.neutrals.textPrimary : colors.neutrals.textTertiary} numberOfLines={1} style={{ flex: 1 }}>
              {city || (country ? "Sélectionner" : "Pays d’abord")}
            </TText>
            <Ionicons name="chevron-down" size={18} color={colors.neutrals.textSecondary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Mode de remise par défaut */}
      <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary} style={{ marginTop: spacing.sm, marginBottom: 6 }}>Mode de remise par défaut</TText>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {DELIVERY_MODES.map((m) => {
          const supported = !country || country.delivery_modes.includes(m.key);
          const active = defaultMode === m.key && supported;
          return (
            <TouchableOpacity
              key={m.key}
              testID={`ben-mode-${m.key}`}
              disabled={!supported}
              onPress={() => setDefaultMode(m.key as any)}
              style={[styles.modePill, active && styles.modePillActive, !supported && { opacity: 0.4 }]}
            >
              <Ionicons name={m.icon} size={22} color={active ? "white" : colors.primary.base} />
              <TText variant="label" weight="extraBold" align="center" color={active ? "white" : colors.neutrals.textPrimary} style={{ marginTop: 7, lineHeight: 15 }} numberOfLines={2}>
                {m.label}
              </TText>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Bank fields */}
      {defaultMode === "bank" ? (
        <View style={styles.modeBox}>
          <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 8 }}>
            <Ionicons name="business" size={14} color={colors.primary.base} />
            <TText variant="caption" weight="extraBold" color={colors.primary.base} style={{ marginLeft: 6, letterSpacing: 0.5 }}>
              COORDONNÉES BANCAIRES
            </TText>
          </View>
          <Input testID="ben-account-holder" label="Titulaire du compte" value={accountHolder} onChangeText={setAccountHolder} icon="person-outline" placeholder="Aminata Diallo" />
          <Input testID="ben-bank-name" label="Nom de la banque *" value={bankName} onChangeText={setBankName} icon="business-outline" placeholder="Banque Atlantique Sénégal" />
          <Input testID="ben-iban" label="IBAN / RIB *" value={iban} onChangeText={(v) => setIban(v.toUpperCase())} icon="card-outline" autoCapitalize="characters" placeholder="SN08 SN01 0152 0000 0012 3456 78" />
          <Input testID="ben-bic" label="BIC / SWIFT" value={bicSwift} onChangeText={(v) => setBicSwift(v.toUpperCase())} icon="key-outline" autoCapitalize="characters" placeholder="ABSNSNDX" />
        </View>
      ) : null}


      {/* Mobile Money fields */}
      {defaultMode === "momo" ? (
        <View style={styles.modeBox}>
          <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 8 }}>
            <Ionicons name="phone-portrait" size={14} color={colors.primary.base} />
            <TText variant="caption" weight="extraBold" color={colors.primary.base} style={{ marginLeft: 6, letterSpacing: 0.5 }}>
              PORTEFEUILLE MOBILE
            </TText>
          </View>
          <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6 }}>Opérateur *</TText>
          <TouchableOpacity testID="ben-momo-operator-pick" style={styles.selector} onPress={() => setShowOperator(true)}>
            <TText variant="body" weight="semiBold" color={momoOperator ? colors.neutrals.textPrimary : colors.neutrals.textTertiary}>
              {operatorLabel}
            </TText>
            <Ionicons name="chevron-down" size={18} color={colors.neutrals.textSecondary} />
          </TouchableOpacity>
          <Input testID="ben-momo-phone" label="Numéro Mobile Money *" value={momoPhone} onChangeText={setMomoPhone} icon="call-outline" keyboardType="phone-pad" placeholder="77 123 45 67" />
        </View>
      ) : null}

      {/* Relation — boutons compacts */}
      <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary} style={{ marginTop: spacing.sm, marginBottom: 6 }}>Relation</TText>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {RELATIONS.map((r) => {
          const active = relation === r;
          return (
            <TouchableOpacity
              key={r}
              testID={`ben-rel-${r}`}
              onPress={() => setRelation(r)}
              style={[styles.relChip, active && styles.relChipActive]}
            >
              <TText variant="label" weight="extraBold" color={active ? "white" : colors.neutrals.textPrimary}>
                {r}
              </TText>
            </TouchableOpacity>
          );
        })}
      </View>

      <Button testID="ben-add-submit" title="Enregistrer le bénéficiaire" icon="checkmark" onPress={submit} loading={busy} style={{ marginTop: spacing.lg }} />

      {/* Country picker */}
      <Modal visible={showCountry} transparent animationType="slide" onRequestClose={() => setShowCountry(false)}>
        <TouchableOpacity activeOpacity={1} style={styles.modalOverlay} onPress={() => setShowCountry(false)}>
          <TouchableOpacity activeOpacity={1} style={styles.modalSheetTall}>
            <TText variant="subtitle" weight="extraBold" style={{ marginBottom: 4 }}>Pays bénéficiaire</TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: 12 }}>
              {corridors.length} pays disponibles
            </TText>
            <Input testID="ben-country-search" value={searchCountry} onChangeText={setSearchCountry} placeholder="Rechercher…" icon="search-outline" />
            <FlatList
              data={filteredCountries}
              keyExtractor={(i) => i.country_code}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => (
                <TouchableOpacity
                  testID={`ben-country-${item.country_code}`}
                  style={styles.modalRow}
                  onPress={() => { setCountry(item); setShowCountry(false); setSearchCountry(""); }}
                >
                  {/* v2 — drapeau en élément séparé, fontSize 22, fallback flagEmoji */}
                  <View style={{ marginRight: 10 }}><CountryFlag code={item.country_code} size={22} /></View>
                  <View style={{ flex: 1 }}>
                    <TText variant="body" weight="semiBold">{item.country_name}</TText>
                    <TText variant="caption" color={colors.neutrals.textSecondary}>
                      {item.capital ? `${item.capital} • ` : ""}{item.delivery_modes.join(" / ")}
                    </TText>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.neutrals.textTertiary} />
                </TouchableOpacity>
              )}
            />
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* City picker */}
      <Modal visible={showCity} transparent animationType="slide" onRequestClose={() => setShowCity(false)}>
        <TouchableOpacity activeOpacity={1} style={styles.modalOverlay} onPress={() => setShowCity(false)}>
          <TouchableOpacity activeOpacity={1} style={styles.modalSheetTall}>
            <TText variant="subtitle" weight="extraBold" style={{ marginBottom: 4 }}>Ville</TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: 12 }}>
              {country?.country_name} • {cityOptions.length} villes
            </TText>
            <Input testID="ben-city-search" value={searchCity} onChangeText={setSearchCity} placeholder="Rechercher une ville…" icon="search-outline" />
            <FlatList
              data={filteredCities}
              keyExtractor={(i) => i}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <View style={{ padding: spacing.lg, alignItems: "center" }}>
                  <TText color={colors.neutrals.textSecondary}>Aucune ville référencée</TText>
                </View>
              }
              renderItem={({ item }) => (
                <TouchableOpacity testID={`ben-city-${item}`} style={styles.modalRow} onPress={() => { setCity(item); setShowCity(false); setSearchCity(""); }}>
                  <TText variant="body" weight="semiBold">{item}</TText>
                  <Ionicons name="chevron-forward" size={18} color={colors.neutrals.textTertiary} />
                </TouchableOpacity>
              )}
            />
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Operator picker */}
      <Modal visible={showOperator} transparent animationType="slide" onRequestClose={() => setShowOperator(false)}>
        <TouchableOpacity activeOpacity={1} style={styles.modalOverlay} onPress={() => setShowOperator(false)}>
          <TouchableOpacity activeOpacity={1} style={styles.modalSheet}>
            <TText variant="subtitle" weight="extraBold" style={{ marginBottom: 12 }}>Opérateur Mobile Money</TText>
            <ScrollView>
              {MOMO_OPERATORS.map((op) => (
                <TouchableOpacity
                  key={op.key}
                  testID={`ben-momo-${op.key}`}
                  style={styles.modalRow}
                  onPress={() => { setMomoOperator(op.key); setShowOperator(false); }}
                >
                  <TText variant="body" weight="semiBold">{op.label}</TText>
                  <Ionicons name={momoOperator === op.key ? "checkmark-circle" : "ellipse-outline"} size={20} color={momoOperator === op.key ? colors.accent.base : colors.neutrals.textTertiary} />
                </TouchableOpacity>
              ))}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sbtagBanner: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: "#022a6b12", borderWidth: 1.5, borderColor: "#022a6b33",
    borderRadius: radii.xl, padding: spacing.md, marginBottom: spacing.md,
  },
  selector: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    backgroundColor: colors.neutrals.surface, borderRadius: radii.xl,
    borderWidth: 1, borderColor: colors.neutrals.border,
    paddingHorizontal: spacing.md, height: 52,
  },
  twoColumns: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  modePill: {
    flex: 1, minHeight: 82, alignItems: "center", justifyContent: "center",
    backgroundColor: colors.neutrals.surface, borderRadius: radii.lg,
    borderWidth: 1.5, borderColor: colors.neutrals.border,
    paddingVertical: 10, paddingHorizontal: 4,
  },
  modePillActive: { backgroundColor: colors.primary.base, borderColor: colors.primary.base },
  modeBox: {
    backgroundColor: colors.overlays.primarySoft,
    borderRadius: radii.xl, padding: spacing.md, marginTop: spacing.md,
    borderWidth: 1, borderColor: colors.neutrals.border,
  },
  relChip: {
    paddingHorizontal: 10, paddingVertical: 6,
    borderRadius: radii.full, borderWidth: 1, borderColor: colors.neutrals.border,
    backgroundColor: colors.neutrals.surface,
  },
  relChipActive: { backgroundColor: colors.primary.base, borderColor: colors.primary.base },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  modalSheet: {
    backgroundColor: colors.neutrals.surface,
    borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl,
    padding: spacing.lg, maxHeight: "70%",
  },
  modalSheetTall: {
    backgroundColor: colors.neutrals.surface,
    borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl,
    padding: spacing.lg, maxHeight: "85%", height: "85%",
  },
  modalRow: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    padding: 14, borderBottomWidth: 1, borderBottomColor: colors.neutrals.border,
  },
});
