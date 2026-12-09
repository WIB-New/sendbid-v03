import React, { useEffect, useState } from "react";
import { View, StyleSheet, ScrollView, TouchableOpacity, Switch, ActivityIndicator, Platform } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { api } from "../../src/api";
import { useAuth } from "../../src/store";
import { useRouter } from "expo-router";
import { colors as baseColors, spacing, radii, themedStyles } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
import { t, useLocale } from "../../src/i18n";

type Channel = "card" | "momo";
type Form = {
  provider: string;
  enabled: boolean;
  api_key: string;
  secret: string;
  webhook_secret: string;
  provider_url: string;
  callback_url: string;
  charge_currency: string;
  country: string;
  network: string;
  collect_enabled: boolean;
  payouts_enabled: boolean;
};

const EMPTY: Form = {
  provider: "", enabled: true, api_key: "", secret: "", webhook_secret: "",
  provider_url: "", callback_url: "", charge_currency: "",
  country: "", network: "", collect_enabled: false, payouts_enabled: false,
};

const PROVIDER_HINTS: Record<string, string> = {
  stripe: "api_key = sk_live_… · webhook_secret = whsec_…",
  cinetpay: "api_key = APIKEY · secret = SITE_ID",
  saspay: "api_key = sk_live_/sk_test_ · webhook_secret = clé HMAC",
  campay: "api_key = token Campay · provider_url = https://demo.campay.net",
  wave: "api_key = clé Wave Business",
  mtn: "api_key + api_user MTN MoMo",
  custom: "provider_url = URL de l'agrégateur",
};

