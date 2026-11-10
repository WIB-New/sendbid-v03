import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, fmtAmount } from "../api";

type Corridor = { country_code: string; country_name: string; flag?: string; currency: string };

export default function Home() {
  const [countries, setCountries] = useState<Corridor[]>([]);
  const [dest, setDest] = useState<Corridor | null>(null);
  const [amount, setAmount] = useState("100");
  const [rate, setRate] = useState<number | null>(null);

  useEffect(() => {
    api.get<Corridor[]>("/corridors").then((rows) => {
      setCountries(rows || []);
      const cm = (rows || []).find((c) => c.country_code === "CM") || rows?.[0];
      if (cm) setDest(cm);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!dest) return;
    api.get("/transfers/fx-rate", { from_currency: "EUR", to_currency: dest.currency })
      .then((d) => setRate(Number(d.rate)))
      .catch(() => setRate(null));
  }, [dest]);

  const received = rate && Number(amount) > 0 ? Number(amount) * rate : null;

  return (
    <div>
      {/* ── Hero ── */}
      <section className="hero">
        <div className="container hero-inner">
          <div>
            <h1>Envoyez de l'argent <em>au meilleur taux</em>, en quelques clics.</h1>
            <p className="lead">
              SENDBID connecte expéditeurs et agents locaux certifiés : remise en espèces,
              Mobile Money ou virement bancaire — avec des enchères de frais qui jouent en votre faveur.
            </p>
            <div className="hero-cta">
              <Link to="/send" className="btn btn-primary btn-lg">Envoyer de l'argent →</Link>
              <Link to="/receive" className="btn btn-outline btn-lg">Suivre un transfert</Link>
            </div>
            <div className="hero-stats">
              <div className="hero-stat"><div className="v">{countries.length || "40"}+</div><div className="l">Pays desservis</div></div>
              <div className="hero-stat"><div className="v">24/7</div><div className="l">Agents disponibles</div></div>
              <div className="hero-stat"><div className="v">&lt;1%</div><div className="l">Frais par enchère</div></div>
            </div>
          </div>

          {/* Calculette FX live */}
          <div className="fx-card">
            <h3>💱 Estimation instantanée</h3>
            <div className="fx-line">
              <input type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} />
              <select value="EUR" disabled><option>EUR</option></select>
            </div>
            <div className="fx-arrow">↓</div>
            <div className="fx-line">
              <input type="text" readOnly value={received ? fmtAmount(received, "") : "—"} />
              <select value={dest?.country_code || ""} onChange={(e) => setDest(countries.find((c) => c.country_code === e.target.value) || null)}>
                {countries.map((c) => (
                  <option key={c.country_code} value={c.country_code}>{c.flag} {c.currency}</option>
                ))}
              </select>
            </div>
            <div className="fx-result">
              Vers <b style={{ display: "inline", fontSize: 14 }}>{dest ? `${dest.flag || ""} ${dest.country_name}` : "…"}</b>
              <span> • Taux : 1 EUR = {rate ? rate.toLocaleString("fr-FR", { maximumFractionDigits: 4 }) : "…"} {dest?.currency || ""}</span>
              <b>{received ? `≈ ${fmtAmount(received, dest?.currency)}` : "…"}</b>
            </div>
            <Link to="/send" className="btn btn-primary btn-block mt">Envoyer maintenant</Link>
          </div>
        </div>
      </section>

      {/* ── Fonctionnalités ── */}
      <section className="section">
        <div className="container">
          <h2 className="section-title">Comment ça marche</h2>
          <p className="section-sub">Un transfert sécurisé en 3 étapes — vos proches reçoivent l'argent comme ils le souhaitent.</p>
          <div className="features-grid">
            <div className="feature">
              <div className="fi" style={{ background: "var(--green-soft)" }}>💸</div>
              <h4>1. Créez votre transfert</h4>
              <p>Choisissez le pays, le montant et le mode de réception. Le taux de change en direct s'affiche immédiatement.</p>
            </div>
            <div className="feature">
              <div className="fi" style={{ background: "var(--blue-soft)" }}>🏷️</div>
              <h4>2. Les agents enchérissent</h4>
              <p>Des agents certifiés proposent des frais de plus en plus bas — le système d'enchères inversées vous garantit le meilleur prix.</p>
            </div>
            <div className="feature">
              <div className="fi" style={{ background: "#f3e8ff" }}>🔐</div>
              <h4>3. Retrait sécurisé</h4>
              <p>Le bénéficiaire reçoit un code unique à présenter à l'agent. Espèces, Mobile Money ou banque — suivi en temps réel.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Modes de réception ── */}
      <section className="section" style={{ background: "#fff" }}>
        <div className="container">
          <h2 className="section-title">Recevez l'argent comme vous voulez</h2>
          <p className="section-sub">Cash dans une agence partenaire, Mobile Money instantané ou virement bancaire.</p>
          <div className="features-grid">
            <div className="feature" style={{ boxShadow: "none", border: "1.5px solid var(--border)" }}>
              <div className="fi" style={{ background: "var(--green-soft)" }}>💵</div>
              <h4>Remise en espèces</h4>
              <p>Réseau d'agences et de guichets PAYBID. Code de retrait + pièce d'identité — retrait en quelques minutes.</p>
            </div>
            <div className="feature" style={{ boxShadow: "none", border: "1.5px solid var(--border)" }}>
              <div className="fi" style={{ background: "#fef3c7" }}>📱</div>
              <h4>Mobile Money</h4>
              <p>Orange Money, MTN MoMo, Wave, Moov, Free Money, M-Pesa et plus selon le pays de destination.</p>
            </div>
            <div className="feature" style={{ boxShadow: "none", border: "1.5px solid var(--border)" }}>
              <div className="fi" style={{ background: "var(--blue-soft)" }}>🏦</div>
              <h4>Virement bancaire</h4>
              <p>Crédit direct sur le compte bancaire du bénéficiaire, suivi de bout en bout.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── CTA ── */}
      <section className="section" style={{ paddingBottom: 80 }}>
        <div className="container">
          <div className="card card-pad" style={{ background: "linear-gradient(135deg, var(--navy), var(--navy-3))", color: "#fff", textAlign: "center", padding: 48 }}>
            <h2 style={{ fontSize: 28, fontWeight: 900 }}>Prêt à envoyer ?</h2>
            <p style={{ marginTop: 10, color: "rgba(255,255,255,0.75)" }}>Créez votre compte en 2 minutes et faites votre premier transfert.</p>
            <div className="hero-cta" style={{ justifyContent: "center" }}>
              <Link to="/signup" className="btn btn-primary btn-lg">Créer un compte gratuit</Link>
              <Link to="/send" className="btn btn-outline btn-lg">Envoyer maintenant</Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
