import React, { useState } from "react";
import { Image, View } from "react-native";
import { TText } from "./TText";

/** Correspondances devise → drapeau (les zones monétaires n'ont pas de code
 * pays propre : EUR → drapeau UE, XOF → Sénégal (UEMOA), XAF → Cameroun
 * (CEMAC) — purement visuel, la devise reste affichée à côté). */
const CCY_TO_COUNTRY: Record<string, string> = {
  EUR: "eu", USD: "us", GBP: "gb", CHF: "ch", MAD: "ma", DZD: "dz", TND: "tn",
  NGN: "ng", GHS: "gh", KES: "ke", ZAR: "za", EGP: "eg",
  XOF: "sn", XAF: "cm", CNY: "cn", JPY: "jp", CAD: "ca", AED: "ae",
};

/** Drapeau PNG net sur TOUTES les plateformes (web/Windows n'a pas de polices
 * d'emoji drapeaux). Source : flagcdn — même famille que les apps fintech.
 * Fallback : pastille avec le code si l'image échoue (hors-ligne). */
export function CountryFlag({ code, currency, size = 22 }: {
  code?: string | null;
  currency?: string | null;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const cc = (code || CCY_TO_COUNTRY[String(currency || "").toUpperCase()] || "").toLowerCase();
  if (!cc || failed) {
    return (
      <View style={{
        width: size, height: size, borderRadius: size / 2,
        backgroundColor: "#E8EDF2", alignItems: "center", justifyContent: "center",
      }}>
        <TText style={{ fontSize: size * 0.42 }} weight="bold" color="#5B6B7C">
          {(code || currency || "?").slice(0, 2).toUpperCase()}
        </TText>
      </View>
    );
  }
  return (
    <Image
      source={{ uri: `https://flagcdn.com/w80/${cc}.png` }}
      style={{ width: size * 1.25, height: size, borderRadius: 3 }}
      resizeMode="cover"
      onError={() => setFailed(true)}
    />
  );
}
