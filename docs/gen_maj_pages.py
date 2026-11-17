# -*- coding: utf-8 -*-
"""Document de mise a jour page par page — ancienne version vs nouvelles specs.
Sources : Cahier UX/UI v1.0 (16/11), SFD v1.0, CDC v3.1, transcription reunion audio.
"""
from docx import Document
from docx.shared import Pt, RGBColor, Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

NAVY = RGBColor(0x12, 0x2A, 0x52)
BLUE = RGBColor(0x0B, 0x5C, 0xAB)
DARK_HEX = "122A52"
BLUE_HEX = "0B5CAB"
LIGHT = "DCE9F7"
GREEN = RGBColor(0x1B, 0x7A, 0x3A)
ORANGE = RGBColor(0xB8, 0x6A, 0x00)
RED = RGBColor(0xB0, 0x2A, 0x2A)
GREY = RGBColor(0x66, 0x66, 0x66)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)

doc = Document()
for s in doc.sections:
    s.top_margin = Cm(2); s.bottom_margin = Cm(2)
    s.left_margin = Cm(2); s.right_margin = Cm(2)
normal = doc.styles["Normal"]
normal.font.name = "Calibri"; normal.font.size = Pt(10.5)

def shade(cell, hex_color):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd"); shd.set(qn("w:val"), "clear"); shd.set(qn("w:fill"), hex_color)
    tcPr.append(shd)

def cell_text(cell, text, bold=False, size=9, color=None, align=None):
    cell.text = ""
    p = cell.paragraphs[0]
    p.paragraph_format.space_after = Pt(2); p.paragraph_format.space_before = Pt(2)
    if align: p.alignment = align
    r = p.add_run(text); r.bold = bold; r.font.size = Pt(size)
    if color: r.font.color.rgb = color
    return p

def band(text, sub=None):
    t = doc.add_table(rows=1, cols=1); t.alignment = WD_TABLE_ALIGNMENT.CENTER
    c = t.rows[0].cells[0]; shade(c, DARK_HEX)
    p = cell_text(c, text, bold=True, size=15, color=WHITE)
    if sub:
        p2 = c.add_paragraph(); p2.paragraph_format.space_after = Pt(2)
        r = p2.add_run(sub); r.font.size = Pt(9.5); r.font.color.rgb = RGBColor(0xBF, 0xD4, 0xEE)
    doc.add_paragraph()

def h2(text):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(14); p.paragraph_format.space_after = Pt(6)
    r = p.add_run(text); r.bold = True; r.font.size = Pt(13); r.font.color.rgb = BLUE
    pPr = p._p.get_or_add_pPr(); pBdr = OxmlElement("w:pBdr"); bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single"); bottom.set(qn("w:sz"), "8")
    bottom.set(qn("w:space"), "2"); bottom.set(qn("w:color"), "0B5CAB")
    pBdr.append(bottom); pPr.append(pBdr)

def h3(text, sub=None):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(12); p.paragraph_format.space_after = Pt(2)
    r = p.add_run(text); r.bold = True; r.font.size = Pt(11.5); r.font.color.rgb = NAVY
    if sub:
        r2 = p.add_run("   " + sub); r2.font.size = Pt(9); r2.font.color.rgb = GREY; r2.italic = True

def para(text, bold=False, italic=False, size=10.5, color=None):
    p = doc.add_paragraph()
    r = p.add_run(text); r.bold = bold; r.italic = italic; r.font.size = Pt(size)
    if color: r.font.color.rgb = color
    return p

ACTION_COLORS = {"RETIRER": "FDECEC", "REMPLACER": "FFF4DE", "AJOUTER": "E8F5EC", "GARDER": "EDF3FB"}
ACTION_TEXT = {"RETIRER": RED, "REMPLACER": ORANGE, "AJOUTER": GREEN, "GARDER": BLUE}

def change_table(rows):
    """rows = [(action, element, detail, statut)]"""
    t = doc.add_table(rows=1, cols=4)
    t.style = "Table Grid"; t.alignment = WD_TABLE_ALIGNMENT.CENTER
    hdr = t.rows[0].cells
    for i, txt in enumerate(["Action", "Element", "Description / lien ancien -> nouveau", "Statut"]):
        cell_text(hdr[i], txt, bold=True, size=9, color=WHITE)
        shade(hdr[i], BLUE_HEX)
    widths = [Cm(2.4), Cm(4.4), Cm(7.6), Cm(2.6)]
    for row_data in rows:
        action, element, detail, statut = row_data
        row = t.add_row().cells
        shade(row[0], ACTION_COLORS.get(action, "FFFFFF"))
        cell_text(row[0], action, bold=True, size=8.5, color=ACTION_TEXT.get(action))
        cell_text(row[1], element, size=9, bold=True)
        cell_text(row[2], detail, size=9)
        sc = {"✅": GREEN, "🟡": ORANGE, "⬜": GREY, "⚪": RED}.get(statut[0] if statut else "", GREY)
        cell_text(row[3], statut, size=8.5, color=sc)
    for r in t.rows:
        for i, w in enumerate(widths):
            r.cells[i].width = w
    doc.add_paragraph()

