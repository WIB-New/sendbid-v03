# -*- coding: utf-8 -*-
"""Génère le document Word de synthèse de la refonte (vues + fonctionnalités)."""
from docx import Document
from docx.shared import Pt, RGBColor, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

BLUE = RGBColor(0x1B, 0x3A, 0x6B)
ACCENT = RGBColor(0x0B, 0x5C, 0xAB)
GREY = RGBColor(0x55, 0x55, 0x55)

doc = Document()
st = doc.styles["Normal"]
st.font.name = "Calibri"
st.font.size = Pt(10.5)

def h1(t):
    p = doc.add_heading(t, level=1)
    for r in p.runs:
        r.font.color.rgb = BLUE
        r.font.size = Pt(18)
    return p

def h2(t):
    p = doc.add_heading(t, level=2)
    for r in p.runs:
        r.font.color.rgb = ACCENT
        r.font.size = Pt(14)
    return p

def h3(t):
    p = doc.add_heading(t, level=3)
    for r in p.runs:
        r.font.color.rgb = ACCENT
        r.font.size = Pt(12)
    return p

def para(t, bold=False, italic=False, size=10.5, color=None):
    p = doc.add_paragraph()
    r = p.add_run(t)
    r.bold = bold
    r.italic = italic
    r.font.size = Pt(size)
    if color:
        r.font.color.rgb = color
    return p

def bullets(items):
    for i in items:
        doc.add_paragraph(i, style="List Bullet")

def shade(cell, hex_color):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:fill"), hex_color)
    tcPr.append(shd)

def table(headers, rows, widths=None):
    t = doc.add_table(rows=1, cols=len(headers))
    t.style = "Table Grid"
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, h in enumerate(headers):
        c = t.rows[0].cells[i]
        c.text = ""
        r = c.paragraphs[0].add_run(h)
        r.bold = True
        r.font.size = Pt(9.5)
        r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
        shade(c, "1B3A6B")
    for row in rows:
        cells = t.add_row().cells
        for i, v in enumerate(row):
            cells[i].text = ""
            r = cells[i].paragraphs[0].add_run(str(v))
            r.font.size = Pt(9)
    if widths:
        for i, w in enumerate(widths):
            for row in t.rows:
                row.cells[i].width = Inches(w)
    doc.add_paragraph()
    return t

# =====================================================================
# PAGE DE TITRE
# =====================================================================
title = doc.add_paragraph()
title.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = title.add_run("SENDBID / PAYBID")
r.bold = True
r.font.size = Pt(26)
r.font.color.rgb = BLUE

sub = doc.add_paragraph()
sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = sub.add_run("Liste complète des modifications de la refonte")
r.font.size = Pt(16)
r.font.color.rgb = ACCENT

sub2 = doc.add_paragraph()
sub2.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = sub2.add_run("Structurée en deux parties : 1) Refonte des vues (interfaces)  2) Nouvelles fonctionnalités")
r.font.size = Pt(11)
r.italic = True

meta = doc.add_paragraph()
meta.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = meta.add_run("Sources : Cahier des charges v3.1 (14/11/2026) + Spécifications fonctionnelles détaillées v1.0 (16/11/2026)\nDocument de travail — 16 novembre 2026")
r.font.size = Pt(9)
r.font.color.rgb = GREY

doc.add_paragraph()

# =====================================================================
# NOTE DE COHÉRENCE
# =====================================================================
h1("Note de cohérence entre les documents")
para("Les deux documents sources ont été rapprochés. La SFD (section 12.2) tranche les contradictions "
     "entre l'ancien dossier UX et le CDC v3.1. Les arbitrages retenus :", size=10.5)
table(
    ["Sujet", "Décision cohérente retenue", "Impact"],
    [
        ["Navigation SendBid", "3 onglets : Accueil / Wallet / Profil (verdict « Repris »)",
         "La version livrée est conforme ; elle remplace « Envoyer/Recevoir/Wallet » de D3-16"],
        ["Accueil", "Sobre : uniquement l'envoi d'argent (pays + montant + bouton Envoyer)",
         "La rubrique « Transfert » et le bouton « Recevoir » disparaissent de l'accueil (C1)"],
        ["Réception", "Passe par le QR de profil (en-tête) et la demande de paiement",
         "Le hub « Recevoir » actuel doit être repositionné : entrées via QR profil, contacts, notifications"],
        ["Charte graphique", "Une famille de bleus, bleu foncé dominant ; différenciation par teinte/accent (UX-01)",
         "3 propositions de design à livrer ; aucune couleur de base étrangère"],
        ["PayPal", "Exclu (frais élevés, doublon avec la carte)",
         "À retirer des moyens de paiement affichés"],
        ["Float", "Un float propre à chaque guichet ; pas de wallet central d'agence",
         "Le solde de l'agence ne remplace jamais le float du guichet (RG-09)"],
        ["Encaissement", "Lecture retenue : remise d'un transfert au bénéficiaire (O-19, à confirmer)",
         "Écran masqué tant que D-12 n'est pas tranchée"],
        ["Agent mobile", "Parent obligatoire : agence, commerce OU partenaire",
         "Remplace « rattaché à une agence ou un commerce »"],
        ["Terminologie", "« Frais » (jamais « commission » côté client) ; « numéro SendBid »",
         "Un seul terme par notion dans toute l'app"],
        ["MVP", "Jours 1/2/4 lus comme calendrier de DÉMONSTRATION interne (D-16)",
         "La mise en production reste soumise au Go/No-Go et aux recettes bloquantes"],
    ],
    widths=[1.6, 3.0, 2.9],
)

para("Légende des statuts :  ✅ Déjà implémenté   🟡 Partiel / à compléter   ⬜ À développer   "
     "⚪ Bloqué par une décision ouverte (D-xx / O-xx)", italic=True, size=9.5, color=GREY)

doc.add_page_break()

# =====================================================================
# PARTIE 1 — REFONTE DES VUES
# =====================================================================
h1("PARTIE 1 — REFONTE DES VUES (interfaces)")

