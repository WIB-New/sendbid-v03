import axios, { AxiosInstance } from "axios";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { showToast } from "./toastBus";

const BASE = process.env.EXPO_PUBLIC_BACKEND_URL || "";

export const api: AxiosInstance = axios.create({
  baseURL: `${BASE}/api`,
  timeout: 20000,
});

api.interceptors.request.use(async (config) => {
  const token = await AsyncStorage.getItem("sb_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Aucune erreur silencieuse : chaque échec API affiche le message serveur en toast,
// sauf si l'appel passe `__silent: true` (polling, checks en arrière-plan).
api.interceptors.response.use(
  (res) => res,
  (e) => {
    const cfg = (e?.config || {}) as any;
    if (!cfg.__silent) {
      try {
        const msg = e?.response ? apiError(e) : "Impossible de joindre le serveur. Vérifiez votre connexion.";
        showToast(msg, "error");
      } catch {}
    }
    return Promise.reject(e);
  },
);

export function apiError(e: any): string {
  const detail = e?.response?.data?.detail;
  if (!detail) return e?.message || "Erreur inconnue";
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) return detail.map((d: any) => d?.msg || JSON.stringify(d)).join(" ");
  return String(detail);
}

export function wsUrl(path: string, token?: string | null): string {
  const base = (BASE || "").replace(/^http/, "ws");
  const sep = path.includes("?") ? "&" : "?";
  return token ? `${base}${path}${sep}token=${encodeURIComponent(token)}` : `${base}${path}`;
}
