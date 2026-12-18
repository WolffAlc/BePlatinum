import React, { useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { Sparkles } from "lucide-react-native";
import { useTheme } from "@beplatinum/design-tokens";
import {
  AvatarRing,
  BannerCarousel,
  Button,
  EmptyState,
  GlassCard,
  GradientButton,
  InProgressRow,
  OfflineBanner,
  PlatinumUnlockAnimation,
  ProgressRing,
  RarityBadge,
  SectionHeader,
  TrophyIcon,
  type BannerItem,
  type InProgressGameCircle,
} from "@/components";
import {
  mapDomainGameToCard,
  useDataSource,
  usePsnProfileQuery,
  usePsnTitlesQuery,
} from "@/core/api/psn-queries";
import { loadDevMocks } from "@/mocks/dev-only";
import type { UserProfileMock } from "@/mocks/types";

const EMPTY_PROFILE: UserProfileMock = {
  psnId: "Caçador BePlatinum",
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
  const { activePsnId, useMocks } = useDataSource();
  const [showPlatinumDemo, setShowPlatinumDemo] = useState(false);

  const devMocks = useMemo(() => (useMocks ? loadDevMocks() : null), [useMocks]);
  const profileQuery = usePsnProfileQuery(activePsnId);
  const isPrivate = profileQuery.data?.data.privacy === "private";
  const titlesQuery = usePsnTitlesQuery(
    activePsnId,
    25,
    0,
    Boolean(profileQuery.data) && !isPrivate,
  );

  const profile = useMemo<UserProfileMock>(() => {
    const apiProfile = profileQuery.data?.data;
    if (apiProfile && apiProfile.trophySummary) {
      const clean = apiProfile.psnId.replace(/[^A-Za-z0-9]/g, "");
      const t = apiProfile.trophySummary.earnedTrophies;
      return {
        psnId: apiProfile.psnId,
        displayName: apiProfile.isPlus ? "Membro Plus • Perfil público" : "Perfil público PSN",
        level: apiProfile.trophySummary.level,
        levelProgress: apiProfile.trophySummary.progress,
        avatarInitials: (clean.slice(0, 2) || "BP").toUpperCase(),
        avatarAccent: theme.colors.brand.primary,
        trophyTotals: {
          platinum: t.platinum,
          gold: t.gold,
          silver: t.silver,
          bronze: t.bronze,
          total: apiProfile.trophySummary.totalEarned,
        },
        avgRarity: devMocks?.userProfile.avgRarity ?? 0,
        completionRate: devMocks?.userProfile.completionRate ?? 0,
        activeGamesCount: titlesQuery.data?.data.titles.length ?? 0,
      };
    }
    return devMocks?.userProfile ?? EMPTY_PROFILE;
  }, [
    devMocks,
    profileQuery.data,
    theme.colors.brand.primary,
    titlesQuery.data?.data.titles.length,
  ]);

  const inProgressGames = useMemo<readonly InProgressGameCircle[]>(() => {
    const apiTitles = titlesQuery.data?.data.titles;
    if (apiTitles && apiTitles.length > 0) {
      return apiTitles
        .filter((g) => !g.hasPlatinum && g.progressPercent > 0)
        .sort((a, b) => b.progressPercent - a.progressPercent)
        .slice(0, 10)
        .map((g, idx) => {
          const card = mapDomainGameToCard(g, idx);
          return {
            id: card.id,
            title: card.title,
            monogram: card.coverMonogram,
            progressPercent: card.progressPercent,
            accentColor: card.coverAccent,
            platform: card.platform,
          };
        });
    }
    return (devMocks?.games ?? [])
      .filter((g) => !g.hasPlatinum)
      .sort((a, b) => b.progressPercent - a.progressPercent)
      .slice(0, 8)
      .map((g) => ({
        id: g.id,
        title: g.title,
        monogram: g.coverMonogram,
        progressPercent: g.progressPercent,
        accentColor: g.coverAccent,
        platform: g.platform,
      }));
  }, [devMocks, titlesQuery.data?.data.titles]);

  const heroGame = inProgressGames[0] ?? null;
  const recentUnlocks = devMocks?.recentUnlocks ?? [];

  const banners = useMemo<readonly BannerItem[]>(() => {
    const list: BannerItem[] = [
      {
        id: "near-plat",
        badge: "Foco da semana",
        title: heroGame ? `${heroGame.title} em ${heroGame.progressPercent}%` : "Mais perto da platina",
        subtitle: heroGame
          ? "Continue sua caçada para desbloquear a próxima platina."
          : "Busque um PSN ID público para destacar jogos quase completos.",
        ctaLabel: heroGame ? "Abrir troféus" : "Ir para Troféus",
        tone: "cta",
        onPress: () =>
          heroGame
            ? router.push({
                pathname: "/game/[id]",
                params: { id: heroGame.id, psnId: activePsnId, title: heroGame.title },
              })
            : router.push("/(tabs)/trophies"),
      },
      {
        id: "backlog-plan",
        badge: "Organização offline",
        title: "Monte seu Plano da Semana",
        subtitle: "Salve metas, notas e checklists locais sem depender de servidor.",
        ctaLabel: "Abrir Roadmap",
        tone: "hero",
        onPress: () => router.push("/(tabs)/roadmap"),
      },
      {
        id: "platinum-fx",
        badge: "Experiência",
        title: "Simular Platina Conquistada",
        subtitle: "Veja a celebração Reanimated com anéis e partículas em 60 fps.",
        ctaLabel: "Disparar animação",
        tone: "hero",
        onPress: () => setShowPlatinumDemo(true),
      },
    ];
    return list;
  }, [activePsnId, heroGame, router]);

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background.primary }]}>
      <LinearGradient
        colors={theme.gradients.ambientTop}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={styles.ambientHeaderBg}
        pointerEvents="none"
      />

      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + theme.spacing[3],
          paddingHorizontal: theme.spacing[4],
          gap: theme.spacing[5],
          paddingBottom: theme.spacing[8],
        }}
      >
        <OfflineBanner
          visible={Boolean(profileQuery.data?.meta.stale || titlesQuery.data?.meta.stale)}
          message="Dados podem estar desatualizados (exibindo cache salvo)."
        />

        {/* Cabeçalho com AvatarRing */}
        <View style={styles.greetingRow}>
          <AvatarRing
            initials={profile.avatarInitials}
            level={profile.level}
            levelProgress={profile.levelProgress}
            size={62}
            accentColor={profile.avatarAccent}
          />
          <View style={styles.greetingBody}>
            <Text
              style={{
                color: theme.colors.brand.accent,
                fontFamily: theme.typography.fontFamily.bodySemiBold,
                fontSize: 12,
                letterSpacing: 0.6,
                textTransform: "uppercase",
              }}
            >
              BePlatinum • Painel
            </Text>
            <Text
              numberOfLines={1}
              style={{
                color: theme.colors.text.primary,
                fontFamily: theme.typography.fontFamily.display,
                fontSize: theme.typography.scale.h1.fontSize,
              }}
            >
              {profile.psnId}
            </Text>
            <Text
              numberOfLines={1}
              style={{
                color: theme.colors.text.secondary,
                fontFamily: theme.typography.fontFamily.body,
                fontSize: 12,
              }}
            >
              {profile.trophyTotals.platinum} platinas • {profile.trophyTotals.total} troféus
            </Text>
          </View>

          {__DEV__ ? (
            <Button
              label="UI"
              variant="ghost"
              onPress={() => router.push("/dev/components")}
            />
          ) : null}
        </View>

        {/* Card Principal: Continue sua platina */}
        {heroGame ? (
          <GlassCard variant="hero">
            <View style={styles.heroCardRow}>
              <View style={styles.heroInfo}>
                <View style={styles.heroTag}>
                  <Sparkles size={13} color={theme.colors.trophyText.platinum} />
                  <Text
                    style={{
                      color: theme.colors.trophyText.platinum,
                      fontFamily: theme.typography.fontFamily.bodySemiBold,
                      fontSize: 11,
                      letterSpacing: 0.5,
                      textTransform: "uppercase",
                    }}
                  >
                    Continue sua platina
                  </Text>
                </View>

                <Text
                  numberOfLines={2}
                  style={{
                    color: theme.colors.text.primary,
                    fontFamily: theme.typography.fontFamily.display,
                    fontSize: theme.typography.scale.h1.fontSize,
                    lineHeight: 28,
                  }}
                >
                  {heroGame.title}
                </Text>

                <Text
                  style={{
                    color: theme.colors.text.secondary,
                    fontFamily: theme.typography.fontFamily.body,
                    fontSize: 13,
                  }}
                >
                  Plataforma {heroGame.platform} • Próxima meta em destaque
                </Text>

                <View style={{ marginTop: 4 }}>
                  <GradientButton
                    label="Ver troféus restantes"
                    onPress={() =>
                      router.push({
                        pathname: "/game/[id]",
                        params: {
                          id: heroGame.id,
                          psnId: activePsnId,
                          title: heroGame.title,
                        },
                      })
                    }
                  />
                </View>
              </View>

              <ProgressRing
                progress={heroGame.progressPercent}
                size={88}
                strokeWidth={8}
                almostPlatinum={heroGame.progressPercent >= 80}
              />
            </View>
          </GlassCard>
        ) : (
          <EmptyState
            variant="search"
            title="Escolha um perfil para começar"
            description="Busque um PSN ID público na aba Troféus para carregar jogos em andamento e próximas platinas."
            actionLabel="Buscar na aba Troféus"
            onAction={() => router.push("/(tabs)/trophies")}
          />
        )}

        {/* Carrossel de Banners */}
        <BannerCarousel banners={banners} />

        {/* Fileira Em Andamento (estilo stories) */}
        {inProgressGames.length > 0 ? (
          <View style={{ gap: theme.spacing[2] }}>
            <SectionHeader
              title="Em andamento"
              subtitle="Toque em um jogo para abrir a lista"
              actionLabel="Ver todos"
              onAction={() => router.push("/(tabs)/trophies")}
            />
            <InProgressRow
              items={inProgressGames}
              onSelect={(id) => {
                const selected = inProgressGames.find((g) => g.id === id);
                router.push({
                  pathname: "/game/[id]",
                  params: {
                    id,
                    psnId: activePsnId,
                    title: selected?.title ?? id,
                  },
                });
              }}
            />
          </View>
        ) : null}

        {/* Últimas conquistas */}
        <View style={{ gap: theme.spacing[3] }}>
          <SectionHeader title="Últimas conquistas" />

          {recentUnlocks.length === 0 ? (
            <GlassCard variant="subtle">
              <Text
                style={{
                  color: theme.colors.text.secondary,
                  fontFamily: theme.typography.fontFamily.body,
                  fontSize: 13,
                }}
              >
                {activePsnId.trim().length >= 3
                  ? "Abra um jogo na aba Troféus para visualizar troféus conquistados e raridade."
                  : "Consulte um perfil público na aba Troféus para acompanhar conquistas recentes."}
              </Text>
            </GlassCard>
          ) : (
            <View style={{ gap: theme.spacing[2] }}>
              {recentUnlocks.map((item) => (
                <GlassCard key={item.id} variant="subtle" padding={theme.spacing[3]}>
                  <View style={styles.recentRow}>
                    <View
                      style={[
                        styles.recentIconBox,
                        {
                          backgroundColor: theme.colors.trophyChipBg,
                          borderColor: theme.colors.trophy[item.type],
                          borderRadius: theme.radius.sm,
                        },
                      ]}
                    >
                      <TrophyIcon type={item.type} size={24} />
                    </View>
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
                </GlassCard>
              ))}
            </View>
          )}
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
  ambientHeaderBg: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 260,
  },
  greetingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  greetingBody: {
    flex: 1,
    gap: 2,
  },
  heroCardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  heroInfo: {
    flex: 1,
    gap: 6,
  },
  heroTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  recentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  recentIconBox: {
    width: 42,
    height: 42,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  recentBody: {
    flex: 1,
    gap: 2,
  },
});
