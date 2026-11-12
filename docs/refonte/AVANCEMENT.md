# AVANCEMENT — Refonte SENDBID / PAYBID

| Phase | Statut | Résumé |
|---|---|---|
| 0 — Audit | ✅ fait (2026-11-12) | `AUDIT.md` : stack réelle (FastAPI+Mongo), 50+ routers, 7 rôles existants, 5 panels Jinja2, univers `paybid/` déjà séparé. `TRACABILITE.md` : ~18 exigences partiellement couvertes ; collision `super_agent`=agence identifiée. |
| 1 — Documents clarifiés | 🟡 couvert par source | L'Avenant contient déjà les versions corrigées (D1/D2/D3) — `clarifies/` non régénéré, traçabilité faite dessus. |
| 2 — Acteurs / réseau / matrice | ⏳ | Existant : `docs/OPERATIONS_AGENCE_VS_AGENT.md`, `PANELS_URLS.md`. À produire : ACTEURS, RESEAU, MATRICE alignés Avenant. |
| 3 — Socle RBAC/univers | ⏳ | En attente décision nomenclature `super_agent`. |
| 4 — Commissions | ⏳ | Moteur config-driven à créer (L5). |
| 5 — Sécurité/conformité | ⏳ | `SECURITE_CONFORMITE.md` + table pays (L4). |
| 6 — Panels par rôle | ⏳ | 7 panels manquants (L6). |
| 7 — Mobile | ⏳ | Nature A/B après socle. |
| 8 — Rapport final | ⏳ | — |

## Points bloquants remontés au promoteur

1. **Nomenclature `super_agent`** : actuel = agence physique ; Avenant =
   holding ≥1 agences. Renommer l'actuel en `agency` (migration) ou introduire
   `holding_id` ? — requis avant L2.
2. Sources brutes des 3 documents promoteur non fournies (H-SRC).
3. H1b/H1c/H1d, PWA iOS hors UE, palier 0 (150 €) : hypothèses « oui » retenues
   — à confirmer (`HYPOTHESES.md`).
4. Stack panels web : conserver Jinja2 server-rendered ou migrer vers le front
   React ? — `STACK.md` à rédiger en Phase 3.
