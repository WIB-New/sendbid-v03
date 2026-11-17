# -*- coding: utf-8 -*-
"""Génère les fichiers wireframes HTML SENDBID / PAYBID.
Chaque écran : maquette phone (gauche) + DESCRIPTION + SCÉNARIO UTILISATEUR (droite).
"""
import html as H

# ---------------------------------------------------------------------------
# DSL des blocs de maquette
#   ("header", titre, back?)          barre haute
#   ("hero", texte)                   bandeau coloré
#   ("balance", "12 450 XOF")        solde en grand
#   ("btn", label, "primary"|"ghost"|"danger")
#   ("field", label, placeholder, valeur?)
#   ("chips", [labels], idx_sélectionné)
#   ("list", [(titre, sous-titre, droite)])
#   ("card", titre, [lignes])
#   ("qr", légende)
#   ("steps", [étapes])
#   ("timeline", [(label, état)])    état: done|active|todo
#   ("map")
#   ("table", [en-têtes], [[cellules]])
#   ("big", "montant")
#   ("pill", texte)
#   ("pinpad")
#   ("switch", label, on)
#   ("stat", label, valeur)
#   ("avatar", nom, sous-titre)
#   ("tabs")                          barre d'onglets basse
#   ("spacer",)
#   ("text", "paragraphe")
# ---------------------------------------------------------------------------

def render_blocks(blocks, is_tab=False):
    out = []
    for b in blocks:
        k = b[0]
        if k == "header":
            _, title, back = b
            backbtn = '<div class="ph-back">‹</div>' if back else ""
            out.append(f'<div class="ph-header">{backbtn}<div class="ph-title">{H.escape(title)}</div></div>')
        elif k == "hero":
            out.append(f'<div class="ph-hero">{H.escape(b[1])}</div>')
        elif k == "balance":
            out.append(f'<div class="ph-balance">{H.escape(b[1])}</div>')
        elif k == "btn":
            _, label, kind = b
            out.append(f'<div class="ph-btn ph-btn-{kind}">{H.escape(label)}</div>')
        elif k == "field":
            _, label, ph, val = (b + (None,))[:4]
            v = f' value="{H.escape(val)}"' if val else ""
            out.append(f'<div class="ph-field"><label>{H.escape(label)}</label><div class="ph-input"{v}>{H.escape(val or ph)}</div></div>')
        elif k == "chips":
            _, labels, sel = b
            chips = "".join(
                f'<span class="ph-chip{" ph-chip-on" if i == sel else ""}">{H.escape(l)}</span>'
                for i, l in enumerate(labels))
            out.append(f'<div class="ph-chips">{chips}</div>')
        elif k == "list":
            rows = ""
            for t, s, r in b[1]:
                rows += f'<div class="ph-row"><div class="ph-row-main"><div class="ph-row-t">{H.escape(t)}</div>' \
                        f'<div class="ph-row-s">{H.escape(s)}</div></div><div class="ph-row-r">{H.escape(r)}</div></div>'
            out.append(f'<div class="ph-list">{rows}</div>')
        elif k == "card":
            _, title, lines = b
            ls = "".join(f'<div class="ph-card-line">{H.escape(x)}</div>' for x in lines)
            out.append(f'<div class="ph-card"><div class="ph-card-t">{H.escape(title)}</div>{ls}</div>')
        elif k == "qr":
            out.append(f'<div class="ph-qr"><div class="ph-qr-box">▦</div><div class="ph-qr-cap">{H.escape(b[1])}</div></div>')
        elif k == "steps":
            st = "".join(f'<div class="ph-step"><div class="ph-step-dot"></div><div>{H.escape(x)}</div></div>' for x in b[1])
            out.append(f'<div class="ph-steps">{st}</div>')
        elif k == "timeline":
            items = ""
            for label, state in b[1]:
                items += (f'<div class="ph-tl ph-tl-{state}"><div class="ph-tl-dot"></div>'
                          f'<div class="ph-tl-label">{H.escape(label)}</div></div>')
            out.append(f'<div class="ph-timeline">{items}</div>')
        elif k == "map":
            out.append('<div class="ph-map">🗺 Itinéraire carte</div>')
        elif k == "table":
            heads = "".join(f'<th>{H.escape(h)}</th>' for h in b[1])
            body = "".join("<tr>" + "".join(f'<td>{H.escape(c)}</td>' for c in row) + "</tr>" for row in b[2])
            out.append(f'<table class="ph-table"><thead><tr>{heads}</tr></thead><tbody>{body}</tbody></table>')
        elif k == "big":
            out.append(f'<div class="ph-big">{H.escape(b[1])}</div>')
        elif k == "pill":
            out.append(f'<div class="ph-pill">{H.escape(b[1])}</div>')
        elif k == "pinpad":
            dots = '<div class="ph-pindot"></div>' * 6
            pad = "".join(f'<div class="ph-key">{n}</div>' for n in ["1","2","3","4","5","6","7","8","9","","0","⌫"])
            out.append(f'<div class="ph-pinrow">{dots}</div><div class="ph-pinpad">{pad}</div>')
        elif k == "switch":
            _, label, on = b
            out.append(f'<div class="ph-switch-row"><span>{H.escape(label)}</span><span class="ph-switch{" on" if on else ""}"></span></div>')
        elif k == "stat":
            out.append(f'<div class="ph-stat"><div class="ph-stat-v">{H.escape(b[2])}</div><div class="ph-stat-l">{H.escape(b[1])}</div></div>')
        elif k == "avatar":
            out.append(f'<div class="ph-avatar-row"><div class="ph-avatar">{H.escape(b[1][:1])}</div><div><div class="ph-row-t">{H.escape(b[1])}</div><div class="ph-row-s">{H.escape(b[2])}</div></div></div>')
        elif k == "spacer":
            out.append('<div class="ph-spacer"></div>')
        elif k == "text":
            out.append(f'<div class="ph-text">{H.escape(b[1])}</div>')
        elif k == "tabs":
            tabs = [("Envoyer","✈"),("Recevoir","▣"),("Wallet","◈"),("Profil","◉")]
            items = "".join(f'<div class="ph-tab"><span>{i}</span>{l}</div>' for l,i in tabs)
            out.append(f'<div class="ph-tabs">{items}</div>')
    return "".join(out)


def phone(blocks, tab=False):
    return (f'<div class="phone"><div class="phone-notch"></div>'
            f'<div class="phone-screen">{render_blocks(blocks, tab)}</div></div>')


def screen_card(num, name, route, blocks, desc, scenario, tab=False):
    return f'''
<section class="wf-screen">
  <div class="wf-left">
    <div class="wf-num">{num}</div>
    <div class="wf-phone">{phone(blocks, tab)}</div>
    <div class="wf-route">{H.escape(route)}</div>
  </div>
  <div class="wf-right">
    <h3>{H.escape(name)}</h3>
    <div class="wf-col">
      <div class="wf-label">DESCRIPTION</div>
      <p>{H.escape(desc)}</p>
    </div>
    <div class="wf-col">
      <div class="wf-label">SCÉNARIO UTILISATEUR</div>
      <p>{H.escape(scenario)}</p>
    </div>
  </div>
</section>'''


