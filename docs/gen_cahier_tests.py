# -*- coding: utf-8 -*-
from docx import Document
from docx.shared import Pt, RGBColor, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

NAVY = RGBColor(0x02, 0x2A, 0x6B)
BROWN = RGBColor(0x54, 0x28, 0x0F)
GREY = RGBColor(0x64, 0x74, 0x8B)

doc = Document()
for sec in doc.sections:
    sec.left_margin = Inches(0.7)
    sec.right_margin = Inches(0.7)

def H(txt, lvl=1, color=NAVY):
    h = doc.add_heading(txt, level=lvl)
    for r in h.runs:
        r.font.color.rgb = color
    return h

def P(txt, bold=False, size=10, color=None, italic=False):
    p = doc.add_paragraph()
    r = p.add_run(txt)
    r.bold = bold
    r.font.size = Pt(size)
    r.italic = italic
    if color:
        r.font.color.rgb = color
    return p

def table(headers, rows, widths=None):
    t = doc.add_table(rows=1, cols=len(headers))
    t.style = "Table Grid"
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    hdr = t.rows[0].cells
    for i, htxt in enumerate(headers):
        hdr[i].text = ""
        r = hdr[i].paragraphs[0].add_run(htxt)
        r.bold = True
        r.font.size = Pt(9)
        r.font.color.rgb = RGBColor(255, 255, 255)
        sh = OxmlElement("w:shd")
        sh.set(qn("w:fill"), "022A6B")
        hdr[i]._tc.get_or_add_tcPr().append(sh)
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

# ============ PAGE DE GARDE ============
p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("\nSENDBID / PAYBID\n")
r.bold = True
r.font.size = Pt(28)
r.font.color.rgb = NAVY
p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("CAHIER DE TESTS — PHASE DE VALIDATION\n")
r.bold = True
r.font.size = Pt(16)
r.font.color.rgb = BROWN
p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("Environnement : PRODUCTION (VPS OVH)\nDurée estimée : 1 journée — 4 testeurs\n")
r.font.size = Pt(11)
r.font.color.rgb = GREY
doc.add_page_break()

# ============ ACCÈS ============
H("1. Accès et comptes de test")
P("Serveur de production : https://sendbid.51-195-109-156.sslip.io", bold=True)
table(
    ["Interface", "URL", "Rôle"],
    [
        ["Dashboard Admin", "https://sendbid.51-195-109-156.sslip.io/admin", "super-admin"],
        ["App SENDBID (web)", "https://sendbid.51-195-109-156.sslip.io", "clients"],
        ["App PAYBID (web)", "https://sendbid.51-195-109-156.sslip.io/paybid", "agents"],
        ["Panel Partenaire", "https://sendbid.51-195-109-156.sslip.io/partner", "partner_admin"],
    ],
    widths=[2.0, 3.6, 1.4],
)

H("1.1 Comptes SENDBID (clients)", 2)
table(
    ["Email", "Mot de passe", "PIN", "Profil"],
    [
        ["client@demo.com", "Demo@123!", "123456", "Client complet : wallet, bénéficiaires, historique"],
        ["boss@sendbid.app", "Boss@2026", "123456", "Client secondaire"],
    ],
    widths=[2.2, 1.6, 0.9, 2.3],
)

H("1.2 Comptes PAYBID (agents)", 2)
table(
    ["Email", "Mot de passe", "PIN", "Rôle"],
    [
        ["agent@paybid.app", "Agent@123!", "123456", "Agent indépendant — enchères, scan, caisse"],
        ["runner@paybid.app", "Runner@2026", "654321", "Agent mobile"],
        ["responsable@paybid.app", "Resp@123!", "123456", "Responsable agence — supervision guichets"],
        ["guichet1@paybid.app", "Guichet@123!", "123456", "Guichetier — caisse 1"],
        ["guichet2@paybid.app", "Guichet@123!", "123456", "Guichetier — caisse 2"],
        ["controleur@paybid.app", "Ctrl@123!", "123456", "Contrôleur — lecture seule"],
        ["agency@paybid.app", "Agency@123!", "123456", "Manager multi-agences"],
        ["hq@paybid.app", "Hq@2026", "123456", "Siège agence"],
    ],
    widths=[2.1, 1.4, 0.8, 2.7],
)

