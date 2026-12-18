import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Crown } from "lucide-react-native";
import type { CompareParticipant, CompareSide } from "@beplatinum/shared";
import { useTheme } from "@beplatinum/design-tokens";
import { AvatarRing } from "./avatar-ring";
import { GlassCard } from "./glass-card";
import { TrophyCount } from "./trophy-icon";

export interface VersusCardProps {
  readonly primary: CompareParticipant;
  readonly secondary: CompareParticipant;
  readonly leaders: {
    readonly level: CompareSide;
    readonly platinum: CompareSide;
    readonly totalTrophies: CompareSide;
    readonly averageProgress: CompareSide;
  };
  readonly testID?: string;
}

interface VersusMetricBarProps {
  readonly label: string;
  readonly leftValue: number;
  readonly rightValue: number;
  readonly leftText: string;
  readonly rightText: string;
  readonly leader: CompareSide;
}

function VersusMetricBar({
  label,
  leftValue,
  rightValue,
  leftText,
  rightText,
  leader,
}: VersusMetricBarProps): React.JSX.Element {
  const { theme } = useTheme();
  const sum = Math.max(1, leftValue + rightValue);
  const leftShare = Math.max(12, Math.min(88, (leftValue / sum) * 100));

  return (
    <View style={{ gap: 6 }}>
      <View style={styles.barTopRow}>
        <Text
          style={{
            flex: 1,
            color:
              leader === "primary" ? theme.colors.brand.accent : theme.colors.text.primary,
            fontFamily: theme.typography.fontFamily.display,
            fontSize: 16,
          }}
        >
          {leftText}
        </Text>
        <Text
          style={{
            color: theme.colors.text.muted,
            fontFamily: theme.typography.fontFamily.bodySemiBold,
            fontSize: 12,
          }}
        >
          {label}
        </Text>
        <Text
          style={{
            flex: 1,
            textAlign: "right",
            color:
              leader === "secondary" ? theme.colors.trophyText.gold : theme.colors.text.primary,
            fontFamily: theme.typography.fontFamily.display,
            fontSize: 16,
          }}
        >
          {rightText}
        </Text>
      </View>

      <View
        style={[
          styles.dualTrack,
          {
            backgroundColor: theme.colors.surface.level3,
            borderRadius: theme.radius.full,
          },
        ]}
      >
        <View
          style={[
            styles.dualFillLeft,
            {
              width: `${leftShare}%`,
              backgroundColor: theme.colors.brand.primary,
            },
          ]}
        />
        <View
          style={[
            styles.dualFillRight,
            {
              width: `${100 - leftShare}%`,
              backgroundColor: theme.colors.brand.secondary,
            },
          ]}
        />
      </View>
    </View>
  );
}

function initialsOf(psnId: string): string {
  const clean = psnId.replace(/[^A-Za-z0-9]/g, "");
  return (clean.slice(0, 2) || "BP").toUpperCase();
}

export function VersusCard({
  primary,
  secondary,
  leaders,
  testID,
}: VersusCardProps): React.JSX.Element {
  const { theme } = useTheme();

  return (
    <GlassCard variant="hero" testID={testID}>
      <View style={{ gap: theme.spacing[4] }}>
        <View style={styles.fightersRow}>
          <View style={styles.fighterCol}>
            <AvatarRing
              initials={initialsOf(primary.psnId)}
              level={primary.trophySummary.level}
              levelProgress={primary.trophySummary.progress}
              size={64}
              accentColor={theme.colors.brand.primary}
            />
            <Text
              numberOfLines={1}
              style={{
                color: theme.colors.brand.accent,
                fontFamily: theme.typography.fontFamily.display,
                fontSize: 16,
              }}
            >
              {primary.psnId}
            </Text>
            <TrophyCount
              type="platinum"
              count={primary.trophySummary.earnedTrophies.platinum}
              compact
            />
          </View>

          <LinearGradient
            colors={theme.gradients.cta}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.vsBadge}
          >
            <Text
              style={{
                color: theme.colors.text.onPrimary,
                fontFamily: theme.typography.fontFamily.display,
                fontSize: 16,
              }}
            >
              VS
            </Text>
          </LinearGradient>

          <View style={styles.fighterCol}>
            <AvatarRing
              initials={initialsOf(secondary.psnId)}
              level={secondary.trophySummary.level}
              levelProgress={secondary.trophySummary.progress}
              size={64}
              accentColor={theme.colors.brand.secondary}
            />
            <Text
              numberOfLines={1}
              style={{
                color: theme.colors.trophyText.gold,
                fontFamily: theme.typography.fontFamily.display,
                fontSize: 16,
              }}
            >
              {secondary.psnId}
            </Text>
            <TrophyCount
              type="platinum"
              count={secondary.trophySummary.earnedTrophies.platinum}
              compact
            />
          </View>
        </View>

        <View style={{ gap: theme.spacing[3] }}>
          <VersusMetricBar
            label="Nível"
            leftValue={primary.trophySummary.level}
            rightValue={secondary.trophySummary.level}
            leftText={String(primary.trophySummary.level)}
            rightText={String(secondary.trophySummary.level)}
            leader={leaders.level}
          />
          <VersusMetricBar
            label="Platinas"
            leftValue={primary.trophySummary.earnedTrophies.platinum}
            rightValue={secondary.trophySummary.earnedTrophies.platinum}
            leftText={String(primary.trophySummary.earnedTrophies.platinum)}
            rightText={String(secondary.trophySummary.earnedTrophies.platinum)}
            leader={leaders.platinum}
          />
          <VersusMetricBar
            label="Total de troféus"
            leftValue={primary.trophySummary.totalEarned}
            rightValue={secondary.trophySummary.totalEarned}
            leftText={String(primary.trophySummary.totalEarned)}
            rightText={String(secondary.trophySummary.totalEarned)}
            leader={leaders.totalTrophies}
          />
          <VersusMetricBar
            label="Progresso médio"
            leftValue={primary.averageProgressPercent}
            rightValue={secondary.averageProgressPercent}
            leftText={`${primary.averageProgressPercent}%`}
            rightText={`${secondary.averageProgressPercent}%`}
            leader={leaders.averageProgress}
          />
        </View>

        <View style={styles.leaderBanner}>
          <Crown size={16} color={theme.colors.trophyText.gold} />
          <Text
            style={{
              color: theme.colors.text.secondary,
              fontFamily: theme.typography.fontFamily.bodySemiBold,
              fontSize: 12,
            }}
          >
            {leaders.totalTrophies === "tie"
              ? "Empate no total de troféus"
              : leaders.totalTrophies === "primary"
                ? `${primary.psnId} lidera no total de troféus`
                : `${secondary.psnId} lidera no total de troféus`}
          </Text>
        </View>
      </View>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  fightersRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  fighterCol: {
    flex: 1,
    alignItems: "center",
    gap: 6,
  },
  vsBadge: {
    width: 44,
    height: 44,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  barTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  dualTrack: {
    height: 8,
    flexDirection: "row",
    overflow: "hidden",
    gap: 2,
  },
  dualFillLeft: {
    height: "100%",
  },
  dualFillRight: {
    height: "100%",
  },
  leaderBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
});