# ---- 1.1 Principes visuels ----
h2("1.1 Principes visuels globaux (UX-01)")
table(
    ["Réf.", "Exigence", "Statut"],
    [
        ["UX-01", "Famille de bleus, bleu foncé dominant ; SendBid / PayBid / Console différenciés par teinte et accent, jamais par une autre couleur de base", "🟡"],
        ["UX-01", "Trois propositions de design livrées avant choix (D-08) ; police retenue consignée au registre", "⬜"],
        ["15.1", "Écrans et champs réduits au strict nécessaire ; libellés compréhensibles par un non-spécialiste", "🟡"],
        ["15.1", "Un seul terme par notion : « Frais », « numéro SendBid » ; pas de « commission » côté client", "⬜"],
        ["RG-14", "Textes externalisés (i18n) ; français par défaut sur le web ; décimales/dates par pays", "🟡"],
        ["14", "Accessibilité cible WCAG 2.2 AA ; score Lighthouse ≥ 90 sur l'accueil", "⬜"],
        ["SB-21", "Aucune demande KYC/information volumineuse sur l'accueil : une pastille discrète renvoie vers l'espace dédié", "⬜"],
        ["15.1", "Erreurs affichées avec explication utile + action possible, sans révéler d'information de sécurité", "🟡"],
    ],
    widths=[0.7, 5.0, 0.9],
)

# ---- 1.2 SendBid structure ----
h2("1.2 SendBid — structure et navigation")
table(
    ["Réf.", "Exigence", "Statut"],
    [
        ["12.3", "Barre à 3 onglets : Accueil / Wallet / Profil", "✅"],
        ["SB-15", "En-tête : logo, icône QR de profil, initiales (→ profil), « Bonjour [nom] », accès paramètres/connexions", "🟡"],
        ["C1/D-01", "Accueil = une seule action « Envoyer de l'argent » ; aucune rubrique « Transfert », aucun bouton « Recevoir »", "⬜"],
        ["12.3", "Menu d'en-tête : Réclamation, Aide/FAQ, Paramètres (pas dans le corps de l'accueil)", "⬜"],
        ["SB-14", "Route racine = app web ; site vitrine hébergé séparément ; lien « Accueil » masqué sur « / »", "🟡"],
        ["SB-14", "Lien « Agents » dans l'en-tête → PayBid (connexion agent, pas dans SendBid)", "✅"],
        ["SB-13", "Page « Aide » unique en pied de page / navigation secondaire ; articles CMS sans redéploiement", "🟡"],
        ["QR-02", "QR de profil affiché en haut de l'accueil : durable, sans montant, sans pouvoir de débit, révocable", "🟡"],
    ],
    widths=[0.8, 5.0, 0.9],
)

# ---- 1.3 SendBid écrans ----
h2("1.3 SendBid — les 28 écrans spécifiés (SFD)")
para("Chaque fiche SFD définit champs, contrôles, actions, erreurs et navigation. Vue d'ensemble :", size=9.5, italic=True)
table(
    ["Écran", "Contenu clé de la refonte", "Statut"],
    [
        ["SF-SB-01 Inscription", "Nom, prénom, e-mail, mot de passe (≥8 + jauge), téléphone international (détermine le pays), case CGU. AUCUN bouton Google. Statut « Inscrit, non vérifié »", "🟡"],
        ["SF-SB-02 Vérif. e-mail", "Page « Vérifiez votre e-mail », renvoyer (délai 60 s), changer d'adresse ; lien signé, sans pop-up bloquant", "🟡"],
        ["SF-SB-03 Vérif. téléphone", "SMS avec lien/bouton simple ; palier KYC 0 quand e-mail + téléphone vérifiés ; message de bienvenue → app ou /download", "🟡"],
        ["SF-SB-04 Création PIN", "6 chiffres masqués ×2, suites triviales refusées (000000, 123456), jamais dans un lien", "✅"],
        ["SF-SB-05 Connexion", "E-mail + mot de passe, « Mot de passe oublié », « Créer un compte » ; verrouillage progressif ; session propre SendBid", "✅"],
        ["SF-SB-06 Accueil", "Sélecteur pays en haut, devise affichée, montant + conversion immédiate + taux, bouton « Envoyer ». Rien d'autre", "⬜"],
        ["SF-SB-07 Envoi étape 1", "Mode de remise (selon pays), bénéficiaire : « Est-ce bien lui ? » si connu ; sinon nom/prénom/téléphone/ville ; préfixe contrôlé ; champs corridor seulement si requis", "🟡"],
        ["SF-SB-08 Envoi étape 2", "Résumé complet ; « Frais » (coût total) + dépliant « Voir le détail » ; motif OBLIGATOIRE ; « Confirmer le paiement » → PIN", "🟡"],
        ["SF-SB-09 Traitement/suivi", "« En cours de traitement » (mise en concurrence MASQUÉE) → « Suivre le transfert » après assignation ; géoloc agent avec consentement", "🟡"],
        ["SF-SB-10 Wallet", "Solde (ledger) + 4 actions : Ajouter / Retirer / Envoyer à une personne du réseau / Mes contacts ; historique paginé+filtré ; rubrique « En attente » (holds reprenables)", "🟡"],
        ["SF-SB-11 Ajouter argent", "Carte / Orange Money / MTN / espèces-via-agent selon pays ; « Rajouter un montant » facultatif ; total affiché avant validation ; stepper 4 états", "🟡"],
        ["SF-SB-12 Retirer", "Explication « chez un agent » + bouton « Scanner le QR » ; le client n'initie JAMAIS l'opération", "🟡"],
        ["SF-SB-13 Envoi interne", "Scan QR de profil → destinataire affiché → montant → « Gratuit » → PIN ; proposition d'enregistrer le contact", "🟡"],
        ["SF-SB-14 Demande (création)", "Montant + payeur ciblé facultatif (QR / numéro SendBid / contact) ; génère un QR (affichage ou partage image) ; AUCUN lien de paiement", "🟡"],
        ["SF-SB-15 Demande (réception)", "Bénéficiaire + montant en lecture seule ; « Payer » + PIN ou « Refuser » ; contact inconnu proposé sans bloquer", "🟡"],
        ["SF-SB-16 Mon QR", "QR profil en grand + numéro SendBid ; Partager l'image ; Régénérer (PIN, révoque l'ancien) ; Scanner / Importer une image ; routage par type de QR", "🟡"],
        ["SF-SB-17 Mes contacts", "Dans le Wallet ; liste + recherche ; par contact : Écrire / Envoyer / Demander / Bloquer / Supprimer", "🟡"],
        ["SF-SB-18 Conversation", "Chat texte (≤1000 car.), horodatage, partage de QR de demande ; bandeau « Ne partagez jamais votre PIN » ; Signaler/Bloquer — existe via /chat/[transferId] mais lié aux transferts, pas aux contacts", "🟡"],
        ["SF-SB-19 Profil", "En-tête (initiales, nom, numéro SendBid, palier KYC, langue) + 5 rubriques + Se déconnecter", "🟡"],
        ["SF-SB-20 Infos perso", "Nom/prénom en lecture seule après KYC ; e-mail et téléphone modifiables avec re-vérification ; langue ; mot de passe ; PIN", "🟡"],
        ["SF-SB-21 Gestion transferts", "PLAFONDS + consommation (ici et NULLE PART ailleurs) ; « Augmenter mon plafond » ; historique ; lien bénéficiaires", "⬜"],
        ["SF-SB-22 Bénéficiaires", "Liste + recherche + CRUD ; raccourci « Envoyer » prérempli ; confirmation explicite au changement de numéro ; PROTOTYPE attendu", "🟡"],
        ["SF-SB-23 Moyens paiement", "Cartes tokenisées (4 derniers chiffres, 3-D Secure), OM/MTN derrière feature flags ; PAS PayPal ; « banque » n'est PAS un moyen de paiement", "🟡"],
        ["SF-SB-24 Infos légales", "CGU, confidentialité, référent données, mentions pays, tarifs versionnés et datés", "🟡"],
        ["SF-SB-25 Réclamation", "Zone + sujet (liste + Autre) + description 10-2000 car. + transfert prérempli ; suivi « Mes réclamations » avec statuts", "🟡"],
        ["SF-SB-26 Aide", "FAQ par thèmes + recherche + articles (dépôt espèces, parcours) ; contenu CMS sans déploiement", "🟡"],
        ["SF-SB-27 Infos complémentaires", "Liste des demandes (KYC paliers, justificatifs) avec statut + échéance ; KYC palier 1 : état civil puis VIDÉO de la pièce avec contrôle du vivant ; bascule PC→smartphone par QR/lien", "🟡"],
        ["SF-SB-28 Confirmation guichet", "Scan QR agent → récap (type, montant, source, agent, guichet) → Confirmer + PIN → attente finalisation → résultat identique à l'agent", "✅"],
    ],
    widths=[1.5, 4.7, 0.7],
)

