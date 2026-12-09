import React, { useState } from "react";
import { t, useLocale } from "../src/i18n";
import { showToast } from "../src/toastBus";
import { View, StyleSheet } from "react-native";
import { useRouter } from "expo-router";
import { Screen } from "../src/components/Screen";
import { TText } from "../src/components/TText";
import { Input } from "../src/components/Input";
import { Button } from "../src/components/Button";
import { api } from "../src/api";
import { colors, spacing } from "../src/theme";
import { useThemedColors } from "../src/themeContext";
// Vérifier un transfert — Le client peut entrer une référence pour suivre/vérifier l'état d'un transfert.
export default function VerifyTransfer() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const router = useRouter();
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);

  const verify = async () => {
    const trimmed = (ref || "").trim();
    if (!trimmed) {
      showToast(t("verifyTx.refRequired"), "error");
      return;
    }
    setBusy(true);
    try {
      // GET /transfers/{id} matche l'ID OU la référence côté serveur — plus
      // besoin de télécharger toute la liste pour trouver par référence.
      // __silent : un 404 est ATTENDU (référence inconnue) — toast local.
      const { data } = await api.get(`/transfers/${trimmed}`, { __silent: true } as any);
      if (data?.id) {
        router.replace({ pathname: "/transfer/[id]", params: { id: data.id } } as any);
      } else {
        showToast(t("verifyTx.notFound"), "error");
      }
    } catch (e: any) {
      if (e?.response?.status === 404) showToast(t("verifyTx.notFound"), "error");
      else showToast(e?.response?.data?.detail || "Vérification impossible", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title={t("verifyTx.title")} back hero>
      <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: spacing.lg }}>
        Saisissez la référence (ex : SB-XXXXXX) ou l&apos;identifiant complet du transfert pour consulter son état actuel.
      </TText>
      <Input
        testID="verify-ref"
        label={t("verifyTx.refOrId")}
        value={ref}
        onChangeText={setRef}
        icon="pricetag-outline"
        autoCapitalize="characters"
        placeholder="SB-XXXXXX ou ID complet"
      />
      <Button testID="verify-submit" title={t("verifyTx.verify")} icon="search" onPress={verify} loading={busy} style={{ marginTop: spacing.lg }} />
    </Screen>
  );
}

const styles = StyleSheet.create({});
