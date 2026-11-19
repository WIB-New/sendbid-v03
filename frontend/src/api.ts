import axios, { AxiosInstance } from "axios";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { showToast } from "./toastBus";
import { i18n } from "./i18n";

const configuredBase = process.env.EXPO_PUBLIC_BACKEND_URL || "";
const isLocalWeb = Platform.OS === "web" && typeof window !== "undefined" && ["localhost", "127.0.0.1"].includes(window.location.hostname);
// En web local, on n'écrase l'URL vers localhost:8001 QUE si aucun backend
// n'est configuré — sinon l'app devait utiliser le serveur en ligne
// (EXPO_PUBLIC_BACKEND_URL), pas un backend local inexistant.
export const BASE = isLocalWeb && !configuredBase ? "http://localhost:8001" : configuredBase;

export const api: AxiosInstance = axios.create({
  baseURL: `${BASE}/api`,
  timeout: 20000,
});

api.interceptors.request.use(async (config) => {
  const token = await AsyncStorage.getItem("sb_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  // Langue de l'app → le serveur traduit labels/messages pour CET utilisateur
  try { config.headers["Accept-Language"] = i18n.locale || "fr"; } catch {}
  return config;
});

// Aucune erreur silencieuse : chaque échec API affiche le message serveur en toast,
// sauf si l'appel passe `__silent: true` (polling, checks en arrière-plan).
api.interceptors.response.use(
  (res) => res,
  async (e) => {
    const cfg = (e?.config || {}) as any;
    const status = Number(e?.response?.status || 0);
    const token = status === 401 ? await AsyncStorage.getItem("sb_token") : null;
    const logoutInProgress = status === 401 && !token;
    if (!cfg.__silent && !logoutInProgress) {
      try {
        const msg = e?.response ? apiError(e) : "Impossible de joindre le serveur. Vérifiez votre connexion.";
        showToast(msg, "error");
      } catch {}
    }
    return Promise.reject(e);
  },
);

const ERROR_TEXT: Record<string, Record<string, string>> = {
  fr: { network: "Impossible de joindre le serveur. Vérifiez votre connexion internet.", timeout: "Le serveur met trop de temps à répondre. Réessayez dans quelques instants.", unauthorized: "Votre session a expiré. Veuillez vous reconnecter.", forbidden: "Vous n’êtes pas autorisé à effectuer cette action.", notFound: "L’information demandée est introuvable.", conflict: "Cette information existe déjà ou a été modifiée.", invalid: "Certaines informations sont incorrectes. Vérifiez les champs indiqués.", limited: "Trop de tentatives. Patientez quelques instants avant de réessayer.", server: "Le service rencontre un problème temporaire. Veuillez réessayer plus tard.", unknown: "Une erreur inattendue s’est produite. Veuillez réessayer." },
  en: { network: "Unable to reach the server. Check your internet connection.", timeout: "The server is taking too long to respond. Please try again shortly.", unauthorized: "Your session has expired. Please sign in again.", forbidden: "You are not allowed to perform this action.", notFound: "The requested information could not be found.", conflict: "This information already exists or has changed.", invalid: "Some information is incorrect. Check the highlighted fields.", limited: "Too many attempts. Wait a moment before trying again.", server: "The service is temporarily unavailable. Please try again later.", unknown: "An unexpected error occurred. Please try again." },
};

const errorText = () => ERROR_TEXT[i18n.locale?.split("-")[0]] || ERROR_TEXT.fr;

export function apiError(e: any): string {
  const messages = errorText();
  if (e?.code === "ECONNABORTED") return messages.timeout;
  if (!e?.response) return messages.network;
  const status = Number(e.response.status || 0);
  const detail = e.response.data?.detail;
  // 503 : le backend renvoie des messages métier honnêtes ("Stripe non
  // configuré", "service en cours d'activation") — on les affiche au lieu du
  // générique "problème temporaire" qui masquait la vraie cause.
  if (status === 503 && typeof detail === "string" && detail.trim()) return detail;
  if (status >= 500) return messages.server;
  if (status === 401) return typeof detail === "string" && !/not authenticated|invalid token|token expired/i.test(detail) ? detail : messages.unauthorized;
  if (status === 403) return typeof detail === "string" ? detail : messages.forbidden;
  // 404 : ne JAMAIS afficher le "Not Found" brut de FastAPI (route inexistante) —
  // seuls les messages métier explicites du backend passent, sinon le texte traduit.
  if (status === 404) {
    if (typeof detail === "string" && detail.trim() && !/^\s*(not found|404|page not found)\s*$/i.test(detail)) return detail;
    return messages.notFound;
  }
  if (status === 409) return typeof detail === "string" ? detail : messages.conflict;
  if (status === 429) return messages.limited;
  // 422 Pydantic : detail = [{loc: ["body","champ"], msg: "..."}] — on nomme
  // le(s) champ(s) fautif(s) au lieu du générique "informations incorrectes".
  if (Array.isArray(detail)) {
    const items = detail.slice(0, 2).map((d: any) => {
      const field = Array.isArray(d?.loc) ? d.loc[d.loc.length - 1] : null;
      const msg = typeof d?.msg === "string" ? d.msg : "";
      return field ? `${field}: ${msg}` : msg;
    }).filter(Boolean);
    return items.length ? `${messages.invalid} — ${items.join(" · ")}` : messages.invalid;
  }
  if (typeof detail === "string" && detail.trim()) return detail;
  return status === 422 ? messages.invalid : messages.unknown;
}

export function wsUrl(path: string, token?: string | null): string {
  let base = (BASE || "").replace(/^http/, "ws");
  // BASE vide → mode proxy same-origin (dev LAN) : on dérive l'hôte WS de la page.
  if (!base && typeof window !== "undefined" && window.location?.host) {
    base = `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}`;
  }
  const sep = path.includes("?") ? "&" : "?";
  return token ? `${base}${path}${sep}token=${encodeURIComponent(token)}` : `${base}${path}`;
}
