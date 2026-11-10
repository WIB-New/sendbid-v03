import { Link } from "react-router-dom";
import {
  Briefcase, Smartphone, Tag, HandCoins, Store, Footprints, Building2,
  Download, ArrowRight, CheckCircle2, TrendingUp, ShieldCheck, Clock3,
} from "lucide-react";
import { API_BASE } from "../api";

const STEPS = [
  { icon: Download, t: "Installez PAYBID", p: "L'application dédiée aux agents — inscription avec justificatifs, validation par nos équipes sous 48h." },
  { icon: Tag, t: "Enchérissez", p: "Proposez vos frais sur les transferts disponibles dans votre zone — l'offre la plus basse remporte le marché." },
  { icon: HandCoins, t: "Remettez et gagnez", p: "Vérifiez le code du bénéficiaire, remettez les espèces, touchez votre commission immédiatement." },
];

const TYPES = [
  { icon: Store, t: "Agence / Guichet", p: "Point physique avec plusieurs caissiers — gestion centralisée du float et des opérations." },
  { icon: Footprints, t: "Agent mobile", p: "Intervenez là où sont les clients — remises à domicile ou sur rendez-vous." },
  { icon: Building2, t: "Super agence", p: "Pilotez un réseau d'agences : monitoring consolidé, wallet central, guichets rattachés." },
];

const PERKS = [
  { icon: TrendingUp, t: "Revenus par commission", p: "Vous fixez vos frais à chaque enchère — plus vous êtes compétitif, plus vous gagnez de transferts." },
  { icon: Clock3, t: "Paiement immédiat", p: "Votre float est crédité dès la remise validée — pas d'attente de fin de mois." },
  { icon: ShieldCheck, t: "Cadre sécurisé", p: "PIN obligatoire sur chaque opération, supervision admin, float plafonné et traçable." },
];

export default function Agent() {
  return (
    <div>
      {/* Hero recrutement */}
      <section className="hero" style={{ padding: "64px 0" }}>
        <div className="container hero-inner">
          <div>
            <h1>Devenez <em>agent PAYBID</em></h1>
            <p className="lead">
              Rejoignez le réseau d'agents certifiés SENDBID : enchérissez sur les transferts,
              remettez l'argent aux bénéficiaires et gagnez des commissions sur chaque opération.
            </p>
            <div className="hero-cta">
              <a href={`${API_BASE}/web/paybid`} className="btn btn-primary btn-lg">Découvrir PAYBID</a>
              <a href={`${API_BASE}/web/download/paybid`} className="btn btn-outline btn-lg"><Smartphone size={16} /> Télécharger l'app agent</a>
            </div>
          </div>
          <div className="fx-card">
            <h3 className="flex"><Briefcase size={17} style={{ marginRight: 8 }} /> Vos revenus d'agent</h3>
            <div className="recap-row"><span className="k">Commission</span><span className="v">Selon votre enchère</span></div>
            <div className="recap-row"><span className="k">Paiement</span><span className="v">Float crédité instantanément</span></div>
            <div className="recap-row"><span className="k">Guichet ou mobile</span><span className="v">Les deux possibles</span></div>
            <div className="recap-row"><span className="k">Supervision</span><span className="v">Dashboard temps réel</span></div>
            <a href={`${API_BASE}/web/download/paybid`} className="btn btn-primary btn-block mt">Commencer <ArrowRight size={14} /></a>
          </div>
        </div>
      </section>

      {/* Comment ça marche */}
      <section className="section">
        <div className="container">
          <h2 className="section-title">Comment ça marche pour les agents</h2>
          <div className="how-steps">
            {STEPS.map((s, i) => (
              <div key={s.t} className="how-step">
                <div className="num">{i + 1}</div>
                <div className="hi" style={{ background: "var(--green-soft)" }}><s.icon size={24} color="var(--green-dark)" /></div>
                <h4>{s.t}</h4>
                <p>{s.p}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Avantages */}
      <section className="section" style={{ background: "#fff" }}>
        <div className="container">
          <h2 className="section-title">Pourquoi devenir agent</h2>
          <div className="features-grid">
            {PERKS.map((p) => (
              <div key={p.t} className="feature" style={{ boxShadow: "none", border: "1.5px solid var(--border)" }}>
                <div className="fi" style={{ background: "var(--green-soft)" }}><p.icon size={22} color="var(--green-dark)" /></div>
                <h4>{p.t}</h4>
                <p>{p.p}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Types d'agents */}
      <section className="section">
        <div className="container">
          <h2 className="section-title">Choisissez votre format</h2>
          <p className="section-sub">Du guichet de quartier au réseau d'agences — il y a une place pour vous.</p>
          <div className="features-grid">
            {TYPES.map((t) => (
              <div key={t.t} className="feature">
                <div className="fi" style={{ background: "var(--blue-soft)" }}><t.icon size={22} color="var(--blue)" /></div>
                <h4>{t.t}</h4>
                <p>{t.p}</p>
              </div>
            ))}
          </div>

          {/* Prérequis */}
          <div className="card card-pad" style={{ maxWidth: 640, margin: "36px auto 0" }}>
            <h3 className="card-title">Conditions pour postuler</h3>
            <div className="mt">
              {[
                "Pièce d'identité en cours de validité",
                "Local commercial ou activité mobile déclarée",
                "Float de démarrage (montant selon la zone)",
                "Smartphone Android pour l'app PAYBID",
              ].map((r) => (
                <div key={r} className="flex" style={{ gap: 9, marginTop: 10, fontSize: 14.5, fontWeight: 600 }}>
                  <CheckCircle2 size={17} color="var(--green)" style={{ flexShrink: 0 }} /> {r}
                </div>
              ))}
            </div>
            <div style={{ textAlign: "center", marginTop: 26 }}>
              <Link to="/signup" className="btn btn-primary btn-lg">Postuler comme agent <ArrowRight size={15} /></Link>
              <p className="small muted mt">Validation du dossier sous 48h par nos équipes.</p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
