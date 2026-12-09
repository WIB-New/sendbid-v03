import React, { useEffect, useState } from "react";
import { Tabs, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { View, TouchableOpacity, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemedPaybidColors } from "../../../src/themeContext";
import { t, useLocale } from "../../../src/i18n";
import { api } from "../../../src/api";
import { useAuth } from "../../../src/store";
function Icon({ name, color }: { name: any; color: string }) {
  return <Ionicons name={name} size={22} color={color} />;
}

// Rôles de supervision : seuls eux voient l'onglet « Gestion ».
const MONITOR_TYPES = ["super_agent", "agency", "controller", "partner"];
const MONITOR_ROLES = ["super_agent", "agency_manager", "agent_admin"];
// Contrôleur / partenaire : supervision seule — pas d'enchères ni de scan.
const VIEW_ONLY_TYPES = ["controller", "partner"];

export default function PaybidTabsLayout() {
  useLocale((s) => s.locale); // re-render au changement de langue
  const paybidColors = useThemedPaybidColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const safeBottom = Math.max(insets.bottom, 8);
  const user = useAuth((s) => s.user);
  const [agentType, setAgentType] = useState<string>((user as any)?.agent_type || "");
  useEffect(() => {
    api.get("/agent/me", { __silent: true } as any)
      .then((r) => setAgentType(r.data?.agent?.agent_type || ""))
      .catch(() => {});
  }, []);

  const isMonitor = MONITOR_TYPES.includes(agentType) || MONITOR_ROLES.includes((user as any)?.role);
  const viewOnly = VIEW_ONLY_TYPES.includes(agentType);
  // 5 onglets quand « Gestion » s'affiche → le FAB central couvrirait l'onglet
  // du milieu : il est masqué (le scan reste via la tuile « Scanner QR » d'accueil).
  const showFab = !isMonitor;

  return (
    <View style={{ flex: 1 }}>
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: paybidColors.primary.base,
        tabBarInactiveTintColor: paybidColors.neutrals.textTertiary,
        tabBarStyle: {
          backgroundColor: paybidColors.neutrals.surface,
          borderTopColor: paybidColors.neutrals.border,
          height: 56 + safeBottom,
          paddingTop: 6,
          paddingBottom: safeBottom,
        },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t("tabs.paybidHome"), tabBarIcon: ({ color }) => <Icon name="home-outline" color={color} /> }} />
      <Tabs.Screen name="transfers" options={{ title: t("tabs.paybidTransfers"), tabBarIcon: ({ color }) => <Icon name="swap-horizontal" color={color} /> }} />
      {/* Enchères : masqué pour contrôleur/partenaire (ne peuvent pas enchérir) */}
      <Tabs.Screen name="auctions" options={{ href: viewOnly ? null : undefined, title: t("objUi.auctions"), tabBarIcon: ({ color }) => <Icon name="flash-outline" color={color} /> }} />
      {/* Gestion : réservé aux rôles de supervision (responsable, contrôleur, partenaire) */}
      <Tabs.Screen name="account" options={{ href: isMonitor ? undefined : null, title: "Gestion", tabBarIcon: ({ color }) => <Icon name="business-outline" color={color} /> }} />
      {/* Portefeuille / Gains : accessibles via Profil et tuiles accueil */}
      <Tabs.Screen name="wallet" options={{ href: null }} />
      <Tabs.Screen name="earnings" options={{ href: null }} />
      <Tabs.Screen name="profile" options={{ title: t("tabs.paybidProfile"), tabBarIcon: ({ color }) => <Icon name="person-outline" color={color} /> }} />
    </Tabs>
    {/* FAB scan central — élément signature de la maquette (opérateurs) */}
    {showFab ? (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { justifyContent: "flex-end", alignItems: "center" }]}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Scanner un QR"
        onPress={() => router.push("/paybid/scan" as any)}
        activeOpacity={0.85}
        style={{
          position: "absolute",
          bottom: safeBottom + 18,
          alignSelf: "center",
          width: 56,
          height: 56,
          borderRadius: 28,
          backgroundColor: paybidColors.accent.base,
          alignItems: "center",
          justifyContent: "center",
          shadowColor: "#000",
          shadowOpacity: 0.25,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 4 },
          elevation: 8,
        }}
      >
        <Ionicons name="scan" size={26} color="white" />
      </TouchableOpacity>
    </View>
    ) : null}
    </View>
  );
}
