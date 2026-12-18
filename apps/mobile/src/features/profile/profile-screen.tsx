import React, { useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react-native";
import { PsnIdSchema, type GetProfileStatsResponse } from "@beplatinum/shared";
import { useTheme, type TrophyType } from "@beplatinum/design-tokens";
import {
  Button,
  EmptyState,
  ErrorState,
  Header,
  OfflineBanner,
  ProfileHeader,
  ProgressBar,
  SearchInput,
  Skeleton,
} from "@/components";
import { mapApiErrorToCopy } from "@/core/api/error-copy";
import {
  useDataSource,
  usePsnProfileQuery,
  usePsnProfileStatsQuery,
  usePsnTitlesQuery,
} from "@/core/api/psn-queries";
import { triggerHaptic } from "@/core/haptics";
import type { UserProfileMock } from "@/mocks/types";

const DISTRIBUTION_ITEMS: readonly {
  readonly type: TrophyType;
  readonly label: string;
}[] = [
  { type: "platinum", label: "Platina" },
  { type: "gold", label: "Ouro" },
  { type: "silver", label: "Prata" },
  { type: "bronze", label: "Bronze" },
];

function mapStatsToProfileHeader(
  payload: GetProfileStatsResponse["data"],
  cachedTitlesCount: number,
  avgRarity: number,
  completionRate: number,
): UserProfileMock {
  const summary = payload.trophySummary;
  const earned = summary?.earnedTrophies ?? { platinum: 0, gold: 0, silver: 0, bronze: 0 };
  const total = summary?.totalEarned ?? 0;
  const clean = payload.psnId.replace(/[^A-Za-z0-9]/g, "");
  const initials = (clean.slice(0, 2) || "BP").toUpperCase();

  return {
    psnId: payload.psnId,
    displayName: payload.isPlus ? "Membro Plus • Perfil público" : "Perfil público PSN",
    level: summary?.level ?? 1,
    levelProgress: summary?.progress ?? 0,
    avatarInitials: initials,
    avatarAccent: "#2E6BFF",
    trophyTotals: {
      platinum: earned.platinum,
      gold: earned.gold,
      silver: earned.silver,
      bronze: earned.bronze,
      total,
    },
    avgRarity,
    completionRate,
    activeGamesCount: cachedTitlesCount,
  };
}

export function ProfileScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { activePsnId, setActivePsnId } = useDataSource();

  const [psnDraft, setPsnDraft] = useState<string | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);
  const [cacheCleared, setCacheCleared] = useState(false);

  const psnInput = psnDraft ?? activePsnId;

  const profileQuery = usePsnProfileQuery(activePsnId);
  const isPrivateProfile = profileQuery.data?.data.privacy === "private";
  const titlesQuery = usePsnTitlesQuery(
    activePsnId,
    25,
    0,
    Boolean(profileQuery.data) && !isPrivateProfile,
  );

  // /stats lê apenas dados já em cache/snapshot no backend (0 chamadas PSN extras)
  const statsReady =
    Boolean(profileQuery.data) &&
    (isPrivateProfile || Boolean(titlesQuery.data) || titlesQuery.isError);
  const statsQuery = usePsnProfileStatsQuery(activePsnId, statsReady);

  const handleSearch = () => {
    const parsed = PsnIdSchema.safeParse(psnInput);
    if (!parsed.success) {
      void triggerHaptic("warning");
      setInputError(parsed.error.issues[0]?.message ?? "PSN ID inválido.");
      return;
    }
    void triggerHaptic("light");
    setInputError(null);
    setPsnDraft(null);
    setActivePsnId(parsed.data);
  };

  const statsData = statsQuery.data?.data;
  const statsMetrics = statsData?.stats ?? null;
  const isStale = Boolean(
    profileQuery.data?.meta.stale || titlesQuery.data?.meta.stale || statsQuery.data?.meta.stale,
  );
  const isLoading =
    activePsnId.trim().length >= 3 &&
    (profileQuery.isLoading ||
      (!isPrivateProfile && titlesQuery.isLoading) ||
      (statsReady && statsQuery.isLoading));

  const activeError = statsQuery.error ?? profileQuery.error;
  const errorInfo = useMemo(
    () =>
      activeError
        ? mapApiErrorToCopy(activeError, "Não foi possível carregar as estatísticas do perfil.")
        : null,
    [activeError],
  );

  const headerModel = useMemo(() => {
    if (!statsData) return null;
    return mapStatsToProfileHeader(
      statsData,
      statsMetrics?.cachedTitlesCount ?? 0,
      statsMetrics?.averageRarityPercent ?? 0,
      statsMetrics?.averageCompletionPercent ?? 0,
    );
  }, [statsData, statsMetrics]);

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
          gap: theme.spacing[4],
          paddingBottom: theme.spacing[8],
        }}
      >
        <View style={styles.searchRow}>
          <View style={{ flex: 1 }}>
            <SearchInput
              testID="profile-psn-input"
              value={psnInput}
              onChangeText={(txt) => {
                setPsnDraft(txt);
                if (inputError) setInputError(null);
              }}
              placeholder="PSN ID para estatísticas (ex.: player_public_01)"
              onSubmitEditing={handleSearch}
            />
          </View>
          <Button
            testID="profile-search-button"
            label="Ver"
            onPress={handleSearch}
            loading={isLoading}
          />
        </View>

        {inputError ? (
          <Text
            testID="profile-input-error"
            style={{
              color: theme.colors.semantic.errorText,
              fontFamily: theme.typography.fontFamily.bodyMedium,
              fontSize: 12,
            }}
          >
            {inputError}
          </Text>
        ) : null}

        <OfflineBanner
          testID="profile-stale-banner"
          visible={isStale && !errorInfo?.isOffline}
          message="Dados podem estar desatualizados (exibindo cache salvo)."
        />

        <OfflineBanner
          testID="profile-offline-banner"
          visible={Boolean(errorInfo?.isOffline)}
          message={errorInfo?.message}
        />

        {activePsnId.trim().length < 3 ? (
          <EmptyState
            testID="profile-empty-state"
            variant="search"
            title="Nenhum perfil carregado"
            description="Informe um PSN ID público acima ou consulte na aba Troféus para calcular estatísticas."
          />
        ) : isLoading ? (
          <View style={{ gap: theme.spacing[3] }} testID="profile-loading">
            <Skeleton height={132} borderRadius={theme.radius.lg} />
            <View style={{ flexDirection: "row", gap: theme.spacing[3] }}>
              <Skeleton height={88} borderRadius={theme.radius.md} style={{ flex: 1 }} />
              <Skeleton height={88} borderRadius={theme.radius.md} style={{ flex: 1 }} />
            </View>
            <Skeleton height={200} borderRadius={theme.radius.lg} />
          </View>
        ) : errorInfo ? (
          <ErrorState
            testID="profile-error-state"
            title={errorInfo.title}
            message={errorInfo.message}
            onRetry={() => {
              void profileQuery.refetch();
              void statsQuery.refetch();
            }}
          />
        ) : statsData?.privacy === "private" || !statsMetrics ? (
          <EmptyState
            testID="profile-private-state"
            variant="private"
            title="Perfil privado"
            description="Este jogador ocultou troféus e estatísticas públicas na PlayStation Network."
          />
        ) : headerModel ? (
          <>
            <ProfileHeader profile={headerModel} />

            {/* KPIs reais */}
            <View style={[styles.kpiGrid, { gap: theme.spacing[3] }]} testID="profile-stats-card">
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
                    fontSize: 26,
                  }}
                >
                  {statsMetrics.totalEarned}
                </Text>
                <Text
                  style={{
                    color: theme.colors.text.muted,
                    fontFamily: theme.typography.fontFamily.body,
                    fontSize: 11,
                  }}
                >
                  {statsMetrics.platinumGamesCount} platinados (amostra)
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
                    fontSize: 26,
                  }}
                >
                  {statsMetrics.averageRarityPercent !== null
                    ? `${statsMetrics.averageRarityPercent}%`
                    : "—"}
                </Text>
                <Text
                  style={{
                    color: theme.colors.text.muted,
                    fontFamily: theme.typography.fontFamily.body,
                    fontSize: 11,
                  }}
                >
                  {statsMetrics.raritySampleCount > 0
                    ? `${statsMetrics.raritySampleCount} troféus em cache`
                    : "Abra um jogo para amostrar"}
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
                    fontSize: 26,
                  }}
                >
                  {statsMetrics.averageCompletionPercent !== null
                    ? `${statsMetrics.averageCompletionPercent}%`
                    : "—"}
                </Text>
                <Text
                  style={{
                    color: theme.colors.text.muted,
                    fontFamily: theme.typography.fontFamily.body,
                    fontSize: 11,
                  }}
                >
                  {statsMetrics.cachedTitlesCount} jogos em cache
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
                const count = headerModel.trophyTotals[item.type];
                const pct = statsMetrics.distributionPercent[item.type];
                return (
                  <ProgressBar
                    key={item.type}
                    progress={Math.max(pct, count > 0 ? 4 : 0)}
                    label={`${item.label} • ${count} (${pct}%)`}
                    showLabel
                    height={10}
                  />
                );
              })}
            </View>
          </>
        ) : null}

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
            O aplicativo consulta apenas dados públicos da PSN sem armazenar credenciais da sua
            conta. Notas e checklists do Backlog ficam salvos somente neste aparelho.
          </Text>
          <Button
            label={cacheCleared ? "Cache local limpo" : "Limpar cache local de consultas"}
            variant="secondary"
            onPress={() => {
              void triggerHaptic("light");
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
            Versão 0.1.0. Todos os ícones, cores e arte visual são autorais.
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
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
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
  aboutCard: {
    borderWidth: 1,
  },
  aboutHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
});