CSS = '''
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "Segoe UI", Arial, sans-serif; background: #f4f6fa; color: #1a2332; padding: 32px; }
h1 { font-size: 26px; color: #0d3b66; }
.sub { color: #556; margin: 6px 0 24px; font-size: 14px; }
.legend { display:flex; gap:16px; margin-bottom:24px; font-size:13px; color:#445; }
.legend span b { color:#0d3b66; }
.wf-screen { display:flex; gap:28px; background:#fff; border:1px solid #dde3ee; border-radius:14px;
  padding:22px; margin-bottom:22px; page-break-inside: avoid; box-shadow: 0 2px 6px rgba(0,0,0,.04); }
.wf-left { width: 300px; flex-shrink:0; position:relative; }
.wf-num { position:absolute; top:-14px; left:-10px; background:#0d3b66; color:#fff; font-weight:700;
  width:30px; height:30px; border-radius:50%; display:flex; align-items:center; justify-content:center; font-size:13px; z-index:5; }
.wf-route { margin-top:10px; text-align:center; font-family:Consolas,monospace; font-size:11px; color:#7a8699; }
.wf-right { flex:1; min-width:0; }
.wf-right h3 { font-size:17px; color:#0d3b66; margin-bottom:12px; border-bottom:2px solid #e3ecf7; padding-bottom:8px; }
.wf-col { margin-bottom:12px; }
.wf-label { font-size:10px; font-weight:800; letter-spacing:1px; color:#2e7d32; margin-bottom:4px; }
.wf-col p { font-size:13px; line-height:1.55; color:#33415c; }
/* ---------- Phone ---------- */
.phone { width: 260px; margin: 0 auto; border: 10px solid #14213d; border-radius: 34px;
  background:#0e1730; box-shadow: 0 8px 24px rgba(0,0,0,.18); position:relative; overflow:hidden; }
.phone-notch { position:absolute; top:6px; left:50%; transform:translateX(-50%); width:80px; height:16px;
  background:#14213d; border-radius:0 0 12px 12px; z-index:6; }
.phone-screen { height: 520px; overflow:hidden; background:#f7f9fc; border-radius:24px;
  padding: 26px 12px 10px; display:flex; flex-direction:column; }
.ph-header { display:flex; align-items:center; gap:8px; margin-bottom:10px; }
.ph-back { width:26px;height:26px;border-radius:50%;background:#e8eef7;color:#0d3b66;
  display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:700; }
.ph-title { font-size:14px; font-weight:700; color:#0d3b66; }
.ph-hero { background:linear-gradient(135deg,#0d3b66,#1b6ca8); color:#fff; border-radius:12px;
  padding:12px; font-size:12px; font-weight:600; margin-bottom:10px; text-align:center; }
.ph-balance { font-size:22px; font-weight:800; color:#0d3b66; text-align:center; margin:4px 0 10px; }
.ph-btn { border-radius:10px; padding:10px; text-align:center; font-size:12px; font-weight:700; margin:6px 0; }
.ph-btn-primary { background:#0d9e5f; color:#fff; }
.ph-btn-ghost { background:#e8eef7; color:#0d3b66; }
.ph-btn-danger { background:#e05252; color:#fff; }
.ph-field label { font-size:10px; font-weight:700; color:#556; display:block; margin:6px 0 3px; }
.ph-input { border:1px solid #d4dce8; border-radius:8px; padding:8px 10px; font-size:12px; color:#33415c;
  background:#fff; min-height:32px; }
.ph-chips { display:flex; flex-wrap:wrap; gap:6px; margin:8px 0; }
.ph-chip { font-size:10px; padding:5px 10px; border-radius:20px; background:#e8eef7; color:#33415c; font-weight:600; }
.ph-chip-on { background:#0d3b66; color:#fff; }
.ph-list { display:flex; flex-direction:column; gap:6px; margin:6px 0; }
.ph-row { display:flex; align-items:center; justify-content:space-between; background:#fff;
  border:1px solid #e3e9f2; border-radius:10px; padding:8px 10px; }
.ph-row-t { font-size:11px; font-weight:700; color:#1a2332; }
.ph-row-s { font-size:9.5px; color:#7a8699; margin-top:2px; }
.ph-row-r { font-size:10px; color:#0d9e5f; font-weight:700; white-space:nowrap; }
.ph-card { background:#fff; border:1px solid #e3e9f2; border-radius:12px; padding:10px; margin:6px 0; }
.ph-card-t { font-size:11px; font-weight:800; color:#0d3b66; margin-bottom:6px; }
.ph-card-line { font-size:10.5px; color:#556; padding:3px 0; border-top:1px dashed #eef2f8; }
.ph-qr { text-align:center; padding:14px 0; }
.ph-qr-box { width:120px;height:120px;margin:0 auto;border:2px dashed #0d3b66;border-radius:14px;
  display:flex;align-items:center;justify-content:center;font-size:34px;color:#0d3b66; background:#fff; }
.ph-qr-cap { font-size:10px; color:#7a8699; margin-top:8px; }
.ph-steps { display:flex; flex-direction:column; gap:8px; margin:8px 0; }
.ph-step { display:flex; align-items:center; gap:8px; font-size:11px; color:#33415c; }
.ph-step-dot { width:10px;height:10px;border-radius:50%;background:#0d3b66;flex-shrink:0; }
.ph-timeline { display:flex; flex-direction:column; gap:8px; margin:8px 0; }
.ph-tl { display:flex; align-items:center; gap:8px; font-size:10.5px; color:#33415c; }
.ph-tl-dot { width:10px;height:10px;border-radius:50%;background:#c9d4e4;flex-shrink:0; }
.ph-tl-done .ph-tl-dot { background:#0d9e5f; }
.ph-tl-active .ph-tl-dot { background:#0d3b66; box-shadow:0 0 0 4px rgba(13,59,102,.15); }
.ph-tl-active .ph-tl-label { font-weight:700; color:#0d3b66; }
.ph-tl-todo .ph-tl-label { color:#9aa6b8; }
.ph-map { height:90px; border-radius:12px; background:#dcebe0; border:1px solid #bcd8c4;
  display:flex;align-items:center;justify-content:center; font-size:12px; color:#3c6e4f; margin:8px 0; }
.ph-table { width:100%; border-collapse:collapse; font-size:10px; margin:6px 0; background:#fff; }
.ph-table th { background:#0d3b66; color:#fff; padding:5px 6px; text-align:left; font-size:9.5px; }
.ph-table td { padding:5px 6px; border-bottom:1px solid #eef2f8; color:#33415c; }
.ph-big { font-size:26px; font-weight:800; color:#0d3b66; text-align:center; margin:8px 0; }
.ph-pill { display:inline-block; background:#e8f6ee; color:#0d9e5f; font-size:10px; font-weight:700;
  padding:4px 12px; border-radius:20px; margin:6px 0; }
.ph-pinrow { display:flex; justify-content:center; gap:10px; margin:10px 0; }
.ph-pindot { width:14px;height:14px;border-radius:50%;border:2px solid #0d3b66; }
.ph-pinpad { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; margin-top:8px; }
.ph-key { background:#fff; border:1px solid #d4dce8; border-radius:10px; padding:10px 0; text-align:center;
  font-size:14px; font-weight:700; color:#0d3b66; }
.ph-switch-row { display:flex; justify-content:space-between; align-items:center; background:#fff;
  border:1px solid #e3e9f2; border-radius:10px; padding:9px 12px; font-size:11px; font-weight:600; margin:5px 0; color:#33415c; }
.ph-switch { width:36px;height:20px;border-radius:10px;background:#c9d4e4;position:relative;flex-shrink:0; }
.ph-switch.on { background:#0d9e5f; }
.ph-switch::after { content:""; position:absolute; top:2px; left:2px; width:16px;height:16px;border-radius:50%;background:#fff; }
.ph-switch.on::after { left:18px; }
.ph-stat { text-align:center; padding:8px; }
.ph-stat-v { font-size:20px; font-weight:800; color:#0d3b66; }
.ph-stat-l { font-size:10px; color:#7a8699; }
.ph-avatar-row { display:flex; align-items:center; gap:10px; margin:6px 0; }
.ph-avatar { width:38px;height:38px;border-radius:50%;background:#0d3b66;color:#fff;display:flex;
  align-items:center;justify-content:center;font-weight:800;font-size:15px;flex-shrink:0; }
.ph-spacer { height:8px; }
.ph-text { font-size:11px; color:#556; line-height:1.5; margin:6px 0; }
.ph-tabs { margin-top:auto; display:flex; background:#fff; border-top:1px solid #e3e9f2; border-radius:0 0 24px 24px;
  padding:8px 0 12px; }
.ph-tab { flex:1; text-align:center; font-size:9px; color:#9aa6b8; }
.ph-tab span { display:block; font-size:15px; margin-bottom:2px; }
'''

PAGE = '''<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">
<title>{title}</title><style>{css}</style></head><body>
<h1>{title}</h1>
<p class="sub">{sub}</p>
<div class="legend">
  <span><b>■</b> Gauche : maquette filaire identique à l'écran réel</span>
  <span><b>■</b> Droite : description fonctionnelle + scénario utilisateur</span>
  <span><b>({n} écrans)</b></span>
</div>
{body}
</body></html>'''

