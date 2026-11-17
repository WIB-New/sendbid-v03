# -*- coding: utf-8 -*-
"""Document de présentation de la refonte complète SENDBID/PAYBID — version pro."""
from docx import Document
from docx.shared import Pt, RGBColor, Inches, Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.section import WD_SECTION
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

NAVY = RGBColor(0x12, 0x2A, 0x52)
BLUE = RGBColor(0x0B, 0x5C, 0xAB)
LIGHT = "DCE9F7"
DARK_HEX = "122A52"
GREEN = RGBColor(0x1B, 0x7A, 0x3A)
ORANGE = RGBColor(0xB8, 0x6A, 0x00)
RED = RGBColor(0xB0, 0x2A, 0x2A)
GREY = RGBColor(0x66, 0x66, 0x66)

doc = Document()

# Marges
for s in doc.sections:
    s.top_margin = Cm(2); s.bottom_margin = Cm(2)
    s.left_margin = Cm(2.2); s.right_margin = Cm(2.2)

normal = doc.styles["Normal"]
normal.font.name = "Calibri"
normal.font.size = Pt(10.5)

def shade(cell, hex_color):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd"); shd.set(qn("w:val"), "clear"); shd.set(qn("w:fill"), hex_color)
    tcPr.append(shd)

def cell_text(cell, text, bold=False, size=9.5, color=None, align=None):
    cell.text = ""
    p = cell.paragraphs[0]
    p.paragraph_format.space_after = Pt(2); p.paragraph_format.space_before = Pt(2)
    if align: p.alignment = align
    r = p.add_run(text); r.bold = bold; r.font.size = Pt(size)
    if color: r.font.color.rgb = color
    return p

def band(text, sub=None):
    """Bandeau de titre pleine largeur."""
    t = doc.add_table(rows=1, cols=1)
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    c = t.rows[0].cells[0]
    shade(c, DARK_HEX)
    p = cell_text(c, text, bold=True, size=15, color=RGBColor(255, 255, 255))
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    if sub:
        p2 = c.add_paragraph()
        p2.paragraph_format.space_after = Pt(2)
        r = p2.add_run(sub); r.font.size = Pt(9.5); r.font.color.rgb = RGBColor(0xBF, 0xD4, 0xEE)
    doc.add_paragraph()

def h2(text):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(14); p.paragraph_format.space_after = Pt(6)
    r = p.add_run(text); r.bold = True; r.font.size = Pt(13); r.font.color.rgb = BLUE
    pPr = p._p.get_or_add_pPr()
    pBdr = OxmlElement("w:pBdr"); bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single"); bottom.set(qn("w:sz"), "8")
    bottom.set(qn("w:space"), "2"); bottom.set(qn("w:color"), "0B5CAB")
    pBdr.append(bottom); pPr.append(pBdr)
    return p

def h3(text):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(10); p.paragraph_format.space_after = Pt(4)
    r = p.add_run(text); r.bold = True; r.font.size = Pt(11); r.font.color.rgb = NAVY
    return p

def para(text, bold=False, italic=False, size=10.5, color=None, align=None):
    p = doc.add_paragraph()
    if align: p.alignment = align
    r = p.add_run(text); r.bold = bold; r.italic = italic; r.font.size = Pt(size)
    if color: r.font.color.rgb = color
    return p

def bullets(items, style="List Bullet", size=10):
    for i in items:
        p = doc.add_paragraph(style=style)
        r = p.add_run(i); r.font.size = Pt(size)

STATUS = {"✅": GREEN, "🟡": ORANGE, "⬜": RED, "⚪": GREY, "—": GREY}

def table(headers, rows, widths=None, status_col=None, header_size=9.5, row_size=9):
    t = doc.add_table(rows=1, cols=len(headers))
    t.style = "Table Grid"; t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, h in enumerate(headers):
        c = t.rows[0].cells[i]
        shade(c, DARK_HEX)
        cell_text(c, h, bold=True, size=header_size, color=RGBColor(255, 255, 255))
    for ri, row in enumerate(rows):
        cells = t.add_row().cells
        for i, v in enumerate(row):
            txt = str(v)
            color = None
            if status_col is not None and i == status_col:
                for k, col in STATUS.items():
                    if txt.startswith(k):
                        color = col
                        break
            cell_text(cells[i], txt, size=row_size, color=color,
                      bold=(status_col is not None and i == status_col))
            if ri % 2 == 1:
                shade(cells[i], "F2F6FB")
    if widths:
        for i, w in enumerate(widths):
            for row in t.rows:
                row.cells[i].width = Inches(w)
    doc.add_paragraph()

def screen_fiche(code, name, obj, content, status, status_txt):
    """Fiche écran stylée."""
    t = doc.add_table(rows=1, cols=1)
    t.style = "Table Grid"
    c = t.rows[0].cells[0]
    shade(c, LIGHT)
    p = cell_text(c, f"{code} — {name}", bold=True, size=10.5, color=NAVY)
    p.paragraph_format.space_after = Pt(1)
    c2 = t.add_row().cells[0]
    c2.text = ""
    p = c2.paragraphs[0]; p.paragraph_format.space_after = Pt(3)
    r = p.add_run("Objet : "); r.bold = True; r.font.size = Pt(9)
    r = p.add_run(obj); r.font.size = Pt(9)
    p = c2.add_paragraph(); p.paragraph_format.space_after = Pt(3)
    r = p.add_run("Contenu : "); r.bold = True; r.font.size = Pt(9)
    r = p.add_run(content); r.font.size = Pt(9)
    p = c2.add_paragraph()
    r = p.add_run("Statut : "); r.bold = True; r.font.size = Pt(9)
    col = STATUS.get(status[0], GREY)
    r = p.add_run(f"{status} {status_txt}"); r.bold = True; r.font.size = Pt(9); r.font.color.rgb = col
    doc.add_paragraph()

