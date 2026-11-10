import { useEffect, useState } from "react";
import { api, fmtAmount, fmtDate } from "../api";
import Pager, { PAGE_SIZE } from "../components/Pager";
import { useAuth } from "../auth";
import {
  CreditCard, Receipt, ArrowRight, ArrowDownLeft, ArrowUpRight,
  ShieldCheck, RefreshCw, Wallet as WalletIcon, AtSign, BadgeCheck,
} from "lucide-react";

const TX_LABEL: Record<string, string> = {
  p2p_out: "Virement envoyé",
  p2p_in: "Virement reçu",
  p2p: "Virement SBTag",
  credit: "Crédit", debit: "Débit", recharge: "Recharge", transfer: "Transfert",
  refund: "Remboursement", withdraw: "Retrait", commission: "Commission",
  payment: "Paiement", fee: "Frais",
};
const CREDIT_TYPES = ["credit", "recharge", "refund", "commission"];

const QUICK = [20, 50, 100, 200];

export default function Wallet() {
  const { user } = useAuth();
  const [wallet, setWallet] = useState<any>(null);
  const [txs, setTxs] = useState<any[]>([]);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [rechargeErr, setRechargeErr] = useState("");
  const [page, setPage] = useState(1);

  // P2P SBTag
  const [p2p, setP2p] = useState({ tag: "", amount: "", note: "", pin: "" });
  const [p2pBusy, setP2pBusy] = useState(false);
  const [p2pMsg, setP2pMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [p2pWho, setP2pWho] = useState<any>(null);

  const load = () => {
    setLoading(true); setErr("");
    Promise.all([
      api.get("/wallet").then(setWallet),
      api.get("/wallet/transactions", { limit: 30 }).then((d) => setTxs(Array.isArray(d) ? d : d.items || [])),
    ]).catch((e) => setErr(e.message)).finally(() => setLoading(false));
  };
  useEffect(load, []);

  const recharge = async () => {
    const amt = Number(amount);
    if (!amt || amt <= 0) return;
    setRechargeErr(""); setBusy(true);
    try {
      const d = await api.post("/payments/checkout/session", { amount: amt, origin_url: window.location.origin });
      const url = d.url || d.checkout_url || d.session_url;
      // Sécurité : n'accepter qu'une redirection HTTPS (Stripe/checkout légitime)
      if (url && /^https:\/\//i.test(url)) window.location.href = url;
      else setRechargeErr("URL de paiement invalide ou introuvable");
    } catch (e: any) {
      setRechargeErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const lookupTag = async () => {
    const tag = p2p.tag.trim().replace(/^@/, "").toUpperCase();
    if (!/^SB[A-Z0-9]+$/i.test(tag)) { setP2pWho(null); return; }
    try {
      setP2pWho(await api.get(`/users/by-tag/${tag}`));
    } catch { setP2pWho(null); }
  };

  const sendP2P = async () => {
    const amt = Number(p2p.amount);
    if (!p2p.tag.trim() || !amt || amt <= 0 || p2p.pin.length < 4) return;
    setP2pBusy(true); setP2pMsg(null);
    try {
      const d = await api.post("/wallet/p2p", {
        recipient_identifier: p2p.tag.trim().replace(/^@/, ""),
        amount: amt,
        note: p2p.note || undefined,
        pin: p2p.pin,
      });
      setP2pMsg({ ok: true, text: `Envoyé ! ${fmtAmount(d.received_amount, d.received_currency)} reçus par le bénéficiaire.` });
      setP2p({ tag: "", amount: "", note: "", pin: "" });
      setP2pWho(null);
      load();
    } catch (e: any) {
      setP2pMsg({ ok: false, text: e.message || "Envoi impossible" });
    } finally {
      setP2pBusy(false);
    }
  };

  const txLabel = (t: any) => TX_LABEL[t.type] || t.type || "Opération";
  const isCredit = (t: any) => Number(t.amount) >= 0 || CREDIT_TYPES.includes(t.type);

  return (
    <div className="page">
      <div className="container" style={{ maxWidth: 920 }}>
        <div className="flex-between">
          <div>
            <h1 style={{ fontSize: 26, fontWeight: 900 }}>Mon Wallet</h1>
            <p className="muted mt">Solde, recharge et historique de vos opérations</p>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={load}><RefreshCw size={14} /> Actualiser</button>
        </div>

        {loading ? <div className="spinner" /> : err ? (
          <div className="alert alert-error mt-lg">{err} <button className="btn btn-primary btn-sm" style={{ marginLeft: 10 }} onClick={load}>Réessayer</button></div>
        ) : (
          <>
            <div className="grid-2 mt-lg">
              {/* Solde */}
              <div className="card card-pad balance-card" style={{ background: "linear-gradient(135deg, var(--navy), var(--navy-3))", color: "#fff" }}>
                <div className="flex-between">
                  <div className="small" style={{ color: "rgba(255,255,255,0.65)", textTransform: "uppercase", letterSpacing: 0.6, fontWeight: 700 }}>Solde disponible</div>
                  <WalletIcon size={20} color="rgba(255,255,255,0.5)" />
                </div>
                <div style={{ fontSize: 40, fontWeight: 900, marginTop: 8 }}>{fmtAmount(wallet?.balance, wallet?.currency)}</div>
                <div className="small mt" style={{ color: "rgba(255,255,255,0.55)" }}>
                  Devise du compte : <b style={{ color: "#fff" }}>{wallet?.currency || "—"}</b>
                </div>
                <div className="small" style={{ color: "rgba(255,255,255,0.45)", marginTop: 14, display: "flex", alignItems: "center", gap: 6 }}>
                  <ShieldCheck size={14} /> Fonds sécurisés — opérations protégées par votre PIN
                </div>
              </div>

              {/* Recharge */}
              <div className="card card-pad">
                <h3 className="card-title flex"><CreditCard size={18} style={{ marginRight: 8 }} /> Recharger mon solde</h3>
                <p className="card-sub">Par carte bancaire — paiement sécurisé Stripe</p>
                {rechargeErr && <div className="alert alert-error">{rechargeErr}</div>}
                <div className="amt-chips">
                  {QUICK.map((q) => (
                    <button key={q} className={`amt-chip ${Number(amount) === q ? "active" : ""}`} onClick={() => setAmount(String(q))}>
                      {q} {wallet?.currency || "EUR"}
                    </button>
                  ))}
                </div>
                <div className="field">
                  <label>Montant ({wallet?.currency || "EUR"})</label>
                  <input type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="50" />
                </div>
                <button className="btn btn-primary btn-block" onClick={recharge} disabled={busy || !amount}>
                  {busy ? "Redirection…" : <>Payer par carte <ArrowRight size={15} /></>}
                </button>
                <p className="hint small muted mt" style={{ textAlign: "center" }}>Paiement 100% sécurisé par Stripe • Le solde est crédité après validation</p>
              </div>
            </div>

            {/* P2P — virement entre proches via SBTag */}
            <div className="card card-pad mt-lg" id="p2p">
              <div className="flex-between" style={{ flexWrap: "wrap", gap: 10 }}>
                <div>
                  <h3 className="card-title flex"><AtSign size={18} style={{ marginRight: 8 }} /> Envoyer à un proche — SBTag</h3>
                  <p className="card-sub">Virement instantané wallet → wallet, sans agent</p>
                </div>
                {user?.profile_id && (
                  <span className="pill pill-green" style={{ fontSize: 13 }}>
                    <BadgeCheck size={13} /> Votre tag : @{user.profile_id}
                  </span>
                )}
              </div>
              {p2pMsg && <div className={`alert ${p2pMsg.ok ? "alert-success" : "alert-error"}`}>{p2pMsg.text}</div>}
              <div className="form-row mt">
                <div className="field">
                  <label>Destinataire (@SBTag, email ou téléphone)</label>
                  <div className="flex" style={{ gap: 8 }}>
                    <input
                      value={p2p.tag}
                      onChange={(e) => { setP2p({ ...p2p, tag: e.target.value }); setP2pWho(null); }}
                      onBlur={lookupTag}
                      placeholder="@SB000123 ou +237…"
                      style={{ flex: 1 }}
                    />
                    <button type="button" className="btn btn-ghost btn-sm" onClick={lookupTag}>Vérifier</button>
                  </div>
                  {p2pWho && (
                    <div className="small" style={{ marginTop: 6, color: "var(--green-dark)", fontWeight: 700 }}>
                      ✓ {p2pWho.full_name}{p2pWho.city ? ` — ${p2pWho.city}` : ""}
                    </div>
                  )}
                </div>
                <div className="field">
                  <label>Montant ({wallet?.currency || "EUR"})</label>
                  <input type="number" min="1" value={p2p.amount} onChange={(e) => setP2p({ ...p2p, amount: e.target.value })} placeholder="25" />
                </div>
              </div>
              <div className="form-row">
                <div className="field">
                  <label>Message (optionnel)</label>
                  <input value={p2p.note} onChange={(e) => setP2p({ ...p2p, note: e.target.value })} placeholder="Pour la rentré…" />
                </div>
                <div className="field">
                  <label>Code PIN</label>
                  <input type="password" inputMode="numeric" maxLength={6} value={p2p.pin} onChange={(e) => setP2p({ ...p2p, pin: e.target.value.replace(/\D/g, "") })} placeholder="••••••" style={{ letterSpacing: 6 }} />
                </div>
              </div>
              <button
                className="btn btn-primary"
                onClick={sendP2P}
                disabled={p2pBusy || !p2p.tag.trim() || !(Number(p2p.amount) > 0) || p2p.pin.length < 4}
              >
                {p2pBusy ? "Envoi en cours…" : <>Envoyer <ArrowRight size={15} /></>}
              </button>
              <p className="hint small muted mt" style={{ textAlign: "center" }}>Conversion de devise au taux live si les wallets sont dans des devises différentes</p>
            </div>

            {/* Historique */}
            <div className="card mt-lg">
              <div className="card-pad" style={{ paddingBottom: 8 }}>
                <h3 className="card-title">Dernières opérations</h3>
                <p className="card-sub" style={{ marginBottom: 6 }}>30 derniers mouvements du wallet</p>
              </div>
              {txs.length === 0 ? (
                <div className="empty"><Receipt size={40} color="var(--muted-2)" style={{ margin: "0 auto 12px" }} />Aucune opération pour le moment.</div>
              ) : (
                txs.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((t, i) => {
                  const credit = isCredit(t);
                  return (
                    <div key={t.id || i} className="trow" style={{ cursor: "default" }}>
                      <div className={`txi ${credit ? "in" : "out"}`}>
                        {credit ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}
                      </div>
                      <div className="meta">
                        <div className="n">{txLabel(t)}</div>
                        <div className="s">{t.label || t.description || t.reference || fmtDate(t.created_at)}</div>
                      </div>
                      <div className="amt">
                        <div className="v" style={{ color: credit ? "var(--green-dark)" : "var(--red)" }}>
                          {credit ? "+" : "−"}{fmtAmount(Math.abs(Number(t.amount) || 0), wallet?.currency)}
                        </div>
                        <div className="s">{fmtDate(t.created_at)}</div>
                      </div>
                    </div>
                  );
                })
              )}
              <Pager page={page} total={txs.length} onPage={setPage} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