# ==========================================================================
#  ÉCRANS SENDBID
# ==========================================================================
SENDBID = [
# ---- Auth / public ----
("Bienvenue", "/welcome", "Auth", [
 ("hero","Envoyez de l'argent à votre famille"),
 ("text","Le transfert d'argent qui rapproche les cœurs — 250+ pays, agents certifiés, Mobile Money, taux live."),
 ("btn","Se connecter","primary"),
 ("btn","Créer un compte","ghost"),
 ("text","✓ Sans frais cachés  ✓ Taux réel en direct  ✓ Retrait en agence ou Mobile Money"),
], "Écran d'entrée de l'app SENDBID. Présente la promesse du service et propose les deux portes d'entrée : connexion pour les clients existants, inscription pour les nouveaux."),

("Inscription", "/(auth)/signup", "Auth", [
 ("header","Créer un compte",True),
 ("field","Nom complet","Ex : Awa Mbaye"),
 ("field","Email","votre@email.com"),
 ("field","Téléphone","+225 07 00 00 00 00"),
 ("field","Mot de passe","••••••••"),
 ("field","Confirmer le mot de passe","••••••••"),
 ("btn","Continuer","primary"),
], "Formulaire d'inscription minimal : identité, contact, mot de passe. Les champs optionnels (adresse, date de naissance) sont demandés plus tard dans le parcours KYC."),

("Vérification OTP", "/(auth)/verify-otp", "Auth", [
 ("header","Vérification",True),
 ("text","Un code à 6 chiffres a été envoyé à votre téléphone / email. Saisissez-le pour activer votre compte."),
 ("field","Code de vérification","••••••"),
 ("btn","Valider","primary"),
 ("btn","Renvoyer le code","ghost"),
], "Validation du compte après inscription : le code OTP envoyé par SMS/email doit être ressaisi. Un bouton de renvoi gère le cooldown."),

("Création du PIN", "/(auth)/create-pin", "Auth", [
 ("header","Créer un PIN",True),
 ("text","Choisissez un code PIN à 6 chiffres — il sécurisera vos paiements et retraits."),
 ("field","Nouveau PIN","••••••"),
 ("field","Confirmer le PIN","••••••"),
 ("btn","Valider","primary"),
], "Création obligatoire du code PIN à 6 chiffres juste après l'inscription (gate stricte : aucune autre action n'est possible avant)."),

("Mot de passe oublié", "/(auth)/forgot-password", "Auth", [
 ("header","Mot de passe oublié",True),
 ("field","Email ou téléphone","votre@email.com"),
 ("btn","Envoyer le lien","primary"),
], "Demande de réinitialisation : l'utilisateur saisit son email ou téléphone, un email avec lien de reset est envoyé."),

("Réinitialisation MDP", "/(auth)/reset-password", "Auth", [
 ("header","Nouveau mot de passe",True),
 ("field","Nouveau mot de passe","••••••••"),
 ("field","Confirmer","••••••••"),
 ("btn","Enregistrer","primary"),
], "Saisie du nouveau mot de passe via le lien reçu par email, puis retour automatique à la connexion."),

("Connexion", "/(auth)/login", "Auth", [
 ("header","Connexion",True),
 ("field","Email ou téléphone",""),
 ("field","Mot de passe","••••••"),
 ("btn","Se connecter","primary"),
 ("btn","Mot de passe oublié ?","ghost"),
 ("text","Connexion sociale : Google / Apple (si activés)"),
], "Écran de connexion par email/téléphone + mot de passe. Redirige vers le tableau de bord ou le paybid si le compte est agent."),

("Onboarding", "/onboarding", "Auth", [
 ("hero","3 étapes pour envoyer"),
 ("steps",["Créez votre compte","Rechargez votre wallet","Envoyez en 3 clics"]),
 ("btn","Commencer","primary"),
 ("btn","J'ai déjà un compte","ghost"),
], "Présentation rapide du parcours pour les nouveaux utilisateurs avant l'inscription."),

# ---- Tabs ----
("Tableau de bord", "/(tabs)", "Tabs", [
 ("hero","Bonjour Awa 👋"),
 ("balance","12 450,00 XOF"),
 ("stat","Envoyés ce mois","340 000 XOF"),
 ("stat","Reçus ce mois","180 000 XOF"),
 ("list",[("Envoyer de l'argent","Vers un proche, un agent, un compte","›"),
          ("Scanner un QR","Recevoir ou payer instantanément","›"),
          ("Recharger","Carte ou Mobile Money","›"),
          ("Mes transferts","Suivre vos envois","›")]),
 ("tabs",),
], "Accueil client : solde du wallet, raccourcis vers les actions principales (envoyer, scanner, recharger) et activité récente."),

("Envoyer (assistant)", "/(tabs)/transfers", "Tabs", [
 ("header","Envoyer",False),
 ("steps",["Montant","Destination","Mode de remise","Confirmation"]),
 ("field","Vous envoyez","Montant + devise"),
 ("field","Le bénéficiaire reçoit","Montant estimé"),
 ("chips",["Espèces","Mobile Money","Virement bancaire"],0),
 ("text","Taux live : 1 EUR = 655,96 XAF · Frais estimés affichés"),
 ("btn","Suivant","primary"),
 ("tabs",),
], "Assistant d'envoi en 4 étapes : montant, destinataire, mode de remise (espèces/MoMo/banque), confirmation. Taux de change live affiché à chaque étape."),

("Recevoir / QR", "/(tabs)/receive", "Tabs", [
 ("header","Recevoir",False),
 ("qr","Montrez ce QR à un proche ou un agent"),
 ("text","Votre QR personnel — un proche le scanne pour vous envoyer de l'argent directement sur votre wallet."),
 ("btn","Scanner un QR","primary"),
 ("btn","Partager mon SBTag","ghost"),
 ("tabs",),
], "Écran de réception : QR personnel à montrer pour recevoir un paiement, ou scanner le QR d'un payeur/agent. Alternative : partage du SBTag."),

("Wallet", "/(tabs)/wallet", "Tabs", [
 ("header","Wallet",False),
 ("balance","12 450,00 XOF"),
 ("btn","Recharger","primary"),
 ("btn","Envoyer à un proche (SBTag)","ghost"),
 ("btn","Retirer","ghost"),
 ("list",[("Opération #SB-2026-1042","Retrait agent — +15 000 XAF","✓"),
          ("Virement P2P","Vers @awa.mbaye — −5 000 XOF","✓"),
          ("Recharge carte","Visa •••• 4242 — +20 000 XAF","✓")]),
 ("tabs",),
], "Cœur du wallet : solde, actions (recharger, P2P, retirer) et historique des 30 dernières opérations."),

("Profil", "/(tabs)/profile", "Tabs", [
 ("header","Profil",False),
 ("avatar","Awa Mbaye","@awa.mbaye · Niveau KYC 1"),
 ("list",[("Mes informations","Nom, téléphone, email","›"),
          ("Moyens de paiement","Cartes, PayPal, Mobile Money","›"),
          ("KYC","Vérification d'identité","›"),
          ("Notifications","Réglages","›"),
          ("Parrainage","Invitez vos proches","›"),
          ("Sécurité","PIN, sessions, 2FA","›"),
          ("Aide & Support","FAQ, chat, réclamation","›")]),
 ("btn","Se déconnecter","danger"),
 ("tabs",),
], "Hub du compte : identité, niveau KYC, accès à tous les réglages et services, déconnexion en bas."),

# ---- Parcours transfert ----
("Nouveau transfert", "/transfer/new", "Transfert", [
 ("header","Nouveau transfert",True),
 ("field","Bénéficiaire","Rechercher ou nouveau"),
 ("chips",["Mes bénéficiaires","Nouveau","Par téléphone"],0),
 ("field","Montant","0,00"),
 ("field","Devise destination","XOF"),
 ("btn","Continuer","primary"),
], "Point d'entrée d'un transfert : choix du bénéficiaire (favori, nouveau, par téléphone), saisie du montant et de la devise."),

("Récapitulatif", "/transfer/recap", "Transfert", [
 ("header","Récapitulatif",True),
 ("card","Vous envoyez",["Montant : 100,00 EUR","Taux : 1 EUR = 655,96 XAF","Frais : 2,50 EUR"]),
 ("card","Le bénéficiaire reçoit",["65 595,70 XAF","Mode : Retrait espèces","Agent : à déterminer"]),
 ("field","Message au bénéficiaire","Optionnel"),
 ("btn","Confirmer avec mon PIN","primary"),
], "Validation finale avant émission : récap complet des montants, taux, frais et mode de remise. Confirmation par PIN à 6 chiffres."),

("Enchères agents", "/transfer/auction", "Transfert", [
 ("header","Enchères en cours",True),
 ("text","Les agents de votre zone baissent leurs frais pour remporter votre transfert."),
 ("list",[("Agent Konan — Cocody","Frais : 1,8 % · Arrivée ~12 min","Meilleur"),
          ("Agent Awa — Plateau","Frais : 2,1 % · Arrivée ~18 min",""),
          ("Agent Moussa — Marcory","Frais : 2,4 % · Arrivée ~25 min","")]),
 ("btn","Annuler le transfert","ghost"),
], "Reverse auction : les agents éligibles font des offres de frais décroissantes. Le client voit les meilleures offres en temps réel ; l'offre la plus basse gagne à expiration du délai."),

("Offres en temps réel", "/transfer/live-offers", "Transfert", [
 ("header","Offres en temps réel",True),
 ("text","12 agents consultés — les offres arrivent…"),
 ("list",[("Agent Konan","1,8 % — 12 min","Actif"),
          ("Agent Awa","2,1 % — 18 min","Actif"),
          ("Agent Moussa","2,4 % — 25 min","En attente")]),
], "Flux enchère en direct : chaque offre d'agent s'affiche dès qu'elle arrive, avec frais et temps estimé. Compte à rebours visible."),

("Agent assigné", "/transfer/agent-assigned", "Transfert", [
 ("header","Agent assigné",True),
 ("avatar","Konan Yao","Agent certifié · Cocody"),
 ("pill","En route vers vous"),
 ("map",),
 ("btn","Appeler l'agent","primary"),
 ("btn","Ouvrir le chat","ghost"),
], "Une fois l'enchère gagnée, l'agent gagnant est présenté : identité, localisation sur carte, actions appel/chat."),

("Itinéraire agent", "/transfer/map", "Transfert", [
 ("header","Suivi en direct",True),
 ("map",),
 ("card","Agent Konan",["Distance : 1,2 km","Arrivée estimée : 8 min","Véhicule : moto"]),
 ("btn","Appeler","primary"),
], "Carte interactive avec position temps réel de l'agent et ETA. Le client suit l'arrivée de son agent de retrait."),

("Appel agent", "/transfer/call", "Transfert", [
 ("header","Appel",True),
 ("avatar","Konan Yao","Agent PAYBID"),
 ("text","Appel vocal sécurisé via passerelle — démarre après confirmation PIN."),
 ("btn","Lancer l'appel","primary"),
], "Appel vocal client↔agent relayé par la passerelle Twilio. Le numéro réel de l'agent reste masqué ; journalisé pour litiges."),

("Chat transfert", "/transfer/chat", "Transfert", [
 ("header","Chat — Konan Yao",True),
 ("card","Agent",["Bonjour, j'arrive dans 5 minutes.","Je suis devant la pharmacie."]),
 ("card","Vous",["D'accord, je vous attends."]),
 ("field","Message…",""),
 ("btn","Envoyer","primary"),
], "Messagerie temps réel dans le contexte du transfert : client et agent échangent sans exposer leurs numéros."),

("Détails transfert", "/transfer/details", "Transfert", [
 ("header","Détails",True),
 ("card","Transfert #SB-2026-1042",["Montant : 100 EUR → 65 595 XAF","Bénéficiaire : Mamadou Diallo","Mode : Retrait espèces","Agent : Konan Yao (Cocody)","Statut : En cours"]),
 ("btn","Suivre","primary"),
 ("btn","Ouvrir un litige","ghost"),
], "Fiche complète d'un transfert : montants, taux, bénéficiaire, agent, statut et actions (suivi, reçu, litige)."),

("Succès", "/transfer/success", "Transfert", [
 ("hero","Transfert créé ✓"),
 ("big","65 595 XAF"),
 ("text","Le bénéficiaire peut retirer avec le code ci-dessous."),
 ("qr","Code de retrait"),
 ("card","Code",["482913","Valable 24 h"]),
 ("btn","Partager le code","primary"),
 ("btn","Retour à l'accueil","ghost"),
], "Confirmation de création : montant reçu, QR/code de retrait à communiquer au bénéficiaire, partage facile."),

("Reçu", "/transfer/receipt", "Transfert", [
 ("header","Reçu",True),
 ("card","SENDBID — Reçu",["Réf : SB-2026-1042","Date : 12/11/2026 14:32","Envoyé : 100,00 EUR","Reçu : 65 595,70 XAF","Frais : 2,50 EUR","Agent : Konan Yao"]),
 ("btn","Télécharger le PDF","primary"),
 ("btn","Partager","ghost"),
], "Reçu officiel A5 du transfert : référence, date, montants convertis, frais, agent. Export PDF et partage."),

("Transfert reçu", "/transfer/received", "Transfert", [
 ("header","Transfert reçu",True),
 ("big","+15 000 XAF"),
 ("pill","Crédité sur votre wallet"),
 ("card","De",["Envoyé par : Awa Mbaye","Mode : Mobile Money","Date : aujourd'hui"]),
 ("btn","Retour au wallet","primary"),
], "Confirmation de réception d'un transfert : montant crédité, expéditeur, mode, retour wallet."),

("Chat 3 parties", "/chat/[transferId]", "Transfert", [
 ("header","Conversation",True),
 ("card","Système",["Agent Konan assigné à votre transfert #SB-1042"]),
 ("card","Konan (agent)",["J'arrive, 3 minutes."]),
 ("card","Vous",["Parfait."]),
 ("field","Message…",""),
 ("btn","Envoyer","primary"),
], "Chat tripartite : client, agent et messages système (assignation, validation) dans une même conversation."),

# ---- Wallet ----
("Recharger", "/wallet/recharge", "Wallet", [
 ("header","Ajouter de l'argent",True),
 ("chips",["Carte","Mobile","PayPal"],0),
 ("field","Montant","100"),
 ("list",[("Visa •••• 4242","Expire 12/28","Défaut"),
          ("Mastercard •••• 8877","Expire 03/27","")]),
 ("btn","Recharger par carte","primary"),
 ("text","1 EUR = 655,96 XAF · Vous recevrez ≈ 65 596 XAF"),
], "Recharge du wallet : carte (Stripe 3DS), Mobile Money (si configuré) ou PayPal. Cartes enregistrées réutilisables, montant min/max selon KYC, estimation FX live."),

("Retrait", "/wallet/withdraw", "Wallet", [
 ("header","Retirer",True),
 ("balance","12 450 XOF"),
 ("field","Montant à retirer",""),
 ("chips",["Espèces chez agent","Mobile Money","Virement bancaire"],0),
 ("field","Destinataire","Agent ou compte"),
 ("btn","Confirmer avec PIN","primary"),
], "Retrait de fonds du wallet : espèces chez un agent PAYBID, Mobile Money ou virement bancaire. Frais affichés, confirmation PIN."),

("Virement P2P", "/wallet/p2p", "Wallet", [
 ("header","Envoyer à un proche",True),
 ("field","Destinataire","@SBTag, email ou téléphone"),
 ("btn","Vérifier","ghost"),
 ("card","Destinataire",["Awa Mbaye — @awa.mbaye","Devise : XOF"]),
 ("field","Montant","0,00"),
 ("field","Message","Optionnel"),
 ("btn","Envoyer — gratuit","primary"),
], "Transfert wallet-à-wallet entre clients : recherche par SBTag/email/téléphone, montant, conversion FX live si devises différentes, frais = 0. Confirmation PIN."),

("Demander un paiement", "/wallet/request", "Wallet", [
 ("header","Demander un paiement",True),
 ("field","Montant demandé","0,00"),
 ("field","Message","Pour le loyer de novembre…"),
 ("btn","Générer la demande","primary"),
 ("qr","Lien/QR de demande"),
], "Le client génère une demande de paiement (montant + message) partageable par QR/lien. Le payeur scanne et paie en un geste."),

("Virement bancaire", "/wallet/bank-transfer", "Wallet", [
 ("header","Virement bancaire",True),
 ("field","IBAN / numéro de compte",""),
 ("field","Montant","0,00"),
 ("field","Référence","Optionnel"),
 ("btn","Envoyer","primary"),
], "Sortie de fonds vers un compte bancaire : saisie IBAN, montant, référence. Traitement via le partenaire bancaire, reçu disponible."),

("Scanner QR agent (dépôt)", "/wallet/cashin-agent", "Wallet", [
 ("header","Scanner le QR agent",True),
 ("text","Scannez le QR affiché par l'agent PAYBID pour déposer du liquide sur votre wallet."),
 ("btn","Ouvrir l'appareil photo","primary"),
], "Flux inverse du retrait : le client scanne le QR de dépôt généré par l'agent, confirme le montant, et son wallet est crédité après remise d'espèces."),

("Demande de paiement reçue", "/wallet/pay-request/[id]", "Wallet", [
 ("header","Demande de paiement",True),
 ("avatar","Moussa Diallo","Vous demande 25 000 XOF"),
 ("card","Détail",["Montant : 25 000 XOF","Message : Loyer novembre","Expire : dans 48 h"]),
 ("btn","Payer","primary"),
 ("btn","Refuser","ghost"),
], "Notification d'une demande de paiement reçue : détail du demandeur, montant, message. Le bénéficiaire peut payer ou refuser en un geste."),

("Détail opération", "/wallet/op/[id]", "Wallet", [
 ("header","Opération",True),
 ("card","Recharge carte",["Réf : OP-88412","Date : 10/11/2026","Montant : +20 000 XAF","Moyen : Visa •••• 4242","Statut : Confirmée"]),
 ("btn","Télécharger le reçu","primary"),
], "Fiche détaillée d'une opération wallet : référence, date, montant, moyen de paiement, statut, reçu téléchargeable."),

("Moyens de paiement", "/payment-methods", "Wallet", [
 ("header","Moyens de paiement",True),
 ("list",[("Visa •••• 4242","Expire 12/28 — par défaut","Carte"),
          ("PayPal — moncompte@x.com","Recharge & payout","PayPal"),
          ("Orange Money +225 07…","Mobile Money","MoMo")]),
 ("btn","Ajouter un moyen","primary"),
], "Liste des moyens de paiement enregistrés (cartes, PayPal, comptes Mobile Money) avec gestion : ajout, suppression, méthode par défaut."),

("Ajouter une carte", "/payment-methods/add-card", "Wallet", [
 ("header","Ajouter une carte",True),
 ("field","Numéro de carte","4242 4242 4242 4242"),
 ("field","Titulaire","Nom sur la carte"),
 ("field","Expiration","MM/AA"),
 ("field","CVC","123"),
 ("btn","Enregistrer","primary"),
], "Formulaire d'ajout de carte bancaire : numéro, titulaire, expiration, CVC. Tokenisation Stripe — le numéro ne touche jamais nos serveurs."),

("Plafonds", "/payment-caps", "Wallet", [
 ("header","Plafonds",True),
 ("card","Vos limites actuelles",["Par transaction : 2 000 €","Par jour : 6 000 €","Par 14 jours : 19 000 €","Niveau KYC : 1"]),
 ("btn","Recharger le wallet","primary"),
], "Affichage des plafonds de transfert liés au niveau KYC. Explication de comment débloquer des limites supérieures via KYC tier 2."),

# ---- Bénéficiaires ----
("Bénéficiaires", "/beneficiaries", "Compte", [
 ("header","Bénéficiaires",True),
 ("list",[("Mamadou Diallo","+221 77 000 00 00 — Dakar","›"),
          ("Fatou Ndiaye","Wave · Dakar","›"),
          ("Entreprise SARL Kossi","Compte bancaire — Lomé","›")]),
 ("btn","Ajouter un bénéficiaire","primary"),
], "Carnet d'adresses des destinataires fréquents : nom, contact, mode de remise préféré. Réutilisable dans l'assistant d'envoi."),

("Nouveau bénéficiaire", "/beneficiaries/add", "Compte", [
 ("header","Nouveau bénéficiaire",True),
 ("field","Nom complet",""),
 ("field","Téléphone","+XXX"),
 ("chips",["Espèces","Mobile Money","Banque"],0),
 ("field","Pays",""),
 ("btn","Enregistrer","primary"),
], "Création d'un bénéficiaire : identité, téléphone, mode de remise préféré, pays. Permet les envois rapides récurrents."),

("Fiche bénéficiaire", "/beneficiaries/[id]", "Compte", [
 ("header","Mamadou Diallo",True),
 ("card","Coordonnées",["Téléphone : +221 77 000 00 00","Pays : Sénégal","Mode : Mobile Money","Dernier envoi : 05/11/2026"]),
 ("list",[("Envoyer","Nouveau transfert","›"),
          ("Modifier","Coordonnées","›"),
          ("Supprimer","Retirer du carnet","›")]),
], "Détail d'un bénéficiaire : coordonnées, historique d'envois, actions (envoyer, modifier, supprimer)."),

# ---- KYC ----
("KYC — Aperçu", "/kyc", "Compte", [
 ("header","Vérification KYC",True),
 ("steps",["Tier 0 — Email + téléphone","Tier 1 — CNI filmée","Tier 2 — Domicile + fonds"]),
 ("pill","Niveau actuel : 1"),
 ("card","Débloquer",["Tier 1 : 2 200 €/tx","Tier 2 : jusqu'à ~43 000 €/tx"]),
 ("btn","Lancer la vérification vidéo","primary"),
], "Hub KYC : paliers, plafonds associés, statut de chaque tier et entrée vers la vérification vidéo Didit."),

("KYC Tier 1", "/kyc/tier1", "Compte", [
 ("header","KYC Tier 1",True),
 ("text","Photographiez votre pièce d'identité et filmez votre visage (selfie + clignement). Durée : ~3 minutes."),
 ("btn","Démarrer la session Didit","primary"),
 ("card","Pièces acceptées",["CNI","Passeport","Permis de conduire"]),
], "Lancement de la vérification d'identité tier 1 via Didit : session vidéo guidée (document + selfie + vivacité). Résultat reçu par webhook."),

("KYC Tier 2", "/kyc/tier2", "Compte", [
 ("header","KYC Tier 2",True),
 ("text","Niveau avancé : justificatif de domicile + déclaration d'origine des fonds. Revue manuelle sous 48 h."),
 ("field","Justificatif de domicile","Facture < 3 mois"),
 ("field","Origine des fonds","Salaire, commerce…"),
 ("btn","Soumettre le dossier","primary"),
], "Dossier KYC avancé : upload justificatif de domicile + déclaration d'origine des fonds. Validation par la conformité."),

("KYC Entreprise", "/kyc/corporate", "Compte", [
 ("header","KYC Entreprise",True),
 ("text","Vérification KYB pour les comptes professionnels : registre de commerce, statuts, bénéficiaires effectifs."),
 ("field","Raison sociale",""),
 ("field","N° registre",""),
 ("btn","Soumettre le dossier","primary"),
], "Parcours KYB (Know Your Business) pour les comptes entreprise : documents légaux et structure de l'actionnariat."),

# ---- Divers compte ----
("Notifications", "/notifications", "Compte", [
 ("header","Notifications",True),
 ("list",[("Transfert SB-1042 confirmé","Agent Konan assigné — il arrive","09:12"),
          ("Recharge réussie","+20 000 XAF sur votre wallet","Hier"),
          ("Demande de paiement","Moussa vous demande 25 000 XAF","Hier"),
          ("KYC validé","Votre tier 1 est actif","12/10")]),
 ("btn","Tout marquer lu","ghost"),
], "Centre de notifications : alertes transactionnelles (transferts, recharges, demandes, KYC), push mobile en parallèle."),

("Réglage notifications", "/notifications-settings", "Compte", [
 ("header","Réglage des notifications",True),
 ("switch","Push — transferts",True),
 ("switch","Push — wallet",True),
 ("switch","Push — marketing",False),
 ("switch","Email — reçus",True),
 ("switch","SMS — codes OTP",True),
], "Préférences de notification par canal (push/email/SMS) et par type d'événement."),

("Mes litiges", "/disputes", "Compte", [
 ("header","Mes litiges",True),
 ("list",[("Litige #L-221 — Transfert SB-998","En cours — agent ne s'est pas présenté","En cours"),
          ("Litige #L-198 — Retrait non effectué","Résolu — remboursement","Résolu")]),
 ("btn","Ouvrir un litige","primary"),
], "Suivi des réclamations : liste des litiges avec statut (en cours, escaladé, résolu) et accès au détail."),

("Ouvrir un litige", "/disputes/new", "Compte", [
 ("header","Ouvrir un litige",True),
 ("field","Transfert concerné","SB-2026-1042"),
 ("chips",["Agent absent","Remise incorrecte","Fonds non reçus","Autre"],0),
 ("field","Description","Décrivez le problème…"),
 ("btn","Soumettre","primary"),
], "Déclaration de litige : transfert concerné, motif, description. Ticket créé dans la file SAV avec escalade possible."),

("Documents légaux", "/documents", "Compte", [
 ("header","Documents légaux",True),
 ("list",[("CGU","Conditions générales d'utilisation","PDF"),
          ("Politique de confidentialité","RGPD","PDF"),
          ("Mentions légales","Agréments, entité","PDF"),
          ("Tarifs","Grille des frais","PDF")]),
], "Documents contractuels et légaux de la plateforme, consultables et téléchargeables."),

("Limites", "/limits", "Compte", [
 ("header","Limites",True),
 ("card","Plafonds par tier",["Tier 0 : 150 € cumulés","Tier 1 : 2 200 €/tx · 6 000 €/j","Tier 2 : ~43 000 €/tx (revue)"]),
 ("btn","Faire vérifier mon identité","primary"),
], "Page pédagogique des plafonds : montants max par palier KYC, consommé vs disponible, incitation à monter de tier."),

("Fidélité", "/loyalty", "Compte", [
 ("header","Fidélité",True),
 ("stat","Points","1 240"),
 ("card","Avantages",["Niveau Or — −10 % frais agent","Prochain palier : 2 000 pts","Gain : 1 pt / 100 XOF envoyés"]),
], "Programme de fidélité : points accumulés par transaction, paliers de récompenses, avantages tarifaires."),

("Mes informations", "/personal-info", "Compte", [
 ("header","Mes informations",True),
 ("field","Nom complet","Awa Mbaye"),
 ("field","Email","awa@mail.com"),
 ("field","Téléphone","+225 07 00 00 00"),
 ("field","Date de naissance","12/03/1995"),
 ("field","Adresse","Abidjan, Cocody"),
 ("btn","Enregistrer","primary"),
], "Fiche identité du client : coordonnées modifiables, certaines données verrouillées après vérification KYC."),

("Préférences", "/preferences", "Compte", [
 ("header","Préférences",True),
 ("field","Langue","Français"),
 ("field","Devise préférée","XOF"),
 ("switch","Mode sombre",False),
 ("switch","Confirmer par biométrie",True),
], "Préférences générales : langue, devise, thème, authentification biométrique."),

("Mon compte", "/profile-account", "Compte", [
 ("header","Mon compte",True),
 ("list",[("Modifier mes infos","Identité, contact","›"),
          ("Changer email/tél","Vérification requise","›"),
          ("Type de compte","Particulier / Entreprise","›"),
          ("Supprimer le compte","Export RGPD puis suppression","›")]),
], "Gestion du compte : modification des informations, changement de coordonnées vérifiées, type de compte, suppression RGPD."),

("Aide", "/profile-help", "Compte", [
 ("header","Aide",True),
 ("list",[("Comment envoyer de l'argent ?","Guide pas à pas","›"),
          ("Retirer chez un agent","QR, codes, délais","›"),
          ("Comprendre les frais","Barème transparent","›"),
          ("KYC — questions fréquentes","Paliers et documents","›"),
          ("Contacter le support","Chat, email, téléphone","›")]),
], "Centre d'aide unique SendBid : FAQ thématiques et accès au support. Page unique par univers (spécification D3-09)."),

("Fidélité (profil)", "/profile-loyalty", "Compte", [
 ("header","Récompenses",True),
 ("stat","Points","1 240"),
 ("list",[("Parrainage","3 filleuls — 15 000 pts gagnés","›"),
          ("Historique","Points par opération","›")]),
], "Entrée profil vers le programme de fidélité et le parrainage."),

("RGPD", "/profile-rgpd", "Compte", [
 ("header","RGPD & données",True),
 ("list",[("Exporter mes données","Archive JSON de mon compte","›"),
          ("Mes consentements","Finalités et dates","›"),
          ("Supprimer mon compte","Irréversible après 30 j","›")]),
], "Exercice des droits RGPD : export des données personnelles, consultation des consentements, demande de suppression."),

("Paramètres (profil)", "/profile-settings", "Compte", [
 ("header","Paramètres",True),
 ("list",[("Notifications","Canaux et types","›"),
          ("Sécurité","PIN, MDP, sessions","›"),
          ("Apparence","Thème clair/sombre","›"),
          ("Langue","Français, English…","›"),
          ("Documents légaux","CGU, confidentialité","›")]),
], "Hub des réglages accessible depuis le profil : notifications, sécurité, apparence, langue, documents."),

("Scanner QR", "/qrscan", "Compte", [
 ("header","Scanner",True),
 ("text","Pointez la caméra vers un QR SENDBID : paiement, dépôt agent, demande de paiement ou contact."),
 ("btn","Autoriser la caméra","primary"),
 ("list",[("QR agent PAYBID","Déposer du liquide","Dépôt"),
          ("QR de paiement","Payer une demande","Paiement"),
          ("QR contact","Ajouter un proche","Contact")]),
], "Scanner universel : reconnaît le type de QR (dépôt agent, demande de paiement, contact SBTag) et aiguille vers le bon flux."),

("Évaluations", "/ratings", "Compte", [
 ("header","Évaluations",True),
 ("list",[("Konan Yao — Transfert SB-1042","★★★★★ — Ponctuel, professionnel","12/11"),
          ("Awa — Retrait mobile","★★★★☆ — Bon contact","05/11")]),
 ("text","Notez vos agents après chaque opération — alimente la qualité du réseau."),
], "Historique et dépôt d'avis sur les agents après chaque transfert. Les notes conditionnent la visibilité des agents dans les enchères."),

("Mes reçus", "/receipts", "Compte", [
 ("header","Mes reçus",True),
 ("list",[("SB-2026-1042","100 EUR → 65 595 XAF — 12/11","PDF"),
          ("SB-2026-0988","50 EUR → 32 797 XAF — 08/11","PDF"),
          ("P2P @awa.mbaye","−5 000 XOF — 02/11","PDF")]),
], "Registre de tous les reçus : transferts, retraits, P2P, recharges. Recherche et téléchargement PDF."),

("Parrainage", "/referral", "Compte", [
 ("header","Parrainage",True),
 ("stat","Filleuls","3"),
 ("stat","Points gagnés","15 000"),
 ("qr","Votre lien/QR de parrainage"),
 ("btn","Partager","primary"),
], "Programme de parrainage : lien/QR personnel, compteur de filleuls, récompenses en points ou frais offerts."),

("SBTag", "/sbtag", "Compte", [
 ("header","Mon SBTag",True),
 ("big","@awa.mbaye"),
 ("qr","QR SBTag"),
 ("text","Partagez votre tag : vos proches peuvent vous envoyer de l'argent sans IBAN ni numéro."),
 ("btn","Partager","primary"),
], "Identité de paiement publique du client : SBTag unique + QR. Scan ou saisie = virement P2P immédiat."),

("Transferts planifiés", "/scheduled-transfers", "Compte", [
 ("header","Transferts planifiés",True),
 ("list",[("Loyer — Mamadou","25 000 XAF le 1er de chaque mois","Actif"),
          ("Facture EDF","30 000 XAF le 15","En pause")]),
 ("btn","Planifier un transfert","primary"),
], "Virements récurrents : montant, bénéficiaire, fréquence. Exécution automatique avec notification."),

("Sécurité", "/security", "Compte", [
 ("header","Sécurité",True),
 ("list",[("Code PIN","Modifier","›"),
          ("Mot de passe","Modifier","›"),
          ("Biométrie","Empreinte / Face ID","›"),
          ("Sessions actives","Appareils connectés","›"),
          ("Authentification 2FA","SMS / app","›")]),
], "Centre de sécurité : PIN, mot de passe, biométrie, gestion des sessions/appareils, 2FA."),

("Sessions actives", "/sessions", "Compte", [
 ("header","Sessions actives",True),
 ("list",[("iPhone 15 — Abidjan","Actuelle · il y a 2 min","›"),
          ("Samsung A54 — Paris","Active · il y a 3 h","Révoquer"),
          ("Chrome — Laptop","Active · hier","Révoquer")]),
 ("btn","Déconnecter tous les autres","danger"),
], "Gestion des appareils connectés : liste des sessions avec localisation approximative, révocation immédiate unitaire ou globale."),

("Paramètres généraux", "/settings", "Compte", [
 ("header","Paramètres",True),
 ("list",[("Profil","Infos & KYC","›"),
          ("Paiements","Moyens & plafonds","›"),
          ("Notifications","Canaux","›"),
          ("Langue & apparence","Français, thème","›"),
          ("Confidentialité","RGPD","›")]),
], "Réglages regroupés par domaine — hub de navigation secondaire."),

("Support", "/support", "Compte", [
 ("header","Support",True),
 ("list",[("Chat en direct","Agent disponible","›"),
          ("Envoyer un message","Réponse sous 24 h","›"),
          ("Appeler","Support téléphonique","›"),
          ("Réclamations","Suivre un litige","›")]),
], "Canaux de contact support : chat live, ticket, téléphone, suivi des réclamations."),

("Chat support", "/support-chat", "Compte", [
 ("header","Support SENDBID",True),
 ("card","Agent support",["Bonjour, comment puis-je vous aider ?"]),
 ("card","Vous",["Je n'ai pas reçu mon transfert."]),
 ("field","Message…",""),
 ("btn","Envoyer","primary"),
], "Messagerie avec le support client : conversation historisée, transfert vers un agent humain si besoin."),

("Contact", "/contact", "Compte", [
 ("header","Contact",True),
 ("list",[("Email","support@sendbid.app","›"),
          ("Téléphone","+225 …","›"),
          ("Horaires","Lun–Sam 8h–20h","›")]),
], "Coordonnées officielles du support SENDBID."),

("Contacts", "/contacts", "Compte", [
 ("header","Contacts",True),
 ("list",[("Awa Mbaye","@awa.mbaye","›"),
          ("Moussa Diallo","+221 77…","›")]),
 ("btn","Scanner un contact","primary"),
], "Répertoire des contacts de transfert : SBTag, téléphone, derniers échanges. Base du P2P et de la messagerie."),

("Scanner contact", "/contact-scan", "Compte", [
 ("header","Scanner contact",True),
 ("text","Scannez le QR SBTag d'un proche pour l'ajouter à vos contacts."),
 ("btn","Ouvrir l'appareil photo","primary"),
], "Ajout rapide d'un contact en scannant son QR SBTag — alimente le répertoire et le P2P."),

("Statuts transferts", "/transfer-statuses", "Compte", [
 ("header","Statuts",True),
 ("table",["Statut","Signification"],[
   ["Créé","Transfert enregistré"],
   ["Confié","Fonds réservés"],
   ["Agent assigné","Agent en route"],
   ["Retrait effectué","Bénéficiaire payé"],
   ["Fonds retirés","Clôturé"]]),
], "Glossaire des statuts de transfert du suivi — compréhensible client."),

("Vérifier un transfert", "/verify-transfer", "Compte", [
 ("header","Vérifier un transfert",True),
 ("field","Code / référence","SB-2026-1042"),
 ("btn","Vérifier","primary"),
], "Vérification publique d'un transfert par code de référence — utile pour un bénéficiaire sans compte ou un tiers."),

("Retrait public (QR)", "/pickup", "Public", [
 ("header","Retrait",True),
 ("qr","QR de retrait"),
 ("text","Présentez ce QR à l'agent pour retirer vos fonds. Valable 24 h."),
], "Page publique de retrait : le bénéficiaire sans compte affiche/scanne son QR pour encaisser auprès d'un agent PAYBID."),

("Mes opérations", "/operations", "Compte", [
 ("header","Mes opérations",True),
 ("list",[("SB-2026-1042","Transfert — en cours","En cours"),
          ("OP-88412","Recharge carte — confirmée","✓"),
          ("P2P @awa","Virement — effectué","✓")]),
], "Vue consolidée de toutes les opérations (transferts + wallet) avec filtres par statut."),

("Vitrine", "/landing", "Public", [
 ("hero","SENDBID"),
 ("text","Le transfert d'argent qui rapproche les cœurs."),
 ("btn","Télécharger l'app","primary"),
], "Page de présentation in-app (version légère de la landing web) avec téléchargement direct de l'APK/PWA."),
]