# =========================================================================
# PAGE DE GARDE
# =========================================================================
for _ in range(3):
    doc.add_paragraph()
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("SENDBID / PAYBID"); r.bold = True; r.font.size = Pt(34); r.font.color.rgb = NAVY
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("REFONTE COMPLÈTE DE L'APPLICATION"); r.bold = True; r.font.size = Pt(18); r.font.color.rgb = BLUE
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("Interfaces · UI/UX · Fonctionnalités · Logique métier"); r.font.size = Pt(13); r.italic = True

doc.add_paragraph()
t = doc.add_table(rows=1, cols=1); t.alignment = WD_TABLE_ALIGNMENT.CENTER
c = t.rows[0].cells[0]; shade(c, "0B5CAB")
cell_text(c, "Document de présentation — Refonte visuelle et fonctionnelle",
          bold=True, size=11, color=RGBColor(255, 255, 255), align=WD_ALIGN_PARAGRAPH.CENTER)

doc.add_paragraph()
info = [
    ("Version", "1.0 — Novembre 2026"),
    ("Sources", "Cahier des charges v3.1 · Spécifications fonctionnelles détaillées (SFD) v1.0 · Compte rendu de réunion (arbitrages C1–C10)"),
    ("Périmètre", "SendBid (clients) · PayBid (agents) · Console interne"),
    ("Statut", "Document de travail — présentation de la refonte"),
]
t = doc.add_table(rows=0, cols=2); t.style = "Table Grid"; t.alignment = WD_TABLE_ALIGNMENT.CENTER
for k, v in info:
    cells = t.add_row().cells
    shade(cells[0], LIGHT)
    cell_text(cells[0], k, bold=True, size=10, color=NAVY)
    cell_text(cells[1], v, size=10)
for row in t.rows:
    row.cells[0].width = Inches(1.4); row.cells[1].width = Inches(4.8)

doc.add_page_break()

# =========================================================================
# 1. VUE D'ENSEMBLE
# =========================================================================
band("1 · VUE D'ENSEMBLE", "L'écosystème refondu en trois univers")

para("La refonte restructure l'écosystème autour de deux applications métier clairement "
     "séparées, adossées à un backend commun, plus une console de pilotage interne :")

table(
    ["Univers", "Pour qui", "Rôle après refonte"],
    [
        ["SENDBID", "Clients et bénéficiaires",
         "Application épurée : envoyer de l'argent en 2 écrans, wallet au centre, "
         "paiements entre clients par QR, suivi en temps réel"],
        ["PAYBID", "Agents, guichetiers, agences, commerces, partenaires",
         "Outil de caisse et de réseau : dépôts/retraits par QR initiés par l'agent, "
         "float par guichet, assignation des transferts"],
        ["CONSOLE INTERNE", "Équipes de l'entreprise",
         "5 panels : Super Admin, Conformité, Finance, SAV, Manager — pilotage, "
         "contrôle et traitement des escalades"],
    ],
    widths=[1.3, 1.9, 3.6],
)

h2("Principes directeurs de la refonte")
bullets([
    "Simplicité : moins d'écrans, moins de champs — le cœur métier d'abord (2 écrans max de l'accueil au paiement).",
    "Séparation stricte : aucun jeton SendBid n'ouvre une route PayBid et inversement ; l'admin sort de l'app client.",
    "Tout paiement de guichet par QR signé, temporaire, à usage unique — initié par l'agent, validé par le client (PIN).",
    "Wallet-first : tout transfert est financé par le wallet ; aucun débit carte direct sans passage comptable.",
    "Vérité d'état : aucun faux succès — chaque écran reflète l'état réel du serveur et du PSP.",
    "Un seul terme par notion : « Frais », « numéro SendBid », « Envoyer de l'argent ».",
])

h2("Légende des statuts")
table(
    ["Symbole", "Signification"],
    [
        ["✅", "Déjà implémenté dans l'application actuelle"],
        ["🟡", "Partiellement implémenté — à compléter ou réaligner"],
        ["⬜", "À développer"],
        ["⚪", "Bloqué par une décision ouverte (D-xx / O-xx)"],
    ],
    widths=[0.9, 5.5],
    status_col=0,
)

doc.add_page_break()

# =========================================================================
# PARTIE A — REFONTE DES VUES
# =========================================================================
band("PARTIE A · REFONTE DES INTERFACES", "UI / UX — écrans, navigation, design system")

h2("A.1 Design system (UX-01)")
table(
    ["Élément", "Règle de la refonte", "Statut"],
    [
        ["Couleurs", "Une famille de bleus, bleu foncé dominant ; SendBid / PayBid / Console différenciés par teinte et accent — jamais par une autre couleur de base", "🟡"],
        ["Propositions", "3 propositions de design livrées avant choix (décision D-08)", "⬜"],
        ["Sobriété", "Écrans et champs réduits au strict nécessaire ; libellés non spécialistes ; un seul terme par notion", "🟡"],
        ["Langue", "Textes externalisés (i18n) ; français par défaut sur le web ; décimales et dates par pays", "🟡"],
        ["Erreurs", "Explication utile + action possible ; aucune information de sécurité révélée", "🟡"],
        ["Accessibilité", "Cible WCAG 2.2 AA ; Lighthouse ≥ 90 sur l'accueil web", "⬜"],
        ["Thème", "Clair par défaut ; sombre uniquement sur choix explicite de l'utilisateur", "✅"],
    ],
    widths=[1.2, 4.9, 0.7],
    status_col=2,
)

