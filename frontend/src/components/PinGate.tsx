/**
 * PinGate — Composant universel de vérification d'identité par PIN + biométrie
 *
 * Usage :
 *   <PinGate
 *     visible={open}
 *     title="Confirmer l'opération"
 *     subtitle="Entrez votre code PIN pour valider"
 *     onSuccess={() => { ... }}
 *     onCancel={() => setOpen(false)}
 *     allowBiometric  // optionnel — propose Face ID / empreinte si activé
 *   />
 *
 * - Tente d'abord la biométrie si `allowBiometric` + utilisateur l'a activée localement
 * - Sinon (ou en fallback), demande un PIN à 6 chiffres → POST /auth/verify-pin
 * - Verrouille en cas d'échecs répétés (côté backend : 5 essais → lock 15min)
 */
import Constants from "expo-constants";
import React, { useEffect, useRef, useState } from "react";
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Platform,
  Modal,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TText } from "./TText";
import { Button } from "./Button";
import { PINPad } from "./PINPad";
import { api, apiError } from "../api";
import { useAuth } from "../store";
import { colors, spacing, radii } from "../theme";

// v18 — Couleur primaire dynamique selon le variant APK (Paybid=marron, SendBid=navy).
const APP_VARIANT = Constants.expoConfig?.extra?.appVariant;
const APP_PRIMARY_NAVY = APP_VARIANT === "paybid" ? "#54280f" : "#022a6b";
const APP_PRIMARY_DARK = APP_VARIANT === "paybid" ? "#3D1C0A" : "#011645";


const BIO_TOKEN_KEY = "sb_biometric_token";
const isWeb = Platform.OS === "web";
const secureGet = async (k: string) =>
  isWeb ? AsyncStorage.getItem(k) : SecureStore.getItemAsync(k);

type Props = {
  visible: boolean;
  title?: string;
  subtitle?: string;
  onSuccess: () => void;
  onCancel: () => void;
  /** Libellé du lien du bas — "Annuler" par défaut, ex. "Code PIN oublié ?" */
  cancelLabel?: string;
  allowBiometric?: boolean;
  /**
   * Si fourni, le PIN saisi sera renvoyé au parent via onSuccess(pin) au lieu d'être vérifié par /auth/verify-pin.
   * Utile pour les endpoints (transfer/confirm, wallet/p2p…) qui acceptent déjà le PIN dans le payload.
   */
  returnPinToCaller?: (pin: string, transactionToken?: string) => void | Promise<void>;
  /**
   * Erreur renvoyée par l'endpoint du parent (solde insuffisant, destinataire
   * introuvable…). Sans cette prop, l'erreur s'affichait DERRIÈRE la modale et
   * l'utilisateur ne la voyait qu'en fermant — maintenant elle s'affiche dans la
   * modale là où il regarde.
   */
  submitError?: string | null;
};

