import React, { useEffect, useState } from "react";
import { showToast } from "../../src/toastBus";
import { View, StyleSheet, TouchableOpacity, RefreshControl, FlatList, TextInput, Modal } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { api, apiError } from "../../src/api";
import { colors, spacing, radii } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
export default function AdminUsers() {
  const colors = useThemedColors();
  const [items, setItems] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [creditUser, setCreditUser] = useState<any>(null);
  const [creditAmount, setCreditAmount] = useState("");
  const [creditReason, setCreditReason] = useState("");
  const [creditLoading, setCreditLoading] = useState(false);
  const [creditMsg, setCreditMsg] = useState<string | null>(null);
  const [tempPwd, setTempPwd] = useState<string | null>(null);
  const [actBusy, setActBusy] = useState(false);

  const adminAction = async (fn: () => Promise<any>, okMsg: string) => {
    if (actBusy) return;
    setActBusy(true);
    try {
      await fn();
      showToast(okMsg, "success");
      setSelected(null);
      load();
    } catch (e: any) {
      showToast(apiError(e), "error");
    } finally {
      setActBusy(false);
    }
  };

  const load = async () => {
    setRefreshing(true);
    try {
      const params: any = { limit: 100 };
      if (search.trim().length >= 2) params.search = search.trim();
      const { data } = await api.get("/admin/users", { params });
      setItems(data.items || []);
    } catch (e: any) { showToast(apiError(e), "error"); }
    setRefreshing(false);
  };
  useEffect(() => { load(); }, []);

  return (
    <Screen title="Utilisateurs" back scroll={false}>
      <View style={styles.searchRow}>
        <Ionicons name="search" size={18} color={colors.neutrals.textSecondary} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          onSubmitEditing={load}
          placeholder="Rechercher par email, nom, téléphone\u2026"
          placeholderTextColor={colors.neutrals.textTertiary}
          style={styles.searchInput}
          returnKeyType="search"
        />
        <TouchableOpacity onPress={load} style={styles.searchBtn}><TText color="white" weight="bold">OK</TText></TouchableOpacity>
      </View>

      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
        ListEmptyComponent={<View style={{ alignItems: "center", padding: spacing.xxxl }}><TText color={colors.neutrals.textSecondary}>Aucun utilisateur</TText></View>}
        renderItem={({ item }) => (
          <TouchableOpacity onPress={() => { setTempPwd(null); setSelected(item); }} style={styles.row}>
            <View style={styles.avatar}><Ionicons name="person" size={18} color="white" /></View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <TText weight="semiBold">{item.full_name || "\u2014"}</TText>
              <TText variant="caption" color={colors.neutrals.textSecondary}>{item.email} \u00b7 {item.phone || "\u2014"}</TText>
              <TText variant="label" color={colors.neutrals.textTertiary}>
                ID {item.profile_id || "\u2014"} \u00b7 KYC {item.kyc_status || "\u2014"} \u00b7 Tier {item.kyc_tier ?? 0}
              </TText>
            </View>
            <View style={[styles.roleChip, { backgroundColor: colors.overlays.primarySoft }]}>
              <TText variant="label" weight="bold" color={colors.primary.base}>{(item.role || "user").toUpperCase()}</TText>
            </View>
          </TouchableOpacity>
        )}
      />

      <Modal visible={!!selected} transparent animationType="slide" onRequestClose={() => { setSelected(null); setTempPwd(null); }}>
        <TouchableOpacity activeOpacity={1} style={styles.overlay} onPress={() => { setSelected(null); setTempPwd(null); }}>
          <TouchableOpacity activeOpacity={1} style={styles.sheet}>
            {selected ? (
              <>
                <TText variant="subtitle" weight="extraBold">{selected.full_name}</TText>
                <TText variant="caption" color={colors.neutrals.textSecondary}>{selected.email}</TText>
                <View style={{ marginTop: spacing.md, gap: 4 }}>
                  <KV l="Profile ID" v={selected.profile_id || "\u2014"} />
                  <KV l="Téléphone" v={selected.phone || "\u2014"} />
                  <KV l="Rôle" v={(selected.role || "user").toUpperCase()} />
                  <KV l="KYC" v={`${selected.kyc_status || "\u2014"} (Tier ${selected.kyc_tier ?? 0})`} />
                  <KV l="Email vérifié" v={selected.email_verified ? "Oui" : "Non"} />
                  <KV l="Téléphone vérifié" v={selected.phone_verified ? "Oui" : "Non"} />
                  <KV l="Suspendu" v={selected.suspended ? "Oui" : "Non"} />
                  <KV l="Loyauté" v={`${selected.loyalty_level || "\u2014"} \u00b7 ${selected.loyalty_points ?? 0} pts`} />
                  <KV l="Langue" v={selected.language || "fr"} />
                  <KV l="Créé le" v={new Date(selected.created_at).toLocaleString("fr-FR")} />
                </View>
                <View style={{ marginTop: spacing.md, gap: 8 }}>
                  <Button
                    title="Créditer le wallet"
                    icon="cash-outline"
                    onPress={() => { setCreditUser(selected); setSelected(null); }}
                  />
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <Button
                      title={`Valider KYC (T${Math.min((selected.kyc_tier ?? 0) + 1, 3)})`}
                      icon="shield-checkmark-outline"
                      loading={actBusy}
                      onPress={() =>
                        adminAction(
                          () =>
                            api.post("/admin-ops/kyc/update", {
                              user_id: selected.id,
                              tier: Math.min((selected.kyc_tier ?? 0) + 1, 3),
                              status: "verified",
                              reason: "Validation manuelle admin",
                            }),
                          "KYC validé"
                        )
                      }
                      style={{ flex: 1, backgroundColor: colors.status.success }}
                    />
                    <Button
                      title="Rejeter KYC"
                      icon="close-circle-outline"
                      loading={actBusy}
                      onPress={() =>
                        adminAction(
                          () =>
                            api.post("/admin-ops/kyc/update", {
                              user_id: selected.id,
                              tier: selected.kyc_tier ?? 0,
                              status: "rejected",
                              reason: "Rejet manuel admin",
                            }),
                          "KYC rejeté"
                        )
                      }
                      variant="outline"
                      style={{ flex: 1 }}
                    />
                  </View>
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <Button
                      title="Réinit. PIN"
                      icon="keypad-outline"
                      loading={actBusy}
                      onPress={() =>
                        adminAction(
                          () =>
                            api.post("/admin-ops/users/reset-pin", {
                              user_id: selected.id,
                              reason: "Réinitialisation PIN depuis la console admin",
                            }),
                          "PIN effacé — l'utilisateur devra en recréer un"
                        )
                      }
                      variant="outline"
                      style={{ flex: 1 }}
                    />
                    <Button
                      title="Réinit. mot de passe"
                      icon="key-outline"
                      loading={actBusy}
                      onPress={async () => {
                        if (actBusy) return;
                        setActBusy(true);
                        try {
                          const { data } = await api.post("/admin-ops/users/reset-password", {
                            user_id: selected.id,
                            reason: "Réinitialisation mot de passe depuis la console admin",
                          });
                          setTempPwd(data.temporary_password || null);
                          showToast("Mot de passe réinitialisé — sessions révoquées", "success");
                        } catch (e: any) {
                          showToast(apiError(e), "error");
                        } finally {
                          setActBusy(false);
                        }
                      }}
                      variant="outline"
                      style={{ flex: 1 }}
                    />
                  </View>
                  {tempPwd ? (
                    <View style={{ backgroundColor: colors.overlays.goldSoft || colors.neutrals.background, borderRadius: radii.lg, padding: spacing.md, borderWidth: 1, borderColor: colors.neutrals.border }}>
                      <TText variant="caption" weight="extraBold" color={colors.primary.base}>Mot de passe temporaire (à communiquer une fois)</TText>
                      <TText weight="extraBold" style={{ fontSize: 18, letterSpacing: 1, marginTop: 4 }} selectable>{tempPwd}</TText>
                    </View>
                  ) : null}
                  <Button
                    title={selected.suspended ? "Réactiver le compte" : "Suspendre le compte"}
                    icon={selected.suspended ? "play-circle-outline" : "pause-circle-outline"}
                    loading={actBusy}
                    onPress={() =>
                      adminAction(
                        () =>
                          api.post("/admin-ops/user/update", {
                            user_id: selected.id,
                            suspended: !selected.suspended,
                            reason: "Action admin console",
                          }),
                        selected.suspended ? "Compte réactivé" : "Compte suspendu"
                      )
                    }
                    variant={selected.suspended ? "outline" : undefined}
                    style={selected.suspended ? undefined : { backgroundColor: colors.status.error }}
                  />
                </View>
              </>
            ) : null}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      <Modal visible={!!creditUser} transparent animationType="slide" onRequestClose={() => setCreditUser(null)}>
        <TouchableOpacity activeOpacity={1} style={styles.overlay} onPress={() => setCreditUser(null)}>
          <TouchableOpacity activeOpacity={1} style={styles.sheet}>
            {creditUser ? (
              <>
                <TText variant="subtitle" weight="extraBold">Créditer le wallet</TText>
                <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 2 }}>{creditUser.full_name || creditUser.email}</TText>
                <View style={{ marginTop: spacing.md, gap: 10 }}>
                  <Input
                    label="Montant à créditer"
                    value={creditAmount}
                    onChangeText={setCreditAmount}
                    keyboardType="decimal-pad"
                    icon="cash-outline"
                    placeholder="0.00"
                  />
                  <Input
                    label="Raison"
                    value={creditReason}
                    onChangeText={setCreditReason}
                    icon="create-outline"
                    placeholder="ex: crédit promo, test"
                  />
                  {creditMsg ? (
                    <TText variant="caption" color={creditMsg.startsWith("OK") ? colors.status.success : colors.status.error} align="center">{creditMsg}</TText>
                  ) : null}
                  <Button
                    title="Valider le crédit"
                    icon="checkmark"
                    loading={creditLoading}
                    disabled={!creditAmount.trim() || !creditReason.trim() || creditLoading}
                    onPress={async () => {
                      setCreditLoading(true);
                      setCreditMsg(null);
                      try {
                        const delta = parseFloat(creditAmount.replace(",", "."));
                        if (isNaN(delta) || delta <= 0) throw new Error("Montant invalide");
                        const { data } = await api.post("/admin-ops/wallet/adjust", {
                          user_id: creditUser.id,
                          delta,
                          reason: creditReason.trim(),
                        });
                        setCreditMsg(`OK — solde : ${data.old_balance} → ${data.new_balance} ${data.currency || "EUR"}`);
                        setCreditAmount("");
                        setCreditReason("");
                        load();
                        setTimeout(() => setCreditUser(null), 1500);
                      } catch (e: any) {
                        setCreditMsg(apiError(e));
                      } finally {
                        setCreditLoading(false);
                      }
                    }}
                  />
                  <Button title="Annuler" variant="outline" onPress={() => setCreditUser(null)} />
                </View>
              </>
            ) : null}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </Screen>
  );
}

function KV({ l, v }: { l: string; v: string }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 }}>
      <TText variant="caption" color={colors.neutrals.textSecondary}>{l}</TText>
      <TText variant="caption" weight="bold">{v}</TText>
    </View>
  );
}

const styles = StyleSheet.create({
  searchRow: { flexDirection: "row", alignItems: "center", backgroundColor: colors.neutrals.surface, borderRadius: radii.full, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.neutrals.border, marginBottom: spacing.md },
  searchInput: { flex: 1, paddingVertical: 10, paddingHorizontal: 8, color: colors.neutrals.textPrimary },
  searchBtn: { backgroundColor: colors.primary.base, paddingHorizontal: 12, paddingVertical: 7, borderRadius: radii.full },
  row: { flexDirection: "row", alignItems: "center", padding: 12, backgroundColor: colors.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.neutrals.border, marginBottom: 8 },
  avatar: { width: 40, height: 40, borderRadius: radii.full, backgroundColor: colors.primary.base, alignItems: "center", justifyContent: "center" },
  roleChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.full },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  sheet: { backgroundColor: "white", borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg },
});
