import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTheme, type TrophyType } from "@beplatinum/design-tokens";
import { GlassCard } from "./glass-card";
import { TrophyIcon } from "./trophy-icon";

export interface PodiumTrophyItem {
  readonly id: string;
  readonly title: string;
  readonly gameTitle: string;
  readonly type: TrophyType;
  readonly rarityPercent: number;
}

export interface PodiumProps {
  readonly items: readonly PodiumTrophyItem[];
  readonly emptyNote?: string;
}

/**
 * Pódio visual para os 3 troféus mais raros do jogador (2º à esquerda, 1º elevado ao centro, 3º à direita).
 */
export function Podium({ items, emptyNote }: PodiumProps): React.JSX.Element {
  const { theme } = useTheme();

  if (items.length === 0) {
    return (
      <GlassCard variant="subtle" padding={theme.spacing[4]}>
        <Text
          style={{
            color: theme.colors.text.secondary,
            fontFamily: theme.typography.fontFamily.body,
            fontSize: 13,
            textAlign: "center",
          }}
        >
          {emptyNote ??
            "Abra seus jogos na aba Troféus para amostrar e montar o pódio dos 3 troféus mais raros."}
        </Text>
      </GlassCard>
    );
  }

  const first = items[0];
  const second = items[1];
  const third = items[2];

  const slots: readonly {
    readonly rank: 1 | 2 | 3;
    readonly item: PodiumTrophyItem | undefined;
    readonly height: number;
    readonly medalColor: string;
  }[] = [
    { rank: 2, item: second, height: 84, medalColor: theme.colors.trophy.silver },
    { rank: 1, item: first, height: 108, medalColor: theme.colors.trophy.gold },
    { rank: 3, item: third, height: 70, medalColor: theme.colors.trophy.bronze },
  ];

  return (
    <GlassCard padding={theme.spacing[4]}>
      <View style={styles.row}>
        {slots.map((slot) => (
          <View key={slot.rank} style={styles.column}>
            {slot.item ? (
              <View style={styles.trophyHeader}>
                <View
                  style={[
                    styles.iconPill,
                    {
                      backgroundColor: theme.colors.trophyChipBg,
                      borderColor: slot.medalColor,
                    },
                  ]}
                >
                  <TrophyIcon type={slot.item.type} size={slot.rank === 1 ? 26 : 22} />
                </View>
                <Text
                  numberOfLines={2}
                  style={{
                    color: theme.colors.text.primary,
                    fontFamily: theme.typography.fontFamily.bodySemiBold,
                    fontSize: 11,
                    textAlign: "center",
                  }}
                >
                  {slot.item.title}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{
                    color: theme.colors.brand.accent,
                    fontFamily: theme.typography.fontFamily.display,
                    fontSize: 12,
                  }}
                >
                  {slot.item.rarityPercent.toFixed(1)}%
                </Text>
              </View>
            ) : (
              <View style={styles.trophyHeader}>
                <Text
                  style={{
                    color: theme.colors.text.muted,
                    fontFamily: theme.typography.fontFamily.bodyMedium,
                    fontSize: 11,
                  }}
                >
                  —
                </Text>
              </View>
            )}

            <View
              style={[
                styles.pedestal,
                {
                  height: slot.height,
                  backgroundColor:
                    slot.rank === 1
                      ? theme.colors.surface.level3
                      : theme.colors.surface.level2,
                  borderColor: slot.medalColor,
                  borderTopLeftRadius: theme.radius.md,
                  borderTopRightRadius: theme.radius.md,
                },
              ]}
            >
              <Text
                style={{
                  color: slot.medalColor,
                  fontFamily: theme.typography.fontFamily.display,
                  fontSize: slot.rank === 1 ? 22 : 18,
                }}
              >
                #{slot.rank}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 10,
    paddingTop: 6,
  },
  column: {
    flex: 1,
    alignItems: "center",
    gap: 8,
  },
  trophyHeader: {
    alignItems: "center",
    gap: 4,
    minHeight: 74,
    justifyContent: "flex-end",
  },
  iconPill: {
    width: 44,
    height: 44,
    borderRadius: 999,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  pedestal: {
    width: "100%",
    borderWidth: 1.5,
    borderBottomWidth: 0,
    alignItems: "center",
    justifyContent: "center",
  },
});
