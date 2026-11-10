import { Link } from "react-router-dom";
import { SITE_BASE } from "../api";

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <div className="nav-logo" style={{ marginBottom: 14 }}>
              <span className="logo-badge">SB</span>
              <span style={{ color: "#fff" }}>SEND<em>BID</em></span>
            </div>
            <p className="small" style={{ lineHeight: 1.7, maxWidth: 300 }}>
              Transferts d'argent internationaux rapides, sécurisés et au meilleur taux grâce à notre réseau d'agents locaux.
            </p>
          </div>
          <div>
            <h5>Services</h5>
            <Link to="/send">Envoyer de l'argent</Link>
            <Link to="/receive">Recevoir / Suivre</Link>
            <Link to="/wallet">Portefeuille</Link>
            <Link to="/agent">Devenir agent</Link>
          </div>
          <div>
            <h5>Compte</h5>
            <Link to="/login">Connexion</Link>
            <Link to="/signup">Inscription</Link>
            <Link to="/transfers">Mes transferts</Link>
            <Link to="/profile">Mon profil</Link>
          </div>
          <div>
            <h5>Support</h5>
            <a href={`${SITE_BASE}/web/faq`}>FAQ</a>
            <a href={`${SITE_BASE}/web/pricing`}>Tarifs</a>
            <a href={`${SITE_BASE}/web/about`}>À propos</a>
            <a href={`${SITE_BASE}/web/download`}>Télécharger l'app</a>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} SENDBID — Tous droits réservés</span>
          <span>Paiement sécurisé • Données chiffrées • Support 7j/7</span>
        </div>
      </div>
    </footer>
  );
}
