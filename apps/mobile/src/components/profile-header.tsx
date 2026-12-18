import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTheme } from "@beplatinum/design-tokens";
import type { UserProfileMock } from "@/mocks/types";
import { ProgressBar } from "./progress-bar";
import { TrophyCount } from "./trophy-icon";

export interface ProfileHeaderProps {
  readonly profile: UserProfileMock;
}

export function ProfileHeader({ profile }: ProfileHeaderProps): React.JSX.Element {
  const { theme } = useTheme();

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.colors.surface.level1,
          borderColor: theme.colors.border.luminous,
          borderRadius: theme.radius.lg,
          padding: theme.spacing[4],
          gap: theme.spacing[4],
        },
        theme.shadows.card,
      ]}
    >
      <View style={[styles.topRow, { gap: theme.spacing[3] }]}>
        {/* Avatar autoral com anel luminoso */}
        <View
          accessible
          accessibilityLabel={`Avatar de ${profile.psnId}`}
          style={[
            styles.avatar,
            {
              backgroundColor: theme.colors.surface.level3,
              borderColor: profile.avatarAccent,
            },
            theme.shadows.glowPrimary,
          ]}
        >
          <Text
            style={{
              color: theme.colors.text.primary,
              fontFamily: theme.typography.fontFamily.display,
              fontSize: 24,
            }}
          >
            {profile.avatarInitials}
          </Text>
        </View>

        <View style={styles.identity}>
          <Text
            numberOfLines={1}
            style={{
              color: theme.colors.text.primary,
              fontFamily: theme.typography.fontFamily.display,
              fontSize: theme.typography.scale.h1.fontSize,
              lineHeight: theme.typography.scale.h1.lineHeight,
            }}
          >
            {profile.psnId}
          </Text>
          <Text
            numberOfLines={1}
            style={{
              color: theme.colors.text.secondary,
              fontFamily: theme.typography.fontFamily.body,
              fontSize: theme.typography.scale.caption.fontSize,
            }}
          >
            {profile.displayName}
          </Text>
          <View style={[styles.levelRow, { marginTop: theme.spacing[2] }]}>
            <View
              style={[
                styles.levelBadge,
                {
                  backgroundColor: theme.colors.brand.primarySoft,
                  borderColor: theme.colors.brand.primary,
                  borderRadius: theme.radius.xs,
                },
              ]}
            >
              <Text
                style={{
                  color: theme.colors.brand.accent,
                  fontFamily: theme.typography.fontFamily.display,
                  fontSize: 13,
                }}
              >
                NV. {profile.level}
              </Text>
            </View>
            <View style={styles.levelBarWrap}>
              <ProgressBar
                progress={profile.levelProgress}
                showLabel={false}
                height={6}
                label={`Progresso de nível ${profile.levelProgress}%`}
              />
            </View>
            <Text
              style={{
                color: theme.colors.text.muted,
                fontFamily: theme.typography.fontFamily.bodySemiBold,
                fontSize: 12,
              }}
            >
              {profile.levelProgress}%
            </Text>
          </View>
        </View>
      </View>

      <View style={[styles.totalsGrid, { gap: theme.spacing[2] }]}>
        <TrophyCount type="platinum" count={profile.trophyTotals.platinum} />
        <TrophyCount type="gold" count={profile.trophyTotals.gold} />
        <TrophyCount type="silver" count={profile.trophyTotals.silver} />
        <TrophyCount type="bronze" count={profile.trophyTotals.bronze} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 999,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  identity: {
    flex: 1,
  },
  levelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  levelBadge: {
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  levelBarWrap: {
    flex: 1,
  },
  totalsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
});
