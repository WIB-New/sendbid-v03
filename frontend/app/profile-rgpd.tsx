import Constants from "expo-constants";
import { showToast } from "../src/toastBus";
import React from "react";
import { t, useLocale } from "../src/i18n";
import { Platform, Alert } from "react-native";
import { useRouter } from "expo-router";
import { HubScreen, HubItem } from "../src/components/HubScreen";

const APP_VARIANT = Constants.expoConfig?.extra?.appVariant;
const APP_PRIMARY_NAVY = APP_VARIANT === "paybid" ? "#54280f" : "#022a6b";


export default function ProfileRgpd() {
  useLocale((st) => st.locale);
  const router = useRouter();
  const showAlert = (msg: string) => {
    if (Platform.OS === "web") (window as any).alert(msg);
    else showToast(msg, "info");
  };
  const confirmAsync = (msg: string): Promise<boolean> =>
    new Promise((resolve) => {
      if (Platform.OS === "web") resolve((window as any).confirm(msg));
      else Alert.alert("Supprimer", msg, [
        { text: "Annuler", style: "cancel", onPress: () => resolve(false) },
        { text: "Confirmer", style: "destructive", onPress: () => resolve(true) },
      ]);
    });

  const items: HubItem[] = [
    {
      icon: "download-outline",
      label: "Export des données",
      description: "Recevez une archive de toutes vos données par email",
      tint: APP_PRIMARY_NAVY,
      onPress: async () => {
        try {
          const { api, apiError } = await import("../src/api");
          await api.post("/auth/rgpd/export");
          showAlert("Votre demande d'export RGPD a été enregistrée. Vous recevrez votre archive sous 48h par email.");
        } catch (e: any) {
          const { apiError } = await import("../src/api");
          showAlert(apiError(e));
        }
      },
    },
    {
      icon: "trash-outline",
      label: "Supprimer mon compte",
      description: "Action irréversible — toutes vos données seront supprimées",
      tint: "#EF4444",
      danger: true,
      onPress: async () => {
        const ok = await confirmAsync("Action irréversible. Tous les transferts en cours seront annulés. Confirmer ?");
        if (!ok) return;
        try {
          const { api, apiError } = await import("../src/api");
          await api.post("/auth/rgpd/delete-account", {});
          showAlert("Votre demande de suppression a été enregistrée. Votre compte sera supprimé sous 7 jours conformément au RGPD.");
        } catch (e: any) {
          const { apiError } = await import("../src/api");
          showAlert(apiError(e));
        }
      },
    },
  ];
  return <HubScreen title="RGPD" items={items} hint="Vous disposez d'un droit d'accès, de rectification et de suppression de vos données personnelles." />;
}