# ==========================================================================
#  ÉCRANS PAYBID (spécifiques agent)
# ==========================================================================
PAYBID = [
("Connexion agent", "/paybid/login", "Auth", [
 ("header","PAYBID — Connexion",True),
 ("text","Espace agents : agence, guichet, agent mobile, super-agent."),
 ("field","Identifiant","email ou matricule"),
 ("field","Mot de passe","••••••"),
 ("btn","Se connecter","primary"),
 ("btn","Devenir agent","ghost"),
 ("btn","Mot de passe oublié","ghost"),
], "Portail de connexion de l'univers agent. Identifiants propres au réseau PAYBID — un client SENDBID ne peut pas y entrer."),

("Inscription agent", "/paybid/signup", "Auth", [
 ("header","Devenir agent",True),
 ("steps",["Candidature","Pièces KYC/KYB","Validation Conformité","Activation"]),
 ("field","Nom complet",""),
 ("field","Téléphone",""),
 ("field","Ville / zone",""),
 ("chips",["Guichet d'agence","Agent mobile","Agent commerce"],0),
 ("btn","Soumettre la candidature","primary"),
], "Onboarding agent (D3-21) : type d'activité, coordonnées, dépôt des pièces. Validation par la conformité avant activation."),

("Tableau de bord agent", "/paybid/(tabs)", "Tabs", [
 ("hero","Bonjour Konan 👋"),
 ("stat","Enchères actives","3"),
 ("stat","Gain du jour","12 500 XAF"),
 ("stat","Float caisse","85 000 XAF"),
 ("list",[("Nouvelle enchère — Abidjan","100 EUR → XAF · 12 agents","Voir"),
          ("Retrait à effectuer","Client à Cocody — 15 min","Voir"),
          ("Réapprovisionnement","Float < seuil agence","Demander")]),
 ("tabs",),
], "Accueil agent : enchères ouvertes, opérations du jour, niveau de float, actions urgentes (retraits, réappro)."),

("Enchères (agent)", "/paybid/(tabs)/auctions", "Tabs", [
 ("header","Enchères",True),
 ("chips",["Ouvertes","Mes offres","Gagnées","Perdues"],0),
 ("list",[("#A-229 — Abidjan","100 EUR · 8 offres · expire 14:32","Enchérir"),
          ("#A-230 — Yopougon","250 EUR · 5 offres · expire 15:10","Enchérir"),
          ("#A-231 — Marcory","75 EUR · 3 offres · expire 16:00","Enchérir")]),
 ("btn","Faire une offre","primary"),
 ("tabs",),
], "File des enchères du réseau : chaque transfert à pourvoir affiche montant, zone, nombre d'offres, compte à rebours. L'agent fait une offre de frais."),

("Transferts (agent)", "/paybid/(tabs)/transfers", "Tabs", [
 ("header","Mes transferts",True),
 ("chips",["En cours","À retirer","Terminés"],0),
 ("list",[("SB-2026-1042","Retrait — Cocody · 65 595 XAF","À faire"),
          ("SB-2026-1038","Mobile Money — validé","Fait"),
          ("SB-2026-1030","Bancaire — en attente","Suivre")]),
 ("tabs",),
], "Opérations de l'agent : retraits à effectuer, dépôts à finaliser, transferts en cours de son ressort."),

("Gains (agent)", "/paybid/(tabs)/earnings", "Tabs", [
 ("header","Gains",True),
 ("stat","Aujourd'hui","12 500 XAF"),
 ("stat","Ce mois","284 000 XAF"),
 ("stat","Commissions réseau","18 400 XAF"),
 ("table",["Date","Opération","Gain"],[
   ["16/11","Retrait SB-1042","3 200 XAF"],
   ["16/11","Dépôt client QR","1 800 XAF"],
   ["15/11","Transfert mobile","2 400 XAF"]]),
 ("tabs",),
], "Journal des gains : commissions par opération, totaux jour/mois, répartition agent/réseau."),

("Wallet agent", "/paybid/(tabs)/wallet", "Tabs", [
 ("header","Caisse agent",True),
 ("balance","85 000 XAF"),
 ("pill","Float — seuil OK"),
 ("btn","Réapprovisionner","primary"),
 ("btn","Déclarer un mouvement","ghost"),
 ("list",[("Dépôt client SB-1044","+15 000 XAF","✓"),
          ("Remise agence","−20 000 XAF","✓")]),
 ("tabs",),
], "Caisse de l'agent : float disponible, seuils d'alerte, mouvements (dépôts clients, remises agence), demande de réapprovisionnement."),

("Compte agent", "/paybid/(tabs)/account", "Tabs", [
 ("header","Mon compte",True),
 ("avatar","Konan Yao","Agent mobile · Cocody"),
 ("list",[("Statut","Certifié — actif","✓"),
          ("Zone","Cocody, Marcory, Plateau","›"),
          ("Documents","KYC/KYB à jour","›"),
          ("Disponibilité","Actuellement disponible","Toggle")]),
 ("tabs",),
], "Identité et statut de l'agent : certification, zone de couverture, documents, interrupteur de disponibilité pour les enchères."),

("Profil agent", "/paybid/(tabs)/profile", "Tabs", [
 ("header","Profil",True),
 ("avatar","Konan Yao","@konan.agent"),
 ("list",[("Mes opérations","Historique","›"),
          ("Mes gains","Commissions","›"),
          ("Notifications","Réglages","›"),
          ("Aide PayBid","Guide agent","›"),
          ("Déconnexion","","›")]),
 ("tabs",),
], "Profil de l'agent : accès aux opérations, gains, réglages et aide spécifique au réseau."),

("Scanner QR client", "/paybid/scan", "Opérations", [
 ("header","Scanner client",True),
 ("text","Scannez le QR de dépôt ou de retrait présenté par le client."),
 ("btn","Ouvrir l'appareil camera","primary"),
 ("list",[("QR dépôt","Client → votre caisse","Dépôt"),
          ("QR retrait","Client encaisse chez vous","Retrait")]),
], "Point d'entrée de l'agent : scan du QR client pour initier un dépôt (cashin) ou un retrait (cashout) — contrat QR v1 (qr_scanned → client_confirmed → agent_finalized)."),

("Dépôt client (cashin)", "/paybid/agency/cashin", "Opérations", [
 ("header","Créditer un compte client",True),
 ("text","Le client a scanné votre QR — vérifiez le montant des espèces reçues."),
 ("card","Opération",["Client : Awa Mbaye","Montant : 15 000 XAF","QR valide encore : 4 min"]),
 ("btn","Espèces reçues — valider","primary"),
 ("btn","Annuler l'opération","ghost"),
], "Finalisation d'un dépôt : l'agent compte les espèces, valide, et le wallet central agence est débité (float) puis le wallet client crédité — double écriture atomique."),

("Retrait client (cashout)", "/paybid/agency/cashout", "Opérations", [
 ("header","Remise de fonds",True),
 ("text","Remettez les espèces au client et confirmez — votre float est crédité."),
 ("card","Opération",["Client : Mamadou D.","Montant : 65 595 XAF","Code retrait vérifié ✓"]),
 ("btn","Espèces remises — confirmer","primary"),
], "Remise d'espèces au client : vérification du code de retrait, comptage, confirmation → le float agent est recrédité."),

("Gestion des espèces", "/paybid/cash", "Opérations", [
 ("header","Gestion des espèces",True),
 ("stat","Caisse physique","85 000 XAF"),
 ("stat","Float digital","85 000 XAF"),
 ("list",[("Entrées du jour","+45 000 XAF espèces","›"),
          ("Sorties du jour","−30 000 XAF remises","›"),
          ("Écart de caisse","0 XAF","✓")]),
 ("btn","Rapprocher la caisse","primary"),
], "Suivi de la caisse physique vs float digital : entrées/sorties, écarts, rapprochement de fin de journée."),

("Recharge cash", "/paybid/cash-recharge", "Opérations", [
 ("header","Réapprovisionnement",True),
 ("text","Demandez un complément de float à votre agence — traitement selon votre rôle."),
 ("field","Montant demandé","0"),
 ("chips",["Espèces → float","Float → espèces"],0),
 ("btn","Envoyer la demande","primary"),
], "Demande de réapprovisionnement de float : l'agent saisit le montant et le sens (espèces reçues contre crédit digital ou inverse)."),

("Caisse (cashbox)", "/paybid/cashbox/[id]", "Opérations", [
 ("header","Caisse #C-12",True),
 ("balance","85 000 XAF"),
 ("table",["Heure","Opération","Montant"],[
   ["14:32","Dépôt client","+15 000"],
   ["14:10","Retrait client","−20 000"],
   ["13:55","Réappro agence","+10 000"]]),
 ("btn","Clôturer la caisse","primary"),
], "Journal détaillé d'une caisse : toutes les opérations de la session avec horodatage, clôture et rapport."),

("Float", "/paybid/float", "Opérations", [
 ("header","Mon float",True),
 ("balance","85 000 XAF"),
 ("card","Seuils",["Alerte : < 20 000 XAF","Critique : < 5 000 XAF","Réappro auto agence : activé"]),
 ("btn","Demander un réappro","primary"),
], "Pilotage du float de l'agent : solde disponible, seuils d'alerte, demande de réapprovisionnement vers l'agence."),

("Demande de prêt", "/paybid/loan-request", "Opérations", [
 ("header","Demande de prêt",True),
 ("text","Avance de trésorerie sur votre float — accordée par le responsable d'agence."),
 ("field","Montant","0"),
 ("field","Motif",""),
 ("btn","Soumettre","primary"),
], "Demande d'avance de trésorerie : montant + motif, validation par le responsable agence avec échéancier."),

("Mouvements", "/paybid/movements", "Opérations", [
 ("header","Mouvements",True),
 ("chips",["Tous","Entrées","Sorties"],0),
 ("list",[("Dépôt client Awa","+15 000 XAF · 14:32","Entrée"),
          ("Remise agence","−20 000 XAF · 13:00","Sortie"),
          ("Commission retrait","+3 200 XAF · 12:45","Gain")]),
], "Flux complet des mouvements de caisse : entrées, sorties, commissions — filtrable et exportable."),

("Opérations agence", "/paybid/agency-ops", "Agence", [
 ("header","Opérations agence",True),
 ("stat","Agents actifs","12"),
 ("stat","Volume jour","1 240 000 XAF"),
 ("list",[("Guichets","3 points de vente","›"),
          ("Float central","450 000 XAF","›"),
          ("Agents du jour","12 connectés","›"),
          ("Litiges escaladés","1 en attente","›")]),
], "Vue consolidée du responsable d'agence : agents, guichets, float central, volumes et escalades."),

("Guichets", "/paybid/agency/guichets", "Agence", [
 ("header","Guichets",True),
 ("list",[("Guichet Central — Marché","Agent : Konan · Float 85k","Actif"),
          ("Guichet Nord — Gare","Agent : Awa · Float 40k","Actif"),
          ("Kiosque Mobile — Zone 4","Agent : Moussa · Float 22k","Alerte")]),
 ("btn","Ouvrir un guichet","primary"),
], "Gestion des points de vente de l'agence : agents affectés, float par guichet, statut, création de nouveau guichet."),

("Détail transfert agent", "/paybid/transfer/[id]", "Opérations", [
 ("header","Transfert SB-1042",True),
 ("card","Détail",["Client : Awa Mbaye","Montant : 65 595 XAF","Mode : Retrait espèces","Statut : Agent assigné","Code : 482913"]),
 ("btn","Naviguer vers le client","primary"),
 ("btn","Appeler le client","ghost"),
], "Fiche agent d'un transfert : coordonnées client, code de retrait, statut du contrat QR, navigation et appel."),
]

