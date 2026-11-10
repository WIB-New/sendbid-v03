// Client API SENDBID — même backend que les apps mobile (/api).
// En dev : proxy Vite → localhost:8000. En prod : VITE_API_URL ou même domaine.

const configured = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
export const API_BASE = configured ? `${configured}/api` : "/api";

// Base du site vitrine/panels servie par le backend (pages /web/* :
// download, faq, pricing, about…). En dev, le proxy Vite relaie /web aussi.
export const SITE_BASE = configured || "";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function getToken(): string | null {
  return localStorage.getItem("sb_token");
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem("sb_token", token);
  else localStorage.removeItem("sb_token");
}

async function request<T = any>(path: string, options: { method?: string; body?: any; params?: Record<string, any> } = {}): Promise<T> {
  let url = `${API_BASE}${path}`;
  if (options.params) {
    const qs = new URLSearchParams();
    Object.entries(options.params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") qs.append(k, String(v));
    });
    const s = qs.toString();
    if (s) url += `?${s}`;
  }
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const tk = getToken();
  if (tk) headers["Authorization"] = `Bearer ${tk}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: options.method || "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError("Impossible de joindre le serveur. Vérifiez votre connexion.", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && tk) {
      // Session expirée ou révoquée → retour à l'accueil propre
      setToken(null);
      localStorage.removeItem("sb_user");
    }
    const detail = (data as any)?.detail;
    const msg = typeof detail === "string" ? detail : Array.isArray(detail) ? detail.map((d: any) => d.msg).join(", ") : `Erreur ${res.status}`;
    throw new ApiError(msg, res.status);
  }
  return data as T;
}

export const api = {
  get: <T = any>(path: string, params?: Record<string, any>) => request<T>(path, { params }),
  post: <T = any>(path: string, body?: any) => request<T>(path, { method: "POST", body }),
};

// ── Helpers formats ────────────────────────────────────────────────────────
export const fmtAmount = (n: any, currency?: string) => {
  const v = Number(n);
  if (!isFinite(v)) return "—";
  return new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(v) + (currency ? ` ${currency}` : "");
};

export const fmtDate = (iso?: string) => {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch {
    return iso;
  }
};
