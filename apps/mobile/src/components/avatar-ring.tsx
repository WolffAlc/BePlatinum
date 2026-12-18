import React from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Polygon } from "react-native-svg";
import { useTheme } from "@beplatinum/design-tokens";
import { ProgressRing } from "./progress-ring";

export interface AvatarRingProps {
  readonly initials: string;
  readonly level: number;
  readonly levelProgress: number;
  readonly size?: number;
  readonly accentColor?: string;
  readonly showCrown?: boolean;
  readonly showLevelBadge?: boolean;
  readonly accessibilityLabel?: string;
}

/**
 * Coroa/louro geométrico autoral em SVG para destaque de nível no perfil (sem marcas externas).
 */
function CrownCrestSvg({ size = 24 }: { readonly size?: number }): React.JSX.Element {
  const { theme } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 28 20">
      <Polygon
        points="2,16 5,5 10,11 14,2 18,11 23,5 26,16"
        fill={theme.colors.trophy.gold}
        stroke={theme.colors.trophy.platinum}
        strokeWidth={1.2}
      />
    </Svg>
  );
}

/**
 * Avatar tipográfico autoral (sem fotos de pessoas) envolto por anel SVG do progresso de nível.
 */
export function AvatarRing({
  initials,
  level,
  levelProgress,
  size = 56,
  accentColor,
  showCrown = false,
  showLevelBadge = true,
  accessibilityLabel,
}: AvatarRingProps): React.JSX.Element {
  const { theme } = useTheme();
  const innerSize = Math.max(36, size - 14);
  const strokeWidth = size >= 84 ? 5 : 4;

  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel ?? `Avatar nível ${level}, ${levelProgress}%`}
      style={styles.wrap}
    >
      {showCrown ? (
        <View style={styles.crownSlot}>
          <CrownCrestSvg size={size >= 84 ? 30 : 22} />
        </View>
      ) : null}

      <ProgressRing progress={levelProgress} size={size} strokeWidth={strokeWidth} showValue={false}>
        <View
          style={[
            styles.avatarCore,
            {
              width: innerSize,
              height: innerSize,
              borderRadius: innerSize / 2,
              backgroundColor: theme.colors.surface.level2,
              borderColor: accentColor ?? theme.colors.brand.primary,
            },
          ]}
        >
          <Text
            style={{
              color: theme.colors.text.primary,
              fontFamily: theme.typography.fontFamily.display,
              fontSize: size >= 84 ? 28 : size >= 64 ? 22 : 17,
            }}
          >
            {initials.slice(0, 2).toUpperCase()}
          </Text>
        </View>
      </ProgressRing>

      {showLevelBadge ? (
        <View
          style={[
            styles.levelPill,
            {
              backgroundColor: theme.colors.brand.primary,
              borderColor: theme.colors.background.primary,
              borderRadius: theme.radius.full,
            },
          ]}
        >
          <Text
            style={{
              color: theme.colors.text.onPrimary,
              fontFamily: theme.typography.fontFamily.display,
              fontSize: 11,
            }}
          >
            NV {level}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  crownSlot: {
    marginBottom: -4,
    zIndex: 2,
  },
  avatarCore: {
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  levelPill: {
    marginTop: -10,
    paddingHorizontal: 8,
    paddingVertical: 1,
    borderWidth: 2,
  },
});
