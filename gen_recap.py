# -*- coding: utf-8 -*-
"""Génère SendBid_Paybid_Recapitulatif_Global.docx — structure identique au doc de référence."""
import docx
from docx.shared import Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH
import datetime

doc = docx.Document()
st = doc.styles["Normal"]
st.font.name = "Calibri"
st.font.size = Pt(11)

def h1(t): doc.add_heading(t, level=1)
def h2(t): doc.add_heading(t, level=2)
def para(t, bold=False, italic=False):
    p = doc.add_paragraph()
    r = p.add_run(t); r.bold = bold; r.italic = italic
    return p
def item(t): doc.add_paragraph(t, style="List Bullet")
def note(t): doc.add_paragraph(t, style="List Paragraph")

# ══════════════ PAGE DE TITRE ══════════════
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("SENDBID · PAYBID"); r.bold = True; r.font.size = Pt(26)
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("Récapitulatif global des modifications appliquées"); r.font.size = Pt(16)
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
p.add_run("Date : " + datetime.date.today().strftime("%d %B %Y"))
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
p.add_run("Base : sendbid-v02 (version avancée) — à porter sur la version de référence")
doc.add_paragraph()
para("Ce document réunit en un seul fichier l'ensemble des correctifs, évolutions et nouvelles fonctionnalités appliqués sur l'écosystème SENDBID (application client) et PAYBID (application agent), classés par thématique. Chaque point indique les fichiers concernés afin de permettre un portage complet et sans omission vers la version de référence.")

doc.add_page_break()
h1("Sommaire")
for s in ["A — Sécurité, authentification et biométrie","B — Comptabilité et opérations financières","C — Escrow, enchères et remboursements","D — Conversion FX et montants","E — Libellés et internationalisation","F — Interface et expérience utilisateur","G — Application PAYBID (agent)","H — Panel administrateur web","I — Notifications et push","J — Paiements","K — Build, déploiement et configuration","L — Points à clarifier","M — Ordre de portage conseillé"]:
    doc.add_paragraph(s, style="List Number")
doc.add_page_break()

# ══════════════ A — SÉCURITÉ ══════════════
h1("A — Sécurité, authentification et biométrie")
para("Durcissement complet du parcours d'authentification : récupération de PIN par OTP email (remplace la déconnexion forcée), biométrie sur toutes les demandes de PIN, et verrous serveur sur les opérations sensibles.")

h2("A.1 — Flux « Code PIN oublié ? » (OTP email)")
item("Backend routers/auth/pin.py — POST /auth/pin/forgot-send : code à 6 chiffres envoyé à l'email enregistré du compte (hashé en base, expire en 10 min, 5 tentatives max, email masqué renvoyé à l'app).")
item("POST /auth/pin/forgot-verify : échange le code contre un jeton de reset à usage unique (10 min).")
item("POST /auth/pin/reset : applique le nouveau PIN, consomme le jeton, envoie une notification de sécurité au titulaire.")
item("Frontend src/components/PinRecovery.tsx (nouveau) : modale en 3 étapes — envoi du code → saisie du code → nouveau PIN + confirmation, bouton « Renvoyer le code ».")
item("src/components/AppLockGate.tsx : le bouton « Annuler » ne déconnecte plus — il ouvre PinRecovery. cancelLabel = « Code PIN oublié ? ».")
item("src/components/PinGate.tsx : prop cancelLabel optionnelle (défaut « Annuler ») ; useSafeAreaInsets → paddingBottom += insets.bottom pour que le bouton ne soit plus masqué par la barre de navigation Android.")

h2("A.2 — Biométrie sur toutes les demandes de PIN")
item("PinGate : allowBiometric = true par défaut — empreinte / Face ID proposé sur login, verrouillage app, transfert, P2P, retrait, enchère, caisse, scan agent (14 points contrôlés, SENDBID + PAYBID).")
item("La biométrie produit un transaction_token accepté par require_transaction_auth sur tous les endpoints financiers.")
item("POST /auth/biometric-verify : token signé vérifié côté serveur (biometric_enabled + biometric_token en base).")

h2("A.3 — Durcissements auth et endpoints")
item("change_pin / change_password : récupération du hash depuis Mongo (get_current_user le retire) — routes mortes réparées.")
item("Rate limiting (core/rate_limit.py) sur login, OTP verify/resend, forgot/reset, agent signup : 10/min.")
item("OTP masqués dans les logs ; codes de retrait générés en secrets crypto (core/security.py).")
item("/agent/validate-code restreint aux agents, PII masquées ; list_bids vérifie la propriété du transfert ; /complete-mock désactivé en production.")
item("KYC : session_id validé (non vide, ≤ 128) ; HTML échappé dans les templates de transfert ; envoi email OTP lève 503 si échec.")

