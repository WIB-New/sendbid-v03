import React, { useEffect, useState } from "react";
import { ActivityIndicator, View, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { goBack } from "../utils/goBack";
import { api } from "../api";
import { useAuth } from "../store";
import { TText } from "./TText";
import { useThemedPaybidColors } from "../themeContext";
import { spacing } from "../theme";

/**
 * OperatorGate — bloque l'accès aux écrans d'opération pour les profils de
 * supervision en lecture seule (agent_type "controller" / "partner").
 * Même règle que le backend (`require_agent_operator`) : ces profils
 * supervisent mais n'encaissent, ne décaissent et ne déclarent rien.
 */
export function OperatorGate({ children }: { children: React.ReactNode }) {
  const paybidColors = useThemedPaybidColors();
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const [agentType, setAgentType] = useState<string | null>((user as any)?.agent_type || null);
  const [checked, setChecked] = useState(!!(user as any)?.agent_type);

  useEffect(() => {
    if (checked) return;
    api.get("/agent/me", { __silent: true } as any)
      .then((r) => setAgentType(r.data?.agent?.agent_type || "own"))
      .catch(() => setAgentType("own"))
      .finally(() => setChecked(true));
  }, [checked]);

  if (!checked) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: paybidColors.neutrals.background, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator color={paybidColors.primary.base} />
      </SafeAreaView>
    );
  }

  if (["controller", "partner"].includes(agentType || "")) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: paybidColors.neutrals.background }} edges={["top", "bottom"]}>
        <View style={{ flexDirection: "row", alignItems: "center", padding: spacing.lg }}>
          <TouchableOpacity onPress={() => goBack(router)} style={{ padding: 6 }}>
            <Ionicons name="chevron-back" size={24} color={paybidColors.neutrals.textPrimary} />
          </TouchableOpacity>
        </View>
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center", padding: spacing.xl }}>
          <Ionicons name="eye-outline" size={44} color={paybidColors.neutrals.textTertiary} />
          <TText variant="subtitle" weight="extraBold" align="center" style={{ marginTop: 14 }}>Accès réservé aux opérateurs</TText>
          <TText variant="caption" color={paybidColors.neutrals.textSecondary} align="center" style={{ marginTop: 6 }}>
            Votre profil permet la supervision en lecture seule — les opérations de caisse sont réalisées par les guichets et le responsable.
          </TText>
        </View>
      </SafeAreaView>
    );
  }

  return <>{children}</>;
}
