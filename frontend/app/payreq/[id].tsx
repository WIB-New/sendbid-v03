/**
 * /payreq/[id] — Route publique des liens de demande de paiement.
 *
 * Le QR/lien partagé (sendbid.app/payreq/{id}) atterrit ici sur le web ou
 * via deep-link, puis redirige vers l'écran de confirmation du payeur.
 * L'auth est gérée par la garde globale : un non-connecté passe par le
 * login puis revient sur la demande.
 */
import React, { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";

export default function PayReqRedirect() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  useEffect(() => {
    if (id) {
      router.replace({ pathname: "/wallet/pay-request/[id]", params: { id: String(id) } } as any);
    } else {
      router.replace("/(tabs)/wallet" as any);
    }
  }, [id]);
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <ActivityIndicator size="large" />
    </View>
  );
}