h3("Correspondance avec les écrans réellement implémentés")
para("Chaque fiche SFD est rapprochée de la route existante dans l'application (frontend/app). "
     "Un écran « existant » n'est pas forcément conforme au contenu de la fiche : l'écart est dans la colonne Statut.",
     italic=True, size=9.5)
table(
    ["Fiche SFD", "Écran actuel dans l'app", "Écart constaté"],
    [
        ["SF-SB-01→05 Compte/accès", "/signup, /verify-otp, /create-pin, /login, /forgot-password, /reset-password",
         "Vérification par OTP plutôt que par lien ; ordre e-mail→téléphone à confirmer"],
        ["SF-SB-06 Accueil", "/(tabs)/index — dashboard : solde, 4 raccourcis, bannière, liste d'opérations",
         "Le spec veut un accueil « envoi direct » (pays + montant + Envoyer) : refonte majeure"],
        ["SF-SB-07/08 Envoi 2 étapes", "/transfer/new, /transfer/recap",
         "Flux existant à resserrer en 2 écrans ; ajouter « Est-ce bien lui ? », motif, dépliant frais"],
        ["SF-SB-09 Suivi", "/transfer/[id], /transfer/agent-assigned, /transfer/map, /transfer/chat, /transfer-statuses",
         "La mise en concurrence est visible (enchères) ; le spec la masque au client"],
        ["SF-SB-10 Wallet", "/(tabs)/wallet",
         "Ajouter rubrique « En attente » (holds) ; retirer le plafond s'il y figure"],
        ["SF-SB-11 Ajouter argent", "/wallet/recharge",
         "Espèces retiré ✅ ; ajouter explication « chez un agent », « Rajouter un montant », stepper 4 états, retirer PayPal"],
        ["SF-SB-12 Retirer", "/wallet/withdraw, /transfer/received",
         "Aligner sur « l'agent initie, le client scanne »"],
        ["SF-SB-13 Envoi interne", "/wallet/p2p, /qrscan, /wallet/pay-request/[id]",
         "Vérifier gratuité + destinataire affiché + PIN ; scan QR de profil"],
        ["SF-SB-14/15 Demandes", "/wallet/request, /payreq/[id]",
         "Retirer le lien de paiement (C4) : QR image uniquement ; payeur ciblé par numéro SendBid"],
        ["SF-SB-16 Mon QR", "/sbtag",
         "Ajouter régénération avec PIN, import d'image, routage par type de QR"],
        ["SF-SB-17 Contacts", "/contacts, /contact-scan",
         "À déplacer dans le Wallet ; ajouter actions Envoyer/Demander/Bloquer"],
        ["SF-SB-18 Conversation", "/chat/[transferId]",
         "Chat existant lié aux transferts ; le spec veut un chat lié aux contacts + bandeau PIN"],
        ["SF-SB-19→24 Profil", "/(tabs)/profile, /personal-info, /settings, /security, /sessions, /change-pin, /change-password, /profile-*, /limits, /payment-caps, /operations, /receipts, /beneficiaries/*, /payment-methods/*, /legal, /documents, /profile-rgpd",
         "Réorganiser en 5 rubriques ; plafond dans « Gestion des transferts » uniquement"],
        ["SF-SB-25/26 Réclamation/Aide", "/disputes(+new), /support, /support-chat, /profile-help",
         "Aligner champs (zone, sujet, 10-2000 car.) ; suivi « Mes réclamations »"],
        ["SF-SB-27 KYC", "/kyc/index, /kyc/tier1, /kyc/tier2, /kyc/corporate",
         "Ajouter état civil préalable + capture VIDÉO avec vivant + bascule PC→smartphone"],
        ["SF-SB-28 + hub Recevoir", "/wallet/cashin-agent, /(tabs)/receive, /pickup",
         "Fonctionnel ✅ mais le hub Recevoir doit être repositionné (QR profil, contacts, notifications) — pas d'entrée « Recevoir » sur l'accueil (C1)"],
    ],
    widths=[1.5, 2.6, 3.3],
)

