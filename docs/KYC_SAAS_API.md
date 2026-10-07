# Spec — API KYC SaaS maison (remplacement Didit)

## 1. Objectif

Service KYC autonome qui remplace Didit pour Sendbid/Paybid :

- **Tier 1** : collecte déclarative (identité, pièce n°) — validation automatique par règles simples
- **Tier 2** : vérification documentaire complète — pièce + selfie + face match + revue (auto ou manuelle)

L'API est un **service séparé** (SaaS) : il peut servir plusieurs applications clientes (Sendbid, Paybid, autres) chacune avec sa propre clé API.

## 2. Architecture générale

```
┌──────────────┐   POST /kyc/tier2/start    ┌──────────────────┐   POST /v1/sessions   ┌───────────────┐
│  App mobile  │ ─────────────────────────▶ │  Backend Sendbid │ ────────────────────▶ │  Votre API    │
│  (client)    │ ◀──────── verification_url │   (FastAPI)      │ ◀──── session_id      │  KYC (SaaS)   │
└──────┬───────┘                            │                  │                       │               │
       │ ouvre l'URL hébergée               │                  │ ◀── webhook decision  │               │
       │ (formulaire + upload docs)         │                  │    + signature HMAC   │               │
       ▼                                    └──────────────────┘                       └───────────────┘
┌──────────────┐  upload pièce + selfie                                    ▲
│  Page KYC    │ ─────────────────────────────────────────────────────────┘
│  hébergée    │
└──────────────┘
```

## 3. Concepts

### 3.1 Clients (tenants)

Chaque application cliente possède :

- `client_id` + `api_key` (header `x-api-key`)
- `webhook_url` configurée côté SaaS
- `webhook_secret` (pour signer les callbacks — HMAC-SHA256)

### 3.2 Sessions KYC

Une session = un parcours de vérification pour un utilisateur final.

| Champ | Type | Description |
|---|---|---|
| `session_id` | string | Identifiant unique (côté SaaS) |
| `vendor_data` | string | ID utilisateur côté client (renvoyé tel quel au webhook) |
| `tier` | int | `1` ou `2` |
| `verification_url` | string | Page hébergée où l'utilisateur upload ses documents |
| `status` | enum | `Not Started`, `In Progress`, `In Review`, `Approved`, `Declined`, `Expired` |
| `decision` | object | `{ status, reasons[], scores }` une fois terminé |
| `created_at`, `expires_at` | ISO8601 | Expiration recommandée : 24–72 h |

## 4. Endpoints de l'API SaaS

Base : `https://kyc.votre-domaine.com/v1`

### 4.1 Créer une session

```
POST /v1/sessions
Headers: x-api-key: <client_api_key>
```

```json
{
  "tier": 2,
  "vendor_data": "user_abc123",
  "expected_details": {
    "first_name": "Jean",
    "last_name": "Dupont",
    "date_of_birth": "1990-05-12",
    "id_number": "AA123456"
  },
  "callback": "https://api.sendbid.app/api/kyc/tier2/webhook",
  "documents_required": ["id_card", "selfie"],
  "locale": "fr"
}
```

Réponse `201` :

```json
{
  "session_id": "kyc_9f2e...",
  "verification_url": "https://kyc.votre-domaine.com/v/kyc_9f2e?token=...",
  "status": "Not Started",
  "expires_at": "2026-10-10T00:00:00Z"
}
```

Erreurs : `401` clé invalide, `400` payload invalide, `409` session déjà en cours pour ce `vendor_data` (optionnel).

### 4.2 Récupérer le statut

```
GET /v1/sessions/{session_id}
Headers: x-api-key
```

```json
{
  "session_id": "kyc_9f2e...",
  "status": "Approved",
  "decision": {
    "status": "approved",
    "document_authentic": true,
    "face_match_score": 0.94,
    "liveness": "passed",
    "reasons": []
  }
}
```

### 4.3 Upload des documents (depuis la page hébergée)

```
POST /v1/sessions/{session_id}/documents
Content-Type: multipart/form-data
fields: type=id_card_front|id_card_back|selfie  +  file
```

Chaque upload passe la session à `In Progress`. Quand tout est reçu → `In Review` puis pipeline de décision.

### 4.4 Webhook vers le client

Quand le statut devient terminal (`Approved`/`Declined`) :

```
POST {callback}
Content-Type: application/json
X-KYC-Signature: t=<timestamp>,v1=<hmac_sha256(secret, "{t}.{body}")>
```

```json
{
  "event": "session.completed",
  "session_id": "kyc_9f2e...",
  "vendor_data": "user_abc123",
  "status": "Approved",
  "decision": { "status": "approved", "reasons": [] },
  "completed_at": "2026-10-07T12:00:00Z"
}
```

Règles :
- Retry : 5 tentatives, backoff exponentiel (1 min → 1 h)
- Le client doit répondre `200` rapidement (traitement asynchrone)
- **Idempotence** : le client doit ignorer un événement déjà traité

