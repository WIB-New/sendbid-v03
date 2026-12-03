# Setup V4/Staging — état d'avancement (à reprendre si session coupée)

## Fait
- Env Dokploy `staging` créé: environmentId `LBrk5uaNM_2jG4hnzlLie` (projet sendbid `39QcGCeMgACEBaUVinUjs`)
- Mongo staging créé + déployé: mongoId `SQgVxzh3ScTt5veYazvUh`, appName `mongo-program-primary-bus-h4j3b7`, image mongo:7, creds dans `staging_creds.txt` (NE PAS commiter)
- PHONEVERIFY_API_KEY prod mise à jour dans compose env (nouvelle clé pvk_93bda342...) — ACTIF SEULEMENT AU PROCHAIN REDEPLOY prod
- API Dokploy: base `http://51.195.109.156:3000/api`, header `x-api-key` (clé fichier doployapikey ligne 1 après "= ")

## Reste à faire
1. ATTENTE user: token GitHub dans fichier `ghtoken` → créer repo WIB-New/sendbid-v04 (privé), pousser le code
2. Cloner compose prod (szE2pJZ7bcNz5DwmApLyo) vers env staging: compose.create, customGitUrl pointant sendbid-v04.git, domaine `dev-sendbid.51-195-109-156.sslip.io` port 8000 https, env copié depuis prod en adaptant: MONGO_URL→mongo staging (mongodb://staging_admin:PW@mongo-program-primary-bus-h4j3b7:27017), DB_NAME=sendbid_staging, ENVIRONMENT=staging, SKIP_DEMO_DATA=true, PUBLIC_BACKEND_URL/PANEL_BARE_DOMAIN/BACKEND_HOST→dev-sendbid...
3. Copie DB prod→staging: SSH indispo depuis ce poste (pas de clé). Options: demander accès SSH user, ou job one-shot dans compose staging qui mongodump/restore via réseau dokploy-network (prod mongo appName: sendbid-mongo-y0zoym, creds dans compose env prod)
4. Frontend: APK de test pointant EXPO_PUBLIC_BACKEND_URL=https://dev-sendbid.51-195-109-156.sslip.io (nouveau profil eas preview-sendbid-staging)
5. Redéployer la prod pour activer nouvelle clé PhoneVerify (demander confirmation user — downtime 10-30s)