h2("A.2 SendBid — architecture de navigation")
para("Barre à 3 onglets — confirmée par le compte rendu :", bold=True)
table(
    ["Onglet", "Contenu"],
    [
        ["🏠 Accueil", "Uniquement l'envoi d'argent : sélecteur pays, montant, conversion, bouton « Envoyer »"],
        ["💼 Wallet", "Solde + 4 actions : Ajouter · Retirer · Envoyer à une personne du réseau · Mes contacts + historique + holds"],
        ["👤 Profil", "5 rubriques : Infos personnelles · Gestion des transferts · Moyens de paiement · Infos légales · Support"],
    ],
    widths=[1.3, 5.4],
)
bullets([
    "En-tête permanent : logo, QR de profil, initiales (→ profil), « Bonjour [nom] », paramètres.",
    "Menu d'en-tête : Réclamation, Aide/FAQ, Paramètres — pas dans le corps de l'accueil.",
    "AUCUNE rubrique « Transfert » ni bouton « Recevoir » sur l'accueil (arbitrage C1).",
    "La réception passe par le QR de profil, les demandes de paiement et les notifications.",
])

h2("A.3 SendBid — les écrans clés de la refonte")

screen_fiche("SF-SB-06", "Accueil — envoi direct",
    "Accueil sobre centré sur l'envoi d'argent, type TapTapSend / Sendwave.",
    "En-tête (logo, QR profil, initiales, « Bonjour [nom] ») · sélecteur de pays de destination · "
    "devise affichée · champ « Montant envoyé » · montant reçu converti en temps réel · taux visible · "
    "bouton « Envoyer ». Pastille discrète si demande KYC/information en attente. Rien d'autre : "
    "pas d'historique, pas de rubrique Transfert, pas de bouton Recevoir.",
    "⬜", "Refonte majeure — l'accueil actuel est un dashboard riche")

screen_fiche("SF-SB-07", "Envoi — étape 1 (remise & bénéficiaire)",
    "Désigner comment et à qui l'argent est remis.",
    "Rappel pays + montant modifiable · mode de remise selon le pays (espèces chez un agent / "
    "compte bancaire / wallet mobile) · bénéficiaire connu → question « Est-ce bien lui ? » Oui/Non · "
    "inconnu → nom, prénom, téléphone (préfixe = pays, contrôlé), ville · champs corridor uniquement "
    "si requis · case « Enregistrer ce bénéficiaire ».",
    "🟡", "Le flux /transfer/new existe, à resserrer en 1 écran net")

screen_fiche("SF-SB-08", "Envoi — étape 2 (résumé & paiement)",
    "Résumé transparent avant débit.",
    "Résumé complet (bénéficiaire, mode, pays) · « Frais » = coût total unique + dépliant "
    "« Voir le détail » (service / marge de change / taxes) · taux figé à la confirmation · "
    "motif de l'envoi OBLIGATOIRE · « Confirmer le paiement » → PIN 6 chiffres. "
    "Solde insuffisant → « Recharger par carte » ou « Passer chez un agent » (hold).",
    "🟡", "Récap existant ; ajouter motif, dépliant frais, « Est-ce bien lui ? » en amont")

screen_fiche("SF-SB-09", "Traitement & suivi",
    "Suivi simple — la mise en concurrence reste invisible.",
    "« Le transfert est en cours de traitement » + référence · après assignation : bouton "
    "« Suivre le transfert » + agent assigné + canal autorisé + itinéraire · position de l'agent "
    "uniquement après consentement · échec/expiration : message + recrédit éventuel.",
    "🟡", "Le suivi existe ; les enchères/offres doivent être masquées au client")

screen_fiche("SF-SB-10", "Wallet",
    "Le centre des opérations du client.",
    "Solde issu du ledger + devise · 4 actions : « Ajouter de l'argent », « Retirer », "
    "« Envoyer à une personne du réseau », « Mes contacts » · historique paginé et filtré · "
    "rubrique « En attente » : transferts en hold reprenables avec expiration · "
    "AUCUN plafond de transfert ici (rubrique « Gestion des transferts » dans le Profil).",
    "🟡", "Wallet existant ; ajouter la rubrique « En attente » et retirer le plafond s'il y figure")

screen_fiche("SF-SB-11", "Ajouter de l'argent",
    "Créditer le wallet par les moyens du pays.",
    "Carte bancaire (enregistrées/validées) · Orange Money · MTN Mobile Money · espèces VIA AGENT "
    "(explication « présentez-vous chez un agent : il initie, vous scannez son QR ») · "
    "PAS de recharge espèces en autonomie · PAS de PayPal · champ facultatif « Rajouter un montant "
    "pour de futurs transferts » · total affiché avant validation · stepper 4 états réels PSP : "
    "« Débit en cours » → « Débit réussi » → « Crédit du compte » → « Paiement en cours ».",
    "🟡", "Espèces déjà retiré ✅ ; reste : explication agent, champ montant+, stepper, retirer PayPal")

