import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Send, ArrowDown, ArrowRight, Banknote, Smartphone, Landmark, ShieldCheck,
  Fingerprint, BadgeCheck, Zap, Globe2, Trophy, Wallet, QrCode, BellRing,
  FileText, Store, LockKeyhole, Headset, CheckCircle2,
  Download, Clock3, HandCoins,
} from "lucide-react";
import { api, fmtAmount, API_BASE } from "../api";
import CountrySelect from "../components/CountrySelect";
import Flag from "../components/Flag";

type Corridor = {
  country_code: string; country_name: string; flag?: string; currency: string;
  fx_rate_eur?: number; delivery_modes?: string[]; momo_available?: boolean;
  momo_partner?: string | null; agents_count?: number; fee_percent_min?: number;
};

// Destinations mises en avant — corridors africains & européens les plus utilisés
const POPULAR = ["CM", "SN", "CI", "FR", "MA", "NG", "GH", "CD", "BJ", "TG", "ML", "BF", "GN", "CG", "RW", "MG"];

const METHOD_ICONS: Record<string, any> = { cash: Banknote, momo: Smartphone, bank: Landmark };
const METHOD_DATA: Record<string, { label: string; tagline: string; speed: string; desc: string; points: string[] }> = {
  cash: {
    label: "Remise en espèces", tagline: "Le plus demandé", speed: "Quelques minutes",
    desc: "Votre bénéficiaire retire le cash chez un agent PAYBID certifié — agence, guichet ou agent mobile, avec code de retrait + pièce d'identité.",
    points: ["Code de retrait unique et sécurisé", "Enchères entre agents : frais au plus bas", "Réseau d'agences supervisé en temps réel"],
  },
  momo: {
    label: "Mobile Money", tagline: "Instantané", speed: "Immédiat",
    desc: "Crédit direct du portefeuille mobile du bénéficiaire — Orange Money, MTN MoMo, Wave, Moov, Free Money, M-Pesa et plus selon le pays.",
    points: ["Crédit instantané du wallet mobile", "Opérateurs locaux réels par pays", "Notification dès le dépôt effectué"],
  },
  bank: {
    label: "Virement bancaire", tagline: "Le plus formel", speed: "Sous 24-48h",
    desc: "Transfert direct vers le compte bancaire du bénéficiaire — idéal pour les gros montants et les usages professionnels.",
    points: ["Traçabilité bancaire complète", "Reçu PDF professionnel", "Suivi de statut en temps réel"],
  },
};

