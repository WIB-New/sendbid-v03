import { Link } from "react-router-dom";
import { Briefcase, Smartphone, Tag, HandCoins, Store, Footprints, Building2, Download, ArrowRight } from "lucide-react";
import { SITE_BASE } from "../api";

export default function Agent() {
  return (
    <div>
      <section className="hero" style={{ padding: "64px 0" }}>
        <div className="container hero-inner">
          <div>
            <h1>Devenez <em>agent PAYBID</em></h1>
            <p className="lead">
              Rejoignez le réseau d'agents certifiés SENDBID : enchérissez sur les transferts,
              remettez l'argent aux bénéficiaires et gagnez des commissions sur chaque opération.
            </p>
            <div className="hero-cta">
              <a href={`${SITE_BASE}/web/paybid`} className="btn btn-primary btn-lg">Découvrir PAYBID</a>
              <a href={`${SITE_BASE}/web/download/paybid`} className="btn btn-outline btn-lg"><Smartphone size={16} /> Télécharger l'app agent</a>
            </div>
          </div>
          <div className="fx-card">
            <h3 className="flex"><Briefcase size={18} style={{marginRight:8}} /> Vos revenus d'agent</h3>
            <div className="recap-row"><span className="k">Commission par transfert</span><span className="v">Selon votre enchère</span></div>
            <div className="recap-row"><span className="k">Paiement</span><span className="v">Float crédité instantanément</span></div>
            <div className="recap-row"><span className="k">Guichet ou mobile</span><span className="v">Les deux possibles</span></div>
            <div className="recap-row"><span className="k">Supervision</span><span className="v">Dashboard temps réel</span></div>
            <a href={`${SITE_BASE}/web/download/paybid`} className="btn btn-primary btn-block mt">Commencer <ArrowRight size={14} /></a>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <h2 className="section-title">Comment ça marche pour les agents</h2>
          <div className="features-grid">
            <div className="feature">
              <div className="fi" style={{ background: "var(--green-soft)" }}><Download size={22} color="var(--green-dark)" /></div>
              <h4>1. Installez PAYBID</h4>
              <p>L'application dédiée aux agents — inscription avec justificatifs, validation par nos équipes.</p>
            </div>
            <div className="feature">
              <div className="fi" style={{ background: "var(--blue-soft)" }}><Tag size={22} color="var(--blue)" /></div>
              <h4>2. Enchérissez</h4>
              <p>Proposez vos frais sur les transferts disponibles dans votre zone — l'offre la plus basse gagne.</p>
            </div>
            <div className="feature">
              <div className="fi" style={{ background: "#fef3c7" }}><HandCoins size={22} color="var(--gold)" /></div>
              <h4>3. Remettez et gagnez</h4>
              <p>Vérifiez le code du bénéficiaire, remettez les espèces, touchez votre commission immédiatement.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="section" style={{ background: "#fff" }}>
        <div className="container">
          <h2 className="section-title">Types d'agents</h2>
          <div className="features-grid">
            <div className="feature" style={{ boxShadow: "none", border: "1.5px solid var(--border)" }}>
              <div className="fi" style={{ background: "var(--green-soft)" }}><Store size={22} color="var(--green-dark)" /></div>
              <h4>Agence / Guichet</h4>
              <p>Point physique avec plusieurs caissiers — gestion centralisée du float et des opérations.</p>
            </div>
            <div className="feature" style={{ boxShadow: "none", border: "1.5px solid var(--border)" }}>
              <div className="fi" style={{ background: "var(--blue-soft)" }}><Footprints size={22} color="var(--blue)" /></div>
              <h4>Agent mobile</h4>
              <p>Intervenez là où sont les clients — remises à domicile ou sur rendez-vous.</p>
            </div>
            <div className="feature" style={{ boxShadow: "none", border: "1.5px solid var(--border)" }}>
              <div className="fi" style={{ background: "#f3e8ff" }}><Building2 size={22} color="var(--purple)" /></div>
              <h4>Super agence</h4>
              <p>Pilotez un réseau d'agences : monitoring consolidé, wallet central, guichets rattachés.</p>
            </div>
          </div>
          <div style={{ textAlign: "center", marginTop: 36 }}>
            <Link to="/signup" className="btn btn-primary btn-lg">Postuler comme agent</Link>
            <p className="small muted mt">Validation du dossier sous 48h par nos équipes.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
