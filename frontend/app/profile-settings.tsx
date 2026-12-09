import Constants from "expo-constants";
import React from "react";
import { t, useLocale } from "../src/i18n";
import { HubScreen, HubItem } from "../src/components/HubScreen";

const APP_VARIANT = Constants.expoConfig?.extra?.appVariant;
const APP_PRIMARY_NAVY = APP_VARIANT === "paybid" ? "#54280f" : "#022a6b";


export default function ProfileSettings() {
  useLocale((st) => st.locale);
  const items: HubItem[] = [
    { icon: "shield-outline", label: t("hubs.setSecurity"), description: t("hubs.setSecurityDesc"), route: "/security", tint: "#EF4444" },
    { icon: "options-outline", label: t("hubs.setPrefs"), description: t("hubs.setPrefsDesc"), route: "/preferences", tint: APP_PRIMARY_NAVY },
    { icon: "notifications", label: t("hubs.setNotifs"), description: t("hubs.setNotifsDesc"), route: "/notifications-settings", tint: "#F59E0B" },
    { icon: "trophy-outline", label: "Fidélité et récompenses", description: "Niveau, points et avantages du compte", route: "/profile-loyalty", tint: APP_PRIMARY_NAVY },
    // /documents et /transfer-statuses existaient mais étaient orphelins —
    // aucun écran ne menait à eux.
    { icon: "document-text-outline", label: "Documents légaux", description: "CGU, confidentialité, mentions, remboursement", route: "/documents", tint: "#6366F1" },
    { icon: "list-circle-outline", label: "Statuts de transfert", description: "Comprendre chaque état d'un transfert", route: "/transfer-statuses", tint: "#0EA5E9" },
  ];

  return <HubScreen title={t("hubs.setTitle")} items={items} />;
}
