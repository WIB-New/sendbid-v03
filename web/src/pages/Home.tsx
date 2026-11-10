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

  const SERVICES = [
    { icon: "💸", bg: "var(--green-soft)", title: "Envoi international", sub: "Argent vers 40+ pays, taux en direct, suivi en temps réel de bout en bout.", to: "/send" },
    { icon: "💵", bg: "var(--blue-soft)", title: "Retrait en espèces", sub: "Réseau d'agents PAYBID : code de retrait unique + pièce d'identité, retrait en minutes.", to: "/receive" },
    { icon: "📱", bg: "#fef3c7", title: "Mobile Money", sub: "Orange Money, MTN MoMo, Wave, Moov, Free Money, M-Pesa… crédit instantané du wallet.", to: "/send" },
    { icon: "🏦", bg: "#f3e8ff", title: "Virement bancaire", sub: "Crédit direct du compte bancaire du bénéficiaire, avec notifications à chaque étape.", to: "/send" },
    { icon: "👛", bg: "var(--green-soft)", title: "Wallet multi-devises", sub: "Solde sécurisé, recharge par carte, historique complet de toutes vos opérations.", to: "/wallet" },
    { icon: "🏷️", bg: "var(--blue-soft)", title: "SBTag", sub: "Votre identifiant @SB unique — envoyez et recevez entre proches sans IBAN.", to: "/signup" },
    { icon: "🏆", bg: "#fef3c7", title: "Programme fidélité", sub: "Points à chaque opération, niveaux Bronze → VIP, parrainage récompensé.", to: "/profile" },
    { icon: "🏪", bg: "#f3e8ff", title: "Réseau d'agents", sub: "Agences, guichets et agents mobiles certifiés, supervisés en temps réel.", to: "/agent" },
    { icon: "🔐", bg: "var(--red-soft)", title: "Sécurité maximale", sub: "PIN transactionnel, biométrie, KYC vérifié et sessions révocables par appareil.", to: "#securite" },
  ];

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
            <h3>💱 Estimation instantanée — sans compte</h3>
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

      {/* ── Bandeau confiance ── */}
      <section style={{ background: "#fff", borderBottom: "1px solid var(--border)", padding: "18px 0" }}>
        <div className="container" style={{ display: "flex", justifyContent: "center", gap: 40, flexWrap: "wrap", fontSize: 13.5, fontWeight: 700, color: "var(--muted)" }}>
          <span>🔒 Paiement sécurisé Stripe</span>
          <span>🛡️ KYC vérifié</span>
          <span>📜 Agents certifiés</span>
          <span>⚡ Réception en minutes</span>
          <span>💬 Support 7j/7</span>
        </div>
      </section>

      {/* ── Tous les services ── */}
      <section className="section">
        <div className="container">
          <h2 className="section-title">Tout ce que SENDBID fait pour vous</h2>
          <p className="section-sub">Une plateforme complète — envoyez, recevez, retirez, rechargez et gérez votre argent partout.</p>
          <div className="features-grid">
            {SERVICES.map((s) => (
              <Link key={s.title} to={s.to} className="feature" style={{ display: "block" }}>
                <div className="fi" style={{ background: s.bg }}>{s.icon}</div>
                <h4>{s.title}</h4>
                <p>{s.sub}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── Comment ça marche ── */}
      <section className="section" style={{ background: "#fff" }}>
        <div className="container">
          <h2 className="section-title">Un transfert en 3 étapes</h2>
          <p className="section-sub">Simple pour vous, sécurisé pour votre bénéficiaire.</p>
          <div className="features-grid">
            <div className="feature" style={{ boxShadow: "none", border: "1.5px solid var(--border)" }}>
              <div className="fi" style={{ background: "var(--green-soft)" }}>💸</div>
              <h4>1. Créez votre transfert</h4>
              <p>Pays, montant, mode de réception — le taux de change en direct s'affiche immédiatement, sans engagement.</p>
            </div>
            <div className="feature" style={{ boxShadow: "none", border: "1.5px solid var(--border)" }}>
              <div className="fi" style={{ background: "var(--blue-soft)" }}>🏷️</div>
              <h4>2. Les agents enchérissent</h4>
              <p>Des agents certifiés proposent des frais de plus en plus bas — l'enchère inversée vous garantit le meilleur prix.</p>
            </div>
            <div className="feature" style={{ boxShadow: "none", border: "1.5px solid var(--border)" }}>
              <div className="fi" style={{ background: "#f3e8ff" }}>🔐</div>
              <h4>3. Retrait sécurisé</h4>
              <p>Le bénéficiaire reçoit un code unique à présenter à l'agent — espèces, Mobile Money ou banque.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Couverture ── */}
      <section className="section">
        <div className="container">
          <h2 className="section-title">Une couverture mondiale</h2>
          <p className="section-sub">Afrique, Europe, Asie, Amériques — vos proches reçoivent l'argent où qu'ils soient.</p>
          <div className="card card-pad" style={{ marginTop: 36 }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "center" }}>
              {countries.slice(0, 36).map((c) => (
                <span key={c.country_code} className="pill pill-gray" style={{ fontSize: 13, padding: "6px 12px" }}>
                  {c.flag} {c.country_name}
                </span>
              ))}
              {countries.length > 36 && <span className="pill pill-green">+{countries.length - 36} autres pays</span>}
            </div>
          </div>
        </div>
      </section>

      {/* ── Sécurité ── */}
      <section className="section" id="securite" style={{ background: "linear-gradient(160deg, var(--navy), var(--navy-2))", color: "#fff" }}>
        <div className="container">
          <h2 className="section-title" style={{ color: "#fff" }}>Votre argent, sous haute sécurité</h2>
          <p className="section-sub" style={{ color: "rgba(255,255,255,0.65)" }}>Les standards des grandes fintechs, appliqués à chaque transaction.</p>
          <div className="features-grid">
            {[
              { icon: "🔐", t: "PIN transactionnel", p: "Chaque opération financière exige votre code PIN — même en cas de vol du téléphone." },
              { icon: "👆", t: "Biométrie", p: "Empreinte ou Face ID pour valider vos transferts dans l'application mobile." },
              { icon: "🪪", t: "KYC vérifié", p: "Vérification d'identité par niveaux — plafonds adaptés, conformité AML." },
              { icon: "📱", t: "Sessions par appareil", p: "Voyez et révoquez chaque appareil connecté à votre compte, en un clic." },
              { icon: "🔔", t: "Alertes en temps réel", p: "Notification à chaque mouvement de fonds — rien ne passe inaperçu." },
              { icon: "🧾", t: "Traçabilité totale", p: "Reçus PDF, historique complet et suivi de statut de chaque transfert." },
            ].map((s) => (
              <div key={s.t} className="feature" style={{ background: "rgba(255,255,255,0.06)", backdropFilter: "blur(4px)" }}>
                <div className="fi" style={{ background: "rgba(34,197,94,0.18)" }}>{s.icon}</div>
                <h4 style={{ color: "#fff" }}>{s.t}</h4>
                <p style={{ color: "rgba(255,255,255,0.65)" }}>{s.p}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── App + CTA ── */}
      <section className="section">
        <div className="container">
          <div className="grid-2">
            <div className="card card-pad" style={{ background: "linear-gradient(135deg, var(--navy), var(--navy-3))", color: "#fff", padding: 40 }}>
              <h3 style={{ fontSize: 22, fontWeight: 900 }}>📱 Emportez SENDBID partout</h3>
              <p style={{ marginTop: 10, color: "rgba(255,255,255,0.75)", lineHeight: 1.7 }}>
                Application mobile SENDBID pour les clients, PAYBID pour les agents —
                scan QR, biométrie, notifications instantanées.
              </p>
              <div className="flex mt">
                <a href="/web/download" className="btn btn-primary">Télécharger l'app</a>
                <Link to="/agent" className="btn btn-outline">Devenir agent</Link>
              </div>
            </div>
            <div className="card card-pad" style={{ padding: 40 }}>
              <h3 style={{ fontSize: 22, fontWeight: 900 }}>Prêt à envoyer ?</h3>
              <p className="muted" style={{ marginTop: 10, lineHeight: 1.7 }}>
                Créez votre compte en 2 minutes, vérifiez votre téléphone et faites
                votre premier transfert — estimez d'abord, payez ensuite.
              </p>
              <div className="flex mt">
                <Link to="/send" className="btn btn-primary">Envoyer maintenant →</Link>
                <Link to="/signup" className="btn btn-ghost">Créer un compte</Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
