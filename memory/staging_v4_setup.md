# Setup V4/Staging — état d'avancement (à reprendre si session coupée)

## Fait
- Repo V4 créé + code poussé: https://github.com/WIB-New/sendbid-v04 (privé, remote local `v4`)
- Token GitHub user dans `ghtoken` (NE JAMAIS commiter/afficher) — user francktitus237
- Env Dokploy `staging` créé: environmentId `LBrk5uaNM_2jG4hnzlLie` (projet sendbid `39QcGCeMgACEBaUVinUjs`)
- Mongo staging déployé: mongoId `SQgVxzh3ScTt5veYazvUh`, appName `mongo-program-primary-bus-h4j3b7`, mongo:7, creds dans `staging_creds.txt`
- Compose staging créé: composeId `q6bkPP9kJZ6_jueHcrXD3`, appName `sendbid-staging-vdhbgq`, customGit sendbid-v04 main, domaine `dev-sendbid.51-195-109-156.sslip.io` port 8000 https letsencrypt, env adapté (DB_NAME=sendbid_staging, ENVIRONMENT=staging, MONGO_URL avec authSource=admin)
- COPY_SOURCE_MONGO_URL/DB_COPY_TOKEN dans env staging (token dans staging_creds.txt) pour endpoint /api/dbcopy/run (routers/dbcopy.py — V4 UNIQUEMENT, supprimer après usage)
- PHONEVERIFY_API_KEY prod corrigée dans compose env prod — actif au prochain redeploy prod
- API Dokploy: `http://51.195.109.156:3000/api`, header `x-api-key` (doployapikey ligne 1)

## En cours / reste
1. Premier build staging en cours — VÉRIFIER composeStatus (1er essai=error, cause inconnue, logs serveur /etc/dokploy/logs/sendbid-staging-vdhbgq/ lisibles seulement via SSH/UI Dokploy)
2. Si erreur persiste: demander à user accès UI Dokploy ou SSH pour lire les logs
3. Une fois backend up: POST https://dev-sendbid.51-195-109-156.sslip.io/api/dbcopy/run?token=XXX (token staging_creds.txt) → vérifie copie prod→staging
4. Supprimer routers/dbcopy.py + repush v4 après copie réussie
5. Vérifier webhooks auto-deploy: customGitUrl sans provider github → le push ne déclenche PEUT-ÊTRE pas le redeploy automatique. Si non, redéployer manuellement via compose.deploy après chaque push, ou configurer webhook GitHub POST http://51.195.109.156:3000/api/compose/refresh?composeId=... (refreshToken champ du compose)
6. Profil EAS staging (EXPO_PUBLIC_BACKEND_URL=https://dev-sendbid.51-195-109-156.sslip.io)
7. Redeploy prod pour PhoneVerify (demander confirmation — downtime 10-30s)
