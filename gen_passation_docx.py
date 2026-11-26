# -*- coding: utf-8 -*-
"""Génère le document Word de passation SendBid — modifications depuis
lundi 24/11 + correspondance des maquettes, du lancement à la fin de l'app."""
from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

NAVY = RGBColor(0x0B, 0x25, 0x45)
GREEN = RGBColor(0x0E, 0x9F, 0x6E)
GRAY = RGBColor(0x64, 0x74, 0x8B)

doc = Document()
for sec in doc.sections:
    sec.left_margin = sec.right_margin = Cm(2.2)
    sec.top_margin = sec.bottom_margin = Cm(2)

st = doc.styles["Normal"]
st.font.name = "Calibri"
st.font.size = Pt(10.5)


def h(text, level=1, color=NAVY, space_before=14):
    p = doc.add_heading(text, level=level)
    for r in p.runs:
        r.font.color.rgb = color
    p.paragraph_format.space_before = Pt(space_before)
    return p


def para(text, bold=False, italic=False, size=10.5, color=None, space_after=6):
    p = doc.add_paragraph()
    r = p.add_run(text)
    r.bold = bold
    r.italic = italic
    r.font.size = Pt(size)
    if color:
        r.font.color.rgb = color
    p.paragraph_format.space_after = Pt(space_after)
    return p


def bullets(items):
    for i in items:
        doc.add_paragraph(i, style="List Bullet")


def table(headers, rows, widths=None):
    t = doc.add_table(rows=1, cols=len(headers))
    t.style = "Light Grid Accent 1"
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, htxt in enumerate(headers):
        cell = t.rows[0].cells[i]
        cell.text = ""
        r = cell.paragraphs[0].add_run(htxt)
        r.bold = True
        r.font.size = Pt(9.5)
    for row in rows:
        cells = t.add_row().cells
        for i, val in enumerate(row):
            cells[i].text = ""
            r = cells[i].paragraphs[0].add_run(str(val))
            r.font.size = Pt(9.5)
    if widths:
        for i, w in enumerate(widths):
            for row in t.rows:
                row.cells[i].width = Cm(w)
    doc.add_paragraph().paragraph_format.space_after = Pt(2)
    return t


# ─────────────── PAGE DE GARDE ───────────────
p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("\n\nSENDBID / PAYBID\n")
r.font.size = Pt(30)
r.bold = True
r.font.color.rgb = NAVY
p2 = doc.add_paragraph()
p2.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p2.add_run("Document de passation — Modifications & Maquettes\n")
r.font.size = Pt(17)
r.font.color.rgb = GREEN

doc.add_paragraph()
info = [
    ("Projet", "SendBid v03 — monorepo Expo + FastAPI + MongoDB"),
    ("Dépôt GitHub", "https://github.com/WIB-New/sendbid-v03.git  (branche main)"),
    ("Période couverte", "Du lundi 24/11/2026 au jeudi 26/11/2026 — 38 commits"),
    ("API production", "https://sendbid.51-195-109-156.sslip.io"),
    ("Contenu", "Toutes les modifications appliquées, page par page (du lancement à la fin de l'app), + correspondance des maquettes reçues le 26/11"),
    ("Auteur", "Franck Tchouta — généré avec Devin"),
]
table(["Champ", "Valeur"], info, widths=[4.5, 11.5])

doc.add_page_break()

# ─────────────── 1. ENVIRONNEMENT ───────────────
h("1. Environnement de travail", 1)
para("Comment lancer l'application en test :", bold=True)
bullets([
    "cd frontend && EXPO_PUBLIC_BACKEND_URL=\"\" npx expo export -p web   (rebuild du bundle web — obligatoire après chaque modification)",
    "node scripts/dev-lan.js   (sert le bundle sur http://<IP-LAN>:8081 et proxifie /api vers la production)",
    "Ouvrir http://<IP-LAN>:8081 — un simple F5 suffit (le service worker ne met plus rien en cache)",
    "Vérification backend : GET /api/health → {\"status\":\"ok\",\"mongo\":\"up\"}",
])
para("Qualité : TypeScript 0 erreur (npx tsc --noEmit). Tous les commits sont sur main.", italic=True)

