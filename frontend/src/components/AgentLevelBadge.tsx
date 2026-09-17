/**
 * AgentLevelBadge — Calcule et affiche le niveau de l'agent (localisé FR).
 *
 * Logique :
 *   Bronze   : 0-49 transferts OU rating < 4.0
 *   Argent   : 50-199 transferts ET rating >= 4.2
 *   Or       : 200-999 transferts ET rating >= 4.5
 *   Platine  : >= 1000 transferts ET rating >= 4.7
 *
 * Utilisation :
 *   <AgentLevelBadge rating={4.8} transfersCount={520} />          // grand
 *   <AgentLevelBadge rating={4.8} transfersCount={520} compact />  // petit (dans les listes)
 *   <AgentLevelBadge level="or" />                                  // override direct
 */
import React from "react";
import { View, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "./TText";

export type AgentLevelKey = "bronze" | "argent" | "or" | "platine";

const LEVELS: Record<AgentLevelKey, { label: string; color: string; bg: string; ring: string; icon: any }> = {
  bronze:  { label: "Bronze",  color: "#92400E", bg: "#FEF3C7", ring: "#CD7F32", icon: "medal-outline" },
  argent:  { label: "Argent",  color: "#334155", bg: "#E2E8F0", ring: "#94A3B8", icon: "medal" },
  or:      { label: "Or",      color: "#78350F", bg: "#FDE68A", ring: "#F59E0B", icon: "trophy" },
  platine: { label: "Platine", color: "#312E81", bg: "#DDD6FE", ring: "#7C3AED", icon: "star" },
};

export function computeAgentLevel(rating: number = 0, transfersCount: number = 0): AgentLevelKey {
  if (transfersCount >= 1000 && rating >= 4.7) return "platine";
  if (transfersCount >= 200 && rating >= 4.5) return "or";
  if (transfersCount >= 50 && rating >= 4.2) return "argent";
  return "bronze";
}

// Accepte les libellés backend legacy (silver/gold/platinum) en plus des clés FR.
function normalizeLevel(raw?: string): AgentLevelKey | null {
  if (!raw) return null;
  const s = raw.toLowerCase();
  if (s === "argent" || s === "silver") return "argent";
  if (s === "or" || s === "gold") return "or";
  if (s === "platine" || s === "platinum") return "platine";
  if (s === "bronze") return "bronze";
  return null;
}

export function AgentLevelBadge({
  rating = 0,
  transfersCount = 0,
  level,
  compact = false,
}: {
  rating?: number;
  transfersCount?: number;
  level?: string;
  compact?: boolean;
}) {
  const lvl = normalizeLevel(level) || computeAgentLevel(rating, transfersCount);
  const cfg = LEVELS[lvl];
  return (
    <View style={[
      styles.badge,
      { backgroundColor: cfg.bg, borderColor: cfg.ring },
      compact && { paddingHorizontal: 8, paddingVertical: 3 },
    ]}>
      <Ionicons name={cfg.icon} size={compact ? 12 : 14} color={cfg.color} />
      <TText
        weight="extraBold"
        color={cfg.color}
        style={{ marginLeft: 4, fontSize: compact ? 10 : 12, letterSpacing: 0.8 }}
      >
        {cfg.label.toUpperCase()}
      </TText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1.5,
    alignSelf: "flex-start",
  },
});
