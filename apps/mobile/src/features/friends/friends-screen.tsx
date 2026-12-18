import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ArrowLeftRight, ChevronRight, Crown } from "lucide-react-native";
import { PsnIdSchema, type CompareSide } from "@beplatinum/shared";
import { useTheme } from "@beplatinum/design-tokens";
import {
  Button,
  EmptyState,
  ErrorState,
  Header,
  OfflineBanner,
  SearchInput,
  Skeleton,
  TrophyCount,
} from "@/components";
import { mapApiErrorToCopy } from "@/core/api/error-copy";
import { useDataSource, usePsnCompareQuery } from "@/core/api/psn-queries";
import { triggerHaptic } from "@/core/haptics";

interface CompareRowProps {
  readonly label: string;
  readonly mine: string | number;
  readonly theirs: string | number;
  readonly leader: CompareSide;
}

function CompareRow({ label, mine, theirs, leader }: CompareRowProps): React.JSX.Element {
  const { theme } = useTheme();
  return (
    <View
      style={[
        styles.compareRow,
        {
          borderBottomColor: theme.colors.border.subtle,
          paddingVertical: theme.spacing[2],
        },
      ]}
    >
      <Text
        style={[
          styles.compareVal,
          {
            color:
              leader === "primary" ? theme.colors.brand.accent : theme.colors.text.primary,
            fontFamily: theme.typography.fontFamily.display,
          },
        ]}
      >
        {mine}
      </Text>
      <Text
        style={[
          styles.compareLabel,
          {
            color: theme.colors.text.muted,
            fontFamily: theme.typography.fontFamily.bodySemiBold,
          },
        ]}
      >
        {label}
      </Text>
      <Text
        style={[
          styles.compareVal,
          {
            textAlign: "right",
            color:
              leader === "secondary" ? theme.colors.trophy.gold : theme.colors.text.primary,
            fontFamily: theme.typography.fontFamily.display,
          },
        ]}
      >
        {theirs}
      </Text>
    </View>
  );
}