# ===================== PAGE DE GARDE =====================
for _ in range(5): doc.add_paragraph()
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("SENDBID / PAYBID"); r.bold = True; r.font.size = Pt(28); r.font.color.rgb = NAVY
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("Document de mise a jour — page par page"); r.font.size = Pt(17); r.font.color.rgb = BLUE
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("Ancienne version des applications -> Nouvelles specifications\nRetirer / Remplacer / Ajouter"); r.font.size = Pt(11); r.font.color.rgb = GREY
doc.add_paragraph()
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("Sources analysees :\n• Cahier de specifications UX/UI v1.0 (16 novembre 2026) — document le plus recent\n• Specifications fonctionnelles detaillees (SFD) v1.0\n• Cahier des charges v3.1 (14 novembre 2026)\n• Transcription de la reunion de direction (dictation audio) — prevaut sur le reste"); r.font.size = Pt(10); r.font.color.rgb = GREY
doc.add_paragraph()
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("Legende des statuts :  ✅ deja applique dans l'app   🟡 partiel   ⬜ a faire   ⚪ bloque par decision")
r.font.size = Pt(9); r.font.color.rgb = GREY
doc.add_page_break()

# ===================== NOTE DE LECTURE =====================
band("COMMENT LIRE CE DOCUMENT")
para("Pour chaque page de l'ancienne version, les modifications sont classees en 4 types :")
para("RETIRER = element de l'ancienne version qui ne doit plus apparaitre.", color=RED)
para("REMPLACER = element ancien remplace par un nouvel element decrit.", color=ORANGE)
para("AJOUTER = element nouveau sans equivalent dans l'ancienne version.", color=GREEN)
para("GARDER = element conserve tel quel (fonctionnalite validee).", color=BLUE)
para("Regle de priorite : la derniere reunion (dictation audio) prevaut sur les documents anterieurs. "
     "Les modifications non rattachables a une page precise sont signalees dans la section 4.", italic=True, size=9.5, color=GREY)
doc.add_page_break()

# ===================== SECTION SENDBID =====================
band("SECTION 1 — SENDBID (application client)", "Dans l'ordre du parcours utilisateur")

h2("1.1 Page Accueil  (route : /(tabs)/index)")
change_table([
    ("RETIRER", "Carte bleue portefeuille (CTA wallet)", "La grosse carte bleue avec le solde disparait de l'accueil. Le solde reste visible dans une fine barre 'Solde disponible' qui ouvre l'onglet Wallet (decision boss, dictee).", "✅ fait"),
    ("RETIRER", "CTA 'Nouveau transfert'", "Le bouton degrade qui ouvrait le parcours disparait : le formulaire EST sur l'accueil.", "✅ fait"),
    ("RETIRER", "Grille 'Services' (7 raccourcis)", "SBTag, beneficiaires, moyens de paiement, KYC, support, limites, caps : retires de l'accueil — accessibles via Profil/Wallet.", "✅ fait"),
    ("RETIRER", "Action 'Recevoir' sur l'accueil", "SEN-05 : 'Aucune action Recevoir sur l'accueil'. L'acces a la reception passe par le QR de profil et le Wallet. (Le bouton rapide 'Recevoir' doit etre retire de la barre d'actions secondaires.)", "⬜ a faire"),
    ("RETIRER", "Onglet 'Transferts' dans la barre", "SEN-05 : 'Aucun onglet Transfert'. La navigation reste Accueil / Wallet / Profil ; l'historique vit dans Profil > Gestion des transferts.", "✅ fait"),
    ("RETIRER", "Pop-ups KYC et verification", "KycPopup, rappel quotidien, splash auto post-1ere connexion : plus aucune fenetre automatique (SEN-02 : 'Aucun pop-up bloquant').", "✅ fait"),
    ("REMPLACER", "Dashboard riche -> formulaire 'Envoyer de l'argent'", "La zone centrale devient le formulaire d'envoi : selecteur de pays (drapeau + nom), champ 'Vous envoyez' (devise wallet fixe), champ 'Le beneficiaire recoit' (devise variable selon pays), taux de change affiche, bouton 'Envoyer' unique. C'est l'action principale de l'accueil (SEN-05 + dictation).", "✅ fait"),
    ("AJOUTER", "Bandeaux d'alerte en haut de page", 'Alertes verification (email/telephone) et KYC affichees en bandeau en tete de page, defilant avec le contenu — au lieu des pop-ups. Clic "Verifier" ouvre le formulaire OTP.', "✅ fait"),
    ("AJOUTER", "QR de profil dans l'en-tete", "SEN-05 : l'en-tete doit contenir logo + QR de profil + initiales + 'Bonjour [nom]'. L'icone QR ouvre le QR durable partageable (SEN-13).", "⬜ a faire"),
    ("GARDER", "Banniere 'transfert recu'", "Conservee : argent en attente de retrait affiche en priorite.", "✅ fait"),
    ("GARDER", "'Mes dernieres operations' (3 lignes)", "Non mentionne par SEN-05 qui veut une seule action principale. Conserve pour l'instant — a valider : garder en bas de page ou reléguer dans Gestion des transferts.", "⚪ decision"),
])

