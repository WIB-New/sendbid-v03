# -*- coding: utf-8 -*-
"""Génère le document wireframe SENDBID + PAYBID : image à gauche, description à droite."""
import os
from docx import Document
from docx.shared import Cm, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

SHOTS = r"C:\Users\Utilisateur\Desktop\sendbid-v02\shots"
OUT = os.path.join(SHOTS, "Wireframes-SENDBID-PAYBID-v1.0.0.docx")

# (fichier, titre, description, points clés)
SENDBID = {
    "Accès & inscription": [
        ("sb_01_welcome", "Écran d'accueil (Welcome)",
         "Premier écran affiché à l'ouverture de l'application. Présente la marque SENDBID et propose les deux parcours d'entrée.",
         "Logo et visuel de marque · Bouton « Se connecter » · Bouton « Créer un compte » · Accès aux mentions légales"),
        ("sb_02_login", "Connexion",
         "Authentification de l'utilisateur par identifiant (email ou téléphone) et mot de passe.",
         "Champ identifiant · Champ mot de passe (masqué, œil pour afficher) · Lien « Mot de passe oublié ? » · Bouton de connexion · Lien vers l'inscription"),
        ("sb_03_signup", "Inscription",
         "Création de compte : identité, coordonnées et mot de passe. Déclenche ensuite la vérification OTP email + téléphone.",
         "Nom et prénom · Email · Téléphone avec indicatif pays · Mot de passe + règles de robustesse · Acceptation CGU"),
        ("sb_04_forgot", "Mot de passe oublié",
         "Demande de réinitialisation du mot de passe : l'utilisateur saisit son identifiant et reçoit un code de vérification.",
         "Champ email/téléphone · Envoi du code · Navigation vers la réinitialisation"),
        ("sb_05_verify_otp", "Vérification OTP",
         "Saisie des codes de vérification reçus par email et par messagerie (WhatsApp/SMS). Double vérification du compte.",
         "Champ code email · Champ code téléphone avec sélecteur de canal (WhatsApp/Telegram/Signal/SMS) · Renvoi de code avec cooldown · Compte à rebours"),
        ("sb_06_onboarding", "Onboarding",
         "Parcours de découverte post-inscription : présentation des fonctionnalités clés avant l'accès à l'application.",
         "Slides de présentation · Indicateurs de progression · Bouton de passage/continuer"),
    ],
    "Accueil & portefeuille": [
        ("sb_07_home", "Accueil (Tableau de bord)",
         "Écran principal après connexion. Vue synthétique du portefeuille et des activités récentes.",
         "Salutation + avatar + @SBTag · Carte portefeuille (solde masquable) · Actions rapides : Ajouter / Retirer / Envoyer · Bandeau transfert en attente · Bouton « Nouveau transfert » · Dernières opérations · Raccourcis services (SBTag, Bénéficiaires, Moyens de paiement, KYC, Aide) · Barre d'onglets"),
        ("sb_08_wallet", "Mon portefeuille",
         "Détail du portefeuille multi-devises : solde principal et historique des opérations filtrable.",
         "Solde principal en EUR · Actions : Ajouter / Retirer / Envoyer / QR / Demande · Filtres temporels (Jour/Sem./Mois/Trim.) · Liste des opérations récentes · Rafraîchissement"),
        ("sb_09_recharge", "Recharger le portefeuille",
         "Ajout de fonds : choix du moyen de paiement (carte Stripe, PayPal, Mobile Money selon couloir) et du montant.",
         "Saisie du montant · Choix du canal de paiement · Récapitulatif frais/net · Confirmation par PIN"),
        ("sb_10_withdraw", "Retirer des fonds",
         "Retrait du solde vers une banque, un mobile money ou en espèces chez un agent partenaire.",
         "Saisie du montant · Sélection du mode de retrait · Frais affichés · Validation PIN · Génération du code de retrait"),
        ("sb_11_p2p", "Envoi P2P (wallet à wallet)",
         "Transfert instantané entre deux comptes SENDBID identifiés par email, téléphone ou n° de compte.",
         "Recherche du destinataire · Montant + devise · Conversion FX si devises différentes · Frais 0 · Confirmation PIN"),
        ("sb_12_request", "Demander un paiement",
         "Création d'une demande de paiement : montant saisi → QR code généré (valide 15 min) + partage par contact ou n° de compte.",
         "Saisie montant + motif · QR code affiché · Partage : contact SENDBID / numéro de compte / partage natif · Demandes en cours (reprise) · Statut temps réel (payée/expirée)"),
        ("sb_13_bank", "Virement bancaire",
         "Envoi d'un virement vers un compte bancaire externe (RIB/IBAN).",
         "Coordonnées bancaires du bénéficiaire · Montant et devise · Délais et frais affichés"),
        ("sb_14_cashin", "Dépôt espèces chez un agent",
         "Rechargement du portefeuille en espèces auprès d'un agent PAYBID : le client génère un QR, l'agent le scanne et encaisse.",
         "Montant à déposer · QR code à présenter à l'agent · Statut de l'opération"),
    ],
    "Transferts internationaux": [
        ("sb_15_transfers", "Mes transferts",
         "Historique et suivi de tous les transferts d'argent internationaux avec leurs statuts.",
         "Liste des transferts (bénéficiaire, couloir, montant, statut) · Filtres par statut · Accès au détail de chaque transfert"),
        ("sb_16_transfer_new", "Nouveau transfert",
         "Création d'un transfert : choix du bénéficiaire, montant, couloir pays et mode de livraison.",
         "Sélection bénéficiaire · Montant envoyé / reçu · Taux de change réel · Frais détaillés · Mode de remise (espèces/wallet/banque)"),
        ("sb_17_transfer_recap", "Récapitulatif du transfert",
         "Vérification finale avant validation : toutes les conditions du transfert sont affichées.",
         "Bénéficiaire et compte · Montant + frais + total débité · Taux de change · Mode de réception · Validation PIN"),
        ("sb_18_transfer_auction", "Enchères agents (auction)",
         "Suivi des offres d'agents PAYBID qui enchérissent pour prendre en charge le transfert.",
         "Liste des offres (agent, note, délai, frais) · Compte à rebours de l'enchère · Choix/acceptation d'une offre · Relance possible avec frais saisissables"),
        ("sb_19_scheduled", "Transferts programmés",
         "Gestion des transferts récurrents ou planifiés à date future.",
         "Liste des programmations · Fréquence · Prochaine exécution · Activation/suspension"),
    ],
    "Contacts, QR & SBTag": [
        ("sb_20_beneficiaries", "Bénéficiaires",
         "Carnet des bénéficiaires de transferts internationaux enregistrés.",
         "Liste des bénéficiaires · Recherche · Accès fiche · Bouton d'ajout"),
        ("sb_21_benef_add", "Ajouter un bénéficiaire",
         "Formulaire de création d'un bénéficiaire (identité, téléphone, pays, mode de réception).",
         "Nom/prénom · Téléphone · Pays de réception · Coordonnées de réception"),
        ("sb_22_contacts", "Contacts SENDBID",
         "Carnet de contacts in-app utilisés pour le P2P et les demandes de paiement.",
         "Liste des contacts enregistrés · Ajout par n° de compte · Invitation de non-utilisateurs"),
        ("sb_23_contact_scan", "Scanner un contact",
         "Scan du QR personnel (SBTag) d'un utilisateur pour l'ajouter aux contacts.",
         "Vue caméra · Cadre de scan · Ajout direct au carnet"),
        ("sb_24_qrscan", "Scanner un QR",
         "Scanner universel : SBTag utilisateur, demandes de paiement (/payreq), codes d'opération agent.",
         "Vue caméra avec cadre · Détection du type de QR · Redirection vers le bon écran (P2P, demande de paiement…)"),
        ("sb_25_sbtag", "Mon SBTag",
         "QR code personnel de l'utilisateur : permet de recevoir des paiements et d'être ajouté comme contact.",
         "QR code personnel · @SBTag affiché · Partage du tag"),
    ],
    "Moyens de paiement": [
        ("sb_26_paymethods", "Moyens de paiement",
         "Liste des cartes et comptes enregistrés pour les recharges et paiements.",
         "Cartes enregistrées (marque, 4 derniers chiffres) · Ajout / suppression · Moyen par défaut"),
        ("sb_27_add_card", "Ajouter une carte",
         "Enregistrement sécurisé d'une carte bancaire via Stripe.",
         "Numéro de carte · Expiration · CVC · Tokenisation Stripe (données jamais stockées en clair)"),
    ],
    "Notifications": [
        ("sb_28_notifs", "Notifications",
         "Centre de notifications in-app : transferts, demandes de paiement, offres, alertes de sécurité.",
         "Liste chronologique · Badge non-lus · Tap = navigation vers l'écran lié (deep-link)"),
        ("sb_29_notif_settings", "Paramètres de notifications",
         "Choix des catégories de notifications à recevoir.",
         "Interrupteurs par catégorie · Canaux (push/in-app)"),
    ],
    "Profil & sécurité": [
        ("sb_30_profile", "Profil",
         "Hub du compte : identité, vérification, réglages et accès rapides.",
         "Avatar + nom + @SBTag · Bandeau « Compte non vérifié » → relance OTP · Entrées : infos perso, sécurité, KYC, parrainage, support, déconnexion, suppression"),
        ("sb_31_persinfo", "Informations personnelles",
         "Consultation et modification des données du compte (email, téléphone) avec protection OTP.",
         "Champs éditables · Demande de code OTP avant changement · Message honnête si envoi impossible"),
        ("sb_32_security", "Sécurité",
         "Centre de sécurité du compte.",
         "Changement PIN / mot de passe · Sessions actives · Biométrie · Verrouillage automatique"),
        ("sb_33_changepin", "Changer le code PIN",
         "Modification du code PIN à 6 chiffres (vérification de l'ancien puis saisie du nouveau).",
         "PIN actuel · Nouveau PIN + confirmation · Règles de sécurité"),
        ("sb_34_changepwd", "Changer le mot de passe",
         "Modification du mot de passe du compte.",
         "Mot de passe actuel · Nouveau + confirmation · Indicateur de robustesse"),
        ("sb_35_sessions", "Sessions actives",
         "Liste des appareils/sessions connectés avec possibilité de révoquer.",
         "Appareil, lieu, date · Révocation individuelle · « Tout déconnecter »"),
    ],
    "Vérification d'identité (KYC)": [
        ("sb_36_kyc", "Vérification d'identité",
         "Vue d'ensemble des niveaux KYC et du statut de vérification du compte.",
         "Niveaux Tier 0/1/2 avec statuts · Limites associées · Bouton de progression"),
        ("sb_37_kyc1", "KYC Niveau 1",
         "Vérification de base : informations d'identité et document officiel.",
         "Formulaire d'identité · Upload pièce d'identité · Soumission pour revue"),
        ("sb_38_kyc2", "KYC Niveau 2",
         "Vérification renforcée : justificatif de domicile et/ou selfie de confirmation.",
         "Upload justificatif · Selfie / preuve de vie · Statut de revue"),
        ("sb_39_documents", "Mes documents",
         "Documents soumis et leur statut de validation.",
         "Liste des documents · Statut (en revue / validé / rejeté) · Renvoi en cas de rejet"),
        ("sb_40_limits", "Limites du compte",
         "Plafonds de transaction selon le niveau KYC.",
         "Limites journalières/mensuelles · Par type d'opération · Progression selon niveau"),
    ],
    "Fidélité, parrainage & aide": [
        ("sb_41_loyalty", "Fidélité",
         "Programme de fidélité : points cumulés et avantages.",
         "Solde de points · Récompenses disponibles · Historique des gains"),
        ("sb_42_referral", "Parrainage",
         "Invitation de proches avec code de parrainage et suivi des filleuls.",
         "Code/lien de parrainage · Partage · Liste des filleuls + récompenses"),
        ("sb_43_ratings", "Évaluations",
         "Notes et avis laissés sur les agents et les transferts.",
         "Historique des notes · Détail par transaction"),
        ("sb_44_support", "Aide & Support",
         "Centre d'aide : FAQ, contact et ouverture de tickets.",
         "FAQ par thème · Contact support · Accès au chat"),
        ("sb_45_support_chat", "Chat support",
         "Conversation en direct avec l'équipe support.",
         "Fil de messages · Envoi de texte/pièces · Statut de lecture"),
        ("sb_46_disputes", "Litiges",
         "Déclaration et suivi des contestations sur des opérations.",
         "Liste des litiges · Statut · Ouverture d'un nouveau litige"),
    ],
    "Divers": [
        ("sb_47_legal", "Mentions légales",
         "CGU, politique de confidentialité et informations réglementaires.",
         "Sections dépliables · Version des conditions acceptées"),
        ("sb_48_settings", "Paramètres",
         "Réglages généraux de l'application.",
         "Langue (7 langues) · Thème · Notifications · Confidentialité"),
        ("sb_49_prefs", "Préférences",
         "Préférences d'affichage et de fonctionnement.",
         "Devise d'affichage · Options d'interface"),
        ("sb_50_receipts", "Reçus",
         "Justificatifs des opérations téléchargeables.",
         "Liste des reçus · Détail par opération · Partage/export"),
        ("sb_51_operations", "Opérations",
         "Journal détaillé de toutes les opérations du compte.",
         "Historique complet · Filtres par type · Montants formatés"),
    ],
}

