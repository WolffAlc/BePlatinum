import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTheme } from "@beplatinum/design-tokens";

export interface ProgressBarProps {
  readonly progress: number;
  readonly variant?: "default" | "almostPlatinum";
  readonly showLabel?: boolean;
  readonly height?: number;
  readonly label?: string;
}

export function ProgressBar({
  progress,
  variant,
  showLabel = true,
  height = 8,
  label,
}: ProgressBarProps): React.JSX.Element {
  const { theme } = useTheme();
  const clamped = Math.max(0, Math.min(100, progress));
  const isAlmostPlatinum =
    variant === "almostPlatinum" || (variant === undefined && clamped >= 80 && clamped < 100);
  const isCompleted = clamped === 100;

  const fillColor = isCompleted
    ? theme.colors.trophy.platinum
    : isAlmostPlatinum
      ? theme.colors.brand.accent
      : theme.colors.brand.primary;

  const glowStyle = isCompleted
    ? theme.shadows.glowPlatinum
    : isAlmostPlatinum
      ? theme.shadows.glowCyan
      : undefined;

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped) }}
      accessibilityLabel={label ?? `Progresso ${Math.round(clamped)}%`}
      style={styles.container}
    >
      {showLabel ? (
        <View style={[styles.headerRow, { marginBottom: theme.spacing[1] }]}>
          <Text
            style={{
              color: isAlmostPlatinum
                ? theme.colors.brand.accent
                : isCompleted
                  ? theme.colors.trophy.platinum
                  : theme.colors.text.secondary,
              fontFamily: theme.typography.fontFamily.bodySemiBold,
              fontSize: theme.typography.scale.label.fontSize,
            }}
          >
            {label ??
              (isCompleted ? "Platinado" : isAlmostPlatinum ? "Quase platina!" : "Progresso")}
          </Text>
          <Text
            style={[
              styles.percentText,
              {
                color: theme.colors.text.primary,
                fontFamily: theme.typography.fontFamily.display,
                fontSize: 15,
              },
            ]}
          >
            {Math.round(clamped)}%
          </Text>
        </View>
      ) : null}

      <View
        style={[
          styles.track,
          {
            height,
            borderRadius: theme.radius.full,
            backgroundColor: theme.colors.surface.level3,
            borderColor: isAlmostPlatinum ? theme.colors.brand.accent : theme.colors.border.subtle,
          },
        ]}
      >
        <View
          style={[
            styles.fill,
            {
              width: `${clamped}%`,
              height: "100%",
              borderRadius: theme.radius.full,
              backgroundColor: fillColor,
            },
            glowStyle,
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  percentText: {
    fontVariant: ["tabular-nums"],
  },
  track: {
    width: "100%",
    overflow: "hidden",
    borderWidth: 1,
  },
  fill: {},
});
