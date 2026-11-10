import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { api } from "../api";

type Country = { country_code: string; country_name: string; flag?: string };

export default function Signup() {
  const { register, verifyOtp, user } = useAuth();
  const nav = useNavigate();
  const [countries, setCountries] = useState<Country[]>([]);
  const [step, setStep] = useState<"form" | "otp">("form");
  const [userId, setUserId] = useState("");
  const [form, setForm] = useState({ full_name: "", email: "", phone: "", country: "FR", city: "", password: "", confirm: "" });
  const [otp, setOtp] = useState({ email: "", phone: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<{ countries: Country[] }>("/countries/sending")
      .then((d) => setCountries(d.countries || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (user) nav("/", { replace: true });
  }, [user]);

  const set = (k: string) => (e: any) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    if (form.password !== form.confirm) return setErr("Les mots de passe ne correspondent pas");
    if (form.password.length < 8) return setErr("Mot de passe trop court (8 caractères minimum)");
    setBusy(true);
    try {
      const res = await register({
        full_name: form.full_name,
        email: form.email,
        phone: form.phone,
        country: form.country,
        city: form.city || undefined,
        password: form.password,
        accept_terms: true,
      });
      setUserId(res.user_id);
      setStep("otp");
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const submitOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      await verifyOtp(userId, otp.email, otp.phone);
      nav("/", { replace: true });
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (step === "otp") {
    return (
      <div className="auth-wrap">
        <div className="auth-card">
          <h1>Vérification</h1>
          <p className="sub">Saisissez les codes reçus par email et SMS</p>
          {err && <div className="alert alert-error">{err}</div>}
          <form onSubmit={submitOtp}>
            <div className="field">
              <label>Code email</label>
              <input value={otp.email} onChange={(e) => setOtp({ ...otp, email: e.target.value })} inputMode="numeric" maxLength={6} required />
            </div>
            <div className="field">
              <label>Code SMS</label>
              <input value={otp.phone} onChange={(e) => setOtp({ ...otp, phone: e.target.value })} inputMode="numeric" maxLength={6} required />
            </div>
            <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy ? "Vérification…" : "Vérifier"}</button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <h1>Créer un compte</h1>
        <p className="sub">Rejoignez SENDBID en 2 minutes</p>
        {err && <div className="alert alert-error">{err}</div>}
        <form onSubmit={submit}>
          <div className="field">
            <label>Nom complet</label>
            <input value={form.full_name} onChange={set("full_name")} required />
          </div>
          <div className="form-row">
            <div className="field">
              <label>Email</label>
              <input type="email" value={form.email} onChange={set("email")} required />
            </div>
            <div className="field">
              <label>Téléphone</label>
              <input value={form.phone} onChange={set("phone")} placeholder="+33 / +237…" required />
            </div>
          </div>
          <div className="form-row">
            <div className="field">
              <label>Pays de résidence</label>
              <select value={form.country} onChange={set("country")}>
                {countries.map((c) => (
                  <option key={c.country_code} value={c.country_code}>{c.flag} {c.country_name}</option>
                ))}
                {!countries.length && <option value="FR">France</option>}
              </select>
            </div>
            <div className="field">
              <label>Ville (optionnel)</label>
              <input value={form.city} onChange={set("city")} />
            </div>
          </div>
          <div className="form-row">
            <div className="field">
              <label>Mot de passe</label>
              <input type="password" value={form.password} onChange={set("password")} required minLength={8} />
              <div className="hint">8 caractères minimum</div>
            </div>
            <div className="field">
              <label>Confirmation</label>
              <input type="password" value={form.confirm} onChange={set("confirm")} required />
            </div>
          </div>
          <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy ? "Création…" : "Créer mon compte"}</button>
        </form>
        <div className="auth-alt">Déjà inscrit ? <Link to="/login">Se connecter</Link></div>
      </div>
    </div>
  );
}
