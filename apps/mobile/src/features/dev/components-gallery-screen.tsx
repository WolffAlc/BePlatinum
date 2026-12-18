import React, { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Sparkles } from "lucide-react-native";
import { useTheme } from "@beplatinum/design-tokens";
import {
  AvatarRing,
  Button,
  EmptyState,
  ErrorState,
  FilterChip,
  GameCard,
  GameCardSkeleton,
  GlassCard,
  GradientButton,
  Header,
  OfflineBanner,
  PlatinumUnlockAnimation,
  ProfileHeader,
  ProgressBar,
  ProgressRing,
  RarityBadge,
  SearchInput,
  Skeleton,
  TrophyCard,
  TrophyCount,
  TrophyIcon,
} from "@/components";
import { MOCK_GAMES, MOCK_USER_PROFILE } from "@/mocks/data";

function Section({
  title,
  children,
}: {
  readonly title: string;
  readonly children: React.ReactNode;
}): React.JSX.Element {
  const { theme } = useTheme();
  return (
    <View style={{ gap: theme.spacing[3] }}>
      <Text
        style={{
          color: theme.colors.brand.accent,
          fontFamily: theme.typography.fontFamily.display,
          fontSize: theme.typography.scale.h2.fontSize,
        }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

export function ComponentsGalleryScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const [search, setSearch] = useState("");
  const [chipSelected, setChipSelected] = useState(true);
  const [showPlatinum, setShowPlatinum] = useState(false);

  const sampleGame = MOCK_GAMES[0]!;
  const unlockedTrophy = sampleGame.trophies[2]!;
  const lockedTrophy = sampleGame.trophies[1]!;
  const hiddenTrophy = sampleGame.trophies[3]!;

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.colors.background.primary, paddingTop: insets.top },
      ]}
    >
      <Header
        title="Galeria Design System"
        subtitle="/dev/components • Todos os estados"
        onBack={() => router.back()}
      />

      <ScrollView
        contentContainerStyle={{
          padding: theme.spacing[4],
          gap: theme.spacing[6],
          paddingBottom: theme.spacing[12],
        }}
      >
        <Section title="Buttons">
          <View style={{ gap: theme.spacing[2] }}>
            <Button
              label="Primário"
              leftIcon={<Sparkles size={16} color={theme.colors.text.onPrimary} />}
              onPress={() => {}}
            />
            <Button label="Secundário" variant="secondary" onPress={() => {}} />
            <Button label="Fantasma" variant="ghost" onPress={() => {}} />
            <Button label="Carregando" loading onPress={() => {}} />
            <Button label="Desabilitado" disabled onPress={() => {}} />
          </View>
        </Section>

        <Section title="TrophyIcon & TrophyCount">
          <View style={styles.rowWrap}>
            <TrophyIcon type="platinum" size={28} />
            <TrophyIcon type="gold" size={28} />
            <TrophyIcon type="silver" size={28} />
            <TrophyIcon type="bronze" size={28} />
            <TrophyIcon type="platinum" size={28} locked />
          </View>
          <View style={styles.rowWrap}>
            <TrophyCount type="platinum" count={48} />
            <TrophyCount type="gold" count={214} />
            <TrophyCount type="silver" count={645} />
            <TrophyCount type="bronze" count={1928} />
          </View>
        </Section>

        <Section title="RarityBadge">
          <View style={styles.rowWrap}>
            <RarityBadge tier="common" percent={68.2} />
            <RarityBadge tier="uncommon" percent={34.5} />
            <RarityBadge tier="rare" percent={14.5} />
            <RarityBadge tier="veryRare" percent={6.8} />
            <RarityBadge tier="ultraRare" percent={1.2} />
          </View>
        </Section>

        <Section title="ProgressBar">
          <View style={{ gap: theme.spacing[3] }}>
            <ProgressBar progress={44} />
            <ProgressBar progress={92} variant="almostPlatinum" />
            <ProgressBar progress={100} />
          </View>
        </Section>

        <Section title="SearchInput & FilterChip">
          <SearchInput value={search} onChangeText={setSearch} />
          <View style={styles.rowWrap}>
            <FilterChip
              label="Ativo"
              selected={chipSelected}
              count={12}
              onPress={() => setChipSelected((v) => !v)}
            />
            <FilterChip
              label="Inativo"
              selected={false}
              onPress={() => setChipSelected((v) => !v)}
            />
          </View>
        </Section>

        <Section title="ProfileHeader & GameCard">
          <ProfileHeader profile={MOCK_USER_PROFILE} />
          <GameCard game={sampleGame} showEstimate />
        </Section>

        <Section title="TrophyCard (Conquistado, Bloqueado, Oculto)">
          <View style={{ gap: theme.spacing[2] }}>
            <TrophyCard trophy={unlockedTrophy} />
            <TrophyCard trophy={lockedTrophy} />
            <TrophyCard trophy={hiddenTrophy} />
          </View>
        </Section>

        <Section title="Skeleton">
          <Skeleton width="60%" height={20} />
          <GameCardSkeleton />
        </Section>

        <Section title="Estados Globais">
          <OfflineBanner />
          <EmptyState
            title="Lista vazia"
            description="Nenhum troféu corresponde ao filtro selecionado."
            actionLabel="Redefinir"
            onAction={() => {}}
          />
          <ErrorState
            message="Tempo limite ao consultar o perfil público. Tente novamente."
            onRetry={() => {}}
          />
        </Section>

        <Section title="Vidro, Gradiente & Anéis (2.4b)">
          <GlassCard variant="hero" contentStyle={{ gap: theme.spacing[3] }}>
            <View style={styles.rowWrap}>
              <AvatarRing initials="BP" level={342} levelProgress={72} size={64} showCrown />
              <ProgressRing progress={88} size={64} strokeWidth={6} almostPlatinum />
              <ProgressRing progress={100} size={64} strokeWidth={6} />
            </View>
            <GradientButton label="Ação Principal em Gradiente" onPress={() => {}} fullWidth />
            <GradientButton
              label="Variante Platina"
              variant="platinum"
              onPress={() => {}}
              fullWidth
            />
          </GlassCard>
        </Section>

        <Section title="PlatinumUnlockAnimation">
          <Button
            label="Disparar animação de Platina"
            onPress={() => setShowPlatinum(true)}
            fullWidth
          />
        </Section>
      </ScrollView>

      <PlatinumUnlockAnimation
        visible={showPlatinum}
        trophyTitle="Guardião da Órbita"
        gameTitle="Horizonte Sideral"
        onClose={() => setShowPlatinum(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  rowWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
  },
});
