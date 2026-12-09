import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { api, apiError, setSessionDeadHandler } from "./api";
import { unregisterPushToken } from "./push";
import { i18n, setLocale, SUPPORTED_LOCALES } from "./i18n";

/** Applique la langue enregistrée sur le compte (profil = source de vérité
 * multi-appareils). Ne s'applique que si le code est supporté et différent
 * de la locale active pour éviter les re-renders inutiles. */
async function applyProfileLanguage(user: any) {
  const code = user?.language;
  if (code && SUPPORTED_LOCALES.some((l) => l.code === code) && i18n.locale !== code) {
    try { await setLocale(code); } catch {}
  }
}

const isWeb = Platform.OS === "web";
const secureSet = async (k: string, v: string) =>
  isWeb ? AsyncStorage.setItem(k, v) : SecureStore.setItemAsync(k, v);
const secureGet = async (k: string) => (isWeb ? AsyncStorage.getItem(k) : SecureStore.getItemAsync(k));
const secureDel = async (k: string) =>
  isWeb ? AsyncStorage.removeItem(k) : SecureStore.deleteItemAsync(k);

export type User = {
  id: string;
  profile_id: string;
  email: string;
  phone: string;
  full_name: string;
  email_verified: boolean;
  phone_verified: boolean;
  kyc_tier: number;
  kyc_status: string;
  loyalty_level: string;
  loyalty_points: number;
  biometric_enabled: boolean;
  avatar_url?: string | null;
  language: string;
  theme: string;
  notif_prefs?: { push: boolean; email: boolean; sms: boolean };
  // v7 — flags pour le flow PIN + popup de vérification post-1ère-connexion
  has_pin?: boolean;
  first_name?: string;
  last_name?: string;
  referral_code?: string;
  first_login_at?: string;
  verification_popup_shown_at?: string;
  role?: string;
  country?: string | null;
  created_at?: string;
};

export type Wallet = { id: string; user_id: string; balance: number; currency: string };

type AuthState = {
  user: User | null;
  wallet: Wallet | null;
  token: string | null;
  hydrated: boolean;
  setSession: (token: string, user: User) => Promise<void>;
  hydrate: () => Promise<void>;
  refreshMe: () => Promise<void>;
  logout: () => Promise<void>;
  setUser: (u: User) => void;
  setWallet: (w: Wallet) => void;
  saveBiometricToken: (t: string) => Promise<void>;
  getBiometricToken: () => Promise<string | null>;
  clearBiometricToken: () => Promise<void>;
};

export const useAuth = create<AuthState>((set, get) => ({
  user: null,
  wallet: null,
  token: null,
  hydrated: false,
  setSession: async (token, user) => {
    await AsyncStorage.setItem("sb_token", token);
    await AsyncStorage.setItem("sb_user", JSON.stringify(user));
    set({ token, user });
    try {
      const { data } = await api.get("/wallet");
      set({ wallet: data });
    } catch {}
  },
  hydrate: async () => {
    const token = await AsyncStorage.getItem("sb_token");
    const userStr = await AsyncStorage.getItem("sb_user");
    if (token && userStr) {
      try {
        const { data } = await api.get("/auth/me");
        set({ token, user: data.user, wallet: data.wallet, hydrated: true });
        applyProfileLanguage(data.user);
        return;
      } catch (e: any) {
        // Ne JAMAIS déconnecter sur une erreur réseau/timeout/5xx :
        // sinon l'utilisateur perd sa session à chaque micro-coupure.
        // On ne purge la session QUE si le serveur répond 401 (token invalide).
        const status = Number(e?.response?.status || 0);
        if (status === 401) {
          await AsyncStorage.removeItem("sb_token");
          await AsyncStorage.removeItem("sb_user");
        } else {
          // Réseau KO → on restaure la session depuis le cache local.
          // AppLockGate exigera quand même le PIN/biométrie pour la sécurité.
          try {
            const cached = JSON.parse(userStr);
            set({ token, user: cached, hydrated: true });
            return;
          } catch {}
        }
      }
    }
    set({ hydrated: true });
  },
  refreshMe: async () => {
    try {
      const { data } = await api.get("/auth/me");
      set({ user: data.user, wallet: data.wallet });
      applyProfileLanguage(data.user);
    } catch (e) {
      console.warn("refreshMe", apiError(e));
    }
  },
  logout: async () => {
    await unregisterPushToken().catch(() => {});
    await AsyncStorage.removeItem("sb_token");
    await AsyncStorage.removeItem("sb_user");
    set({ user: null, wallet: null, token: null });
  },
  setUser: (u) => set({ user: u }),
  setWallet: (w) => set({ wallet: w }),
  saveBiometricToken: async (t) => {
    await secureSet("sb_biometric_token", t);
  },
  getBiometricToken: async () => secureGet("sb_biometric_token"),
  clearBiometricToken: async () => {
    await secureDel("sb_biometric_token");
  },
}));

// 401 confirmé (sonde /auth/me morte aussi) → purge de la session locale.
// Le _layout réagit à user=null et redirige seul vers /welcome (sendbid)
// ou /paybid/onboarding (paybid) — aucune navigation forcée ici.
// Guard sur `token` : après logout, les 401 suivants (unregisterPushToken,
// appels en vol) ne rebouclent pas.
setSessionDeadHandler(() => {
  const { token, logout } = useAuth.getState();
  if (token) void logout();
});

// Transfer flow draft (client side)
type DraftState = {
  draft: any;
  setDraft: (d: any) => void;
  patchDraft: (patch: any) => void;
  clear: () => void;
};
export const useDraft = create<DraftState>((set, get) => ({
  draft: null,
  setDraft: (d) => set({ draft: d }),
  patchDraft: (p) => set({ draft: { ...(get().draft || {}), ...p } }),
  clear: () => set({ draft: null }),
}));