function ChannelSection({
  kind, title, icon, color, cfg, providers, form, setForm, busy, onSave, onTest, testRes, colors,
}: any) {
  const isMomo = kind === "momo";
  const set = (k: keyof Form, v: any) => setForm((f: Form) => ({ ...f, [k]: v }));
  return (
    <View style={[styles.card, { backgroundColor: colors.neutrals.surface, borderColor: colors.neutrals.border }]}>
      <View style={{ flexDirection: "row", alignItems: "center", marginBottom: spacing.md }}>
        <View style={[styles.icon, { backgroundColor: color + "22" }]}>
          <Ionicons name={icon} size={20} color={color} />
        </View>
        <View style={{ flex: 1, marginLeft: 10 }}>
          <TText variant="subtitle" weight="extraBold">{title}</TText>
          <TText variant="caption" color={colors.neutrals.textSecondary}>
            {cfg?.provider ? `Actif : ${cfg.provider} (${cfg.source === "env" ? "variables d'env" : "base"})` : "Aucun provider configuré"}
          </TText>
        </View>
        {cfg?.configured ? <Ionicons name="checkmark-circle" size={20} color="#10B981" /> : <Ionicons name="alert-circle" size={20} color="#F59E0B" />}
      </View>

      {/* Interrupteur principal — activer/désactiver le canal */}
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: spacing.md, paddingVertical: 8, paddingHorizontal: 10, borderRadius: radii.lg, backgroundColor: form.enabled ? "#10B98118" : "#EF444418", borderWidth: 1, borderColor: form.enabled ? "#10B98155" : "#EF444455" }}>
        <View style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
          <Ionicons name={form.enabled ? "power" : "power-outline"} size={16} color={form.enabled ? "#10B981" : "#EF4444"} />
          <TText variant="body" weight="bold" color={form.enabled ? "#047857" : "#B91C1C"} style={{ marginLeft: 8 }}>
            {form.enabled ? "Activé" : "Désactivé"} — {form.enabled ? "les clients peuvent payer" : "les clients ne peuvent plus payer"}
          </TText>
        </View>
        <Switch value={form.enabled} onValueChange={(v) => set("enabled", v)} testID={`pay-${kind}-enabled`} />
      </View>

      {/* Sélecteur provider */}
      <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6 }}>PROVIDER</TText>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: spacing.md }}>
        {providers.map((p: string) => {
          const active = form.provider === p;
          return (
            <TouchableOpacity key={p} testID={`pay-${kind}-${p}`} onPress={() => set("provider", p)}
              style={[styles.chip, { borderColor: active ? color : colors.neutrals.border, backgroundColor: active ? color + "22" : "transparent" }]}>
              <TText variant="caption" weight={active ? "extraBold" : "regular"} color={active ? color : colors.neutrals.textSecondary}>{p}</TText>
            </TouchableOpacity>
          );
        })}
      </View>
      {form.provider && PROVIDER_HINTS[form.provider] ? (
        <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: spacing.sm }}>{PROVIDER_HINTS[form.provider]}</TText>
      ) : null}

      {/* Credentials — vide = conserver l'existant */}
      <Input label={`API key ${cfg?.api_key_set ? `(définie : ${cfg.api_key})` : ""}`} placeholder={cfg?.api_key_set ? "•••• laisser vide pour conserver" : "sk_live_…"}
        value={form.api_key} onChangeText={(v) => set("api_key", v)} autoCapitalize="none" testID={`pay-${kind}-apikey`} />
      <Input label={`Secret / Site ID ${cfg?.secret_set ? `(défini : ${cfg.secret})` : ""}`} placeholder={cfg?.secret_set ? "•••• laisser vide pour conserver" : "secret…"}
        value={form.secret} onChangeText={(v) => set("secret", v)} autoCapitalize="none" secureTextEntry testID={`pay-${kind}-secret`} />
      <Input label={`Webhook secret ${cfg?.webhook_secret_set ? `(défini : ${cfg.webhook_secret})` : ""}`} placeholder={cfg?.webhook_secret_set ? "•••• laisser vide pour conserver" : "whsec_…"}
        value={form.webhook_secret} onChangeText={(v) => set("webhook_secret", v)} autoCapitalize="none" secureTextEntry testID={`pay-${kind}-whsec`} />
      <Input label="URL API (optionnel)" placeholder={cfg?.provider_url || "https://api.provider.com"}
        value={form.provider_url} onChangeText={(v) => set("provider_url", v)} autoCapitalize="none" keyboardType="url" testID={`pay-${kind}-url`} />
      {isMomo ? (
        <>
          <Input label="URL callback (optionnel)" placeholder={cfg?.callback_url || "https://api.sendbid.app/api/momo/callback"}
            value={form.callback_url} onChangeText={(v) => set("callback_url", v)} autoCapitalize="none" keyboardType="url" testID="pay-momo-cb" />
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: spacing.sm }}>
            <TText variant="body">Encaissements (recharges)</TText>
            <Switch value={form.collect_enabled} onValueChange={(v) => set("collect_enabled", v)} testID="pay-momo-collect" />
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: spacing.md }}>
            <TText variant="body">Payouts (retraits bénéficiaires)</TText>
            <Switch value={form.payouts_enabled} onValueChange={(v) => set("payouts_enabled", v)} testID="pay-momo-payouts" />
          </View>
        </>
      ) : null}

      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Button title={busy ? "…" : "Enregistrer"} onPress={onSave} disabled={busy} testID={`pay-${kind}-save`} />
        </View>
        <TouchableOpacity testID={`pay-${kind}-test`} onPress={onTest} disabled={busy}
          style={[styles.testBtn, { borderColor: colors.neutrals.border }]}>
          <Ionicons name="flash" size={16} color={colors.primary.base} />
          <TText variant="caption" weight="bold" color={colors.primary.base} style={{ marginLeft: 4 }}>Tester</TText>
        </TouchableOpacity>
      </View>
      {testRes ? (
        <View style={[styles.testRes, { backgroundColor: testRes.ok ? "#10B98118" : "#EF444418", borderColor: testRes.ok ? "#10B981" : "#EF4444" }]}>
          <Ionicons name={testRes.ok ? "checkmark-circle" : "close-circle"} size={16} color={testRes.ok ? "#10B981" : "#EF4444"} />
          <TText variant="caption" color={testRes.ok ? "#047857" : "#B91C1C"} style={{ marginLeft: 6, flex: 1 }}>{testRes.detail}</TText>
        </View>
      ) : null}
    </View>
  );
}

