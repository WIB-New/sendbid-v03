import { ScrollViewStyleReset } from "expo-router/html";
import type { PropsWithChildren } from "react";
import Constants from "expo-constants";

// HTML racine de l'export web Expo — injecte les balises PWA (L7 refonte) :
// manifest + service worker pour l'installation "Ajouter à l'écran d'accueil"
// sur iOS (seule voie hors UE) et Android navigateur.
export default function Root({ children }: PropsWithChildren) {
  const paybid = Constants.expoConfig?.extra?.appVariant === "paybid";
  const asset = paybid ? require("../assets/images/paybid-icon.png") : require("../assets/images/sendbid-icon.png");
  const icon = typeof asset === "string" ? asset : (asset as any).uri || (asset as any).default?.uri || (asset as any).default;
  return (
    <html lang="fr">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover, interactive-widget=resizes-content"
        />
        <link rel="manifest" href="/manifest.webmanifest" />
        <meta name="theme-color" content={paybid ? "#54280f" : "#011645"} />
        {/* iOS PWA — plein écran depuis l'écran d'accueil */}
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content={paybid ? "PAYBID" : "SENDBID"} />
        <link rel="apple-touch-icon" href={icon} />
        <ScrollViewStyleReset />
      </head>
      <body>{children}</body>
    </html>
  );
}