# ─────────────── 2. PARCOURS ───────────────
h("2. L'application, page par page — du lancement à la fin", 1)
para("Légende :  ✅ appliqué   🔲 à appliquer   ⚠️ décision requise", italic=True)

h("2.1 Parcours d'entrée (lancement → authentification)", 2)
table(
    ["Page (route)", "Rôle", "Modifications"],
    [
        ["/ → app/index.tsx", "Splash / routage initial", "✅ Redirige selon session : welcome / language-select / (tabs)"],
        ["/language-select", "Choix de langue (7 langues)", "✅ NOUVEAU écran — affiché quand la langue détectée n'est pas supportée"],
        ["/welcome /landing /onboarding", "Pages publiques", "Inchangé — 🔲 harmoniser avec la charte navy/teal"],
        ["/signup", "Inscription", "✅ Flow OTP 2 étapes : email puis téléphone, choix du canal. OTP en parallèle (~22s → ~13s)"],
        ["/login", "Connexion", "Inchangé"],
        ["/verify-otp", "Vérif. email ET téléphone (même écran)", "✅ Maquette conforme : icône cercle navy, titre adapté au canal. Bouton « Modifier » → fallback /signup"],
        ["/create-pin", "Création + confirmation du PIN", "✅ Maquette conforme : pavé numérique + ronds"],
        ["/forgot /reset-password", "Récupération", "Inchangé"],
        ["Emails transactionnels", "Envoi des mails (OTP, reçus…)", "✅ MailHub (mail.aiforge.world) = transport unique — SendGrid et SMTP supprimés"],
    ],
    widths=[4.2, 4.8, 7.0],
)

h("2.2 Onglet Accueil — app/(tabs)/index.tsx", 2)
bullets([
    "✅ Header navy : avatar initiales, « Bonjour, » + prénom sur 2 lignes, icônes QR + cloche (badge non-lus) dans des ronds blancs bordés, logo SendBid carré teal à droite",
    "✅ Chip « Choisir bénéficiaire » → modale de recherche + « + Ajouter un bénéficiaire »",
    "✅ RÈGLE MÉTIER : 1 bénéficiaire = 1 pays — le pays se remplit tout seul (lecture seule + ✕) ; sélecteur de pays supprimé de la carte",
    "✅ CTA « Envoyer de l'argent » : pilule verte #0E9F6E, flèche → à droite",
    "✅ « Mes transferts » : cartes séparées, initiales (graisse medium), nom, date+heure, montant signé ±, StatusChip — transferts UNIQUEMENT (plus de mélange wallet)",
    "✅ « Voir tout » → /(tabs)/transfers",
    "✅ Clic sur un reçu → /transfer/received?expand=<id> (carte dépliée directement)",
    "✅ Statut RECEIVED traduit « Reçu » dans les 7 langues",
])
para("À appliquer : alignement pixel des derniers détails si la maquette évolue.", italic=True)

