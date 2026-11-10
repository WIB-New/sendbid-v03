import { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../auth";

export default function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const loc = useLocation() as any;
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErr("");
    setBusy(true);
    try {
      await login(identifier, password);
      nav(loc.state?.from || "/", { replace: true });
    } catch (e: any) {
      setErr(e.message || "Identifiants invalides");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <h1>Connexion</h1>
        <p className="sub">Accédez à votre espace SENDBID</p>
        {err && <div className="alert alert-error">{err}</div>}
        <form onSubmit={submit}>
          <div className="field">
            <label>Email, téléphone ou ID de profil</label>
            <input value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="ex : +237652XXXXXX ou @SB123456" required autoFocus />
          </div>
          <div className="field">
            <label>Mot de passe</label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
          </div>
          <button className="btn btn-primary btn-block btn-lg" disabled={busy}>
            {busy ? "Connexion…" : "Se connecter"}
          </button>
        </form>
        <div className="auth-alt">
          Pas encore de compte ? <Link to="/signup">Créer un compte</Link>
        </div>
      </div>
    </div>
  );
}
