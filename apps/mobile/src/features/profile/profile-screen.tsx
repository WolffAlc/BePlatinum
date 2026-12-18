import React, { useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { ShieldCheck } from "lucide-react-native";
import {
  PsnIdSchema,
  type GetProfileStatsResponse,
  type GetTitleTrophiesResponse,
} from "@beplatinum/shared";
import {
  useTheme,
  type ThemePreference,
  type TrophyType,
} from "@beplatinum/design-tokens";
import {
  Button,
  EmptyState,
  ErrorState,
  FilterChip,
  GlassCard,
  GradientButton,
  Header,
  OfflineBanner,
  Podium,
  ProfileHeader,
  ProgressBar,
  SearchInput,
  SectionHeader,
  Skeleton,
  type PodiumTrophyItem,
} from "@/components";
import { mapApiErrorToCopy } from "@/core/api/error-copy";
import {
  useDataSource,
  usePsnProfileQuery,
  usePsnProfileStatsQuery,
  usePsnTitlesQuery,
} from "@/core/api/psn-queries";
import { triggerHaptic } from "@/core/haptics";
import { loadDevMocks } from "@/mocks/dev-only";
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

const APPEARANCE_OPTIONS: readonly {
  readonly value: ThemePreference;
  readonly label: string;
}[] = [
  { value: "dark", label: "Escuro" },
  { value: "light", label: "Claro" },
  { value: "system", label: "Sistema" },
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
  const { theme, preference, setPreference } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { activePsnId, setActivePsnId, useMocks } = useDataSource();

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

  // Monta pódio dos 3 troféus mais raros com base nos detalhes já cacheados no QueryClient
  const rarestTrophies = useMemo<readonly PodiumTrophyItem[]>(() => {
    const cachedTrophyQueries = queryClient.getQueriesData<GetTitleTrophiesResponse>({
      queryKey: ["psn", "trophies", activePsnId.trim()],
    });
    const collected: PodiumTrophyItem[] = [];
    for (const [, data] of cachedTrophyQueries) {
      if (!data?.data?.trophies) continue;
      for (const t of data.data.trophies) {
        if (t.earned) {
          collected.push({
            id: `${data.data.communicationId}-${t.trophyId}`,
            title: t.name,
            gameTitle: data.data.communicationId,
            type: t.type,
            rarityPercent: t.rarity.earnedRatePercent,
          });
        }
      }
    }

    if (collected.length === 0 && useMocks) {
      const devMocks = loadDevMocks();
      for (const g of devMocks?.games ?? []) {
        for (const t of g.trophies) {
          if (t.unlocked) {
            collected.push({
              id: t.id,
              title: t.title,
              gameTitle: g.title,
              type: t.type,
              rarityPercent: t.rarityPercent,
            });
          }
        }
      }
    }

    return collected.sort((a, b) => a.rarityPercent - b.rarityPercent).slice(0, 3);
  }, [activePsnId, queryClient, useMocks]);

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background.primary }]}>
      <LinearGradient
        colors={theme.gradients.ambientTop}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={styles.ambientBg}
        pointerEvents="none"
      />
      <View style={{ paddingTop: insets.top }}>
        <Header title="Perfil & Estatísticas" subtitle="Métricas da conta pública" />
      </View>

      <ScrollView
        contentContainerStyle={{
          padding: theme.spacing[4],
          gap: theme.spacing[4],
          paddingBottom: theme.spacing[8],
        }}
      >
        <GlassCard padding={theme.spacing[3]}>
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
            <GradientButton
              testID="profile-search-button"
              label="Ver"
              onPress={handleSearch}
              loading={isLoading}
            />
          </View>
        </GlassCard>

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
            <Skeleton height={152} borderRadius={theme.radius.lg} />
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
            <ProfileHeader profile={headerModel} large showCrown />

            {/* Cartão "Meu nível" e KPIs em gradiente */}
            <View
              testID="profile-stats-card"
              style={[
                styles.gradientStatsCard,
                {
                  borderRadius: theme.radius.lg,
                  borderColor: theme.colors.border.luminous,
                },
                theme.shadows.card,
              ]}
            >
              <LinearGradient
                colors={theme.gradients.hero}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={{ padding: theme.spacing[4], gap: theme.spacing[3] }}
              >
                <View style={styles.levelBannerRow}>
                  <Text
                    style={{
                      color: theme.colors.brand.accent,
                      fontFamily: theme.typography.fontFamily.bodySemiBold,
                      fontSize: 12,
                      textTransform: "uppercase",
                      letterSpacing: 0.6,
                    }}
                  >
                    Meu nível • Nv. {headerModel.level}
                  </Text>
                  <Text
                    style={{
                      color: theme.colors.text.secondary,
                      fontFamily: theme.typography.fontFamily.bodySemiBold,
                      fontSize: 12,
                    }}
                  >
                    {headerModel.levelProgress}% p/ próximo
                  </Text>
                </View>

                <View style={[styles.kpiGrid, { gap: theme.spacing[2] }]}>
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
                        fontSize: 11,
                      }}
                    >
                      Total de Troféus
                    </Text>
                    <Text
                      style={{
                        color: theme.colors.text.primary,
                        fontFamily: theme.typography.fontFamily.display,
                        fontSize: 24,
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
                      {statsMetrics.platinumGamesCount} platinados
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
                        fontSize: 11,
                      }}
                    >
                      Raridade Média
                    </Text>
                    <Text
                      style={{
                        color: theme.colors.brand.accent,
                        fontFamily: theme.typography.fontFamily.display,
                        fontSize: 24,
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
                        ? `${statsMetrics.raritySampleCount} em cache`
                        : "Abra um jogo"}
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
                        fontSize: 11,
                      }}
                    >
                      Conclusão Média
                    </Text>
                    <Text
                      style={{
                        color: theme.colors.semantic.successText,
                        fontFamily: theme.typography.fontFamily.display,
                        fontSize: 24,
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
                      {statsMetrics.cachedTitlesCount} jogos
                    </Text>
                  </View>
                </View>
              </LinearGradient>
            </View>

            {/* Pódio dos 3 troféus mais raros */}
            <View style={{ gap: theme.spacing[2] }}>
              <SectionHeader
                title="Pódio de raridade"
                subtitle="Os 3 troféus mais raros da sua amostra"
              />
              <Podium items={rarestTrophies} />
            </View>

            {/* Gráfico de Troféus por Tipo */}
            <GlassCard variant="subtle" padding={theme.spacing[4]}>
              <View style={{ gap: theme.spacing[3] }}>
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
            </GlassCard>
          </>
        ) : null}

        {/* Seletor de Aparência (Escuro / Claro / Sistema) */}
        <GlassCard variant="subtle" padding={theme.spacing[4]} testID="profile-appearance-card">
          <View style={{ gap: theme.spacing[3] }}>
            <Text
              style={{
                color: theme.colors.text.primary,
                fontFamily: theme.typography.fontFamily.display,
                fontSize: theme.typography.scale.h3.fontSize,
              }}
            >
              Aparência
            </Text>
            <View style={styles.appearanceRow}>
              {APPEARANCE_OPTIONS.map((opt) => (
                <FilterChip
                  key={opt.value}
                  label={opt.label}
                  selected={preference === opt.value}
                  onPress={() => {
                    void triggerHaptic("light");
                    setPreference(opt.value);
                  }}
                />
              ))}
            </View>
          </View>
        </GlassCard>

        {__DEV__ ? (
          <Button
            label="Abrir Galeria do Design System (/dev/components)"
            variant="secondary"
            onPress={() => router.push("/dev/components")}
            fullWidth
          />
        ) : null}

        {/* Privacidade e Limpeza de Cache Local (SEC-24 / LGPD) */}
        <GlassCard variant="subtle" padding={theme.spacing[4]}>
          <View style={{ gap: theme.spacing[3] }}>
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
        </GlassCard>

        {/* Seção Sobre (aviso obrigatório de não afiliação) */}
        <GlassCard variant="subtle" padding={theme.spacing[4]}>
          <View style={{ gap: theme.spacing[2] }}>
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
        </GlassCard>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  ambientBg: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 220,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  gradientStatsCard: {
    overflow: "hidden",
    borderWidth: 1,
  },
  levelBannerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  kpiGrid: {
    flexDirection: "row",
  },
  kpiCard: {
    flex: 1,
    borderWidth: 1,
    gap: 4,
  },
  appearanceRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  aboutHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
});
