import React from "react";
import { t, useLocale } from "../src/i18n";
import { HubScreen, HubItem } from "../src/components/HubScreen";

export default function ProfileLoyalty() {
  useLocale((st) => st.locale);
  const items: HubItem[] = [
    { icon: "gift-outline", label: t("hubs.loyalReferral"), description: t("hubs.loyalReferralDesc"), route: "/referral", tint: "#EC4899" },
    { icon: "trophy-outline", label: t("hubs.loyalProgram"), description: t("hubs.loyalProgramDesc"), route: "/loyalty", tint: "#F59E0B" },
    { icon: "star-outline", label: t("hubs.loyalRatings"), description: t("hubs.loyalRatingsDesc"), route: "/ratings", tint: "#8B5CF6" },
  ];
  return <HubScreen title={t("hubs.loyalTitle")} items={items} />;
}
