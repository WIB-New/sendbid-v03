import React from "react";
import { View, Platform, StyleSheet } from "react-native";

/**
 * WebShell — cadre responsive desktop.
 *
 * L'app est pensée mobile, mais en agence les opérateurs l'utilisent sur PC :
 * sans cadre, chaque écran s'étire sur toute la largeur (illisible en 16:9+).
 * Sur web on centre le contenu dans une colonne de largeur mobile ; sur natif
 * le rendu est inchangé (fragment transparent).
 */
export default function WebShell({
  children,
  maxWidth = 560,
  background,
}: {
  children: React.ReactNode;
  maxWidth?: number;
  background?: string;
}) {
  if (Platform.OS !== "web") return <>{children}</>;
  return (
    <View style={[styles.outer, background ? { backgroundColor: background } : null]}>
      <View style={[styles.inner, { maxWidth }]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { flex: 1, alignItems: "center", alignSelf: "stretch", width: "100%" },
  inner: { flex: 1, width: "100%", alignSelf: "center" },
});