screen_fiche("SF-SB-16", "Mon QR — QR de profil",
    "L'identité scannable du client — sans pouvoir de débit.",
    "QR de profil en grand + numéro SendBid · « Partager l'image » · « Régénérer mon QR » "
    "(PIN requis, révoque l'ancien) · « Scanner un QR » · « Importer une image » · "
    "routage intelligent : QR profil → fiche contact ; QR demande → paiement ; QR guichet → confirmation.",
    "🟡", "Écran /sbtag existant ; ajouter régénération, import image, routage par type")

screen_fiche("SF-SB-19→24", "Profil — 5 rubriques",
    "Regrouper le compte dans des rubriques claires.",
    "En-tête : initiales, nom, numéro SendBid, palier KYC, langue · Informations personnelles "
    "(e-mail/téléphone modifiables avec re-vérification) · Gestion des transferts (plafonds + "
    "consommation + « Augmenter mon plafond » + historique + bénéficiaires) · Moyens de paiement "
    "(cartes tokenisées, OM/MTN flags ; « banque » n'est pas un moyen) · Informations légales · "
    "Support.",
    "🟡", "Profil existant ; à réorganiser en 5 rubriques nettes")

screen_fiche("SF-SB-25→27", "Réclamation · Aide · Infos complémentaires",
    "Support et KYC sans encombrer l'accueil.",
    "Réclamation : zone + sujet + description (10–2000 car.) + transfert prérempli + suivi "
    "« Mes réclamations » · Aide : FAQ par thèmes, articles (dépôt espèces…), contenu CMS · "
    "Infos complémentaires : liste des demandes (KYC paliers, justificatifs) avec statut et "
    "échéance — l'accueil n'affiche qu'une pastille.",
    "🟡", "Écrans existants à aligner sur les champs spécifiés")

screen_fiche("SF-SB-27 KYC", "KYC différé — vidéo CNI",
    "Vérification d'identité après inscription, non bloquante.",
    "État civil préalable (nom, prénom, date/lieu de naissance, nationalité, n° de pièce) · "
    "capture VIDÉO de la pièce avec contrôle du vivant (pas de simple upload) · sur PC : lien/QR "
    "vers l'appareil photo du smartphone · reprise au bon écran après installation/reconnexion · "
    "résultat : statut + nouveaux plafonds affichés.",
    "🟡", "KYC existe (paliers + DIDIT) ; ajouter état civil et séquence vidéo")

h2("A.4 Autres écrans SendBid")
table(
    ["Écran", "Contenu clé", "Statut"],
    [
        ["SF-SB-01→05 Compte", "Inscription (pas de Google, CGU) · vérif e-mail PUIS téléphone (liens, pas de pop-up) · PIN 6 chiffres · connexion + mdp oublié", "🟡"],
        ["SF-SB-12 Retirer", "Explication « chez un agent » + « Scanner le QR » — le client n'initie jamais l'opération", "🟡"],
        ["SF-SB-13 Envoi interne", "Scan QR de profil → destinataire affiché → montant → « Gratuit » → PIN", "🟡"],
        ["SF-SB-14/15 Demandes", "Création : montant + payeur ciblé optionnel → QR (jamais de lien) · Réception : prérempli, « Payer » + PIN ou « Refuser »", "🟡"],
        ["SF-SB-17 Contacts", "Dans le Wallet · liste + recherche · par contact : Écrire / Envoyer / Demander / Bloquer / Supprimer", "🟡"],
        ["SF-SB-18 Conversation", "Chat ≤1000 car. · horodatage · partage de QR de demande · bandeau « Ne partagez jamais votre PIN » · Signaler/Bloquer", "🟡"],
        ["SF-SB-22 Bénéficiaires", "Liste + recherche + CRUD · raccourci « Envoyer » prérempli · confirmation au changement de numéro", "✅"],
        ["SF-SB-28 Confirmation guichet", "Scan QR agent → récap → PIN → attente finalisation → résultat identique à l'agent", "✅"],
    ],
    widths=[1.6, 4.5, 0.7],
    status_col=2,
)

h2("A.5 PayBid — architecture et écrans")
para("3 onglets (contre 7 actuellement) :", bold=True)
table(
    ["Onglet", "Contenu"],
    [
        ["🏠 Accueil", "Actions rapides : Créditer le compte client · Retrait · Encaissement (masqué tant que non spécifié) · Transferts à servir"],
        ["🏢 Mon Agence / Mon Activité", "Vue d'ensemble agence : guichets, soldes, réapprovisionnements et versements"],
        ["👤 Profil", "Informations de l'agent, paramètres du guichet"],
    ],
    widths=[2.0, 4.7],
)
para("En-tête agent permanent : nom, rôle, agence, guichet actif (sélecteur) + "
     "DEUX soldes : « Solde espèces » (caisse) et « Solde portefeuille » (float). "
     "Aucun wallet client dans PayBid.", bold=True, size=10)

