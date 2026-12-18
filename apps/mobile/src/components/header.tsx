import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ArrowLeft } from "lucide-react-native";
import { useTheme } from "@beplatinum/design-tokens";

export interface HeaderProps {
  readonly title: string;
  readonly subtitle?: string;
  readonly onBack?: () => void;
  readonly rightSlot?: React.ReactNode;
}

export function Header({ title, subtitle, onBack, rightSlot }: HeaderProps): React.JSX.Element {
  const { theme } = useTheme();

  return (
    <View
      style={[
        styles.header,
        {
          backgroundColor: theme.colors.background.primary,
          borderBottomColor: theme.colors.border.subtle,
          paddingHorizontal: theme.spacing[4],
          paddingVertical: theme.spacing[3],
        },
      ]}
    >
      <View style={styles.leftRow}>
        {onBack ? (
          <Pressable
            testID="header-back-button"
            accessibilityRole="button"
            accessibilityLabel="Voltar"
            onPress={onBack}
            style={({ pressed }) => [
              styles.backButton,
              {
                backgroundColor: theme.colors.surface.level2,
                borderColor: theme.colors.border.subtle,
                borderRadius: theme.radius.md,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <ArrowLeft size={20} color={theme.colors.text.primary} />
          </Pressable>
        ) : null}

        <View style={styles.titles}>
          <Text
            numberOfLines={1}
            style={{
              color: theme.colors.text.primary,
              fontFamily: theme.typography.fontFamily.display,
              fontSize: theme.typography.scale.h1.fontSize,
              lineHeight: theme.typography.scale.h1.lineHeight,
            }}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              numberOfLines={1}
              style={{
                color: theme.colors.text.secondary,
                fontFamily: theme.typography.fontFamily.body,
                fontSize: theme.typography.scale.caption.fontSize,
              }}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>

      {rightSlot ? <View style={styles.rightSlot}>{rightSlot}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    gap: 12,
  },
  leftRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  backButton: {
    width: 44,
    height: 44,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  titles: {
    flex: 1,
  },
  rightSlot: {
    alignItems: "flex-end",
    justifyContent: "center",
  },
});
