import React, { useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Sparkles } from "lucide-react-native";
import { useTheme } from "@beplatinum/design-tokens";
import {
  Button,
  EmptyState,
  GameCard,
  Header,
  OfflineBanner,
  PlatinumUnlockAnimation,
  ProfileHeader,
  RarityBadge,
  TrophyIcon,
} from "@/components";
import { loadDevMocks } from "@/mocks/dev-only";
import type { UserProfileMock } from "@/mocks/types";

const EMPTY_PROFILE: UserProfileMock = {
  psnId: "Sem perfil selecionado",
  displayName: "Busque um PSN ID na aba Troféus",
  level: 1,
  levelProgress: 0,
  avatarInitials: "BP",
  avatarAccent: "#2E6BFF",
  trophyTotals: { platinum: 0, gold: 0, silver: 0, bronze: 0, total: 0 },
  avgRarity: 0,
  completionRate: 0,
  activeGamesCount: 0,
};

export function HomeScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [showPlatinumDemo, setShowPlatinumDemo] = useState(false);

  const devMocks = useMemo(() => loadDevMocks(), []);
  const profile = devMocks?.userProfile ?? EMPTY_PROFILE;
  const recentUnlocks = devMocks?.recentUnlocks ?? [];

  const almostPlatinumGames = useMemo(
    () =>
      (devMocks?.games ?? [])
        .filter((g) => !g.hasPlatinum && g.progressPercent >= 80)
        .sort((a, b) => b.progressPercent - a.progressPercent),
    [devMocks],
  );

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.colors.background.primary, paddingTop: insets.top },
      ]}
    >
      <Header
        title="BePlatinum"
        subtitle="Painel do caçador de troféus"
        rightSlot={
          __DEV__ ? (
            <Button
              label="Componentes"
              variant="ghost"
              onPress={() => router.push("/dev/components")}
            />
          ) : undefined
        }
      />

      <ScrollView
        contentContainerStyle={{
          padding: theme.spacing[4],
          gap: theme.spacing[5],
          paddingBottom: theme.spacing[8],
        }}
      >
        <OfflineBanner visible={false} />

        <ProfileHeader profile={profile} />

        {/* Ação de demonstração da animação de platina */}
        <View
          style={[
            styles.highlightBox,
            {
              backgroundColor: theme.colors.surface.level1,
              borderColor: theme.colors.border.luminous,
              borderRadius: theme.radius.lg,
              padding: theme.spacing[4],
              gap: theme.spacing[3],
            },
          ]}
        >
          <View style={styles.highlightRow}>
            <Sparkles size={20} color={theme.colors.brand.accent} />
            <View style={styles.highlightText}>
              <Text
                style={{
                  color: theme.colors.text.primary,
                  fontFamily: theme.typography.fontFamily.display,
                  fontSize: theme.typography.scale.h3.fontSize,
                }}
              >
                Simular conquista de Platina
              </Text>
              <Text
                style={{
                  color: theme.colors.text.secondary,
                  fontFamily: theme.typography.fontFamily.body,
                  fontSize: theme.typography.scale.caption.fontSize,
                }}
              >
                Visualize a animação celebratória em Reanimated
              </Text>
            </View>
          </View>
          <Button
            label="Testar animação de Platina"
            variant="secondary"
            onPress={() => setShowPlatinumDemo(true)}
            fullWidth
          />
        </View>

        {/* Mais perto da platina */}
        <View style={{ gap: theme.spacing[3] }}>
          <View style={styles.sectionHeader}>
            <Text
              style={{
                color: theme.colors.text.primary,
                fontFamily: theme.typography.fontFamily.display,
                fontSize: theme.typography.scale.h2.fontSize,
              }}
            >
              Mais perto da platina
            </Text>
            <Button
              label="Ver todos"
              variant="ghost"
              onPress={() => router.push("/(tabs)/trophies")}
            />
          </View>

          <View style={{ gap: theme.spacing[3] }}>
            {almostPlatinumGames.length === 0 ? (
              <EmptyState
                title="Nenhum resumo carregado"
                description="Use a aba Troféus para buscar um PSN ID público e acompanhar seus jogos."
                actionLabel="Ir para Troféus"
                onAction={() => router.push("/(tabs)/trophies")}
              />
            ) : (
              almostPlatinumGames.map((game) => (
                <GameCard
                  key={game.id}
                  game={game}
                  showEstimate
                  onPress={(id) => router.push(`/game/${id}`)}
                />
              ))
            )}
          </View>
        </View>

        {/* Últimas conquistas */}
        <View style={{ gap: theme.spacing[3] }}>
          <Text
            style={{
              color: theme.colors.text.primary,
              fontFamily: theme.typography.fontFamily.display,
              fontSize: theme.typography.scale.h2.fontSize,
            }}
          >
            Últimas conquistas
          </Text>

          <View style={{ gap: theme.spacing[2] }}>
            {recentUnlocks.length === 0 ? (
              <EmptyState
                title="Sem conquistas recentes locais"
                description="Consulte um perfil público na aba Troféus para visualizar conquistas reais."
              />
            ) : (
              recentUnlocks.map((item) => (
              <View
                key={item.id}
                style={[
                  styles.recentRow,
                  {
                    backgroundColor: theme.colors.surface.level1,
                    borderColor: theme.colors.border.subtle,
                    borderRadius: theme.radius.md,
                    padding: theme.spacing[3],
                    gap: theme.spacing[3],
                  },
                ]}
              >
                <TrophyIcon type={item.type} size={28} />
                <View style={styles.recentBody}>
                  <Text
                    numberOfLines={1}
                    style={{
                      color: theme.colors.text.primary,
                      fontFamily: theme.typography.fontFamily.display,
                      fontSize: theme.typography.scale.h3.fontSize,
                    }}
                  >
                    {item.trophyTitle}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{
                      color: theme.colors.text.secondary,
                      fontFamily: theme.typography.fontFamily.body,
                      fontSize: theme.typography.scale.caption.fontSize,
                    }}
                  >
                    {item.gameTitle} • {item.unlockedAt}
                  </Text>
                </View>
                <RarityBadge tier={item.rarityTier} percent={item.rarityPercent} />
              </View>
            ))
            )}
          </View>
        </View>
      </ScrollView>

      <PlatinumUnlockAnimation
        visible={showPlatinumDemo}
        trophyTitle="Guardião da Órbita"
        gameTitle="Horizonte Sideral"
        onClose={() => setShowPlatinumDemo(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  highlightBox: {
    borderWidth: 1,
  },
  highlightRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  highlightText: {
    flex: 1,
    gap: 2,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  recentRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
  },
  recentBody: {
    flex: 1,
    gap: 2,
  },
});