h2("1.2 Page Envoi — etape de configuration  (route : /transfer/new)")
change_table([
    ("RETIRER", "Selecteur de pays + champs de montants", "SEN-09 : le pays et le montant sont choisis sur l'accueil et NE SONT PAS redemandes. Remplaces par un rappel compact non editable (pays, devise, montant).", "🟡 partiel (prefill fait, champs encore editables)"),
    ("RETIRER", "Libelle 'Etape 1/3'", "Le parcours passe de 3 a 2 etapes : 'Etape 1/2 — Beneficiaire et montant' affiche en tete.", "✅ fait"),
    ("REMPLACER", "Formulaire complet -> mode de remise + beneficiaire", "SEN-09 : cette etape ne contient que le choix du mode de remise (especes / banque / wallet mobile selon pays) et la selection ou saisie du beneficiaire. Le bouton 'Confirmer' ouvre directement le resume.", "🟡 partiel"),
    ("AJOUTER", "Bénéficiaire connu -> 'Est-ce bien lui ?'", "SEN-09 : pour un beneficiaire connu, afficher nom + prenom avec confirmation 'Est-ce bien lui ?' avant de continuer (aussi present au resume).", "🟡 partiel (confirmation au recap)"),
    ("REMPLACER", "Ajout beneficiaire -> champs minimums", "SEN-09 + dictee : beneficiaire inconnu = nom, prenom, telephone, ville (+ adresse et e-mail selon la dictee ; le telephone determine le pays — il suit la ville). Champs supplementaires seulement si le corridor/mode l'exige. Apres enregistrement, retour direct au formulaire avec le beneficiaire preselectionne.", "⬜ a faire"),
    ("GARDER", "Controle prefixe / donnees beneficiaire", "SEN-09 : le prefixe telephonique doit correspondre au pays choisi ; verifier donnees bancaires/momo selon le mode.", "✅ fait"),
])

h2("1.3 Page Resume et paiement  (route : /transfer/recap)")
change_table([
    ("REMPLACER", "'Etape 2/3' -> 'Etape 2/2 — Resume et paiement'", "Derniere etape avant paiement (SEN-10).", "✅ fait"),
    ("REMPLACER", "Bouton 'Valider et payer' -> 'Confirmer le paiement'", "Libelle exact impose par SEN-10.", "⬜ a faire"),
    ("REMPLACER", "Ligne 'Frais client (x%)' -> 'Frais'", "SEN-10 : un seul terme client — 'Frais' (cout total). Jamais 'commission' cote client.", "⬜ a faire"),
    ("AJOUTER", "Depliant 'Voir le detail'", "SEN-10 : detail des frais repliable — part service, marge de change, taxes. Cache par defaut.", "⬜ a faire"),
    ("GARDER", "Motif obligatoire + alerte solde + 'Connaissez-vous cette personne ?'", "Motif enregistre et obligatoire ; bouton recharge si solde insuffisant ; garde-fou anti-arnaque.", "✅ fait"),
    ("GARDER", "Validation par PIN a 6 chiffres", "PIN ou biometrie avant debit — principe confirme (D-07 formalise la regle).", "✅ fait"),
])

