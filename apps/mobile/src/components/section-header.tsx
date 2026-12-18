import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ChevronRight } from "lucide-react-native";
import { useTheme } from "@beplatinum/design-tokens";

export interface SectionHeaderProps {
  readonly title: string;
  readonly subtitle?: string;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
}

export function SectionHeader({
  title,
  subtitle,
  actionLabel,
  onAction,
}: SectionHeaderProps): React.JSX.Element {
  const { theme } = useTheme();

  return (
    <View style={styles.row}>
      <View style={styles.titles}>
        <Text
          style={{
            color: theme.colors.text.primary,
            fontFamily: theme.typography.fontFamily.display,
            fontSize: theme.typography.scale.h2.fontSize,
          }}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            style={{
              color: theme.colors.text.muted,
              fontFamily: theme.typography.fontFamily.body,
              fontSize: theme.typography.scale.caption.fontSize,
            }}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>

      {actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          onPress={onAction}
          style={({ pressed }) => [styles.actionBtn, { opacity: pressed ? 0.7 : 1 }]}
        >
          <Text
            style={{
              color: theme.colors.brand.accent,
              fontFamily: theme.typography.fontFamily.bodySemiBold,
              fontSize: 13,
            }}
          >
            {actionLabel}
          </Text>
          <ChevronRight size={15} color={theme.colors.brand.accent} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  titles: {
    flex: 1,
    gap: 2,
  },
  actionBtn: {
    minHeight: 44,
    paddingHorizontal: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
});