PAYBID = {
    "Accès": [
        ("pb_01_login", "Connexion agent",
         "Authentification de l'agent PAYBID (identifiant + mot de passe).",
         "Champ identifiant · Mot de passe · Accès inscription agent"),
        ("pb_02_signup", "Inscription agent",
         "Demande de compte agent : identité, zone d'activité et pièces.",
         "Formulaire agent · Zone/pays d'intervention · Validation par le partenaire"),
    ],
    "Tableau de bord": [
        ("pb_03_home", "Accueil agent",
         "Vue principale : caisse, disponibilité en ligne et indicateurs d'activité.",
         "Carte caisse (espèces, statut EN LIGNE) · Gains 7j · Terminés 7j · Note moyenne · Bandeau « Offres en temps réel » LIVE · Opérations"),
        ("pb_04_auctions", "Enchères / Offres",
         "Flux temps réel des demandes de transfert sur lesquelles l'agent peut enchérir.",
         "Liste des offres ouvertes · Montant + couloir + délai · Saisie de l'enchère · Statut remporté/perdu"),
        ("pb_05_transfers", "Transferts en charge",
         "Transferts que l'agent a remportés et doit exécuter (remise espèces).",
         "Liste par statut · Détails client · Action de remise"),
        ("pb_06_wallet", "Portefeuille agent",
         "Solde wallet de l'agent, commissions et historique.",
         "Solde disponible · Commissions · Opérations"),
        ("pb_07_earnings", "Gains",
         "Détail des revenus de l'agent par période et par opération.",
         "Gains par période · Par type d'opération · Cumul"),
        ("pb_08_account", "Compte",
         "Paramètres du compte agent et statut de l'agence.",
         "Infos agent · Agence de rattachement · Disponibilité"),
        ("pb_09_profile", "Profil agent",
         "Données personnelles et professionnelles de l'agent.",
         "Identité · Note moyenne · Documents · Paramètres"),
    ],
    "Opérations de caisse": [
        ("pb_10_scan", "Scanner",
         "Scan des QR clients : code de retrait, dépôt, paiement.",
         "Caméra · Reconnaissance du type de code · Ouverture de l'opération correspondante"),
        ("pb_11_cash", "Espèces (Caisse)",
         "Gestion des espèces physiques de l'agent : niveau de caisse et alertes.",
         "Espèces en caisse · Seuil d'alerte · Demande de réappro"),
        ("pb_12_cashrecharge", "Recharge espèces",
         "Encaissement d'espèces d'un client → crédit de son wallet SENDBID.",
         "Scan du QR client / saisie montant · Validation · Reçu"),
        ("pb_13_float", "Float / Réapprovisionnement",
         "Gestion du float agent : demandes de provision à la super-agence.",
         "Niveau de float · Demande de provision · Historique"),
        ("pb_14_movements", "Mouvements de caisse",
         "Journal des entrées/sorties d'espèces du point de vente.",
         "Entrées/sorties datées · Solde après chaque mouvement"),
    ],
    "Agence & guichets": [
        ("pb_15_agcashin", "Agence — Encaissement",
         "Opération de dépôt au guichet de l'agence physique.",
         "Identification client · Montant · Validation guichet"),
        ("pb_16_agcashout", "Agence — Décaissement",
         "Remise d'espèces au guichet (retrait client, payout de transfert).",
         "Code de retrait client · Vérification · Remise + validation"),
        ("pb_17_guichets", "Gestion des guichets",
         "Administration des guichets/commerces rattachés à l'agence.",
         "Liste des guichets · Affectation caissiers · État d'activité"),
        ("pb_18_agops", "Opérations de l'agence",
         "Vue consolidée des opérations de l'agence physique.",
         "Synthèse des opérations · Filtres par guichet/agent"),
        ("pb_19_loan", "Demande de provision",
         "Demande de prêt/avance de fonds à la super-agence ou au partenaire.",
         "Montant demandé · Justification · Suivi du statut"),
    ],
}

