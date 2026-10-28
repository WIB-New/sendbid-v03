/**
 * Toast.tsx — Notifications toast légères, theme-aware.
 *
 * Usage :
 *   const { toast } = useToast();
 *   toast("Bénéficiaire créé.", "success");
 *   toast(apiError(e), "error");
 *
 * Le provider est monté dans app/_layout.tsx (racine).
 */
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Animated, Platform, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "./TText";
import { useThemedColors } from "../themeContext";
import { radii, spacing } from "../theme";
import { registerToastEmitter } from "../toastBus";
import type { ToastType } from "../toastBus";

type ToastItem = { id: number; message: string; type: ToastType; title?: string };

const ToastCtx = createContext<{ toast: (message: string, type?: ToastType, title?: string) => void }>({ toast: () => {} });
export const useToast = () => useContext(ToastCtx);

export { showToast } from "../toastBus";

const META: Record<ToastType, { icon: keyof typeof Ionicons.glyphMap; color: string; bg: string }> = {
  success: { icon: "checkmark-circle", color: "#065F46", bg: "#D1FAE5" },
  error: { icon: "alert-circle", color: "#991B1B", bg: "#FEE2E2" },
  info: { icon: "information-circle", color: "#1E40AF", bg: "#DBEAFE" },
  warning: { icon: "warning", color: "#92400E", bg: "#FEF3C7" },
};

function ToastView({ item, onDone }: { item: ToastItem; onDone: () => void }) {
  const colors = useThemedColors();
  const opacity = useRef(new Animated.Value(0)).current;
  const meta = META[item.type];

  React.useEffect(() => {
    Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: Platform.OS !== "web" }).start();
    const t = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: Platform.OS !== "web" }).start(() => onDone());
    }, 3600);
    return () => clearTimeout(t);
  }, [opacity, onDone]);

  return (
    <Animated.View style={[styles.toast, { opacity, backgroundColor: colors.neutrals.surface, borderColor: colors.neutrals.border }]}>
      <View style={[styles.iconWrap, { backgroundColor: meta.bg }]}>
        <Ionicons name={meta.icon} size={16} color={meta.color} />
      </View>
      <View style={{ flex: 1, marginLeft: 10 }}>
        {item.title ? (
          <TText variant="caption" weight="extraBold" color={colors.neutrals.textPrimary} numberOfLines={1}>
            {item.title}
          </TText>
        ) : null}
        <TText variant="caption" weight={item.title ? "regular" : "semiBold"} color={item.title ? colors.neutrals.textSecondary : colors.neutrals.textPrimary}>
          {item.message}
        </TText>
      </View>
      <TouchableOpacity onPress={onDone} hitSlop={10} style={{ marginLeft: 8 }}>
        <Ionicons name="close" size={14} color={colors.neutrals.textTertiary} />
      </TouchableOpacity>
    </Animated.View>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const lastRef = useRef<{ msg: string; type: ToastType; at: number } | null>(null);

  const toast = useCallback((message: string, type: ToastType = "info", title?: string) => {
    // Anti-spam : ignore le même message identique < 8s (polling auto-refresh, retries…)
    const now = Date.now();
    const last = lastRef.current;
    if (last && last.msg === message && last.type === type && now - last.at < 8000) return;
    lastRef.current = { msg: message, type, at: now };
    const id = nextId.current++;
    setItems((prev) => [...prev.slice(-2), { id, message, type, title }]);
  }, []);

  useEffect(() => registerToastEmitter(toast), [toast]);

  const remove = useCallback((id: number) => setItems((prev) => prev.filter((i) => i.id !== id)), []);

  return (
    <ToastCtx.Provider value={{ toast }}>
      {children}
      <View pointerEvents="box-none" style={styles.host}>
        {items.map((i) => (
          <ToastView key={i.id} item={i} onDone={() => remove(i.id)} />
        ))}
      </View>
    </ToastCtx.Provider>
  );
}

const styles = StyleSheet.create({
  host: {
    position: "absolute",
    left: spacing.md,
    right: spacing.md,
    bottom: spacing.xl + 24,
    alignItems: "center",
    zIndex: 9999,
    ...(Platform.OS === "web" ? ({ position: "fixed" } as any) : null),
  },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    maxWidth: 480,
    width: "100%",
    borderRadius: radii.lg,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginTop: 8,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  iconWrap: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
});
