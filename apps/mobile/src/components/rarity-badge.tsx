import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTheme, type RarityTier } from "@beplatinum/design-tokens";

export interface RarityBadgeProps {
  readonly tier: RarityTier;
  readonly percent?: number;
}

const RARITY_CONFIG: Record<
  RarityTier,
  { readonly label: string; readonly glowOpacity: number; readonly borderWidth: number }
> = {
  common: { label: "Comum", glowOpacity: 0, borderWidth: 1 },
  uncommon: { label: "Incomum", glowOpacity: 0.16, borderWidth: 1 },
  rare: { label: "Raro", glowOpacity: 0.28, borderWidth: 1 },
  veryRare: { label: "Muito raro", glowOpacity: 0.42, borderWidth: 1.2 },
  ultraRare: { label: "Ultra raro", glowOpacity: 0.65, borderWidth: 1.5 },
};

export function RarityBadge({ tier, percent }: RarityBadgeProps): React.JSX.Element {
  const { theme } = useTheme();
  const color = theme.colors.rarity[tier];
  const cfg = RARITY_CONFIG[tier];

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
          shadowColor: color,
          shadowOffset: { width: 0, height: 0 },
          shadowOpacity: cfg.glowOpacity,
          shadowRadius: tier === "ultraRare" ? 10 : 6,
        },
      ]}
    >
      <View style={[styles.dot, { backgroundColor: color }]} />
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
  dot: {
    width: 6,
    height: 6,
    borderRadius: 999,
  },
  text: {
    letterSpacing: 0.2,
  },
});