h("2.3 Onglet Portefeuille — app/(tabs)/wallet.tsx", 2)
bullets([
    "✅ Header : avatar initiales (→ profil) + icônes contacts (/contacts) et QR scan (/qrscan)",
    "✅ Cartes devises translucides sur navy : drapeau + symbole blanc, solde blanc, œil circulaire masquant le solde sur la carte active",
    "✅ « + Ajouter » pointillé → modale d'ouverture de portefeuille avec drapeaux",
    "✅ Actions : Recharger / Retirer / Envoyer / Virer — chaque action passe ?currency=<carte sélectionnée>",
    "✅ Backend : les endpoints /wallet/p2p, /withdraw, /withdraw-qr, /recharge-qr acceptent currency (nouveau helper wallet_for — rétrocompatible)",
    "✅ « Mes opérations » : groupées par jour (ex. « Mercredi 18 novembre »), filtrées par la devise de la carte sélectionnée, montants +vert/−sombre",
    "✅ Filtre « Toutes ▾ » : Ajout / Retrait / Virement / Envoi",
    "✅ Convertisseur refait : 2 cartes (Vous convertissez ⇅ Vous recevez), calcul automatique, destination limitée aux portefeuilles existants, guide si 1 seul wallet",
    "✅ Fond blanc dur supprimé — surfaces en blanc translucide 55 %",
    "✅ Onglet renommé « Portefeuille » dans les dictionnaires",
])
para("⚠️ Le param currency côté backend attend le prochain déploiement production.", italic=True)

h("2.4 Onglet Transferts — app/(tabs)/transfers.tsx", 2)
bullets([
    "✅ Lignes identiques à l'accueil : initiales, nom, date, montant ±, chip statut",
    "✅ Fusion envoyés + reçus (/transfers + /transfers/for-me) — reçus : nom expéditeur (sender_name), +vert, « Reçu » seulement si terminé",
    "✅ Période par défaut « mois » → « trimestre » (les reçus anciens ne disparaissent plus)",
    "⚠️ /transfers/for-me ne renvoie que les reçus CASH — MoMo/banque invisibles : extension backend à décider",
])

h("2.5 Onglet Recevoir + Profil", 2)
table(
    ["Page", "Modifications"],
    [
        ["/receive", "Inchangé (QR de réception + tag @SB)"],
        ["app/(tabs)/profile.tsx", "✅ Avatar + QR/notif, photo centrée + ✓, nom + @SB<id>, 6 lignes menu + chevrons, badge « Gérer les transferts » (compteur réel), chip 24/7 Support, « Se déconnecter » rose, footer « SendBid v{ver} · Agréé ACPR »"],
    ],
    widths=[5.5, 10.5],
)

h("2.6 Flux Transfert — app/transfer/*", 2)
table(
    ["Écran", "Rôle", "État / modifications"],
    [
        ["new.tsx", "Étape 1 : pays/mode/bénéficiaire/montant", "✅ Pré-sélection beneficiary_id depuis l'accueil. 🔲 Bandeau erreur rouge (maquette)"],
        ["details.tsx", "Étape 2 : motif + source des fonds", "🔲 Renommer step2.tsx — nom trompeur"],
        ["recap.tsx", "Étape 3 : récap + PIN", "✅ Conforme maquette (lignes + total vert + Confirmer). 🔲 Factoriser payload draft dupliqué 2×"],
        ["success.tsx", "Animation succès", "Inchangé"],
        ["[id].tsx", "Détail / suivi / annulation / relance", "Inchangé"],
        ["received.tsx", "Transferts reçus à retirer", "✅ ?expand=<id> déplie la bonne carte"],
        ["map / auction / live-offers / chat / call / receipt / agent-assigned", "Enchères & suivi cash", "Inchangés"],
    ],
    widths=[3.8, 5.2, 7.0],
)

h("2.7 Flux Wallet — app/wallet/*", 2)
table(
    ["Écran", "Modifications"],
    [
        ["recharge.tsx", "✅ Lit ?currency → envoie currency à /recharge-qr"],
        ["withdraw.tsx", "✅ Idem → /withdraw + /withdraw-qr"],
        ["p2p.tsx", "✅ Idem + solde affiché = portefeuille sélectionné"],
        ["bank-transfer.tsx", "✅ Idem → currency à /wallet/withdraw + solde du bon portefeuille"],
        ["op/[id].tsx", "✅ Correspond à la maquette « Détail opération » (voir §3.1)"],
        ["request / pay-request / cashin-agent", "Inchangés"],
    ],
    widths=[5.0, 11.0],
)

