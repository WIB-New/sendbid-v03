import React, { useEffect, useState } from "react";
import { showToast } from "../src/toastBus";
import { t, useLocale, localeTag } from "../src/i18n";
import { View, StyleSheet, TouchableOpacity, ActivityIndicator } from "react-native";
import { confirmAction } from "../src/confirm";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../src/components/Screen";
import { TText } from "../src/components/TText";
import { Card } from "../src/components/Card";
import { useAuth } from "../src/store";
import { api } from "../src/api";
import { colors, spacing, radii, themedStyles } from "../src/theme";
import { useThemedColors } from "../src/themeContext";
import { currencyLabel } from "../src/utils/money";

// Libellés/icônes = présentation ; les MONTANTS viennent de GET /limits
// (services/settings côté serveur — plus de valeurs codées en dur).
const TIER_META = () => [
  { label: t("objUi.unverified"), color: colors.neutrals.textSecondary, icon: "person-outline" as const, note: "Compte non vérifié — limites minimales" },
  { label: "Niveau Bronze", color: "#CD7F32", icon: "ribbon-outline" as const, note: "Auto-déclaration validée instantanément" },
  { label: "Niveau Or", color: colors.accent.base, icon: "shield-checkmark-outline" as const, note: "Pièce d'identité scannée + selfie via Didit" },
  { label: "Niveau Platine", color: colors.primary.base, icon: "medal-outline" as const, note: "KYC renforcé — preuve d'adresse + revenus vérifiés" },
];

const METHOD_META: Record<string, { label: string; icon: string }> = {
  card:   { label: "Carte bancaire",   icon: "card-outline" },
  paypal: { label: "PayPal",           icon: "logo-paypal" },
  momo:   { label: "Mobile Money",     icon: "phone-portrait-outline" },
  cash:   { label: "Espèces (agent)",  icon: "cash-outline" },
};

