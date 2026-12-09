import React, { useEffect, useState } from "react";
import { countryName, resolveCountryInput } from "../../src/utils/countryNames";
import { showToast } from "../../src/toastBus";
import { View, StyleSheet, TouchableOpacity, ScrollView, Platform } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { goBack } from "../../src/utils/goBack";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { CountryPickerInput } from "../../src/components/CountryPickerInput";
import { Button } from "../../src/components/Button";
import { api, apiError } from "../../src/api";
import { colors, spacing, radii, themedStyles } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
/**
 * KYC Personnes morales — Wizard 3 niveaux.
 * Niveau 1 : infos de base — Niveau 2 : docs légaux — Niveau 3 : représentant légal.
 */
const ENTITY_TYPES = ["SAS", "SA", "SARL", "EURL", "SASU", "SCI", "Association", "ONG", "Auto-entrepreneur", "Autre"];

export default function KycCorporate() {
  const colors = useThemedColors();
  const router = useRouter();
  const [status, setStatus] = useState<any>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [busy, setBusy] = useState(false);

  // L1
  const [legalName, setLegalName] = useState("");
  const [entityType, setEntityType] = useState("SAS");
  const [regNum, setRegNum] = useState("");
  const [country, setCountry] = useState("FR");
  const [legalCity, setLegalCity] = useState("");
  const [legalAddress, setLegalAddress] = useState("");
  const [activityCode, setActivityCode] = useState("");
  const [cEmail, setCEmail] = useState("");
  const [cPhone, setCPhone] = useState("");

  // L2 — vrais uploads (doc://{id} retourné par /kyc/corporate/document)
  const [kbisDoc, setKbisDoc] = useState<{ url: string; name: string } | null>(null);
  const [statutesDoc, setStatutesDoc] = useState<{ url: string; name: string } | null>(null);
  const [uboName, setUboName] = useState("");

  // L3
  const [repName, setRepName] = useState("");
  const [repDob, setRepDob] = useState("");
  const [repRole, setRepRole] = useState("Président");
  const [idDoc, setIdDoc] = useState<{ url: string; name: string } | null>(null);
  const [selfieDoc, setSelfieDoc] = useState<{ url: string; name: string } | null>(null);
  const [addrDoc, setAddrDoc] = useState<{ url: string; name: string } | null>(null);
  const [uploading, setUploading] = useState(false);

  const pickDoc = async (setter: (d: { url: string; name: string } | null) => void) => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "image/jpeg", "image/png"],
        copyToCacheDirectory: true, multiple: false,
      });
      if (res.canceled || !res.assets?.length) return;
      const a = res.assets[0];
      if ((a.size ?? 0) > 5 * 1024 * 1024) {
        showToast("Fichier trop lourd — 5 Mo maximum", "error"); return;
      }
      setUploading(true);
      let b64: string;
      if (Platform.OS === "web" && (a as any).file) {
        b64 = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result).split(",")[1] || "");
          r.onerror = reject;
          r.readAsDataURL((a as any).file);
        });
      } else {
        b64 = await FileSystem.readAsStringAsync(a.uri, { encoding: "base64" });
      }
      const mime = a.mimeType || (a.name?.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/jpeg");
      const { data } = await api.post("/kyc/corporate/document", {
        filename: a.name || "document", content_type: mime, data_base64: b64,
      }, { __silent: true } as any);
      setter({ url: data.url, name: a.name || "document" });
    } catch (e: any) {
      showToast(apiError(e) || "Téléversement impossible — réessayez.", "error");
    } finally { setUploading(false); }
  };

  useEffect(() => {
    api.get("/kyc/corporate").then((r) => {
      setStatus(r.data);
      const lvl = (r.data?.level || 0) + 1;
      setStep(Math.min(3, Math.max(1, lvl)) as any);
    }).catch(() => {});
  }, []);

  const submitL1 = async () => {
    if (!legalName || !regNum || !cEmail || !cPhone) { showToast("Champs requis — Raison sociale, numéro d'enregistrement, email et téléphone sont obligatoires.", "error"); return; }
    setBusy(true);
    try {
      await api.post("/kyc/corporate/level1", {
        legal_name: legalName, entity_type: entityType, registration_number: regNum,
        country: country.toUpperCase().slice(0, 2), legal_city: legalCity, legal_address: legalAddress,
        activity_code: activityCode, contact_email: cEmail, contact_phone: cPhone,
      }, { __silent: true } as any);
      setStep(2);
    } catch (e: any) { showToast(apiError(e), "error"); } finally { setBusy(false); }
  };

  const submitL2 = async () => {
    if (!kbisDoc || !statutesDoc) { showToast("Documents requis — Kbis et statuts sont obligatoires.", "error"); return; }
    setBusy(true);
    try {
      await api.post("/kyc/corporate/level2", {
        kbis_url: kbisDoc.url, statutes_url: statutesDoc.url,
        ubos: uboName ? [{ full_name: uboName, ownership_pct: 100 }] : [],
      }, { __silent: true } as any);
      setStep(3);
    } catch (e: any) { showToast(apiError(e), "error"); } finally { setBusy(false); }
  };

  const submitL3 = async () => {
    if (!repName || !repDob || !idDoc || !selfieDoc || !addrDoc) { showToast("Champs requis — Nom, date de naissance, ID, selfie et preuve d'adresse sont obligatoires.", "error"); return; }
    setBusy(true);
    try {
      const { data } = await api.post("/kyc/corporate/level3", {
        representative_full_name: repName, representative_dob: repDob,
        representative_nationality: country.toUpperCase().slice(0, 2),
        representative_role: repRole,
        id_front_url: idDoc.url, selfie_url: selfieDoc.url,
        address_proof_url: addrDoc.url,
      }, { __silent: true } as any);
      // Le serveur décide du statut : APPROVED (démo) ou PENDING_REVIEW (prod
      // — revue conformité humaine obligatoire avant le plafond 500 k€).
      showToast(
        data?.status === "APPROVED"
          ? "Dossier entreprise validé — plafond annuel : 500 000 €"
          : "Dossier envoyé — examen par notre équipe de conformité sous 48 h.",
        data?.status === "APPROVED" ? "success" : "info",
      );
      goBack(router);
    } catch (e: any) { showToast(apiError(e), "error"); } finally { setBusy(false); }
  };

  return (
    <Screen title="KYC Entreprise" back hero scroll={false}>
      {/* Stepper */}
      <View style={styles.stepper}>
        {[1, 2, 3].map((n) => (
          <View key={n} style={{ flex: 1, alignItems: "center" }}>
            <View style={[styles.stepDot, step >= n && styles.stepDotActive]}>
              {step > n ? <Ionicons name="checkmark" size={14} color="white" /> : <TText variant="label" weight="bold" color={step >= n ? "white" : colors.neutrals.textSecondary}>{n}</TText>}
            </View>
            <TText variant="label" weight="bold" color={step >= n ? colors.primary.base : colors.neutrals.textSecondary} style={{ marginTop: 4 }}>
              {n === 1 ? "Infos" : n === 2 ? "Documents" : "Dirigeant"}
            </TText>
          </View>
        ))}
      </View>

      {status?.status === "APPROVED" ? (
        <LinearGradient colors={["#D1FAE5", "#A7F3D0"]} style={styles.approvedBox}>
          <Ionicons name="checkmark-circle" size={40} color="#059669" />
          <TText variant="subtitle" weight="extraBold" color="#065F46" style={{ marginTop: 8 }}>Entreprise vérifiée</TText>
          <TText variant="caption" color="#065F46" align="center">Plafond annuel de 500 000 € débloqué.</TText>
        </LinearGradient>
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxxl }} keyboardShouldPersistTaps="handled">
          {step === 1 && (
            <>
              <TText variant="subtitle" weight="bold" style={{ marginBottom: 4 }}>Niveau 1 — Informations de base</TText>
              <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: spacing.md }}>
                Identité légale de votre structure (SAS, SARL, Association, ONG…).
              </TText>
              <Input testID="kc-legal-name" label="Raison sociale *" value={legalName} onChangeText={setLegalName} icon="business-outline" placeholder="Société Exemple SARL" />
              <TText variant="caption" weight="semiBold" style={{ marginBottom: 6 }}>Forme juridique</TText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
                {ENTITY_TYPES.map((t) => (
                  <TouchableOpacity key={t} testID={`kc-type-${t}`} onPress={() => setEntityType(t)} style={[styles.chip, entityType === t && styles.chipActive]}>
                    <TText variant="label" weight="bold" color={entityType === t ? "white" : colors.neutrals.textPrimary}>{t}</TText>
                  </TouchableOpacity>
                ))}
              </View>
              <Input testID="kc-reg" label="N° SIRET / RCS / ONG *" value={regNum} onChangeText={setRegNum} icon="card-outline" placeholder="123 456 789 00012" />
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1 }}><CountryPickerInput label="Pays *" value={country} onChange={setCountry} testID="kc-country" /></View>
                <View style={{ flex: 2 }}><Input label="Ville" value={legalCity} onChangeText={setLegalCity} icon="location-outline" /></View>
              </View>
              <Input label="Adresse légale" value={legalAddress} onChangeText={setLegalAddress} icon="home-outline" multiline />
              <Input label="Code d'activité (NAF/NACE)" value={activityCode} onChangeText={setActivityCode} icon="layers-outline" />
              <Input testID="kc-email" label="Email de contact *" value={cEmail} onChangeText={setCEmail} icon="mail-outline" keyboardType="email-address" autoCapitalize="none" placeholder="contact@societe.com" />
              <Input testID="kc-phone" label="Téléphone de contact *" value={cPhone} onChangeText={setCPhone} icon="call-outline" keyboardType="phone-pad" placeholder="77 123 45 67" />
              <Button testID="kc-l1-submit" title="Continuer" icon="arrow-forward" loading={busy} onPress={submitL1} style={{ marginTop: spacing.lg }} />
            </>
          )}

          {step === 2 && (
            <>
              <TText variant="subtitle" weight="bold" style={{ marginBottom: 4 }}>Niveau 2 — Documents légaux</TText>
              <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: spacing.md }}>
                Kbis récent (&lt; 3 mois), statuts à jour, liste des bénéficiaires effectifs (UBO).
              </TText>
              <DocRow label="Extrait Kbis (&lt; 3 mois)" doc={kbisDoc} busy={uploading} onPress={() => pickDoc(setKbisDoc)} />
              <DocRow label="Statuts de la société" doc={statutesDoc} busy={uploading} onPress={() => pickDoc(setStatutesDoc)} />
              <Input label="Bénéficiaire effectif (UBO) — Nom complet" value={uboName} onChangeText={setUboName} icon="people-outline" />
              <Button testID="kc-l2-submit" title="Continuer" icon="arrow-forward" loading={busy} onPress={submitL2} style={{ marginTop: spacing.lg }} />
            </>
          )}

          {step === 3 && (
            <>
              <TText variant="subtitle" weight="bold" style={{ marginBottom: 4 }}>Niveau 3 — Représentant légal</TText>
              <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: spacing.md }}>
                Pièce d&apos;identité, selfie, preuve d&apos;adresse du dirigeant.
              </TText>
              <Input label="Nom complet du représentant *" value={repName} onChangeText={setRepName} icon="person-outline" />
              <Input label="Date de naissance (JJ/MM/AAAA) *" value={repDob} onChangeText={setRepDob} icon="calendar-outline" />
              <TText variant="caption" weight="semiBold" style={{ marginBottom: 6, marginTop: 8 }}>Rôle</TText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
                {["Président", "Gérant", "Directeur", "Trésorier"].map((r) => (
                  <TouchableOpacity key={r} onPress={() => setRepRole(r)} style={[styles.chip, repRole === r && styles.chipActive]}>
                    <TText variant="label" weight="bold" color={repRole === r ? "white" : colors.neutrals.textPrimary}>{r}</TText>
                  </TouchableOpacity>
                ))}
              </View>
              <DocRow label="Pièce d'identité (recto)" doc={idDoc} busy={uploading} onPress={() => pickDoc(setIdDoc)} />
              <DocRow label="Selfie avec pièce d'identité" doc={selfieDoc} busy={uploading} onPress={() => pickDoc(setSelfieDoc)} />
              <DocRow label="Preuve d'adresse (&lt; 3 mois)" doc={addrDoc} busy={uploading} onPress={() => pickDoc(setAddrDoc)} />
              <Button testID="kc-l3-submit" title="Soumettre & valider" icon="shield-checkmark" loading={busy} onPress={submitL3} style={{ marginTop: spacing.lg }} />
            </>
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