# ---- 1.4 PayBid vues ----
h2("1.4 PayBid — les 16 écrans spécifiés (SFD)")
table(
    ["Écran", "Contenu clé de la refonte", "Statut"],
    [
        ["Structure", "3 onglets : Accueil / Mon Agence-Mon Activité / Profil ; AUCUN wallet client dans PayBid", "🟡"],
        ["SF-PB-01 Connexion", "Identifiant + mot de passe + « Mot de passe oublié » + « Devenez un agent » ; communications institutionnelles en arrière-plan ; sessions propres", "✅"],
        ["SF-PB-02 Enrôlement", "Clé crypto + attestation Android ; WebAuthn/passkeys web-PWA ; statut « enrôlé » ; révocation/réenrôlement", "⬜"],
        ["SF-PB-03 Accueil agent", "En-tête : nom, rôle, agence, guichet actif (sélecteur) + DEUX soldes : Solde espèces (caisse) et Solde portefeuille (float) ; actions : Créditer / Retrait / Encaissement (masqué) / Transferts à servir", "🟡"],
        ["SF-PB-04 Créditer client", "Guichet pré-sélectionné + montant + source (espèces SEULES actives ; carte/OM/MTN derrière flags invisibles) ; AUCUN champ numéro client", "✅"],
        ["SF-PB-05 Suivi opération", "QR signé avec compte à rebours → identité client + récap (QR disparaît) → bouton « Finaliser » → résultat + nouveau float", "✅"],
        ["SF-PB-06 Retrait", "Guichet + montant ; même suivi ; à la finalisation « Remettez [montant] en espèces » ; refus si solde espèces insuffisant", "🟡"],
        ["SF-PB-07 Encaissement", "« Vérifier une opération » : référence scannée → bénéficiaire + montant + statut → vérification → « Valider le paiement » → remise espèces. Masqué tant que D-12 non tranchée", "⚪"],
        ["SF-PB-08 Transferts à servir", "Liste des demandes éligibles : référence, ville, mode, montant, TEMPS RESTANT (2'50) ; bouton « Accepter » ; notification + signal sonore ; « Déjà pris » pour les perdants", "🟡"],
        ["SF-PB-09 Transfert assigné", "Référence, bénéficiaire, mode, montant, canal autorisé ; vérification bénéficiaire et remise à spécifier (O-14)", "🟡"],
        ["SF-PB-10 Guichets", "Liste (identifiant, état, float, guichetier) ; créer/activer/suspendre/clôturer réservé au responsable d'agence", "🟡"],
        ["SF-PB-11 Affectations", "Guichetier ↔ guichet avec début/fin/auteur ; historique consultable ; droits suivent l'affectation active", "🟡"],
        ["SF-PB-12 Réseau", "Liste filtrée par périmètre : type, nom, état, parent, « créé par » ≠ « zone de supervision », origine de l'agence", "🟡"],
        ["SF-PB-13 Création acteur", "Type (filtré par droits), nom, contact, zone, parent obligatoire pour agent mobile ; compte « en attente de validation » KYC/KYB", "🟡"],
        ["SF-PB-14 Activité zone", "Suivi du périmètre du partenaire ; indicateurs à définir avec le métier (O-16)", "⚪"],
        ["SF-PB-15 Devenir agent", "Formulaire de candidature + pièces KYC/KYB ; statuts reçue→instruction→approuvée/refusée ; aucune opération avant approbation", "⬜"],
        ["SF-PB-16 Aide et tickets", "Aide propre PayBid ; ticket → file Agent ; routage proximité (partenaire/SAV super agent) puis Direction si non résolu (O-21)", "🟡"],
    ],
    widths=[1.5, 4.7, 0.7],
)

h3("Correspondance avec les écrans réellement implémentés")
table(
    ["Fiche SFD", "Écran actuel dans l'app", "Écart constaté"],
    [
        ["SF-PB-01 Connexion", "/paybid/login", "Conforme ✅"],
        ["SF-PB-02 Enrôlement appareil", "—", "Aucun écran ni mécanisme d'attestation"],
        ["SF-PB-03 Accueil agent", "/paybid/(tabs) : index, wallet, transfers, auctions, earnings, account, profile (7 onglets)",
         "Le spec veut 3 onglets (Accueil / Mon Agence-Mon Activité / Profil) + 2 soldes guichet dans l'en-tête"],
        ["SF-PB-04/05 Dépôt", "/paybid/cash-recharge, /paybid/cash, /paybid/cashbox/[id], /paybid/scan",
         "Flux QR agent→client fonctionnel ✅"],
        ["SF-PB-06 Retrait", "/paybid/agency/cashout, /paybid/scan",
         "Vérifier refus si caisse insuffisante + instruction de remise"],
        ["SF-PB-08/09 Transferts", "/paybid/(tabs)/transfers, /paybid/auctions, /paybid/transfer/[id]",
         "Enchères visibles côté agent OK ; vérification bénéficiaire à spécifier (O-14)"],
        ["SF-PB-10/11 Guichets", "/paybid/agency/guichets, /paybid/float, /paybid/movements",
         "Ajouter solde espèces (caisse) distinct du float"],
        ["SF-PB-12/13 Réseau", "/paybid/agency-ops, /paybid/agency/*",
         "Vérifier « créé par » ≠ zone, parent obligatoire agent mobile, filtrage par périmètre"],
        ["SF-PB-14 Activité", "/paybid/(tabs)/earnings", "Indicateurs à définir (O-16)"],
        ["SF-PB-15 Candidature", "/paybid/signup", "Existe mais dépôt pièces KYC/KYB + validation Conformité à compléter"],
    ],
    widths=[1.5, 2.9, 3.0],
)

# ---- 1.5 Console ----
h2("1.5 Console interne — les 5 panels")
table(
    ["Panel", "Contenu clé", "Statut"],
    [
        ["PN-1 Super Admin", "Comptes internes et rôles, paramètres globaux versionnés, feature flags contrôlés, référentiels, journal des actions", "✅"],
        ["PN-2 Conformité", "Catalogue pays (actif/restreint/bloqué), paliers KYC, dossiers KYC, alertes sanctions/PEP/surveillance, exports réglementaires", "✅"],
        ["PN-3 Finance", "Barème frais + marge FX (double validation, versionné), taxes par pays, ledger, floats, rapprochement PSP/banques, rapports", "✅"],
        ["PN-4 SAV", "Files Client et Agent SÉPARÉES ; volume, dossiers attribués, statut pause ; prochain dossier auto ; répondre/résoudre/escalader ; appel interne après 2-5 min", "✅"],
        ["PN-5 Manager", "Interface DISTINCTE du SAV : escalades (réclamations, litiges float, créations d'agence), répondre/valider/complément, disponibilité", "✅"],
        ["PN-6 à PN-12", "PayBid web + SendBid web : contenu à spécifier en atelier (D-10)", "⚪"],
    ],
    widths=[1.5, 4.7, 0.7],
)