# ==========================================================================
#  ÉCRANS PARTAGÉS (accessibles dans les deux apps)
# ==========================================================================
SHARED = [
("Changer PIN", "/change-pin", "Sécurité", [
 ("header","Changer le code PIN",True),
 ("field","PIN actuel","••••••"),
 ("field","Nouveau PIN","••••••"),
 ("field","Confirmer","••••••"),
 ("btn","Valider","primary"),
], "Modification du code PIN : vérification de l'ancien, saisie du nouveau deux fois, confirmation biométrie possible."),

("Changer MDP", "/change-password", "Sécurité", [
 ("header","Changer le mot de passe",True),
 ("field","Mot de passe actuel","••••••"),
 ("field","Nouveau mot de passe","••••••"),
 ("btn","Valider","primary"),
], "Changement de mot de passe avec vérification de l'ancien — invalide les autres sessions."),
]


def auto_scenario(name, blocks):
    """Scénario générique dérivé des blocs : ouvre l'écran, agit, valide."""
    actions = [b[1] for b in blocks if b[0] == "btn" and b[2] == "primary"]
    act = actions[0] if actions else "valide l'opération"
    return (f"L'utilisateur ouvre « {name} » depuis la navigation de l'app, "
            f"prend connaissance des informations affichées puis lance « {act} ». "
            f"Le système vérifie les données (solde, KYC, PIN) : en cas de blocage, "
            f"un message explicite indique la marche à suivre ; en cas de succès, "
            f"une confirmation est affichée et l'utilisateur est redirigé vers l'écran suivant.")


