# AVANCEMENT — Refonte SENDBID / PAYBID

| Phase | Statut | Résumé |
|---|---|---|
| 0 — Audit | ✅ fait (2026-11-12) | `AUDIT.md` : stack réelle (FastAPI+Mongo), 50+ routers, 7 rôles, 5 panels Jinja2, univers `paybid/` déjà séparé. `TRACABILITE.md` : ~18 exigences partiellement couvertes. Commit `6dc97366`. |
| 1 — Documents clarifiés | ✅ couvert par source | L'Avenant contient déjà les versions corrigées (D1/D2/D3) — traçabilité faite dessus. |
| 2 — Acteurs / réseau / matrice | ✅ fait | `ACTEURS.md`, `RESEAU_DISTRIBUTION.md`, `MATRICE_PERMISSIONS.md`. Collision `super_agent` **résolue par l'audit** : le code implémente déjà la sémantique holding (L2, commit `a1b67cb4`). |
| 3 — Socle RBAC/univers | ✅ fait (L1) | `core/permissions.py` (univers/scope), `services/audit.py` (journal append-only), gardes sur routes agent — commit `81e71626`. |
| 4 — Commissions | ✅ fait (L5) | `config/commissions.json` + `services/commissions.py` + endpoints `/api/commissions/quote` — commit `1f9e517b`. Frais withdraw/auction migrés sur le moteur (mêmes valeurs par défaut). |
| 5 — Sécurité/conformité | 🟡 partiel | Table pays + blocage RU/CN + plafonds KYC par pays (L4, `a5208dc2`). `SECURITE_CONFORMITE.md` reste à rédiger (doc). |
| 6 — Panels par rôle | ✅ fait (L6) | Console interne : Conformité, Finance, SAV, Manager, Guichetier — template mutualisé + design tokens distincts — commit `5d340825`. |
| 7 — Mobile | 🟡 partiel | Contrat QR v1 (L3, `f7e2948c`) + PWA iOS (L7, `bf000dc2`). Allègement des parcours (P7) non fait — hors lot pour cette itération. |
| 8 — Rapport final | ⏳ | `RAPPORT_FINAL.md` en préparation. |

## Lots transverses livrés

| Lot | Commit | Contenu |
|---|---|---|
| L0 Sécurité | `ce381276` | Tokens `shots/` retirés du suivi git + `.gitignore` |
| L1 RBAC | `81e71626` | Claims univers (sendbid/paybid/interne) + scopes + audit append-only |
| L2 Réseau | `a1b67cb4` | `agent_type: commerce` (POST/GET /agent/commerces, caisse propre) ; collision `super_agent` résolue sans migration |
| L3 Contrat QR | `f7e2948c` | Sessions versionnées `qr_scanned → client_confirmed → agent_finalized`, TTL 15 min, idempotent |
| L4 Pays | `a5208dc2` | `config/countries.json` 31 pays (vagues, licences, sanctions) ; blocage RU/CN ; plafonds KYC par pays au draft + confirm |
| L5 Commissions | `1f9e517b` | `config/commissions.json` + moteur ; répartition réseau paramétrable (agent 80 % / plateforme 20 % par défaut) |
| L6 Panels | `5d340825` | Conformité (KYC/KYB/pays/audit), Finance (volumes/payouts/commissions), SAV (files séparées), Manager (agents/escalades), Guichetier (poste caisse) |
| L7 Installation | `bf000dc2` | Manifeste de maj signé (anti-retour), SHA-256 affiché, PWA iOS, suppressions des faux avis/liens store |
| L9 Réclamations | `5d340825` | `queue` client/agent sur tickets ; escalades agent → manager |

## Points bloquants remontés au promoteur

1. ~~Nomenclature `super_agent`~~ — **résolu** : le code actuel implémente déjà
   `super_agent` = Super Agence/holding (crée ses `agency`). Aucune migration.
2. Sources brutes des 3 documents promoteur non fournies (H-SRC).
3. H1b/H1c/H1d, PWA iOS hors UE, palier 0 (150 €) : hypothèses « oui » retenues
   — à confirmer (`HYPOTHESES.md`).
4. Panels web : Jinja2 server-rendered conservé (existant) — justification `STACK.md`.
5. **Juridique** : activation RU/CN interdite sans avis écrit d'un cabinet
   sanctions (champ `legal_review` du registre) — non contournable en code.

## Reste à faire / dette

- `SECURITE_CONFORMITE.md` (doc Phase 5 du prompt) — à rédiger.
- Filtrage sanctions nominatif (listes UE/OFAC) : point d'extension prévu via
  `countries.sanctions_lists` — pas de moteur de matching nominatif.
- Comptes internes réels : les comptes `compliance/finance/sav/manager` sont
  des seeds démo — la création de comptes internes prod passe par l'admin.
- Allègement mobile (P7) et rebuild web de vérification — en cours.