h2("A.4 — Vérification et plafonds")
item("require_verified_user (core/deps.py) sur wallet, P2P et transferts — email + téléphone vérifiés exigés.")
item("require_kyc_for_amount : plafonds de transfert par tier KYC (norme AML).")
item("require_transaction_auth : PIN 6 chiffres OU token biométrique — 5 échecs → blocage 15 min.")

# ══════════════ B — COMPTABILITÉ ══════════════
doc.add_page_break()
h1("B — Comptabilité et opérations financières")
para("Correction fondamentale : aucune création ni destruction d'e-money. Chaque opération cash produit 3 écritures cohérentes.")

h2("B.1 — Double écriture caisse agent (routers/agent/wallet_qr.py)")
item("Recharge client : wallet client +X · caisse agent +X (devise locale) · wallet agent −X (il vend son e-money).")
item("Retrait client : wallet client −X · caisse agent −X (devise locale convertie) · wallet agent +X (il rachète l'e-money).")
item("Le débit du wallet agent est atomique (find_one_and_update filtré balance >= amount) et s'effectue AVANT le crédit client, avec rollback si échec.")
item("Conversion FX (services/fx.py) quand devise client ≠ devise agent — la caisse est débitée dans sa devise locale (correction du bug « caisse insuffisante » EUR/XAF).")
item("Motif enrichi avec le nom du client + champ counterparty sur les mouvements ; prévisualisation scan : montant espèces local (cash_amount) séparé du montant wallet client.")

h2("B.2 — Atomicité généralisée")
item("transfers/complete.py : débit escrow conditionnel — fini le double paiement par race.")
item("cashout réservé à l'agent assigné — fini le vol de commission.")
item("transfers/confirm : le draft est consommé avant le débit, rollback si l'insert échoue, montants revérifiés côté serveur.")
item("Webhook Stripe signé + conversion FX dans le webhook.")
item("P2P (routers/wallet/p2p.py) : débit conditionnel + rollback du crédit destinataire en cas d'échec.")

# ══════════════ C — ESCROW / ENCHÈRES ══════════════
doc.add_page_break()
h1("C — Escrow, enchères et remboursements")
para("Cycle complet et sécurisé : les fonds sont bloqués le temps de l'enchère puis libérés ou remboursés selon l'issue.")

item("Transfert confirmé → transfer_escrow (−montant) : fonds bloqués en garantie.")
item("Agent remet le cash → COMPLETED → release à l'agent.")
item("Aucun agent et montant ≥ 200 EUR → EXPIRED → remboursement automatique du client.")
item("Aucun agent et montant < 200 EUR → ABSORBED : la plateforme prend le transfert en charge (politique métier à valider).")
item("retry-auction : re-bloque les fonds de façon atomique et vérifie le solde avant relance — l'ancienne version relançait sans re-débiter (trou de caisse).")
item("Le remboursement est lié au transfert d'origine (transfer_id + ref_transfer_id) : le reçu affiche la timeline réelle (créé → bloqué → expiré → remboursé).")
item("Bouton « Modifier puis relancer » sur l'écran d'enchère expirée : récap pré-rempli, ajustement des frais / bénéficiaire, puis nouvelle enchère propre.")
item("auction.tsx : verifyTerminalStatus() — un événement WebSocket terminal obsolète ne peut plus écraser un statut plus récent (re-fetch /transfers/{id} avant d'appliquer ABSORBED/EXPIRED).")

# ══════════════ D — FX ══════════════
h1("D — Conversion FX et montants")
para("Le microservice FX est la seule source de vérité ; les valeurs affichées sont dynamiques et correctement arrondies.")

item("services/fx.py → api-forexplatform.sendbid.app : cross_rate / convert, cache 60 s, pivot EUR en secours.")
item("Consommé par : transferts, P2P, retraits, webhook Stripe, gains agents, enchères multi-devises, opérations cash.")
item("Aucun taux statique côté frontend ; GET /transfers/fx-rate renvoie rate + fx_margin_percent du corridor.")
item("Conversion synchrone à la frappe (plus de useEffect bidirectionnel lent) ; arrondi par devise (2 décimales EUR, 0 XAF/XOF) ; taux adaptatif (0.0015 + taux inverse « 1 EUR = 655,96 XAF ») — corrige l'affichage « 2 EUR » pour 1000 XAF (réel : 1,52 EUR).")

# ══════════════ E — LIBELLÉS / I18N ══════════════
doc.add_page_break()
h1("E — Libellés et internationalisation")