table(
    ["Écran PayBid", "Contenu clé", "Statut"],
    [
        ["SF-PB-01 Connexion", "Identifiant + mot de passe + « Mot de passe oublié » + « Devenez un agent » ; communications en arrière-plan", "✅"],
        ["SF-PB-02 Enrôlement appareil", "Clé crypto + attestation Android · WebAuthn web/PWA · révocation/réenrôlement audités", "⬜"],
        ["SF-PB-04/05 Dépôt", "Guichet + montant + source (espèces seules actives) → QR → client confirme PIN → « Finaliser ». AUCUN champ numéro client", "✅"],
        ["SF-PB-06 Retrait", "Même schéma + instruction « Remettez [montant] en espèces » ; refus si caisse ou wallet client insuffisant", "🟡"],
        ["SF-PB-07 Encaissement", "Paiement d'un transfert au bénéficiaire — à spécifier (D-12), écran masqué", "⚪"],
        ["SF-PB-08/09 Transferts", "Demandes éligibles avec temps restant (2'50) + « Accepter » ; transfert assigné : bénéficiaire, montant, canal", "🟡"],
        ["SF-PB-10/11 Guichets", "CRUD réservé au responsable d'agence ; affectations guichetier↔guichet historisées", "🟡"],
        ["SF-PB-12/13 Réseau", "Acteurs filtrés par périmètre ; « créé par » ≠ zone ; parent obligatoire pour agent mobile ; compte en attente KYC/KYB", "🟡"],
        ["SF-PB-14 Activité", "Suivi de la zone du partenaire ; indicateurs à définir avec le métier", "⚪"],
        ["SF-PB-15 Devenir agent", "Candidature + pièces KYC/KYB + instruction Conformité + activation", "⬜"],
        ["SF-PB-16 Aide/tickets", "Aide propre PayBid ; file Agent ; routage proximité puis Direction (O-21)", "🟡"],
    ],
    widths=[1.7, 4.4, 0.7],
    status_col=2,
)

h2("A.6 Console interne — 5 panels")
table(
    ["Panel", "Contenu", "Statut"],
    [
        ["PN-1 Super Admin", "Comptes internes et rôles · paramètres globaux versionnés · feature flags · référentiels · journal des actions", "✅"],
        ["PN-2 Conformité", "Catalogue pays · paliers KYC · dossiers KYC · alertes sanctions/PEP/surveillance · exports réglementaires", "✅"],
        ["PN-3 Finance", "Barème frais + marge FX (double validation) · taxes par pays · ledger · floats · rapprochement · rapports", "✅"],
        ["PN-4 SAV", "Files Client et Agent séparées · prochain dossier auto · pause · répondre/résoudre/escalader · appel interne après 2–5 min", "✅"],
        ["PN-5 Manager", "Interface distincte : escalades (réclamations, litiges float, créations d'agence) · répondre/valider/complément", "✅"],
        ["PN-6→12", "Panels PayBid web et SendBid web : contenu à spécifier en atelier (D-10)", "⚪"],
    ],
    widths=[1.6, 4.5, 0.7],
    status_col=2,
)

h2("A.7 Éléments transverses d'interface")
table(
    ["Élément", "Règle", "Statut"],
    [
        ["Stepper carte", "4 états réels PSP : « Débit en cours » → « Débit réussi » → « Crédit du compte » → « Paiement en cours »", "⬜"],
        ["Messages", "Catalogue MSG-01→31 : chaque message explique + propose une action, sans révéler d'information de sécurité", "🟡"],
        ["Notifications", "Catalogue NOT-01→18 : contenu minimal, langue du destinataire, jamais de PIN/jeton/donnée sensible ; repli WebSocket/SSE", "🟡"],
        ["/download", "Version, taille, empreinte SHA-256 + empreinte du certificat, instructions localisées, avertissement « site officiel uniquement »", "🟡"],
        ["Liens", "Activation/KYC/suivi : signés, temporaires (24 h), non réutilisables ; aucune opération depuis un simple lien", "🟡"],
    ],
    widths=[1.4, 4.9, 0.7],
    status_col=2,
)

h2("A.8 Écrans existants à reléguer (allègement D1-02)")
table(
    ["Écrans actuels", "Décision de la refonte"],
    [
        ["/loyalty, /referral, /ratings, /scheduled-transfers", "Fonctions rares → second niveau (Profil / Gestion des transferts)"],
        ["/admin/*, /agent/*, /partner/*", "⚠️ Violation de la séparation des univers → à sortir de l'app client vers la Console / PayBid"],
        ["/landing, /welcome, /onboarding", "Le site vitrine doit être hébergé SÉPARÉMENT de l'app web"],
        ["/sessions, /security, /preferences, /notifications-settings", "Regroupés dans Profil → Paramètres"],
    ],
    widths=[2.8, 3.9],
)

doc.add_page_break()

# =========================================================================
# PARTIE B — FONCTIONNALITÉS
# =========================================================================
band("PARTIE B · FONCTIONNALITÉS ET LOGIQUE MÉTIER", "Règles de gestion, flux financiers, conformité")

h2("B.1 Compte, accès et identité")
table(
    ["Réf.", "Fonctionnalité", "Statut"],
    [
        ["SB-01", "Inscription : e-mail vérifié AVANT le téléphone ; aucun KYC au premier écran ; pas de Google ; preuve de vérification conservée", "🟡"],
        ["SB-02", "Lien de bienvenue → ouvre l'app installée ou /download selon l'appareil ; contexte conservé web → mobile", "🟡"],
        ["RG-01", "« Numéro SendBid » : identifiant unique, non modifiable, seul terme utilisé — visible profil, Mon QR, demandes", "⬜"],
        ["RG-02", "PIN 6 chiffres : vérificateur Argon2id, 5 essais puis blocage progressif, jamais en clair ni dans un lien/log", "✅"],
        ["RG-03", "Sessions et jetons SendBid / PayBid strictement séparés ; verrouillage progressif après échecs", "✅"],
        ["RG-16", "Liens signés, limités (24 h), non réutilisables ; aucune opération financière depuis un simple lien", "🟡"],
    ],
    widths=[0.8, 5.2, 0.7],
    status_col=2,
)

