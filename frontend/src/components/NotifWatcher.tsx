/** NotifWatcher — surveille les nouvelles notifications in-app et joue
 *  un carillon + toast à chaque événement (argent reçu, transfert, alerte).
 *  Monté globalement dans _layout (les 2 variantes). */
import { useEffect, useRef } from "react";
import { api } from "../api";
import { useAuth } from "../store";
import { showToast } from "../toastBus";
import { paymentFeedback } from "../scanFeedback";

const POLL_MS = 15000;

export default function NotifWatcher() {
  const token = useAuth((s) => s.token);
  const seenRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (!token) { seenRef.current = null; return; }
    let alive = true;
    const tick = async () => {
      try {
        const r = await api.get("/notifications");
        const items: any[] = Array.isArray(r.data) ? r.data : (r.data?.items || []);
        if (!alive) return;
        const ids = items.map((n) => String(n.id)).filter(Boolean);
        if (seenRef.current === null) {
          seenRef.current = new Set(ids); // baseline — pas de toast pour l'historique
          return;
        }
        for (const n of items) {
          const nid = String(n.id || "");
          if (!nid || seenRef.current.has(nid)) continue;
          seenRef.current.add(nid);
          paymentFeedback(); // notify.wav + vibration — partagé avec l'audio mode iOS corrigé
          showToast(`${n.title || "Notification"}${n.body ? " — " + n.body : ""}`, "info");
        }
      } catch {}
    };
    tick();
    const iv = setInterval(tick, POLL_MS);
    return () => { alive = false; clearInterval(iv); };
  }, [token]);

  return null;
}