h2("1.4 Page Traitement du transfert  (route : /transfer/live-offers, /transfer/auction)")
change_table([
    ("RETIRER", "Ecran d'encheres visible client", "TOUR n/5, comptes a rebours par tour, liste des offres agents avec % de frais, cartes agents detaillees : tout disparait. SEN-11 : la mise en concurrence reste invisible.", "✅ fait"),
    ("RETIRER", "Toast 'Nouvelle offre agent — x %'", "Plus aucune remontee des offres au client.", "✅ fait"),
    ("REMPLACER", "Encheres -> 'Le transfert est en cours de traitement'", "SEN-11 : message EXACT 'Le transfert est en cours de traitement' + indicateur d'attente (fenetre par defaut 2 min 50, configurable). Aucune liste d'agents.", "🟡 partiel (texte exact a ajuster)"),
    ("GARDER", "Relance apres silence des agents", "Le bouton 'Contacter d'autres agents' reste disponible quand un tour se termine sans reponse — la mecanique tourne toujours en arriere-plan (WS, tours, assignation).", "✅ fait"),
    ("AJOUTER", "Suggestion d'ajustement des frais (+0,5 %)", "Dictee : si les agents refusent, proposer 'pour accelerer, augmentez de 0,5 %' ; a l'acceptation, assignation immediate au meilleur agent (score). Statut AWAITING_ADJUSTMENT deja gere cote serveur.", "⬜ a faire"),
    ("GARDER", "Ecrans Expire / Absorbe avec relance", "Relancer ou modifier les frais puis relancer reste possible — jamais de fonds dans un etat ambigu (D-04).", "✅ fait"),
])

h2("1.5 Page Suivi du transfert  (route : /transfer/[id], /transfer/agent-assigned)")
change_table([
    ("GARDER", "Suivi apres assignation", "SEN-12 : etat serveur, infos utiles de l'agent assigne (communiquees APRES assignation uniquement), mode de remise, progression, canal de communication autorise, action 'Suivre le transfert'.", "✅ fait"),
    ("GARDER", "Code de retrait + QR + partage", "Page succes avec code unique, copie, partage WhatsApp.", "✅ fait"),
])

h2("1.6 Page Wallet  (route : /(tabs)/wallet)")
change_table([
    ("RETIRER", "Plafonds de transfert", "SEN-06/SEN-21 : le plafond est EXCLU du Wallet — il vit dans 'Gestion des transferts'.", "⬜ a faire"),
    ("AJOUTER", "Entree 'Mes contacts'", "SEN-06 : le Wallet expose 'Envoyer a une personne du reseau' et 'Mes contacts' (SEN-18).", "⬜ a faire"),
    ("GARDER", "Solde + historique + Retirer/Ajouter", "Structure conservee.", "✅ fait"),
])

h2("1.7 Page Ajouter de l'argent  (route : /wallet/recharge)")
change_table([
    ("RETIRER", "Recharge especes autonome", "Deja retiree : 'Pas de recharge especes autonome — passer par un agent PayBid' (SEN-07).", "✅ fait"),
    ("RETIRER", "PayPal", "Arbitrage C2 : PayPal exclu du perimetre.", "✅ fait"),
    ("REMPLACER", "Moyens -> carte bancaire, Orange Money si active, especes via agent", "SEN-07 : seuls les moyens actifs sont affiches ; l'option especes renvoie vers le depot chez un agent (QR), jamais un credit direct.", "🟡 partiel"),
    ("GARDER", "Total avant validation + erreurs honnetes", "Pas de faux succes si PSP non configure.", "✅ fait"),
])

h2("1.8 Pages Reception, QR et demandes  (routes : /(tabs)/receive, /sbtag, /wallet/request)")
change_table([
    ("REMPLACER", "Acces 'Recevoir' -> QR de profil + Wallet", "SEN-05 retire Recevoir de l'accueil ; SEN-13 : le QR de profil (durable, revocable) s'ouvre depuis l'en-tete et le profil. L'ecran receive.tsx reste routable.", "🟡 partiel"),
    ("GARDER", "QR durable sans donnees personnelles", "SEN-13 : QR opaque, sans montant ni pouvoir de debit ; revocation/regeneration.", "✅ fait"),
    ("GARDER", "Demande de paiement par QR / numero SendBid", "SEN-16 : plus de lien de paiement ; QR partageable en image ; notification si ciblage direct.", "✅ fait"),
    ("GARDER", "Envoi interne gratuit", "SEN-15 : wallet a wallet, gratuit, PIN requis, aucun agent.", "✅ fait"),
])

