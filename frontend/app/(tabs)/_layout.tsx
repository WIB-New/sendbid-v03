import { Tabs } from "expo-router";
import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fontFamily } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
import { t, useLocale } from "../../src/i18n";
import FirstLoginVerificationGuard from "../../src/components/FirstLoginVerificationGuard";

export default function TabsLayout() {
  useLocale((s) => s.locale);
  const colors = useThemedColors();
  const insets = useSafeAreaInsets();
  // Tab bar : 60 (contenu) + insets.bottom (safe area) pour iPhone à encoche.
  const tabBarHeight = 60 + Math.max(insets.bottom, 8);
  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.primary.base,
          tabBarInactiveTintColor: colors.neutrals.textTertiary,
          tabBarStyle: {
            backgroundColor: colors.neutrals.surface,
            borderTopColor: colors.neutrals.border,
            height: tabBarHeight,
            paddingTop: 8,
            paddingBottom: Math.max(insets.bottom, 8),
          },
          tabBarLabelStyle: { fontFamily: fontFamily.semiBold, fontSize: 11 },
        }}
      >
        {/* Dashboard — landing post-login, retiré de la barre (refonte D3-16 :
            navigation allégée Envoyer / Recevoir / Wallet / Profil) */}
        <Tabs.Screen name="index" options={{ href: null }} />
        <Tabs.Screen
          name="transfers"
          options={{
            title: t("tabs.send"),
            tabBarIcon: ({ color, size }) => <Ionicons name="paper-plane-outline" size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="receive"
          options={{
            title: t("tabs.receive"),
            tabBarIcon: ({ color, size }) => <Ionicons name="qr-code-outline" size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="wallet"
          options={{
            title: t("tabs.wallet"),
            tabBarIcon: ({ color, size }) => <Ionicons name="wallet-outline" size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: t("tabs.profile"),
            tabBarIcon: ({ color, size }) => <Ionicons name="person-circle-outline" size={size} color={color} />,
          }}
        />
      </Tabs>
      {/* v7 — Procédure de vérification post-1ère-connexion (popup + bannière de rappel) */}
      <FirstLoginVerificationGuard />
      {/* Note : VerificationReminder (rappel quotidien) est monté dans app/_layout.tsx
          pour être visible sur TOUTES les pages (tabs + stack). */}
    </View>
  );
}
