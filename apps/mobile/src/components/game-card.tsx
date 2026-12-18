import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useTheme } from "@beplatinum/design-tokens";
import type { GameMock } from "@/mocks/types";
import { ProgressBar } from "./progress-bar";
import { TrophyCount } from "./trophy-icon";

export interface GameCardProps {
  readonly game: Pick<
    GameMock,
    | "id"
    | "title"
    | "platform"
    | "coverAccent"
    | "coverSecondary"
    | "coverMonogram"
    | "progressPercent"
    | "earnedTrophies"
    | "totalTrophies"
    | "hasPlatinum"
    | "estimatedHoursLeft"
  >;
  readonly onPress?: (id: string) => void;
  readonly showEstimate?: boolean;
  readonly testID?: string;
}

export const GameCard = React.memo(function GameCard({
  game,
  onPress,
  showEstimate = false,
  testID,
}: GameCardProps): React.JSX.Element {
  const { theme } = useTheme();
  const isAlmostPlatinum = game.progressPercent >= 80 && !game.hasPlatinum;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${game.title}, ${game.platform}, ${game.progressPercent}% concluído, ${game.earnedTrophies} de ${game.totalTrophies} troféus`}
      onPress={() => onPress?.(game.id)}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: theme.colors.surface.level1,
          borderColor: game.hasPlatinum
            ? theme.colors.trophy.platinum
            : isAlmostPlatinum
              ? theme.colors.brand.accent
              : theme.colors.border.subtle,
          borderRadius: theme.radius.lg,
          padding: theme.spacing[4],
          gap: theme.spacing[3],
          opacity: pressed ? 0.9 : 1,
          transform: [{ scale: pressed ? 0.99 : 1 }],
        },
        theme.shadows.card,
      ]}
    >
      {/* Capa autoral estilizada em gradiente (sem arte/marcas Sony) */}
      <LinearGradient
        colors={[theme.colors.surface.level2, theme.colors.surface.level3]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          styles.cover,
          {
            borderRadius: theme.radius.md,
            borderColor: game.hasPlatinum
              ? theme.colors.trophy.platinum
              : game.coverAccent,
          },
        ]}
      >
        <View style={[styles.coverOrb, { backgroundColor: game.coverAccent, opacity: 0.22 }]} />
        <Text
          style={{
            color: theme.colors.text.primary,
            fontFamily: theme.typography.fontFamily.display,
            fontSize: 22,
            letterSpacing: 1,
          }}
        >
          {game.coverMonogram}
        </Text>
      </LinearGradient>

      <View style={styles.content}>
        <View style={styles.topRow}>
          <Text
            numberOfLines={1}
            style={[
              styles.title,
              {
                color: theme.colors.text.primary,
                fontFamily: theme.typography.fontFamily.display,
                fontSize: theme.typography.scale.h3.fontSize,
              },
            ]}
          >
            {game.title}
          </Text>

          <View
            style={[
              styles.platformPill,
              {
                backgroundColor: theme.colors.surface.level3,
                borderColor: theme.colors.border.luminous,
                borderRadius: theme.radius.xs,
              },
            ]}
          >
            <Text
              style={{
                color: theme.colors.text.primary,
                fontFamily: theme.typography.fontFamily.bodySemiBold,
                fontSize: 11,
              }}
            >
              {game.platform}
            </Text>
          </View>
        </View>

        <View style={[styles.metaRow, { gap: theme.spacing[2] }]}>
          <Text
            style={{
              color: theme.colors.text.secondary,
              fontFamily: theme.typography.fontFamily.bodyMedium,
              fontSize: theme.typography.scale.caption.fontSize,
            }}
          >
            {game.earnedTrophies}/{game.totalTrophies} troféus
          </Text>
          {showEstimate && game.estimatedHoursLeft > 0 ? (
            <Text
              style={{
                color: theme.colors.brand.accent,
                fontFamily: theme.typography.fontFamily.bodySemiBold,
                fontSize: theme.typography.scale.caption.fontSize,
              }}
            >
              • ~{game.estimatedHoursLeft}h p/ platina
            </Text>
          ) : null}
          {game.hasPlatinum ? <TrophyCount type="platinum" count={1} compact /> : null}
        </View>

        <ProgressBar
          progress={game.progressPercent}
          variant={isAlmostPlatinum ? "almostPlatinum" : "default"}
          height={7}
        />
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    minHeight: 96,
  },
  cover: {
    width: 68,
    height: 82,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  coverOrb: {
    position: "absolute",
    width: 56,
    height: 56,
    borderRadius: 999,
    top: -12,
    right: -12,
  },
  content: {
    flex: 1,
    gap: 8,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  title: {
    flex: 1,
  },
  platformPill: {
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
  },
});