H("1.3 Comptes Admin / Partenaire", 2)
table(
    ["Email", "Mot de passe", "Accès"],
    [
        ["superadmin@sendbid.app", "SuperAdmin@123!", "/admin — utilisateurs, transferts, agents, réconciliation"],
        ["partner@sendbid.app", "Partner@123!", "/partner — vue partenaire"],
    ],
    widths=[2.2, 1.6, 3.2],
)
doc.add_page_break()

# ============ RÉPARTITION ============
H("2. Répartition des rôles (4 testeurs)")
table(
    ["Testeur", "Mission", "Comptes"],
    [
        ["Superviseur", "Panel admin + observation temps réel", "superadmin@sendbid.app"],
        ["Stagiaire 1", "Parcours CLIENT SENDBID", "client@demo.com, boss@sendbid.app"],
        ["Stagiaire 2", "Parcours AGENT PAYBID", "agent@paybid.app, runner@paybid.app"],
        ["Stagiaire 3", "Parcours AGENCE PAYBID (multi-rôles)", "responsable / guichet1 / guichet2 / controleur"],
    ],
    widths=[1.6, 2.6, 2.8],
)

H("2.1 Comment rapporter un bug", 2)
P(
    "Pour chaque anomalie, noter : ID du test, écran, action effectuée, résultat attendu, "
    "résultat obtenu, capture d'écran, sévérité (Bloquante / Majeure / Mineure / Cosmétique)."
)
doc.add_page_break()

# ============ STAGIAIRE 1 ============
H("3. Cahier STAGIAIRE 1 — Client SENDBID", 1, BROWN)
P("Connexion : https://sendbid.51-195-109-156.sslip.io — client@demo.com / Demo@123! / PIN 123456", size=9, italic=True)
rows1 = [
    ["C01", "Connexion", "Se connecter avec email + mot de passe", "Accès à l'accueil, solde wallet visible"],
    ["C02", "Sécurité", "Se déconnecter puis se reconnecter, saisir PIN 123456", "Déverrouillage PIN ; un PIN faux doit être refusé"],
    ["C03", "Biométrie", "Paramètres > Sécurité > activer biométrie (mobile)", "Toggle actif ; prochaine ouverture propose l'empreinte"],
    ["C04", "Accueil", "Parcourir le tableau de bord", "Solde, actions rapides, derniers transferts affichés"],
    ["C05", "Bénéficiaires", "Ajouter un bénéficiaire (nom, pays, téléphone, mode)", "Bénéficiaire créé, visible dans la liste avec drapeau pays"],
    ["C06", "Bénéficiaires", "Le marquer favori, rechercher, filtrer par pays", "Favori en tête de liste, recherche et filtre OK"],
    ["C07", "Transfert", "Nouveau transfert espèces vers le bénéficiaire", "Récapitulatif frais + total avant validation"],
    ["C08", "Transfert", "Valider avec le PIN", "Enchère lancée, statut visible dans Mes transferts"],
    ["C09", "Wallet", "Recharger par carte (Stripe test : 4242 4242 4242 4242)", "Solde crédité après validation 3DS"],
    ["C10", "Wallet", "Recharger via PayPal", "Flow PayPal puis retour app, solde crédité"],
    ["C11", "Wallet", "Demander un retrait bancaire (IBAN test)", "Demande enregistrée, visible dans l'historique"],
    ["C12", "Reçu", "Ouvrir un transfert terminé puis télécharger le reçu PDF", "PDF généré et téléchargeable"],
    ["C13", "Chat", "Ouvrir le chat d'un transfert, envoyer un message", "Zone de saisie visible au-dessus de la barre système"],
    ["C14", "Profil", "Modifier l'email (flux code OTP)", "Code reçu par email, saisie du code, email mis à jour"],
    ["C15", "Profil", "Vérifier le rafraîchissement du profil après modification", "Nouvelles infos visibles sans reconnexion"],
    ["C16", "Notifications", "Observer les notifications in-app", "Toasts modernes en bas d'écran, pas de popup bloquante"],
    ["C17", "Langue", "Changer la langue dans Paramètres", "Interface traduite sur les écrans principaux"],
    ["C18", "Thème", "Basculer en mode sombre", "Tous les écrans lisibles en dark mode"],
    ["C19", "Parrainage", "Partager le lien via WhatsApp", "Le lien contient le vrai code de parrainage"],
    ["C20", "Déconnexion", "Se déconnecter", "Retour propre à l'écran de connexion"],
]
table(["ID", "Écran", "Action", "Résultat attendu"], rows1, widths=[0.5, 1.2, 3.0, 2.6])
doc.add_page_break()