h("2.8 Écrans secondaires", 2)
para("beneficiaries/*, contacts, personal-info, settings, preferences (✅ devises centralisées SUPPORTED_CURRENCIES), security, sessions, documents, kyc/*, payment-methods*, limits/payment-caps, sbtag, qrscan, contact-scan, loyalty, referral, ratings, support*, disputes*, notifications*, profile-*, scheduled-transfers, verify-transfer, receipts, legal, profile-rgpd, change-pin, change-password, pickup, payreq, chat — inchangés.")
para("🔲 Restylage global à prévoir avec la charte : navy #0B2545, teal #14B8A6, CTA vert #0E9F6E, fond #F4F7FD.", italic=True)

h("2.9 PayBid (app agent) — analyse détaillée", 2)
para("Aucune modification cette période — mais l'app est structurée et partage déjà les routes métier SendBid. Analyse réelle des écrans :", bold=False)
table(
    ["Écran PayBid", "Rôle réel (code vérifié)", "État"],
    [
        ["(tabs)/index.tsx", "Accueil agent — boutons services uniques (PBTag, scanner, enchères…) : v10 a déjà dédoublonné la navigation", "🔲 Restyle"],
        ["(tabs)/wallet.tsx", "Clone EXACT du Portefeuille SendBid en thème PAYBID (#54280f marron) — mêmes actions, mêmes routes /wallet/* partagées", "🔲 Restyle — reprendre la refonte SendBid adaptée au thème marron"],
        ["(tabs)/account.tsx", "Gestion agence : soldes caisse/wallet, alerte auto 20 % du float, demandes de réappro, encours/avance", "🔲 Restyle — logique métier riche à conserver"],
        ["(tabs)/profile.tsx", "Profil agent Wise-style : hero orange, rating, stats, agence, disponibilité, modes de remise", "🔲 Restyle"],
        ["(tabs)/auctions.tsx", "Enchères agent (bids sur transferts cash)", "🔲 Restyle"],
        ["(tabs)/transfers.tsx", "Historique des transferts traités", "🔲 Restyle"],
        ["(tabs)/earnings.tsx", "Gains & commissions agent", "🔲 Restyle"],
        ["scan.tsx / cash.tsx / cashbox/[id].tsx", "Encaissement espèces + caisse", "🔲 Restyle"],
        ["agency/* (ops, cashin, cashout, guichets)", "Opérations agence multi-guichets", "🔲 Restyle"],
        ["cash-recharge / float / movements / loan-request", "Finance agence : réappro, float du matin, mouvements, avance", "🔲 Restyle"],
        ["transfer/[id].tsx", "Détail transfert côté agent", "🔲 Restyle"],
        ["login.tsx / signup.tsx", "Auth agent", "🔲 Restyle"],
    ],
    widths=[4.6, 8.4, 3.0],
)
para("⚠️ Important pour la reprise : l'onglet Portefeuille PayBid est un clone thématique du nôtre — toute refonte SendBid se reporte presque mécaniquement en changeant la palette (#54280f au lieu de navy).")
para("app/admin/*, app/partner/*, app/agent/* — panneaux internes inchangés (fonctionnels, hors périmètre maquette).", italic=True)

doc.add_page_break()

# ─────────────── 3. MAQUETTES ───────────────
h("3. Correspondance des maquettes reçues (26/11)", 1)

