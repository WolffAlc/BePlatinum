import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useTheme } from "@beplatinum/design-tokens";
import { triggerHaptic } from "@/core/haptics";
import { ProgressRing } from "./progress-ring";

export interface InProgressGameCircle {
  readonly id: string;
  readonly title: string;
  readonly monogram: string;
  readonly progressPercent: number;
  readonly accentColor: string;
  readonly platform: string;
}

export interface InProgressRowProps {
  readonly items: readonly InProgressGameCircle[];
  readonly onSelect: (id: string) => void;
}

/**
 * Fileira horizontal estilo stories para jogos em andamento com anel de progresso circular.
 */
export function InProgressRow({ items, onSelect }: InProgressRowProps): React.JSX.Element | null {
  const { theme } = useTheme();
  if (items.length === 0) return null;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: theme.spacing[3], paddingVertical: 4 }}
    >
      {items.map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          accessibilityLabel={`${item.title}, ${item.progressPercent}% concluído`}
          onPress={() => {
            void triggerHaptic("light");
            onSelect(item.id);
          }}
          style={({ pressed }) => [
            styles.storyItem,
            { opacity: pressed ? 0.84 : 1, transform: [{ scale: pressed ? 0.96 : 1 }] },
          ]}
        >
          <ProgressRing progress={item.progressPercent} size={74} strokeWidth={4.5} showValue={false}>
            <View
              style={[
                styles.circleCore,
                {
                  backgroundColor: theme.colors.surface.level2,
                  borderColor: item.accentColor,
                },
              ]}
            >
              <Text
                style={{
                  color: theme.colors.text.primary,
                  fontFamily: theme.typography.fontFamily.display,
                  fontSize: 18,
                }}
              >
                {item.monogram}
              </Text>
              <Text
                style={{
                  color: theme.colors.brand.accent,
                  fontFamily: theme.typography.fontFamily.bodySemiBold,
                  fontSize: 10,
                }}
              >
                {Math.round(item.progressPercent)}%
              </Text>
            </View>
          </ProgressRing>

          <Text
            numberOfLines={1}
            style={{
              width: 78,
              textAlign: "center",
              color: theme.colors.text.secondary,
              fontFamily: theme.typography.fontFamily.bodyMedium,
              fontSize: 11,
            }}
          >
            {item.title}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  storyItem: {
    width: 78,
    alignItems: "center",
    gap: 6,
  },
  circleCore: {
    width: 58,
    height: 58,
    borderRadius: 999,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
});
