import React, { useEffect, useState } from "react";
import { t, useLocale } from "../src/i18n";
import { View, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../src/components/Screen";
import { TText } from "../src/components/TText";
import { api } from "../src/api";
import { useAuth } from "../src/store";
import { colors, spacing, radii } from "../src/theme";
import { useThemedColors } from "../src/themeContext";
type Cap = { method: string; label: string; icon: any; perTx: number; daily: number; currency: string; note?: string };

// Libellés/icônes par méthode — les montants EUR viennent du serveur
// (/caps → platform_settings, configurables dans le panel admin).
const META: Record<string, { label: string; icon: any; note?: string }> = {
  card: { label: "Carte bancaire (Stripe 3DS)", icon: "card-outline", note: "Paiement sécurisé Stripe — vérification 3DS obligatoire" },
  paypal: { label: "PayPal", icon: "logo-paypal" },
  momo: { label: "Portefeuille mobile (Wave, Orange Money…)", icon: "phone-portrait-outline" },
  cash: { label: "Espèces auprès d'un agent (QR)", icon: "qr-code-outline", note: "Soumis à la disponibilité de l'agent" },
};

// Fallback si /caps indisponible — valeurs par défaut identiques au backend.
const DEFAULT_CAPS: Cap[] = [
  { method: "card", ...META.card, perTx: 500, daily: 1500, currency: "EUR" },
  { method: "paypal", ...META.paypal, perTx: 500, daily: 1500, currency: "EUR" },
  { method: "momo", ...META.momo, perTx: 1000, daily: 3000, currency: "EUR" },
  { method: "cash", ...META.cash, perTx: 2000, daily: 5000, currency: "EUR" },
];

export default function PaymentCaps() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const wallet = useAuth((s) => s.wallet);
  const walletCcy = wallet?.currency || "EUR";
  const [rate, setRate] = useState(1);
  const [caps, setCaps] = useState<Cap[]>(DEFAULT_CAPS);
  useEffect(() => {
    // Plafonds depuis platform_settings — configurables dans /web/admin/settings
    api.get("/caps").then((r) => {
      const items = (r.data?.caps || []).filter((c: any) => META[c.method]);
      if (items.length) {
        setCaps(items.map((c: any) => ({ method: c.method, ...META[c.method], perTx: c.per_tx_eur, daily: c.daily_eur, currency: "EUR" })));
      }
    }).catch(() => {});
    if (walletCcy === "EUR") return;
    api.get("/transfers/fx-rate", { params: { from_currency: "EUR", to_currency: walletCcy }, __silent: true } as any)
      .then((r) => setRate(r?.data?.rate || 1)).catch(() => {});
  }, [walletCcy]);
  const conv = (eur: number) => Math.round(eur * rate).toLocaleString("fr-FR");
  return (
    <Screen title={t("screens.paymentCaps")} back hero>
      <View style={styles.banner}>
        <Ionicons name="information-circle-outline" size={20} color={colors.primary.base} />
        <TText variant="caption" color={colors.primary.base} style={{ flex: 1, marginLeft: 8 }}>
          Ces plafonds s&apos;appliquent par moyen de paiement, indépendamment de votre niveau KYC.
          {walletCcy !== "EUR" ? ` Montants affichés en ${walletCcy} (référence EUR).` : ""}
        </TText>
      </View>

      {caps.map((c) => (
        <View key={c.method} style={styles.row}>
          <View style={styles.icon}>
            <Ionicons name={c.icon} size={22} color={colors.primary.base} />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <TText weight="bold">{c.label}</TText>
            {c.note ? <TText variant="caption" color={colors.neutrals.textSecondary}>{c.note}</TText> : null}
            <View style={{ flexDirection: "row", marginTop: 8, gap: 16 }}>
              <Stat label="Par transaction" value={`${conv(c.perTx)} ${walletCcy}`} />
              <Stat label="Quotidien" value={`${conv(c.daily)} ${walletCcy}`} />
            </View>
          </View>
        </View>
      ))}
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View>
      <TText variant="label" color={colors.neutrals.textTertiary}>{label}</TText>
      <TText variant="caption" weight="bold">{value}</TText>
    </View>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
  banner: { flexDirection: "row", alignItems: "center", padding: spacing.md, backgroundColor: c.overlays.primarySoft, borderRadius: radii.lg, marginBottom: spacing.lg },
  row: { flexDirection: "row", padding: spacing.md, backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, marginBottom: 10 },
  icon: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.overlays.primarySoft, alignItems: "center", justifyContent: "center" },
});