def set_cell_bg(cell, hex_color):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement('w:shd')
    shd.set(qn('w:val'), 'clear'); shd.set(qn('w:fill'), hex_color)
    tcPr.append(shd)

def add_page_break(doc):
    doc.add_paragraph().add_run().add_break()

def section_title(doc, text, color=(29, 78, 216)):
    p = doc.add_paragraph()
    r = p.add_run(text)
    r.font.size = Pt(20); r.font.bold = True; r.font.color.rgb = RGBColor(*color)
    p.paragraph_format.space_before = Pt(18); p.paragraph_format.space_after = Pt(6)
    # underline
    pPr = p._p.get_or_add_pPr()
    pbdr = OxmlElement('w:pBdr'); bottom = OxmlElement('w:bottom')
    bottom.set(qn('w:val'), 'single'); bottom.set(qn('w:sz'), '12')
    bottom.set(qn('w:space'), '4'); bottom.set(qn('w:color'), '1D4ED8')
    pbdr.append(bottom); pPr.append(pbdr)

def app_title(doc, text, subtitle):
    p = doc.add_paragraph()
    r = p.add_run(text)
    r.font.size = Pt(28); r.font.bold = True; r.font.color.rgb = RGBColor(17, 24, 39)
    p.paragraph_format.space_before = Pt(24)
    p2 = doc.add_paragraph()
    r2 = p2.add_run(subtitle)
    r2.font.size = Pt(12); r2.font.color.rgb = RGBColor(107, 114, 128)
    p2.paragraph_format.space_after = Pt(12)

