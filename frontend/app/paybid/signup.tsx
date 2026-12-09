import React, { useEffect, useState } from "react";
import { countryName } from "../../src/utils/countryNames";
import { View, StyleSheet, TouchableOpacity, ScrollView, Platform, Modal, FlatList } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../src/components/TText";
import { Input, isValidEmail } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { PhoneFieldSplit } from "../../src/components/PhoneFieldSplit";
import { CountryPickerInput } from "../../src/components/CountryPickerInput";
import { api, apiError } from "../../src/api";
import { useAuth } from "../../src/store";
import { markFreshLogin } from "../../src/components/AppLockGate";
import { flagEmoji } from "../../src/utils/dialCodes";
import { useThemedPaybidColors } from "../../src/themeContext";
import { useKeyboardVisible } from "../../src/useKeyboardVisible";
import { useKeyboardPadding } from "../../src/useKeyboardPadding";
import { spacing, radii } from "../../src/theme";
import WebShell from "../../src/components/WebShell";
import { SendBidLogo } from "../../src/components/Logo";

/** PAYBID agent signup — Lot 5 :
 *  - Sélecteur de TYPE d'agent (Agent propre · Super-Agent · Sub-Agent rattaché)
 *  - Champ "Société" (legal_name) si Super-Agent / Sub-Agent
 *  - Sélecteur de Super-Agent parent (si Sub-Agent)
 *  - PhoneFieldSplit (indicatif + numéro)
 */
type AgentType = "own" | "super_agent" | "partner" | "mobile";
type SuperAgent = { id: string; label: string; city?: string; country?: string };

const AGENT_TYPES: { value: AgentType; label: string; desc: string; icon: string }[] = [
  { value: "own", label: "Agent indépendant", desc: "Vous opérez seul (personne physique)", icon: "person-outline" },
  { value: "super_agent", label: "Super-Agent (société)", desc: "Vous dirigez une société qui supervise plusieurs agents", icon: "business-outline" },
  { value: "partner", label: "Partenaire de zone", desc: "Votre société supervise le réseau de votre zone", icon: "git-network-outline" },
  { value: "mobile", label: "Agent mobile rattaché", desc: "Vous opérez sur le terrain sous un Super-Agent validé", icon: "walk-outline" },
];