## 5. Pipeline de vérification (ce que fait votre API)

### Tier 1 — règles déclaratives (automatique)

1. Champs obligatoires présents + formats (date valide, âge ≥ 18 ans)
2. Format du numéro de pièce selon `id_type` + `country` (regex/validateurs par pays)
3. Détecteur de doublons : même `id_number` déjà utilisé par un autre `vendor_data` → `Declined`
4. Résultat : `Approved` immédiat ou `Declined` avec `reasons`

### Tier 2 — vérification documentaire

Option A — **Automatique** (complexe) :
1. OCR : extraction nom, DOB, n° pièce (moteur : Tesseract en MVP, ou Mindee/AWS Textract ensuite)
2. Lecture MRZ (passeport/CNI) + checksum
3. Vérification d'authenticité : zones de sécurité, cohérence template pays/type
4. Liveness : vidéo selfie courte, challenge (tourner la tête) — anti-photo/écran
5. Face match : score de similarité selfie ↔ photo du document (seuil recommandé ≥ 0,80)
6. Cross-check : `expected_details` vs données extraites → mismatch → `In Review` manuel ou `Declined`

Option B — **Semi-manuelle (recommandé pour le MVP)** :
1. Upload documents + selfie via la page hébergée
2. Contrôles automatiques simples (formats, tailles, netteté, détection de visage présent)
3. **File de revue** : vos agents valident via un dashboard interne → `Approved`/`Declined` + `reasons`
4. SLA affiché : ex. réponse sous 2 h ouvrées

→ Commencez par l'option B, ajoutez l'automatisation progressivement.

## 6. Sécurité et fiabilité

- **API keys** : hashées en base (jamais en clair), rotation possible, scopes par client
- **Webhook signature** : HMAC-SHA256 + timestamp (rejeter si > 5 min d'écart — anti-rejeu)
- **Idempotency-Key** acceptée sur `POST /sessions` pour éviter les doublons en cas de retry client
- **Stockage** : chiffrement au repos des images (S3 + SSE ou équivalent), rétention limitée (ex. 90 jours), suppression RGPD sur demande
- **Rate limit** : ex. 60 req/min par clé
- **Logs d'audit** : qui a créé/consulté/approuvé chaque session
- **Pas de données PII dans les logs**

## 7. Intégration côté backend Sendbid (déjà prêt à 90 %)

Le backend actuel est déjà conçu pour un provider interchangeable :

- `services/didit.py` expose : `is_configured()`, `create_session()`, `get_session()`, `is_approved()`
- `routers/kyc.py` appelle ces fonctions et gère : stockage `kyc_sessions`, promotion `kyc_tier=2`, notifications, webhook receiver

Pour brancher votre API :

1. Créer `services/monkyc.py` avec les **4 mêmes fonctions** pointant sur votre base URL
2. Modifier l'import dans `routers/kyc.py` (une ligne) + généraliser le test `provider == "didit"`
3. Ajouter la **vérification de signature HMAC** dans `/tier2/webhook` (actuellement absente — à ajouter aussi pour Didit)
4. `.env` : `MYKYC_API_KEY`, `MYKYC_BASE_URL`, `MYKYC_WEBHOOK_SECRET`
5. Garder le mode mock quand la clé est absente

## 8. Contrat minimal côté Sendbid (ce que votre API doit garantir)

| Besoin Sendbid | Ce que l'API fournit |
|---|---|
| Créer une session | `session_id`, `verification_url`, `status` |
| Connaître le résultat | `GET /sessions/{id}` **ou** webhook `session.completed` |
| Statuts compréhensibles | `Approved` / `Declined` obligatoires (reconnus par `is_approved`) |
| Traçabilité | `vendor_data` renvoyé tel quel |
| Pas de double promotion | `session_id` unique, webhook idempotent |

## 9. Page hébergée (`verification_url`)

Page web publique, token signé dans l'URL, en 3 écrans :

1. Consentement + rappel documents à préparer
2. Upload pièce recto/verso + selfie (avec aperçu, retake)
3. Confirmation → statut `In Review`, message « Résultat sous X h » + fermeture

Mobile-first, poids < 500 Ko, fonctionne en 3G. Chaque upload affiche l'erreur serveur clairement (zéro erreur silencieuse — même règle que Sendbid).

## 10. Checklist avant mise en prod

- [ ] `POST /v1/sessions` + `GET /v1/sessions/{id}` + upload + webhook fonctionnels en staging
- [ ] Signature webhook vérifiée des deux côtés (test d'une signature invalide → rejetée)
- [ ] Session expirée → statut `Expired`, impossible de re-uploader
- [ ] Retry webhook testé (client down → retries, puis alerte)
- [ ] RGPD : export + suppression des données d'une session
- [ ] Mode mock Sendbid toujours fonctionnel sans clé
- [ ] Test de charge : 100 sessions simultanées
