import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Eye, EyeOff, Lock } from "lucide-react-native";
import { useTheme } from "@beplatinum/design-tokens";
import type { TrophyMock } from "@/mocks/types";
import { RarityBadge } from "./rarity-badge";
import { TrophyIcon } from "./trophy-icon";

export interface TrophyCardProps {
  readonly trophy: TrophyMock;
  readonly onPress?: (trophy: TrophyMock) => void;
  readonly testID?: string;
}

export const TrophyCard = React.memo(function TrophyCard({
  trophy,
  onPress,
  testID,
}: TrophyCardProps): React.JSX.Element {
  const { theme } = useTheme();
  const [spoilerRevealed, setSpoilerRevealed] = useState(false);

  const isMasked = trophy.hidden && !trophy.unlocked && !spoilerRevealed;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={
        isMasked
          ? "Troféu oculto. Toque em revelar para visualizar detalhes."
          : `${trophy.title}, ${trophy.unlocked ? "conquistado" : "bloqueado"}`
      }
      onPress={() => onPress?.(trophy)}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: trophy.unlocked
            ? theme.colors.surface.level1
            : theme.colors.surface.level2,
          borderColor: trophy.unlocked
            ? trophy.type === "platinum"
              ? theme.colors.trophy.platinum
              : theme.colors.border.luminous
            : theme.colors.border.subtle,
          borderRadius: theme.radius.md,
          padding: theme.spacing[3],
          gap: theme.spacing[3],
          opacity: pressed ? 0.9 : 1,
        },
      ]}
    >
      <View
        style={[
          styles.iconBox,
          {
            backgroundColor: theme.colors.surface.level3,
            borderRadius: theme.radius.sm,
            borderColor: trophy.unlocked
              ? theme.colors.trophy[trophy.type]
              : theme.colors.border.subtle,
          },
        ]}
      >
        <TrophyIcon type={trophy.type} size={28} locked={!trophy.unlocked} />
      </View>

      <View style={styles.body}>
        <View style={styles.headerRow}>
          <Text
            numberOfLines={1}
            style={[
              styles.title,
              {
                color: trophy.unlocked ? theme.colors.text.primary : theme.colors.text.secondary,
                fontFamily: theme.typography.fontFamily.display,
                fontSize: theme.typography.scale.h3.fontSize,
              },
            ]}
          >
            {isMasked ? "Troféu Oculto" : trophy.title}
          </Text>

          {!trophy.unlocked ? (
            <View style={styles.lockTag}>
              <Lock size={13} color={theme.colors.text.muted} />
            </View>
          ) : null}
        </View>

        <Text
          numberOfLines={2}
          style={{
            color: theme.colors.text.secondary,
            fontFamily: theme.typography.fontFamily.body,
            fontSize: theme.typography.scale.caption.fontSize,
            lineHeight: theme.typography.scale.caption.lineHeight,
          }}
        >
          {isMasked
            ? "Detalhes ocultos para evitar spoilers. Toque em revelar."
            : trophy.description}
        </Text>

        <View style={[styles.footerRow, { marginTop: theme.spacing[1] }]}>
          <RarityBadge tier={trophy.rarityTier} percent={trophy.rarityPercent} />

          {trophy.unlocked && trophy.unlockedAt ? (
            <Text
              style={{
                color: theme.colors.semantic.successText,
                fontFamily: theme.typography.fontFamily.bodyMedium,
                fontSize: 11,
              }}
            >
              {trophy.unlockedAt}
            </Text>
          ) : trophy.hidden && !trophy.unlocked ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={spoilerRevealed ? "Ocultar spoiler" : "Revelar troféu oculto"}
              onPress={() => setSpoilerRevealed((prev) => !prev)}
              hitSlop={8}
              style={[
                styles.revealBtn,
                {
                  borderColor: theme.colors.border.luminous,
                  borderRadius: theme.radius.sm,
                  backgroundColor: theme.colors.surface.level3,
                },
              ]}
            >
              {spoilerRevealed ? (
                <EyeOff size={14} color={theme.colors.brand.accent} />
              ) : (
                <Eye size={14} color={theme.colors.brand.accent} />
              )}
              <Text
                style={{
                  color: theme.colors.brand.accent,
                  fontFamily: theme.typography.fontFamily.bodySemiBold,
                  fontSize: 12,
                }}
              >
                {spoilerRevealed ? "Ocultar" : "Revelar"}
              </Text>
            </Pressable>
          ) : (
            <Text
              style={{
                color: theme.colors.text.muted,
                fontFamily: theme.typography.fontFamily.bodyMedium,
                fontSize: 11,
              }}
            >
              Bloqueado
            </Text>
          )}
        </View>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    borderWidth: 1,
  },
  iconBox: {
    width: 48,
    height: 48,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    flex: 1,
    gap: 4,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  title: {
    flex: 1,
  },
  lockTag: {
    padding: 2,
  },
  footerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
  },
  revealBtn: {
    minHeight: 32,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
  },
});
