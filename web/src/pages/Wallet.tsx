import { useEffect, useState } from "react";
import { api, fmtAmount, fmtDate } from "../api";
import { CreditCard, Receipt, ArrowRight } from "lucide-react";

const TX_LABEL: Record<string, string> = {
  credit: "Crédit", debit: "Débit", recharge: "Recharge", transfer: "Transfert",
  refund: "Remboursement", withdraw: "Retrait", commission: "Commission",
};

export default function Wallet() {
  const [wallet, setWallet] = useState<any>(null);
  const [txs, setTxs] = useState<any[]>([]);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [rechargeErr, setRechargeErr] = useState("");

  const load = () => {
    setLoading(true);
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
      if (url) window.location.href = url;
      else setRechargeErr("URL de paiement introuvable");
    } catch (e: any) {
      setRechargeErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const txLabel = (t: any) => TX_LABEL[t.type] || t.type || "Opération";

  return (
    <div className="page">
      <div className="container" style={{ maxWidth: 860 }}>
        <h1 style={{ fontSize: 26, fontWeight: 900 }}>Mon Wallet</h1>
        <p className="muted mt">Solde, recharge et historique de vos opérations</p>

        {loading ? <div className="spinner" /> : err ? (
          <div className="alert alert-error mt">{err}</div>
        ) : (
          <>
            <div className="grid-2 mt-lg">
              {/* Solde */}
              <div className="card card-pad" style={{ background: "linear-gradient(135deg, var(--navy), var(--navy-3))", color: "#fff" }}>
                <div className="small" style={{ color: "rgba(255,255,255,0.65)" }}>Solde disponible</div>
                <div style={{ fontSize: 38, fontWeight: 900, marginTop: 6 }}>{fmtAmount(wallet?.balance, wallet?.currency)}</div>
                <div className="small mt" style={{ color: "rgba(255,255,255,0.55)" }}>Devise : {wallet?.currency || "—"}</div>
              </div>
              {/* Recharge */}
              <div className="card card-pad">
                <h3 className="card-title flex"><CreditCard size={18} style={{marginRight:8}} /> Recharger</h3>
                <p className="card-sub">Par carte bancaire (Stripe sécurisé)</p>
                {rechargeErr && <div className="alert alert-error">{rechargeErr}</div>}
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

            {/* Historique */}
            <div className="card card-pad mt-lg">
              <h3 className="card-title">Dernières opérations</h3>
              <p className="card-sub">30 derniers mouvements du wallet</p>
              {txs.length === 0 ? (
                <div className="empty"><Receipt size={40} style={{margin:"0 auto 12px"}} />Aucune opération pour le moment.</div>
              ) : (
                <table className="table">
                  <thead><tr><th>Opération</th><th>Montant</th><th>Date</th></tr></thead>
                  <tbody>
                    {txs.map((t, i) => {
                      const isCredit = Number(t.amount) >= 0 || ["credit", "recharge", "refund"].includes(t.type);
                      return (
                        <tr key={t.id || i}>
                          <td><b>{txLabel(t)}</b><div className="small muted">{t.label || t.description || t.reference || ""}</div></td>
                          <td><b style={{ color: isCredit ? "var(--green-dark)" : "var(--red)" }}>{isCredit ? "+" : ""}{fmtAmount(Math.abs(Number(t.amount) || 0), wallet?.currency)}</b></td>
                          <td className="small muted">{fmtDate(t.created_at)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
