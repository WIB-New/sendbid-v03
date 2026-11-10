import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle, MailOpen, FileText, ChevronRight, RefreshCw, X,
  ArrowRight, Banknote, Smartphone, Landmark, Send,
} from "lucide-react";
import { api, fmtAmount, fmtDate, API_BASE } from "../api";
import Pager, { PAGE_SIZE } from "../components/Pager";

const STATUS: Record<string, { label: string; pill: string }> = {
  BIDDING: { label: "Recherche d'agent", pill: "pill-amber" },
  AGENT_ASSIGNED: { label: "Agent assigné", pill: "pill-blue" },
  PROCESSING: { label: "Traitement", pill: "pill-blue" },
  READY_FOR_PICKUP: { label: "Prêt au retrait", pill: "pill-green" },
  COMPLETED: { label: "Remis", pill: "pill-green" },
  CANCELLED_USER: { label: "Annulé", pill: "pill-red" },
  CANCELLED: { label: "Annulé", pill: "pill-red" },
  EXPIRED: { label: "Expiré", pill: "pill-red" },
  PENDING_PAYMENT: { label: "En attente", pill: "pill-amber" },
  CREATED: { label: "Créé", pill: "pill-amber" },
};
const st = (s: string) => STATUS[s] || { label: s || "—", pill: "pill-gray" };

const MODE_META: Record<string, { label: string; icon: any }> = {
  cash: { label: "Remise en espèces", icon: Banknote },
  momo: { label: "Mobile Money", icon: Smartphone },
  bank: { label: "Virement bancaire", icon: Landmark },
};

const FILTERS = [
  { key: "all", label: "Tous" },
  { key: "active", label: "En cours" },
  { key: "done", label: "Remis" },
  { key: "closed", label: "Annulés / expirés" },
];
const ACTIVE = ["BIDDING", "AGENT_ASSIGNED", "PROCESSING", "READY_FOR_PICKUP", "PENDING_PAYMENT", "CREATED", "PENDING", "NOTIFIED"];
const DONE = ["COMPLETED"];

// Étapes de progression du transfert (timeline du détail)
const TIMELINE = [
  { key: "created", label: "Transfert créé", match: (t: any) => !!t.created_at },
  { key: "agent", label: "Agent trouvé", match: (t: any) => !!t.agent_id || ["AGENT_ASSIGNED", "PROCESSING", "READY_FOR_PICKUP", "COMPLETED"].includes(t.status) },
  { key: "ready", label: "Prêt au retrait", match: (t: any) => ["READY_FOR_PICKUP", "COMPLETED"].includes(t.status) },
  { key: "done", label: "Argent remis", match: (t: any) => t.status === "COMPLETED" },
];

const initials = (name?: string) =>
  (name || "?").split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

const AV_BG = ["var(--green-soft)", "var(--blue-soft)", "#fef3c7", "#f3e8ff", "var(--red-soft)"];
const AV_FG = ["var(--green-dark)", "var(--blue)", "#92400e", "var(--purple)", "var(--red)"];
const avColor = (seed: string) => {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) % 997;
  const i = h % AV_BG.length;
  return { bg: AV_BG[i], fg: AV_FG[i] };
};