# ---- 1.6 Éléments transverses ----
h2("1.6 Éléments visuels transverses")
table(
    ["Réf.", "Élément", "Statut"],
    [
        ["12.3", "Stepper 4 états du paiement carte : « Débit en cours » → « Débit réussi » → « Crédit du compte » → « Paiement en cours » (états réels PSP)", "⬜"],
        ["SB-07", "Messages séquencés sans ressaisie ; un délai/échec PSP n'affiche JAMAIS une réussite", "🟡"],
        ["MSG-01→31", "Catalogue de 31 messages utilisateur externalisés (champs, PIN, QR, plafonds, pays, droits…)", "🟡"],
        ["NOT-01→18", "Catalogue de 18 notifications (inscription, KYC, transfert, paiement, guichet, assignation, SAV, appel) ; aucun PIN/jeton/donnée sensible ; repli WebSocket/SSE", "🟡"],
        ["ST-01→06", "États affichés cohérents avec le serveur : transfert, opération guichet, demande, KYC, réclamation, acteur/appareil", "🟡"],
        ["DL-01", "Page /download : version, taille, empreinte SHA-256 du fichier + empreinte du certificat, instructions localisées, domaine officiel visible", "🟡"],
        ["15.5", "Avertissement « ne télécharger que depuis le site officiel » ; QR officiel de téléchargement", "⬜"],
    ],
    widths=[0.9, 5.0, 0.9],
)

h2("1.7 Écrans existants hors périmètre ou à reléguer (allègement D1-02)")
para("L'app contient des écrans qui ne figurent pas dans les fiches SFD. Le cahier demande de conserver "
     "chaque fonctionnalité existante accessible, mais reléguée en second niveau si elle n'est pas cœur métier.",
     italic=True, size=9.5)
table(
    ["Écran(s) actuel(s)", "Nature", "Recommandation"],
    [
        ["/loyalty, /profile-loyalty, /referral, /ratings", "Fidélité, parrainage, notation",
         "Fonctions non prioritaires : à reléguer dans Profil ou derrière feature flag (à valider avec le boss)"],
        ["/scheduled-transfers", "Transferts programmés", "Fonction rare : second niveau dans Gestion des transferts"],
        ["/sessions, /security, /notifications-settings, /preferences", "Paramètres/sécurité", "Regrouper dans Profil → Paramètres"],
        ["/admin/* (users, agents, transfers, reconciliation)", "Administration interne DANS l'app client",
         "⚠️ Violation de la séparation des univers (6.1) : à sortir de SendBid — l'admin relève de la Console interne web"],
        ["/agent/*, /partner/*", "Écrans réseau dans l'app client",
         "⚠️ Même problème : ces fonctions appartiennent à PayBid"],
        ["/landing, /landing/paybid, /welcome, /onboarding", "Pages d'entrée/marketing",
         "OK mais : site vitrine doit être hébergé SÉPARÉMENT de l'app web (SB-14)"],
        ["/paybid/* dans le même bundle", "Univers agent compilé dans l'app client",
         "Séparation logique acceptable si jetons/routes strictement séparés ; distribution distincte à étudier (D-10)"],
        ["/pickup, /verify-transfer, /contact", "Utilitaires", "Conserver, accès via les parcours concernés"],
    ],
    widths=[2.3, 2.2, 3.0],
)

doc.add_page_break()

# =====================================================================
# PARTIE 2 — FONCTIONNALITÉS
# =====================================================================
h1("PARTIE 2 — NOUVELLES FONCTIONNALITÉS")

h2("2.1 Compte, accès et identité")
table(
    ["Réf.", "Fonctionnalité", "Statut"],
    [
        ["SB-01", "Inscription : e-mail vérifié AVANT le téléphone ; pas de KYC au premier écran ; pas d'inscription Google ; preuve conservée", "🟡"],
        ["SB-02", "Lien de bienvenue → ouvre l'app si installée, sinon /download adapté à l'appareil ; contexte conservé web→mobile", "🟡"],
        ["SB-03", "KYC différé : déclenché par notification/seuil pays ; capture VIDÉO de la pièce avec contrôle du vivant (pas de simple upload)", "🟡"],
        ["RG-01", "« Numéro SendBid » : identifiant unique généré, non modifiable, seul terme utilisé", "⬜"],
        ["RG-02", "PIN 6 chiffres : vérificateur Argon2id, 5 essais puis blocage progressif, jamais en clair/log/lien", "✅"],
        ["RG-03", "Sessions/jetons SendBid et PayBid STRICTEMENT séparés ; verrouillage progressif", "✅"],
        ["RG-16", "Liens d'activation/KYC/suivi : signés, limités (24 h), non réutilisables ; aucune opération financière depuis un simple lien", "🟡"],
        ["D-07", "PIN exigé à « Confirmer le paiement » (à confirmer)", "🟡"],
    ],
    widths=[0.8, 5.0, 0.9],
)

h2("2.2 Wallet et alimentation (wallet-first)")
table(
    ["Réf.", "Fonctionnalité", "Statut"],
    [
        ["SB-04", "Tout transfert est débité du wallet — jamais de paiement carte direct sans passage comptable par le wallet", "✅"],
        ["SB-05", "Recharge par les moyens du pays : carte, Orange Money, MTN, espèces VIA AGENT (jamais en autonomie) ; moyen indisponible non présenté", "🟡"],
        ["SB-05", "Champ facultatif « Rajouter un montant pour de futurs transferts » ; vide = seul le requis est prélevé", "⬜"],
        ["SB-06", "Solde insuffisant → choix « Recharger par carte » OU « Passer chez un agent » (hold paramétrable, sans mouvement de fonds)", "🟡"],
        ["SB-07", "Séquence carte : débit carte → crédit wallet → paiement transfert, états réels PSP, idempotent", "🟡"],
        ["D1-09", "« Créditer compte client » vit dans PayBid — recharge espèces retirée de SendBid", "✅"],
        ["PAR-20", "Feature flags : sources dépôt carte/OM/MTN désactivées au lancement (espèces seules)", "🟡"],
    ],
    widths=[0.8, 5.0, 0.9],
)

h2("2.3 Transfert international et assignation d'agent")
table(
    ["Réf.", "Fonctionnalité", "Statut"],
    [
        ["SB-16", "Parcours en 2 écrans max (réf. TapTapSend/Sendwave) ; conversion immédiate ; préfixe bénéficiaire contrôlé vs pays", "🟡"],
        ["SB-16", "Résumé = un seul terme « Frais » + dépliant détail ; MOTIF obligatoire ; taux figé à la confirmation", "🟡"],
        ["PB-17", "Après paiement : diffusion aux agents éligibles (zone, mode, float, dispo) ; fenêtre 2 min 50 paramétrable ; UN SEUL agent assigné ; client ne voit jamais la mise en concurrence", "🟡"],
        ["SB-08", "Fonds réservés tant qu'aucun agent ; à l'échéance sans agent → règle D-04 (prolonger / notifier / annuler avec recrédit) — OUVERTE", "⚪"],
        ["SB-08", "« Poursuivre » devient « Suivre le transfert » après assignation ; position agent avec consentement seulement", "🟡"],
        ["C6/D-09", "Règle d'attribution entre agents (premier arrivé ou critères) — OUVERTE", "⚪"],
        ["SB-09", "Modes de remise par pays : espèces-agent / compte bancaire / wallet mobile ; recharge wallet d'un tiers si pays l'autorise ; PAS de crédit téléphonique", "🟡"],
    ],
    widths=[0.8, 5.0, 0.9],
)

