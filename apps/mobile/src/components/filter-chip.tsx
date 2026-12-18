import React from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { useTheme } from "@beplatinum/design-tokens";

export interface FilterChipProps {
  readonly label: string;
  readonly selected?: boolean;
  readonly onPress?: () => void;
  readonly count?: number;
  readonly testID?: string;
}

export function FilterChip({
  label,
  selected = false,
  onPress,
  count,
  testID,
}: FilterChipProps): React.JSX.Element {
  const { theme } = useTheme();

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${label}${count !== undefined ? `, ${count} itens` : ""}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          minHeight: 44,
          borderRadius: theme.radius.full,
          paddingHorizontal: theme.spacing[4],
          backgroundColor: selected ? theme.colors.brand.primarySoft : theme.colors.surface.level2,
          borderColor: selected ? theme.colors.brand.accent : theme.colors.border.subtle,
          opacity: pressed ? 0.85 : 1,
        },
        selected ? theme.shadows.glowCyan : undefined,
      ]}
    >
      <Text
        numberOfLines={1}
        style={{
          color: selected ? theme.colors.brand.accent : theme.colors.text.secondary,
          fontFamily: selected
            ? theme.typography.fontFamily.bodySemiBold
            : theme.typography.fontFamily.bodyMedium,
          fontSize: theme.typography.scale.caption.fontSize,
        }}
      >
        {label}
        {count !== undefined ? ` (${count})` : ""}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
  },
});