# ============ STAGIAIRE 2 ============
H("4. Cahier STAGIAIRE 2 — Agent PAYBID", 1, BROWN)
P("Connexion : https://sendbid.51-195-109-156.sslip.io/paybid — agent@paybid.app / Agent@123! / PIN 123456", size=9, italic=True)
rows2 = [
    ["A01", "Connexion", "Login agent email + mot de passe", "Accès au dashboard agent"],
    ["A02", "Sécurité", "Vérifier la demande de PIN/biométrie au login", "Écran PIN affiché ; biométrie proposée sur mobile"],
    ["A03", "Disponibilité", "Basculer le toggle Disponible ON/OFF", "Statut changé + toast de confirmation"],
    ["A04", "Enchères", "Onglet Offres en direct, voir les enchères LIVE", "Liste temps réel (badge LIVE actif)"],
    ["A05", "Enchères", "Ouvrir une offre, proposer des frais inférieurs, Envoyer", "PIN ou empreinte demandé AVANT envoi"],
    ["A06", "Enchères", "Après envoi de l'offre", "Message commission détaillé dans la devise du transfert"],
    ["A07", "Enchères", "Tenter une offre supérieure ou égale au plafond client", "Refus avec message clair"],
    ["A08", "Scan", "Ouvrir Scanner, autoriser la caméra", "Caméra active + lampe torche fonctionnelle"],
    ["A09", "Scan", "Scanner le QR client ou saisir le code manuellement", "Détail du transfert affiché"],
    ["A10", "Remise", "Confirmer la remise", "PIN/empreinte demandé puis succès + gain affiché"],
    ["A11", "Caisse", "Onglet Gestion, Déclarer espèces", "PIN demandé puis solde caisse mis à jour"],
    ["A12", "Caisse", "Remise d'excédent, Confirmer", "PIN demandé puis versement enregistré"],
    ["A13", "Caisse", "Vérifier le placeholder du montant", "Devise locale affichée (XOF...), pas EUR en dur"],
    ["A14", "Mouvements", "Consulter l'historique des opérations caisse", "Liste datée, montants en devise locale"],
    ["A15", "Wallet agent", "Menu > Mes plafonds / Mes documents", "Les pages s'ouvrent (pas de retour au Tableau)"],
    ["A16", "Profil", "Profil > Mettre à jour l'application", "Vérification version : toast « à jour » ou popup téléchargement"],
    ["A17", "Profil", "Paramètres > Sécurité : PIN, mot de passe, sessions", "Écrans accessibles et fonctionnels"],
    ["A18", "Encours", "Envoyer une demande d'encours", "Demande transmise, toast de succès"],
    ["A19", "Dark mode", "Basculer le thème sombre", "Tous les écrans PAYBID lisibles"],
    ["A20", "Déconnexion", "Se déconnecter", "Confirmation puis retour login propre"],
]
table(["ID", "Écran", "Action", "Résultat attendu"], rows2, widths=[0.5, 1.2, 3.0, 2.6])
doc.add_page_break()

# ============ STAGIAIRE 3 ============
H("5. Cahier STAGIAIRE 3 — Agence PAYBID (multi-rôles)", 1, BROWN)
P("Tester successivement : responsable@paybid.app / guichet1 / guichet2 / controleur@paybid.app", size=9, italic=True)
rows3 = [
    ["G01", "Responsable", "Login responsable@paybid.app", "Vue supervision : tous les guichets visibles"],
    ["G02", "Responsable", "Créer un nouveau guichet (libellé, nom, email, mdp)", "Guichet créé, toast succès, visible dans la liste"],
    ["G03", "Responsable", "Consulter les caisses des guichets", "Soldes séparés par guichet"],
    ["G04", "Responsable", "Monitoring des opérations en cours", "Vue temps réel des encaissements"],
    ["G05", "Guichetier 1", "Login guichet1, encaisser un dépôt client (cash-in)", "Crédit sur SA caisse uniquement"],
    ["G06", "Guichetier 1", "Décaisser un retrait (code client)", "Débit de SA caisse, code validé"],
    ["G07", "Cloisonnement", "guichet1 tente d'accéder aux données de guichet2", "REFUSÉ (403) — caisses isolées"],
    ["G08", "Guichetier 2", "Login guichet2, mêmes opérations", "Caisse indépendante de guichet1"],
    ["G09", "Contrôleur", "Login controleur, consulter les opérations", "Accès lecture OK"],
    ["G10", "Contrôleur", "Tenter une action d'écriture (déclaration, encaissement)", "REFUSÉ — rôle lecture seule"],
    ["G11", "Responsable", "Vérifier la remontée des actions des guichets", "Mouvements attribués au bon guichet"],
    ["G12", "Multi-agences", "Login agency@paybid.app ou hq@paybid.app", "Vue réseau multi-agences"],
]
table(["ID", "Rôle", "Action", "Résultat attendu"], rows3, widths=[0.5, 1.2, 3.0, 2.6])
doc.add_page_break()

