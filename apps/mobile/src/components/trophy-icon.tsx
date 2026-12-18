import React from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Defs, LinearGradient, Polygon, Rect, Stop } from "react-native-svg";
import { useTheme, type TrophyType } from "@beplatinum/design-tokens";

export interface TrophyIconProps {
  readonly type: TrophyType;
  readonly size?: number;
  readonly locked?: boolean;
}

const TROPHY_LABELS: Record<TrophyType, string> = {
  platinum: "Platina",
  gold: "Ouro",
  silver: "Prata",
  bronze: "Bronze",
};

/**
 * Ícone geométrico autoral de troféu (sem uso de arte/marcas da Sony).
 */
export function TrophyIcon({
  type,
  size = 24,
  locked = false,
}: TrophyIconProps): React.JSX.Element {
  const { theme } = useTheme();
  const baseColor = locked ? theme.colors.text.muted : theme.colors.trophy[type];
  const secondaryColor = locked ? theme.colors.surface.level3 : theme.colors.surface.level2;
  const gradientId = `trophy-${type}-${locked ? "locked" : "open"}`;

  return (
    <View
      accessible
      accessibilityLabel={`Troféu ${TROPHY_LABELS[type]}${locked ? " bloqueado" : ""}`}
      style={[
        styles.iconWrap,
        {
          width: size,
          height: size,
          opacity: locked ? 0.55 : 1,
        },
      ]}
    >
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Defs>
          <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor={baseColor} stopOpacity={1} />
            <Stop offset="100%" stopColor={secondaryColor} stopOpacity={0.95} />
          </LinearGradient>
        </Defs>
        {/* Cristal/cálice hexagonal autoral */}
        <Polygon
          points="12,2 19,6 17,14 12,17 7,14 5,6"
          fill={`url(#${gradientId})`}
          stroke={baseColor}
          strokeWidth={1.5}
        />
        {/* Núcleo interno */}
        {type === "platinum" ? (
          <Polygon
            points="12,5 15,9 12,13 9,9"
            fill={locked ? theme.colors.surface.level2 : "#FFFFFF"}
            opacity={0.85}
          />
        ) : null}
        {/* Haste e pedestal */}
        <Rect x="10.5" y="17" width="3" height="2.5" rx="0.5" fill={baseColor} />
        <Rect x="7" y="19.5" width="10" height="2.2" rx="1" fill={baseColor} />
      </Svg>
    </View>
  );
}

export interface TrophyCountProps {
  readonly type: TrophyType;
  readonly count: number;
  readonly compact?: boolean;
}

export function TrophyCount({ type, count, compact = false }: TrophyCountProps): React.JSX.Element {
  const { theme } = useTheme();
  const color = theme.colors.trophy[type];

  return (
    <View
      accessible
      accessibilityLabel={`${count} troféus ${TROPHY_LABELS[type]}`}
      style={[
        styles.countWrap,
        {
          backgroundColor: theme.colors.surface.level2,
          borderColor: theme.colors.border.subtle,
          borderRadius: theme.radius.sm,
          paddingHorizontal: compact ? theme.spacing[2] : theme.spacing[3],
          paddingVertical: compact ? theme.spacing[1] : theme.spacing[2],
          gap: theme.spacing[1],
        },
      ]}
    >
      <TrophyIcon type={type} size={compact ? 16 : 20} />
      <Text
        style={[
          styles.countText,
          {
            color,
            fontFamily: theme.typography.fontFamily.display,
            fontSize: compact ? 15 : 18,
          },
        ]}
      >
        {count}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  iconWrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  countWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
  },
  countText: {
    fontVariant: ["tabular-nums"],
  },
});