export default function AdminPayments() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const [cfg, setCfg] = useState<any>(null);
  const [cardForm, setCardForm] = useState<Form>({ ...EMPTY });
  const [momoForm, setMomoForm] = useState<Form>({ ...EMPTY });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [cardTest, setCardTest] = useState<any>(null);
  const [momoTest, setMomoTest] = useState<any>(null);

  useEffect(() => {
    if (user && user.role !== "super_admin" && user.role !== "admin") router.replace("/welcome");
  }, [user]);

  const load = () => {
    api.get("/admin/payments/config").then((r) => {
      setCfg(r.data);
      setCardForm((f) => ({ ...f, provider: r.data?.card?.provider || f.provider, enabled: r.data?.card?.enabled !== false }));
      setMomoForm((f) => ({
        ...f,
        provider: r.data?.momo?.provider || f.provider,
        enabled: r.data?.momo?.enabled !== false,
        collect_enabled: !!r.data?.momo?.collect_enabled,
        payouts_enabled: !!r.data?.momo?.payouts_enabled,
        charge_currency: r.data?.momo?.charge_currency || "",
        callback_url: r.data?.momo?.callback_url || "",
      }));
    }).catch((e: any) => setMsg({ ok: false, text: e?.response?.data?.detail || "Chargement impossible" }));
  };
  useEffect(load, []);

  const save = async (kind: Channel) => {
    const form = kind === "card" ? cardForm : momoForm;
    setBusy(true); setMsg(null);
    try {
      const body: any = {};
      for (const [k, v] of Object.entries(form)) {
        if (typeof v === "boolean") { if (k === "enabled" || kind === "momo") body[k] = v; continue; }
        if (v && String(v).trim()) body[k] = String(v).trim();
      }
      await api.put("/admin/payments/config", { [kind]: body });
      setMsg({ ok: true, text: `Provider ${kind === "card" ? "carte" : "Mobile Money"} mis à jour — actif immédiatement.` });
      load();
    } catch (e: any) {
      setMsg({ ok: false, text: e?.response?.data?.detail || "Enregistrement impossible" });
    } finally { setBusy(false); }
  };

  const test = async (kind: Channel) => {
    setBusy(true);
    try {
      const r = await api.post("/admin/payments/test", { method: kind });
      (kind === "card" ? setCardTest : setMomoTest)(r.data);
    } catch (e: any) {
      (kind === "card" ? setCardTest : setMomoTest)({ ok: false, detail: e?.response?.data?.detail || "Test impossible" });
    } finally { setBusy(false); }
  };

  return (
    <LinearGradient colors={["#0A1338", "#022a6b", "#070C24"]} style={{ flex: 1 }}>
      <Screen title="Moyens de paiement" back scroll={false}>
        <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxxl }}>
          <TText variant="caption" color="rgba(255,255,255,0.75)" style={{ marginTop: spacing.sm, marginBottom: spacing.md }}>
            Choisissez le provider de chaque canal — la bascule est immédiate, sans redéploiement. Les secrets vides conservent leur valeur actuelle.
          </TText>
          {msg ? (
            <View style={[styles.msgBox, { backgroundColor: msg.ok ? "#10B98122" : "#EF444422", borderColor: msg.ok ? "#10B981" : "#EF4444" }]}>
              <Ionicons name={msg.ok ? "checkmark-circle" : "alert-circle"} size={18} color={msg.ok ? "#10B981" : "#EF4444"} />
              <TText variant="caption" color="white" style={{ marginLeft: 8, flex: 1 }}>{msg.text}</TText>
            </View>
          ) : null}
          {busy && !cfg ? <ActivityIndicator color="white" style={{ marginTop: spacing.xl }} /> : (
            <>
              <ChannelSection kind="card" title="💳 Carte bancaire" icon="card" color="#3B82F6"
                cfg={cfg?.card} providers={cfg?.card_providers || []}
                form={cardForm} setForm={setCardForm} busy={busy}
                onSave={() => save("card")} onTest={() => test("card")} testRes={cardTest} colors={colors} />
              <ChannelSection kind="momo" title="📱 Mobile Money" icon="phone-portrait" color="#10B981"
                cfg={cfg?.momo} providers={cfg?.momo_providers || []}
                form={momoForm} setForm={setMomoForm} busy={busy}
                onSave={() => save("momo")} onTest={() => test("momo")} testRes={momoTest} colors={colors} />
            </>
          )}
        </ScrollView>
      </Screen>
    </LinearGradient>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  card: { borderRadius: radii.xxl, padding: spacing.md, marginBottom: spacing.md, borderWidth: 1 },
  icon: { width: 40, height: 40, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radii.full, borderWidth: 1.5 },
  testBtn: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, borderRadius: radii.xl, borderWidth: 1.5 },
  testRes: { flexDirection: "row", alignItems: "center", marginTop: spacing.sm, padding: spacing.sm, borderRadius: radii.lg, borderWidth: 1 },
  msgBox: { flexDirection: "row", alignItems: "center", padding: spacing.md, borderRadius: radii.lg, borderWidth: 1, marginBottom: spacing.md },
}));