def add_screen(doc, img, title, desc, points):
    path = os.path.join(SHOTS, img + ".png")
    table = doc.add_table(rows=1, cols=2)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    table.columns[0].width = Cm(7.2)
    table.columns[1].width = Cm(9.8)
    c_img, c_txt = table.rows[0].cells
    c_img.width = Cm(7.2); c_txt.width = Cm(9.8)
    # image
    if os.path.exists(path):
        p = c_img.paragraphs[0]; p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.add_run().add_picture(path, width=Cm(6.4))
    else:
        c_img.paragraphs[0].add_run("[capture manquante]")
    # description
    tp = c_txt.paragraphs[0]
    r = tp.add_run(title); r.font.bold = True; r.font.size = Pt(14)
    r.font.color.rgb = RGBColor(17, 24, 39)
    d = c_txt.add_paragraph(); dr = d.add_run(desc); dr.font.size = Pt(10.5)
    dr.font.color.rgb = RGBColor(55, 65, 81)
    for pt in points.split(" · "):
        b = c_txt.add_paragraph(style="List Bullet")
        br = b.add_run(pt); br.font.size = Pt(9.5); br.font.color.rgb = RGBColor(75, 85, 99)
        b.paragraph_format.space_after = Pt(1)
    set_cell_bg(c_txt, "F8FAFC")
    doc.add_paragraph().paragraph_format.space_after = Pt(4)

