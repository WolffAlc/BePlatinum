import React, { useMemo, useState } from "react";
import { FlatList, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTheme, type TrophyType } from "@beplatinum/design-tokens";
import {
  Button,
  EmptyState,
  ErrorState,
  FilterChip,
  GlassCard,
  Header,
  OfflineBanner,
  ProgressRing,
  Skeleton,
  TrophyCard,
} from "@/components";
import { APP_CONFIG } from "@/core/config";
import { ApiClientError } from "@/core/api/client";
import { mapDomainTrophyToCard, usePsnTitleTrophiesQuery } from "@/core/api/psn-queries";
import { triggerHaptic } from "@/core/haptics";
import { backlogStorage } from "@/core/storage/backlog-db";
import { parseGameDetailParams } from "@/features/trophies/route-params";
import type { TrophyMock } from "@/mocks/types";

type TypeFilter = "all" | TrophyType;
type RarityFilter = "all" | "rare" | "veryRare" | "ultraRare";

export function GameDetailScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{
    id?: string | string[];
    psnId?: string | string[];
    serviceName?: string | string[];
    title?: string | string[];
  }>();

  const { valid: validParams, gameId, psnId, serviceName, headerTitle } = useMemo(
    () => parseGameDetailParams(params, APP_CONFIG.defaultPsnId),
    [params],
  );

  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [rarityFilter, setRarityFilter] = useState<RarityFilter>("all");
  const [savedToBacklog, setSavedToBacklog] = useState(false);

  const trophiesQuery = usePsnTitleTrophiesQuery(psnId, gameId, serviceName);

  const trophies = useMemo(() => {
    const raw = trophiesQuery.data?.data.trophies ?? [];
    return raw.map((t) => mapDomainTrophyToCard(t, gameId));
  }, [gameId, trophiesQuery.data]);

  const filteredTrophies = useMemo(() => {
    return trophies.filter((t) => {
      if (typeFilter !== "all" && t.type !== typeFilter) return false;
      if (rarityFilter === "rare" && t.rarityPercent > 35) return false;
      if (rarityFilter === "veryRare" && t.rarityPercent > 15) return false;
      if (rarityFilter === "ultraRare" && t.rarityPercent > 5) return false;
      return true;
    });
  }, [rarityFilter, trophies, typeFilter]);

  if (!validParams) {
    return (
      <View
        style={[
          styles.container,
          { backgroundColor: theme.colors.background.primary, paddingTop: insets.top },
        ]}
      >
        <Header title="Jogo inválido" onBack={() => router.back()} />
        <View style={{ padding: theme.spacing[4] }}>
          <ErrorState
            title="Parâmetros inválidos"
            message="Identificador de jogo ou PSN ID inválido na navegação."
            onRetry={() => router.back()}
          />
        </View>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.colors.background.primary, paddingTop: insets.top },
      ]}
    >
      <Header
        title={headerTitle}
        subtitle={`${psnId} • ${trophiesQuery.data?.data.totalItemCount ?? trophies.length} troféus`}
        onBack={() => router.back()}
        rightSlot={
          trophies.length > 0 ? (
            <Button
              testID="game-detail-add-backlog"
              label={savedToBacklog ? "No Backlog" : "+ Backlog"}
              variant={savedToBacklog ? "ghost" : "secondary"}
              disabled={savedToBacklog}
              onPress={() => {
                void (async () => {
                  const lockedSteps = trophies
                    .filter((t) => !t.unlocked)
                    .slice(0, 8)
                    .map((t) => ({ title: t.title, trophyType: t.type }));
                  await backlogStorage.createItem({
                    titleId: gameId,
                    gameTitle: headerTitle,
                    platform: serviceName === "trophy2" ? "PS5" : "PS4",
                    status: "in_progress",
                    difficulty: 3,
                    estimatedHours: 30,
                    progressPercent:
                      trophies.length > 0
                        ? Math.round(
                            (trophies.filter((t) => t.unlocked).length / trophies.length) * 100,
                          )
                        : 0,
                    steps: lockedSteps,
                  });
                  await triggerHaptic("success");
                  setSavedToBacklog(true);
                })();
              }}
            />
          ) : undefined
        }
      />

      <View
        style={{
          paddingHorizontal: theme.spacing[4],
          paddingTop: theme.spacing[3],
          gap: theme.spacing[2],
        }}
      >
        <OfflineBanner
          testID="game-detail-stale-banner"
          visible={Boolean(trophiesQuery.data?.meta.stale)}
          message="Dados podem estar desatualizados (exibindo cache salvo)."
        />
      </View>

      {trophiesQuery.isLoading ? (
        <View style={{ padding: theme.spacing[4], gap: theme.spacing[3] }}>
          <Skeleton height={84} borderRadius={theme.radius.md} />
          <Skeleton height={84} borderRadius={theme.radius.md} />
          <Skeleton height={84} borderRadius={theme.radius.md} />
        </View>
      ) : trophiesQuery.error ? (
        <View style={{ padding: theme.spacing[4] }}>
          <ErrorState
            testID="game-detail-error-state"
            message={
              trophiesQuery.error instanceof ApiClientError
                ? trophiesQuery.error.message
                : "Erro ao carregar troféus do jogo."
            }
            onRetry={() => void trophiesQuery.refetch()}
          />
        </View>
      ) : (
        <FlatList<TrophyMock>
          data={filteredTrophies}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{
            padding: theme.spacing[4],
            gap: theme.spacing[3],
            paddingBottom: theme.spacing[8],
          }}
          ListHeaderComponent={
            <View style={{ gap: theme.spacing[3], marginBottom: theme.spacing[2] }}>
              {trophies.length > 0 ? (
                <GlassCard variant="hero" padding={theme.spacing[4]}>
                  <View style={styles.heroSummaryRow}>
                    <View style={styles.heroSummaryText}>
                      <Text
                        numberOfLines={2}
                        style={{
                          color: theme.colors.text.primary,
                          fontFamily: theme.typography.fontFamily.display,
                          fontSize: theme.typography.scale.h2.fontSize,
                        }}
                      >
                        {headerTitle}
                      </Text>
                      <Text
                        style={{
                          color: theme.colors.text.secondary,
                          fontFamily: theme.typography.fontFamily.body,
                          fontSize: 13,
                        }}
                      >
                        {trophies.filter((t) => t.unlocked).length} de {trophies.length} troféus
                        conquistados neste recorte
                      </Text>
                    </View>
                    <ProgressRing
                      progress={
                        trophies.length > 0
                          ? Math.round(
                              (trophies.filter((t) => t.unlocked).length / trophies.length) * 100,
                            )
                          : 0
                      }
                      size={74}
                      strokeWidth={6}
                    />
                  </View>
                </GlassCard>
              ) : null}

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: theme.spacing[2] }}
              >
                <FilterChip
                  label="Todos tipos"
                  selected={typeFilter === "all"}
                  onPress={() => setTypeFilter("all")}
                />
                <FilterChip
                  label="Platina"
                  selected={typeFilter === "platinum"}
                  onPress={() => setTypeFilter("platinum")}
                />
                <FilterChip
                  label="Ouro"
                  selected={typeFilter === "gold"}
                  onPress={() => setTypeFilter("gold")}
                />
                <FilterChip
                  label="Prata"
                  selected={typeFilter === "silver"}
                  onPress={() => setTypeFilter("silver")}
                />
                <FilterChip
                  label="Bronze"
                  selected={typeFilter === "bronze"}
                  onPress={() => setTypeFilter("bronze")}
                />
              </ScrollView>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: theme.spacing[2] }}
              >
                <FilterChip
                  label="Qualquer raridade"
                  selected={rarityFilter === "all"}
                  onPress={() => setRarityFilter("all")}
                />
                <FilterChip
                  label="Raro (≤ 35%)"
                  selected={rarityFilter === "rare"}
                  onPress={() => setRarityFilter("rare")}
                />
                <FilterChip
                  label="Muito raro (≤ 15%)"
                  selected={rarityFilter === "veryRare"}
                  onPress={() => setRarityFilter("veryRare")}
                />
                <FilterChip
                  label="Ultra raro (≤ 5%)"
                  selected={rarityFilter === "ultraRare"}
                  onPress={() => setRarityFilter("ultraRare")}
                />
              </ScrollView>
            </View>
          }
          renderItem={({ item }) => <TrophyCard trophy={item} />}
          ListEmptyComponent={
            <EmptyState
              title="Sem troféus nesse filtro"
              description="Limpe os filtros de tipo ou raridade para visualizar todos os troféus."
              actionLabel="Mostrar todos"
              onAction={() => {
                setTypeFilter("all");
                setRarityFilter("all");
              }}
            />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  heroSummaryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  heroSummaryText: {
    flex: 1,
    gap: 4,
  },
});