h("3.1 « Détail de l'opération » (7 écrans) → wallet/op/[id].tsx", 2)
para("Maquette : carte navy avec icône, gros montant signé (−150 / +400 / +150 / −200 €), checklist « Étapes du transfert », CTA vert, panneau « Aidez X à suivre son virement ».")
table(
    ["Élément maquette", "État actuel (code vérifié)", "À appliquer"],
    [
        ["Hero navy + gros montant signé", "✅ fait — même structure", "—"],
        ["Checklist « Étapes du transfert »", "✅ existe — onglet « Mises à jour » = timeline à coches identique", "🔲 Renommer l'onglet « Étapes du transfert » si fidélité maquette"],
        ["Onglet « Informations » (RIB, coordonnées)", "✅ fait", "—"],
        ["Partager le transfert", "✅ existe MAIS simple ligne « Partager avec le bénéficiaire » (shareWithBen, ligne ~360)", "🔲 Remplacer par la bottom-sheet « Aidez X à suivre son virement » de la maquette"],
        ["CTA « Échanger la devise »", "❌ absent", "🔲 Nouveau bouton → ouvre le convertisseur pré-rempli sur la devise de l'opération"],
        ["3 actions (Répéter / Noter / Partager)", "✅ existe", "—"],
        ["PDF confirmation de transfert", "✅ fait (/receipt-pdf)", "—"],
    ],
    widths=[4.8, 5.6, 5.6],
)

h("3.2 « Récapitulatif » (3 écrans) → transfer/recap.tsx", 2)
para("Maquette : lignes de détail (bénéficiaire, mode, montant, frais, taux), total en vert, bouton « Confirmer ».", bold=False)
table(
    ["Élément maquette", "État actuel (code vérifié)", "À appliquer"],
    [
        ["Lignes de détail (Row)", "✅ fait — motif, montant, frais, total à débiter", "🔲 Vérifier l'ordre exact des lignes vs maquette"],
        ["Total mis en avant (vert)", "✅ existe — encart vert « Votre solde » (successSoft)", "🔲 Style exact du total (65 556 F CFA en vert sur la maquette)"],
        ["Bouton « Confirmer le paiement »", "✅ fait (x2 variantes)", "—"],
        ["StepIndicator", "✅ fait (étape 2/2)", "—"],
    ],
    widths=[4.8, 5.6, 5.6],
)
para("Note : les vignettes « Virement… ▶ PLAY » sont des vidéos jointes à la maquette, pas des écrans.", italic=True, size=9.5)

h("3.3 Auth (4 écrans) → verify-otp.tsx + create-pin.tsx", 2)
table(
    ["Maquette", "Écran actuel (code vérifié)", "Écarts / à appliquer"],
    [
        ["« Vérification de votre adresse email » — icône cercle navy + champ code + bouton Continuer vert", "verify-otp.tsx (isEmail=true) — titre identique, champ code, bouton", "🔲 Icône enveloppe dans cercle navy + texte explicatif 2 lignes"],
        ["« Vérification de votre numéro de téléphone »", "même fichier (bascule isEmail=false)", "🔲 Idem — icône téléphone cercle navy"],
        ["« Créer un code PIN à 4 chiffres » — pavé 3×4 + ronds", "create-pin.tsx — pavé numérique + ronds remplis", "🔲 Style cercle navy autour de l'icône clé + ronds rouges/vides"],
        ["« Confirmer votre PIN » — même pavé", "même fichier (étape 2)", "🔲 Idem"],
    ],
    widths=[5.2, 5.4, 5.4],
)

h("3.4 Choix du mode + état d'erreur (4 écrans) → transfer/new.tsx", 2)
table(
    ["Élément maquette", "État actuel (code vérifié)", "À appliquer"],
    [
        ["Chips mode de remise : Espèces / Virement bancaire / Portefeuille mobile", "✅ fait — mêmes libellés ET mêmes icônes (cash/business/phone-portrait)", "—"],
        ["Formulaire adapté au mode", "✅ fait — IBAN requis pour bank, opérateur+tél pour momo", "—"],
        ["Bandeau erreur rouge « Transfert bloqué »", "❌ absent — erreur en texte simple", "🔲 Composant bandeau rouge arrondi avec icône ⚠ + texte explicatif"],
        ["StepIndicator étape 1/3", "✅ fait", "—"],
    ],
    widths=[4.8, 5.6, 5.6],
)

