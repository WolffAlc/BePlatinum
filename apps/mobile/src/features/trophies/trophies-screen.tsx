import React, { useMemo, useState } from "react";
import { FlatList, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { PsnIdSchema } from "@beplatinum/shared";
import { useTheme } from "@beplatinum/design-tokens";
import {
  Button,
  EmptyState,
  ErrorState,
  FilterChip,
  GameCard,
  GameCardSkeleton,
  Header,
  OfflineBanner,
  SearchInput,
} from "@/components";
import { APP_CONFIG } from "@/core/config";
import { ApiClientError } from "@/core/api/client";
import {
  mapDomainGameToCard,
  useDataSource,
  usePsnProfileQuery,
  usePsnTitlesQuery,
} from "@/core/api/psn-queries";
import type { PlatformType } from "@/mocks/types";

type ProgressFilter = "all" | "inProgress" | "almost" | "platinum";

function getErrorCopy(err: unknown): { title: string; message: string; isOffline: boolean } {
  if (err instanceof ApiClientError) {
    switch (err.code) {
      case "PSN_PROFILE_PRIVATE":
        return {
          title: "Perfil privado",
          message: "Este perfil restringe a visualização de troféus na PlayStation Network.",
          isOffline: false,
        };
      case "PSN_PROFILE_NOT_FOUND":
        return {
          title: "Perfil não encontrado",
          message: "Verifique se o PSN ID foi digitado corretamente.",
          isOffline: false,
        };
      case "PSN_RATE_LIMITED":
        return {
          title: "Limite de consultas atingido",
          message: err.retryAfterSeconds
            ? `A PSN pediu pausa temporária. Tente novamente em ${err.retryAfterSeconds}s.`
            : "Muitas consultas no momento. Aguarde alguns instantes.",
          isOffline: false,
        };
      case "OFFLINE":
      case "TIMEOUT":
        return {
          title: "API indisponível ou offline",
          message: err.message,
          isOffline: true,
        };
      default:
        return {
          title: "Erro ao consultar troféus",
          message: err.message,
          isOffline: false,
        };
    }
  }
  return {
    title: "Erro inesperado",
    message: "Não foi possível carregar os jogos deste perfil.",
    isOffline: false,
  };
}

export function TrophiesScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { useMocks, setUseMocks } = useDataSource();

  const [psnInput, setPsnInput] = useState(APP_CONFIG.defaultPsnId);
  const [activePsnId, setActivePsnId] = useState(APP_CONFIG.defaultPsnId);
  const [psnInputError, setPsnInputError] = useState<string | null>(null);

  const [gameQuery, setGameQuery] = useState("");
  const [platform, setPlatform] = useState<"ALL" | PlatformType>("ALL");
  const [progressFilter, setProgressFilter] = useState<ProgressFilter>("all");

  const profileQuery = usePsnProfileQuery(activePsnId);
  const isPrivateProfile = profileQuery.data?.data.privacy === "private";
  // RT-09: só dispara /titles após /profiles/:psnId concluir sem erro e não for privado
  const titlesQuery = usePsnTitlesQuery(
    activePsnId,
    25,
    0,
    Boolean(profileQuery.data) && !isPrivateProfile,
  );

  const handleSearchPsnId = () => {
    const parsed = PsnIdSchema.safeParse(psnInput);
    if (!parsed.success) {
      setPsnInputError(parsed.error.issues[0]?.message ?? "PSN ID inválido.");
      return;
    }
    setPsnInputError(null);
    setActivePsnId(parsed.data);
  };

  const mappedGames = useMemo(() => {
    const list = titlesQuery.data?.data.titles ?? [];
    return list.map((g, idx) => mapDomainGameToCard(g, idx));
  }, [titlesQuery.data]);

  const filteredGames = useMemo(() => {
    const normalized = gameQuery.trim().toLowerCase();
    return mappedGames.filter((game) => {
      if (normalized && !game.title.toLowerCase().includes(normalized)) {
        return false;
      }
      if (platform !== "ALL" && game.platform !== platform) {
        return false;
      }
      if (progressFilter === "platinum" && !game.hasPlatinum) return false;
      if (progressFilter === "almost" && (game.hasPlatinum || game.progressPercent < 80)) {
        return false;
      }
      if (progressFilter === "inProgress" && game.hasPlatinum) return false;
      return true;
    });
  }, [gameQuery, mappedGames, platform, progressFilter]);

  const isStale = Boolean(profileQuery.data?.meta.stale || titlesQuery.data?.meta.stale);
  const activeError = titlesQuery.error ?? profileQuery.error;
  const errorInfo = activeError ? getErrorCopy(activeError) : null;
  const isLoading = profileQuery.isLoading || titlesQuery.isLoading;

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.colors.background.primary, paddingTop: insets.top },
      ]}
    >
      <Header
        title="Troféus"
        subtitle={
          activePsnId.trim().length < 3
            ? "Digite um PSN ID público para consultar"
            : profileQuery.data
              ? `${profileQuery.data.data.psnId} • ${filteredGames.length} jogo(s)`
              : `Consultando ${activePsnId}`
        }
        rightSlot={
          APP_CONFIG.isDev ? (
            <FilterChip
              testID="trophies-datasource-toggle"
              label={useMocks ? "Mocks" : "API"}
              selected={!useMocks}
              onPress={() => setUseMocks(!useMocks)}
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
        <View style={styles.psnSearchRow}>
          <View style={{ flex: 1 }}>
            <SearchInput
              testID="trophies-psn-input"
              value={psnInput}
              onChangeText={(txt) => {
                setPsnInput(txt);
                if (psnInputError) setPsnInputError(null);
              }}
              placeholder="Buscar PSN ID público..."
              accessibilityLabel="PSN ID para consulta"
            />
          </View>
          <Button testID="trophies-psn-search-button" label="Buscar" onPress={handleSearchPsnId} />
        </View>

        {psnInputError ? (
          <Text
            testID="trophies-psn-input-error"
            style={{
              color: theme.colors.semantic.errorText,
              fontFamily: theme.typography.fontFamily.bodyMedium,
              fontSize: 12,
            }}
          >
            {psnInputError}
          </Text>
        ) : null}

        <OfflineBanner
          testID="trophies-stale-banner"
          visible={isStale}
          message="Dados podem estar desatualizados (exibindo cache salvo)."
        />

        <OfflineBanner
          testID="trophies-offline-banner"
          visible={Boolean(errorInfo?.isOffline)}
          message={
            APP_CONFIG.isDev
              ? "Sem conexão com a API /v1. Você pode tentar novamente ou alternar para Mocks."
              : "Sem conexão com a API /v1. Verifique sua internet e tente novamente."
          }
        />

        <SearchInput
          testID="trophies-game-filter-input"
          value={gameQuery}
          onChangeText={setGameQuery}
          placeholder="Filtrar jogos carregados..."
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: theme.spacing[2] }}
        >
          <FilterChip
            label="Todas"
            selected={platform === "ALL"}
            onPress={() => setPlatform("ALL")}
          />
          <FilterChip
            label="PS5"
            selected={platform === "PS5"}
            onPress={() => setPlatform("PS5")}
          />
          <FilterChip
            label="PS4"
            selected={platform === "PS4"}
            onPress={() => setPlatform("PS4")}
          />
          <FilterChip
            label="PS3"
            selected={platform === "PS3"}
            onPress={() => setPlatform("PS3")}
          />
          <FilterChip
            label="PS Vita"
            selected={platform === "PSVITA"}
            onPress={() => setPlatform("PSVITA")}
          />
          <FilterChip
            label="Todos status"
            selected={progressFilter === "all"}
            onPress={() => setProgressFilter("all")}
          />
          <FilterChip
            label="Quase platina"
            selected={progressFilter === "almost"}
            onPress={() => setProgressFilter("almost")}
          />
          <FilterChip
            label="Platinados"
            selected={progressFilter === "platinum"}
            onPress={() => setProgressFilter("platinum")}
          />
          <FilterChip
            label="Em andamento"
            selected={progressFilter === "inProgress"}
            onPress={() => setProgressFilter("inProgress")}
          />
        </ScrollView>
      </View>

      {activePsnId.trim().length < 3 ? (
        <View style={{ padding: theme.spacing[4] }}>
          <EmptyState
            title="Busque um perfil PlayStation"
            description="Informe um PSN ID público no campo acima para listar jogos e progresso de troféus."
          />
        </View>
      ) : isLoading ? (
        <View style={{ padding: theme.spacing[4], gap: theme.spacing[3] }}>
          <GameCardSkeleton />
          <GameCardSkeleton />
          <GameCardSkeleton />
        </View>
      ) : isPrivateProfile ? (
        <View style={{ padding: theme.spacing[4] }}>
          <EmptyState
            testID="trophies-private-state"
            title="Perfil privado"
            description="Este perfil restringe a visualização de jogos e troféus na PlayStation Network."
          />
        </View>
      ) : errorInfo ? (
        <View style={{ padding: theme.spacing[4], gap: theme.spacing[3] }}>
          <ErrorState
            testID="trophies-error-state"
            title={errorInfo.title}
            message={errorInfo.message}
            onRetry={() => {
              if (profileQuery.error || !profileQuery.data) {
                void profileQuery.refetch();
                return;
              }
              void titlesQuery.refetch();
            }}
          />
          {APP_CONFIG.isDev && !useMocks ? (
            <Button
              label="Usar dados mockados (USE_MOCKS)"
              variant="secondary"
              onPress={() => setUseMocks(true)}
              fullWidth
            />
          ) : null}
        </View>
      ) : (
        <FlatList
          data={filteredGames}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{
            padding: theme.spacing[4],
            gap: theme.spacing[3],
            paddingBottom: theme.spacing[8],
          }}
          renderItem={({ item }) => (
            <GameCard
              testID={`trophies-game-card-${item.id}`}
              game={item}
              onPress={(id) =>
                router.push({
                  pathname: "/game/[id]",
                  params: {
                    id,
                    psnId: activePsnId,
                    serviceName: item.serviceName,
                    title: item.title,
                  },
                })
              }
            />
          )}
          ListEmptyComponent={
            <EmptyState
              title="Nenhum jogo encontrado"
              description="Este perfil não possui jogos públicos nesse filtro."
              actionLabel="Limpar filtros"
              onAction={() => {
                setGameQuery("");
                setPlatform("ALL");
                setProgressFilter("all");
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
  psnSearchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
});
