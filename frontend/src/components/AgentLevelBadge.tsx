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
 *   <AgentLevelBadge level="or" highlight />                        // pulse d'attention (level-up)
 *
 * ⏱️ Détection level-up automatique :
 *   Le composant peut détecter lui-même une montée de niveau en persistant le
 *   dernier niveau vu par agent dans AsyncStorage. Passez `agentId` + `autoDetect`
 *   pour activer ce comportement — le badge pulsera pendant 4s à chaque montée.
 */
import React, { useEffect, useRef, useState } from "react";
import { View, StyleSheet, Animated, Easing } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "./TText";

export type AgentLevelKey = "bronze" | "argent" | "or" | "platine";

const LEVELS: Record<AgentLevelKey, { label: string; color: string; bg: string; ring: string; icon: any; rank: number }> = {
  bronze:  { label: "Bronze",  color: "#92400E", bg: "#FEF3C7", ring: "#CD7F32", icon: "medal-outline", rank: 1 },
  argent:  { label: "Argent",  color: "#334155", bg: "#E2E8F0", ring: "#94A3B8", icon: "medal",         rank: 2 },
  or:      { label: "Or",      color: "#78350F", bg: "#FDE68A", ring: "#F59E0B", icon: "trophy",        rank: 3 },
  platine: { label: "Platine", color: "#312E81", bg: "#DDD6FE", ring: "#7C3AED", icon: "star",          rank: 4 },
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

const STORE_KEY = (agentId: string) => `agent_last_level_${agentId}`;

export function AgentLevelBadge({
  rating = 0,
  transfersCount = 0,
  level,
  compact = false,
  highlight = false,
  agentId,
  autoDetect = false,
}: {
  rating?: number;
  transfersCount?: number;
  level?: string;
  compact?: boolean;
  /** Force le pulse d'attention (level-up récent). */
  highlight?: boolean;
  /** Identifiant agent stable pour la détection automatique de montée de niveau. */
  agentId?: string;
  /** Si true, compare le niveau actuel avec le dernier niveau vu (via AsyncStorage) et pulse en cas de promotion. */
  autoDetect?: boolean;
}) {
  const lvl = normalizeLevel(level) || computeAgentLevel(rating, transfersCount);
  const cfg = LEVELS[lvl];
  const [autoPulse, setAutoPulse] = useState(false);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const shineAnim = useRef(new Animated.Value(0)).current;

  // Détection automatique level-up : compare niveau actuel avec dernier niveau vu
  useEffect(() => {
    if (!autoDetect || !agentId) return;
    let cancelled = false;
    (async () => {
      try {
        const prev = await AsyncStorage.getItem(STORE_KEY(agentId));
        const prevRank = prev ? LEVELS[prev as AgentLevelKey]?.rank || 0 : 0;
        if (prevRank > 0 && cfg.rank > prevRank && !cancelled) {
          setAutoPulse(true);
          // Reset au bout de 8 secondes
          setTimeout(() => { if (!cancelled) setAutoPulse(false); }, 8000);
        }
        // Persiste le nouveau niveau (ne rétrograde jamais visuellement)
        if (!prev || LEVELS[prev as AgentLevelKey]?.rank !== cfg.rank) {
          await AsyncStorage.setItem(STORE_KEY(agentId), lvl);
        }
      } catch {}
    })();
    return () => { cancelled = true; };
  }, [autoDetect, agentId, cfg.rank, lvl]);

  const shouldPulse = highlight || autoPulse;

  // Boucle d'animation pulse + shine
  useEffect(() => {
    if (!shouldPulse) {
      pulseAnim.setValue(1);
      shineAnim.setValue(0);
      return;
    }
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.12, duration: 550, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 550, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]),
    );
    const shine = Animated.loop(
      Animated.timing(shineAnim, { toValue: 1, duration: 1400, easing: Easing.linear, useNativeDriver: true }),
    );
    pulse.start();
    shine.start();
    return () => { pulse.stop(); shine.stop(); };
  }, [shouldPulse, pulseAnim, shineAnim]);

  const badgeContent = (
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
      {shouldPulse ? (
        <View style={styles.newDot}>
          <TText weight="extraBold" color="white" style={{ fontSize: 8, letterSpacing: 0.5 }}>NEW</TText>
        </View>
      ) : null}
    </View>
  );

  if (!shouldPulse) return badgeContent;

  return (
    <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
      {badgeContent}
    </Animated.View>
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
    position: "relative",
  },
  newDot: {
    position: "absolute",
    top: -6,
    right: -6,
    backgroundColor: "#EF4444",
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 999,
    minWidth: 22,
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: "white",
  },
});
