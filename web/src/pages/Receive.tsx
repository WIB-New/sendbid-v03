import { useEffect, useState } from "react";
import { Search, Inbox, Banknote, Hash, Store, HandCoins, MailOpen } from "lucide-react";
import { api, fmtAmount, fmtDate } from "../api";
import { useAuth } from "../auth";

const STATUS: Record<string, { label: string; pill: string }> = {
  BIDDING: { label: "Enchères en cours", pill: "pill-amber" },
  AGENT_ASSIGNED: { label: "Agent assigné", pill: "pill-blue" },
  PROCESSING: { label: "Traitement", pill: "pill-blue" },
  READY_FOR_PICKUP: { label: "Prêt au retrait", pill: "pill-green" },
  COMPLETED: { label: "Remis", pill: "pill-green" },
  CANCELLED_USER: { label: "Annulé", pill: "pill-red" },
  EXPIRED: { label: "Expiré", pill: "pill-red" },
};

const st = (s: string) => STATUS[s] || { label: s, pill: "pill-gray" };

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
      setErr(e.message || "Transfert introuvable");
    } finally {
      setBusy(false);
    }
  };

  const Row = ({ t }: { t: any }) => (
    <tr>
      <td><b>{t.beneficiary?.full_name || "—"}</b><div className="small muted">{t.destination_country_name || t.destination_country}</div></td>
      <td><b>{fmtAmount(t.receive_amount, t.destination_currency)}</b><div className="small muted">{fmtAmount(t.send_amount, t.send_currency)} envoyés</div></td>
      <td><span className={`pill ${st(t.status).pill}`}>{st(t.status).label}</span></td>
      <td className="small muted">{fmtDate(t.created_at)}</td>
    </tr>
  );

  return (
    <div className="page">
      <div className="container" style={{ maxWidth: 860 }}>
        <h1 style={{ fontSize: 26, fontWeight: 900 }}>Recevoir de l'argent</h1>
        <p className="muted mt">Suivez un transfert ou présentez votre code de retrait à un agent PAYBID.</p>

        {/* Suivi par référence */}
        <div className="card card-pad mt-lg">
          <h3 className="card-title flex"><Search size={18} style={{marginRight:8}} /> Suivre un transfert</h3>
          <p className="card-sub">Saisissez la référence du transfert (communiquée par l'expéditeur)</p>
          <div className="flex">
            <input value={trackId} onChange={(e) => setTrackId(e.target.value)} placeholder="Référence du transfert" style={{ flex: 1, padding: 12, borderRadius: 12, border: "1.5px solid var(--border)", fontSize: 15 }} onKeyDown={(e) => e.key === "Enter" && track()} />
            <button className="btn btn-primary" onClick={track} disabled={busy}>{busy ? "…" : "Suivre"}</button>
          </div>
          {err && <div className="alert alert-error mt">{err}</div>}
          {tracked && (
            <div className="mt">
              <div className="recap-row"><span className="k">Statut</span><span className="v"><span className={`pill ${st(tracked.status).pill}`}>{st(tracked.status).label}</span></span></div>
              <div className="recap-row"><span className="k">Montant</span><span className="v">{fmtAmount(tracked.receive_amount, tracked.destination_currency)}</span></div>
              <div className="recap-row"><span className="k">Destination</span><span className="v">{tracked.destination_country_name || tracked.destination_country}</span></div>
              <div className="recap-row"><span className="k">Créé le</span><span className="v">{fmtDate(tracked.created_at)}</span></div>
              {tracked.status === "READY_FOR_PICKUP" && tracked.withdrawal_code && (
                <div className="mt">
                  <p className="small muted" style={{ textAlign: "center" }}>Présentez ce code à l'agent avec votre pièce d'identité :</p>
                  <div className="code-box">{tracked.withdrawal_code}</div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Transferts pour moi */}
        {user && (
          <div className="card card-pad">
            <h3 className="card-title flex"><Inbox size={18} style={{marginRight:8}} /> Transferts qui me sont destinés</h3>
            <p className="card-sub">Argent envoyé vers votre numéro</p>
            {forMe.length === 0 ? (
              <div className="empty"><MailOpen size={40} style={{margin:"0 auto 12px"}} />Aucun transfert en attente pour vous.</div>
            ) : (
              <table className="table">
                <thead><tr><th>Bénéficiaire</th><th>Montant</th><th>Statut</th><th>Date</th></tr></thead>
                <tbody>{forMe.map((t) => <Row key={t.id} t={t} />)}</tbody>
              </table>
            )}
          </div>
        )}

        {/* Comment retirer */}
        <div className="card card-pad">
          <h3 className="card-title flex"><Banknote size={18} style={{marginRight:8}} /> Comment retirer mon argent en espèces ?</h3>
          <div className="features-grid" style={{ marginTop: 18 }}>
            <div className="feature" style={{ boxShadow: "none", border: "1.5px solid var(--border)" }}>
              <div className="fi" style={{ background: "var(--blue-soft)" }}><Hash size={22} color="var(--blue)" /></div>
              <h4>1. Recevez le code</h4>
              <p>L'expéditeur ou l'app vous communique un code de retrait unique dès qu'un agent accepte.</p>
            </div>
            <div className="feature" style={{ boxShadow: "none", border: "1.5px solid var(--border)" }}>
              <div className="fi" style={{ background: "var(--green-soft)" }}><Store size={22} color="var(--green-dark)" /></div>
              <h4>2. Rendez-vous chez l'agent</h4>
              <p>Agence PAYBID la plus proche — présentez votre pièce d'identité et le code.</p>
            </div>
            <div className="feature" style={{ boxShadow: "none", border: "1.5px solid var(--border)" }}>
              <div className="fi" style={{ background: "#fef3c7" }}><HandCoins size={22} color="var(--gold)" /></div>
              <h4>3. Recevez vos espèces</h4>
              <p>L'agent valide le code et vous remet le montant exact — reçu disponible dans l'app.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
