import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { AlertTriangle, Inbox, WifiOff } from "lucide-react-native";
import { useTheme } from "@beplatinum/design-tokens";
import { Button } from "./button";

export interface EmptyStateProps {
  readonly title: string;
  readonly description: string;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
  readonly testID?: string;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  testID,
}: EmptyStateProps): React.JSX.Element {
  const { theme } = useTheme();

  return (
    <View
      testID={testID}
      accessible
      style={[
        styles.box,
        {
          backgroundColor: theme.colors.surface.level1,
          borderColor: theme.colors.border.subtle,
          borderRadius: theme.radius.lg,
          padding: theme.spacing[6],
          gap: theme.spacing[3],
        },
      ]}
    >
      <View
        style={[
          styles.iconCircle,
          {
            backgroundColor: theme.colors.brand.primarySoft,
            borderColor: theme.colors.border.luminous,
          },
        ]}
      >
        <Inbox size={26} color={theme.colors.brand.accent} />
      </View>
      <Text
        style={[
          styles.centerText,
          {
            color: theme.colors.text.primary,
            fontFamily: theme.typography.fontFamily.display,
            fontSize: theme.typography.scale.h2.fontSize,
          },
        ]}
      >
        {title}
      </Text>
      <Text
        style={[
          styles.centerText,
          {
            color: theme.colors.text.secondary,
            fontFamily: theme.typography.fontFamily.body,
            fontSize: theme.typography.scale.body.fontSize,
            lineHeight: theme.typography.scale.body.lineHeight,
          },
        ]}
      >
        {description}
      </Text>
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} variant="secondary" />
      ) : null}
    </View>
  );
}

export interface ErrorStateProps {
  readonly title?: string;
  readonly message: string;
  readonly onRetry?: () => void;
  readonly retryLabel?: string;
  readonly testID?: string;
}

export function ErrorState({
  title = "Falha ao carregar dados",
  message,
  onRetry,
  retryLabel = "Tentar novamente",
  testID,
}: ErrorStateProps): React.JSX.Element {
  const { theme } = useTheme();

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="alert"
      style={[
        styles.box,
        {
          backgroundColor: theme.colors.surface.level1,
          borderColor: theme.colors.semantic.error,
          borderRadius: theme.radius.lg,
          padding: theme.spacing[6],
          gap: theme.spacing[3],
        },
      ]}
    >
      <View
        style={[
          styles.iconCircle,
          {
            backgroundColor: theme.colors.semantic.errorSoft,
            borderColor: theme.colors.semantic.error,
          },
        ]}
      >
        <AlertTriangle size={26} color={theme.colors.semantic.errorText} />
      </View>
      <Text
        style={[
          styles.centerText,
          {
            color: theme.colors.text.primary,
            fontFamily: theme.typography.fontFamily.display,
            fontSize: theme.typography.scale.h2.fontSize,
          },
        ]}
      >
        {title}
      </Text>
      <Text
        style={[
          styles.centerText,
          {
            color: theme.colors.semantic.errorText,
            fontFamily: theme.typography.fontFamily.body,
            fontSize: theme.typography.scale.body.fontSize,
          },
        ]}
      >
        {message}
      </Text>
      {onRetry ? <Button label={retryLabel} onPress={onRetry} variant="primary" /> : null}
    </View>
  );
}

export interface OfflineBannerProps {
  readonly visible?: boolean;
  readonly message?: string;
  readonly testID?: string;
}

export function OfflineBanner({
  visible = true,
  message = "Modo offline • Exibindo dados em cache local",
  testID,
}: OfflineBannerProps): React.JSX.Element | null {
  const { theme } = useTheme();
  if (!visible) return null;

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="alert"
      style={[
        styles.banner,
        {
          backgroundColor: theme.colors.semantic.warningSoft,
          borderColor: theme.colors.semantic.warning,
          borderRadius: theme.radius.md,
          paddingHorizontal: theme.spacing[3],
          paddingVertical: theme.spacing[2],
          gap: theme.spacing[2],
        },
      ]}
    >
      <WifiOff size={16} color={theme.colors.semantic.warningText} />
      <Text
        style={{
          flex: 1,
          color: theme.colors.semantic.warningText,
          fontFamily: theme.typography.fontFamily.bodySemiBold,
          fontSize: theme.typography.scale.caption.fontSize,
        }}
      >
        {message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  centerText: {
    textAlign: "center",
  },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
  },
});