h2("1.9 Pages Contacts et chat  (routes : /contacts, /chat/[transferId])")
change_table([
    ("REMPLACER", "Emplacement -> 'Mes contacts' dans le Wallet", "SEN-18 : la liste vit dans le Wallet, pas en page autonome de premier niveau.", "⬜ a faire"),
    ("GARDER", "Ajout via scan QR de profil", "SEN-14 : scanner un QR de profil propose 'Ajouter aux contacts' + conversation.", "✅ fait"),
    ("AJOUTER", "Signaler / bloquer + avertissement donnees sensibles", "SEN-19 : dans le chat, actions signaler/bloquer et avertissement 'ne pas echanger de donnees sensibles'. Un contact bloque ne peut plus ecrire ni demander de paiement.", "⬜ a faire"),
])

h2("1.10 Page Profil  (route : /(tabs)/profile)")
change_table([
    ("REMPLACER", "Rubriques actuelles -> 5 rubriques fixes", "SEN-20 : Informations personnelles / Gestion des transferts / Moyens de paiement / Informations legales / Support. Aucune sous-rubrique non documentee (D-13).", "⬜ a faire"),
    ("RETIRER", "Fonctions rares du premier niveau", "Loyalty, referral, ratings, scheduled-transfers relegues (D1-02 alleger).", "🟡 partiel"),
])

h2("1.11 Page Gestion des transferts  (nouvelle — regroupe /limits, /beneficiaries, historique)")
change_table([
    ("AJOUTER", "Ecran 'Gestion des transferts'", "SEN-21 : plafonds et consommation + liste des beneficiaires + historique des transferts, regroupes dans une page du Profil. Absorbe la 'page transfert' que la dictee demande de retirer de la navigation.", "⬜ a faire"),
])

h2("1.12 Inscription et verification  (routes : /signup, /verify-otp, /create-pin)")
change_table([
    ("GARDER", "Formulaire minimal", "SEN-01 : nom, prenom, e-mail, mot de passe, telephone. Pas d'inscription Google. Pas de KYC au premier ecran. Le telephone determine le pays.", "✅ fait"),
    ("GARDER", "PIN a 6 chiffres (faibles refutes)", "SEN-03 : creation + confirmation, jamais en clair dans un lien.", "✅ fait"),
    ("REMPLACER", "Rappels verification -> bandeaux accueil", "SEN-02 : 'Aucun pop-up bloquant'. E-mail avant telephone ; reprise du parcours au bon ecran apres clic.", "✅ fait"),
    ("GARDER", "KYC en espace dedie", "SEN-04 : les demandes KYC detaillees vivent dans leur espace — l'accueil n'affiche qu'une pastille/bandeau discret.", "✅ fait"),
])

h2("1.13 Page Support  (route : /support)")
change_table([
    ("REMPLACER", "Formulaire -> zone + sujet + description + reference", "SEN-24 : choix de zone, sujet predefini ou 'Autre', description ; apres envoi : reference unique + horodatage + etat du dossier. Pas de procedure longue prealable.", "🟡 partiel"),
])

doc.add_page_break()

# ===================== SECTION PAYBID =====================
band("SECTION 2 — PAYBID (application agent)", "Dans l'ordre du parcours agent")

h2("2.1 Page Connexion  (route : /paybid/login)")
change_table([
    ("GARDER", "Identifiant + mot de passe + oublie + 'Devenez un agent'", "PAY-01 conforme. Sessions propres a PayBid ; un compte client ne se connecte pas ici.", "✅ fait"),
    ("AJOUTER", "Statut 'appareil non autorise'", "PAY-02 : la connexion peut etre refusee si l'appareil n'est pas enrole (cle cryptographique + attestation ; WebAuthn en web).", "⬜ a faire"),
])

h2("2.2 Page Accueil agent  (route : /paybid/(tabs)/index)")
change_table([
    ("RETIRER", "Onglets Gestion / Wallet / Gains / Offres de la barre", "Navigation allegee a 3 onglets : Accueil / Transferts / Profil. 'Gestion de l'agence' est deplacee dans Profil.", "✅ fait"),
    ("AJOUTER", "Deuxieme solde : wallet", "La carte Caisse affiche desormais 'Especes en caisse' (float du guichet) ET 'Solde wallet' — deux soldes distincts.", "✅ fait"),
    ("REMPLACER", "Libelle 'Mon agence' -> 'Mes activites' (agent) / 'Mes agences' (super-agent)", "Dictee : le libelle suit le role — un agent voit 'Mes activites', un super-agent voit 'Mes agences'.", "⬜ a faire"),
    ("GARDER", "Notification a la publication d'un transfert", "Dictee : ce qui declenche l'action de l'agent = le transfert poste ; les offres live et notifications restent.", "✅ fait"),
    ("GARDER", "Toggle disponibilite + KPI + missions", "Structure du tableau de bord conservee.", "✅ fait"),
])

