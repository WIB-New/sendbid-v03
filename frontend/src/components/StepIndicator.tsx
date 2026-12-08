import React, { useEffect, useRef } from "react";
import { View, StyleSheet, Animated } from "react-native";
import { colors, radii, spacing } from "../theme";

// Barres de progression animées : la couleur glisse en douceur quand
// l'étape change au lieu de basculer brutalement.
export function StepIndicator({ step, total, testID }: { step: number; total: number; testID?: string }) {
  const anims = useRef(Array.from({ length: total }, () => new Animated.Value(0))).current;
  useEffect(() => {
    anims.forEach((a, i) => {
      Animated.timing(a, { toValue: i < step ? 1 : 0, duration: 300, useNativeDriver: false }).start();
    });
  }, [step, anims]);
  return (
    <View testID={testID} style={styles.row}>
      {anims.map((a, i) => (
        <Animated.View
          key={i}
          style={[
            styles.bar,
            {
              backgroundColor: a.interpolate({ inputRange: [0, 1], outputRange: [colors.neutrals.border, colors.primary.base] }),
              flex: 1,
              marginHorizontal: 3,
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", width: "100%", marginVertical: spacing.md },
  bar: { height: 4, borderRadius: radii.full },
});