h("3.5 « Nouveau bénéficiaire » → beneficiaries/add.tsx", 2)
para("Comparaison champ par champ (code vérifié) :", bold=True)
table(
    ["Champ maquette", "État actuel", "Écart"],
    [
        ["Nom / Prénom", "✅ 2 champs séparés", "—"],
        ["Email", "✅", "—"],
        ["Téléphone + indicatif + drapeau", "✅ PhoneFieldSplit (icône drapeau + code pays)", "—"],
        ["Adresse", "✅ champ « Adresse »", "—"],
        ["Pays + drapeau", "✅ autocomplete pays (CountryFlag)", "—"],
        ["Code postal", "⚠️ Champ « Boîte postale » — pas « Code postal »", "🔲 Renommer/ajouter code postal"],
        ["Ville", "✅ autocomplete villes par pays", "—"],
        ["Relation (chips)", "✅ 7 relations : Famille, Ami, Conjoint…", "—"],
        ["Mode de remise enregistré (3 chips)", "✅ cash/bank/momo — même libellés/icônes", "—"],
        ["Opérateur (MoMo)", "✅ Wave, MTN, Orange… selon pays", "—"],
        ["Bouton « Enregistrer »", "✅ existe", "🔲 Pilule verte centrée style maquette"],
    ],
    widths=[4.8, 5.8, 5.4],
)
para("Verdict : l'écran est fonctionnellement complet — il ne manque que des ajustements visuels mineurs.", italic=True, size=9.5)

doc.add_page_break()

# ─────────────── 4. AUDIT TRANSFERT ───────────────
h("4. Points ouverts & décisions requises", 1)
table(
    ["#", "Sujet", "Détail", "Décision"],
    [
        ["1", "Cap des frais", "Création max 10 % — relance enchère jusqu'à 15 %", "⚠️ Aligner ?"],
        ["2", "Livraison VIP", "Backend complet mais le client n'envoie jamais les champs → feature morte", "⚠️ Finir ou supprimer ?"],
        ["3", "Reçus non-cash", "/transfers/for-me = cash uniquement", "⚠️ Étendre MoMo/banque ?"],
        ["4", "Statuts morts", "PROCESSING_BANK/MOMO listés, jamais émis (backend = PROCESSING)", "🔲 Nettoyer"],
        ["5", "Backend non redéployé", "Params currency des actions wallet en attente", "⚠️ Déployer"],
        ["6", "Secrets exposés", "doployapikey retiré de git — clés Dokploy + Gmail À RÉGÉNÉRER", "⚠️ Urgent"],
    ],
    widths=[1.0, 4.0, 7.5, 3.5],
)

h("5. Chantiers suggérés par priorité", 1)
table(
    ["Priorité", "Chantier", "Écrans concernés"],
    [
        ["1", "CTA « Échanger la devise » sur détail opération", "wallet/op/[id].tsx"],
        ["2", "Bottom-sheet « Aidez X à suivre son virement »", "wallet/op/[id].tsx"],
        ["3", "Étendre /transfers/for-me aux reçus MoMo/banque", "backend core.py"],
        ["4", "Restyle auth (OTP, PIN)", "verify-otp, create-pin"],
        ["5", "Bandeau erreur bloquée", "transfer/new.tsx"],
        ["6", "Renommer details.tsx + factoriser draft payload", "transfer/*"],
        ["7", "Aligner cap frais relance (10 vs 15 %)", "auction.py"],
        ["8", "Restyle PayBid (non commencé)", "paybid/*"],
        ["9", "Décision VIP (finir ou retirer)", "details.tsx + backend"],
        ["10", "Redéployer le backend", "infra"],
    ],
    widths=[2.0, 8.5, 5.5],
)

h("6. Récapitulatif des commits (depuis le 24/11)", 1)
para("38 commits sur main — thèmes : restylage maquette (accueil/portefeuille/profil), logique bénéficiaire (1 bénéficiaire = 1 pays), transferts reçus unifiés, convertisseur professionnel, actions wallet par devise, emails via MailHub, flow OTP 2 étapes, hygiène TypeScript (0 erreur), service worker sans cache.", size=10)