h2("B.2 Wallet et alimentation — wallet-first")
table(
    ["Réf.", "Fonctionnalité", "Statut"],
    [
        ["SB-04", "Tout transfert débité du wallet ; jamais de paiement carte direct sans passage comptable par le wallet", "✅"],
        ["SB-05", "Moyens selon pays : carte, Orange Money, MTN, espèces VIA AGENT ; moyen indisponible jamais présenté comme disponible", "🟡"],
        ["SB-05", "« Rajouter un montant pour de futurs transferts » facultatif ; total affiché avant validation", "⬜"],
        ["SB-06", "Solde insuffisant → « Recharger par carte » ou « Passer chez un agent » (hold paramétrable, aucun mouvement de fonds)", "🟡"],
        ["SB-07", "Séquence carte : débit carte → crédit wallet → paiement transfert ; états réels PSP ; idempotent (jamais de doublon)", "🟡"],
        ["D1-09", "Recharge espèces retirée de SendBid — « Créditer compte client » vit dans PayBid", "✅"],
        ["4.2", "PayPal exclu des moyens de paiement", "⬜"],
    ],
    widths=[0.8, 5.2, 0.7],
    status_col=2,
)

h2("B.3 Transfert international et assignation d'agent")
table(
    ["Réf.", "Fonctionnalité", "Statut"],
    [
        ["SB-16", "Parcours en 2 écrans maximum ; conversion immédiate ; préfixe bénéficiaire contrôlé vs pays", "🟡"],
        ["SB-16", "« Frais » = coût total + dépliant détail ; motif obligatoire ; taux figé à la confirmation (expiré → reconfirmation)", "🟡"],
        ["PB-17", "Après paiement : diffusion aux agents éligibles (zone, mode, float, disponibilité) ; fenêtre 2 min 50 paramétrable ; UN SEUL agent assigné ; mise en concurrence invisible au client", "🟡"],
        ["SB-08", "Fonds réservés tant qu'aucun agent ; échéance sans agent → décision D-04 (prolonger / notifier / annuler + recrédit)", "⚪"],
        ["SB-08", "« Suivre le transfert » après assignation ; position agent uniquement avec consentement", "🟡"],
        ["D-09", "Règle d'attribution entre agents (premier arrivé ou critères) — OUVERTE", "⚪"],
    ],
    widths=[0.8, 5.2, 0.7],
    status_col=2,
)

h2("B.4 QR codes — deux types")
table(
    ["Réf.", "Fonctionnalité", "Statut"],
    [
        ["QR-01", "Transactionnel : signé, temporaire (TTL 2–5 min), usage unique, lié à opération + montant + source + guichet ; falsifié/expiré/réutilisé = refus", "✅"],
        ["QR-02", "Profil : durable, référence opaque, sans montant ni pouvoir de débit, régénérable/révocable ; anti-énumération ; caméra ou image", "🟡"],
        ["C4", "Le QR remplace le lien de paiement comme moyen de transmission", "🟡"],
        ["6.3", "Contrat d'interface SendBid ↔ PayBid versionné : qr_scanned, client_confirmed, agent_finalized, transfer_dispatched, agent_accepted, assignment_expired — jetons uniques, idempotence", "🟡"],
    ],
    widths=[0.8, 5.2, 0.7],
    status_col=2,
)

h2("B.5 Opérations de guichet — initiées par l'agent")
table(
    ["Réf.", "Fonctionnalité", "Statut"],
    [
        ["PB-03", "Dépôt : agent = montant + source ; QR ; AUCUNE saisie du numéro client", "✅"],
        ["PB-04", "Client scanne + confirme PIN → identité affichée côté agent → agent finalise sans 2e PIN ; récap identique des deux côtés", "✅"],
        ["PB-05", "Float du GUICHET contrôlé serveur ; insuffisant = refus sans écriture ; réservations libérées à expiration", "✅"],
        ["PB-15", "Retrait : agent initie → client PIN → agent finalise + remet espèces ; débit wallet client → crédit float guichet", "🟡"],
        ["12.3", "Deux soldes par guichet : Solde espèces (caisse) + Solde portefeuille (float)", "⬜"],
        ["PB-16", "Encaissement = remise d'un transfert au bénéficiaire — à spécifier (D-12)", "⚪"],
        ["O-20", "Commerce sans guichet : wallet propre ; agent mobile : soldes de son parent — à décider", "⚪"],
    ],
    widths=[0.8, 5.2, 0.7],
    status_col=2,
)

h2("B.6 Envois et paiements entre clients — gratuits")
table(
    ["Réf.", "Fonctionnalité", "Statut"],
    [
        ["SB-18", "Envoi interne par scan QR de profil : gratuit, destinataire affiché avant validation, PIN obligatoire", "🟡"],
        ["SB-10", "Demande de paiement : QR (affiché ou partagé en image) ; payeur ciblé → notification ; AUCUN lien", "🟡"],
        ["SB-10", "Réception : prérempli lecture seule ; « Payer » + PIN ou « Refuser » ; un simple clic ne valide jamais", "🟡"],
        ["ST-03", "États : créée, vue, payée, refusée, expirée, annulée ; expirée/refusée = aucune écriture", "🟡"],
        ["PAR-10", "Durée d'une demande à distance : à décider (Sécurité)", "⚪"],
    ],
    widths=[0.8, 5.2, 0.7],
    status_col=2,
)

