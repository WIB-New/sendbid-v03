import { useEffect, useMemo, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
  Banknote, Smartphone, Landmark, CheckCircle2, Lock, ArrowRight, ArrowLeft,
  Send as SendIcon, User, Check, AlertTriangle, Wallet as WalletIcon,
} from "lucide-react";
import { api, fmtAmount } from "../api";
import { useAuth } from "../auth";

type Corridor = {
  country_code: string; country_name: string; flag?: string; currency: string;
  delivery_modes?: string[]; momo_available?: boolean; momo_operators?: string[]; agents_count?: number;
};
type Ben = { id: string; full_name: string; phone: string; country?: string; city?: string; momo_operator?: string; momo_phone?: string };

const MODES: Record<string, { label: string; icon: any; sub: string; eta: string }> = {
  cash: { label: "Retrait en espèces", icon: Banknote, sub: "Chez un agent PAYBID certifié", eta: "Quelques minutes" },
  momo: { label: "Mobile Money", icon: Smartphone, sub: "Crédit direct du wallet mobile", eta: "Instantané" },
  bank: { label: "Virement bancaire", icon: Landmark, sub: "Compte bancaire du bénéficiaire", eta: "24-48h" },
};

const STEPS = ["Votre transfert", "Bénéficiaire", "Validation"];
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

  // Restaure le wizard après retour de la page login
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

  // Persiste l'état (survit à la redirection login)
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
      else {
        const cm = rows.find((c) => c.country_code === "CM");
        if (cm) setCountry(cm);
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return;
    api.get<Ben[]>("/beneficiaries").then(setBens).catch(() => {});
    api.get("/wallet").then(setWallet).catch(() => {});
  }, [user]);

  const walletCcy = wallet?.currency || "EUR";

  // Destinations populaires en tête de liste, reste du monde ensuite
  const POPULAR = ["CM", "SN", "CI", "FR", "MA", "NG", "GH", "CD", "BJ", "TG", "ML", "BF", "GN", "CG", "RW", "MG"];
  const featured = useMemo(() => {
    const seen = new Map<string, Corridor>();
    countries.filter((c) => (c.agents_count || 0) > 0).forEach((c) => seen.set(c.country_code, c));
    POPULAR.forEach((code) => { const c = countries.find((x) => x.country_code === code); if (c) seen.set(code, c); });
    return [...seen.values()];
  }, [countries]);
  const rest = useMemo(
    () => countries.filter((c) => !featured.some((f) => f.country_code === c.country_code)),
    [countries, featured]
  );

  useEffect(() => {
    if (!country) return;
    setRate(null);
    api.get("/transfers/fx-rate", { from_currency: walletCcy, to_currency: country.currency })
      .then((d) => setRate(Number(d.rate)))
      .catch(() => setRate(null));
  }, [country, walletCcy]);

  const modes = useMemo(() => {
    const m = country?.delivery_modes?.length ? country.delivery_modes : ["cash", "momo", "bank"];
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

  const benForDraft = useNewBen || !user
    ? { full_name: newBen.full_name, phone: newBen.phone, country: country?.country_code, city: newBen.city || undefined }
    : ben;

  const canNext = () => {
    if (step === 0) return !!country && sendAmt > 0 && !!rate;
    if (step === 1) {
      const base = useNewBen || !user ? !!(newBen.full_name && newBen.phone) : !!ben;
      return base && (mode !== "momo" || !!(momoPhone || ben?.momo_phone || newBen.phone));
    }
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
          delivery_details: mode === "momo" ? { momo_operator: momoOp || ben?.momo_operator, momo_number: momoPhone || ben?.momo_phone || newBen.phone } : {},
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

  /* ═══ SUCCÈS ═══ */
  if (confirmed) {
    return (
      <div className="page"><div className="container" style={{ maxWidth: 620 }}>
        <div className="card card-pad" style={{ textAlign: "center", padding: 44 }}>
          <div style={{ width: 84, height: 84, borderRadius: "50%", background: "var(--green-soft)", display: "grid", placeItems: "center", margin: "0 auto" }}>
            <CheckCircle2 size={46} color="var(--green-dark)" />
          </div>
          <h2 style={{ fontSize: 25, fontWeight: 900, marginTop: 18 }}>Transfert créé</h2>
          <p className="muted mt">
            {confirmed.delivery_mode === "cash" || mode === "cash"
              ? "Les agents PAYBID enchérissent — vous serez notifié dès la prise en charge."
              : "Votre transfert est en cours de traitement."}
          </p>
          <div className="card mt" style={{ padding: 20, textAlign: "left" }}>
            <div className="recap-row"><span className="k">Le bénéficiaire reçoit</span><span className="v" style={{ color: "var(--green-dark)", fontSize: 18 }}>{fmtAmount(confirmed.receive_amount || receiveAmt, country?.currency)}</span></div>
            <div className="recap-row"><span className="k">Référence</span><span className="v mono" style={{ fontSize: 12 }}>{confirmed.id || confirmed.transfer_id || "—"}</span></div>
            <div className="recap-row"><span className="k">Statut</span><span className="v"><span className="pill pill-blue">{confirmed.status || "EN COURS"}</span></span></div>
          </div>
          <div className="flex mt" style={{ justifyContent: "center" }}>
            <button className="btn btn-primary" onClick={() => nav("/transfers")}>Suivre le transfert</button>
            <button className="btn btn-ghost" onClick={() => nav("/")}>Accueil</button>
          </div>
        </div>
      </div></div>
    );
  }

  const M = MODES[mode];

  return (
    <div className="page" style={{ background: "#f8fafc" }}>
      <div className="container" style={{ maxWidth: 1060 }}>
        <h1 style={{ fontSize: 25, fontWeight: 900 }}>Envoyer de l'argent</h1>
        <p className="muted mt" style={{ marginBottom: 26 }}>
          {user ? "Estimation en direct, confirmation par PIN." : "Simulez librement — la connexion n'est demandée qu'à la validation."}
        </p>

        {/* Steps */}
        <div className="wizard-steps">
          {STEPS.map((s, i) => (
            <div key={s} className={`wizard-step ${i === step ? "active" : i < step ? "done" : ""}`}>
              <span className="n">{i < step ? <Check size={14} /> : i + 1}</span> {s}
            </div>
          ))}
        </div>

        <div className="send-layout">
          {/* ═══ Colonne formulaire ═══ */}
          <div>
            {err && <div className="alert alert-error"><AlertTriangle size={15} style={{ display: "inline", verticalAlign: "-2px" }} /> {err}</div>}

            {/* Étape 0 — montant + destination + mode */}
            {step === 0 && (
              <div className="card card-pad">
                <h3 className="card-title">Destination et montant</h3>
                <p className="card-sub">Choisissez le pays et la somme à envoyer</p>
                <div className="field">
                  <label>Pays de destination</label>
                  <select value={country?.country_code || ""} onChange={(e) => setCountry(countries.find((c) => c.country_code === e.target.value) || null)}>
                    <option value="" disabled>Sélectionner un pays…</option>
                    <optgroup label="Destinations populaires">
                      {featured.map((c) => <option key={c.country_code} value={c.country_code}>{c.flag} {c.country_name} — {c.currency}</option>)}
                    </optgroup>
                    <optgroup label="Tous les pays">
                      {rest.map((c) => <option key={c.country_code} value={c.country_code}>{c.flag} {c.country_name} — {c.currency}</option>)}
                    </optgroup>
                  </select>
                </div>
                <div className="form-row">
                  <div className="field">
                    <label>Vous envoyez ({walletCcy})</label>
                    <input type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="100" style={{ fontSize: 20, fontWeight: 700 }} />
                  </div>
                  <div className="field">
                    <label>Frais max acceptés (%)</label>
                    <input type="number" min="0.5" max="10" step="0.1" value={feePct} onChange={(e) => setFeePct(e.target.value)} />
                    <div className="hint">Les agents peuvent proposer moins.</div>
                  </div>
                </div>
                <div className="field"><label>Mode de réception</label></div>
                <div style={{ display: "grid", gap: 10 }}>
                  {modes.map((m) => {
                    const Icon = MODES[m].icon;
                    return (
                      <div key={m} className={`choice-card ${mode === m ? "selected" : ""}`} onClick={() => setMode(m)}>
                        <div className="ci" style={{ background: mode === m ? "var(--green-soft)" : "var(--bg)" }}>
                          <Icon size={22} color={mode === m ? "var(--green-dark)" : "var(--muted)"} />
                        </div>
                        <div className="ct">
                          <div className="t">{MODES[m].label}</div>
                          <div className="s">{MODES[m].sub} • {MODES[m].eta}</div>
                        </div>
                        <div className="check"><Check size={13} strokeWidth={3.5} /></div>
                      </div>
                    );
                  })}
                </div>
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

            {/* Étape 1 — bénéficiaire */}
            {step === 1 && (
              <div className="card card-pad">
                <h3 className="card-title">Bénéficiaire</h3>
                <p className="card-sub">Qui reçoit l'argent en {country?.flag} {country?.country_name} ?</p>
                {!useNewBen && user && bens.length > 0 && (
                  <div style={{ display: "grid", gap: 10 }}>
                    {bens.map((b) => (
                      <div key={b.id} className={`choice-card ${ben?.id === b.id ? "selected" : ""}`} onClick={() => { setBen(b); if (b.momo_phone) setMomoPhone(b.momo_phone); if (b.momo_operator) setMomoOp(b.momo_operator); }}>
                        <div className="ci" style={{ background: ben?.id === b.id ? "var(--green-soft)" : "var(--bg)" }}>
                          <User size={20} color={ben?.id === b.id ? "var(--green-dark)" : "var(--muted)"} />
                        </div>
                        <div className="ct">
                          <div className="t">{b.full_name}</div>
                          <div className="s">{b.phone}{b.city ? ` · ${b.city}` : ""}{b.momo_operator ? ` · ${b.momo_operator}` : ""}</div>
                        </div>
                        <div className="check"><Check size={13} strokeWidth={3.5} /></div>
                      </div>
                    ))}
                  </div>
                )}
                {useNewBen || !user || bens.length === 0 ? (
                  <div className="form-row mt">
                    <div className="field"><label>Nom complet</label><input value={newBen.full_name} onChange={(e) => setNewBen({ ...newBen, full_name: e.target.value })} placeholder="Prénom et nom" /></div>
                    <div className="field"><label>Téléphone</label><input value={newBen.phone} onChange={(e) => setNewBen({ ...newBen, phone: e.target.value })} placeholder="+237 6XX XX XX XX" /></div>
                    <div className="field"><label>Ville (optionnel)</label><input value={newBen.city} onChange={(e) => setNewBen({ ...newBen, city: e.target.value })} /></div>
                  </div>
                ) : null}
                {user && bens.length > 0 && (
                  <button className="btn btn-ghost btn-sm mt" onClick={() => { setUseNewBen(!useNewBen); setBen(null); }}>
                    {useNewBen ? "← Choisir un bénéficiaire enregistré" : "+ Nouveau bénéficiaire"}
                  </button>
                )}
                {mode === "momo" && (
                  <div className="form-row mt" style={{ borderTop: "1px solid var(--border)", paddingTop: 18 }}>
                    <div className="field"><label>Opérateur Mobile Money</label><input value={momoOp} onChange={(e) => setMomoOp(e.target.value)} placeholder="Orange Money, MTN, Wave…" /></div>
                    <div className="field"><label>Numéro Mobile Money</label><input value={momoPhone} onChange={(e) => setMomoPhone(e.target.value)} placeholder={newBen.phone || "+237…"} /></div>
                  </div>
                )}
              </div>
            )}

            {/* Étape 2 — validation */}
            {step === 2 && (
              <div className="card card-pad">
                <h3 className="card-title">Vérification finale</h3>
                <p className="card-sub">Relisez puis validez avec votre code PIN de transaction</p>
                <div className="recap-row"><span className="k">Destination</span><span className="v">{country?.flag} {country?.country_name}</span></div>
                <div className="recap-row"><span className="k">Bénéficiaire</span><span className="v">{benForDraft?.full_name || "—"} • {benForDraft?.phone}</span></div>
                <div className="recap-row"><span className="k">Mode</span><span className="v">{M.label}</span></div>
                {mode === "momo" && <div className="recap-row"><span className="k">Wallet cible</span><span className="v">{momoOp || "—"} • {momoPhone || ben?.momo_phone || newBen.phone}</span></div>}
                <div className="recap-row"><span className="k">Motif / Source</span><span className="v">{purpose} • {source}</span></div>
                {insufficient && (
                  <div className="alert alert-warn mt">
                    <AlertTriangle size={15} style={{ display: "inline", verticalAlign: "-2px" }} /> Solde insuffisant ({wallet ? fmtAmount(wallet.balance, wallet.currency) : "…"}) — <Link to="/wallet" style={{ fontWeight: 800 }}>rechargez votre wallet</Link> puis revenez confirmer.
                  </div>
                )}
                {!user ? (
                  <div className="mt" style={{ background: "var(--blue-soft)", borderRadius: "var(--radius)", padding: 22, textAlign: "center" }}>
                    <Lock size={28} color="#1e40af" />
                    <h4 style={{ fontWeight: 800, marginTop: 8 }}>Connectez-vous pour confirmer</h4>
                    <p className="small" style={{ color: "#1e40af", marginTop: 6, lineHeight: 1.6 }}>
                      Votre transfert est prêt et conservé — connectez-vous ou créez un compte gratuit pour le valider.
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
                      {busy ? "Validation en cours…" : <>Confirmer — {fmtAmount(total, walletCcy)} <ArrowRight size={16} /></>}
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Navigation */}
            <div className="flex-between mt-lg">
              <button className="btn btn-ghost" disabled={step === 0} onClick={() => setStep(step - 1)}><ArrowLeft size={15} /> Retour</button>
              {step < 2 && (
                <button className="btn btn-primary" disabled={!canNext()} onClick={() => setStep(step + 1)}>
                  Continuer <ArrowRight size={15} />
                </button>
              )}
            </div>
          </div>

          {/* ═══ Colonne résumé live ═══ */}
          <div className="summary-card">
            <div className="summary-head">
              <div className="lbl">Le bénéficiaire reçoit</div>
              <div className="big">{receiveAmt > 0 ? fmtAmount(receiveAmt, country?.currency) : "—"}</div>
            </div>
            <div className="summary-body">
              <div className="summary-line"><span className="k"><SendIcon size={14} /> Vous envoyez</span><span className="v">{sendAmt > 0 ? fmtAmount(sendAmt, walletCcy) : "—"}</span></div>
              <div className="summary-line"><span className="k">Taux en direct</span><span className="v">1 {walletCcy} = {rate ? rate.toLocaleString("fr-FR", { maximumFractionDigits: 2 }) : "…"} {country?.currency || ""}</span></div>
              <div className="summary-line"><span className="k">Frais (max {feePct}%)</span><span className="v">{sendAmt > 0 ? fmtAmount(fee, walletCcy) : "—"}</span></div>
              <div className="summary-line"><span className="k">Destination</span><span className="v">{country ? `${country.flag} ${country.country_name}` : "—"}</span></div>
              <div className="summary-line"><span className="k">Réception</span><span className="v">{country ? M.label : "—"}</span></div>
              <div className="summary-line"><span className="k">Délai estimé</span><span className="v">{country ? M.eta : "—"}</span></div>
              <div className="summary-line summary-total"><span className="k">Total à payer</span><span className="v">{sendAmt > 0 ? fmtAmount(total, walletCcy) : "—"}</span></div>
              {user && wallet && (
                <div className="summary-line"><span className="k"><WalletIcon size={14} /> Solde wallet</span><span className="v" style={insufficient ? { color: "var(--red)" } : {}}>{fmtAmount(wallet.balance, wallet.currency)}</span></div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