h2("2.3 Depot client en 3 temps  (routes : /paybid/agency/cashin, /paybid/cash-recharge, wallet/cashin-agent)")
change_table([
    ("GARDER", "Sequence agent initie -> QR -> client confirme PIN -> agent finalise", "PAY-03 a PAY-05 conformes : l'agent saisit le montant et la source (especes seules au lancement), le QR transactionnel (signe, usage unique, lie agent+guichet+montant) s'affiche, le client scanne et valide par PIN, l'agent finalise une seule fois. Aucun champ numero client.", "✅ fait"),
    ("GARDER", "Reference identique sur les deux applications", "PAY-05 : meme reference et meme montant des deux cotes.", "✅ fait"),
])

h2("2.4 Retrait especes au guichet  (route : /paybid/agency/cashout)")
change_table([
    ("GARDER", "Agent initie -> client scanne + PIN -> agent finalise", "PAY-06 : sans confirmation PIN client, l'agent ne finalise pas ; ecritures debit wallet / credit float — validation Finance D-05.", "✅ fait (D-05 a valider)"),
])

h2("2.5 Encaissement au guichet  (PAY-07)")
change_table([
    ("RETIRER", "Toute forme figee d'encaissement", "PAY-07 : le sens metier n'est pas specifie — ne pas concevoir de formulaire definitif, hors P0. Laisser l'entree existante sans evolution jusqu'a l'atelier.", "⚪ bloque (atelier)"),
])

h2("2.6 Missions et offres  (routes : /paybid/(tabs)/transfers, /paybid/(tabs)/auctions)")
change_table([
    ("GARDER", "Offres live cote agent", "PAY-08 : l'agent voit les demandes selon ses droits et peut accepter ; le CLIENT ne voit jamais la concurrence (masquee cote SendBid).", "✅ fait"),
    ("GARDER", "Un seul agent assigne", "Meme en cas d'acceptations simultanees — l'assignation est unique (score/rounds serveur).", "✅ fait"),
    ("AJOUTER", "Fenetre de reponse 30 s x 5 tours", "Dictee : les agents recoivent la demande en tours de 30 secondes (fenetre totale parametrable — la spec parle de 2 min 50 par defaut ; a aligner).", "⬜ a faire"),
])

h2("2.7 Gestion de l'agence  (route : /paybid/(tabs)/account — desormais via Profil)")
change_table([
    ("REMPLACER", "Onglet Gestion -> entree 'Gestion de l'agence' dans Profil", "L'ecran reste routable mais quitte la barre d'onglets (navigation allegee).", "✅ fait"),
    ("GARDER", "Guichets, float par guichet, encours", "PAY-09/PAY-10 : float distinct par guichet ; un guichetier ne cree ni ne supprime un guichet ; historique non destructif des affectations.", "✅ fait"),
])

h2("2.8 Reseau PayBid web — partenaires, agences, super-agents  (web responsive)")
change_table([
    ("AJOUTER", "Ecrans de gestion du reseau en web", "PAY-11 a PAY-14 : partenaires/zones, agences et super-agents, commerces et agents mobiles, activite de zone — surfaces web ; l'application mobile est reservee aux agents mobiles.", "⬜ a faire"),
    ("AJOUTER", "Masquage fonctionnel en responsive mobile", "Dictee : le super-agent et l'agence utilisent le web en responsif sur telephone, et 'des fonctionnalites ne s'affichent pas quand c'est en responsif' — la vue mobile masque les ecrans d'administration reseau.", "⬜ a faire"),
    ("GARDER", "Hierarchie Partenaire > Super Agence > Agence > Guichet/Commerce/Agent", "Rattachement explicite, jamais artificiel ; agent mobile rattache a un parent (PAY-13).", "✅ fait"),
])

h2("2.9 Devenir agent  (route : /paybid/signup)")
change_table([
    ("AJOUTER", "Candidature avec pieces KYC/KYB + statut d'instruction", "PAY-15 : formulaire + pieces selon regles approuvees, statut brouillon/soumis/en instruction/approuve/refuse. Aucun compte operationnel avant validation Conformite. Tickets dans la file Agent.", "⬜ a faire"),
])

h2("2.10 Profil agent  (route : /paybid/(tabs)/profile)")
change_table([
    ("AJOUTER", "Entree 'Gestion de l'agence'", "Ajoutee en tete des rubriques du profil (remplace l'onglet retire).", "✅ fait"),
    ("GARDER", "Disponibilite, agence, KYC, sessions, mise a jour", "Structure conservee.", "✅ fait"),
])

