import { useEffect, useState } from "react";
import { AlertTriangle, MailOpen, FileText, ChevronRight } from "lucide-react";
import { api, fmtAmount, fmtDate, API_BASE } from "../api";

const STATUS: Record<string, { label: string; pill: string }> = {
  BIDDING: { label: "Enchères en cours", pill: "pill-amber" },
  AGENT_ASSIGNED: { label: "Agent assigné", pill: "pill-blue" },
  PROCESSING: { label: "Traitement", pill: "pill-blue" },
  READY_FOR_PICKUP: { label: "Prêt au retrait", pill: "pill-green" },
  COMPLETED: { label: "Remis", pill: "pill-green" },
  CANCELLED_USER: { label: "Annulé", pill: "pill-red" },
  EXPIRED: { label: "Expiré", pill: "pill-red" },
  PENDING_PAYMENT: { label: "En attente", pill: "pill-amber" },
};
const st = (s: string) => STATUS[s] || { label: s, pill: "pill-gray" };

export default function Transfers() {
  const [items, setItems] = useState<any[]>([]);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<any>(null);
  const [cancelling, setCancelling] = useState(false);

  const load = () => {
    setLoading(true); setErr("");
    api.get("/transfers", { limit: 50 })
      .then((d) => setItems(Array.isArray(d) ? d : d.items || []))
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const cancel = async (t: any) => {
    if (!confirm("Annuler ce transfert ? Le montant sera remboursé sur votre wallet.")) return;
    setCancelling(true);
    try {
      await api.post(`/transfers/${t.id}/cancel`);
      setSelected(null);
      load();
    } catch (e: any) {
      alert(e.message);
    } finally {
      setCancelling(false);
    }
  };

  const cancellable = (t: any) => ["BIDDING", "PENDING_PAYMENT", "NOTIFIED", "CREATED", "PENDING"].includes(t.status) && !t.agent_id;

  return (
    <div className="page">
      <div className="container" style={{ maxWidth: 960 }}>
        <div className="flex-between">
          <div>
            <h1 style={{ fontSize: 26, fontWeight: 900 }}>Mes transferts</h1>
            <p className="muted mt">Historique complet de vos envois</p>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={load}>↻ Actualiser</button>
        </div>

        <div className="card card-pad mt-lg">
          {loading ? <div className="spinner" /> : err ? (
            <div className="empty"><AlertTriangle size={40} color="var(--gold)" style={{margin:"0 auto 12px"}} />{err}<div className="mt"><button className="btn btn-primary btn-sm" onClick={load}>Réessayer</button></div></div>
          ) : items.length === 0 ? (
            <div className="empty"><MailOpen size={40} style={{margin:"0 auto 12px"}} />Aucun transfert pour le moment.<div className="mt"><a href="/send" className="btn btn-primary btn-sm">Faire un premier envoi</a></div></div>
          ) : (
            <table className="table">
              <thead><tr><th>Bénéficiaire</th><th>Montant</th><th>Statut</th><th>Date</th><th></th></tr></thead>
              <tbody>
                {items.map((t) => (
                  <tr key={t.id} style={{ cursor: "pointer" }} onClick={() => setSelected(t)}>
                    <td><b>{t.beneficiary?.full_name || "—"}</b><div className="small muted">{t.destination_country_name || t.destination_country}</div></td>
                    <td><b>{fmtAmount(t.receive_amount, t.destination_currency)}</b><div className="small muted">{fmtAmount(t.send_amount, t.send_currency)}</div></td>
                    <td><span className={`pill ${st(t.status).pill}`}>{st(t.status).label}</span></td>
                    <td className="small muted">{fmtDate(t.created_at)}</td>
                    <td><ChevronRight size={16} className="muted" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Détail */}
        {selected && (
          <div className="card card-pad">
            <div className="flex-between">
              <h3 className="card-title">Détail du transfert</h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setSelected(null)}>✕</button>
            </div>
            <div className="recap-row"><span className="k">Statut</span><span className="v"><span className={`pill ${st(selected.status).pill}`}>{st(selected.status).label}</span></span></div>
            <div className="recap-row"><span className="k">Référence</span><span className="v mono" style={{ fontSize: 12 }}>{selected.id}</span></div>
            <div className="recap-row"><span className="k">Bénéficiaire</span><span className="v">{selected.beneficiary?.full_name} • {selected.beneficiary?.phone}</span></div>
            <div className="recap-row"><span className="k">Envoyé</span><span className="v">{fmtAmount(selected.send_amount, selected.send_currency)}</span></div>
            <div className="recap-row"><span className="k">Reçu</span><span className="v">{fmtAmount(selected.receive_amount, selected.destination_currency)}</span></div>
            <div className="recap-row"><span className="k">Mode</span><span className="v">{selected.delivery_mode === "cash" ? "Remise en espèces" : selected.delivery_mode === "momo" ? "Mobile Money" : "Virement bancaire"}</span></div>
            {selected.status === "READY_FOR_PICKUP" && selected.withdrawal_code && (
              <div className="mt"><p className="small muted" style={{ textAlign: "center" }}>Code de retrait à communiquer au bénéficiaire :</p><div className="code-box">{selected.withdrawal_code}</div></div>
            )}
            <div className="flex mt">
              <a className="btn btn-ghost btn-sm" href={`${API_BASE}/transfers/${selected.id}/receipt-pdf`} target="_blank" rel="noreferrer"><FileText size={14} /> Reçu PDF</a>
              {cancellable(selected) && (
                <button className="btn btn-danger btn-sm" onClick={() => cancel(selected)} disabled={cancelling}>
                  {cancelling ? "Annulation…" : "Annuler + remboursement"}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