export default function Transfers() {
  const [items, setItems] = useState<any[]>([]);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<any>(null);
  const [cancelling, setCancelling] = useState(false);
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);

  const load = () => {
    setLoading(true); setErr("");
    api.get("/transfers", { limit: 50 })
      .then((d) => setItems(Array.isArray(d) ? d : d.items || []))
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const filtered = useMemo(() => items.filter((t) => {
    if (filter === "active") return ACTIVE.includes(t.status);
    if (filter === "done") return DONE.includes(t.status);
    if (filter === "closed") return !ACTIVE.includes(t.status) && !DONE.includes(t.status);
    return true;
  }), [items, filter]);

  useEffect(() => setPage(1), [filter]);
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Fermer la modale avec Échap
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setSelected(null); };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [selected]);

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
          <button className="btn btn-ghost btn-sm" onClick={load}><RefreshCw size={14} /> Actualiser</button>
        </div>

        <div className="filter-tabs mt-lg">
          {FILTERS.map((f) => (
            <button key={f.key} className={`filter-tab ${filter === f.key ? "active" : ""}`} onClick={() => setFilter(f.key)}>
              {f.label}
              {f.key !== "all" && (
                <span className="small" style={{ opacity: 0.7 }}>
                  {" "}({items.filter((t) => f.key === "active" ? ACTIVE.includes(t.status) : f.key === "done" ? DONE.includes(t.status) : !ACTIVE.includes(t.status) && !DONE.includes(t.status)).length})
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="card mt">
          {loading ? <div className="spinner" /> : err ? (
            <div className="empty"><AlertTriangle size={40} color="var(--gold)" style={{ margin: "0 auto 12px" }} />{err}<div className="mt"><button className="btn btn-primary btn-sm" onClick={load}>Réessayer</button></div></div>
          ) : filtered.length === 0 ? (
            <div className="empty">
              <MailOpen size={40} color="var(--muted-2)" style={{ margin: "0 auto 12px" }} />
              {items.length === 0 ? "Aucun transfert pour le moment." : "Aucun transfert dans cette catégorie."}
              <div className="mt"><Link to="/send" className="btn btn-primary btn-sm"><Send size={14} /> Faire un envoi</Link></div>
            </div>
          ) : (
            paged.map((t) => {
              const name = t.beneficiary?.full_name || "Bénéficiaire";
              const c = avColor(name);
              return (
                <div key={t.id} className="trow" onClick={() => setSelected(t)}>
                  <div className="av" style={{ background: c.bg, color: c.fg }}>{initials(name)}</div>
                  <div className="meta">
                    <div className="n">{name}</div>
                    <div className="s">{t.destination_country_name || t.destination_country} • {MODE_META[t.delivery_mode]?.label || t.delivery_mode || "—"} • {fmtDate(t.created_at)}</div>
                  </div>
                  <div className="amt">
                    <div className="v">{fmtAmount(t.receive_amount, t.destination_currency)}</div>
                    <div className="s">envoyé {fmtAmount(t.send_amount, t.send_currency)}</div>
                  </div>
                  <span className={`pill ${st(t.status).pill}`}>{st(t.status).label}</span>
                  <ChevronRight size={16} color="var(--muted-2)" />
                </div>
              );
            })
          )}
          <Pager page={page} total={filtered.length} onPage={setPage} />
        </div>

        {/* Détail — modale style Wise */}
        {selected && (
          <div className="modal-backdrop" onClick={() => setSelected(null)}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
              <div className="modal-head">
                <div>
                  <h3 style={{ fontSize: 18, fontWeight: 900 }}>Détail du transfert</h3>
                  <div className="small muted mono" style={{ fontSize: 11.5, marginTop: 3 }}>{selected.id}</div>
                </div>
                <div className="flex" style={{ gap: 8 }}>
                  <span className={`pill ${st(selected.status).pill}`}>{st(selected.status).label}</span>
                  <button className="modal-close" onClick={() => setSelected(null)} aria-label="Fermer"><X size={17} /></button>
                </div>
              </div>

              <div className="modal-body">
                {/* Montant principal */}
                <div className="modal-amount">
                  <div className="small muted">Le bénéficiaire reçoit</div>
                  <div className="v">{fmtAmount(selected.receive_amount, selected.destination_currency)}</div>
                  <div className="small muted">envoyé {fmtAmount(selected.send_amount, selected.send_currency)}</div>
                </div>

                {/* Timeline de progression */}
                <div className="tline">
                  {TIMELINE.map((s) => (
                    <div key={s.key} className={`tstep ${s.match(selected) ? "done" : ""}`}>
                      {s.label}
                    </div>
                  ))}
                </div>

                <div className="recap-row"><span className="k">Bénéficiaire</span><span className="v">{selected.beneficiary?.full_name} {selected.beneficiary?.phone ? `• ${selected.beneficiary.phone}` : ""}</span></div>
                <div className="recap-row"><span className="k">Destination</span><span className="v">{selected.destination_country_name || selected.destination_country}</span></div>
                <div className="recap-row"><span className="k">Mode</span><span className="v">{MODE_META[selected.delivery_mode]?.label || selected.delivery_mode || "—"}</span></div>
                <div className="recap-row"><span className="k">Date</span><span className="v">{fmtDate(selected.created_at)}</span></div>

                {selected.status === "READY_FOR_PICKUP" && selected.withdrawal_code && (
                  <div className="mt"><p className="small muted" style={{ textAlign: "center" }}>Code de retrait à communiquer au bénéficiaire :</p><div className="code-box">{selected.withdrawal_code}</div></div>
                )}
              </div>

              <div className="modal-foot">
                <a className="btn btn-ghost btn-sm" href={`${API_BASE}/transfers/${selected.id}/receipt-pdf`} target="_blank" rel="noopener noreferrer"><FileText size={14} /> Reçu PDF</a>
                <Link className="btn btn-ghost btn-sm" to="/receive">Suivre <ArrowRight size={13} /></Link>
                {cancellable(selected) && (
                  <button className="btn btn-danger btn-sm" onClick={() => cancel(selected)} disabled={cancelling}>
                    {cancelling ? "Annulation…" : "Annuler + remboursement"}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