doc.add_page_break()

# ===================== RECAPITULATIF =====================
band("SECTION 3 — RECAPITULATIF", "Toutes les modifications par application")

def recap_table(title, rows):
    h3(title)
    t = doc.add_table(rows=1, cols=4)
    t.style = "Table Grid"; t.alignment = WD_TABLE_ALIGNMENT.CENTER
    hdr = t.rows[0].cells
    for i, txt in enumerate(["Page", "Type", "Modification (bref)", "Statut"]):
        cell_text(hdr[i], txt, bold=True, size=9, color=WHITE); shade(hdr[i], BLUE_HEX)
    for page, typ, desc, statut in rows:
        row = t.add_row().cells
        cell_text(row[0], page, size=8.5, bold=True)
        shade(row[1], ACTION_COLORS.get(typ, "FFFFFF"))
        cell_text(row[1], typ, size=8.5, bold=True, color=ACTION_TEXT.get(typ))
        cell_text(row[2], desc, size=8.5)
        sc = {"✅": GREEN, "🟡": ORANGE, "⬜": GREY, "⚪": RED}.get(statut[0] if statut else "", GREY)
        cell_text(row[3], statut, size=8.5, color=sc)
    for r in t.rows:
        r.cells[0].width = Cm(4.2); r.cells[1].width = Cm(2.4)
        r.cells[2].width = Cm(7.6); r.cells[3].width = Cm(2.6)
    doc.add_paragraph()

recap_table("SENDBID", [
    ("Accueil", "RETIRER", "Carte bleue wallet, CTA 'Nouveau transfert', grille Services, action Recevoir, onglet Transferts, pop-ups", "✅ / ⬜"),
    ("Accueil", "REMPLACER", "Dashboard -> formulaire 'Envoyer de l'argent' (pays, montant, conversion, Envoyer)", "✅ fait"),
    ("Accueil", "AJOUTER", "Bandeaux verification/KYC en haut de page ; QR profil en en-tete", "✅ / ⬜"),
    ("Envoi etape 1", "RETIRER", "Champs pays+montant (deja sur l'accueil) -> rappel compact", "🟡 partiel"),
    ("Envoi etape 1", "REMPLACER", "Etape = mode de remise + beneficiaire ; ajout beneficiaire en champs minimums", "🟡 / ⬜"),
    ("Envoi etape 2", "REMPLACER", "'Valider et payer' -> 'Confirmer le paiement' ; 'Frais client %' -> 'Frais'", "⬜ a faire"),
    ("Envoi etape 2", "AJOUTER", "Depliant 'Voir le detail' des frais", "⬜ a faire"),
    ("Traitement", "RETIRER", "Encheres visibles : TOUR n/5, offres, cartes agents", "✅ fait"),
    ("Traitement", "REMPLACER", "Message exact 'Le transfert est en cours de traitement' + attente ~2min50", "🟡 partiel"),
    ("Traitement", "AJOUTER", "Suggestion '+0,5 % de frais' si aucun agent n'accepte", "⬜ a faire"),
    ("Suivi", "GARDER", "Infos agent apres assignation, code de retrait, partage", "✅ fait"),
    ("Wallet", "RETIRER", "Plafonds (deplaces vers Gestion des transferts)", "⬜ a faire"),
    ("Wallet", "AJOUTER", "'Mes contacts' + 'Envoyer a une personne du reseau'", "⬜ a faire"),
    ("Recharge", "RETIRER", "Especes autonome, PayPal", "✅ fait"),
    ("Recharge", "REMPLACER", "Moyens = CB, OM si active, especes via agent", "🟡 partiel"),
    ("Contacts/Chat", "AJOUTER", "Signaler/bloquer + avertissement donnees sensibles", "⬜ a faire"),
    ("Profil", "REMPLACER", "5 rubriques : Infos / Gestion transferts / Moyens / Legal / Support", "⬜ a faire"),
    ("Gestion transferts", "AJOUTER", "Nouvelle page : plafonds + beneficiaires + historique", "⬜ a faire"),
    ("Inscription", "GARDER", "Minimal, PIN 6 chiffres, e-mail avant telephone, pas de pop-up", "✅ fait"),
    ("Support", "REMPLACER", "Zone + sujet + description -> reference unique + horodatage", "🟡 partiel"),
])

