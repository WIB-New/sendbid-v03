import axios, { AxiosInstance } from "axios";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { showToast } from "./toastBus";
import { i18n } from "./i18n";

const configuredBase = process.env.EXPO_PUBLIC_BACKEND_URL || "";
const isWeb = Platform.OS === "web" && typeof window !== "undefined";
const isLocalWeb = isWeb && ["localhost", "127.0.0.1"].includes(window.location.hostname);
// En web local, on n'écrase l'URL vers localhost:8001 QUE si aucun backend
// n'est configuré — sinon l'app devait utiliser le serveur en ligne
// (EXPO_PUBLIC_BACKEND_URL), pas un backend local inexistant.
const fallbackBase = isLocalWeb && !configuredBase ? "http://localhost:8001" : configuredBase;
// Dev LAN : si EXPO_PUBLIC_LAN_PROXY=1 et que l'app est servie depuis une
// adresse privée (localhost, 192.168.x, 10.x, 172.16-31.x), on passe par le
// proxy CORS local (scripts/cors_proxy.py) qui tourne sur la même machine que
// le serveur web — fonctionne quel que soit l'IP LAN du jour, pour le dev
// comme pour les collègues. En production web (domaine public), inchangé.
const isPrivateHost = isWeb && /^(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(window.location.hostname);
export const BASE =
  isPrivateHost && process.env.EXPO_PUBLIC_LAN_PROXY === "1"
    ? `http://${window.location.hostname}:8090`
    : fallbackBase;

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

// 401 « session morte » — callback enregistré par le store : purge + retour
// login. On ne peut PAS trancher sur le 401 seul : "PIN incorrect" (PinGate)
// et "Autorisation biométrique invalide" renvoient aussi 401 sans que la
// session soit morte. On re-sonde /auth/me — un 2e 401 confirme la mort.
let sessionDeadHandler: (() => void) | null = null;
export function setSessionDeadHandler(fn: (() => void) | null) {
  sessionDeadHandler = fn;
}

let probingSession = false;
async function confirmDeadSession() {
  if (probingSession) return; // une seule sonde à la fois (401 en rafale)
  probingSession = true;
  try {
    await api.get("/auth/me", { __silent: true, __authProbe: true } as any);
  } catch (probeErr: any) {
    if (Number(probeErr?.response?.status || 0) === 401) {
      try { sessionDeadHandler?.(); } catch {}
    }
  } finally {
    probingSession = false;
  }
}

// Aucune erreur silencieuse : chaque échec API affiche le message serveur en toast,
// sauf si l'appel passe `__silent: true` (polling, checks en arrière-plan).
api.interceptors.response.use(
  (res) => res,
  async (e) => {
    const cfg = (e?.config || {}) as any;
    const status = Number(e?.response?.status || 0);
    const token = status === 401 ? await AsyncStorage.getItem("sb_token") : null;
    const logoutInProgress = status === 401 && !token;
    if (status === 401 && token && !cfg.__authProbe) {
      void confirmDeadSession();
    }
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
  es: { network: "No se puede contactar el servidor. Comprueba tu conexión a internet.", timeout: "El servidor tarda demasiado en responder. Inténtalo de nuevo en unos instantes.", unauthorized: "Tu sesión ha expirado. Inicia sesión de nuevo.", forbidden: "No estás autorizado a realizar esta acción.", notFound: "No se encontró la información solicitada.", conflict: "Esta información ya existe o ha sido modificada.", invalid: "Algunos datos son incorrectos. Revisa los campos indicados.", limited: "Demasiados intentos. Espera un momento antes de reintentar.", server: "El servicio tiene un problema temporal. Inténtalo más tarde.", unknown: "Se produjo un error inesperado. Inténtalo de nuevo." },
  ar: { network: "تعذر الوصول إلى الخادم. تحقق من اتصالك بالإنترنت.", timeout: "الخادم يستغرق وقتًا طويلاً للرد. حاول مرة أخرى بعد قليل.", unauthorized: "انتهت صلاحية جلستك. يرجى تسجيل الدخول مجددًا.", forbidden: "غير مصرح لك بتنفيذ هذا الإجراء.", notFound: "تعذر العثور على المعلومات المطلوبة.", conflict: "هذه المعلومات موجودة بالفعل أو تم تعديلها.", invalid: "بعض المعلومات غير صحيحة. تحقق من الحقول المحددة.", limited: "محاولات كثيرة جدًا. انتظر لحظة قبل إعادة المحاولة.", server: "الخدمة تواجه مشكلة مؤقتة. حاول لاحقًا.", unknown: "حدث خطأ غير متوقع. حاول مرة أخرى." },
  de: { network: "Server nicht erreichbar. Prüfe deine Internetverbindung.", timeout: "Der Server braucht zu lange für eine Antwort. Bitte versuche es gleich erneut.", unauthorized: "Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.", forbidden: "Du bist nicht berechtigt, diese Aktion auszuführen.", notFound: "Die angeforderte Information wurde nicht gefunden.", conflict: "Diese Information existiert bereits oder wurde geändert.", invalid: "Einige Angaben sind falsch. Prüfe die markierten Felder.", limited: "Zu viele Versuche. Warte kurz und versuche es erneut.", server: "Der Dienst hat ein vorübergehendes Problem. Bitte versuche es später erneut.", unknown: "Ein unerwarteter Fehler ist aufgetreten. Bitte versuche es erneut." },
  it: { network: "Impossibile raggiungere il server. Controlla la connessione internet.", timeout: "Il server impiega troppo tempo a rispondere. Riprova tra poco.", unauthorized: "La tua sessione è scaduta. Accedi di nuovo.", forbidden: "Non sei autorizzato a eseguire questa azione.", notFound: "Impossibile trovare le informazioni richieste.", conflict: "Queste informazioni esistono già o sono state modificate.", invalid: "Alcuni dati non sono corretti. Controlla i campi indicati.", limited: "Troppi tentativi. Attendi un momento prima di riprovare.", server: "Il servizio ha un problema temporaneo. Riprova più tardi.", unknown: "Si è verificato un errore imprevisto. Riprova." },
  pt: { network: "Não foi possível contactar o servidor. Verifica a tua ligação à internet.", timeout: "O servidor está a demorar demasiado tempo a responder. Tenta novamente dentro de instantes.", unauthorized: "A tua sessão expirou. Inicia sessão novamente.", forbidden: "Não estás autorizado a realizar esta ação.", notFound: "Não foi possível encontrar a informação solicitada.", conflict: "Esta informação já existe ou foi alterada.", invalid: "Alguns dados estão incorretos. Verifica os campos indicados.", limited: "Demasiadas tentativas. Espera um momento antes de tentar novamente.", server: "O serviço está com um problema temporário. Tenta novamente mais tarde.", unknown: "Ocorreu um erro inesperado. Tenta novamente." },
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
  // 422 Pydantic : detail = [{loc: ["body","champ"], msg: "..."}] — on rend
  // l'erreur lisible : nom de champ humain + contrainte traduite, jamais le
  // texte technique brut ("Input should be less than or equal to 1000000").
  if (Array.isArray(detail)) {
    const isFr = (i18n.locale?.split("-")[0] || "fr") === "fr";
    const FIELD_LABELS: Record<string, string> = isFr ? {
      send_amount: "le montant envoyé", receive_amount: "le montant reçu",
      amount: "le montant", fee_percent: "les frais", fx_rate: "le taux de change",
      pin: "le code PIN", phone: "le numéro de téléphone", email: "l'email",
      beneficiary: "le bénéficiaire", purpose: "le motif", currency: "la devise",
      draft_id: "le brouillon", code: "le code", withdrawal_code: "le code de retrait",
    } : {
      send_amount: "the amount sent", receive_amount: "the amount received",
      amount: "the amount", fee_percent: "the fee", fx_rate: "the exchange rate",
      pin: "the PIN", phone: "the phone number", email: "the email",
      beneficiary: "the beneficiary", purpose: "the purpose", currency: "the currency",
      draft_id: "the draft", code: "the code", withdrawal_code: "the withdrawal code",
    };
    const humanize = (d: any): string => {
      const field = Array.isArray(d?.loc) ? d.loc[d.loc.length - 1] : null;
      const name = FIELD_LABELS[String(field)] || (field ? `« ${field} »` : (isFr ? "un champ" : "a field"));
      const msg = String(d?.msg || "");
      let m: RegExpMatchArray | null;
      if (/field required|missing/i.test(msg) || d?.type === "missing")
        return isFr ? `${name} est requis` : `${name} is required`;
      if ((m = msg.match(/less than or equal to ([\d._]+)/i)))
        return isFr ? `${name} doit être inférieur ou égal à ${m[1].replace("_", "")}` : `${name} must be at most ${m[1].replace("_", "")}`;
      if ((m = msg.match(/greater than or equal to ([\d._]+)/i)))
        return isFr ? `${name} doit être supérieur ou égal à ${m[1].replace("_", "")}` : `${name} must be at least ${m[1].replace("_", "")}`;
      if (/greater than 0|greater than\b/i.test(msg))
        return isFr ? `${name} doit être supérieur à 0` : `${name} must be greater than 0`;
      return isFr ? `${name} est incorrect` : `${name} is invalid`;
    };
    const items = detail.slice(0, 2).map(humanize).filter(Boolean);
    if (items.length) return items.join(" · ");
    return messages.invalid;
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
