import React from "react";
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { useReducedMotion } from "react-native-reanimated";
import { useTheme } from "@beplatinum/design-tokens";
import { shouldUseNativeBlur } from "./glass-policy";

export interface GlassCardProps {
  readonly children: React.ReactNode;
  readonly style?: StyleProp<ViewStyle>;
  readonly contentStyle?: StyleProp<ViewStyle>;
  readonly intensity?: number;
  readonly variant?: "glass" | "hero" | "subtle";
  readonly disableBlur?: boolean;
  readonly padding?: number;
  readonly testID?: string;
}

/**
 * Superfície em vidro com BlurView em aparelhos compatíveis e fallback translúcido sólido
 * automático para Android < API 31 ou "Reduzir movimento".
 */
export function GlassCard({
  children,
  style,
  contentStyle,
  intensity,
  variant = "glass",
  disableBlur = false,
  padding,
  testID,
}: GlassCardProps): React.JSX.Element {
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();

  const androidApiLevel =
    Platform.OS === "android" ? Number(Platform.Version) || 30 : undefined;

  const useBlur = shouldUseNativeBlur({
    platformOs: Platform.OS,
    androidApiLevel,
    reducedMotion,
    disableBlur: disableBlur || variant === "subtle",
  });

  const pad = padding ?? theme.spacing[4];
  const gradientColors =
    variant === "hero" ? theme.gradients.hero : theme.gradients.cardSheen;

  return (
    <View
      testID={testID}
      style={[
        styles.outer,
        {
          borderRadius: theme.radius.lg,
          borderColor:
            variant === "hero" ? theme.colors.border.luminous : theme.glass.borderEdge,
          borderTopColor: theme.glass.borderTop,
          backgroundColor: useBlur ? theme.glass.surface : theme.glass.fallbackSurface,
        },
        variant === "hero" ? theme.shadows.glowPrimary : theme.shadows.card,
        style,
      ]}
    >
      {useBlur ? (
        <BlurView
          intensity={intensity ?? theme.glass.blurIntensity}
          tint={theme.glass.tint}
          style={StyleSheet.absoluteFill}
        />
      ) : null}

      <LinearGradient
        colors={gradientColors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      <View style={[{ padding: pad }, contentStyle]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    overflow: "hidden",
    borderWidth: 1,
  },
});
