import React, { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useTheme, type RarityTier } from "@beplatinum/design-tokens";
import { RaritySealSvg } from "./illustrations";

export interface RarityBadgeProps {
  readonly tier: RarityTier;
  readonly percent?: number;
}

const RARITY_CONFIG: Record<
  RarityTier,
  { readonly label: string; readonly borderWidth: number; readonly shimmer: boolean }
> = {
  common: { label: "Comum", borderWidth: 1, shimmer: false },
  uncommon: { label: "Incomum", borderWidth: 1, shimmer: false },
  rare: { label: "Raro", borderWidth: 1, shimmer: false },
  veryRare: { label: "Muito raro", borderWidth: 1.2, shimmer: true },
  ultraRare: { label: "Ultra raro", borderWidth: 1.5, shimmer: true },
};

export function RarityBadge({ tier, percent }: RarityBadgeProps): React.JSX.Element {
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();
  const color = theme.colors.rarity[tier];
  const cfg = RARITY_CONFIG[tier];

  const sealOpacity = useSharedValue(1);

  useEffect(() => {
    if (!cfg.shimmer || reducedMotion) {
      sealOpacity.value = 1;
      return;
    }
    sealOpacity.value = withRepeat(
      withSequence(
        withTiming(0.6, { duration: 1100, easing: Easing.inOut(Easing.ease) }),
        withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      false,
    );
  }, [cfg.shimmer, reducedMotion, sealOpacity]);

  const sealStyle = useAnimatedStyle(() => ({
    opacity: sealOpacity.value,
  }));

  return (
    <View
      accessible
      accessibilityLabel={`Raridade ${cfg.label}${percent !== undefined ? `, ${percent.toFixed(1)}%` : ""}`}
      style={[
        styles.badge,
        {
          borderColor: color,
          borderWidth: cfg.borderWidth,
          borderRadius: theme.radius.full,
          backgroundColor: theme.colors.surface.level2,
          paddingHorizontal: theme.spacing[2],
          paddingVertical: 3,
          gap: theme.spacing[1],
        },
      ]}
    >
      <Animated.View style={sealStyle}>
        <RaritySealSvg tier={tier} size={12} />
      </Animated.View>
      <Text
        style={[
          styles.text,
          {
            color,
            fontFamily: theme.typography.fontFamily.bodySemiBold,
            fontSize: theme.typography.scale.label.fontSize,
          },
        ]}
      >
        {cfg.label}
        {percent !== undefined ? ` • ${percent.toFixed(1)}%` : ""}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
  },
  text: {
    letterSpacing: 0.2,
  },
});
