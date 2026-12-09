import React from "react";
import { t, useLocale } from "../src/i18n";
import { HubScreen, HubItem } from "../src/components/HubScreen";
import { useThemedColors } from "../src/themeContext";

export default function ProfileTransfers() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const items: HubItem[] = [
    { icon: "swap-horizontal-outline", label: "Historique des transferts", description: "Transferts envoyés, reçus et en cours", route: "/(tabs)/transfers", tint: colors.primary.base },
    { icon: "people-outline", label: "Bénéficiaires", description: "Consulter et gérer vos bénéficiaires", route: "/beneficiaries", tint: colors.primary.base },
    { icon: "speedometer-outline", label: "Limites de transfert", description: "Consulter les limites applicables à votre compte", route: "/limits", tint: colors.primary.base },
    { icon: "shield-checkmark-outline", label: "Plafonds de paiement", description: "Consulter vos plafonds et leur consommation", route: "/payment-caps", tint: colors.primary.base },
    { icon: "calendar-outline", label: "Transferts programmés", description: "Consulter vos programmations existantes", route: "/scheduled-transfers", tint: colors.primary.base },
  ];
  return <HubScreen title={t("ops.manageTransfers")} items={items} />;
}
