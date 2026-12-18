import React, { useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react-native";
import { useTheme, type TrophyType } from "@beplatinum/design-tokens";
import { Button, Header, ProfileHeader } from "@/components";
import { loadDevMocks } from "@/mocks/dev-only";
import type { UserProfileMock } from "@/mocks/types";

const EMPTY_USER_PROFILE: UserProfileMock = {
  psnId: "Sem perfil selecionado",
  displayName: "Consulte um PSN ID na aba Troféus",
  level: 1,
  levelProgress: 0,
  avatarInitials: "BP",
  avatarAccent: "#2E6BFF",
  trophyTotals: { platinum: 0, gold: 0, silver: 0, bronze: 0, total: 0 },
  avgRarity: 0,
  completionRate: 0,
  activeGamesCount: 0,
};

const DISTRIBUTION_ITEMS: readonly {
  readonly type: TrophyType;
  readonly label: string;
}[] = [
  { type: "platinum", label: "Platina" },
  { type: "gold", label: "Ouro" },
  { type: "silver", label: "Prata" },
  { type: "bronze", label: "Bronze" },
];

export function ProfileScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [cacheCleared, setCacheCleared] = useState(false);
  const devMocks = useMemo(() => loadDevMocks(), []);
  const profile = devMocks?.userProfile ?? EMPTY_USER_PROFILE;
  const totals = profile.trophyTotals;

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.colors.background.primary, paddingTop: insets.top },
      ]}
    >
      <Header title="Perfil & Estatísticas" subtitle="Métricas da conta pública" />

      <ScrollView
        contentContainerStyle={{
          padding: theme.spacing[4],
          gap: theme.spacing[5],
          paddingBottom: theme.spacing[8],
        }}
      >
        <ProfileHeader profile={profile} />

        {/* KPIs */}
        <View style={[styles.kpiGrid, { gap: theme.spacing[3] }]}>
          <View
            style={[
              styles.kpiCard,
              {
                backgroundColor: theme.colors.surface.level1,
                borderColor: theme.colors.border.subtle,
                borderRadius: theme.radius.md,
                padding: theme.spacing[3],
              },
            ]}
          >
            <Text
              style={{
                color: theme.colors.text.muted,
                fontFamily: theme.typography.fontFamily.bodySemiBold,
                fontSize: 12,
              }}
            >
              Total de Troféus
            </Text>
            <Text
              style={{
                color: theme.colors.text.primary,
                fontFamily: theme.typography.fontFamily.display,
                fontSize: 28,
              }}
            >
              {totals.total}
            </Text>
          </View>

          <View
            style={[
              styles.kpiCard,
              {
                backgroundColor: theme.colors.surface.level1,
                borderColor: theme.colors.border.subtle,
                borderRadius: theme.radius.md,
                padding: theme.spacing[3],
              },
            ]}
          >
            <Text
              style={{
                color: theme.colors.text.muted,
                fontFamily: theme.typography.fontFamily.bodySemiBold,
                fontSize: 12,
              }}
            >
              Raridade Média
            </Text>
            <Text
              style={{
                color: theme.colors.brand.accent,
                fontFamily: theme.typography.fontFamily.display,
                fontSize: 28,
              }}
            >
              {profile.avgRarity}%
            </Text>
          </View>

          <View
            style={[
              styles.kpiCard,
              {
                backgroundColor: theme.colors.surface.level1,
                borderColor: theme.colors.border.subtle,
                borderRadius: theme.radius.md,
                padding: theme.spacing[3],
              },
            ]}
          >
            <Text
              style={{
                color: theme.colors.text.muted,
                fontFamily: theme.typography.fontFamily.bodySemiBold,
                fontSize: 12,
              }}
            >
              Conclusão Média
            </Text>
            <Text
              style={{
                color: theme.colors.semantic.successText,
                fontFamily: theme.typography.fontFamily.display,
                fontSize: 28,
              }}
            >
              {profile.completionRate}%
            </Text>
          </View>
        </View>

        {/* Gráfico de Troféus por Tipo */}
        <View
          style={[
            styles.chartCard,
            {
              backgroundColor: theme.colors.surface.level1,
              borderColor: theme.colors.border.luminous,
              borderRadius: theme.radius.lg,
              padding: theme.spacing[4],
              gap: theme.spacing[3],
            },
          ]}
        >
          <Text
            style={{
              color: theme.colors.text.primary,
              fontFamily: theme.typography.fontFamily.display,
              fontSize: theme.typography.scale.h2.fontSize,
            }}
          >
            Distribuição por tipo de troféu
          </Text>

          {DISTRIBUTION_ITEMS.map((item) => {
            const count = totals[item.type];
            const pct = totals.total > 0 ? Math.round((count / totals.total) * 100) : 0;
            const barWidth = Math.max(pct, 4);
            const barColor = theme.colors.trophy[item.type];

            return (
              <View key={item.type} style={{ gap: 6 }}>
                <View style={styles.barHeader}>
                  <Text
                    style={{
                      color: theme.colors.text.secondary,
                      fontFamily: theme.typography.fontFamily.bodySemiBold,
                      fontSize: 13,
                    }}
                  >
                    {item.label}
                  </Text>
                  <Text
                    style={{
                      color: barColor,
                      fontFamily: theme.typography.fontFamily.display,
                      fontSize: 16,
                    }}
                  >
                    {count} ({pct}%)
                  </Text>
                </View>
                <View
                  style={[
                    styles.barTrack,
                    {
                      backgroundColor: theme.colors.surface.level3,
                      borderRadius: theme.radius.full,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.barFill,
                      {
                        width: `${barWidth}%`,
                        backgroundColor: barColor,
                        borderRadius: theme.radius.full,
                      },
                    ]}
                  />
                </View>
              </View>
            );
          })}
        </View>

        {__DEV__ ? (
          <Button
            label="Abrir Galeria do Design System (/dev/components)"
            variant="secondary"
            onPress={() => router.push("/dev/components")}
            fullWidth
          />
        ) : null}

        {/* Privacidade e Limpeza de Cache Local (SEC-24 / LGPD) */}
        <View
          style={[
            styles.aboutCard,
            {
              backgroundColor: theme.colors.surface.level1,
              borderColor: theme.colors.border.subtle,
              borderRadius: theme.radius.lg,
              padding: theme.spacing[4],
              gap: theme.spacing[3],
            },
          ]}
        >
          <Text
            style={{
              color: theme.colors.text.primary,
              fontFamily: theme.typography.fontFamily.display,
              fontSize: theme.typography.scale.h3.fontSize,
            }}
          >
            Privacidade & Cache Local (LGPD)
          </Text>
          <Text
            style={{
              color: theme.colors.text.secondary,
              fontFamily: theme.typography.fontFamily.body,
              fontSize: theme.typography.scale.caption.fontSize,
              lineHeight: theme.typography.scale.caption.lineHeight,
            }}
          >
            Na Fase 1 (MVP), o aplicativo consulta apenas dados públicos da PSN e não armazena
            credenciais ou tokens da sua conta. Consulte docs/privacidade.md para política de
            privacidade, termos e solicitação de remoção (opt-out).
          </Text>
          <Button
            label={cacheCleared ? "Cache local limpo" : "Limpar cache local de consultas"}
            variant="secondary"
            onPress={() => {
              queryClient.clear();
              setCacheCleared(true);
            }}
            fullWidth
          />
        </View>

        {/* Seção Sobre (aviso obrigatório de não afiliação) */}
        <View
          style={[
            styles.aboutCard,
            {
              backgroundColor: theme.colors.surface.level1,
              borderColor: theme.colors.border.subtle,
              borderRadius: theme.radius.lg,
              padding: theme.spacing[4],
              gap: theme.spacing[2],
            },
          ]}
        >
          <View style={styles.aboutHeader}>
            <ShieldCheck size={18} color={theme.colors.brand.accent} />
            <Text
              style={{
                color: theme.colors.text.primary,
                fontFamily: theme.typography.fontFamily.display,
                fontSize: theme.typography.scale.h3.fontSize,
              }}
            >
              Sobre o BePlatinum
            </Text>
          </View>
          <Text
            style={{
              color: theme.colors.text.secondary,
              fontFamily: theme.typography.fontFamily.bodySemiBold,
              fontSize: theme.typography.scale.body.fontSize,
              lineHeight: theme.typography.scale.body.lineHeight,
            }}
          >
            Aplicativo não afiliado à Sony Interactive Entertainment.
          </Text>
          <Text
            style={{
              color: theme.colors.text.muted,
              fontFamily: theme.typography.fontFamily.body,
              fontSize: theme.typography.scale.caption.fontSize,
              lineHeight: theme.typography.scale.caption.lineHeight,
            }}
          >
            Versão 0.1.0 (Fase 1). Todos os ícones, cores e arte visual são autorais.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  kpiGrid: {
    flexDirection: "row",
  },
  kpiCard: {
    flex: 1,
    borderWidth: 1,
    gap: 4,
  },
  chartCard: {
    borderWidth: 1,
  },
  barHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  barTrack: {
    height: 10,
    width: "100%",
    overflow: "hidden",
  },
  barFill: {
    height: "100%",
  },
  aboutCard: {
    borderWidth: 1,
  },
  aboutHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
});