export default function Limits() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const user = useAuth((s) => s.user);
  const wallet = useAuth((s) => s.wallet);
  const [limits, setLimits] = useState<any>(null);
  const [rate, setRate] = useState(1);
  const ccy = wallet?.currency || "EUR";

  const effectiveTier = limits?.current_tier ?? Math.min(Math.max(user?.kyc_tier ?? 0, 0), 3);
  const meta = TIER_META()[Math.min(effectiveTier, TIER_META().length - 1)];

  useEffect(() => {
    api.get("/limits", { __silent: true } as any).then((r) => setLimits(r.data)).catch(() => {});
  }, []);
  useEffect(() => {
    // Les plafonds sont définis en EUR (règle AML) — on convertit dans la
    // devise du wallet pour l'affichage (FCFA pour un camerounais…).
    const w = wallet?.currency || "EUR";
    if (w !== "EUR") api.get("/transfers/fx-rate", { params: { from_currency: "EUR", to_currency: w }, __silent: true } as any).then((r) => setRate(r?.data?.rate || 1)).catch(() => {});
  }, [wallet]);

  const requestUpgrade = async () => {
    const confirmMsg = "Confirmez-vous votre demande d'augmentation des limites ? Vous recevrez une réponse sous 48h par Email et messagerie interne.";
    const successMsg = "Votre demande a été prise en compte. Vous recevrez une réponse sous 48h par Email et messagerie interne.";
    const submit = async () => {
      try {
        await api.post("/limits/upgrade-request", { requested_tier: Math.min(effectiveTier + 1, 3), reason: "" });
        showToast(successMsg, "success");
      } catch (e: any) {
        showToast(t("clean.cannotSend"), "error");
      }
    };
    confirmAction("Demande d'augmentation", confirmMsg, submit, "Confirmer", "Annuler", undefined, false);
  };

  const capPerTx = limits?.cap_per_tx_eur; // null = illimité (tier 3)

  return (
    <Screen title={t("screens.limits")} back hero>
      <Card>
        <View style={{ alignItems: "center" }}>
          <View style={[styles.iconBox, { backgroundColor: meta.color }]}>
            <Ionicons name={meta.icon} size={28} color="white" />
          </View>
          <TText variant="title" weight="extraBold" align="center" style={{ marginTop: 12 }}>
            Niveau actuel : {meta.label}
          </TText>
          <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 4 }}>
            {meta.note}
          </TText>
        </View>
      </Card>

      <TText variant="subtitle" weight="bold" style={{ marginTop: spacing.lg, marginBottom: 8 }}>
        Vos limites actuelles ({currencyLabel(ccy)})
      </TText>
      {!limits ? (
        <ActivityIndicator color={colors.primary.base} style={{ marginVertical: spacing.lg }} />
      ) : (
        <View style={styles.limitsRow}>
          <LimitCard
            label="Par transfert"
            value={capPerTx == null ? "∞" : Math.round(capPerTx * rate).toLocaleString(localeTag())}
            icon="paper-plane-outline"
          />
          <LimitCard
            label="Niveau KYC"
            value={`T${limits.kyc_tier}`}
            icon="shield-checkmark-outline"
          />
          <LimitCard
            label="Statut"
            value={limits.kyc_status === "verified" || limits.kyc_status === "approved" ? "Vérifié" : "En attente"}
            icon="checkmark-circle-outline"
          />
        </View>
      )}

      {limits?.method_caps ? (
        <>
          <TText variant="subtitle" weight="bold" style={{ marginTop: spacing.lg, marginBottom: 8 }}>
            Plafonds par moyen de paiement ({currencyLabel(ccy)})
          </TText>
          <View style={styles.methodBox}>
            {Object.entries(limits.method_caps).map(([key, m]: [string, any]) => {
              const mm = METHOD_META[key] || { label: key, icon: "wallet-outline" };
              return (
                <View key={key} style={styles.methodRow}>
                  <Ionicons name={mm.icon as any} size={20} color={colors.primary.base} />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <TText variant="caption" weight="extraBold">{mm.label}</TText>
                    <TText variant="label" color={colors.neutrals.textSecondary}>
                      {Math.round(m.per_tx * rate).toLocaleString(localeTag())} / opération · {Math.round(m.daily * rate).toLocaleString(localeTag())} / jour
                    </TText>
                  </View>
                </View>
              );
            })}
          </View>
        </>
      ) : null}

      {/* CTA — Demander une augmentation des limites */}
      <TouchableOpacity testID="limits-upgrade-cta" onPress={requestUpgrade} style={styles.upgradeCard} activeOpacity={0.9}>
        <View style={styles.upgradeIcon}>
          <Ionicons name="trending-up" size={26} color="white" />
        </View>
        <View style={{ flex: 1, marginLeft: 14 }}>
          <TText variant="body" weight="extraBold" color="white">Augmenter mes limites</TText>
          <TText variant="caption" color="rgba(255,255,255,0.9)" style={{ marginTop: 4, lineHeight: 18 }}>
            Demandez une augmentation de vos plafonds. Réponse sous 48h par Email et messagerie interne.
          </TText>
        </View>
        <Ionicons name="chevron-forward" size={22} color="white" />
      </TouchableOpacity>
    </Screen>
  );
}

function LimitCard({ label, value, icon }: { label: string; value: string; icon: any }) {
  return (
    <View style={styles.limitCard}>
      <Ionicons name={icon} size={20} color={colors.primary.base} />
      <TText variant="title" weight="extraBold" style={{ marginTop: 4 }}>{value}</TText>
      <TText variant="caption" color={colors.neutrals.textSecondary}>{label}</TText>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create(({
  iconBox: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center" },
  limitsRow: { flexDirection: "row", gap: 8 },
  limitCard: { flex: 1, backgroundColor: colors.neutrals.surface, padding: spacing.md, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.neutrals.border, alignItems: "center" },
  methodBox: { backgroundColor: colors.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.neutrals.border, padding: spacing.md, gap: 12 },
  methodRow: { flexDirection: "row", alignItems: "center" },
  upgradeCard: { flexDirection: "row", alignItems: "center", backgroundColor: colors.primary.base, borderRadius: radii.xxl, padding: spacing.lg, marginTop: spacing.xl },
  upgradeIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center" },
})));