h2("B.7 Réseau de distribution")
table(
    ["Réf.", "Fonctionnalité", "Statut"],
    [
        ["5.2", "Partenaire (zone) → Super agent (1..n agences, rattachement non obligatoire) → Agence → Guichets ; Commerce indépendant ; Agent mobile = parent obligatoire (agence/commerce/partenaire)", "🟡"],
        ["PB-06", "Guichets : création/suspension/clôture par le responsable d'agence ; un guichetier ne crée ni ne supprime", "✅"],
        ["PB-07", "Affectations non permanentes, historisées ; droits liés à l'affectation active", "🟡"],
        ["PB-08", "Partenaire : zone de supervision ≠ « créé par » ; accès hors zone refusé + audité", "🟡"],
        ["PB-09/10", "Super agent : plusieurs agences + SAV propre ; SendBid peut créer une agence indépendante", "🟡"],
        ["PB-13", "Onboarding agent : formulaire + pièces KYC/KYB + instruction Conformité + activation ; aucune opération avant approbation", "⬜"],
        ["PB-02", "Liaison d'appareil : attestation Android + WebAuthn web ; restriction IP/réseau ; détection VPN ; révocation auditée", "⬜"],
    ],
    widths=[0.9, 5.1, 0.7],
    status_col=2,
)

h2("B.8 Support, réclamations et escalade")
table(
    ["Réf.", "Fonctionnalité", "Statut"],
    [
        ["SB-11", "Réclamation : zone + sujet + description ; identifiant unique ; file Client du SAV ; e-mail de confirmation", "🟡"],
        ["SB-12", "Réponse consultable ; clôture automatique après délai paramétré (7 j) annoncé ; trace d'audit", "🟡"],
        ["CI-04", "SAV : files Client/Agent séparées ; prochain dossier auto ; pause sans attribution", "✅"],
        ["CI-05", "Escalade motivée → Manager (interface distincte) ; réponse liée au dossier ; conseiller reprend et clôture", "✅"],
        ["PAR-15", "« Joindre Manager » + appel interne déverrouillé après 2–5 min sans réponse", "🟡"],
        ["O-21", "Routage tickets réseau : proximité (partenaire / SAV super agent) puis Direction — à confirmer", "⚪"],
    ],
    widths=[0.8, 5.2, 0.7],
    status_col=2,
)

h2("B.9 Tarification, KYC et déploiement par pays")
table(
    ["Réf.", "Fonctionnalité", "Statut"],
    [
        ["C2", "« Frais » = coût total, terme unique ; dépliant « Voir le détail » ; « commission » = interne Finance", "🟡"],
        ["11.2", "Barème versionné avec chaque opération ; taxes par pays validées ; aucune taxe « à vérifier » activable", "🟡"],
        ["11.1", "Envoi interne et dépôt agent : gratuits (décidé / proposé) ; autres fourchettes indicatives ; cible 3–4 %", "🟡"],
        ["11.1", "Répartition 40/15/25/12/8 : bénéficiaires non fournis → à annexer avant le lot L7", "⚪"],
        ["11.3", "Paliers KYC : 0 = email+tel (≈150 €) · 1 = vidéo pièce + vivant (≈2 200/6 000/19 000) · 2 = domicile + origine fonds (≈43 000 sous revue) — non activables sans Conformité", "🟡"],
        ["RG-13", "Pays inactif par défaut ; activation = Juridique + KYC + tarifs + remise + intégrations ; pays bloqué = refus serveur ; préfixe bénéficiaire = pays", "🟡"],
    ],
    widths=[0.8, 5.2, 0.7],
    status_col=2,
)

h2("B.10 Ledger, sécurité et conformité")
table(
    ["Réf.", "Fonctionnalité", "Statut"],
    [
        ["FIN-01", "Ledger en double entrée, équilibré ; écriture validée jamais supprimée/modifiée ; correction = écriture inverse liée ; identifiant + corrélation + horodatage", "✅"],
        ["RG-08", "Idempotence : tout événement rejoué = aucun mouvement ni assignation supplémentaire", "✅"],
        ["13.1", "PIN Argon2id ; secrets via gestionnaire/KMS ; aucun secret dans le dépôt", "🟡"],
        ["13.2", "RBAC rôle + univers + portée ; le serveur contrôle chaque route ; jeton PayBid ≠ SendBid", "✅"],
        ["13.3", "Audit append-only/WORM ; jamais de PIN/PAN/secret/jeton/pièce d'identité dans les logs ordinaires", "🟡"],
        ["CMP-01", "Filtrage sanctions/PEP à l'inscription et avant chaque transfert ; alertes → panel Conformité", "🟡"],
        ["CMP-02", "Surveillance : règles paramétrables (montant, vélocité, fractionnement, pays à risque) ; seuils versionnés", "🟡"],
        ["CMP-03", "Travel Rule : donneur d'ordre + bénéficiaire + motif ; registre des agents ; exports contrôlés", "🟡"],
        ["13.5", "Protection données : référent désigné, registre des traitements, loi 2024/017 (APDP), minimisation, matrice des transferts", "⬜"],
        ["13.6", "SAST/dépendances/secrets en pipeline ; DAST + pentest avant production", "⬜"],
    ],
    widths=[0.8, 5.2, 0.7],
    status_col=2,
)