h2("E.1 — Libellés FR unifiés (src/txLabels.ts)")
para("Jamais de type technique affiché à l'utilisateur. Mapping centralisé appliqué sur 11+ écrans des deux applications :")
item("transfer_escrow → Fonds bloqués — transfert ; refund → Remboursement — enchère expirée.")
item("wallet_recharge / wallet_withdraw → Recharge / Retrait du wallet ; p2p_in / p2p_out → Argent reçu / envoyé (P2P).")
item("declare, payout, cashin, settlement, adjustment, transfer_payout → Déclaration de caisse, Paiement bénéficiaire, Encaissement client, Versement au siège, Régularisation, Remise transfert.")
item("agent_earnings → Gain agent ; admin_adjustment → Ajustement manuel.")
item("Appliqué sur : accueil, wallet, « Mes opérations », détail opération, reçu transfert, transfer/[id], enchères et historiques PAYBID (float, cash, wallet).")

h2("E.2 — Internationalisation (src/i18n/)")
item("Dictionnaires complets : FR (source), EN, ES, PT, AR, DE, IT — ~900 chaînes chacun, traduction automatique via t() / TText.")
item("Écrans principaux SENDBID et PAYBID migrés vers t().")

# ══════════════ F — UX/UI ══════════════
doc.add_page_break()
h1("F — Interface et expérience utilisateur")

h2("F.1 — Modales et clavier")
item("src/components/CenteredModal.tsx : safe-area, centrage, max-height 88 %, scroll interne, gestion clavier — Android ne compresse plus la carte (modales « Déclarer espèces », « Remise d'excédent » corrigées).")
item("Modales Stripe / PayPal : header non masqué par l'encoche.")

h2("F.2 — Liens externes et débordements")
item("paybid/transfer/[id].tsx — openExternal() : openURL direct (canOpenURL renvoyait de faux négatifs pour tel: sur Android) + fallback wa.me pour WhatsApp + message clair si numéro absent.")
item("Références et IDs longs : numberOfLines, flexShrink, troncature dans les listes et détails caisse — plus de débordement.")

h2("F.3 — Scan QR contact (app/contact-scan.tsx, nouveau)")
item("Scanner réel expo-camera + saisie manuelle SBTag → décode https://{APP_DOMAIN}/pay/{profile_id} → envoi P2P pré-rempli.")
item("contacts.tsx : « Scanner un QR contact » pointe sur /contact-scan (avant : écran démo /agent/scan → retour dashboard).")
item("wallet/p2p.tsx : bouton « Scanner un SBTag (QR) » dans la section destinataire.")

h2("F.4 — Toasts, chargements et honnêteté")
item("src/toastBus.ts : type warning + titre optionnel ; succès ET échecs visibles, aucun catch silencieux ; spinners sur tous les boutons API + gardes anti-double-clic.")
item("withdraw.tsx : méthodes banque/momo/PayPal désactivées « Bientôt » (elles débitaient sans virement) ; add-card désactivé proprement ; call.tsx : faux appel « chiffré E2E » remplacé par le composeur natif.")
item("next-round, upgrade, contacts, sessions, security, support-chat, earnings : suppression des faux succès après erreur API ; guards anti-crash sur earnings.")

h2("F.5 — Transfert")
item("transfer/new.tsx : formulaire vidé après initiation de l'enchère.")
item("Écran « Transfert initié » : intro animée (globe centré puis à gauche, textes stables).")

# ══════════════ G — PAYBID ══════════════
doc.add_page_break()
h1("G — Application PAYBID (agent)")
item("paybid/scan.tsx : recharge / retrait client — montant en espèces locales + montant wallet client séparés, PIN obligatoire.")
item("paybid/cash.tsx et float.tsx : déclarations, approvisionnement, mouvements — libellés FR, nom du client, références tronquées.")
item("paybid/agency/cashin.tsx / cashout.tsx : opérations agence sous PIN.")
item("paybid/(tabs)/auctions.tsx : offre dans la fenêtre de 60 s, PinGate + garde anti-double-tap.")
item("paybid/transfer/[id].tsx : remise en 2 étapes (code → identité → remise confirmée) ; type FloatTx enrichi de counterparty.")
item("Seuil du code de retrait : 10 chiffres.")

# ══════════════ H — PANEL ADMIN ══════════════
h1("H — Panel administrateur web")
para("routers/web_panels/admin.py + templates/panels/admin.html :")
item("Dashboard enrichi : utilisateurs, agents, transferts, volume, float caisse, revenus frais (fees_eur), expirés/remboursés, guichets — calculés dans _admin_kpis().")
item("Centre d'alertes consolidé : recharges caisse, avances, litiges, enchères bloquées > 15 min, agents à valider, KYC en attente — avec liens directs de traitement.")
item("Tableau « Dernières requêtes » rendu (données chargées mais jamais affichées auparavant).")
item("Demandes d'augmentation de limites : visibles + boutons Approuver / Refuser.")
item("Fiche utilisateur complète : crédit, vérification, PIN, mot de passe, suspension — chaque action tracée dans admin_audit_log (acteur / avant / après / motif).")
item("Sections : utilisateurs, agents, transferts, enchères live, offres, requêtes, notifications, wallets, audit, chat 3 parties par transfert ; CSRF sur /api/web/*.")