export function FriendsScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { activePsnId } = useDataSource();

  const [primaryInput, setPrimaryInput] = useState<string | null>(null);
  const [secondaryInput, setSecondaryInput] = useState("");
  const [submittedPair, setSubmittedPair] = useState<{
    readonly primary: string;
    readonly secondary: string;
  } | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const effectivePrimaryInput = primaryInput ?? activePsnId;

  const compareQuery = usePsnCompareQuery(
    submittedPair?.primary ?? "",
    submittedPair?.secondary ?? "",
    Boolean(submittedPair),
  );

  const handleCompare = () => {
    const parsedA = PsnIdSchema.safeParse(effectivePrimaryInput);
    if (!parsedA.success) {
      void triggerHaptic("warning");
      setValidationError(`Perfil A: ${parsedA.error.issues[0]?.message ?? "PSN ID inválido."}`);
      return;
    }
    const parsedB = PsnIdSchema.safeParse(secondaryInput);
    if (!parsedB.success) {
      void triggerHaptic("warning");
      setValidationError(`Perfil B: ${parsedB.error.issues[0]?.message ?? "PSN ID inválido."}`);
      return;
    }
    if (parsedA.data.toLowerCase() === parsedB.data.toLowerCase()) {
      void triggerHaptic("warning");
      setValidationError("Informe dois PSN IDs diferentes para comparar.");
      return;
    }

    void triggerHaptic("light");
    setValidationError(null);
    setSubmittedPair({ primary: parsedA.data, secondary: parsedB.data });
  };

  const handleSwap = () => {
    void triggerHaptic("light");
    const nextA = secondaryInput;
    const nextB = effectivePrimaryInput;
    setPrimaryInput(nextA);
    setSecondaryInput(nextB);
    if (submittedPair) {
      setSubmittedPair({
        primary: submittedPair.secondary,
        secondary: submittedPair.primary,
      });
    }
  };

  const compareData = compareQuery.data?.data;
  const errorInfo = useMemo(
    () =>
      compareQuery.error
        ? mapApiErrorToCopy(
            compareQuery.error,
            "Não foi possível comparar os dois perfis no momento.",
          )
        : null,
    [compareQuery.error],
  );

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.colors.background.primary, paddingTop: insets.top },
      ]}
    >
      <Header
        title="Comparar Perfis"
        subtitle="Duelo direto entre dois PSN IDs públicos"
      />

      <ScrollView
        contentContainerStyle={{
          padding: theme.spacing[4],
          gap: theme.spacing[4],
          paddingBottom: theme.spacing[8],
        }}
      >
        <View
          style={[
            styles.formCard,
            {
              backgroundColor: theme.colors.surface.level1,
              borderColor: theme.colors.border.subtle,
              borderRadius: theme.radius.lg,
              padding: theme.spacing[4],
              gap: theme.spacing[3],
            },
          ]}
        >
          <SearchInput
            testID="compare-primary-input"
            value={effectivePrimaryInput}
            onChangeText={(txt) => {
              setPrimaryInput(txt);
              if (validationError) setValidationError(null);
            }}
            placeholder="Perfil A (ex.: player_public_01)"
          />

          <View style={styles.swapRow}>
            <View style={{ flex: 1 }}>
              <SearchInput
                testID="compare-secondary-input"
                value={secondaryInput}
                onChangeText={(txt) => {
                  setSecondaryInput(txt);
                  if (validationError) setValidationError(null);
                }}
                placeholder="Perfil B (ex.: player_public_02)"
                onSubmitEditing={handleCompare}
              />
            </View>
            <Pressable
              testID="compare-swap-button"
              accessibilityRole="button"
              accessibilityLabel="Inverter perfis A e B"
              onPress={handleSwap}
              style={[
                styles.swapButton,
                {
                  backgroundColor: theme.colors.surface.level2,
                  borderColor: theme.colors.border.subtle,
                  borderRadius: theme.radius.md,
                },
              ]}
            >
              <ArrowLeftRight size={18} color={theme.colors.brand.accent} />
            </Pressable>
          </View>

          {validationError ? (
            <Text
              testID="compare-validation-error"
              style={{
                color: theme.colors.semantic.errorText,
                fontFamily: theme.typography.fontFamily.bodyMedium,
                fontSize: 12,
              }}
            >
              {validationError}
            </Text>
          ) : null}

          <Button
            testID="compare-submit-button"
            label="Comparar perfis"
            onPress={handleCompare}
            loading={compareQuery.isLoading}
            fullWidth
          />
        </View>

        <OfflineBanner
          testID="compare-stale-banner"
          visible={Boolean(compareQuery.data?.meta.stale) && !errorInfo?.isOffline}
          message="Dados podem estar desatualizados (exibindo cache salvo)."
        />

        <OfflineBanner
          testID="compare-offline-banner"
          visible={Boolean(errorInfo?.isOffline)}
          message={errorInfo?.message}
        />

        {!submittedPair ? (
          <EmptyState
            testID="compare-empty-state"
            variant="search"
            title="Pronto para comparar"
            description="Informe dois PSN IDs públicos acima para comparar nível, platinas e jogos em comum."
          />
        ) : compareQuery.isLoading ? (
          <View style={{ gap: theme.spacing[3] }} testID="compare-loading">
            <Skeleton height={220} borderRadius={theme.radius.lg} />
            <Skeleton height={92} borderRadius={theme.radius.md} />
            <Skeleton height={92} borderRadius={theme.radius.md} />
          </View>
        ) : errorInfo ? (
          <ErrorState
            testID="compare-error-state"
            variant={
              errorInfo.title === "Perfil privado"
                ? "private"
                : errorInfo.isOffline
                  ? "offline"
                  : "error"
            }
            title={errorInfo.title}
            message={errorInfo.message}
            onRetry={() => void compareQuery.refetch()}
          />
        ) : compareData ? (
          <>
            {/* Placar Lado a Lado */}
            <View
              testID="compare-result-card"
              style={[
                styles.compareCard,
                {
                  backgroundColor: theme.colors.surface.level1,
                  borderColor: theme.colors.border.luminous,
                  borderRadius: theme.radius.lg,
                  padding: theme.spacing[4],
                  gap: theme.spacing[3],
                },
                theme.shadows.card,
              ]}
            >
              <View style={styles.compareHeader}>
                <View style={styles.sideIdentity}>
                  <Text
                    numberOfLines={1}
                    style={{
                      color: theme.colors.brand.accent,
                      fontFamily: theme.typography.fontFamily.display,
                      fontSize: 18,
                    }}
                  >
                    {compareData.primary.psnId}
                  </Text>
                  <TrophyCount
                    type="platinum"
                    count={compareData.primary.trophySummary.earnedTrophies.platinum}
                    compact
                  />
                </View>

                <Text
                  style={{
                    color: theme.colors.text.muted,
                    fontFamily: theme.typography.fontFamily.bodySemiBold,
                    fontSize: 12,
                  }}
                >
                  VS
                </Text>

                <View style={[styles.sideIdentity, { alignItems: "flex-end" }]}>
                  <Text
                    numberOfLines={1}
                    style={{
                      color: theme.colors.trophy.gold,
                      fontFamily: theme.typography.fontFamily.display,
                      fontSize: 18,
                    }}
                  >
                    {compareData.secondary.psnId}
                  </Text>
                  <TrophyCount
                    type="platinum"
                    count={compareData.secondary.trophySummary.earnedTrophies.platinum}
                    compact
                  />
                </View>
              </View>

              <CompareRow
                label="Nível"
                mine={compareData.primary.trophySummary.level}
                theirs={compareData.secondary.trophySummary.level}
                leader={compareData.leaders.level}
              />
              <CompareRow
                label="Platinas"
                mine={compareData.primary.trophySummary.earnedTrophies.platinum}
                theirs={compareData.secondary.trophySummary.earnedTrophies.platinum}
                leader={compareData.leaders.platinum}
              />
              <CompareRow
                label="Total de troféus"
                mine={compareData.primary.trophySummary.totalEarned}
                theirs={compareData.secondary.trophySummary.totalEarned}
                leader={compareData.leaders.totalTrophies}
              />
              <CompareRow
                label="Progresso médio"
                mine={`${compareData.primary.averageProgressPercent}%`}
                theirs={`${compareData.secondary.averageProgressPercent}%`}
                leader={compareData.leaders.averageProgress}
              />

              <View style={styles.leaderBanner}>
                <Crown size={16} color={theme.colors.trophy.gold} />
                <Text
                  style={{
                    color: theme.colors.text.secondary,
                    fontFamily: theme.typography.fontFamily.bodySemiBold,
                    fontSize: 12,
                  }}
                >
                  {compareData.leaders.totalTrophies === "tie"
                    ? "Empate no total de troféus"
                    : compareData.leaders.totalTrophies === "primary"
                      ? `${compareData.primary.psnId} lidera no total de troféus`
                      : `${compareData.secondary.psnId} lidera no total de troféus`}
                </Text>
              </View>
            </View>

            {/* Jogos em Comum (troféus detalhados sob demanda ao tocar) */}
            <View style={{ gap: theme.spacing[2] }}>
              <Text
                style={{
                  color: theme.colors.text.primary,
                  fontFamily: theme.typography.fontFamily.display,
                  fontSize: theme.typography.scale.h2.fontSize,
                }}
              >
                Jogos em comum ({compareData.commonGames.length})
              </Text>

              {compareData.commonGames.length === 0 ? (
                <EmptyState
                  title="Sem jogos em comum na amostra"
                  description="Nenhum título apareceu em comum nas listas recentes consultadas."
                />
              ) : (
                compareData.commonGames.map((game) => (
                  <Pressable
                    key={game.communicationId}
                    testID={`compare-common-game-${game.communicationId}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Abrir troféus de ${game.title}`}
                    onPress={() => {
                      void triggerHaptic("light");
                      router.push({
                        pathname: "/game/[id]",
                        params: {
                          id: game.communicationId,
                          psnId: compareData.primary.psnId,
                          serviceName: game.serviceName,
                          title: game.title,
                        },
                      });
                    }}
                    style={[
                      styles.commonGameCard,
                      {
                        backgroundColor: theme.colors.surface.level1,
                        borderColor: theme.colors.border.subtle,
                        borderRadius: theme.radius.md,
                        padding: theme.spacing[3],
                        gap: theme.spacing[2],
                      },
                    ]}
                  >
                    <View style={styles.commonHeader}>
                      <Text
                        numberOfLines={1}
                        style={{
                          flex: 1,
                          color: theme.colors.text.primary,
                          fontFamily: theme.typography.fontFamily.display,
                          fontSize: 16,
                        }}
                      >
                        {game.title}
                      </Text>
                      <ChevronRight size={18} color={theme.colors.text.muted} />
                    </View>
                    <View style={styles.commonProgressRow}>
                      <Text
                        style={{
                          color:
                            game.leader === "primary"
                              ? theme.colors.brand.accent
                              : theme.colors.text.secondary,
                          fontFamily: theme.typography.fontFamily.bodySemiBold,
                          fontSize: 12,
                        }}
                      >
                        {compareData.primary.psnId}: {game.primaryProgressPercent}% (
                        {game.primaryEarnedCount}/{game.totalTrophies})
                      </Text>
                      <Text
                        style={{
                          color:
                            game.leader === "secondary"
                              ? theme.colors.trophy.gold
                              : theme.colors.text.secondary,
                          fontFamily: theme.typography.fontFamily.bodySemiBold,
                          fontSize: 12,
                        }}
                      >
                        {compareData.secondary.psnId}: {game.secondaryProgressPercent}% (
                        {game.secondaryEarnedCount}/{game.totalTrophies})
                      </Text>
                    </View>
                  </Pressable>
                ))
              )}
            </View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  formCard: {
    borderWidth: 1,
  },
  swapRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  swapButton: {
    width: 48,
    height: 48,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  compareCard: {
    borderWidth: 1,
  },
  compareHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  sideIdentity: {
    flex: 1,
    gap: 6,
  },
  compareRow: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
  },
  compareVal: {
    flex: 1,
    fontSize: 18,
    fontVariant: ["tabular-nums"],
  },
  compareLabel: {
    flex: 1.4,
    textAlign: "center",
    fontSize: 12,
  },
  leaderBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingTop: 4,
  },
  commonGameCard: {
    borderWidth: 1,
    minHeight: 68,
  },
  commonHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  commonProgressRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
  },
});