doc.add_page_break()

# ─────────────── ANNEXE : INVENTAIRE EXHAUSTIF ───────────────
h("Annexe — Inventaire exhaustif, écran par écran", 1)
para("Les ~120 écrans de l'app, un par un. Statut : ✅ modifié/revu · 🔲 à revoir/restyler · — inchangé (fonctionnel).", italic=True)

SCR = [
    # (route, statut, note)
    ("Entrée & Auth", None, None),
    ("index.tsx (splash)", "✅", "Routage initial + language-select"),
    ("welcome.tsx", "🔲", "Restyle charte à appliquer"),
    ("landing.tsx / landing/paybid.tsx", "🔲", "Restyle charte"),
    ("onboarding.tsx", "🔲", "Restyle charte"),
    ("language-select.tsx", "✅", "NOUVEAU — choix 7 langues"),
    ("(auth)/signup.tsx", "✅", "Flow OTP 2 étapes (email→téléphone, choix canal)"),
    ("(auth)/login.tsx", "—", "Inchangé"),
    ("(auth)/verify-otp.tsx", "✅", "Email+téléphone même écran — 🔲 restyle maquette (icône cercle navy)"),
    ("(auth)/create-pin.tsx", "✅", "Pavé + ronds conforme — 🔲 vérif. restyle"),
    ("(auth)/forgot-password.tsx / reset-password.tsx", "—", "Inchangé"),
    ("Onglets principaux", None, None),
    ("(tabs)/index.tsx — Accueil", "✅", "Restylé complet maquette + règle bénéficiaire=pays"),
    ("(tabs)/wallet.tsx — Portefeuille", "✅", "Restylé complet + cartes par devise + convertisseur pro"),
    ("(tabs)/transfers.tsx — Transferts", "✅", "Fusion envoyés+reçus, format maquette"),
    ("(tabs)/receive.tsx", "—", "Inchangé"),
    ("(tabs)/profile.tsx — Profil", "✅", "Restylé complet maquette"),
    ("Flux Transfert", None, None),
    ("transfer/new.tsx", "✅", "Pré-sélection bénéficiaire — 🔲 bandeau erreur rouge"),
    ("transfer/details.tsx", "🔲", "Renommer step2.tsx (nom trompeur)"),
    ("transfer/recap.tsx", "✅", "Conforme maquette — 🔲 factoriser draft payload"),
    ("transfer/success.tsx", "—", "Inchangé"),
    ("transfer/[id].tsx", "—", "Inchangé (détail/suivi/annulation)"),
    ("transfer/received.tsx", "✅", "?expand=<id> déplie la bonne carte"),
    ("transfer/map.tsx", "—", "Inchangé"),
    ("transfer/auction.tsx / live-offers.tsx", "—", "Inchangé"),
    ("transfer/chat.tsx / call.tsx", "—", "Inchangé"),
    ("transfer/receipt.tsx", "—", "Inchangé"),
    ("transfer/agent-assigned.tsx", "—", "Inchangé"),
    ("Flux Wallet", None, None),
    ("wallet/recharge.tsx", "✅", "currency param + /recharge-qr"),
    ("wallet/withdraw.tsx", "✅", "currency param + /withdraw, /withdraw-qr"),
    ("wallet/p2p.tsx", "✅", "currency param + solde du bon portefeuille"),
    ("wallet/bank-transfer.tsx", "✅", "currency param + solde du bon portefeuille"),
    ("wallet/op/[id].tsx", "✅", "Correspond maquette — 🔲 CTA « Échanger la devise » + bottom-sheet suivi"),
    ("wallet/request.tsx", "—", "Inchangé"),
    ("wallet/pay-request/[id].tsx", "—", "Inchangé"),
    ("wallet/cashin-agent.tsx", "—", "Inchangé"),
    ("Bénéficiaires & contacts", None, None),
    ("beneficiaries.tsx", "—", "Inchangé"),
    ("beneficiaries/add.tsx", "✅", "Quasi identique maquette — 🔲 restyle léger"),
    ("beneficiaries/[id].tsx", "—", "Inchangé"),
    ("contacts.tsx / contact.tsx / contact-scan.tsx", "—", "Inchangé"),
    ("Profil & réglages", None, None),
    ("personal-info.tsx", "🔲", "Restyle à prévoir"),
    ("settings.tsx / profile-settings.tsx", "🔲", "Restyle à prévoir"),
    ("preferences.tsx", "✅", "Devises centralisées SUPPORTED_CURRENCIES"),
    ("security.tsx / sessions.tsx", "🔲", "Restyle à prévoir"),
    ("change-pin.tsx / change-password.tsx", "—", "Inchangé"),
    ("documents.tsx", "—", "Inchangé"),
    ("kyc/index / tier1 / tier2 / corporate", "—", "Inchangé"),
    ("payment-methods.tsx / list / add-card", "—", "Inchangé"),
    ("limits.tsx / payment-caps.tsx", "—", "Inchangé"),
    ("sbtag.tsx", "—", "Inchangé"),
    ("qrscan.tsx", "—", "Inchangé"),
    ("loyalty.tsx / referral.tsx / ratings.tsx", "—", "Inchangé"),
    ("profile-account / help / loyalty / rgpd / transfers", "—", "Inchangé"),
    ("Support & notifications", None, None),
    ("support.tsx / support-chat.tsx", "—", "Inchangé"),
    ("disputes.tsx / disputes/new.tsx", "—", "Inchangé"),
    ("notifications.tsx / notifications-settings.tsx", "—", "Inchangé"),
    ("Divers", None, None),
    ("legal.tsx / profile-rgpd.tsx", "—", "Inchangé"),
    ("receipts.tsx", "—", "Inchangé"),
    ("scheduled-transfers.tsx", "—", "Inchangé"),
    ("verify-transfer.tsx", "—", "Inchangé"),
    ("transfer-statuses.tsx", "🔲", "Nettoyer statuts morts (PROCESSING_BANK/MOMO)"),
    ("pickup.tsx", "—", "Inchangé"),
    ("payreq/[id].tsx", "—", "Inchangé"),
    ("chat/[transferId].tsx", "—", "Inchangé"),
    ("PayBid (app agent)", None, None),
    ("paybid/login.tsx / signup.tsx", "🔲", "Restyle à prévoir"),
    ("paybid/(tabs) : index / auctions / transfers / wallet / earnings / account / profile", "🔲", "7 onglets — restyle à prévoir"),
    ("paybid/scan.tsx / cash.tsx", "🔲", "Restyle à prévoir"),
    ("paybid/cashbox/[id].tsx / cash-recharge / float / movements", "🔲", "Restyle à prévoir"),
    ("paybid/agency/* (ops, cashin, cashout, guichets)", "🔲", "Restyle à prévoir"),
    ("paybid/loan-request.tsx / transfer/[id].tsx", "🔲", "Restyle à prévoir"),
    ("Admin / Partner / Agent", None, None),
    ("admin/index / users / user/[id] / agents / transfers / reconciliation", "—", "Panneaux internes inchangés"),
    ("partner/index.tsx", "—", "Inchangé"),
    ("agent/index.tsx / scan.tsx", "—", "Inchangé"),
]

for label, status, note in SCR:
    if status is None:
        h(label, 3, space_before=8)
        continue
    mark = {"✅": "✅ Modifié", "🔲": "🔲 À revoir", "—": "— inchangé"}[status]
    para(f"{mark}  —  {label}  ·  {note}", size=9.5, space_after=2)

doc.save(r"C:\Users\Franck\Desktop\sendbid-v03\docs\PASSATION-SENDBID.docx")
print("OK — docs/PASSATION-SENDBID.docx")
