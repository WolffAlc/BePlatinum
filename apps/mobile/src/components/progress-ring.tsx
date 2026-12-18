import React from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Stop } from "react-native-svg";
import { useTheme } from "@beplatinum/design-tokens";

export interface ProgressRingProps {
  readonly progress: number;
  readonly size?: number;
  readonly strokeWidth?: number;
  readonly showValue?: boolean;
  readonly centerLabel?: string;
  readonly almostPlatinum?: boolean;
  readonly children?: React.ReactNode;
}

/**
 * Anel SVG circular de progresso com suporte a estado "quase platina" e centro customizável.
 */
export function ProgressRing({
  progress,
  size = 68,
  strokeWidth = 6,
  showValue = true,
  centerLabel,
  almostPlatinum,
  children,
}: ProgressRingProps): React.JSX.Element {
  const { theme } = useTheme();
  const clamped = Math.max(0, Math.min(100, progress));
  const isComplete = clamped === 100;
  const isAlmost = almostPlatinum ?? (clamped >= 80 && clamped < 100);

  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);
  const center = size / 2;

  const startColor = isComplete
    ? theme.colors.trophy.platinum
    : isAlmost
      ? theme.colors.brand.accent
      : theme.colors.brand.primary;
  const endColor = isComplete
    ? theme.colors.brand.accent
    : isAlmost
      ? theme.colors.brand.primary
      : theme.colors.brand.secondary;

  const gradId = `ring-grad-${Math.round(size)}-${isComplete ? "plat" : isAlmost ? "alm" : "def"}`;

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped) }}
      accessibilityLabel={`Progresso ${Math.round(clamped)}%`}
      style={[styles.container, { width: size, height: size }]}
    >
      <Svg width={size} height={size}>
        <Defs>
          <LinearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor={startColor} />
            <Stop offset="100%" stopColor={endColor} />
          </LinearGradient>
        </Defs>
        <Circle
          cx={center}
          cy={center}
          r={radius}
          stroke={theme.colors.surface.level3}
          strokeWidth={strokeWidth}
          fill="none"
        />
        <Circle
          cx={center}
          cy={center}
          r={radius}
          stroke={`url(#${gradId})`}
          strokeWidth={strokeWidth}
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
          fill="none"
          transform={`rotate(-90 ${center} ${center})`}
        />
      </Svg>

      <View style={styles.centerOverlay}>
        {children ? (
          children
        ) : showValue ? (
          <Text
            style={{
              color: isAlmost ? theme.colors.brand.accent : theme.colors.text.primary,
              fontFamily: theme.typography.fontFamily.display,
              fontSize: size >= 72 ? 18 : 14,
            }}
          >
            {centerLabel ?? `${Math.round(clamped)}%`}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
  },
  centerOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
  },
});