doc = Document()
for s in doc.sections:
    s.left_margin = Cm(1.6); s.right_margin = Cm(1.6)
    s.top_margin = Cm(1.8); s.bottom_margin = Cm(1.8)

# ---- Couverture ----
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
p.paragraph_format.space_before = Pt(160)
r = p.add_run("SENDBID & PAYBID"); r.font.size = Pt(40); r.font.bold = True
r.font.color.rgb = RGBColor(29, 78, 216)
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("Document Wireframe — v1.0.0"); r.font.size = Pt(22)
r.font.color.rgb = RGBColor(55, 65, 81)
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("Captures réelles des applications · 12 novembre 2026"); r.font.size = Pt(12)
r.font.color.rgb = RGBColor(107, 114, 128)
doc.add_page_break()

# ---- SENDBID ----
app_title(doc, "PARTIE 1 — SENDBID",
          "Application client : envois d'argent, wallet, P2P, KYC · com.sendbid.app")
for sec, screens in SENDBID.items():
    section_title(doc, sec)
    for img, title, desc, pts in screens:
        add_screen(doc, img, title, desc, pts)
doc.add_page_break()

# ---- PAYBID ----
app_title(doc, "PARTIE 2 — PAYBID",
          "Application agent : enchères, caisse, guichets, agences · com.paybid.app")
for sec, screens in PAYBID.items():
    section_title(doc, sec)
    for img, title, desc, pts in screens:
        add_screen(doc, img, title, desc, pts)

doc.save(OUT)
print("SAVED:", OUT)