def build(title, subtitle, screens, out):
    body = []
    num = 0
    for s in screens:
        num += 1
        name, route, group, blocks = s[0], s[1], s[2], s[3]
        desc = s[4] if len(s) > 4 else ""
        scen = s[5] if len(s) > 5 else auto_scenario(name, blocks)
        tab = any(b[0] == "tabs" for b in blocks)
        body.append(screen_card(num, f"{name} — {group}", route, blocks, desc, scen, tab))
    html_doc = PAGE.format(title=title, sub=subtitle, css=CSS,
                           n=len(screens), body="\n".join(body))
    with open(out, "w", encoding="utf-8") as f:
        f.write(html_doc)
    print("OK", out, len(screens), "écrans")


if __name__ == "__main__":
    build("SENDBID — Wireframes complet des écrans",
          "Univers client : app mobile Expo Router. Gauche = maquette filaire de l'écran réel, droite = description + scénario utilisateur.",
          SENDBID + SHARED, r"C:\Users\Utilisateur\Desktop\sendbid-v02\docs\wireframes\SENDBID_WIREFRAMES.html")
    build("PAYBID — Wireframes complet des écrans",
          "Univers agent : app mobile Expo Router (variante paybid). Gauche = maquette filaire, droite = description + scénario utilisateur.",
          PAYBID + SHARED, r"C:\Users\Utilisateur\Desktop\sendbid-v02\docs\wireframes\PAYBID_WIREFRAMES.html")
