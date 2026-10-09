# Conception UX/UI — SENDBID / PAYBID

## 1. Identité visuelle par variante

| Élément | SENDBID (client) | PAYBID (agent) |
|---|---|---|
| Couleur primaire | Bleu navy `#022a6b` / impérial | Marron `#54280f` |
| Dégradé secondaire | `#011645` | `#3D1C0A` |
| Accent | Vert `#10B981` | Vert `#10B981` |
| Icône/logo | Lettrage « S » | Lettrage « P » |
| Package Android | `com.sendbid.app` | `com.paybid.app` |
| Scheme deep-link | `sendbid://` | `paybid://` |

Le variant est piloté par `APP_VARIANT` au build — même codebase, deux identités.

## 2. Design system

- **Typographie** : Playfair Display (titres display/title — rendu impérial), Montserrat (corps, labels — 5 graisses)
- **Tokens** : `spacing` (xs→xxxl), `radii` (sm→full), `colors.neutrals` (background/surface/border/text*), `colors.status` (success/error/warning/info), `colors.gradients.imperial`
- **Composants partagés** : `Screen` (header + safe area + hero optionnel), `TText` (variantes typographiques), `FlooMoneyCard` (carte wallet), `VerificationPopup`, `Toast`, `PhoneInput`, modales de confirmation
- **Mode sombre** : palette disponible (`darkColors`, `paybidDarkColors`) mais désactivée par défaut en attendant sa complétion — défaut forcé « light »

## 3. Arborescence des écrans

### SENDBID
```
/(auth)/ : welcome → onboarding → login / signup → verify-otp → create-pin
(tabs)/ : index (accueil) · transfers · wallet · profile
+ beneficiaries, operations (historique complet), transfer/* (new→recap→auction→success→receipt→chat→map→live-offers)
+ wallet/* (recharge, withdraw, p2p, bank-transfer, op)
+ kyc/tier1-2, settings, security, support, notifications, loyalty, referral, receipts, sbtag, qrscan…
```

### PAYBID
```
paybid/(tabs)/ : index · auctions · transfers · wallet · profile · account · earnings
+ paybid/agency (cashin, cashout), cash, cash-recharge, float, loan-request, movements, scan, agency-ops
```

### Panels web (servis par le backend)
`/sendbid`, `/paybid` (vitrines) · `/admin`, `/superadmin`, `/partner`, `/agency`, `/mobile-agent`

## 4. Principes UX appliqués

- Parcours de transfert en étapes progressives (pays → montant → mode → bénéficiaire → récap → PIN)
- Confirmation PIN obligatoire sur toute opération financière
- Splash de vérification 1ère connexion → popup OTP (bouclier en header pour rouvrir)
- Toasts : tout message serveur (succès/erreur) visible — zéro erreur silencieuse
- Clavier : `adjustPan` Android — aucun champ masqué
- RTL prêt (arabe), 7 langues : FR EN ES AR DE IT PT
- Accessibilité : zones tactiles ≥44px, contrastes AA
