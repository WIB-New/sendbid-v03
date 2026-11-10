import { useEffect, useRef, useState } from "react";
import { NavLink, Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import {
  UserRound, Menu, X, Send, ArrowDownToLine, History, Wallet,
  Store, ChevronRight, Smartphone,
} from "lucide-react";
import { API_BASE } from "../api";

export default function Nav() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const links = [
    { to: "/send", label: "Envoyer", icon: Send },
    { to: "/receive", label: "Suivre", icon: ArrowDownToLine },
    { to: "/transfers", label: "Transferts", icon: History },
    { to: "/wallet", label: "Wallet", icon: Wallet },
    { to: "/agent", label: "Agent", icon: Store },
  ];

  // Fermer le menu : Échap, clic en dehors, changement de page
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onClick); };
  }, [open]);

  const goLogout = () => { logout(); setOpen(false); nav("/"); };

  return (
    <nav className="nav" ref={wrapRef}>
      <div className="container nav-inner">
        <Link to="/" className="nav-logo" onClick={() => setOpen(false)}>
          <span className="logo-badge">SB</span>
          <span>SEND<em>BID</em></span>
        </Link>
        <button
          className={`nav-burger ${open ? "open" : ""}`}
          onClick={() => setOpen(!open)}
          aria-label={open ? "Fermer le menu" : "Ouvrir le menu"}
          aria-expanded={open}
        >
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
        <div className={`nav-links ${open ? "open" : ""}`}>
          {/* Actions rapides — visibles surtout en desktop */}
          <div className="nav-links-actions nav-links-actions-top">
            {user ? (
              <>
                <NavLink to="/profile" className="btn btn-outline btn-sm" onClick={() => setOpen(false)}>
                  <UserRound size={14} /> Mon profil
                </NavLink>
                <button className="btn btn-primary btn-sm" onClick={goLogout}>Déconnexion</button>
              </>
            ) : (
              <>
                <Link to="/login" className="btn btn-outline btn-sm" onClick={() => setOpen(false)}>Connexion</Link>
                <Link to="/signup" className="btn btn-primary btn-sm" onClick={() => setOpen(false)}>Créer un compte</Link>
              </>
            )}
          </div>
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              onClick={() => setOpen(false)}
              className={({ isActive }) => `nav-link-item ${isActive ? "active" : ""}`}
            >
              <l.icon size={18} className="nav-link-icon" />
              <span>{l.label}</span>
              <ChevronRight size={15} className="nav-link-chev" />
            </NavLink>
          ))}
          {/* Téléchargement app — dans le menu mobile */}
          <a href={`${API_BASE}/web/download`} className="nav-link-item nav-app-link" onClick={() => setOpen(false)}>
            <Smartphone size={18} className="nav-link-icon" />
            <span>Télécharger l'application</span>
            <ChevronRight size={15} className="nav-link-chev" />
          </a>
          {/* CTA principal mobile */}
          <Link to="/send" className="btn btn-primary btn-block nav-menu-cta" onClick={() => setOpen(false)}>
            <Send size={16} /> Envoyer de l'argent
          </Link>
        </div>
        <a href={`${API_BASE}/web/download`} className="btn btn-outline btn-sm nav-app-dl" title="Télécharger l'application">
          <Smartphone size={14} /> <span>Application</span>
        </a>
        <div className="nav-actions">
          {user ? (
            <>
              <NavLink to="/profile" className="btn btn-outline btn-sm nav-profile-btn" aria-label="Mon profil">
                <UserRound size={16} />
              </NavLink>
              <button className="btn btn-primary btn-sm nav-hide-sm" onClick={goLogout}>
                Déconnexion
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="btn btn-outline btn-sm nav-hide-sm">Connexion</Link>
              <Link to="/signup" className="btn btn-primary btn-sm nav-hide-sm">Créer un compte</Link>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}
