import { useEffect, useState } from "react";
import {
  Search, Inbox, Banknote, Hash, Store, HandCoins, MailOpen,
  CheckCircle2, Clock3, MapPin, QrCode,
} from "lucide-react";
import { api, fmtAmount, fmtDate } from "../api";
import { useAuth } from "../auth";

const STATUS: Record<string, { label: string; pill: string }> = {
  BIDDING: { label: "Recherche d'agent", pill: "pill-amber" },
  AGENT_ASSIGNED: { label: "Agent assigné", pill: "pill-blue" },
  PROCESSING: { label: "Traitement en cours", pill: "pill-blue" },
  READY_FOR_PICKUP: { label: "Prêt au retrait", pill: "pill-green" },
  COMPLETED: { label: "Argent remis", pill: "pill-green" },
  CANCELLED_USER: { label: "Annulé", pill: "pill-red" },
  EXPIRED: { label: "Expiré", pill: "pill-red" },
  PENDING_PAYMENT: { label: "En attente de paiement", pill: "pill-amber" },
};
const st = (s: string) => STATUS[s] || { label: s, pill: "pill-gray" };

const FLOW = ["Créé", "Agent trouvé", "Prêt au retrait", "Argent remis"];
const flowIndex = (s: string) =>
  s === "COMPLETED" ? 4 : s === "READY_FOR_PICKUP" ? 3 : s === "AGENT_ASSIGNED" || s === "PROCESSING" ? 2 : 1;

export default function Receive() {
  const { user } = useAuth();
  const [forMe, setForMe] = useState<any[]>([]);
  const [trackId, setTrackId] = useState("");
  const [tracked, setTracked] = useState<any>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    api.get("/transfers/for-me").then(setForMe).catch(() => {});
  }, [user]);

  const track = async () => {
    if (!trackId.trim()) return;
    setErr(""); setTracked(null); setBusy(true);
    try {
      setTracked(await api.get(`/transfers/${trackId.trim()}`));
    } catch (e: any) {
      setErr(e.message || "Transfert introuvable — vérifiez la référence");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page" style={{ background: "#f8fafc" }}>
      <div className="container" style={{ maxWidth: 860 }}>
        <h1 style={{ fontSize: 25, fontWeight: 900 }}>Recevoir de l'argent</h1>
        <p className="muted mt">Suivez votre transfert en temps réel ou retirez vos espèces chez un agent.</p>

        {/* Suivi par référence — grande carte pro */}
        <div className="card card-pad mt-lg" style={{ padding: 30 }}>
          <h3 className="card-title flex"><Search size={18} style={{ marginRight: 8 }} /> Suivre un transfert</h3>
          <p className="card-sub">Entrez la référence communiquée par l'expéditeur</p>
          <div className="flex">
            <input
              value={trackId}
              onChange={(e) => setTrackId(e.target.value)}
              placeholder="Ex : 00951fbc-3eda-4791…"
              style={{ flex: 1, padding: 14, borderRadius: 12, border: "1.5px solid var(--border)", fontSize: 15 }}
              onKeyDown={(e) => e.key === "Enter" && track()}
            />
            <button className="btn btn-primary" onClick={track} disabled={busy}>{busy ? "Recherche…" : "Suivre"}</button>
          </div>
          {err && <div className="alert alert-error mt">{err}</div>}

          {tracked && (
            <div className="mt" style={{ borderTop: "1px solid var(--border)", paddingTop: 20 }}>
              <div className="flex-between">
                <span className={`pill ${st(tracked.status).pill}`} style={{ fontSize: 13 }}>{st(tracked.status).label}</span>
                <span className="small muted">{fmtDate(tracked.created_at)}</span>
              </div>
              {/* Timeline */}
              <div className="tline">
                {FLOW.map((label, i) => (
                  <div key={label} className={`tstep ${flowIndex(tracked.status) > i ? "done" : ""}`}>
                    {label}
                    {i === 2 && tracked.agent_name ? <div className="dt">Agent : {tracked.agent_name}</div> : null}
                  </div>
                ))}
              </div>
              <div className="recap-row"><span className="k">Montant à recevoir</span><span className="v" style={{ fontSize: 17, color: "var(--green-dark)" }}>{fmtAmount(tracked.receive_amount, tracked.destination_currency)}</span></div>
              <div className="recap-row"><span className="k">Destination</span><span className="v">{tracked.destination_country_name || tracked.destination_country}</span></div>
              {tracked.status === "READY_FOR_PICKUP" && tracked.withdrawal_code && (
                <div className="mt" style={{ textAlign: "center" }}>
                  <p className="small muted">Présentez ce code à l'agent avec votre pièce d'identité :</p>
                  <div className="code-box">{tracked.withdrawal_code}</div>
                  <p className="small muted"><MapPin size={13} style={{ display: "inline", verticalAlign: "-2px" }} /> Agence PAYBID la plus proche</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Transferts pour moi */}
        {user && (
          <div className="card card-pad">
            <h3 className="card-title flex"><Inbox size={18} style={{ marginRight: 8 }} /> Transferts qui me sont destinés</h3>
            <p className="card-sub">Argent envoyé vers votre numéro ou votre SBTag</p>
            {forMe.length === 0 ? (
              <div className="empty"><MailOpen size={40} style={{ margin: "0 auto 12px" }} />Aucun transfert en attente pour vous.</div>
            ) : (
              <div style={{ display: "grid", gap: 12 }}>
                {forMe.map((t) => (
                  <div key={t.id} className="choice-card" style={{ cursor: "default" }}>
                    <div className="ci" style={{ background: "var(--green-soft)" }}>
                      <Banknote size={20} color="var(--green-dark)" />
                    </div>
                    <div className="ct">
                      <div className="t">{fmtAmount(t.receive_amount, t.destination_currency)}</div>
                      <div className="s">De {t.sender_name || "un expéditeur"} • {t.destination_country_name || t.destination_country} • {fmtDate(t.created_at)}</div>
                    </div>
                    <span className={`pill ${st(t.status).pill}`}>{st(t.status).label}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Comment retirer */}
        <div className="card card-pad">
          <h3 className="card-title flex"><HandCoins size={18} style={{ marginRight: 8 }} /> Retirer en espèces — comment ça marche</h3>
          <div className="features-grid" style={{ marginTop: 18 }}>
            <div className="feature" style={{ boxShadow: "none", border: "1.5px solid var(--border)" }}>
              <div className="fi" style={{ background: "var(--blue-soft)" }}><Hash size={22} color="var(--blue)" /></div>
              <h4>1. Recevez le code</h4>
              <p>Un code de retrait unique vous est communiqué dès qu'un agent accepte le transfert.</p>
            </div>
            <div className="feature" style={{ boxShadow: "none", border: "1.5px solid var(--border)" }}>
              <div className="fi" style={{ background: "var(--green-soft)" }}><Store size={22} color="var(--green-dark)" /></div>
              <h4>2. Rendez-vous chez l'agent</h4>
              <p>Agence ou guichet PAYBID — présentez votre pièce d'identité et le code de retrait.</p>
            </div>
            <div className="feature" style={{ boxShadow: "none", border: "1.5px solid var(--border)" }}>
              <div className="fi" style={{ background: "#fef3c7" }}><QrCode size={22} color="var(--gold)" /></div>
              <h4>3. Recevez vos espèces</h4>
              <p>L'agent valide le code et vous remet le montant exact — un reçu est généré.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
