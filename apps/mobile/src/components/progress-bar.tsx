import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useTheme } from "@beplatinum/design-tokens";

export interface ProgressBarProps {
  readonly progress: number;
  readonly variant?: "default" | "almostPlatinum";
  readonly showLabel?: boolean;
  readonly height?: number;
  readonly label?: string;
}

/**
 * Barra de progresso animada na UI thread (apenas transform + opacity para manter 60 fps)
 * com fallback imediato quando "Reduzir movimento" estiver habilitado.
 */
export function ProgressBar({
  progress,
  variant,
  showLabel = true,
  height = 8,
  label,
}: ProgressBarProps): React.JSX.Element {
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, progress));
  const isAlmostPlatinum =
    variant === "almostPlatinum" || (variant === undefined && clamped >= 80 && clamped < 100);
  const isCompleted = clamped === 100;

  const [trackWidth, setTrackWidth] = useState(0);
  const ratio = useSharedValue(clamped / 100);
  const pulseOpacity = useSharedValue(1);

  useEffect(() => {
    const nextRatio = clamped / 100;
    if (reducedMotion) {
      ratio.value = nextRatio;
    } else {
      ratio.value = withTiming(nextRatio, {
        duration: theme.animation.duration.normal,
        easing: Easing.out(Easing.cubic),
      });
    }
  }, [clamped, ratio, reducedMotion, theme.animation.duration.normal]);

  useEffect(() => {
    if (!isAlmostPlatinum || reducedMotion) {
      pulseOpacity.value = 1;
      return;
    }
    pulseOpacity.value = withRepeat(
      withSequence(
        withTiming(0.75, { duration: 950, easing: Easing.inOut(Easing.ease) }),
        withTiming(1, { duration: 950, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      false,
    );
  }, [isAlmostPlatinum, pulseOpacity, reducedMotion]);

  const fillStyle = useAnimatedStyle(() => {
    const scale = Math.max(0, Math.min(1, ratio.value));
    const translateX = trackWidth > 0 ? -((1 - scale) * trackWidth) / 2 : 0;
    return {
      opacity: pulseOpacity.value,
      transform: [{ translateX }, { scaleX: scale }],
    };
  }, [trackWidth]);

  const handleLayout = (event: LayoutChangeEvent) => {
    const w = event.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - trackWidth) > 1) {
      setTrackWidth(w);
    }
  };

  const fillColor = isCompleted
    ? theme.colors.trophy.platinum
    : isAlmostPlatinum
      ? theme.colors.brand.accent
      : theme.colors.brand.primary;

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
        onLayout={handleLayout}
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
        <Animated.View
          style={[
            styles.fill,
            {
              width: "100%",
              height: "100%",
              borderRadius: theme.radius.full,
              backgroundColor: fillColor,
            },
            fillStyle,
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
