import { useAuth } from "../auth";
import { ShieldCheck, Trophy, Mail, Smartphone, Gem, Lock, Download } from "lucide-react";
import { SITE_BASE } from "../api";
import { useNavigate } from "react-router-dom";

const KYC: Record<number, { label: string; pill: string }> = {
  0: { label: "Niveau 0 — Non vérifié", pill: "pill-gray" },
  1: { label: "Niveau 1 — Vérifié", pill: "pill-blue" },
  2: { label: "Niveau 2 — Identité vérifiée", pill: "pill-green" },
  3: { label: "Niveau 3 — Vérification renforcée", pill: "pill-green" },
};

export default function Profile() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  if (!user) return null;
  const kyc = KYC[user.kyc_tier] || KYC[1];

  return (
    <div className="page">
      <div className="container" style={{ maxWidth: 720 }}>
        <h1 style={{ fontSize: 26, fontWeight: 900 }}>Mon profil</h1>
        <p className="muted mt">Informations de votre compte SENDBID</p>

        {/* Carte identité */}
        <div className="card card-pad mt-lg" style={{ background: "linear-gradient(135deg, var(--green), var(--green-dark))", color: "#fff" }}>
          <div className="flex">
            <div style={{ width: 72, height: 72, borderRadius: "50%", background: "rgba(255,255,255,0.22)", border: "3px solid rgba(255,255,255,0.4)", display: "grid", placeItems: "center", fontSize: 30, fontWeight: 900 }}>
              {(user.full_name || "?").charAt(0).toUpperCase()}
            </div>
            <div style={{ marginLeft: 18 }}>
              <div style={{ fontSize: 22, fontWeight: 900 }}>{user.full_name}</div>
              <div className="mono" style={{ fontSize: 13, opacity: 0.9 }}>@{user.profile_id}</div>
              <div className="flex mt" style={{ gap: 8 }}>
                <span className="pill" style={{ background: "rgba(255,255,255,0.22)", color: "#fff" }}><ShieldCheck size={12} style={{marginRight:4}} /> KYC {kyc.label}</span>
                <span className="pill" style={{ background: "rgba(0,0,0,0.22)", color: "#fff" }}><Trophy size={12} style={{marginRight:4}} /> {user.loyalty_level || "Bronze"}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Coordonnées */}
        <div className="card card-pad mt-lg">
          <h3 className="card-title">Coordonnées</h3>
          <p className="card-sub">Statut de vérification de vos contacts</p>
          <div className="recap-row">
            <span className="k flex"><Mail size={14} style={{marginRight:6}} /> Email</span>
            <span className="v flex">{user.email} {user.email_verified ? <span className="pill pill-green">Vérifié</span> : <span className="pill pill-amber">À vérifier</span>}</span>
          </div>
          <div className="recap-row">
            <span className="k flex"><Smartphone size={14} style={{marginRight:6}} /> Téléphone</span>
            <span className="v flex">{user.phone} {user.phone_verified ? <span className="pill pill-green">Vérifié</span> : <span className="pill pill-amber">À vérifier</span>}</span>
          </div>
          <div className="recap-row">
            <span className="k flex"><Gem size={14} style={{marginRight:6}} /> Points fidélité</span>
            <span className="v">{user.loyalty_points ?? 0} pts</span>
          </div>
          <div className="recap-row">
            <span className="k flex"><Lock size={14} style={{marginRight:6}} /> PIN transactionnel</span>
            <span className="v">{user.has_pin ? <span className="pill pill-green">Configuré</span> : <span className="pill pill-amber">À créer dans l'app</span>}</span>
          </div>
        </div>

        {/* Actions */}
        <div className="card card-pad mt-lg">
          <h3 className="card-title">Application mobile</h3>
          <p className="card-sub">Gérez votre PIN, la biométrie, KYC et les notifications depuis l'app.</p>
          <div className="flex">
            <a href={`${SITE_BASE}/web/download`} className="btn btn-primary btn-sm"><Download size={14} /> Télécharger l'app</a>
            <button className="btn btn-danger btn-sm" onClick={() => { logout(); nav("/"); }}>Déconnexion</button>
          </div>
        </div>
      </div>
    </div>
  );
}