function DocRow({ label, doc, busy, onPress }: { label: string; doc: { url: string; name: string } | null; busy: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity onPress={onPress} disabled={busy} style={[styles.docRow, doc && styles.docRowDone]}>
      <Ionicons name={doc ? "checkmark-circle" : "cloud-upload-outline"} size={24} color={doc ? "#10B981" : colors.primary.base} />
      <View style={{ flex: 1, marginLeft: 12 }}>
        <TText variant="body" weight="semiBold">{label}</TText>
        <TText variant="caption" color={doc ? "#065F46" : colors.neutrals.textSecondary}>
          {busy ? "Téléversement…" : doc ? `Téléversé : ${doc.name}` : "Appuyer pour téléverser (PDF/JPG/PNG max 5 Mo)"}
        </TText>
      </View>
    </TouchableOpacity>
  );
}

const styles = themedStyles(() => StyleSheet.create(({
  stepper: { flexDirection: "row", justifyContent: "space-around", paddingVertical: spacing.md, marginBottom: spacing.md, backgroundColor: colors.overlays.primarySoft, borderRadius: radii.lg },
  stepDot: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.neutrals.border, alignItems: "center", justifyContent: "center" },
  stepDotActive: { backgroundColor: colors.primary.base },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: radii.full, backgroundColor: colors.neutrals.surface, borderWidth: 1, borderColor: colors.neutrals.border },
  chipActive: { backgroundColor: colors.primary.base, borderColor: colors.primary.base },
  docRow: { flexDirection: "row", alignItems: "center", padding: 14, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.neutrals.border, backgroundColor: colors.neutrals.surface, marginBottom: 10 },
  docRowDone: { borderColor: "#10B981", backgroundColor: "rgba(16,185,129,0.08)" },
  approvedBox: { alignItems: "center", padding: spacing.xl, borderRadius: radii.xl, marginTop: spacing.md },
})));
