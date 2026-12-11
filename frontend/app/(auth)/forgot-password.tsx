import React, { useState } from "react";
import { t, useLocale } from "../../src/i18n";
import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { goBack } from "../../src/utils/goBack";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { api, apiError } from "../../src/api";
import { colors, spacing } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
export default function ForgotPassword() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setLoading(true);
    setErr(null);
    try {
      const { data } = await api.post("/auth/forgot-password", { email }, { __silent: true } as any);
      // delivered=false = compte existant mais envoi email impossible côté serveur
      if (data.delivered === false) {
        setErr(t("clean.emailNotSent"));
        return;
      }
      setSent(true);
      setToken(data.dev_reset_token || null);
    } catch (e: any) {
      setErr(apiError(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen title={t("auth2.forgotTitle")} back>
      <TText variant="title" weight="extraBold" style={{ marginTop: spacing.md }}>
        Réinitialisation
      </TText>
      <TText variant="body" color={colors.neutrals.textSecondary} style={{ marginBottom: spacing.xl }}>
        Nous vous enverrons un lien valide 10 minutes.
      </TText>

      <Input testID="forgot-email" label="Email" value={email} onChangeText={setEmail} icon="mail-outline" keyboardType="email-address" autoCapitalize="none" placeholder="vous@exemple.com" />

      {err ? <TText variant="caption" color={colors.status.error} style={{ marginBottom: spacing.sm }}>{err}</TText> : null}

      {sent ? (
        <View style={{ backgroundColor: colors.overlays.successSoft, padding: spacing.md, borderRadius: 12, marginBottom: spacing.lg }}>
          <TText variant="caption" weight="bold" color={colors.status.success}>
            Si ce compte existe, un lien de réinitialisation a été envoyé
          </TText>
          <TText variant="caption" color={colors.neutrals.textSecondary}>
            Consultez votre boîte mail (et les spams). Lien valide 10 minutes.
          </TText>
          {token ? (
            <Button
              testID="forgot-use-token"
              title={t("auth3.useLinkDev")}
              variant="outline"
              style={{ marginTop: spacing.md }}
              onPress={() => router.replace({ pathname: "/(auth)/reset-password", params: { token } })}
            />
          ) : null}
        </View>
      ) : (
        // Maquette : "Retour" + "Envoyer le lien" côte à côte
        // minWidth: 0 — la pilule a minWidth: 180 qui empêche flex: 1 de
        // rétrécir et fait déborder le row hors écran sur les petits Android.
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Button
            testID="forgot-back"
            title="Retour"
            icon="chevron-back"
            variant="outline"
            fullWidth={false}
            style={{ flex: 1, minWidth: 0, paddingHorizontal: 10 }}
            onPress={() => goBack(router, "/(auth)/login")}
          />
          <Button
            testID="forgot-submit"
            title={t("auth3.sendLink")}
            onPress={submit}
            loading={loading}
            disabled={!email}
            fullWidth={false}
            style={{ flex: 1, minWidth: 0, paddingHorizontal: 10 }}
          />
        </View>
      )}

      {/* Comment ça marche — étapes numérotées (maquette) */}
      <View style={{ marginTop: spacing.xl, backgroundColor: colors.neutrals.surface, borderRadius: 16, borderWidth: 1, borderColor: colors.neutrals.border, padding: spacing.md }}>
        <TText variant="label" weight="extraBold" style={{ marginBottom: spacing.sm }}>{t("auth3.howItWorks")}</TText>
        {[
          "Saisissez l'email de votre compte.",
          "Ouvrez le lien reçu, valide 10 minutes.",
          "Choisissez un nouveau mot de passe.",
        ].map((s, i) => (
          <View key={i} style={{ flexDirection: "row", alignItems: "center", marginVertical: 5 }}>
            <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: colors.overlays.successSoft, alignItems: "center", justifyContent: "center", marginRight: 10 }}>
              <TText variant="caption" weight="extraBold" color={colors.status.success}>{i + 1}</TText>
            </View>
            <TText variant="caption" color={colors.neutrals.textSecondary} style={{ flex: 1 }}>{s}</TText>
          </View>
        ))}
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.neutrals.border }}>
          <Ionicons name="information-circle-outline" size={15} color={colors.neutrals.textTertiary} />
          <TText variant="caption" color={colors.neutrals.textTertiary} style={{ marginLeft: 6, flex: 1 }}>
            Rien reçu ? Vérifiez vos courriers indésirables.
          </TText>
        </View>
      </View>
    </Screen>
  );
}