# ============ SUPERVISEUR ============
H("6. Cahier SUPERVISEUR — Panel Admin", 1, BROWN)
P("Connexion : https://sendbid.51-195-109-156.sslip.io/admin — superadmin@sendbid.app / SuperAdmin@123!", size=9, italic=True)
rows4 = [
    ["S01", "Users", "Vérifier la liste des utilisateurs pendant les tests", "Nouveaux comptes visibles en temps réel"],
    ["S02", "Transfers", "Suivre les transferts créés par le stagiaire 1", "Statuts corrects (pending > enchère > completed)"],
    ["S03", "Agents", "Voir les agents et agences actifs", "Liste cohérente avec les connexions PAYBID"],
    ["S04", "Réconciliation", "Vérifier les soldes après les opérations caisse", "Montants cohérents avec les déclarations"],
    ["S05", "Sécurité", "Tenter d'accéder à /admin avec un compte client", "REFUSÉ — redirection login"],
    ["S06", "API", "GET /api/health", "200 — status ok, mongo up"],
]
table(["ID", "Écran", "Action", "Résultat attendu"], rows4, widths=[0.5, 1.2, 3.0, 2.6])

# ============ E2E ============
H("7. Test de bout-en-bout (binôme Stagiaire 1 + 2)")
P("Le test le plus important : il valide toute la chaîne de valeur.", bold=True)
steps = [
    ["1", "Stagiaire 1", "Crée un transfert espèces (ex : 100 EUR vers un bénéficiaire)"],
    ["2", "Stagiaire 2", "Voit l'offre LIVE, enchérit à frais réduit, PIN, gagne"],
    ["3", "Stagiaire 1", "Reçoit le code de retrait 10 chiffres + QR"],
    ["4", "Stagiaire 2", "Scanne le QR ou saisit le code, Confirme la remise, PIN"],
    ["5", "Stagiaire 1", "Transfert COMPLETED + reçu PDF disponible"],
    ["6", "Stagiaire 2", "Commission créditée dans son wallet agent"],
    ["7", "Superviseur", "Vérifie le transfert dans /admin"],
]
table(["#", "Qui", "Action"], steps, widths=[0.4, 1.4, 5.0])

H("8. Limites connues (NE PAS remonter comme bugs)")
for it in [
    "Mobile Money (Wave/Orange/MTN) : bouton présent mais simulation — agrégateur non branché.",
    "SMS bénéficiaire : nécessite les clés Twilio production.",
    "Stripe / PayPal : mode test/sandbox — ne pas utiliser de vraies cartes.",
    "support@sendbid.app : adresse placeholder — le formulaire de contact stocke un ticket.",
    "Documents légaux : textes génériques en attente de validation juridique.",
    "Photo de profil : upload non implémenté à ce jour.",
]:
    doc.add_paragraph(it, style="List Bullet")

H("9. Template de rapport de bug")
table(
    ["Champ", "À remplir"],
    [
        ["ID test", "ex : A05"],
        ["Écran", ""],
        ["Action effectuée", ""],
        ["Résultat attendu", ""],
        ["Résultat obtenu", ""],
        ["Sévérité", "Bloquante / Majeure / Mineure / Cosmétique"],
        ["Capture", "joindre screenshot"],
        ["Compte utilisé", ""],
        ["Navigateur / Appareil", ""],
    ],
    widths=[1.8, 5.0],
)

doc.save(r"C:\Users\Utilisateur\Desktop\sendbid-v02\docs\Cahier_de_Tests_SENDBID_PAYBID.docx")
print("OK — fichier généré")