recap_table("PAYBID", [
    ("Connexion", "AJOUTER", "Blocage 'appareil non autorise' (enrolement cle + attestation)", "⬜ a faire"),
    ("Accueil", "RETIRER", "Onglets Gestion/Wallet/Gains/Offres -> 3 onglets", "✅ fait"),
    ("Accueil", "AJOUTER", "2e solde wallet ; libelles par role ('Mes activites'/'Mes agences')", "✅ / ⬜"),
    ("Depot 3 temps", "GARDER", "Agent initie > QR > PIN client > agent finalise ; reference commune", "✅ fait"),
    ("Retrait guichet", "GARDER", "Meme sequence QR + PIN client (D-05 a valider Finance)", "✅ fait"),
    ("Encaissement", "RETIRER", "Aucune forme figee — hors P0, en attente atelier", "⚪ bloque"),
    ("Missions", "AJOUTER", "Fenetre de reponse 30 s x 5 tours (a aligner avec 2min50)", "⬜ a faire"),
    ("Gestion agence", "REMPLACER", "Onglet -> entree Profil 'Gestion de l'agence'", "✅ fait"),
    ("Reseau web", "AJOUTER", "Partenaires/zones, agences, commerces, activite ; masquage en responsif mobile", "⬜ a faire"),
    ("Devenir agent", "AJOUTER", "Candidature KYC/KYB + statut instruction + file Agent", "⬜ a faire"),
])

doc.add_page_break()

# ===================== NON RATTACHABLES =====================
band("SECTION 4 — POINTS NON RATTACHABLES ET DECISIONS OUVERTES")
para("Modifications qui ne peuvent pas etre rattachees a une page precise, ou qui dependent d'une decision formelle :", bold=True)
t = doc.add_table(rows=1, cols=3); t.style = "Table Grid"; t.alignment = WD_TABLE_ALIGNMENT.CENTER
hdr = t.rows[0].cells
for i, txt in enumerate(["Point", "Detail", "Arbitrage requis"]):
    cell_text(hdr[i], txt, bold=True, size=9, color=WHITE); shade(hdr[i], BLUE_HEX)
for point, detail, arb in [
    ("D-04 Expiration sans agent", "Que devient un transfert debite si aucun agent n'accepte a l'expiration ? Remboursement auto, absorption plateforme, ou relance forcee.", "Produit + Finance"),
    ("D-05 Ecritures du retrait guichet", "Debit wallet client / credit float guichet — sequence proposee a valider par Finance avant gel de maquette.", "Finance"),
    ("D-06 Conversation automatique", "Creer une conversation chat automatiquement apres un transfert — ouvert.", "Produit"),
    ("D-07 PIN obligatoire a la confirmation", "Le PIN a 6 chiffres est le principe ; la confirmation formelle de la regle reste attendue.", "Produit + Securite"),
    ("D-09 Priorite entre agents", "Regle d'assignation entre acceptations simultanees (score, distance, quota) — ouverte.", "Produit + Ops"),
    ("D-10 Console interne", "Existence et perimetre des panels PN-6 a PN-12 a confirmer par la Direction.", "Direction"),
    ("D-13 Champs et sous-rubriques", "Champs modifiables du profil et contenu legal : a definir en atelier.", "Atelier"),
    ("Fenetre enchere : 30s x 5 vs 2min50", "La dictee parle de tours de 30 secondes x 5 ; la spec d'une fenetre de 2 min 50 par defaut. Parametre unique a fixer (aujourd'hui 60 s en code).", "Produit"),
    ("'Mes dernieres operations' sur l'accueil", "SEN-05 veut une seule action principale ; l'historique compact est conserve en bas de page — garder ou reléguer ?", "Produit"),
    ("PAY-07 Encaissement", "Sens metier non specifie — aucun ecran a concevoir avant l'atelier.", "Atelier metier"),
]:
    row = t.add_row().cells
    cell_text(row[0], point, bold=True, size=8.5)
    cell_text(row[1], detail, size=8.5)
    cell_text(row[2], arb, size=8.5)
for r in t.rows:
    r.cells[0].width = Cm(4.4); r.cells[1].width = Cm(8.2); r.cells[2].width = Cm(3.4)
doc.add_paragraph()

# ===================== PIED =====================
p = doc.add_paragraph()
r = p.add_run("Document de mise a jour page par page — SENDBID / PAYBID. "
              "Chaque ligne relie un element de l'ancienne version a son remplacement ou sa suppression, "
              "avec le statut reel d'implementation. Verifiable ecran par ecran sur l'app.")
r.font.size = Pt(9); r.font.color.rgb = GREY; r.italic = True

doc.save(r"C:\Users\Utilisateur\Desktop\sendbid-v02\docs\MISE_A_JOUR_PAGES.docx")
print("OK - docs/MISE_A_JOUR_PAGES.docx")
