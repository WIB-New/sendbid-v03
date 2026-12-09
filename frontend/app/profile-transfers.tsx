import React from "react";
import { t, useLocale } from "../src/i18n";
import { HubScreen, HubItem } from "../src/components/HubScreen";
import { useThemedColors } from "../src/themeContext";

export default function ProfileTransfers() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const items: HubItem[] = [
    { icon: "swap-horizontal-outline", label: t("objUi.transferHistory"), description: t("objUi.transfersSentReceived"), route: "/(tabs)/transfers", tint: colors.primary.base },
    { icon: "people-outline", label: t("objUi.beneficiaries"), description: t("objUi.manageBeneficiaries"), route: "/beneficiaries", tint: colors.primary.base },
    { icon: "speedometer-outline", label: t("objUi.transferLimits"), description: t("objUi.viewLimits"), route: "/limits", tint: colors.primary.base },
    { icon: "shield-checkmark-outline", label: t("objUi.paymentCaps"), description: t("objUi.viewCaps"), route: "/payment-caps", tint: colors.primary.base },
    { icon: "calendar-outline", label: t("objUi.scheduledTransfers"), description: "Consulter vos programmations existantes", route: "/scheduled-transfers", tint: colors.primary.base },
  ];
  return <HubScreen title={t("ops.manageTransfers")} items={items} />;
}