h2("2.4 QR codes (deux types)")
table(
    ["Réf.", "Fonctionnalité", "Statut"],
    [
        ["QR-01", "QR transactionnel : signé, temporaire (TTL 2-5 min paramétrable), usage unique, lié à opération+montant+source+guichet ; aucune donnée perso en clair ; falsifié/expiré/réutilisé = refus", "✅"],
        ["QR-02", "QR de profil : durable, référence opaque, sans montant ni pouvoir de débit, régénérable/révocable ; anti-énumération ; lisible caméra ou image importée", "🟡"],
        ["C4", "Le QR REMPLACE le lien de paiement comme moyen de transmission", "🟡"],
        ["6.3", "Contrat d'interface SendBid↔PayBid versionné : qr_scanned, client_confirmed, agent_finalized, transfer_dispatched, agent_accepted, assignment_expired ; jetons à usage unique ; idempotence", "🟡"],
    ],
    widths=[0.8, 5.0, 0.9],
)

h2("2.5 Opérations de guichet (toujours initiées par l'agent)")
table(
    ["Réf.", "Fonctionnalité", "Statut"],
    [
        ["PB-03", "Dépôt : agent saisit montant + source → QR ; AUCUNE saisie du numéro client (l'agent ne sait pas qui est en face)", "✅"],
        ["PB-04", "Finalisation : client scanne + confirme PIN → identité client affichée côté agent → agent finalise (sans 2e PIN) ; récap identique des deux côtés", "✅"],
        ["PB-05", "Float du GUICHET contrôlé serveur à la réservation/finalisation ; float insuffisant = refus sans écriture ; réservations libérées à expiration", "✅"],
        ["PB-15", "Retrait : agent initie → client scanne + PIN → agent finalise + remet espèces ; écritures : débit wallet client → crédit float guichet ; refus si wallet ou caisse insuffisant", "🟡"],
        ["PB-16", "Encaissement = paiement d'un transfert au bénéficiaire : vérifier référence → valider → remettre espèces (à spécifier, D-12)", "⚪"],
        ["12.3", "Deux soldes par guichet : Solde espèces (caisse physique) + Solde portefeuille (float)", "⬜"],
        ["12.3", "Commerce sans guichet : wallet propre débité ; agent mobile : soldes de son parent (O-20)", "⚪"],
    ],
    widths=[0.8, 5.0, 0.9],
)

h2("2.6 Envois et paiements entre clients (gratuits)")
table(
    ["Réf.", "Fonctionnalité", "Statut"],
    [
        ["SB-18", "Envoi interne par scan du QR de profil : gratuit, destinataire affiché avant validation, PIN obligatoire", "🟡"],
        ["SB-10", "Demande de paiement : montant saisi par le bénéficiaire ; QR affiché/partagé image ; payeur ciblé par QR profil / numéro SendBid / contact → notification", "🟡"],
        ["SB-10", "Réception : formulaire prérempli en lecture seule ; « Payer » + PIN ou « Refuser » ; un simple clic ne suffit JAMAIS", "🟡"],
        ["ST-03", "États de la demande : créée, vue, payée, refusée, expirée, annulée ; annulable tant que non payée ; demande expirée = aucune écriture", "🟡"],
        ["PAR-10", "Durée d'une demande à distance à décider (Sécurité) — peut dépasser le TTL du QR", "⚪"],
    ],
    widths=[0.8, 5.0, 0.9],
)

h2("2.7 Contacts et chat")
table(
    ["Réf.", "Fonctionnalité", "Statut"],
    [
        ["SB-19", "« Mes contacts » dans le Wallet ; enregistrement par scan/import QR de profil ; lancer un envoi depuis un contact", "🟡"],
        ["RG-17", "Contact bloqué : ne peut ni écrire ni demander de paiement ; refus d'enregistrer ne bloque pas un paiement", "⬜"],
        ["SB-19", "Chat : texte ≤1000 car., horodatage, partage de QR de demande, signalement, blocage ; bandeau anti-fraude PIN ; conservation paramétrée (Conformité)", "⬜"],
        ["D-06", "Création automatique d'une conversation lors d'un transfert : désactivée tant que non décidée", "⚪"],
    ],
    widths=[0.8, 5.0, 0.9],
)

h2("2.8 Réseau de distribution")
table(
    ["Réf.", "Fonctionnalité", "Statut"],
    [
        ["5.2", "Hiérarchie : Partenaire (zone) → Super agent (1..n agences, rattachement NON obligatoire) → Agence → Guichets ; Commerce indépendant ; Agent mobile avec parent obligatoire (agence/commerce/partenaire)", "🟡"],
        ["PB-06", "Guichets : création/suspension/clôture par le responsable d'agence ; un guichetier ne crée ni ne supprime (refus serveur)", "✅"],
        ["PB-07", "Affectations guichetier↔guichet non permanentes, historisées (début, fin, auteur) ; droits liés à l'affectation active", "🟡"],
        ["PB-08", "Partenaire : crée les acteurs autorisés de sa zone, « créé par » ≠ « zone de supervision », 1er niveau de dépannage ; accès hors zone refusé + audité", "🟡"],
        ["PB-09/10", "Super agent : plusieurs agences, SAV propre ; SendBid peut créer une agence indépendante (origine conservée)", "🟡"],
        ["PB-11", "Commerce : agent indépendant sans guichet, peut avoir des agents mobiles ; agent mobile sans parent valide = refusé", "🟡"],
        ["PB-13", "Onboarding agent : formulaire + pièces KYC/KYB + instruction Conformité + activation ; aucune opération avant approbation", "⬜"],
        ["PB-02", "Liaison d'appareil : clé crypto + attestation Android, WebAuthn web ; restriction IP/réseaux d'agence ; détection VPN/proxy ; révocation et réenrôlement audités", "⬜"],
    ],
    widths=[0.8, 5.0, 0.9],
)

