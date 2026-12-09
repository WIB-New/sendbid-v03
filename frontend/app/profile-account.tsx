import Constants from "expo-constants";
import React, { useState } from "react";
import { t, useLocale } from "../src/i18n";
import { Platform } from "react-native";
import ConfirmModal from "../src/components/ConfirmModal";
import { useRouter } from "expo-router";
import { useAuth } from "../src/store";
import { HubScreen, HubItem } from "../src/components/HubScreen";
import { api, apiError } from "../src/api";
import { showToast } from "../src/toastBus";

const APP_VARIANT = Constants.expoConfig?.extra?.appVariant;
const APP_PRIMARY_NAVY = APP_VARIANT === "paybid" ? "#54280f" : "#022a6b";


export default function ProfileAccount() {
  useLocale((st) => st.locale);
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const router = useRouter();
  const isCorporate = (user as any)?.account_type === "corporate" || (user as any)?.is_corporate === true;

  const [confirmDel, setConfirmDel] = useState(false);
  const [busy, setBusy] = useState(false);
  const confirmDelete = () => setConfirmDel(true);
  const doDelete = async () => {
    setBusy(true);
    try {
      const { data } = await api.post("/auth/rgpd/delete-account");
      showToast(data?.message || "Demande de suppression enregistrée — votre compte sera supprimé sous 7 jours.", "success");
      await logout();
      router.replace("/welcome");
    } catch (e: any) {
      setBusy(false); setConfirmDel(false);
      showToast(apiError(e) || "La suppression a échoué — réessayez.", "error");
    }
  };



  const items: HubItem[] = [
    { icon: "person-circle-outline", label: "Mes informations personnelles", description: t("objUi.nameEmailPhone"), route: "/personal-info", tint: APP_PRIMARY_NAVY },
    isCorporate
      ? { icon: "business-outline", label: t("objUi.kycCorporate"), description: t("objUi.corporateKycDesc"), route: "/kyc/corporate", tint: "#8B5CF6" }
      : { icon: "shield-checkmark-outline", label: t("objUi.kycVerification"), description: t("objUi.identityKycDesc"), route: "/kyc", tint: "#10B981" },
    { icon: "notifications-outline", label: t("objUi.notifsReceived"), description: t("objUi.notifHistory"), route: "/notifications", tint: "#F59E0B" },
    // Données personnelles / RGPD — l'écran existait mais était orphelin :
    // aucune entrée ne menait à /profile-rgpd (export + suppression).
    { icon: "document-lock-outline", label: t("objUi.privacyRgpd"), description: t("objUi.exportForget"), route: "/profile-rgpd", tint: "#6366F1" },
    { icon: "trash-outline", label: "Supprimer mon compte", description: t("objUi.rgpdIrreversible"), onPress: confirmDelete, tint: "#EF4444", danger: true },
  ];

  return (
    <>
      <HubScreen title="Mon compte" items={items} />
      {/* Maquette « Supprimer mon compte » — modale centrée designée,
          pas la boîte système window.confirm */}
      <ConfirmModal
        visible={confirmDel}
        title="Supprimer mon compte"
        message="Suppression définitive : tous vos transferts seront annulés et votre compte sera supprimé sous 7 jours conformément au RGPD."
        confirmLabel="Supprimer"
        icon="trash-outline"
        danger
        busy={busy}
        onConfirm={doDelete}
        onCancel={() => setConfirmDel(false)}
      />
    </>
  );
}
