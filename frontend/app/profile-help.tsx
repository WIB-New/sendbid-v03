import Constants from "expo-constants";
import React from "react";
import { t, useLocale } from "../src/i18n";
import { HubScreen, HubItem } from "../src/components/HubScreen";

const APP_VARIANT = Constants.expoConfig?.extra?.appVariant;
const APP_PRIMARY_NAVY = APP_VARIANT === "paybid" ? "#54280f" : "#022a6b";


export default function ProfileHelp() {
  useLocale((st) => st.locale);
  const items: HubItem[] = [
    { icon: "call-outline", label: t("hubs.helpContact"), description: t("hubs.helpContactDesc"), route: "/contact", tint: APP_PRIMARY_NAVY },
    { icon: "chatbubbles-outline", label: t("hubs.helpFaq"), description: t("hubs.helpFaqDesc"), route: "/support", tint: "#8B5CF6" },
    { icon: "warning-outline", label: t("hubs.helpDisputes"), description: t("hubs.helpDisputesDesc"), route: "/disputes", tint: "#EF4444" },
    { icon: "folder-open-outline", label: t("hubs.helpLegal"), description: t("hubs.helpLegalDesc"), route: "/legal", tint: "#10B981" },
  ];
  return <HubScreen title={t("hubs.helpTitle")} items={items} />;
}
