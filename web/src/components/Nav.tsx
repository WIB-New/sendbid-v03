import { useState } from "react";
import { NavLink, Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { UserRound, Menu, X } from "lucide-react";

export default function Nav() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);

  const links = [
    { to: "/send", label: "Envoyer" },
    { to: "/receive", label: "Recevoir" },
    { to: "/transfers", label: "Transferts" },
    { to: "/wallet", label: "Wallet" },
    { to: "/agent", label: "Agent" },
  ];

  return (
    <nav className="nav">
      <div className="container nav-inner">
        <Link to="/" className="nav-logo">
          <span className="logo-badge">SB</span>
          <span>SEND<em>BID</em></span>
        </Link>
        <button className="nav-burger" onClick={() => setOpen(!open)} aria-label="Menu">{open ? <X size={22} /> : <Menu size={22} />}</button>
        <div className={`nav-links ${open ? "open" : ""}`} onClick={() => setOpen(false)}>
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} className={({ isActive }) => (isActive ? "active" : "")}>
              {l.label}
            </NavLink>
          ))}
          {/* Boutons d'action dupliqués dans le menu mobile */}
          <div className="nav-links-actions">
            {user ? (
              <button className="btn btn-primary btn-sm" onClick={() => { logout(); nav("/"); }}>Déconnexion</button>
            ) : (
              <Link to="/signup" className="btn btn-primary btn-sm">Créer un compte</Link>
            )}
          </div>
        </div>
        <div className="nav-actions">
          {user ? (
            <>
              <NavLink to="/profile" className="btn btn-outline btn-sm" style={{ borderRadius: 999 }}>
                <UserRound size={14} /> <span className="nav-user-name">{user.full_name?.split(" ")[0]}</span>
              </NavLink>
              <button className="btn btn-primary btn-sm nav-hide-sm" onClick={() => { logout(); nav("/"); }}>
                Déconnexion
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="btn btn-outline btn-sm">Connexion</Link>
              <Link to="/signup" className="btn btn-primary btn-sm nav-hide-sm">Créer un compte</Link>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}
