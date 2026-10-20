import React, { useEffect, useState, useMemo } from "react";
import { t, useLocale } from "../../src/i18n";
import { View, TouchableOpacity, Modal, FlatList, TextInput, Platform, StatusBar } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { api, apiError } from "../../src/api";
import { useAuth } from "../../src/store";
import { spacing, radii } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
import { flagEmoji } from "../../src/utils/dialCodes";
import { usePhoneField } from "../../src/hooks/usePhoneField";
import { PhoneInput } from "../../src/components/PhoneInput";

type Country = { country_code: string; country_name: string; flag?: string; currency?: string; cities?: string[]; capital?: string };

export default function SignUp() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const router = useRouter();
  const setSession = useAuth((s) => s.setSession);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [country, setCountry] = useState<Country | null>(null);
  const [countryAutoDetected, setCountryAutoDetected] = useState(false);
  const [city, setCity] = useState("");
  const [cityTouched, setCityTouched] = useState(false);
  const [terms, setTerms] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [showCountry, setShowCountry] = useState(false);
  const [showCity, setShowCity] = useState(false);
  const [countries, setCountries] = useState<Country[]>([]);
  const [countrySearch, setCountrySearch] = useState("");
  const [citySearch, setCitySearch] = useState("");

  useEffect(() => {
    api.get("/corridors").then((r) => {
      // L'API renvoie { corridors: [...], count: N } — on extrait le tableau.
      const list: Country[] = Array.isArray(r.data) ? r.data : (r.data?.corridors || []);
      setCountries(list);
    }).catch((e) => {
      console.warn("[signup] corridors load failed", e?.message);
    });
  }, []);

  // === Téléphone : le pays est la source de vérité, l'indicatif est dérivé ===
  // Collage "+237…" → détection du pays → synchro du sélecteur de pays.
  const phoneField = usePhoneField({
    initialCountry: country?.country_code ?? null,
    onCountryDetected: (iso) => {
      const match = countries.find((c) => c.country_code === iso);
      if (match && match.country_code !== country?.country_code) {
        setCountry(match);
        setCountryAutoDetected(true);
        setCity(""); // nouveau pays → ville à rechoisir
      }
    },
  });

  // Pré-remplissage bénéficiaire : si le numéro correspond à une fiche
  // créée par un expéditeur (transfert espèces en cours), on pré-remplit
  // l'identité et la ville. Jamais d'écrasement d'un champ déjà saisi.
  useEffect(() => {
    if (!phoneField.valid || !phoneField.e164) return;
    let cancelled = false;
    api.post("/auth/beneficiary-prefill", { phone: phoneField.e164 })
      .then((r) => {
        if (cancelled || !r.data?.found) return;
        const d = r.data;
        if (d.first_name) setFirstName((v) => (v.trim() ? v : d.first_name));
        if (d.last_name) setLastName((v) => (v.trim() ? v : d.last_name));
        if (!d.first_name && d.full_name) {
          const parts = String(d.full_name).trim().split(/\s+/);
          setFirstName((v) => (v.trim() ? v : parts[0] || ""));
          setLastName((v) => (v.trim() ? v : parts.slice(1).join(" ")));
        }
        if (d.city) setCity((v) => (v.trim() ? v : d.city));
        if (d.country) {
          const m = countries.find((c) => c.country_code === d.country);
          if (m) setCountry((v) => (v ? v : m));
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [phoneField.valid, phoneField.e164, countries]);

  // Changement de pays : maj indicatif (via phoneField), on vide la ville
  // et le numéro déjà saisi est revalidé par le hook.
  const pickCountry = (item: Country) => {
    setCountry(item);
    setShowCountry(false);
    setCountrySearch("");
    setCountryAutoDetected(false);
    setCity("");
    setCityTouched(false);
    phoneField.setCountryIso(item.country_code);
  };

  const filteredCountries = useMemo(() => {
    const q = countrySearch.toLowerCase().trim();
    if (!q) return countries;
    return countries.filter((c) => c.country_name?.toLowerCase().includes(q) || c.country_code?.toLowerCase().includes(q));
  }, [countries, countrySearch]);

  const filteredCities = useMemo(() => {
    const list = country?.cities ?? [];
    const q = citySearch.toLowerCase().trim();
    return q ? list.filter((c) => c.toLowerCase().includes(q)) : list;
  }, [country, citySearch]);

  const strength = (() => {
    let s = 0;
    if (password.length >= 8) s++;
    if (/[A-Z]/.test(password)) s++;
    if (/[0-9]/.test(password)) s++;
    if (/[^A-Za-z0-9]/.test(password)) s++;
    return s;
  })();

  // Bouton désactivé tant que : numéro invalide, mots de passe différents,
  // CGU non acceptées (ou mot de passe trop court).
  const passwordsMatch = password.length > 0 && password === confirmPwd;
  const canSubmit = phoneField.valid && passwordsMatch && password.length >= 8 && terms && !loading;

  const submit = async () => {
    setErr(null);
    if (!firstName.trim() || !lastName.trim()) {
      setErr("Prénom et nom obligatoires");
      return;
    }
    if (!email.trim() || !email.includes("@")) {
      setErr("Email invalide");
      return;
    }
    if (!country) {
      setErr("Veuillez sélectionner votre pays de résidence");
      return;
    }
    if (!phoneField.validateNow() || !phoneField.e164) {
      setErr(phoneField.error || "Numéro de téléphone invalide");
      return;
    }
    if (!city.trim()) {
      setErr("Veuillez renseigner votre ville");
      return;
    }
    if (password.length < 8) {
      setErr("Mot de passe : 8 caractères minimum");
      return;
    }
    if (password !== confirmPwd) {
      setErr("Les mots de passe ne correspondent pas");
      return;
    }
    if (!terms) {
      setErr("Vous devez accepter les CGU et la politique de confidentialité");
      return;
    }
    setLoading(true);
    try {
      const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();
      const { data } = await api.post("/auth/register", {
        full_name: fullName,
        email: email.trim().toLowerCase(),
        phone: phoneField.e164,
        password,
        country: country.country_code,
        city: city.trim(),
        accept_terms: true,
      });
      if (data.token && data.user) {
        await setSession(data.token, data.user);
      }
      // v10 — Spec item 1 : utiliser REPLACE (pas push) pour interdire le retour arrière.
      // La PIN-gate dans _layout.tsx redirigera de toute façon tant que has_pin=false,
      // mais on évite déjà un flash de routing.
      router.replace({
        pathname: "/(auth)/create-pin",
        params: { user_id: data.user_id, skip_otp: "1" },
      });
    } catch (e: any) {
      setErr(apiError(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen title={t("auth2.signupTitle")} back>
      <TText variant="title" weight="extraBold" style={{ marginTop: spacing.md }}>
        {t("auth2.signupTitle")}
      </TText>
      <TText variant="body" color={colors.neutrals.textSecondary} style={{ marginBottom: spacing.xl }}>
        {t("auth2.signupSubtitle")}
      </TText>

      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Input testID="signup-firstname" label={t("auth2.firstName")} value={firstName} onChangeText={setFirstName} icon="person-outline" />
        </View>
        <View style={{ flex: 1 }}>
          <Input testID="signup-lastname" label={t("auth2.lastName")} value={lastName} onChangeText={setLastName} icon="person-outline" />
        </View>
      </View>

      <Input testID="signup-email" label={t("auth2.email")} value={email} onChangeText={setEmail} icon="mail-outline" keyboardType="email-address" autoCapitalize="none" />

      {/* Pays de résidence — source de vérité (indicatif + villes en dépendent) */}
      <TouchableOpacity testID="signup-country" onPress={() => setShowCountry(true)} activeOpacity={0.8}
        style={{ borderWidth: 1, borderColor: colors.neutrals.border, borderRadius: radii.lg, paddingHorizontal: 14, paddingVertical: 14, marginBottom: spacing.md, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Ionicons name="globe-outline" size={20} color={colors.neutrals.textSecondary} />
          <TText style={{ marginLeft: 10 }} color={country ? colors.neutrals.textPrimary : colors.neutrals.textTertiary}>
            {country ? `${country.flag || ""} ${country.country_name} (${country.country_code})` : t("auth2.country")}
          </TText>
        </View>
        <Ionicons name="chevron-down" size={18} color={colors.neutrals.textSecondary} />
      </TouchableOpacity>

      {/* === Téléphone : indicatif dérivé du pays + numéro formaté === */}
      <PhoneInput field={phoneField} testID="signup-phone" />
      {countryAutoDetected && country ? (
        <TText variant="label" color={colors.status.success} style={{ marginTop: -8, marginBottom: spacing.md, marginLeft: 4 }}>
          {flagEmoji(country.country_code)} Pays détecté : {country.country_name}
        </TText>
      ) : null}

      {/* Ville — liste filtrée selon le pays si disponible, sinon champ libre */}
      {country && (country.cities?.length ?? 0) > 0 ? (
        <TouchableOpacity testID="signup-city" onPress={() => setShowCity(true)} activeOpacity={0.8}
          style={{ borderWidth: 1, borderColor: colors.neutrals.border, borderRadius: radii.lg, paddingHorizontal: 14, paddingVertical: 14, marginBottom: spacing.md, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Ionicons name="location-outline" size={20} color={colors.neutrals.textSecondary} />
            <TText style={{ marginLeft: 10 }} color={city ? colors.neutrals.textPrimary : colors.neutrals.textTertiary}>
              {city || `Ville (${country.country_name})`}
            </TText>
          </View>
          <Ionicons name="chevron-down" size={18} color={colors.neutrals.textSecondary} />
        </TouchableOpacity>
      ) : (
        <Input testID="signup-city" label={t("paybid.city")} value={city} onChangeText={setCity} onBlur={() => setCityTouched(true)} icon="location-outline" placeholder={country ? `Ville (${country.country_name})` : "Ex: Paris"} />
      )}

      <Input testID="signup-password" label={t("auth2.password")} value={password} onChangeText={setPassword} icon="lock-closed-outline" passwordToggle secureTextEntry />
      <Input testID="signup-password-confirm" label={t("auth2.passwordConfirm")} value={confirmPwd} onChangeText={setConfirmPwd} icon="lock-closed-outline" passwordToggle secureTextEntry />

      <View style={{ flexDirection: "row", gap: 4, marginBottom: spacing.sm }}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i < strength ? (strength <= 2 ? colors.status.pending : strength === 3 ? colors.status.info : colors.status.success) : colors.neutrals.border }} />
        ))}
      </View>
      <TText variant="caption" color={colors.neutrals.textTertiary} style={{ marginBottom: spacing.lg }}>
        8+ caractères, majuscule, chiffre & symbole recommandés.
      </TText>

      {/* CGU */}
      <TouchableOpacity testID="signup-terms" onPress={() => setTerms(!terms)} activeOpacity={0.8}
        style={{ flexDirection: "row", alignItems: "flex-start", marginBottom: spacing.lg }}>
        <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: terms ? colors.primary.base : colors.neutrals.border, backgroundColor: terms ? colors.primary.base : "transparent", alignItems: "center", justifyContent: "center", marginTop: 2 }}>
          {terms ? <Ionicons name="checkmark" size={16} color="white" /> : null}
        </View>
        <TText variant="caption" color={colors.neutrals.textSecondary} style={{ flex: 1, marginLeft: 10 }}>
          {t("auth2.termsAccept")}
        </TText>
      </TouchableOpacity>

      {err ? <TText variant="caption" color={colors.status.error} style={{ marginBottom: spacing.sm }}>{err}</TText> : null}

      <Button testID="signup-submit" title={t("auth2.createAccount")} onPress={submit} loading={loading} disabled={!canSubmit} />

      <View style={{ flexDirection: "row", justifyContent: "center", marginTop: spacing.lg }}>
        <TText variant="caption" color={colors.neutrals.textSecondary}>{t("auth2.alreadyAccount")} </TText>
        <TouchableOpacity onPress={() => router.replace("/(auth)/login")}>
          <TText variant="caption" weight="bold" color={colors.primary.base}>{t("welcome.logIn")}</TText>
        </TouchableOpacity>
      </View>

      {/* ===== Country picker modal =====
          v3 — Compatible Android edgeToEdge + iOS notch :
          - statusBarTranslucent={true} pour que la modal recouvre la status bar (Android)
          - presentationStyle="fullScreen" pour ne pas être inset par le navigateur natif (iOS)
          - SafeAreaView pour gérer notch + paddingTop dynamique au lieu du 60px fixe
          - FlatList style flex:1 pour s'étendre correctement
          - États vides/chargement pour ne plus afficher d'écran blanc */}
      <Modal
        visible={showCountry}
        animationType="slide"
        onRequestClose={() => setShowCountry(false)}
        statusBarTranslucent={Platform.OS === "android"}
        presentationStyle={Platform.OS === "ios" ? "fullScreen" : undefined}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: "white" }} edges={["top", "bottom", "left", "right"]}>
          {Platform.OS === "android" ? <StatusBar barStyle="dark-content" backgroundColor="white" /> : null}
          <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12 }}>
            <TouchableOpacity testID="signup-country-close" onPress={() => setShowCountry(false)} style={{ padding: 6 }}>
              <Ionicons name="close" size={26} />
            </TouchableOpacity>
            <TText weight="extraBold" style={{ marginLeft: 8 }}>{t("home.selectCountry")}</TText>
          </View>
          <View style={{ paddingHorizontal: 16, marginBottom: 10 }}>
            <View style={{ flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: colors.neutrals.border, borderRadius: radii.lg, paddingHorizontal: 12 }}>
              <Ionicons name="search" size={18} color={colors.neutrals.textSecondary} />
              <TextInput
                value={countrySearch}
                onChangeText={setCountrySearch}
                placeholder="Rechercher un pays..."
                placeholderTextColor={colors.neutrals.textTertiary}
                style={{ flex: 1, paddingVertical: 12, marginLeft: 8, color: colors.neutrals.textPrimary }}
                autoCorrect={false}
                autoCapitalize="none"
              />
            </View>
          </View>
          <FlatList
            data={filteredCountries}
            style={{ flex: 1 }}
            contentContainerStyle={filteredCountries.length === 0 ? { flex: 1, justifyContent: "center", alignItems: "center", padding: 24 } : { paddingBottom: 24 }}
            keyExtractor={(c) => c.country_code}
            initialNumToRender={20}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <View style={{ alignItems: "center" }}>
                {countries.length === 0 ? (
                  <>
                    <Ionicons name="cloud-offline-outline" size={48} color={colors.neutrals.textTertiary} />
                    <TText variant="body" weight="bold" align="center" style={{ marginTop: 12 }}>
                      Chargement des pays…
                    </TText>
                    <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 4, maxWidth: 260 }}>
                      Si rien ne s&apos;affiche, vérifiez votre connexion Internet et réessayez.
                    </TText>
                    <TouchableOpacity
                      testID="signup-country-retry"
                      onPress={() => {
                        api.get("/corridors").then((r) => {
                          const list: Country[] = Array.isArray(r.data) ? r.data : (r.data?.corridors || []);
                          setCountries(list);
                        }).catch(() => {});
                      }}
                      style={{ marginTop: 16, paddingVertical: 10, paddingHorizontal: 20, borderRadius: radii.full, backgroundColor: colors.primary.base }}
                    >
                      <TText variant="label" weight="bold" color="white">Réessayer</TText>
                    </TouchableOpacity>
                  </>
                ) : (
                  <>
                    <Ionicons name="search-outline" size={48} color={colors.neutrals.textTertiary} />
                    <TText variant="body" weight="bold" align="center" style={{ marginTop: 12 }}>
                      Aucun pays trouvé
                    </TText>
                    <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 4 }}>
                      Essayez avec un autre nom (ex : « France », « FR »).
                    </TText>
                  </>
                )}
              </View>
            }
            renderItem={({ item }) => (
              <TouchableOpacity
                testID={`signup-country-item-${item.country_code}`}
                onPress={() => pickCountry(item)}
                style={{ paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.neutrals.border, flexDirection: "row", alignItems: "center" }}
              >
                <TText style={{ fontSize: 22 }}>{item.flag || "🌍"}</TText>
                <View style={{ marginLeft: 12, flex: 1 }}>
                  <TText weight="bold">{item.country_name}</TText>
                  <TText variant="caption" color={colors.neutrals.textSecondary}>{item.country_code} • {item.currency || ""}</TText>
                </View>
              </TouchableOpacity>
            )}
          />
        </SafeAreaView>
      </Modal>

      {/* ===== City picker modal — villes filtrées selon le pays sélectionné ===== */}
      <Modal
        visible={showCity}
        animationType="slide"
        onRequestClose={() => setShowCity(false)}
        statusBarTranslucent={Platform.OS === "android"}
        presentationStyle={Platform.OS === "ios" ? "fullScreen" : undefined}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: "white" }} edges={["top", "bottom", "left", "right"]}>
          {Platform.OS === "android" ? <StatusBar barStyle="dark-content" backgroundColor="white" /> : null}
          <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12 }}>
            <TouchableOpacity testID="signup-city-close" onPress={() => setShowCity(false)} style={{ padding: 6 }}>
              <Ionicons name="close" size={26} />
            </TouchableOpacity>
            <TText weight="extraBold" style={{ marginLeft: 8 }}>Ville — {country?.country_name || ""}</TText>
          </View>
          <View style={{ paddingHorizontal: 16, marginBottom: 10 }}>
            <View style={{ flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: colors.neutrals.border, borderRadius: radii.lg, paddingHorizontal: 12 }}>
              <Ionicons name="search" size={18} color={colors.neutrals.textSecondary} />
              <TextInput
                value={citySearch}
                onChangeText={setCitySearch}
                placeholder="Rechercher une ville..."
                placeholderTextColor={colors.neutrals.textTertiary}
                style={{ flex: 1, paddingVertical: 12, marginLeft: 8, color: colors.neutrals.textPrimary }}
                autoCorrect={false}
                autoCapitalize="none"
              />
            </View>
          </View>
          <FlatList
            data={filteredCities}
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingBottom: 24 }}
            keyExtractor={(c) => c}
            initialNumToRender={20}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <TouchableOpacity
                testID={`signup-city-item-${item}`}
                onPress={() => { setCity(item); setShowCity(false); setCitySearch(""); }}
                style={{ paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.neutrals.border }}
              >
                <TText weight="bold">{item}</TText>
              </TouchableOpacity>
            )}
          />
        </SafeAreaView>
      </Modal>
    </Screen>
  );
}
