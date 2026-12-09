import React, { useEffect, useState } from "react";
import { View, TouchableOpacity, TextInput, ActivityIndicator } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "./TText";
import { api, apiError } from "../api";
import { showToast } from "../toastBus";
import { useThemedColors } from "../themeContext";
import { spacing, radii } from "../theme";

/**
 * Notation de l'agent après un transfert COMPLETED (POST /ratings).
 * S'auto-masque si déjà noté ou si le transfert n'est pas notifiable.
 */
export function RateAgent({ transfer }: { transfer: any }) {
  const colors = useThemedColors();
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [alreadyRated, setAlreadyRated] = useState(false);

  const notable = transfer?.status === "COMPLETED" && !!transfer?.agent_id;

  useEffect(() => {
    if (!notable) return;
    api.get("/ratings", { __silent: true } as any)
      .then((r) => {
        const items = Array.isArray(r.data) ? r.data : [];
        if (items.some((x: any) => x.transfer_id === transfer.id)) setAlreadyRated(true);
      })
      .catch(() => {});
  }, [notable, transfer?.id]);

  if (!notable || alreadyRated) return null;
  if (done) {
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.overlays.successSoft, borderRadius: radii.xl, padding: spacing.md, marginTop: spacing.md }}>
        <Ionicons name="checkmark-circle" size={18} color={colors.status.success} />
        <TText variant="caption" weight="bold" color={colors.status.success}>Merci pour votre évaluation !</TText>
      </View>
    );
  }

  const submit = async () => {
    if (!score || busy) return;
    setBusy(true);
    try {
      await api.post("/ratings", { transfer_id: transfer.id, score, comment: comment.trim() || null });
      setDone(true);
    } catch (e: any) {
      if (e?.response?.status === 409) setAlreadyRated(true);
      else showToast(apiError(e), "error");
    }
    setBusy(false);
  };

  return (
    <View style={{ backgroundColor: colors.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.neutrals.border, padding: spacing.md, marginTop: spacing.md }}>
      <TText variant="caption" weight="extraBold">Noter l&apos;agent</TText>
      <View style={{ flexDirection: "row", gap: 6, marginTop: spacing.sm }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <TouchableOpacity key={n} testID={`rate-star-${n}`} onPress={() => setScore(n)} hitSlop={6} activeOpacity={0.7}>
            <Ionicons name={n <= score ? "star" : "star-outline"} size={30} color={colors.status.pending} />
          </TouchableOpacity>
        ))}
      </View>
      {score > 0 ? (
        <>
          <TextInput
            testID="rate-comment"
            value={comment}
            onChangeText={setComment}
            placeholder="Commentaire (optionnel)"
            placeholderTextColor={colors.neutrals.textTertiary}
            style={{ marginTop: spacing.sm, borderWidth: 1, borderColor: colors.neutrals.border, borderRadius: radii.md, paddingHorizontal: 10, paddingVertical: 8, color: colors.neutrals.textPrimary, fontSize: 13 }}
            maxLength={300}
          />
          <TouchableOpacity
            testID="rate-submit"
            onPress={submit}
            disabled={busy}
            style={{ marginTop: spacing.sm, backgroundColor: colors.accent.base, borderRadius: radii.lg, paddingVertical: 10, alignItems: "center", opacity: busy ? 0.6 : 1 }}
          >
            {busy ? <ActivityIndicator color="white" size="small" /> : <TText weight="bold" color="white">Envoyer ma note</TText>}
          </TouchableOpacity>
        </>
      ) : null}
    </View>
  );
}
