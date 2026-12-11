import React, { useState } from "react";
import { t, useLocale } from "../../src/i18n";
import { View, BackHandler, Platform, TouchableOpacity, StyleSheet } from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../src/components/TText";
import { Button } from "../../src/components/Button";
import { api, apiError } from "../../src/api";
import { useAuth } from "../../src/store";
import { markFreshLogin } from "../../src/components/AppLockGate";
import { spacing } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"];

export default function CreatePin() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const router = useRouter();
  const refreshMe = useAuth((s) => s.refreshMe);
  const currentUser = useAuth((s) => s.user);
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [step, setStep] = useState<"create" | "confirm">("create");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const current = step === "create" ? pin : confirm;
  const setCurrent = step === "create" ? setPin : setConfirm;

  // === Spec v7 : OBLIGATOIRE — empêche toute sortie tant que le PIN n'est pas créé ===
  // 1. Hardware back Android : bloqué
  // 2. Web (browser back) : bloqué via popstate
  useFocusEffect(
    React.useCallback(() => {
      const onAndroidBack = () => true; // intercepte (n'autorise pas le retour)
      const sub = BackHandler.addEventListener("hardwareBackPress", onAndroidBack);
      let popListener: any;
      if (Platform.OS === "web" && typeof window !== "undefined") {
        // Push un état "factice" pour intercepter le back
        try { window.history.pushState({ blockBack: true }, ""); } catch {}
        popListener = () => {
          try { window.history.pushState({ blockBack: true }, ""); } catch {}
        };
        window.addEventListener("popstate", popListener);
      }
      return () => {
        sub.remove();
        if (popListener && typeof window !== "undefined") {
          window.removeEventListener("popstate", popListener);
        }
      };
    }, []),
  );

  const press = (k: string) => {
    setErr(null);
    if (k === "back") setCurrent(current.slice(0, -1));
    else if (k && current.length < 6) setCurrent(current + k);
  };

  const goConfirm = () => {
    if (pin.length < 6) return;
    setErr(null);
    setStep("confirm");
  };

  const restart = () => {
    setPin("");
    setConfirm("");
    setStep("create");
    setErr(null);
  };

  const submit = async () => {
    if (pin !== confirm) {
      setErr(t("auth3.pinsMismatch"));
      setConfirm("");
      // Garde l'utilisateur sur cette étape — pas de retour arrière permis
      return;
    }
    setLoading(true);
    setErr(null);
    try {
      await api.post("/auth/create-pin", { pin }, { __silent: true } as any);
      // Empêche AppLockGate de verrouiller l'app immédiatement après la création
      // du PIN (has_pin passe à true → la gate considérerait ça comme un cold start).
      markFreshLogin();
      await refreshMe();
      // PIN créé avec succès → redirection selon le rôle :
      // agent → PAYBID, sinon accueil client SENDBID.
      const role = useAuth.getState().user?.role || (currentUser as any)?.role;
      router.replace(role === "agent" || role === "agent_admin" || role === "super_agent" ? ("/paybid/(tabs)" as any) : "/(tabs)");
    } catch (e: any) {
      setErr(apiError(e));
    } finally {
      setLoading(false);
    }
  };

  const stepActive = step === "create" ? 1 : 2;

  return (
    <View style={{ flex: 1, backgroundColor: "#022a6b" }}>
      <LinearGradient colors={["#022a6b", "#052080", "#022a6b"]} style={styles.header}>
        <SafeAreaView edges={["top"]}>
          <View style={styles.headerTop}>
            {/* Création PIN obligatoire — pas de sortie du flux (spec v7).
                Mais à l'étape confirmation, une flèche retour permet de revenir
                à l'étape 1 pour modifier le PIN saisi (demande boss). */}
            {step === "confirm" ? (
              <TouchableOpacity
                testID="pin-back-to-create"
                onPress={restart}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                accessibilityLabel={t("common.back")}
                style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.14)" }}
              >
                <Ionicons name="chevron-back" size={22} color="white" />
              </TouchableOpacity>
            ) : (
              <View style={{ width: 36 }} />
            )}
            <View style={{ flex: 1 }} />
          </View>
          <View style={styles.headerBody}>
            <View style={styles.iconChip}>
              <Ionicons name="shield-checkmark" size={34} color="white" />
            </View>
            <TText variant="title" weight="extraBold" color="white" align="center" style={{ marginTop: spacing.md }}>
              {step === "create" ? "Créer un code PIN à 6 chiffres" : "Confirmez votre PIN"}
            </TText>
            <TText variant="caption" color="rgba(255,255,255,0.8)" align="center" style={{ marginTop: 4 }}>
              {step === "create" ? "Ce PIN sera utilisé pour valider vos transactions" : "Saisissez à nouveau votre PIN pour confirmer"}
            </TText>
          </View>
        </SafeAreaView>
      </LinearGradient>

      <View style={styles.card}>
        {/* Stepper 1 Créer → 2 Confirmer */}
        <View style={styles.stepper}>
          <TouchableOpacity testID="pin-step-create" onPress={restart} style={styles.stepItem} activeOpacity={0.7}>
            <View style={[styles.stepDot, stepActive >= 1 && styles.stepDotActive, step === "confirm" && styles.stepDotDone]}>
              {step === "confirm" ? (
                <Ionicons name="checkmark" size={13} color="white" />
              ) : (
                <TText variant="caption" weight="bold" color={stepActive >= 1 ? "white" : colors.neutrals.textTertiary}>1</TText>
              )}
            </View>
            <TText variant="caption" weight={step === "create" ? "bold" : "semiBold"} color={step === "create" ? "#022a6b" : colors.neutrals.textSecondary} style={{ marginLeft: 6 }}>
              Créer
            </TText>
          </TouchableOpacity>
          <View style={styles.stepSep} />
          <View style={styles.stepItem}>
            <View style={[styles.stepDot, stepActive >= 2 && styles.stepDotActive]}>
              <TText variant="caption" weight="bold" color={stepActive >= 2 ? "white" : colors.neutrals.textTertiary}>2</TText>
            </View>
            <TText variant="caption" weight={step === "confirm" ? "bold" : "semiBold"} color={step === "confirm" ? "#022a6b" : colors.neutrals.textSecondary} style={{ marginLeft: 6 }}>
              Confirmer
            </TText>
          </View>
        </View>

        {/* 6 ronds PIN — style maquette : rond plein navy = chiffre saisi,
            rond vide = en attente (les chiffres ne s'affichent pas). */}
        <View style={styles.boxesRow}>
          {Array.from({ length: 6 }).map((_, i) => {
            const filled = i < current.length;
            return (
              <View
                key={i}
                testID={`pin-box-${i}`}
                style={[styles.pinDot, filled && styles.pinDotFilled]}
              />
            );
          })}
        </View>

        {err ? <TText variant="caption" color={colors.status.error} align="center" style={{ marginVertical: spacing.sm }}>{err}</TText> : null}

        {/* Pavé numérique */}
        <View style={styles.pad}>
          {KEYS.map((k, idx) => (
            <TouchableOpacity
              key={idx}
              testID={`pin-key-${k || (idx === 9 ? "empty" : "back")}`}
              disabled={!k}
              activeOpacity={0.6}
              onPress={() => press(k)}
              style={[styles.key, !k && { opacity: 0 }, k === "back" && styles.keyDelete]}
            >
              {k === "back" ? (
                <Ionicons name="backspace-outline" size={24} color="#E11D48" />
              ) : (
                <TText weight="extraBold" style={{ fontSize: 22 }} color="#0F172A">{k}</TText>
              )}
            </TouchableOpacity>
          ))}
        </View>

        <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: spacing.md }}>
          Votre PIN est chiffré et stocké en toute sécurité.
        </TText>

        <View style={{ marginTop: spacing.lg, alignItems: "center" }}>
          {step === "create" ? (
            <Button
              testID="pin-continue"
              title="Continuer"
              onPress={goConfirm}
              icon="arrow-forward"
              fullWidth={false}
              disabled={pin.length < 6}
              style={{ backgroundColor: "#10B981", minWidth: "60%" }}
            />
          ) : (
            <Button
              testID="pin-submit"
              title="Confirmer"
              onPress={submit}
              loading={loading}
              icon="checkmark"
              fullWidth={false}
              disabled={confirm.length < 6}
              style={{ backgroundColor: "#10B981", minWidth: "60%" }}
            />
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingBottom: 44 },
  headerTop: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingTop: 6 },
  headerBody: { alignItems: "center", paddingBottom: 8, paddingHorizontal: 24 },
  iconChip: {
    width: 74, height: 74, borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.25)",
    alignItems: "center", justifyContent: "center",
  },
  card: {
    flex: 1, backgroundColor: "#F8FAFC",
    borderTopLeftRadius: 28, borderTopRightRadius: 28, marginTop: -24,
    paddingHorizontal: 24, paddingTop: 24,
  },
  stepper: { flexDirection: "row", alignItems: "center", justifyContent: "center", marginBottom: spacing.xl },
  stepItem: { flexDirection: "row", alignItems: "center" },
  stepDot: {
    width: 24, height: 24, borderRadius: 12,
    backgroundColor: "#E5E7EB", alignItems: "center", justifyContent: "center",
  },
  stepDotActive: { backgroundColor: "#022a6b" },
  stepDotDone: { backgroundColor: "#10B981" },
  stepSep: { width: 24, height: 1.5, backgroundColor: "#D1D5DB", marginHorizontal: 10 },
  boxesRow: { flexDirection: "row", justifyContent: "center", gap: 16 },
  pinDot: {
    width: 18, height: 18, borderRadius: 9,
    backgroundColor: "#FFFFFF", borderWidth: 2, borderColor: "#CBD5E1",
  },
  pinDotFilled: { backgroundColor: "#022a6b", borderColor: "#022a6b" },
  pad: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", marginTop: spacing.xl, gap: 12 },
  key: {
    width: "29%", height: 58, borderRadius: 12,
    backgroundColor: "#FFFFFF",
    alignItems: "center", justifyContent: "center",
    borderWidth: 1, borderColor: "#F1F5F9",
    shadowColor: "#000", shadowOpacity: 0.05, shadowRadius: 4, shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  keyDelete: { backgroundColor: "#FFE4E6", borderColor: "#FECDD3" },
});
