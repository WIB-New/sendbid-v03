import { Tabs } from "expo-router";
import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fontFamily } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
import { t, useLocale } from "../../src/i18n";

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
        <Tabs.Screen
          name="index"
          options={{
            title: t("tabs.home"),
            tabBarIcon: ({ color, size }) => <Ionicons name="home-outline" size={size} color={color} />,
          }}
        />
        {/* Envoyer / Recevoir : écrans routables mais hors barre —
            navigation utilisateur allégée à 3 onglets (Accueil/Wallet/Profil) */}
        <Tabs.Screen name="transfers" options={{ href: null }} />
        <Tabs.Screen name="receive" options={{ href: null }} />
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
      {/* Les alertes de vérification ne sont plus des pop-ups automatiques :
          elles s'affichent en bandeau en haut de l'accueil (VerificationBanners).
          La popup OTP reste disponible via VerificationReminder (app/_layout.tsx)
          et s'ouvre au clic sur le bandeau. */}
    </View>
  );
}
