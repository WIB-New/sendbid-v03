import React from "react";
import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemedPaybidColors } from "../../../src/themeContext";
import { paybidColors } from "../../../src/paybidTheme";
import { t, useLocale } from "../../../src/i18n";
function Icon({ name, color }: { name: any; color: string }) {
  return <Ionicons name={name} size={22} color={color} />;
}

export default function PaybidTabsLayout() {
  useLocale((s) => s.locale); // re-render au changement de langue
  const paybidColors = useThemedPaybidColors();
  const insets = useSafeAreaInsets();
  const safeBottom = Math.max(insets.bottom, 8);
  return (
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
      <Tabs.Screen name="index" options={{ title: t("tabs.paybidHome"), tabBarIcon: ({ color }) => <Icon name="home" color={color} /> }} />
      {/* Item 2 — Onglet Offres SUPPRIMÉ du tab bar, intégré dans Transferts */}
      <Tabs.Screen name="auctions" options={{ href: null }} />
      <Tabs.Screen name="transfers" options={{ title: t("tabs.paybidTransfers"), tabBarIcon: ({ color }) => <Icon name="paper-plane" color={color} /> }} />
      {/* Portefeuille retiré de la barre — accessible via Profil → Wallet */}
      <Tabs.Screen name="wallet" options={{ href: null }} />
      {/* "Gestion" retirée de la barre (navigation allégée à 3 onglets :
          Accueil / Transferts / Profil) — l'écran reste routable via
          Profil → "Gestion de l'agence". */}
      <Tabs.Screen name="account" options={{ href: null }} />
      {/* Item 5 — Onglet "Gains" masqué : l'historique des commissions est dans Portefeuille */}
      <Tabs.Screen name="earnings" options={{ href: null }} />
      <Tabs.Screen name="profile" options={{ title: t("tabs.paybidProfile"), tabBarIcon: ({ color }) => <Icon name="person" color={color} /> }} />
    </Tabs>
  );
}
