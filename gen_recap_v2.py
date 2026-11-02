# -*- coding: utf-8 -*-
"""Complète le document de référence (images/wireframes conservés)
en ajoutant la partie D — Modifications techniques appliquées."""
import docx
from docx.shared import Pt
import datetime

SRC = r"C:\Users\Utilisateur\Downloads\SendBid_Paybid_Recapitulatif_Global_v2.docx"
doc = docx.Document(SRC)

def _style(name):
    for s in doc.styles:
        if s.name == name:
            return s
    return None
H1 = _style("Heading 1")
H2 = _style("Heading 2")
LP = _style("List Paragraph")

def h1(t): doc.add_paragraph(t, style=H1)
def h2(t): doc.add_paragraph(t, style=H2)
def para(t, bold=False, italic=False):
    p = doc.add_paragraph(); r = p.add_run(t); r.bold = bold; r.italic = italic
def item(t):
    p = doc.add_paragraph(style=LP); p.add_run("• " + t)
def note(t): doc.add_paragraph(t, style=LP)

doc.add_page_break()
h1("D — Modifications techniques appliquées (complément)")
para("Cette partie complète les sections A, B et C : elle liste l'ensemble des modifications effectivement livrées sur la version avancée, classées par thématique, avec les fichiers concernés pour le portage.", italic=True)

SECTIONS = [
("D.1 — Sécurité, authentification et biométrie", [
 "Flux « Code PIN oublié ? » par OTP email : routers/auth/pin.py — forgot-send (code 6 chiffres à l'email enregistré, hashé, 10 min, 5 essais), forgot-verify (jeton de reset unique), pin/reset (nouveau PIN + notification de sécurité).",
 "Frontend : src/components/PinRecovery.tsx (modale 3 étapes : envoi → code → nouveau PIN + confirmation).",
 "AppLockGate.tsx : « Annuler » ne déconnecte plus — ouvre la récupération ; cancelLabel = « Code PIN oublié ? ».",
 "PinGate.tsx : prop cancelLabel + useSafeAreaInsets (bouton non masqué par la barre de navigation Android).",
 "Biométrie sur les 14 points PinGate (SENDBID + PAYBID) : login, verrouillage, transfert, P2P, retrait, enchère, caisse, scan — transaction_token accepté par require_transaction_auth.",
 "change_pin / change_password réparés (re-fetch hash Mongo) ; rate-limit 10/min sur login, OTP, forgot/reset, agent signup ; OTP masqués dans les logs ; codes de retrait crypto.",
 "/agent/validate-code restreint aux agents (PII masquées) ; list_bids vérifie la propriété ; /complete-mock désactivé en prod ; session_id KYC validé ; HTML échappé ; envoi email lève 503.",
 "require_verified_user sur wallet/P2P/transferts ; require_kyc_for_amount (plafonds AML) ; require_transaction_auth (5 échecs → 15 min).",
]),
("D.2 — Comptabilité et opérations financières", [
 "Double écriture caisse agent (routers/agent/wallet_qr.py) : recharge = client +X / caisse +X / wallet agent −X ; retrait = client −X / caisse −X (devise locale) / wallet agent +X.",
 "Débit wallet agent atomique AVANT crédit client (find_one_and_update filtré, rollback si échec) ; conversion FX quand devises diffèrent.",
 "Motif enrichi : nom du client + counterparty sur les mouvements ; prévisualisation scan : cash_amount local séparé du montant wallet.",
 "Atomicité : transfers/complete (escrow conditionnel), cashout réservé à l'agent assigné, confirm consomme le draft avant débit + rollback, webhook Stripe signé + FX, P2P débit conditionnel + rollback.",
]),
("D.3 — Escrow, enchères et remboursements", [
 "Cycle : transfert confirmé → transfer_escrow (fonds bloqués) → COMPLETED (release agent) / EXPIRED ≥ 200 EUR (refund auto) / ABSORBED < 200 EUR (plateforme).",
 "retry-auction : re-blocage atomique des fonds + vérification du solde avant relance (l'ancienne version relançait sans re-débiter).",
 "Remboursement lié au transfert (transfer_id + ref_transfer_id) : reçu avec timeline réelle et statut « Complété ».",
 "Bouton « Modifier puis relancer » sur enchère expirée : récap pré-rempli → ajustement frais/bénéficiaire → nouvelle enchère.",
 "auction.tsx : verifyTerminalStatus() — un événement WebSocket obsolète n'écrase plus un statut plus récent.",
]),
("D.4 — Conversion FX et montants", [
 "services/fx.py → api-forexplatform.sendbid.app (cache 60 s, pivot EUR) : seule source de vérité pour transferts, P2P, retraits, Stripe, gains agents, enchères, cash.",
 "Conversion synchrone à la frappe ; arrondi par devise (2 déc. EUR, 0 XAF) ; taux adaptatif + inverse (« 1 EUR = 655,96 XAF ») — corrige « 2 EUR » affiché pour 1000 XAF (réel 1,52 EUR).",
]),
("D.5 — Libellés et internationalisation", [
 "src/txLabels.ts : jamais de type technique affiché (transfer_escrow → « Fonds bloqués — transfert », refund → « Remboursement — enchère expirée », declare/settlement/transfer_payout…). Appliqué sur 11+ écrans des 2 apps.",
 "src/i18n : dictionnaires FR/EN/ES/PT/AR/DE/IT complets (~900 chaînes chacun), écrans principaux migrés vers t().",
]),
("D.6 — Interface et expérience utilisateur", [
 "CenteredModal.tsx : safe-area, centrage, max-height 88 %, scroll interne, clavier Android corrigé (modales espèces, Stripe, PayPal).",
 "Liens externes (paybid/transfer/[id].tsx) : openURL direct + fallback wa.me — fini « Impossible d'ouvrir ce lien » ; références longs tronquées.",
 "app/contact-scan.tsx : vrai scanner expo-camera + saisie SBTag → P2P pré-rempli (avant : écran démo → dashboard) ; bouton « Scanner un SBTag » dans P2P.",
 "toastBus : type warning + titre ; aucun catch silencieux ; spinners + anti-double-clic partout.",
 "Faux succès supprimés : withdraw (banque/momo/PayPal → « Bientôt »), add-card, call.tsx (composeur natif), next-round, sessions, security, support-chat, earnings.",
 "transfer/new.tsx : formulaire vidé après initiation ; écran « Transfert initié » : intro animée.",
]),
("D.7 — Application PAYBID (agent)", [
 "paybid/scan.tsx : montant espèces locales + wallet client, PIN obligatoire ; cash.tsx/float.tsx : libellés FR + nom client + refs tronquées.",
 "agency/cashin-cashout sous PIN ; auctions : offre 60 s + PinGate + anti-double-tap ; transfer/[id] : remise en 2 étapes ; FloatTx.counterparty ; code retrait 10 chiffres.",
]),
("D.8 — Panel administrateur web", [
 "Dashboard enrichi (web_panels/admin.py + admin.html) : revenus frais (fees_eur), expirés/remboursés, centre d'alertes cliquable, tableau « Dernières requêtes » rendu.",
 "Demandes d'augmentation de limites : visibles + Approuver/Refuser ; fiche user : crédit, KYC, PIN, MDP, suspension → admin_audit_log.",
 "Sections : users, agents, transferts, enchères, offres, requêtes, notifications, wallets, audit, chat 3 parties ; CSRF sur /api/web/*.",
]),
("D.9 — Notifications, push et paiements", [
 "Push device agents sur nouvelles offres + boucle marketing ; comptage réel des push réussies ; create_notification in-app (ajustement, PIN reset, P2P).",
 "services/notify.py : SendGrid + fallback SMTP Gmail + Twilio.",
 "Stripe : webhook signé + FX, modales safe-area ; PayPal : défaut live en prod ; limites personnalisables admin.",
]),
("D.10 — Build, déploiement et configuration", [
 "android/build.gradle : minSdkVersion = 24 forcé sur tous les sous-projets (erreur prefab corrigée) ; NDK auto-installé.",
 "frontend/.env : EXPO_PUBLIC_BACKEND_URL=https://sendbid.51-195-109-156.sslip.io — l'ancienne URL (57-129-179-22) causait « Impossible de joindre le serveur ».",
 "APP_VARIANT=sendbid|paybid → com.sendbid.app / com.paybid.app ; APK ~116 MB exclus de git ; réécritures Traefik vers /api/web/*.",
]),
]

