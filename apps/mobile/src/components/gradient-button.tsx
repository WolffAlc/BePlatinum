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
import { LinearGradient } from "expo-linear-gradient";
import { useTheme } from "@beplatinum/design-tokens";
import { triggerHaptic } from "@/core/haptics";

export interface GradientButtonProps {
  readonly label: string;
  readonly onPress?: (event: GestureResponderEvent) => void;
  readonly variant?: "cta" | "platinum";
  readonly loading?: boolean;
  readonly disabled?: boolean;
  readonly fullWidth?: boolean;
  readonly leftIcon?: React.ReactNode;
  readonly testID?: string;
  readonly style?: StyleProp<ViewStyle>;
}

export function GradientButton({
  label,
  onPress,
  variant = "cta",
  loading = false,
  disabled = false,
  fullWidth = false,
  leftIcon,
  testID,
  style,
}: GradientButtonProps): React.JSX.Element {
  const { theme } = useTheme();
  const isDisabled = disabled || loading;

  const colors = variant === "platinum" ? theme.gradients.platinum : theme.gradients.cta;
  const textColor =
    variant === "platinum" && theme.mode === "dark"
      ? theme.colors.text.onAccent
      : theme.colors.text.onPrimary;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={(e) => {
        void triggerHaptic("light");
        onPress?.(e);
      }}
      style={({ pressed }) => [
        styles.wrapper,
        {
          borderRadius: theme.radius.md,
          opacity: isDisabled ? 0.52 : pressed ? 0.9 : 1,
          transform: [{ scale: pressed && !isDisabled ? 0.985 : 1 }],
        },
        fullWidth ? styles.fullWidth : undefined,
        theme.shadows.glowPrimary,
        style,
      ]}
    >
      <LinearGradient
        colors={colors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          styles.gradient,
          {
            borderRadius: theme.radius.md,
            paddingHorizontal: theme.spacing[4],
          },
        ]}
      >
        {loading ? (
          <ActivityIndicator size="small" color={textColor} />
        ) : (
          <View style={styles.content}>
            {leftIcon ? <View>{leftIcon}</View> : null}
            <Text
              style={[
                styles.label,
                {
                  color: textColor,
                  fontFamily: theme.typography.fontFamily.bodySemiBold,
                  fontSize: theme.typography.scale.body.fontSize,
                },
              ]}
            >
              {label}
            </Text>
          </View>
        )}
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    overflow: "hidden",
    minHeight: 48,
    minWidth: 44,
  },
  fullWidth: {
    width: "100%",
  },
  gradient: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  content: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  label: {
    letterSpacing: 0.3,
  },
});
