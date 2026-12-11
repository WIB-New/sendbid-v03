/**
 * UpdateChecker — composant invisible à monter sur l'écran d'accueil des deux
 * apps. Au démarrage, compare la version installée à version.json (repo GitHub)
 * et affiche une carte centrée « Nouvelle version disponible » avec bouton de
 * téléchargement direct de l'APK. Une seule vérification par lancement.
 */
import React, { useEffect, useState } from "react";
import { Linking, Platform, TouchableOpacity, View } from "react-native";
import * as Notifications from "expo-notifications";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import CenteredModal from "./CenteredModal";
import { TText } from "./TText";
import { checkForUpdate, UpdateInfo } from "../appUpdate";
import { spacing, radii } from "../theme";

const DISMISS_KEY = "updatechecker.dismissed";

export default function UpdateChecker({ accent = "#10B981", variant = "sendbid" }: { accent?: string; variant?: "sendbid" | "paybid" }) {
  const [info, setInfo] = useState<UpdateInfo | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await checkForUpdate(variant);
        if (!alive || !res) return;
        // Ne pas re-spammer à chaque ouverture si l'utilisateur a déjà fermé
        // la carte pour CETTE version — il la reverra à la version suivante.
        const dismissed = await AsyncStorage.getItem(DISMISS_KEY);
        if (dismissed === res.latest) return;
        setInfo(res);
        // Notification système locale — visible dans le centre de notifications
        // même si l'utilisateur quitte l'app sans lire la carte. Nécessite la
        // permission notifs (déjà demandée pour le push transactionnel) — sinon
        // silencieux, la carte in-app suffit.
        if (Platform.OS !== "web") {
          try {
            const perm = await Notifications.getPermissionsAsync();
            if (perm.granted) {
              const NOTIF_KEY = "updatechecker.notified";
              const already = await AsyncStorage.getItem(NOTIF_KEY);
              if (already !== res.latest) {
                await Notifications.scheduleNotificationAsync({
                  content: {
                    title: "Mise à jour disponible",
                    body: `La version ${res.latest} est disponible — ouvrez l'app pour la télécharger.`,
                    data: { type: "app_update", url: res.url },
                    sound: "default",
                  },
                  trigger: null,
                });
                await AsyncStorage.setItem(NOTIF_KEY, res.latest);
              }
            }
          } catch {}
        }
      } catch {
        // best-effort : jamais de crash pour une vérification de version
      }
    })();
    return () => { alive = false; };
  }, []);

  if (!info) return null;

  const close = async (remember: boolean) => {
    if (remember) {
      try { await AsyncStorage.setItem(DISMISS_KEY, info.latest); } catch {}
    }
    setInfo(null);
  };

  return (
    <CenteredModal visible onClose={() => close(true)}>
      <View style={{ alignItems: "center", paddingTop: spacing.sm }}>
        <View style={{
          width: 64, height: 64, borderRadius: radii.full,
          backgroundColor: "rgba(16,185,129,0.14)",
          alignItems: "center", justifyContent: "center",
        }}>
          <Ionicons name="cloud-download" size={30} color="#10B981" />
        </View>
        <TText variant="subtitle" weight="extraBold" align="center" style={{ marginTop: spacing.md }}>
          Nouvelle version disponible
        </TText>
        <TText variant="caption" color="#64748B" align="center" style={{ marginTop: 6 }}>
          La version {info.latest} est disponible. Installez-la pour profiter des dernières corrections.
        </TText>
        {info.notes ? (
          <TText variant="caption" color="#64748B" align="center" style={{ marginTop: 8, fontStyle: "italic" }}>
            {info.notes}
          </TText>
        ) : null}
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => { if (info.url) Linking.openURL(info.url).catch(() => {}); }}
          style={{
            marginTop: spacing.lg, backgroundColor: accent, borderRadius: radii.full,
            paddingVertical: 14, paddingHorizontal: 28, alignSelf: "stretch",
            flexDirection: "row", alignItems: "center", justifyContent: "center",
          }}
        >
          <Ionicons name="download" size={18} color="white" />
          <TText weight="extraBold" color="white" style={{ marginLeft: 8 }}>
            Mettre à jour maintenant
          </TText>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => close(true)} style={{ marginTop: spacing.md, padding: 8 }}>
          <TText variant="caption" weight="semiBold" color="#94A3B8">Plus tard</TText>
        </TouchableOpacity>
      </View>
    </CenteredModal>
  );
}