h2("2.9 Support, réclamations et escalade")
table(
    ["Réf.", "Fonctionnalité", "Statut"],
    [
        ["SB-11", "Réclamation client : zone + sujet (liste + Autre) + description ; identifiant unique + horodatage ; file Client du SAV ; e-mail de confirmation", "🟡"],
        ["SB-12", "Réponse consultable ; clôture automatique après délai paramétré (7 j VT) annoncé dans les règles ; trace d'audit", "🟡"],
        ["CI-04", "SAV : files Client/Agent séparées ; prochain dossier auto à la connexion ; pause sans attribution ; réponses notifiées", "✅"],
        ["CI-05", "Escalade motivée → Manager (interface distincte) : répondre/valider/demander complément ; conseiller reprend et clôture", "✅"],
        ["12.3", "« Joindre Manager (N+1) » + « Appel interne » déverrouillé après 2-5 min sans réponse (PAR-15) ; managers en ligne listés", "🟡"],
        ["O-21", "Routage tickets réseau : niveau de proximité (partenaire / SAV super agent) puis file Agent Direction si non résolu (à confirmer)", "⚪"],
        ["PB-14", "Contenus d'aide PayBid séparés de SendBid", "🟡"],
    ],
    widths=[0.8, 5.0, 0.9],
)

h2("2.10 Tarification, KYC et pays")
table(
    ["Réf.", "Fonctionnalité", "Statut"],
    [
        ["C2/RG-05", "« Frais » = coût total, terme unique ; dépliant « Voir le détail » (service + marge FX + taxes) ; « commission » = terme interne Finance", "🟡"],
        ["11.2", "Barème versionné avec chaque opération (audit + réclamations) ; taxes par pays validées, aucune « à vérifier » activable", "🟡"],
        ["11.1", "Gratuité envoi interne (décidé) ; dépôt agent proposé 0 % ; autres fourchettes indicatives non approuvées ; cible 3-4 %", "🟡"],
        ["11.1", "Répartition 40/15/25/12/8 mentionnée mais bénéficiaires non fournis → à annexer avant L7", "⚪"],
        ["11.3", "Paliers KYC : 0 = email+tel (≈150 € cumulés) ; 1 = vidéo pièce + vivant (≈2 200/6 000/19 000) ; 2 = domicile + origine fonds (≈43 000 sous revue) — valeurs benchmark NON activables sans Conformité", "🟡"],
        ["RG-13", "Catalogue pays : inactif par défaut ; activation = Juridique + KYC + tarifs + remise + intégrations testées ; pays bloqué = transfert refusé serveur", "🟡"],
        ["RG-13", "Le téléphone du client détermine son pays ; le préfixe du bénéficiaire doit correspondre au pays de destination", "🟡"],
        ["PAR-16/17", "Plafonds et barème : paramètres externalisés, versionnés, approuvés — aucun seuil réglementaire codé en dur", "🟡"],
    ],
    widths=[0.9, 5.0, 0.9],
)

h2("2.11 Ledger, sécurité et conformité")
table(
    ["Réf.", "Fonctionnalité", "Statut"],
    [
        ["FIN-01", "Ledger en double entrée : chaque mouvement équilibré ; écriture validée JAMAIS supprimée/modifiée ; correction = écriture inverse liée ; identifiant + corrélation + horodatage", "✅"],
        ["RG-08", "Idempotence : tout événement rejoué (client_confirmed, agent_finalized, agent_accepted, retour PSP) = aucun mouvement supplémentaire", "✅"],
        ["13.1", "PIN Argon2id ; mots de passe hachés ; secrets via gestionnaire/KMS ; rotation documentée ; AUCUN secret dans le dépôt", "🟡"],
        ["13.2", "RBAC par rôle + univers + portée ; le serveur contrôle chaque route (masquer un bouton ≠ autorisation) ; jeton PayBid ≠ SendBid et inversement", "✅"],
        ["13.3", "Audit append-only/WORM : acteur, action, date, appareil, IP, résultat ; JAMAIS de PIN/PAN/secret/jeton/document d'identité dans les logs", "🟡"],
        ["CMP-01", "Filtrage sanctions/PEP à l'inscription et avant chaque transfert ; fournisseur abstrait + mode mock ; alertes → panel Conformité", "🟡"],
        ["CMP-02", "Surveillance : règles paramétrables (montant, vélocité, fractionnement, pays à risque) ; seuils versionnés avec approbateur", "🟡"],
        ["CMP-03", "Travel Rule : donneur d'ordre + bénéficiaire + motif rattachés ; registre des agents ; exports contrôlés par Conformité", "🟡"],
        ["13.5", "Protection données : référent désigné, registre des traitements, loi 2024/017 (APDP Cameroun), minimisation chat/contacts/géoloc/pièces, matrice des transferts transfrontaliers", "⬜"],
        ["13.6", "Modélisation des menaces ; SAST/dépendances/secrets en pipeline ; DAST + pentest avant prod ; aucune vulnérabilité critique non traitée", "⬜"],
    ],
    widths=[0.9, 5.0, 0.9],
)

h2("2.12 Distribution et intégrations")
table(
    ["Réf.", "Fonctionnalité", "Statut"],
    [
        ["DL-01", "APK signé sur le domaine officiel (HTTPS+HSTS) ; /download affiche version, taille, SHA-256, empreinte du certificat ; vérif signature + anti-rollback ; enregistrement Android Developer Verification", "🟡"],
        ["DL-02", "iOS : distribution web UE seulement après autorisation Apple (feature flag OFF) ; PWA installable « Ajouter à l'écran d'accueil » + WebAuthn ; liens profonds reprenant le parcours", "🟡"],
        ["15.5", "Domaine officiel unique par univers + QR officiel ; veille faux APK/domaines frauduleux ; repli WebSocket/SSE si notifications Google absentes", "⬜"],
        ["12.4", "Intégrations : PSP carte (tokenisation, 3DS, webhooks, réconciliation) ; OM + MTN Mobile Money ; banques ; prestataire KYC vidéo ; e-mail/SMS/push ; sanctions/PEP ; cartographie consentie ; appel interne", "🟡"],
        ["4.2", "Exclusions confirmées : paiement marchand (SendBid = transfert, pas acquiring), crédit téléphonique, PayPal (ajout SFD), agréments, choix PSP définitifs, soldes réseau au-delà du float, dashboards analytiques", "—"],
    ],
    widths=[0.8, 5.0, 0.9],
)