export default function Home() {
  const [countries, setCountries] = useState<Corridor[]>([]);
  const [dest, setDest] = useState<Corridor | null>(null);
  const [amount, setAmount] = useState("100");
  const [rate, setRate] = useState<number | null>(null);
  const [method, setMethod] = useState("cash");

  useEffect(() => {
    api.get<any>("/corridors").then((d) => {
      const rows: Corridor[] = Array.isArray(d) ? d : d?.corridors || [];
      setCountries(rows);
      const cm = rows.find((c) => c.country_code === "CM") || rows[0];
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
  // Corridors « vedettes » : agents sur place, momo disponible ou pays prioritaires
  const featured = useMemo(() => {
    const seen = new Map<string, Corridor>();
    countries.filter((c) => (c.agents_count || 0) > 0).forEach((c) => seen.set(c.country_code, c));
    POPULAR.forEach((code) => { const c = countries.find((x) => x.country_code === code); if (c) seen.set(code, c); });
    const list = [...seen.values()];
    return list.length ? list : countries.slice(0, 12);
  }, [countries]);
  const corridors = useMemo(() => featured.filter((c) => c.fx_rate_eur), [featured]);
  const rest = useMemo(
    () => countries.filter((c) => !featured.some((f) => f.country_code === c.country_code)),
    [countries, featured]
  );
  const minFee = useMemo(() => {
    const fees = countries.map((c) => c.fee_percent_min).filter((v): v is number => typeof v === "number" && v > 0);
    return fees.length ? Math.min(...fees).toLocaleString("fr-FR") : "1";
  }, [countries]);
  const momoOps = useMemo(() => {
    const ops = new Set<string>();
    countries.forEach((c) => { if (c.momo_partner) ops.add(c.momo_partner); });
    return [...ops];
  }, [countries]);

  const m = METHOD_DATA[method];

  return (
    <div>
      {/* ═══ HERO — axé transfert ═══ */}
      <section className="hero">
        <div className="container hero-inner">
          <div>
            <h1>Le transfert d'argent qui <em>rapproche les cœurs.</em></h1>
            <p className="lead">
              Votre famille est à des milliers de kilomètres ? Faites-lui parvenir
              votre soutien en quelques minutes : retrait en espèces chez un agent
              certifié, Mobile Money instantané ou virement bancaire — vers plus de
              {countries.length || "250"} pays, au taux réel, sans frais cachés.
            </p>
            <div className="hero-cta">
              <Link to="/send" className="btn btn-primary btn-lg"><Send size={18} /> Envoyer de l'argent</Link>
              <Link to="/receive" className="btn btn-outline btn-lg">Suivre un transfert</Link>
            </div>
            <div className="hero-stats">
              <div className="hero-stat"><div className="v">{countries.length || "40"}+</div><div className="l">Pays desservis</div></div>
              <div className="hero-stat"><div className="v">3</div><div className="l">Modes de réception</div></div>
              <div className="hero-stat"><div className="v">Dès {minFee}%</div><div className="l">Frais de transfert</div></div>
            </div>
          </div>

          {/* Calculette FX live — style Wise */}
          <div className="fx-card">
            <h3 className="flex" style={{ gap: 8 }}><Zap size={17} color="var(--green)" /> Estimation instantanée</h3>
            <label className="fx-label">Vous envoyez</label>
            <div className="fx-line">
              <input type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} />
              <span className="fx-ccy-tag">EUR</span>
            </div>
            <div className="fx-arrow"><ArrowDown size={20} color="var(--green)" /></div>
            <label className="fx-label">Le bénéficiaire reçoit</label>
            <div className="fx-line">
              <input type="text" readOnly value={received ? fmtAmount(received, "") : "—"} />
              <CountrySelect value={dest} options={rest} featured={featured} onChange={setDest} />
            </div>
            <div className="fx-result">
              <div className="flex" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="pill pill-green">1 EUR = {rate ? rate.toLocaleString("fr-FR", { maximumFractionDigits: 4 }) : "…"} {dest?.currency || ""}</span>
                <span className="pill pill-blue"><Clock3 size={11} /> {dest?.delivery_modes?.includes("cash") ? "Quelques minutes" : "24-48h"}</span>
              </div>
              <b style={{ marginTop: 10 }}>{received ? `≈ ${fmtAmount(received, dest?.currency)}` : "…"}</b>
            </div>
            <Link to="/send" className="btn btn-primary btn-block mt">Envoyer maintenant <ArrowRight size={16} /></Link>
            <p className="small muted" style={{ textAlign: "center", marginTop: 10 }}>Sans compte pour estimer — connexion uniquement pour valider</p>
          </div>
        </div>
      </section>

      {/* ═══ MARQUEE taux live ═══ */}
      <div className="marquee">
        <div className="marquee-track">
          {[...corridors.slice(0, 20), ...corridors.slice(0, 20)].map((c, i) => (
            <span key={i} className="marquee-item">
              <Flag code={c.country_code} size={15} /> {c.country_code} <span className="rate">1 EUR = {Number(c.fx_rate_eur).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} {c.currency}</span>
            </span>
          ))}
        </div>
      </div>

      {/* ═══ MÉTHODES D'ENVOI — tabs dynamiques ═══ */}
      <section className="section">
        <div className="container">
          <h2 className="section-title">Plusieurs façons de recevoir</h2>
          <p className="section-sub">Le bénéficiaire choisit ce qui lui convient — vous gardez le contrôle.</p>
          <div className="methods-tabs" style={{ marginTop: 32 }}>
            {Object.entries(METHOD_DATA).map(([k, v]) => {
              const Icon = METHOD_ICONS[k];
              return (
                <button key={k} className={`method-tab ${method === k ? "active" : ""}`} onClick={() => setMethod(k)}>
                  <Icon size={17} /> {v.label}
                </button>
              );
            })}
          </div>
          <div className="card card-pad" style={{ padding: 36 }}>
            <div className="method-detail">
              <div>
                <div className="flex" style={{ gap: 10 }}>
                  <span className="pill pill-green"><Clock3 size={12} /> {m.speed}</span>
                  <span className="pill pill-blue">{m.tagline}</span>
                </div>
                <h3 style={{ fontSize: 24, fontWeight: 900, marginTop: 14 }}>{m.label}</h3>
                <p className="muted" style={{ marginTop: 10, lineHeight: 1.7 }}>{m.desc}</p>
                <div className="mt">
                  {m.points.map((p) => (
                    <div key={p} className="flex" style={{ gap: 8, marginTop: 8, fontSize: 14, fontWeight: 600 }}>
                      <CheckCircle2 size={17} color="var(--green)" style={{ flexShrink: 0 }} /> {p}
                    </div>
                  ))}
                </div>
                {method === "momo" && momoOps.length > 0 && (
                  <div className="method-ops">
                    {momoOps.slice(0, 10).map((o) => <span key={o} className="op-chip">{o}</span>)}
                  </div>
                )}
                <Link to="/send" className="btn btn-primary mt">Envoyer en {m.label.toLowerCase()} <ArrowRight size={15} /></Link>
              </div>
              <div style={{ display: "grid", placeItems: "center", background: "linear-gradient(135deg, var(--green-soft), var(--blue-soft))", borderRadius: "var(--radius-lg)", padding: 48 }}>
                {(() => { const Icon = METHOD_ICONS[method]; return <Icon size={110} color="var(--green-dark)" strokeWidth={1.2} />; })()}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ═══ TAUX LIVE — vraies données ═══ */}
      <section className="section" style={{ background: "#fff" }}>
        <div className="container">
          <h2 className="section-title">Taux de change en direct</h2>
          <p className="section-sub">Les vrais taux appliqués — pas de marge cachée, mis à jour en continu.</p>
          <div className="card" style={{ marginTop: 34, maxWidth: 720, marginLeft: "auto", marginRight: "auto" }}>
            <table className="rates-table">
              <thead><tr><th>Destination</th><th>Devise</th><th>1 EUR =</th><th></th></tr></thead>
              <tbody>
                {corridors.slice(0, 8).map((c) => (
                  <tr key={c.country_code}>
                    <td className="dest"><span className="flex" style={{ gap: 8 }}><Flag code={c.country_code} size={17} /> {c.country_name}</span></td>
                    <td className="muted">{c.currency}</td>
                    <td className="rate-val">{Number(c.fx_rate_eur).toLocaleString("fr-FR", { maximumFractionDigits: 4 })}</td>
                    <td><Link to="/send" className="btn btn-ghost btn-sm">Envoyer <ArrowRight size={13} /></Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ═══ P2P SBTag ═══ */}
      <section className="section" style={{ background: "linear-gradient(135deg, var(--green-soft), var(--blue-soft))" }}>
        <div className="container">
          <div className="card card-pad method-detail" style={{ border: "none", boxShadow: "var(--shadow)" }}>
            <div>
              <span className="pill pill-green"><Zap size={12} /> Entre proches — instantané</span>
              <h2 style={{ fontSize: 26, fontWeight: 900, marginTop: 12 }}>Envoyez avec SBTag, sans agent ni délai</h2>
              <p className="muted" style={{ marginTop: 10, lineHeight: 1.7 }}>
                Chaque client SENDBID possède un <b>@SBTag</b> unique. Envoyez de l'argent
                directement du wallet d'un proche au vôtre — conversion de devise en direct,
                notification instantanée, sans formulaire ni IBAN.
              </p>
              <ul style={{ marginTop: 14, paddingLeft: 20, lineHeight: 2, fontWeight: 600, fontSize: 14 }}>
                <li>Virement wallet → wallet en quelques secondes</li>
                <li>Conversion EUR ↔ XAF et autres devises au taux live</li>
                <li>Recherche par @SBTag, email ou numéro de téléphone</li>
              </ul>
              <Link to="/wallet" className="btn btn-primary mt"><Send size={16} /> Envoyer via SBTag <ArrowRight size={15} /></Link>
            </div>
            <div style={{ display: "grid", placeItems: "center", background: "#fff", borderRadius: "var(--radius-lg)", padding: 48, boxShadow: "var(--shadow-sm)" }}>
              <BadgeCheck size={110} color="var(--green-dark)" strokeWidth={1.2} />
            </div>
          </div>
        </div>
      </section>

      {/* ═══ COMMENT ÇA MARCHE ═══ */}
      <section className="section">
        <div className="container">
          <h2 className="section-title">Un transfert en 3 étapes</h2>
          <p className="section-sub">Simple pour vous, sécurisé pour votre bénéficiaire.</p>
          <div className="how-steps">
            <div className="how-step">
              <div className="num">1</div>
              <div className="hi" style={{ background: "var(--green-soft)" }}><Send size={24} color="var(--green-dark)" /></div>
              <h4>Créez votre transfert</h4>
              <p>Pays, montant, mode de réception — le taux en direct s'affiche immédiatement. Estimation gratuite, sans compte.</p>
            </div>
            <div className="how-step">
              <div className="num">2</div>
              <div className="hi" style={{ background: "var(--blue-soft)" }}><HandCoins size={24} color="var(--blue)" /></div>
              <h4>Les agents enchérissent</h4>
              <p>Des agents certifiés se font concurrence sur vos frais — l'offre la plus basse gagne. Vous payez toujours le meilleur prix.</p>
            </div>
            <div className="how-step">
              <div className="num">3</div>
              <div className="hi" style={{ background: "#f3e8ff" }}><QrCode size={24} color="var(--purple)" /></div>
              <h4>Retrait sécurisé</h4>
              <p>Le bénéficiaire reçoit un code unique à présenter avec sa pièce d'identité — espèces, Mobile Money ou banque.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ═══ POURQUOI SENDBID ═══ */}
      <section className="section" style={{ background: "#fff" }}>
        <div className="container">
          <h2 className="section-title">Pourquoi choisir SENDBID</h2>
          <p className="section-sub">Une plateforme complète, pas juste un envoi d'argent.</p>
          <div className="features-grid">
            {[
              { icon: Wallet, bg: "var(--green-soft)", c: "var(--green-dark)", t: "Wallet multi-devises", p: "Solde sécurisé, recharge par carte bancaire, historique complet de vos opérations." },
              { icon: BadgeCheck, bg: "var(--blue-soft)", c: "var(--blue)", t: "SBTag @SB unique", p: "Votre identifiant personnel — envoyez et recevez entre proches sans IBAN ni formulaire." },
              { icon: Trophy, bg: "#fef3c7", c: "var(--gold)", t: "Fidélité récompensée", p: "Points à chaque opération, niveaux Bronze → VIP, bonus de parrainage automatiques." },
              { icon: Store, bg: "#f3e8ff", c: "var(--purple)", t: "Réseau certifié", p: "Agences, guichets et agents mobiles vérifiés, supervisés en temps réel par nos équipes." },
              { icon: BellRing, bg: "var(--red-soft)", c: "var(--red)", t: "Alertes instantanées", p: "Notification à chaque étape : enchère, assignation, remise — rien ne vous échappe." },
              { icon: FileText, bg: "var(--green-soft)", c: "var(--green-dark)", t: "Reçus professionnels", p: "Reçu PDF pour chaque transfert — preuve d'envoi, conformité, traçabilité totale." },
            ].map((f) => (
              <div key={f.t} className="feature" style={{ boxShadow: "none", border: "1.5px solid var(--border)" }}>
                <div className="fi" style={{ background: f.bg }}><f.icon size={24} color={f.c} /></div>
                <h4>{f.t}</h4>
                <p>{f.p}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ═══ SÉCURITÉ ═══ */}
      <section className="section" style={{ background: "linear-gradient(160deg, var(--navy), var(--navy-2))", color: "#fff" }}>
        <div className="container">
          <h2 className="section-title" style={{ color: "#fff" }}>Votre argent, sous haute sécurité</h2>
          <p className="section-sub" style={{ color: "rgba(255,255,255,0.65)" }}>Les standards des grandes fintechs, appliqués à chaque transaction.</p>
          <div className="features-grid">
            {[
              { icon: LockKeyhole, t: "PIN transactionnel", p: "Chaque opération financière exige votre code PIN — même en cas de vol du téléphone." },
              { icon: Fingerprint, t: "Biométrie", p: "Empreinte ou Face ID pour valider vos transferts dans l'application mobile." },
              { icon: ShieldCheck, t: "KYC vérifié", p: "Vérification d'identité par niveaux — plafonds adaptés, conformité AML." },
              { icon: Smartphone, t: "Sessions par appareil", p: "Voyez et révoquez chaque appareil connecté à votre compte, en un clic." },
              { icon: BellRing, t: "Alertes temps réel", p: "Notification à chaque mouvement de fonds — rien ne passe inaperçu." },
              { icon: Headset, t: "Support 7j/7", p: "Équipe disponible pour vous et vos bénéficiaires, en français." },
            ].map((s) => (
              <div key={s.t} className="feature" style={{ background: "rgba(255,255,255,0.06)" }}>
                <div className="fi" style={{ background: "rgba(34,197,94,0.18)" }}><s.icon size={24} color="#4ade80" /></div>
                <h4 style={{ color: "#fff" }}>{s.t}</h4>
                <p style={{ color: "rgba(255,255,255,0.65)" }}>{s.p}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ═══ COUVERTURE ═══ */}
      <section className="section">
        <div className="container">
          <h2 className="section-title"><Globe2 size={26} style={{ display: "inline", verticalAlign: "-4px" }} /> Une couverture mondiale</h2>
          <p className="section-sub">Afrique, Europe, Asie, Amériques — vos proches reçoivent l'argent où qu'ils soient.</p>
          <div className="card card-pad" style={{ marginTop: 36 }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "center" }}>
              {countries.slice(0, 36).map((c) => (
                <span key={c.country_code} className="pill pill-gray" style={{ fontSize: 13, padding: "6px 12px", gap: 7 }}>
                  <Flag code={c.country_code} size={14} /> {c.country_name}
                </span>
              ))}
              {countries.length > 36 && <span className="pill pill-green">+{countries.length - 36} autres pays</span>}
            </div>
          </div>
        </div>
      </section>

      {/* ═══ AGENT + APP CTA ═══ */}
      <section className="section" style={{ paddingBottom: 80 }}>
        <div className="container">
          <div className="grid-2">
            <div className="card card-pad" style={{ background: "linear-gradient(135deg, var(--navy), var(--navy-3))", color: "#fff", padding: 40 }}>
              <h3 style={{ fontSize: 22, fontWeight: 900 }} className="flex"><Download size={20} style={{ marginRight: 8 }} /> Téléchargez l'application</h3>
              <p style={{ marginTop: 10, color: "rgba(255,255,255,0.75)", lineHeight: 1.7 }}>
                L'expérience complète sur mobile : scan QR, validation biométrique,
                notifications instantanées à chaque étape de votre transfert.
              </p>
              <ul style={{ marginTop: 12, paddingLeft: 18, lineHeight: 1.9, color: "rgba(255,255,255,0.75)", fontSize: 14 }}>
                <li><b style={{ color: "#fff" }}>SENDBID</b> — envoyez et suivez vos transferts</li>
                <li><b style={{ color: "#fff" }}>PAYBID</b> — l'app des agents certifiés</li>
              </ul>
              <div className="flex mt" style={{ flexWrap: "wrap" }}>
                <a href={`${API_BASE}/web/download`} className="btn btn-primary"><Smartphone size={15} /> App SENDBID</a>
                <a href={`${API_BASE}/web/download/paybid`} className="btn btn-outline"><Smartphone size={15} /> App PAYBID</a>
              </div>
            </div>
            <div className="card card-pad" style={{ padding: 40 }}>
              <h3 style={{ fontSize: 22, fontWeight: 900 }}>Prêt à envoyer ?</h3>
              <p className="muted" style={{ marginTop: 10, lineHeight: 1.7 }}>
                Créez votre compte en 2 minutes, vérifiez votre téléphone et faites
                votre premier transfert — estimez d'abord, payez ensuite.
              </p>
              <div className="flex mt">
                <Link to="/send" className="btn btn-primary">Envoyer maintenant <ArrowRight size={15} /></Link>
                <Link to="/signup" className="btn btn-ghost">Créer un compte</Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