export default function PaybidSignup() {
  const kbVisible = useKeyboardVisible();
  const kbPadding = useKeyboardPadding();
  const paybidColors = useThemedPaybidColors();
  const router = useRouter();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Lot 5 — Nouveaux champs
  const [agentType, setAgentType] = useState<AgentType>("own");
  const [legalName, setLegalName] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [parentAgentId, setParentAgentId] = useState<string | null>(null);
  const [parentAgentLabel, setParentAgentLabel] = useState<string>("");
  const [superAgents, setSuperAgents] = useState<SuperAgent[]>([]);
  const [parentModalOpen, setParentModalOpen] = useState(false);

  // Champs à vide à chaque (re)focus — expo-router garde les écrans empilés
  // montés, sans ça le formulaire conserve les valeurs de la visite précédente.
  useFocusEffect(React.useCallback(() => {
    setFullName(""); setEmail(""); setPhone(""); setCity(""); setCountry("");
    setPassword(""); setPassword2(""); setErr(null); setAgentType("own"); setLegalName("");
    setRegistrationNumber(""); setParentAgentId(null); setParentAgentLabel("");
  }, []));

  // Charger la liste des Super-Agents quand le type passe à "partner"
  useEffect(() => {
    let active = true;
    setParentAgentId(null); setParentAgentLabel(""); setSuperAgents([]);
    if (agentType !== "mobile") return;
    api.get(`/agent/super-agents/public?country=${country}`, { __silent: true } as any)
      .then((r) => { if (active) setSuperAgents(Array.isArray(r.data) ? r.data : []); })
      .catch((e) => { if (active) setErr(apiError(e)); });
    return () => { active = false; };
  }, [agentType, country]);

  const needsCompany = agentType === "super_agent" || agentType === "partner";
  const needsParent = agentType === "mobile";

  const submit = async () => {
    setErr(null);
    if (!isValidEmail(email)) { setErr("Saisissez une adresse email valide (ex. nom@domaine.com)."); return; }
    if (password.length < 8) { setErr("Mot de passe trop court — 8 caractères minimum."); return; }
    if (password !== password2) { setErr("Les deux mots de passe ne correspondent pas."); return; }
    if (!fullName.trim() || !phone.trim() || !city.trim()) { setErr("Nom, téléphone et ville sont obligatoires."); return; }
    if (needsCompany && !legalName.trim()) { setErr("Le nom de la société est requis."); return; }
    if (needsParent && !parentAgentId) { setErr("Veuillez sélectionner votre Super-Agent parent."); return; }
    setLoading(true);
    try {
      await api.post("/agent/signup", {
        full_name: fullName, email: email.trim().toLowerCase(), phone, city, country, password,
        agent_type: agentType,
        legal_name: needsCompany ? legalName.trim() : null,
        registration_number: needsCompany ? registrationNumber.trim() || null : null,
        parent_agent_id: needsParent ? parentAgentId : null,
      });
      // Onboarding continu : après l'inscription on connecte l'agent
      // automatiquement pour l'enchaîner directement sur la création de
      // son code PIN — pas de retour vers la page de connexion.
      try {
        const { data } = await api.post("/auth/login", {
          identifier: email.trim().toLowerCase(),
          password,
        });
        const u = data?.user;
        if (data?.access_token && u) {
          markFreshLogin();
          await useAuth.getState().setSession(data.access_token, u);
          // !== true : couvre has_pin=false ET has_pin absent (undefined)
          // — un agent sans PIN doit TOUJOURS passer par la création du PIN.
          if (u.has_pin !== true) {
            router.replace({ pathname: "/(auth)/create-pin", params: { user_id: u.id, skip_otp: "1" } } as any);
          } else {
            router.replace("/paybid/(tabs)" as any);
          }
          return;
        }
      } catch {
        // Le compte existe — la session démarre via le login manuel
      }
      router.replace("/paybid/login" as any);
    } catch (e: any) {
      setErr(apiError(e));
    } finally {
      setLoading(false);
    }
  };

  const disabled = !fullName.trim() || !email.trim() || !phone.trim() || !city.trim() || !country || password.length < 8
    || (needsCompany && !legalName.trim())
    || (needsParent && !parentAgentId);

  return (
    <View style={{ flex: 1, backgroundColor: paybidColors.primary.dark }}>
      <WebShell background={paybidColors.primary.dark} maxWidth={520}>
      {kbVisible ? null : (
      <LinearGradient colors={[paybidColors.primary.dark, paybidColors.primary.base]} style={styles.hero}>
        <SafeAreaView edges={["top", "bottom"]}>
          <View style={styles.heroTop}>
            <TouchableOpacity onPress={() => router.replace("/paybid/login" as any)} style={styles.iconBtn}>
              <Ionicons name="chevron-back" size={22} color="white" />
            </TouchableOpacity>
            <TText variant="body" weight="extraBold" color="white">PAYBID · Inscription</TText>
            <View style={{ width: 36 }} />
          </View>
          <View style={styles.heroBody}>
            <View style={styles.logoChip}>
              <SendBidLogo size={48} brand="paybid" />
            </View>
            <TText variant="title" weight="extraBold" color="white" align="center" style={{ marginTop: 12 }}>
              Devenir agent PAYBID
            </TText>
            <TText variant="caption" color="rgba(255,255,255,0.85)" align="center">
              Rejoignez le réseau de payeurs vérifiés
            </TText>
          </View>
        </SafeAreaView>
      </LinearGradient>
      )}

      <View style={{ flex: 1 }}>
        <ScrollView style={[styles.card, { backgroundColor: paybidColors.neutrals.background }]} contentContainerStyle={[styles.cardInner, { flexGrow: 1, paddingBottom: kbPadding + spacing.xxxl, justifyContent: kbVisible ? "flex-end" : "flex-start" }]} keyboardShouldPersistTaps="handled">

          {/* Sélecteur type d'agent — premier choix structurant */}
          <TText variant="label" weight="extraBold" color={paybidColors.neutrals.textSecondary} style={styles.sectionTitle}>
            TYPE DE COMPTE
          </TText>
          <View style={{ gap: 10, marginBottom: spacing.lg }}>
            {AGENT_TYPES.map((opt) => {
              const active = agentType === opt.value;
              return (
                <TouchableOpacity
                  key={opt.value}
                  testID={`paybid-type-${opt.value}`}
                  onPress={() => setAgentType(opt.value)}
                  activeOpacity={0.8}
                  style={[
                    styles.typeCard,
                    {
                      borderColor: active ? paybidColors.primary.base : paybidColors.neutrals.border,
                      backgroundColor: active ? paybidColors.overlays.primarySoft : paybidColors.neutrals.surface,
                    },
                  ]}
                >
                  <View style={[styles.typeIcon, { backgroundColor: active ? paybidColors.primary.base : paybidColors.neutrals.surface, borderColor: active ? paybidColors.primary.base : paybidColors.neutrals.border }]}>
                    <Ionicons name={opt.icon as any} size={20} color={active ? "white" : paybidColors.primary.base} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <TText weight="extraBold" color={paybidColors.neutrals.textPrimary}>{opt.label}</TText>
                    <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ marginTop: 2 }}>{opt.desc}</TText>
                  </View>
                  <View style={[styles.radio, { borderColor: active ? paybidColors.primary.base : paybidColors.neutrals.border }]}>
                    {active ? <View style={[styles.radioDot, { backgroundColor: paybidColors.primary.base }]} /> : null}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Informations personnelles */}
          <TText variant="label" weight="extraBold" color={paybidColors.neutrals.textSecondary} style={styles.sectionTitle}>
            INFORMATIONS PERSONNELLES
          </TText>
          <Input label="Nom complet" value={fullName} onChangeText={setFullName} icon="person-outline" placeholder="Ex : Franck Titus" />
          <Input label="Email" value={email} onChangeText={setEmail} icon="mail-outline" autoCapitalize="none" keyboardType="email-address" placeholder="vous@exemple.com" />

          {/* PhoneFieldSplit — indicatif + numéro */}
          <PhoneFieldSplit
            value={phone}
            onChange={setPhone}
            countryHint={country}
            onCountryAutoFilled={(iso) => setCountry(iso)}
            label="Numéro de téléphone"
            testID="paybid-signup-phone"
          />

          <Input label="Ville d'activité" value={city} onChangeText={setCity} icon="location-outline" placeholder="Ex : Douala" />
          <CountryPickerInput
            label="Pays"
            value={country}
            onChange={setCountry}
            testID="paybid-signup-country"
          />

          {/* Informations société (si applicable) */}
          {needsCompany ? (
            <>
              <TText variant="label" weight="extraBold" color={paybidColors.neutrals.textSecondary} style={styles.sectionTitle}>
                SOCIÉTÉ
              </TText>
              <Input
                label="Nom de la société"
                value={legalName}
                onChangeText={setLegalName}
                icon="business-outline"
                placeholder="Ex: PAYBID Cameroun SARL"
              />
              <Input
                label="Numéro d'enregistrement (RCS/SIRET) — optionnel"
                value={registrationNumber}
                onChangeText={setRegistrationNumber}
                icon="document-text-outline"
                autoCapitalize="characters"
                placeholder="Ex: RC/DLA/2024/B/12345"
              />
            </>
          ) : null}

          {/* Sélecteur Super-Agent parent (si Sub-Agent) */}
          {needsParent ? (
            <>
              <TText variant="label" weight="extraBold" color={paybidColors.neutrals.textSecondary} style={styles.sectionTitle}>
                RATTACHEMENT
              </TText>
              <TouchableOpacity
                testID="paybid-parent-picker"
                onPress={() => setParentModalOpen(true)}
                style={[styles.parentPicker, { borderColor: paybidColors.neutrals.border, backgroundColor: paybidColors.neutrals.surface }]}
                activeOpacity={0.7}
              >
                <Ionicons name="git-network-outline" size={18} color={paybidColors.primary.base} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <TText variant="label" color={paybidColors.neutrals.textSecondary}>Super-Agent parent</TText>
                  <TText weight={parentAgentLabel ? "extraBold" : "regular"} color={parentAgentLabel ? paybidColors.neutrals.textPrimary : paybidColors.neutrals.textTertiary} numberOfLines={1}>
                    {parentAgentLabel || "— Sélectionner votre Super-Agent —"}
                  </TText>
                </View>
                <Ionicons name="chevron-down" size={18} color={paybidColors.neutrals.textTertiary} />
              </TouchableOpacity>
              {superAgents.length === 0 ? (
                <TText variant="label" color={paybidColors.neutrals.textTertiary} style={{ marginTop: 6 }}>
                  Aucun Super-Agent disponible dans {countryName(country)}. Essayez un autre pays ou contactez le support.
                </TText>
              ) : null}
            </>
          ) : null}

          {/* Mot de passe */}
          <TText variant="label" weight="extraBold" color={paybidColors.neutrals.textSecondary} style={styles.sectionTitle}>
            SÉCURITÉ
          </TText>
          <Input label="Mot de passe (8+ caractères)" value={password} onChangeText={setPassword} icon="lock-closed-outline" passwordToggle secureTextEntry placeholder="Votre mot de passe" />
          <Input label="Confirmer le mot de passe" value={password2} onChangeText={setPassword2} icon="lock-closed-outline" passwordToggle secureTextEntry placeholder="Répétez le mot de passe" />
          {/* Barre de force — maquette : 4 segments */}
          {password ? (
            <View style={{ flexDirection: "row", gap: 6, marginTop: -4, marginBottom: 8 }}>
              {[password.length >= 8, /[A-Z]/.test(password), /[0-9]/.test(password) || /[^A-Za-z0-9]/.test(password), password2.length > 0 && password === password2].map((ok, i) => (
                <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: ok ? (i < 2 ? paybidColors.accent.base : paybidColors.primary.base) : paybidColors.neutrals.border }} />
              ))}
            </View>
          ) : null}
          <TText variant="label" color={paybidColors.neutrals.textTertiary} style={{ marginBottom: 4 }}>
            8+ caractères, majuscule, chiffre ou symbole recommandés.
          </TText>

          {err ? <TText variant="caption" color={paybidColors.status.error} style={{ marginVertical: 8 }}>{err}</TText> : null}

          <Button
            testID="paybid-signup-submit"
            title="Créer mon compte agent"
            icon="arrow-forward"
            onPress={submit}
            loading={loading}
            disabled={disabled}
            style={{ backgroundColor: paybidColors.primary.base }}
          />

          <View style={styles.loginRow}>
            <TText variant="caption">{"Déjà un compte ?"}</TText>
            <TouchableOpacity testID="paybid-go-login" onPress={() => router.replace("/paybid/login" as any)} style={{ marginLeft: 5 }}>
              <TText variant="caption" weight="extraBold" color={paybidColors.primary.base}>Se connecter</TText>
            </TouchableOpacity>
          </View>

          <View style={[styles.termsBox, { backgroundColor: paybidColors.overlays.primarySoft }]}>
            <Ionicons name="shield-checkmark-outline" size={14} color={paybidColors.primary.base} />
            <TText variant="label" color={paybidColors.neutrals.textSecondary} style={{ marginLeft: 6, flex: 1 }}>
              Votre compte sera vérifié sous 24h. KYC agent requis avant la première offre.
            </TText>
          </View>
        </ScrollView>
      </View>

      {/* Modal de sélection du Super-Agent parent */}
      {parentModalOpen ? (
      <View style={StyleSheet.absoluteFillObject as any}>
        <SafeAreaView style={{ flex: 1, backgroundColor: paybidColors.neutrals.background }}>
          <View style={{ flexDirection: "row", alignItems: "center", padding: 14, borderBottomWidth: 1, borderBottomColor: paybidColors.neutrals.border }}>
            <TouchableOpacity onPress={() => setParentModalOpen(false)} style={{ padding: 6 }}>
              <Ionicons name="close" size={26} color={paybidColors.neutrals.textPrimary} />
            </TouchableOpacity>
            <TText weight="extraBold" style={{ marginLeft: 8 }} color={paybidColors.neutrals.textPrimary}>
              Sélectionner un Super-Agent
            </TText>
          </View>
          {superAgents.length === 0 ? (
            <View style={{ padding: 32, alignItems: "center" }}>
              <Ionicons name="cloud-offline-outline" size={48} color={paybidColors.neutrals.textTertiary} />
              <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ marginTop: 12, textAlign: "center" }}>
                Aucun Super-Agent enregistré dans {countryName(country)}.
              </TText>
            </View>
          ) : (
            <FlatList
              data={superAgents}
              keyExtractor={(it) => it.id}
              renderItem={({ item }) => (
                <TouchableOpacity
                  onPress={() => { setParentAgentId(item.id); setParentAgentLabel(item.label); setParentModalOpen(false); }}
                  style={{ flexDirection: "row", alignItems: "center", padding: 16, borderBottomWidth: 1, borderBottomColor: paybidColors.neutrals.border }}
                >
                  <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: paybidColors.overlays.primarySoft, alignItems: "center", justifyContent: "center" }}>
                    <Ionicons name="business" size={20} color={paybidColors.primary.base} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <TText weight="extraBold" color={paybidColors.neutrals.textPrimary}>{item.label}</TText>
                    <TText variant="label" color={paybidColors.neutrals.textTertiary}>
                      {item.city || "—"}{item.country ? `, ${countryName(item.country)}` : ""}
                    </TText>
                  </View>
                  {item.id === parentAgentId ? <Ionicons name="checkmark-circle" size={22} color={paybidColors.primary.base} /> : null}
                </TouchableOpacity>
              )}
            />
          )}
        </SafeAreaView>
      </View>
      ) : null}
      </WebShell>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: spacing.sm },
  iconBtn: { width: 36, height: 36, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" },
  heroBody: { alignItems: "center", marginTop: spacing.md },
  logoChip: { width: 64, height: 64, borderRadius: radii.xl, backgroundColor: "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.3)" },
  card: { flex: 1, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, marginTop: -spacing.lg },
  cardInner: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  sectionTitle: { letterSpacing: 1, marginTop: spacing.md, marginBottom: 8 },
  typeCard: { flexDirection: "row", alignItems: "center", padding: 12, borderRadius: radii.xl, borderWidth: 1.5 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: "center", justifyContent: "center", marginLeft: 8 },
  radioDot: { width: 11, height: 11, borderRadius: 6 },
  typeIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  parentPicker: { flexDirection: "row", alignItems: "center", padding: 14, borderRadius: radii.lg, borderWidth: 1, marginBottom: 4 },
  loginRow: { flexDirection: "row", justifyContent: "center", marginTop: spacing.lg },
  termsBox: { flexDirection: "row", alignItems: "flex-start", marginTop: spacing.lg, padding: spacing.md, borderRadius: radii.lg },
});
