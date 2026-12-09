import React from "react";
import { Tabs, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { View, TouchableOpacity, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemedPaybidColors } from "../../../src/themeContext";
import { t, useLocale } from "../../../src/i18n";
function Icon({ name, color }: { name: any; color: string }) {
  return <Ionicons name={name} size={22} color={color} />;
}

export default function PaybidTabsLayout() {
  useLocale((s) => s.locale); // re-render au changement de langue
  const paybidColors = useThemedPaybidColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const safeBottom = Math.max(insets.bottom, 8);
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
      {/* Maquette : Enchères en tab dédié (était intégré dans Transferts) */}
      <Tabs.Screen name="auctions" options={{ title: t("objUi.auctions"), tabBarIcon: ({ color }) => <Icon name="flash-outline" color={color} /> }} />
      {/* Portefeuille / Gestion / Gains : accessibles via Profil et tuiles accueil */}
      <Tabs.Screen name="wallet" options={{ href: null }} />
      <Tabs.Screen name="account" options={{ href: null }} />
      <Tabs.Screen name="earnings" options={{ href: null }} />
      <Tabs.Screen name="profile" options={{ title: t("tabs.paybidProfile"), tabBarIcon: ({ color }) => <Icon name="person-outline" color={color} /> }} />
    </Tabs>
    {/* FAB scan central — élément signature de la maquette */}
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
    </View>
  );
}