# ══════════════ I — NOTIFICATIONS ══════════════
doc.add_page_break()
h1("I — Notifications et push")
item("create_notification in-app (routers/notifications.py) — reçu par l'utilisateur pour chaque événement important (ajustement admin, PIN réinitialisé, virement P2P reçu…).")
item("Push device des agents sur nouvelles offres + boucle marketing ; comptage corrigé des push réellement réussies.")
item("services/notify.py : email SendGrid + fallback SMTP Gmail, SMS Twilio — send_email / send_sms.")

# ══════════════ J — PAIEMENTS ══════════════
h1("J — Paiements")
item("Stripe : webhook signé, conversion FX dans le webhook, modales safe-area.")
item("PayPal : défaut live en production (PAYPAL_MODE env prioritaire).")
item("Retrait / recharge UX retravaillés ; limites personnalisables côté admin.")

# ══════════════ K — BUILD ══════════════
h1("K — Build, déploiement et configuration")
item("frontend/android/build.gradle : gradle.projectsEvaluated force minSdkVersion = 24 sur tous les sous-projets (corrige l'erreur prefab « minSdk 22 vs 24 »).")
item("frontend/.env : EXPO_PUBLIC_BACKEND_URL=https://sendbid.51-195-109-156.sslip.io — l'ancienne URL (57-129-179-22, injoignable) causait le message « Impossible de joindre le serveur ».")
item("APP_VARIANT=sendbid|paybid → package com.sendbid.app / com.paybid.app.")
item("APK release : gradlew.bat assembleRelease → app/build/outputs/apk/release/app-release.apk (~116 MB) ; fichiers *-release.apk exclus de git (.gitignore — limite 100 MB).")
item("Dokploy / Traefik : réécritures /admin, /superadmin, /sendbid, /paybid, /partner, /agency → /api/web/* ; NDK installé automatiquement par Gradle.")

# ══════════════ L — POINTS À CLARIFIER ══════════════
doc.add_page_break()
h1("L — Points à clarifier")
para("Les points suivants sont des choix métier appliqués par défaut dans cette version ; ils méritent confirmation avant portage :")
note("Seuil de 200 EUR : en dessous, l'enchère sans agent est « absorbée » par la plateforme (pas de remboursement ni d'annulation client) ; au-dessus, le client est remboursé automatiquement. Confirmer cette politique.")
note("Marge FX : le corridor renvoie fx_margin_percent (~1 %) mais cette marge n'est pas appliquée au taux affiché — le client reçoit le taux marché brut. Décider si la marge doit réduire le montant reçu par le bénéficiaire.")
note("Sessions JWT : valides 7 jours même après « révocation » (limitation du mode stateless).")
note("Inscription PAYBID : le parcours redirige actuellement vers la page de connexion après signup — décider si l'on veut un flux continu (OTP → création PIN → attente d'approbation).")
note("Date de naissance dans « PIN oublié » : vérifiée seulement si renseignée en base ; le canal retenu est l'OTP email — confirmer si un OTP SMS doit être ajouté.")

# ══════════════ M — ORDRE DE PORTAGE ══════════════
h1("M — Ordre de portage conseillé")
for i, t in enumerate([
    "Sécurité (section A) : PIN oublié, biométrie, durcissements — indispensable avant tout.",
    "Comptabilité (section B) : double écriture cash et atomicité — le plus critique financièrement.",
    "Escrow / enchères (section C) : refund, relance sécurisée, lien remboursement ↔ transfert.",
    "Interface (section F) puis libellés et i18n (section E).",
    "Conversion FX (section D) : synchronisation et arrondis.",
    "PAYBID (section G) puis notifications (I) et paiements (J).",
    "Panel admin (section H) puis build et configuration (section K).",
    "Valider les points métier de la section L en fin de portage.",
], start=1):
    doc.add_paragraph(f"{i}. {t}")

doc.add_paragraph()
para("Document généré pour le portage de la version avancée vers la version de référence. Chaque section est autonome et testable.", italic=True)

doc.save(r"C:\Users\Utilisateur\Desktop\sendbid-v02\docs\SendBid_Paybid_Recapitulatif_Global.docx")
print("DOCX_OK")
