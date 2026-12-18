import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTheme } from "@beplatinum/design-tokens";
import type { UserProfileMock } from "@/mocks/types";
import { AvatarRing } from "./avatar-ring";
import { GlassCard } from "./glass-card";
import { ProgressBar } from "./progress-bar";
import { TrophyCount } from "./trophy-icon";

export interface ProfileHeaderProps {
  readonly profile: UserProfileMock;
  readonly large?: boolean;
  readonly showCrown?: boolean;
}

export function ProfileHeader({
  profile,
  large = false,
  showCrown = false,
}: ProfileHeaderProps): React.JSX.Element {
  const { theme } = useTheme();

  return (
    <GlassCard variant="hero" padding={theme.spacing[4]}>
      <View style={{ gap: theme.spacing[4] }}>
        <View style={[styles.topRow, { gap: theme.spacing[3] }]}>
          <AvatarRing
            initials={profile.avatarInitials}
            level={profile.level}
            levelProgress={profile.levelProgress}
            size={large ? 86 : 68}
            accentColor={profile.avatarAccent}
            showCrown={showCrown}
            accessibilityLabel={`Avatar de ${profile.psnId}`}
          />

          <View style={styles.identity}>
            <Text
              numberOfLines={1}
              style={{
                color: theme.colors.text.primary,
                fontFamily: theme.typography.fontFamily.display,
                fontSize: large ? theme.typography.scale.display.fontSize : theme.typography.scale.h1.fontSize,
                lineHeight: large ? theme.typography.scale.display.lineHeight : theme.typography.scale.h1.lineHeight,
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
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  identity: {
    flex: 1,
  },
  levelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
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
