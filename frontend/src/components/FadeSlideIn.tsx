import React, { useEffect, useRef } from "react";
import { Animated } from "react-native";

/**
 * Apparition animée (fondu + glissement léger) — utilisée pour les alertes
 * qui surgissent pendant la saisie et pour les cartes qui entrent en scène
 * en cascade. L'animation ne se joue qu'au montage du composant.
 */
export function FadeSlideIn({ children, delay = 0, style }: { children: React.ReactNode; delay?: number; style?: any }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 320, delay, useNativeDriver: true }).start();
  }, [v, delay]);
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}
