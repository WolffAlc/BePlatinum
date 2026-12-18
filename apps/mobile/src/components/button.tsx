import React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useTheme } from "@beplatinum/design-tokens";

export type ButtonVariant = "primary" | "secondary" | "ghost";

export interface ButtonProps {
  readonly label: string;
  readonly onPress?: (event: GestureResponderEvent) => void;
  readonly variant?: ButtonVariant;
  readonly loading?: boolean;
  readonly disabled?: boolean;
  readonly fullWidth?: boolean;
  readonly leftIcon?: React.ReactNode;
  readonly accessibilityHint?: string;
  readonly testID?: string;
  readonly style?: StyleProp<ViewStyle>;
}

export function Button({
  label,
  onPress,
  variant = "primary",
  loading = false,
  disabled = false,
  fullWidth = false,
  leftIcon,
  accessibilityHint,
  testID,
  style,
}: ButtonProps): React.JSX.Element {
  const { theme } = useTheme();
  const isDisabled = disabled || loading;

  const containerVariantStyle: ViewStyle =
    variant === "primary"
      ? {
          backgroundColor: theme.colors.brand.primary,
          borderColor: theme.colors.brand.accent,
          borderWidth: 1,
          ...theme.shadows.glowPrimary,
        }
      : variant === "secondary"
        ? {
            backgroundColor: theme.colors.surface.level2,
            borderColor: theme.colors.border.luminous,
            borderWidth: 1,
          }
        : {
            backgroundColor: "transparent",
            borderColor: "transparent",
            borderWidth: 1,
          };

  const labelColor =
    variant === "primary"
      ? theme.colors.text.onPrimary
      : variant === "secondary"
        ? theme.colors.text.primary
        : theme.colors.brand.accent;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          borderRadius: theme.radius.md,
          paddingHorizontal: theme.spacing[5],
          gap: theme.spacing[2],
          opacity: isDisabled ? 0.5 : pressed ? 0.86 : 1,
          transform: [{ scale: pressed && !isDisabled ? 0.98 : 1 }],
        },
        containerVariantStyle,
        fullWidth ? styles.fullWidth : undefined,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={labelColor} />
      ) : leftIcon ? (
        <View style={styles.iconSlot}>{leftIcon}</View>
      ) : null}
      <Text
        numberOfLines={1}
        style={[
          styles.label,
          {
            color: labelColor,
            fontFamily: theme.typography.fontFamily.bodySemiBold,
            fontSize: theme.typography.scale.body.fontSize,
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    minWidth: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  fullWidth: {
    width: "100%",
  },
  iconSlot: {
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    textAlign: "center",
  },
});
