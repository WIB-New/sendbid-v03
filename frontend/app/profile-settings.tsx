import Constants from "expo-constants";
import React from "react";
import { t, useLocale } from "../src/i18n";
import { HubScreen, HubItem } from "../src/components/HubScreen";

const APP_VARIANT = Constants.expoConfig?.extra?.appVariant;
const APP_PRIMARY_NAVY = APP_VARIANT === "paybid" ? "#54280f" : "#022a6b";


export default function ProfileSettings() {
  useLocale((st) => st.locale);
  const items: HubItem[] = [
    { icon: "shield-outline", label: "Sécurité", description: "Code PIN, mot de passe, biométrie, sessions", route: "/security", tint: "#EF4444" },
    { icon: "options-outline", label: "Préférences", description: "Langue, thème, devise secondaire", route: "/preferences", tint: APP_PRIMARY_NAVY },
    { icon: "notifications", label: "Réglage des notifications", description: "Préférences push, email, SMS", route: "/notifications-settings", tint: "#F59E0B" },
  ];

  return <HubScreen title="Paramètres" items={items} />;
}