export function PinGate({
  visible,
  title = "Confirmer votre identité",
  subtitle = "Entrez votre code PIN à 6 chiffres",
  onSuccess,
  onCancel,
  cancelLabel = "Annuler",
  allowBiometric = true,
  returnPinToCaller,
  submitError,
}: Props) {
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [bioAvailable, setBioAvailable] = useState(false);
  const [noPin, setNoPin] = useState(false);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // Évite la boucle : l'auto-déclenchement biométrique ne se fait qu'UNE
  // fois par ouverture de la modale, jamais en boucle après un échec.
  const bioAttemptedRef = useRef(false);

  // Init biométrie quand la modale s'ouvre
  useEffect(() => {
    if (!visible) return;
    bioAttemptedRef.current = false;
    setPin("");
    setErr(null);
    setNoPin(false);
    // L'utilisateur n'a JAMAIS créé de PIN (ex : agent inscrit puis connecté
    // sans passer par l'étape create-pin) → afficher directement l'option
    // de création au lieu de lui demander un code qui n'existe pas.
    const u = useAuth.getState().user;
    // !== true : couvre has_pin=false ET has_pin absent (session stale)
    // — sinon le pavé demande un PIN inexistant → blocage de l'agent.
    if (u && (u as any).has_pin !== true) {
      setNoPin(true);
    }
    (async () => {
      if (!allowBiometric || Platform.OS === "web") {
        setBioAvailable(false);
        return;
      }
      try {
        const hw = await LocalAuthentication.hasHardwareAsync();
        const enrolled = await LocalAuthentication.isEnrolledAsync();
        const tokenSaved = await secureGet(BIO_TOKEN_KEY);
        setBioAvailable(!!(hw && enrolled && tokenSaved));
      } catch {
        setBioAvailable(false);
      }
    })();
  }, [visible, allowBiometric]);

  const tryBiometric = async () => {
    if (loading) return;
    try {
      setLoading(true);
      setErr(null);
      const r = await LocalAuthentication.authenticateAsync({
        promptMessage: title,
        fallbackLabel: "Utiliser le PIN",
        cancelLabel: "Annuler",
      });
      if (r.success) {
        const biometricToken = await secureGet(BIO_TOKEN_KEY);
        if (!biometricToken) {
          setBioAvailable(false);
          return;
        }
        const { data } = await api.post("/auth/biometric-verify", { biometric_token: biometricToken });
        if (returnPinToCaller) {
          // Même protection que submitPin : attendre la fin de l'appel parent
          await Promise.resolve(returnPinToCaller("", data.transaction_token));
        } else {
          onSuccess();
        }
      }
    } catch (e: any) {
      setErr(e?.response ? apiError(e) : null);
      // Token biométrique invalide/expiré côté serveur → on désactive la
      // biométrie pour cette session au lieu de boucler : le PIN prend le relais.
      const status = e?.response?.status;
      if (status === 401 || status === 403 || status === 404) {
        setBioAvailable(false);
        try {
          isWeb ? await AsyncStorage.removeItem(BIO_TOKEN_KEY) : await SecureStore.deleteItemAsync(BIO_TOKEN_KEY);
        } catch {}
      }
    } finally {
      setLoading(false);
    }
  };

  // Auto-déclenchement biométrique à l'ouverture (UX fluide) — UNE fois par
  // ouverture, plus jamais de retry en boucle après un échec.
  useEffect(() => {
    if (visible && bioAvailable && !bioAttemptedRef.current) {
      bioAttemptedRef.current = true;
      // Délai léger pour laisser le modal s'animer
      const t = setTimeout(tryBiometric, 250);
      return () => {
        clearTimeout(t);
        // Le prompt biométrique natif reste ouvert si l'écran se démonte
        // pendant son affichage → conflit de teardown = crash natif Android.
        // (natif uniquement — cancelAuthenticate n'existe pas sur web)
        if (Platform.OS !== "web") { try { LocalAuthentication.cancelAuthenticate?.(); } catch {} }
      };
    }
    // returnPinToCaller exclu des deps : c'est une nouvelle référence à chaque
    // render du parent, ce qui relançait la biométrie à chaque re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, bioAvailable]);

  const submitPin = async () => {
    if (pin.length !== 6) return;
    // Tue tout prompt biométrique en cours : si l'utilisateur soumet le PIN
    // pendant que le dialog natif biométrique est encore ouvert/en fermeture,
    // le double teardown native crashait l'app sur Android. (natif uniquement —
    // cancelAuthenticate n'existe pas sur web)
    if (Platform.OS !== "web") { try { LocalAuthentication.cancelAuthenticate?.(); } catch {} }
    setLoading(true);
    setErr(null);
    try {
      if (returnPinToCaller) {
        // Le caller veut le PIN en clair pour le passer à son propre endpoint.
        // IMPORTANT : on ATTEND la fin de son appel API — sinon le bouton
        // "Valider" se réactivait immédiatement et un double-tap créait un
        // double transfert (2 drafts, 2 débits wallet).
        await Promise.resolve(returnPinToCaller(pin));
        setPin("");
        return;
      }
      await api.post("/auth/verify-pin", { pin });
      onSuccess();
      setPin("");
    } catch (e: any) {
      const msg = apiError(e) || "Code PIN incorrect";
      setErr(msg);
      // Aucun PIN configuré → proposer la création plutôt que bloquer l'utilisateur
      setNoPin(/non configuré|not configured/i.test(e?.response?.data?.detail || msg));
      setPin("");
    } finally {
      setLoading(false);
    }
  };

  // La Modal native RN sur Android crashait l'app quand on naviguait pendant
  // son ouverture/sa fermeture (teardown natif pendant router.replace).
  // On la remplace par un overlay absolu DANS l'écran : mêmes effets visuels,
  // mais c'est une simple View — elle meurt proprement avec l'écran parent.
  if (!visible) return null;
  return (
    // Modal natif : absoluteFillObject dans un parent non positionné (ScrollView
    // du Screen) plaçait la feuille en HAUT de page — points PIN coupés
    // (bug écran retrait). Modal sort la vue du flux → toujours plein écran.
    <Modal visible transparent animationType="fade" onRequestClose={onCancel} statusBarTranslucent>
    <View style={styles.overlayRoot} pointerEvents="auto">
      <View style={styles.bg}>
        <View style={[styles.sheet, { paddingBottom: spacing.xxl + insets.bottom }]}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <View style={styles.lockIcon}>
              <Ionicons name="shield-checkmark" size={26} color={APP_PRIMARY_NAVY} />
            </View>
            {/* v12 — Spec utilisateur : lisibilité maximale du titre et du sous-titre.
                On force ici les couleurs en noir/gris foncé explicites pour ne pas dépendre
                du thème (clair ou sombre) ni d'un éventuel override hérité d'un parent. */}
            <TText variant="title" weight="extraBold" align="center" color="#0F172A" style={{ marginTop: spacing.md, fontSize: 16 }}>
              {title}
            </TText>
            <TText variant="caption" weight="semiBold" color="#374151" align="center" style={{ marginTop: 4, paddingHorizontal: 8, fontSize: 12 }}>
              {subtitle}
            </TText>
          </View>

          {noPin ? (
            <View style={{ marginTop: spacing.lg, alignItems: "center" }}>
              <Ionicons name="keypad-outline" size={34} color={APP_PRIMARY_NAVY} />
              <TText variant="caption" weight="semiBold" color="#374151" align="center" style={{ marginTop: 8, paddingHorizontal: 8 }}>
                Aucun code PIN n&apos;est encore configuré sur ce compte. Créez-le pour sécuriser vos opérations.
              </TText>
            </View>
          ) : (
            <View style={{ marginTop: spacing.lg }}>
              <PINPad pin={pin} onChange={setPin} testIDPrefix="pingate" />
            </View>
          )}

          {err || submitError ? (
            <View style={{ marginTop: spacing.sm, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 12 }}>
              <Ionicons name="alert-circle" size={15} color={colors.status.error} />
              <TText variant="caption" color={colors.status.error} align="center" style={{ flexShrink: 1 }}>
                {err || submitError}
              </TText>
            </View>
          ) : null}

          {noPin ? (
            <Button
              title="Créer mon code PIN"
              icon="key-outline"
              onPress={() => { onCancel(); router.push("/(auth)/create-pin" as any); }}
              style={{ marginTop: spacing.md, backgroundColor: APP_PRIMARY_NAVY }}
            />
          ) : null}

          {bioAvailable ? (
            <TouchableOpacity
              testID="pingate-biometric"
              onPress={tryBiometric}
              style={styles.bioButton}
              activeOpacity={0.85}
            >
              <View style={styles.bioIconBig}>
                <Ionicons name="finger-print" size={30} color="white" />
              </View>
              <View style={{ marginLeft: 14, flex: 1 }}>
                <TText variant="body" weight="extraBold" color="#0F172A">
                  Déverrouillage rapide
                </TText>
                <TText variant="caption" weight="semiBold" color="#475569" style={{ marginTop: 2 }}>
                  Face ID / Empreinte digitale
                </TText>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#94A3B8" />
            </TouchableOpacity>
          ) : null}

          {noPin ? null : (
            <Button
              testID="pingate-submit"
              title={loading ? "Vérification…" : "Valider"}
              onPress={submitPin}
              loading={loading}
              disabled={pin.length !== 6 || loading}
              style={{ marginTop: spacing.lg, backgroundColor: APP_PRIMARY_NAVY }}
            />
          )}

          <TouchableOpacity
            testID="pingate-cancel"
            onPress={onCancel}
            style={styles.cancelRow}
            disabled={loading}
          >
            <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary}>
              {cancelLabel}
            </TText>
          </TouchableOpacity>
        </View>
      </View>
    </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlayRoot: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9999,
    elevation: 10,
  },
  bg: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: "white",
    borderTopLeftRadius: radii.xxl,
    borderTopRightRadius: radii.xxl,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  handle: {
    width: 40,
    height: 4,
    backgroundColor: "#E5E7EB",
    borderRadius: radii.full,
    alignSelf: "center",
    marginBottom: spacing.md,
  },
  header: { alignItems: "center" },
  lockIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#022a6b1A",
    alignItems: "center",
    justifyContent: "center",
  },
  bioRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    marginTop: spacing.sm,
  },
  bioButton: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    marginTop: spacing.md,
    backgroundColor: "#F1F5F9",
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  bioIconBig: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: APP_PRIMARY_NAVY,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelRow: { alignItems: "center", paddingVertical: 14, marginTop: 4 },
});
