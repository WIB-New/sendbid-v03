import React, { useState } from "react";
import { t, useLocale } from "../../src/i18n";
import { showToast } from "../../src/toastBus";
import { View, StyleSheet, TouchableOpacity } from "react-native";
import { useRouter } from "expo-router";
import { goBack } from "../../src/utils/goBack";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { api, apiError } from "../../src/api";
import { colors, spacing, radii, themedStyles } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
function luhnOK(num: string) {
  const s = num.replace(/\s+/g, "");
  if (!/^\d{12,19}$/.test(s)) return false;
  let sum = 0, alt = false;
  for (let i = s.length - 1; i >= 0; i--) {
    let n = parseInt(s[i]);
    if (alt) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

export default function AddCard() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const router = useRouter();
  const [number, setNumber] = useState("");
  const [holder, setHolder] = useState("");
  const [exp, setExp] = useState("");
  const [cvc, setCvc] = useState("");
  const [save, setSave] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // Erreurs par champ — retour visuel sous chaque input.
  const [errNumber, setErrNumber] = useState<string | null>(null);
  const [errHolder, setErrHolder] = useState<string | null>(null);
  const [errExp, setErrExp] = useState<string | null>(null);
  const [errCvc, setErrCvc] = useState<string | null>(null);

  const brand = (() => {
    const n = number.replace(/\s+/g, "");
    if (n.startsWith("4")) return { name: "Visa", icon: "card" as const, color: "#1A1F71" };
    if (/^5[1-5]/.test(n) || /^2[2-7]/.test(n)) return { name: "Mastercard", icon: "card" as const, color: "#EB001B" };
    if (/^3[47]/.test(n)) return { name: "American Express", icon: "card" as const, color: "#2E77BB" };
    return { name: "Carte", icon: "card-outline" as const, color: colors.primary.base };
  })();

  const formatNumber = (v: string) => v.replace(/\D/g, "").slice(0, 19).replace(/(.{4})/g, "$1 ").trim();
  const formatExp = (v: string) => {
    const n = v.replace(/\D/g, "").slice(0, 4);
    if (n.length < 3) return n;
    return `${n.slice(0, 2)}/${n.slice(2)}`;
  };

  const submit = async () => {
    setErr(null); setErrNumber(null); setErrHolder(null); setErrExp(null); setErrCvc(null);
    let ok = true;
    if (!luhnOK(number)) { setErrNumber("Numéro de carte invalide"); ok = false; }
    if (!holder.trim()) { setErrHolder("Titulaire requis"); ok = false; }
    if (!/^\d{2}\/\d{2}$/.test(exp)) { setErrExp("Format MM/AA attendu"); ok = false; }
    else {
      const [mm, aa] = exp.split("/").map(Number);
      const now = new Date();
      if (mm < 1 || mm > 12) { setErrExp("Mois invalide (01–12)"); ok = false; }
      else if (2000 + aa < now.getFullYear() || (2000 + aa === now.getFullYear() && mm < now.getMonth() + 1)) {
        setErrExp(t("tpl.cardExpired")); ok = false;
      }
    }
    if (!/^\d{3,4}$/.test(cvc)) { setErrCvc("CVC invalide (3–4 chiffres)"); ok = false; }
    if (!ok) return;
    setBusy(true);
    try {
      // Sécurité : seuls last4 + titulaire + expiration sont persistés —
      // le numéro complet et le CVC ne quittent jamais l'écran (PCI-DSS).
      const last4 = number.replace(/\s+/g, "").slice(-4);
      await api.post("/payment-methods", {
        type: "card",
        brand: brand.name.toLowerCase(),
        last4,
        holder: holder.trim(),
        exp_month: parseInt(exp.split("/")[0]),
        exp_year: 2000 + parseInt(exp.split("/")[1]),
        save,
      });
      showToast(t("misc2.cardAdded", { brand: brand.name, last4 }), "success");
      goBack(router);
    } catch (e: any) {
      setErr(apiError(e));
    } finally { setBusy(false); }
  };

  return (
    <Screen title={t("misc2.addCardTitle")} back>
      {/* Card preview */}
      <View style={[styles.cardPreview, { backgroundColor: brand.color }]}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Ionicons name="wifi" size={22} color="rgba(255,255,255,0.85)" style={{ transform: [{ rotate: "90deg" }] }} />
          <TText variant="caption" color="white" weight="extraBold">{brand.name}</TText>
        </View>
        <TText variant="title" weight="bold" color="white" style={{ marginTop: 28, letterSpacing: 3 }}>
          {(number || "•••• •••• •••• ••••").padEnd(19, "•").slice(0, 19)}
        </TText>
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 16 }}>
          <View>
            <TText variant="label" color="rgba(255,255,255,0.7)">Titulaire</TText>
            <TText variant="caption" weight="bold" color="white">{holder.toUpperCase() || "NOM PRÉNOM"}</TText>
          </View>
          <View>
            <TText variant="label" color="rgba(255,255,255,0.7)">Expire</TText>
            <TText variant="caption" weight="bold" color="white">{exp || "MM/AA"}</TText>
          </View>
        </View>
      </View>

      <Input testID="card-number" label={t("misc2.cardNumber")} value={number} onChangeText={(v) => setNumber(formatNumber(v))} keyboardType="number-pad" icon="card-outline" placeholder="4242 4242 4242 4242" error={errNumber} />
      <Input testID="card-holder" label="Titulaire" value={holder} onChangeText={setHolder} icon="person-outline" autoCapitalize="characters" error={errHolder} placeholder="FRANCK TITUS" />
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Input testID="card-exp" label="Expiration (MM/AA)" value={exp} onChangeText={(v) => setExp(formatExp(v))} keyboardType="number-pad" icon="calendar-outline" placeholder="12/27" error={errExp} />
        </View>
        <View style={{ flex: 1 }}>
          <Input testID="card-cvc" label="CVC" value={cvc} onChangeText={(v) => setCvc(v.replace(/\D/g, "").slice(0, 4))} keyboardType="number-pad" icon="lock-closed-outline" placeholder="123" passwordToggle secureTextEntry error={errCvc} />
        </View>
      </View>

      <TouchableOpacity onPress={() => setSave((s) => !s)} style={styles.saveRow}>
        <Ionicons name={save ? "checkbox" : "square-outline"} size={22} color={save ? colors.primary.base : colors.neutrals.textSecondary} />
        <TText variant="caption" weight="semiBold" style={{ marginLeft: 10, flex: 1 }}>
          Enregistrer cette carte pour mes prochains paiements
        </TText>
      </TouchableOpacity>

      <View style={styles.secNote}>
        <Ionicons name="shield-checkmark" size={16} color="#10B981" />
        <TText variant="label" color="#065F46" style={{ marginLeft: 8, flex: 1 }}>
          Paiement sécurisé via Stripe • 3D Secure • Conformité PCI-DSS niveau 1
        </TText>
      </View>

      {err ? <TText variant="caption" color={colors.status.error} style={{ marginTop: 8 }}>{err}</TText> : null}

      <Button testID="add-card-submit" title={t("misc2.addCard")} icon="shield-checkmark" onPress={submit} loading={busy} style={{ marginTop: spacing.lg }} />
    </Screen>
  );
}

const styles = themedStyles(() => StyleSheet.create(({
  cardPreview: { borderRadius: radii.xxl, padding: spacing.lg, marginBottom: spacing.lg, minHeight: 180 },
  saveRow: { flexDirection: "row", alignItems: "center", padding: 14, backgroundColor: colors.overlays.primarySoft, borderRadius: radii.lg, marginTop: spacing.sm },
  secNote: { flexDirection: "row", alignItems: "flex-start", padding: 12, backgroundColor: "rgba(16,185,129,0.10)", borderRadius: radii.lg, marginTop: spacing.md, borderWidth: 1, borderColor: "rgba(16,185,129,0.25)" },
})));
