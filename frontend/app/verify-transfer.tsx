import React, { useState } from "react";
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
  const colors = useThemedColors();
  const router = useRouter();
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);

  const verify = async () => {
    const trimmed = (ref || "").trim();
    if (!trimmed) {
      showToast("Référence requise — Saisissez la référence ou l'ID du transfert.", "error");
      return;
    }
    setBusy(true);
    try {
      // 1) Try direct GET (en cas de match exact d'ID)
      try {
        // __silent : un 404 est ATTENDU ici (la ref n'est pas un ID) — sans
        // cela l'intercepteur toastait « introuvable » juste avant que la
        // recherche par référence réussisse.
        const { data } = await api.get(`/transfers/${trimmed}`, { __silent: true } as any);
        if (data?.id) {
          router.replace({ pathname: "/transfer/[id]", params: { id: data.id } } as any);
          return;
        }
      } catch {}
      // 2) Sinon chercher dans la liste (par référence terminale)
      const { data } = await api.get("/transfers", { __silent: true } as any);
      const found = (data || []).find((t: any) => (t.id === trimmed) || (t.reference && t.reference.toUpperCase().includes(trimmed.toUpperCase())));
      if (found) {
        router.replace({ pathname: "/transfer/[id]", params: { id: found.id } } as any);
      } else {
        showToast("Introuvable — Aucun transfert trouvé avec cette référence dans votre compte.", "error");
      }
    } catch (e: any) {
      showToast(e?.response?.data?.detail || "Vérification impossible", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="Vérifier un transfert" back hero>
      <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: spacing.lg }}>
        Saisissez la référence (ex : SB-XXXXXX) ou l&apos;identifiant complet du transfert pour consulter son état actuel.
      </TText>
      <Input
        testID="verify-ref"
        label="Référence ou ID"
        value={ref}
        onChangeText={setRef}
        icon="pricetag-outline"
        autoCapitalize="characters"
        placeholder="SB-XXXXXX ou ID complet"
      />
      <Button testID="verify-submit" title="Vérifier" icon="search" onPress={verify} loading={busy} style={{ marginTop: spacing.lg }} />
    </Screen>
  );
}

const styles = StyleSheet.create({});