h2("B.11 Distribution")
table(
    ["Réf.", "Fonctionnalité", "Statut"],
    [
        ["DL-01", "APK signé sur domaine officiel (HTTPS+HSTS) ; /download : version, taille, SHA-256, empreinte certificat ; anti-rollback ; Android Developer Verification", "🟡"],
        ["DL-02", "iOS : distribution web UE uniquement après autorisation Apple (flag OFF) ; PWA installable + WebAuthn ; liens profonds", "🟡"],
        ["15.5", "Domaine officiel unique par univers ; veille faux APK ; repli WebSocket/SSE si notifications Google absentes", "⬜"],
    ],
    widths=[0.8, 5.2, 0.7],
    status_col=2,
)

h2("B.12 Paramètres configurables — aucun seuil en dur")
table(
    ["Plage", "Paramètres", "Propriétaires"],
    [
        ["PAR-01→05", "TTL QR (2–5 min) · fenêtre assignation (2'50) · durée hold (24 h) · validité liens (24 h) · essais PIN (5)", "Sécurité · Ops · Produit"],
        ["PAR-06→10", "Sessions · validité du taux (5 min) · montant minimal corridor · délai renvoi lien (60 s) · durée demande à distance", "Sécurité · Finance · Produit"],
        ["PAR-11→15", "Longueur chat (1 000 car.) · conservation chat · tentatives KYC (3) · clôture réclamation (7 j) · délai appel interne (2–5 min)", "Produit · Conformité · SAV"],
        ["PAR-16→19", "Plafonds KYC/pays · barème frais+FX+taxes · motifs d'envoi · catalogue pays/moyens/remise", "Conformité · Finance · Ops"],
        ["PAR-20→21", "Feature flags (carte/OM/MTN dépôt, iOS UE, chat auto) · wallet multi-devises (P2, désactivé)", "Super Admin · Direction"],
    ],
    widths=[1.2, 3.7, 1.8],
)

h2("B.13 Décisions ouvertes — avant production")
table(
    ["Réf.", "Décision", "Décideur"],
    [
        ["D-04/O-01", "Sans agent dans les 2 min 50 : prolonger, notifier ou annuler avec recrédit", "Ops/Finance"],
        ["D-05/O-02", "Sens des écritures retrait/encaissement (lecture confirmée, validation Finance)", "Finance"],
        ["D-06/O-03", "Conversation automatique lors d'un transfert", "Produit/Conformité"],
        ["D-08", "Police + choix parmi les 3 propositions de design", "Chef de projet"],
        ["D-09/O-04", "Règle d'attribution entre agents", "Opérations"],
        ["D-10/O-05", "Existence Console + panels PN-6→12", "Direction"],
        ["D-11/O-06", "Modes de remise affichés par pays", "Produit/Ops"],
        ["D-12/O-07/19", "Parcours de l'encaissement (paiement au bénéficiaire)", "Produit/Ops"],
        ["D-13/O-08", "Contenu des rubriques du profil", "Produit"],
        ["O-09→O-22", "CGU/pays inactif · PIN au paiement · durée demande à distance · vérification bénéficiaire · réappro float · indicateurs zone · multi-devises · vue agence · wallet commerce · routage tickets · jalons MVP", "Divers"],
    ],
    widths=[1.2, 4.0, 1.5],
)

h2("B.14 Recette — scénarios bloquants (REC)")
bullets([
    "Séparation des univers : jeton croisé → refus serveur + événement journalisé (REC-01/02)",
    "Périmètres : partenaire hors zone · agent mobile sans parent · guichetier créant un guichet (REC-03→05)",
    "Finance : float insuffisant · rejeu d'événements · dépôt nominal · PIN requis · écriture équilibrée + inverse (REC-07→13, 23)",
    "Conformité : pays bloqué · plafond KYC · alerte sanctions/PEP (REC-14→16)",
    "QR : expiré/falsifié/consommé · envoi interne sans PIN · retrait sans solde (REC-09, 29, 32)",
    "Assignation : aucun agent → D-04 · deux agents simultanés → une seule assignation (REC-27/28)",
    "Vues : pas de rubrique « Transfert » · « frais » unique + motif + dépliant · français par défaut · Lighthouse ≥ 90 (REC-21, 24, 26)",
    "Logs : aucun PIN, PAN, secret, jeton, document d'identité (REC-22)",
    "Distribution : APK signé + anti-rollback · PWA iOS + lien profond (REC-19/20)",
    "Inscription : e-mail avant téléphone, aucun pop-up bloquant (REC-34)",
])

doc.add_paragraph()
p = doc.add_paragraph()
r = p.add_run("— Fin du document —\n")
r.italic = True; r.font.size = Pt(9); r.font.color.rgb = GREY
r = p.add_run("Synthèse établie à partir du CDC v3.1 et de la SFD v1.0, croisée avec l'état réel "
              "de l'implémentation. Les statuts sont revus à chaque livraison.")
r.italic = True; r.font.size = Pt(9); r.font.color.rgb = GREY

# Pied de page avec numéro de page
footer = doc.sections[0].footer
fp = footer.paragraphs[0]
fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = fp.add_run("SENDBID / PAYBID — Refonte complète · ")
r.font.size = Pt(8); r.font.color.rgb = GREY
fld = OxmlElement("w:fldSimple"); fld.set(qn("w:instr"), "PAGE")
fp._p.append(fld)

doc.save(r"C:\Users\Utilisateur\Desktop\sendbid-v02\docs\REFONTE_COMPLETE.docx")
print("OK: docs/REFONTE_COMPLETE.docx")
