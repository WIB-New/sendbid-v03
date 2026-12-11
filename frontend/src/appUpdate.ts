/**
 * Détection de mise à jour — comparer la version installée à la dernière
 * version publiée. Source de vérité : version.json à la racine du repo
 * GitHub (public, fonctionne même si le backend est hors ligne). L'endpoint
 * backend /app-version sert de repli.
 */
import Constants from "expo-constants";
import { api } from "./api";

const VERSION_JSON_URL =
  "https://raw.githubusercontent.com/WIB-New/sendbid-v03/main/version.json";

export type UpdateInfo = {
  updateAvailable: boolean;
  latest: string;
  url: string;
  notes: string;
};

/** Variante de l'app — déterminée au build via le package Android / scheme. */
export function appVariant(): "sendbid" | "paybid" {
  const pkg = Constants.expoConfig?.android?.package || "";
  if (pkg.includes("paybid")) return "paybid";
  const scheme = Constants.expoConfig?.scheme || "";
  if (String(scheme).includes("paybid")) return "paybid";
  return "sendbid";
}

export function currentVersion(): string {
  return Constants.expoConfig?.version || "1.0.0";
}

/** Comparaison semver simple — true si `latest` est plus récent que `current`. */
export function isNewerVersion(latest: string, current: string): boolean {
  const pa = String(latest || "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = String(current || "").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const a = pa[i] || 0;
    const b = pb[i] || 0;
    if (a > b) return true;
    if (a < b) return false;
  }
  return false;
}

type VersionEntry = { latest_version?: string; update_url?: string; notes?: string };

async function fetchFromGithub(variant: string): Promise<VersionEntry | null> {
  try {
    // cache-buster : raw.githubusercontent peut servir une copie âgée de qqs minutes
    const r = await fetch(`${VERSION_JSON_URL}?t=${Date.now()}`, {
      headers: { "cache-control": "no-cache" },
    });
    if (!r.ok) return null;
    const json = await r.json();
    return json?.[variant] || null;
  } catch {
    return null;
  }
}

async function fetchFromBackend(variant: string): Promise<VersionEntry | null> {
  try {
    const { data } = await api.get("/app-version", {
      __silent: true,
      params: { variant },
    } as any);
    return data || null;
  } catch {
    return null;
  }
}

/** Vérifie si une mise à jour est disponible pour la variante courante. */
export async function checkForUpdate(): Promise<UpdateInfo | null> {
  const variant = appVariant();
  const current = currentVersion();
  // GitHub d'abord (source canonique, pas de dépendance au serveur), backend en repli
  const cfg = (await fetchFromGithub(variant)) || (await fetchFromBackend(variant));
  const latest = cfg?.latest_version || "";
  if (!latest || !isNewerVersion(latest, current)) return null;
  return {
    updateAvailable: true,
    latest,
    url: cfg?.update_url || "",
    notes: cfg?.notes || "",
  };
}
