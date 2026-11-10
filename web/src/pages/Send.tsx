import { useEffect, useMemo, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Banknote, Smartphone, Landmark, CheckCircle2, Lock, ArrowRight, ArrowLeft } from "lucide-react";
import { api, fmtAmount } from "../api";
import { useAuth } from "../auth";

type Corridor = {
  country_code: string; country_name: string; flag?: string; currency: string;
  delivery_modes?: string[]; momo_available?: boolean; momo_operators?: string[];
};
type Ben = { id: string; full_name: string; phone: string; country?: string; city?: string; momo_operator?: string; momo_phone?: string };

const MODES: Record<string, { label: string; icon: any; sub: string }> = {
  cash: { label: "Remise en espèces", icon: Banknote, sub: "Retrait chez un agent PAYBID" },
  momo: { label: "Mobile Money", icon: Smartphone, sub: "Crédit instantané du wallet" },
  bank: { label: "Virement bancaire", icon: Landmark, sub: "Sur le compte du bénéficiaire" },
};

const STEPS = ["Destination", "Bénéficiaire", "Montant", "Validation"];
const DRAFT_KEY = "sb_send_wizard";

export default function Send() {
  const { user, refresh } = useAuth();
  const nav = useNavigate();
  const [step, setStep] = useState(0);
  const [countries, setCountries] = useState<Corridor[]>([]);
  const [bens, setBens] = useState<Ben[]>([]);
  const [wallet, setWallet] = useState<any>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const [country, setCountry] = useState<Corridor | null>(null);
  const [ben, setBen] = useState<Ben | null>(null);
  const [newBen, setNewBen] = useState({ full_name: "", phone: "", city: "" });
  const [useNewBen, setUseNewBen] = useState(false);
  const [mode, setMode] = useState("cash");
  const [amount, setAmount] = useState("");
  const [feePct, setFeePct] = useState("2");
  const [rate, setRate] = useState<number | null>(null);
  const [momoOp, setMomoOp] = useState("");
  const [momoPhone, setMomoPhone] = useState("");
  const [purpose, setPurpose] = useState("Aide familiale");
  const [source, setSource] = useState("Salaire");
  const [pin, setPin] = useState("");
  const [confirmed, setConfirmed] = useState<any>(null);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);

  // Restaure le wizard si l'utilisateur revient de la page de connexion
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(DRAFT_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        setStep(s.step ?? 0);
        setAmount(s.amount || ""); setFeePct(s.feePct || "2");
        setMode(s.mode || "cash"); setNewBen(s.newBen || { full_name: "", phone: "", city: "" });
        setUseNewBen(s.useNewBen ?? true); setMomoOp(s.momoOp || ""); setMomoPhone(s.momoPhone || "");
        setPurpose(s.purpose || "Aide familiale"); setSource(s.source || "Salaire");
        if (s.country_code) sessionStorage.setItem("sb_wizard_country", s.country_code);
      }
    } catch {}
    setRestored(true);
  }, []);

  // Persiste l'état du wizard (survit à la redirection login)
  useEffect(() => {
    if (!restored) return;
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify({
      step, country_code: country?.country_code, amount, feePct, mode,
      newBen, useNewBen, momoOp, momoPhone, purpose, source,
    }));
  }, [restored, step, country, amount, feePct, mode, newBen, useNewBen, momoOp, momoPhone, purpose, source]);

  useEffect(() => {
    api.get<any>("/corridors").then((d) => {
      const rows: Corridor[] = Array.isArray(d) ? d : d?.corridors || [];
      setCountries(rows);
      const saved = sessionStorage.getItem("sb_wizard_country");
      if (saved) setCountry(rows.find((c) => c.country_code === saved) || null);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return;
    api.get<Ben[]>("/beneficiaries").then(setBens).catch(() => {});
    api.get("/wallet").then(setWallet).catch(() => {});
  }, [user]);

  const walletCcy = wallet?.currency || "EUR";

  useEffect(() => {
    if (!country) return;
    setRate(null);
    api.get("/transfers/fx-rate", { from_currency: walletCcy, to_currency: country.currency })
      .then((d) => setRate(Number(d.rate)))
      .catch(() => setRate(null));
  }, [country, walletCcy]);

  const modes = useMemo(() => {
    const m = country?.delivery_modes?.length ? country.delivery_modes : ["cash"];
    return m.filter((k) => MODES[k]);
  }, [country]);

  useEffect(() => {
    if (modes.length && !modes.includes(mode)) setMode(modes[0]);
  }, [modes]);

  const sendAmt = Number(amount) || 0;
  const receiveAmt = rate && sendAmt > 0 ? sendAmt * rate : 0;
  const fee = sendAmt * (Number(feePct) || 0) / 100;
  const total = sendAmt + fee;
  const insufficient = wallet && total > Number(wallet.balance || 0);

  const benForDraft = useNewBen
    ? { full_name: newBen.full_name, phone: newBen.phone, country: country?.country_code, city: newBen.city || undefined }
    : ben;

  const canNext = () => {
    if (step === 0) return !!country;
    if (step === 1) return useNewBen || !user ? !!(newBen.full_name && newBen.phone) : !!ben;
    if (step === 2) return sendAmt > 0 && !!rate && (mode !== "momo" || !!(momoPhone || ben?.momo_phone));
    return true;
  };

  const confirm = async () => {
    if (busy || !country || !benForDraft) return;
    setErr("");
    setBusy(true);
    try {
      let did = draftId;
      if (!did) {
        const d = await api.post("/transfers/draft", {
          destination_country: country.country_code,
          destination_currency: country.currency,
          send_currency: walletCcy,
          send_amount: sendAmt,
          receive_amount: Math.round(receiveAmt * 100) / 100,
          fx_rate: rate,
          fee_percent: Number(feePct) || 1,
          delivery_mode: mode,
          beneficiary: benForDraft,
          delivery_details: mode === "momo" ? { momo_operator: momoOp || ben?.momo_operator, momo_number: momoPhone || ben?.momo_phone } : {},
          purpose,
          source_of_funds: source,
        });
        did = d.id;
        setDraftId(did);
      }
      const res = await api.post("/transfers/confirm", { draft_id: did, pin });
      setConfirmed(res);
      sessionStorage.removeItem(DRAFT_KEY);
      sessionStorage.removeItem("sb_wizard_country");
      refresh().catch(() => {});
    } catch (e: any) {
      setErr(e.message || "Erreur lors de la validation");
    } finally {
      setBusy(false);
    }
  };

  /* ── Succès ── */
  if (confirmed) {
    return (
      <div className="page"><div className="container" style={{ maxWidth: 640 }}>
        <div className="card card-pad" style={{ textAlign: "center" }}>
          <CheckCircle2 size={56} color="var(--green)" />
          <h2 style={{ fontSize: 24, fontWeight: 900, marginTop: 8 }}>Transfert créé !</h2>
          <p className="muted mt">
            {confirmed.delivery_mode === "cash"
              ? "Les agents enchérissent — vous serez notifié dès qu'un agent prend en charge votre transfert."
              : "Votre transfert est en cours de traitement."}
          </p>
          <div className="card mt" style={{ padding: 18, textAlign: "left" }}>
            <div className="recap-row"><span className="k">Bénéficiaire reçoit</span><span className="v">{fmtAmount(confirmed.receive_amount || receiveAmt, country?.currency)}</span></div>
            <div className="recap-row"><span className="k">Référence</span><span className="v mono" style={{ fontSize: 12 }}>{confirmed.id || confirmed.transfer_id || "—"}</span></div>
            <div className="recap-row"><span className="k">Statut</span><span className="v"><span className="pill pill-blue">{confirmed.status || "BIDDING"}</span></span></div>
          </div>
          <div className="flex mt" style={{ justifyContent: "center" }}>
            <button className="btn btn-primary" onClick={() => nav("/transfers")}>Suivre le transfert</button>
            <button className="btn btn-ghost" onClick={() => nav("/")}>Accueil</button>
          </div>
        </div>
      </div></div>
    );
  }

  return (
    <div className="page">
      <div className="container" style={{ maxWidth: 760 }}>
        <h1 style={{ fontSize: 26, fontWeight: 900 }}>Envoyer de l'argent</h1>
        <p className="muted mt" style={{ marginBottom: 24 }}>
          {user ? <>Solde wallet : <b>{wallet ? fmtAmount(wallet.balance, wallet.currency) : "…"}</b></>
                : <>Simulez votre transfert librement — la connexion n'est demandée qu'à la confirmation.</>}
        </p>

        <div className="steps">
          {STEPS.map((s, i) => (
            <div key={s} className={`step ${i === step ? "active" : i < step ? "done" : ""}`}>{i + 1}. {s}</div>
          ))}
        </div>
        {err && <div className="alert alert-error">{err}</div>}

        {/* Étape 0 — destination */}
        {step === 0 && (
          <div className="card card-pad">
            <h3 className="card-title">Pays de destination</h3>
            <p className="card-sub">Où envoyez-vous de l'argent ?</p>
            <div className="option-grid">
              {countries.map((c) => (
                <div key={c.country_code} className={`option-tile ${country?.country_code === c.country_code ? "selected" : ""}`} onClick={() => setCountry(c)}>
                  <div className="flag">{c.flag || "🌍"}</div>
                  <div className="ot-title">{c.country_name}</div>
                  <div className="ot-sub">{c.currency}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Étape 1 — bénéficiaire */}
        {step === 1 && (
          <div className="card card-pad">
            <h3 className="card-title">Bénéficiaire</h3>
            <p className="card-sub">Qui reçoit l'argent ?</p>
            {!useNewBen && user && bens.length > 0 && (
              <div className="option-grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(200px,1fr))" }}>
                {bens.map((b) => (
                  <div key={b.id} className={`option-tile ${ben?.id === b.id ? "selected" : ""}`} onClick={() => { setBen(b); if (b.momo_phone) setMomoPhone(b.momo_phone); if (b.momo_operator) setMomoOp(b.momo_operator); }}>
                    <div className="ot-title">{b.full_name}</div>
                    <div className="ot-sub">{b.phone}{b.city ? ` · ${b.city}` : ""}</div>
                  </div>
                ))}
              </div>
            )}
            {useNewBen || !user ? (
              <div className="form-row mt">
                <div className="field"><label>Nom complet</label><input value={newBen.full_name} onChange={(e) => setNewBen({ ...newBen, full_name: e.target.value })} /></div>
                <div className="field"><label>Téléphone</label><input value={newBen.phone} onChange={(e) => setNewBen({ ...newBen, phone: e.target.value })} placeholder="+237…" /></div>
                <div className="field"><label>Ville</label><input value={newBen.city} onChange={(e) => setNewBen({ ...newBen, city: e.target.value })} /></div>
              </div>
            ) : null}
            {user && (
              <button className="btn btn-ghost btn-sm mt" onClick={() => { setUseNewBen(!useNewBen); setBen(null); }}>
                {useNewBen ? "← Choisir un bénéficiaire enregistré" : "+ Nouveau bénéficiaire"}
              </button>
            )}
          </div>
        )}

        {/* Étape 2 — montant + mode */}
        {step === 2 && (
          <div className="card card-pad">
            <h3 className="card-title">Montant et mode de remise</h3>
            <p className="card-sub">Vers {country?.flag} {country?.country_name} — taux live : 1 {walletCcy} = {rate ? rate.toLocaleString("fr-FR", { maximumFractionDigits: 4 }) : "…"} {country?.currency}</p>
            <div className="form-row">
              <div className="field">
                <label>Vous envoyez ({walletCcy})</label>
                <input type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="100" />
              </div>
              <div className="field">
                <label>Frais max acceptés (%)</label>
                <input type="number" min="0.5" max="10" step="0.1" value={feePct} onChange={(e) => setFeePct(e.target.value)} />
                <div className="hint">Les agents enchérissent en dessous — vous pouvez payer moins.</div>
              </div>
            </div>
            <div className="alert alert-info">
              {sendAmt > 0 && rate
                ? <>Le bénéficiaire reçoit <b>{fmtAmount(receiveAmt, country?.currency)}</b> • Frais max {fmtAmount(fee, walletCcy)} • Total <b>{fmtAmount(total, walletCcy)}</b></>
                : "Saisissez un montant pour voir l'estimation"}
            </div>
            <div className="field"><label>Mode de remise</label></div>
            <div className="option-grid">
              {modes.map((m) => {
                const Icon = MODES[m].icon;
                return (
                  <div key={m} className={`option-tile ${mode === m ? "selected" : ""}`} onClick={() => setMode(m)}>
                    <div className="flag"><Icon size={26} color={mode === m ? "var(--green-dark)" : "var(--muted)"} /></div>
                    <div className="ot-title">{MODES[m].label}</div>
                    <div className="ot-sub">{MODES[m].sub}</div>
                  </div>
                );
              })}
            </div>
            {mode === "momo" && (
              <div className="form-row mt">
                <div className="field"><label>Opérateur</label><input value={momoOp} onChange={(e) => setMomoOp(e.target.value)} placeholder="Orange Money, MTN, Wave…" /></div>
                <div className="field"><label>Numéro Mobile Money</label><input value={momoPhone} onChange={(e) => setMomoPhone(e.target.value)} placeholder="+237…" /></div>
              </div>
            )}
            <div className="form-row mt">
              <div className="field">
                <label>Motif</label>
                <select value={purpose} onChange={(e) => setPurpose(e.target.value)}>
                  {["Aide familiale", "Études", "Santé", "Business", "Autre"].map((p) => <option key={p}>{p}</option>)}
                </select>
              </div>
              <div className="field">
                <label>Source des fonds</label>
                <select value={source} onChange={(e) => setSource(e.target.value)}>
                  {["Salaire", "Épargne", "Business", "Autre"].map((p) => <option key={p}>{p}</option>)}
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Étape 3 — récap + PIN */}
        {step === 3 && (
          <div className="card card-pad">
            <h3 className="card-title">Récapitulatif</h3>
            <p className="card-sub">Vérifiez puis confirmez avec votre code PIN</p>
            <div className="recap-row"><span className="k">Destination</span><span className="v">{country?.flag} {country?.country_name}</span></div>
            <div className="recap-row"><span className="k">Bénéficiaire</span><span className="v">{benForDraft?.full_name} • {benForDraft?.phone}</span></div>
            <div className="recap-row"><span className="k">Mode</span><span className="v">{MODES[mode]?.label}</span></div>
            <div className="recap-row"><span className="k">Vous envoyez</span><span className="v">{fmtAmount(sendAmt, walletCcy)}</span></div>
            <div className="recap-row"><span className="k">Frais (max {feePct}%)</span><span className="v">{fmtAmount(fee, walletCcy)}</span></div>
            <div className="recap-row"><span className="k">Taux appliqué</span><span className="v">1 {walletCcy} = {rate?.toLocaleString("fr-FR", { maximumFractionDigits: 4 })} {country?.currency}</span></div>
            <div className="recap-row total"><span className="k">Le bénéficiaire reçoit</span><span className="v">{fmtAmount(receiveAmt, country?.currency)}</span></div>
            {insufficient && <div className="alert alert-warn mt">Solde insuffisant — <a href="/wallet" style={{ fontWeight: 800 }}>rechargez votre wallet</a> puis revenez confirmer.</div>}
            {!user ? (
              <div className="mt" style={{ background: "var(--blue-soft)", borderRadius: "var(--radius)", padding: 22, textAlign: "center" }}>
                <Lock size={30} color="#1e40af" />
                <h4 style={{ fontWeight: 800, marginTop: 6 }}>Connectez-vous pour confirmer</h4>
                <p className="small" style={{ color: "#1e40af", marginTop: 6, lineHeight: 1.6 }}>
                  Votre transfert est prêt et conservé — connectez-vous ou créez un compte
                  gratuit pour le valider avec votre code PIN.
                </p>
                <div className="flex mt" style={{ justifyContent: "center" }}>
                  <Link to="/login" state={{ from: "/send" }} className="btn btn-primary">Se connecter</Link>
                  <Link to="/signup" className="btn btn-ghost">Créer un compte</Link>
                </div>
              </div>
            ) : (
              <>
                <div className="field mt">
                  <label>Code PIN de transaction</label>
                  <input type="password" inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} placeholder="••••••" style={{ letterSpacing: 6, fontSize: 20, textAlign: "center" }} />
                </div>
                <button className="btn btn-primary btn-block btn-lg" disabled={busy || pin.length < 4 || insufficient} onClick={confirm}>
                  {busy ? "Validation…" : `Confirmer — ${fmtAmount(total, walletCcy)}`}
                </button>
              </>
            )}
          </div>
        )}

        <div className="flex-between mt-lg">
          <button className="btn btn-ghost" disabled={step === 0} onClick={() => setStep(step - 1)}><ArrowLeft size={15} /> Retour</button>
          {step < 3 && (
            <button className="btn btn-primary" disabled={!canNext()} onClick={() => setStep(step + 1)}>
              Continuer <ArrowRight size={15} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
