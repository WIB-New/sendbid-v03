# -*- coding: utf-8 -*-
"""Ajoute la section E — Correctifs fonctionnels issus des récapitulatifs
SENDBID / PAYBID + cahier des charges (Prompt master) au document final."""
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
H1, H2, LP = _style("Heading 1"), _style("Heading 2"), _style("List Paragraph")

def h1(t): doc.add_paragraph(t, style=H1)
def h2(t): doc.add_paragraph(t, style=H2)
def para(t, bold=False, italic=False):
    p = doc.add_paragraph(); r = p.add_run(t); r.bold = bold; r.italic = italic
def item(t):
    p = doc.add_paragraph(style=LP); p.add_run("• " + t)
def note(t): doc.add_paragraph(t, style=LP)

doc.add_page_break()
h1("E — Correctifs fonctionnels (récapitulatifs SENDBID & PAYBID)")
para("Cette section reprend les correctifs fonctionnels demandés dans les documents de synthèse (Paybid_Recapitulatif_Modifications, Sendbid_Recapitulatif_Modifications, SENDBID_Correctifs) et le cahier des charges associé (Prompt master). En cas de doublon avec une modification antérieure, la version récente prévaut.", italic=True)

h2("E.1 — Règles non négociables du cahier des charges")
item("Les frais sont calculés côté backend (source de vérité) ; le mobile affiche seulement.")
item("Les paramètres par pays (frais d'État, disponibilité mobile money…) sont configurables en base, jamais codés en dur.")
item("Les durées (20 s chargement, 30 s compte à rebours, 30 s par tour de recherche) sont en constantes de configuration modifiables.")
item("Terminologie obligatoire : « Portefeuille mobile » (jamais « Mobile Money » / « MoMo »).")
item("Aucune régression logique ; cas d'erreur gérés : réseau, aucun agent, solde insuffisant.")

h2("E.2 — Accueil et navigation (SENDBID)")
item("Bloc « Services » retiré de l'accueil ; « Mes opérations » affiche 4 éléments.")
item("« Nouveau transfert » redirige vers une page dédiée de saisie complète de la transaction.")

h2("E.3 — Authentification et biométrie")
item("Déverrouillage rapide : biométrie demandée directement si activée.")
item("Écran PIN : icône biométrie cliquable à gauche du zéro.")
item("« Activer la biométrie » : activation immédiate, sans renvoi vers les paramètres.")
item("Déconnexion : suppression des messages d'erreur intempestifs.")

h2("E.4 — Vérification KYC")
item("Responsive de la page KYC corrigé : le bouton « Plus tard » ne se confond plus avec la barre de navigation système (safe areas, marges).")
item("Possibilité de corriger l'email ou le téléphone pendant la vérification du compte.")

h2("E.5 — Formulaire de transfert, frais et montants")
item("Option « portefeuille mobile » affichée uniquement si le pays le permet (configuration en base).")
item("Calcul complet des frais côté backend : frais d'État (ex. 0,2 %), frais plateforme (1 %), frais de change (0 %), commission agent (X %) — taux stockés en base par pays.")
item("Enchères : l'offre affichée à l'agent ne montre pas la commission fixée par l'expéditeur ; l'agent accepte ou enchérit ; l'algorithme respecte l'enchère à la baisse.")
item("Détails de la transaction confirmée : montant des frais et montant envoyé affichés.")
item("Page « Détails du transfert » supprimée (champs redondants retirés).")

h2("E.6 — Recherche et attribution d'un agent PAYBID")
item("Maximum 3 propositions de frais par agent pour une même transaction.")
item("Aucun agent trouvé : maximum 3 tours de recherche de 30 s (constante de configuration).")
item("Diffusion du transfert à tous les agents de la ville du bénéficiaire.")
item("Aucune offre acceptée : retour à l'expéditeur avec proposition d'augmentation des frais (mode de calcul à confirmer).")
item("Page « Transfert initié » : chargement ~20 s avec globe animé + slogan « Nous allons confier votre transfert à un agent dans quelques instants » + compte à rebours 30 s ; si agent assigné → redirection « Suivre le transfert » ; sinon état « aucun agent ».")
item("Agent trouvé : page avec les détails de l'agent + confirmation que la transaction est effectuée.")

h2("E.7 — Portefeuille et commissions")
item("Solde insuffisant : recharge du wallet possible directement sur la page de confirmation pour poursuivre immédiatement.")
item("Agent : possibilité de publier son pourcentage (%) de commission.")
item("PAYBID : le portefeuille devient « Wallet » déplacé dans le Profil ; accueil priorise les opérations métier.")

h2("E.8 — Agences et guichets (PAYBID)")
item("Gestion multi-guichets : une agence peut déclarer plusieurs guichets rattachés à la caisse commune, avec droits d'accès ciblés (encaisser, décaisser, déclaration).")
item("Opérations agence distinguées des opérations de l'agent mobile : caisse et wallet communs, recharges gérées par le responsable.")
item("Appel de l'agent en interne : appel passé dans l'application (voix IP) plutôt que via le composeur natif — point d'interprétation à confirmer.")
item("Validation du transfert par biométrie ; écran de fin de transfert retravaillé (titre « Transfert enregistré », statut affiché).")

doc.add_page_break()
h1("E — Points à clarifier (récapitulatifs)")
for t in [
    "Point « montants convertis sous forme booléenne » : compris comme un interrupteur affichant/masquant le montant converti — confirmation attendue.",
    "Une ligne de la liste des correctifs est vide dans le document source : contenu à préciser.",
    "Durées : harmoniser les 3 valeurs (20 s chargement, 30 s rebours, 30 s/tour) en constantes — valeurs à confirmer.",
    "« Proposition d'augmentation des frais » : mode de calcul à confirmer (montant fixe, pourcentage, choix libre).",
    "Caisse commune vs caisse par guichet : les règles actuelles décrivent une caisse commune à l'agence — confirmer le modèle cible.",
    "Wallet agence vs wallet personnel : le « Portefeuille mobile » de « Mon agence » est commun — confirmer la séparation souhaitée.",
]:
    note(t)

h1("E — Méthode et tests")
for i, t in enumerate([
    "Travail par thématique (étapes E.2 à E.8), un lot/commit par thématique.",
    "Chaque correctif documenté : fichiers modifiés, résumé, scénario de test.",
    "Tests ajoutés : calcul des frais par pays (avec/sans mobile money), limite 3 propositions/agent, 3 tours de recherche, filtrage agents par ville, recharge inline solde insuffisant.",
    "Cas d'erreur vérifiés : perte réseau, aucun agent, solde insuffisant.",
    "Récapitulatif final : correctifs appliqués / en attente / tests passés / tests manuels.",
], start=1):
    doc.add_paragraph(f"{i}. {t}")

doc.add_paragraph()
para("Complément ajouté le " + datetime.date.today().strftime("%d/%m/%Y") + " — intègre les récapitulatifs SENDBID & PAYBID et le cahier des charges Prompt master.", italic=True)

doc.save(SRC)
print("DOCX_OK")