for title, items in SECTIONS:
    h2(title)
    for i in items:
        item(i)

doc.add_page_break()
h1("D — Points à clarifier")
para("Choix métier appliqués par défaut dans cette version — à confirmer avant portage :")
note("Seuil 200 EUR : en dessous, l'enchère sans agent est absorbée par la plateforme (pas de remboursement) ; au-dessus, refund automatique. Confirmer la politique.")
note("Marge FX : fx_margin_percent (~1 %) renvoyée par le corridor mais non appliquée au taux client — décider si elle doit réduire le reçu bénéficiaire.")
note("Sessions JWT : valides 7 jours même après « révocation » (mode stateless).")
note("Inscription PAYBID : redirection vers la connexion après signup — décider si un flux continu (OTP → PIN → attente d'approbation) est souhaité.")
note("« PIN oublié » : le canal retenu est l'OTP email ; un OTP SMS peut être ajouté si souhaité.")

h1("D — Ordre de portage conseillé")
for i, t in enumerate([
    "Sécurité (D.1) : PIN oublié, biométrie, durcissements — indispensable en premier.",
    "Comptabilité (D.2) : double écriture cash et atomicité — le plus critique financièrement.",
    "Escrow / enchères (D.3) : refund, relance sécurisée, lien remboursement ↔ transfert.",
    "Interface (D.6) puis libellés et i18n (D.5).",
    "Conversion FX (D.4) : synchronisation et arrondis.",
    "PAYBID (D.7), notifications et paiements (D.9).",
    "Panel admin (D.8) puis build et configuration (D.10).",
    "Valider les points métier de « D — Points à clarifier » en fin de portage.",
], start=1):
    doc.add_paragraph(f"{i}. {t}")

doc.add_paragraph()
para("Complément généré le " + datetime.date.today().strftime("%d/%m/%Y") + " — version avancée sendbid-v02. Chaque sous-section est autonome et testable.", italic=True)

doc.save(SRC)
print("DOCX_OK")
