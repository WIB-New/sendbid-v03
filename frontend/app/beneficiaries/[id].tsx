import React, { useEffect, useState } from "react";
import { showToast } from "../../src/toastBus";
import { t, useLocale, localeTag } from "../../src/i18n";
import { View, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { confirmAction } from "../../src/confirm";
import { useLocalSearchParams, useRouter } from "expo-router";
import { goBack } from "../../src/utils/goBack";
import { countryName } from "../../src/utils/countryNames";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { api } from "../../src/api";
import { colors, spacing, radii, themedStyles } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
import { ccy } from "../../src/utils/money";
export default function BeneficiaryDetail() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [b, setB] = useState<any>(null);
  const [activity, setActivity] = useState<any[]>([]);
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [full_name, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [city, setCity] = useState("");

  useEffect(() => {
    api.get(`/beneficiaries/${id}`)
      .then((r) => {
        setB(r.data);
        setFullName(r.data?.full_name || "");
        setPhone(r.data?.phone || "");
        setEmail(r.data?.email || "");
        setCity(r.data?.city || "");
      })
      .catch(() => showToast(t("benFlow.loadFail"), "error"));
    // « Activité » (maquette boss) : les transferts passés avec CE bénéficiaire
    api.get(`/beneficiaries/${id}`).then((r) => {
      const ben = r.data || {};
      const benPhoneDigits = String(ben.phone || "").replace(/\D/g, "");
      api.get("/transfers", { params: { limit: 50 }, __silent: true } as any)
        .then((tr) => {
          // Même logique que les stats backend : match par id OU par téléphone
          // (le transfert peut avoir été fait avant que la fiche soit liée).
          const list = (tr.data || []).filter((t: any) =>
            t.beneficiary?.id === id || t.beneficiary_id === id
            || (benPhoneDigits.length >= 6 && String(t.beneficiary?.phone || "").replace(/\D/g, "").includes(benPhoneDigits))
          );
          setActivity(list);
        })
        .catch(() => {});
    }).catch(() => {});
  }, [id]);

  const save = async () => {
    setBusy(true);
    try {
      await api.put(`/beneficiaries/${id}`, { full_name, phone, email, city });
      const r = await api.get(`/beneficiaries/${id}`);
      setB(r.data);
      setEdit(false);
    } catch (e: any) {
      showToast(e?.response?.data?.detail || "Échec de la mise à jour", "error");
    } finally { setBusy(false); }
  };

  const remove = () => {
    const exec = async () => {
      try {
        await api.delete(`/beneficiaries/${id}`);
        goBack(router);
      } catch (e: any) {
        showToast(e?.response?.data?.detail || "Échec de la suppression", "error");
      }
    };
    confirmAction("Supprimer", `Supprimer ${b.full_name} de vos bénéficiaires ? Cette action est définitive.`, exec, "Supprimer");
  };

  if (!b) return <Screen title={t("benFlow.title")} back><TText>Chargement…</TText></Screen>;

  return (
    <Screen title={b.full_name} back>
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxxl }}>
        <View style={styles.heroCard}>
          <View style={styles.avatar}>
            <TText variant="title" weight="extraBold" color="white">{(b.full_name || "?").charAt(0).toUpperCase()}</TText>
          </View>
          <View style={{ marginLeft: 12, flex: 1 }}>
            <TText variant="subtitle" weight="extraBold">{b.full_name}</TText>
            <TText variant="caption" color={colors.neutrals.textSecondary}>
              {b.phone || b.city || countryName(b.country)}
            </TText>
            {b.profile_id ? (
              <TText variant="label" color={colors.neutrals.textTertiary} style={{ marginTop: 2 }}>
                {b.profile_id}
              </TText>
            ) : null}
          </View>
        </View>

        <View style={styles.card}>
          <TText variant="caption" weight="extraBold" color={colors.neutrals.textSecondary} style={{ letterSpacing: 0.8, marginBottom: 8 }}>
            COORDONNÉES
          </TText>
          {edit ? (
            <>
              <Input value={full_name} onChangeText={setFullName} placeholder="Nom complet" icon="person-outline" />
              <Input value={phone} onChangeText={setPhone} placeholder={t("benFlow.phoneLbl")} icon="call-outline" keyboardType="phone-pad" />
              <Input value={email} onChangeText={setEmail} placeholder="Email" icon="mail-outline" keyboardType="email-address" autoCapitalize="none" />
              <Input value={city} onChangeText={setCity} placeholder="Ville" icon="location-outline" />
              <View style={{ flexDirection: "row", gap: 8, marginTop: 6 }}>
                <Button title="Annuler" variant="outline" onPress={() => setEdit(false)} style={{ flex: 1 }} />
                <Button title={busy ? "…" : "Enregistrer"} icon="checkmark" onPress={save} disabled={busy} style={{ flex: 1 }} />
              </View>
            </>
          ) : (
            <>
              <DetailRow icon="call-outline" label={t("benFlow.phoneLbl")} value={b.phone || "—"} />
              <DetailRow icon="mail-outline" label="Email" value={b.email || "—"} />
              <DetailRow icon="location-outline" label="Ville" value={b.city || "—"} last />
            </>
          )}
        </View>

        {!edit ? (
          // v3 — TouchableOpacity compacts (Button n'a pas de prop size, donc inline forcé).
          <View style={{ flexDirection: "row", gap: 6, marginTop: spacing.lg }}>
            <TouchableOpacity testID="ben-edit" onPress={() => setEdit(true)}
              style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#022a6b", paddingVertical: 9, borderRadius: 10, gap: 4 }}>
              <Ionicons name="create-outline" size={14} color="#022a6b" />
              <TText variant="label" weight="bold" color="#022a6b" style={{ fontSize: 12 }}>Modifier</TText>
            </TouchableOpacity>
            <TouchableOpacity testID="ben-send" onPress={() => router.push({ pathname: "/transfer/new", params: { beneficiary_id: b.id } } as any)}
              style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", backgroundColor: "#022a6b", paddingVertical: 9, borderRadius: 10, gap: 4 }}>
              <Ionicons name="paper-plane" size={14} color="white" />
              <TText variant="label" weight="bold" color="white" style={{ fontSize: 12 }}>Envoyer</TText>
            </TouchableOpacity>
            <TouchableOpacity testID="ben-delete" onPress={remove}
              style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", backgroundColor: "#EF4444", paddingVertical: 9, borderRadius: 10, gap: 4 }}>
              <Ionicons name="trash-outline" size={14} color="white" />
              <TText variant="label" weight="bold" color="white" style={{ fontSize: 12 }}>Supprimer</TText>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* === Activité — les transferts passés avec ce bénéficiaire
            (maquette boss : « est-ce qu'il nous a envoyé de l'argent ? »,
            un clic → détail de la transaction). === */}
        <View style={[styles.card, { marginTop: spacing.lg }]}>
          <TText variant="caption" weight="extraBold" color={colors.neutrals.textSecondary} style={{ letterSpacing: 0.8, marginBottom: 8 }}>
            ACTIVITÉ
          </TText>
          {activity.length === 0 ? (
            <TText variant="caption" color={colors.neutrals.textTertiary}>
              Aucune transaction avec {b.full_name.split(" ")[0]} pour le moment.
            </TText>
          ) : (
            activity.map((t: any, i: number) => (
              <TouchableOpacity
                key={t.id}
                testID={`ben-activity-${i}`}
                onPress={() => router.push(`/transfer/${t.id}` as any)}
                style={[styles.row, i < activity.length - 1 && styles.rowBorder]}
                activeOpacity={0.7}
              >
                <Ionicons name="paper-plane-outline" size={18} color={colors.primary.base} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <TText variant="label" color={colors.neutrals.textSecondary}>
                    {t.created_at ? new Date(t.created_at).toLocaleDateString(localeTag(), { day: "numeric", month: "short", year: "numeric" }) : "—"}
                  </TText>
                  <TText variant="body" weight="semiBold">
                    {t.send_amount != null ? `${Number(t.send_amount).toFixed(2)} ${ccy(t.send_currency)}` : "—"}
                    {t.status ? ` · ${t.status}` : ""}
                  </TText>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.neutrals.textTertiary} />
              </TouchableOpacity>
            ))
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}

function DetailRow({ icon, label, value, last }: { icon: any; label: string; value: string; last?: boolean }) {
  return (
    <View style={[styles.row, !last && styles.rowBorder]}>
      <Ionicons name={icon} size={18} color={colors.primary.base} />
      <View style={{ flex: 1, marginLeft: 12 }}>
        <TText variant="label" color={colors.neutrals.textSecondary}>{label}</TText>
        <TText variant="body" weight="semiBold">{value}</TText>
      </View>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create(({
  heroCard: { flexDirection: "row", alignItems: "center", backgroundColor: colors.overlays.primarySoft, borderRadius: radii.xl, padding: spacing.md, marginBottom: spacing.md },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primary.base, alignItems: "center", justifyContent: "center" },
  card: { backgroundColor: "white", borderRadius: radii.xl, padding: spacing.md, borderWidth: 1, borderColor: colors.neutrals.border },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 12 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: "#F1F5F9" },
})));