h2("2.13 Paramètres configurables (aucun seuil en dur)")
para("Chaque paramètre est externalisé, versionné, approuvé et audité. Valeurs de travail (VT) :", italic=True, size=9.5)
table(
    ["ID", "Paramètre", "Valeur de travail", "Propriétaire"],
    [
        ["PAR-01", "TTL QR transactionnel", "2 à 5 min", "Sécurité"],
        ["PAR-02", "Fenêtre de mise en concurrence", "2 min 50", "Opérations"],
        ["PAR-03", "Durée d'un hold", "24 h (VT)", "Produit/Finance"],
        ["PAR-04", "Validité des liens (activation/KYC/suivi)", "24 h (VT)", "Sécurité"],
        ["PAR-05", "Essais PIN avant blocage progressif", "5 (VT)", "Sécurité"],
        ["PAR-06", "Durée de session par univers", "À définir", "Sécurité"],
        ["PAR-07", "Validité du taux de change affiché", "5 min (VT)", "Finance"],
        ["PAR-08", "Montant minimal d'envoi par corridor", "À définir", "Finance"],
        ["PAR-09", "Délai entre deux renvois de lien", "60 s (VT)", "Produit"],
        ["PAR-10", "Durée d'une demande de paiement à distance", "À décider", "Sécurité"],
        ["PAR-11", "Longueur max d'un message chat", "1 000 car. (VT)", "Produit"],
        ["PAR-12", "Conservation des messages chat", "À définir", "Conformité"],
        ["PAR-13", "Nouvelles tentatives KYC après refus", "3 (VT)", "Conformité"],
        ["PAR-14", "Clôture automatique d'une réclamation", "7 jours (VT)", "SAV"],
        ["PAR-15", "Délai avant appel interne manager", "2 à 5 min", "SAV/Opérations"],
        ["PAR-16", "Plafonds par palier KYC et pays", "CDC 11.3", "Conformité"],
        ["PAR-17", "Barème frais + marge FX + taxes", "CDC 11.1", "Finance"],
        ["PAR-18", "Liste des motifs d'envoi", "À définir", "Conformité"],
        ["PAR-19", "Catalogue pays / moyens / remise", "À définir", "Conformité/Ops"],
        ["PAR-20", "Feature flags (carte/OM/MTN dépôt, iOS UE, chat auto)", "Désactivés", "Super Admin"],
        ["PAR-21", "Wallet multi-devises + conversion", "Désactivé (P2)", "Direction/Finance"],
    ],
    widths=[0.8, 3.0, 1.5, 1.4],
)

h2("2.14 Décisions ouvertes à trancher (avant production)")
table(
    ["Réf.", "Décision", "Décideur"],
    [
        ["D-04 / O-01", "Sans agent dans les 2 min 50 : prolonger, notifier ou annuler avec recrédit", "Opérations/Finance"],
        ["D-05 / O-02", "Sens des écritures retrait/encaissement (lecture confirmée par doc antérieur)", "Finance"],
        ["D-06 / O-03", "Conversation automatique lors d'un transfert", "Produit/Conformité"],
        ["D-08", "Police + choix parmi les 3 propositions de design", "Chef de projet"],
        ["D-09 / O-04", "Règle d'attribution entre agents", "Opérations"],
        ["D-10 / O-05", "Existence Console + panels PN-6 à PN-12", "Direction"],
        ["D-11 / O-06", "Modes de remise affichés par pays", "Produit/Ops"],
        ["D-12 / O-07/19", "Parcours de l'encaissement", "Produit/Ops"],
        ["D-13 / O-08", "Contenu détaillé des rubriques du profil", "Produit"],
        ["O-09", "CGU + comportement si pays inactif à l'inscription", "Juridique/Conformité"],
        ["O-10", "PIN à « Confirmer le paiement » + montant en devise de réception", "Produit/Sécurité"],
        ["O-12", "Durée demande de paiement à distance", "Sécurité"],
        ["O-14", "Vérification bénéficiaire + remise + règlement agent", "Ops/Finance"],
        ["O-15", "Alimentation et réapprovisionnement du float", "Finance/Ops"],
        ["O-16", "Indicateurs de l'activité de zone", "Métier"],
        ["O-17", "Wallet multi-devises (P2)", "Direction/Finance"],
        ["O-18", "Vue consolidée de l'agence (informative)", "Opérations"],
        ["O-20", "Wallet du commerce + soldes agent mobile", "Finance/Ops"],
        ["O-21", "Routage des tickets du réseau", "SAV/Ops"],
        ["O-22", "Jalons et contenu du MVP de démonstration", "Direction"],
    ],
    widths=[1.1, 3.9, 1.7],
)

h2("2.15 Recette — scénarios bloquants (REC)")
para("34 scénarios de recette définis ; les bloquants conditionnent toute mise en production :", italic=True, size=9.5)
bullets([
    "Séparation des univers : jeton PayBid sur route SendBid et inversement → refus (REC-01/02)",
    "Périmètres réseau : partenaire hors zone, agent mobile sans parent, guichetier créant un guichet (REC-03/04/05)",
    "Finance : float insuffisant, rejeu d'événements, QR invalide, dépôt nominal, PIN requis, wallet insuffisant (REC-07→13)",
    "Conformité : pays bloqué, plafond KYC, alerte sanctions/PEP (REC-14→16)",
    "QR : expiré/falsifié/consommé (REC-09) ; envoi interne sans PIN (REC-29) ; retrait sans solde (REC-32)",
    "Assignation : aucun agent → D-04 ; deux agents simultanés → une seule assignation (REC-27/28)",
    "Résumé : un seul terme « frais », motif obligatoire, détail dépliable (REC-26)",
    "Accueil : pas de rubrique « Transfert », logo+QR+initiales+« Bonjour », français par défaut (REC-24)",
    "Logs : aucun PIN, PAN, secret, jeton, document d'identité (REC-22)",
    "Écritures : équilibrées, correction par écriture inverse (REC-23)",
    "Distribution : APK signé + anti-rollback (REC-19) ; PWA iOS + lien profond (REC-20) ; Lighthouse ≥ 90 (REC-21)",
    "Inscription : e-mail avant téléphone, aucun pop-up bloquant (REC-34)",
])

doc.add_paragraph()
para("Fin du document — Synthèse établie à partir du CDC v3.1 et de la SFD v1.0. "
     "Les statuts ✅🟡⬜⚪ reflètent l'état réel de l'implémentation au 16/11/2026 "
     "et doivent être revus à chaque livraison.", italic=True, size=9, color=GREY)

doc.save(r"C:\Users\Utilisateur\Desktop\sendbid-v02\docs\REFONTE_VUES_FONCTIONNALITES.docx")
print("OK: docs/REFONTE_VUES_FONCTIONNALITES.docx")
