import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AlertCircle, CheckSquare, Clock, Gauge, Square } from "lucide-react-native";
import { useTheme } from "@beplatinum/design-tokens";
import { EmptyState, FilterChip, Header, ProgressBar, TrophyIcon } from "@/components";
import { loadDevMocks } from "@/mocks/dev-only";
import type { RoadmapItemMock } from "@/mocks/types";

type SortMode = "easiest" | "fastest" | "closest";

export function RoadmapScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const [sortBy, setSortBy] = useState<SortMode>("easiest");
  const [items, setItems] = useState<readonly RoadmapItemMock[]>(
    () => loadDevMocks()?.roadmapItems ?? [],
  );

  const sortedItems = useMemo(() => {
    const copy = [...items];
    if (sortBy === "easiest") return copy.sort((a, b) => a.difficulty - b.difficulty);
    if (sortBy === "fastest") return copy.sort((a, b) => a.estimatedHours - b.estimatedHours);
    return copy.sort((a, b) => b.progressPercent - a.progressPercent);
  }, [items, sortBy]);

  const toggleStep = (roadmapId: string, stepId: string) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== roadmapId) return item;
        const nextSteps = item.steps.map((s) =>
          s.id === stepId ? { ...s, completed: !s.completed } : s,
        );
        return { ...item, steps: nextSteps };
      }),
    );
  };

  const updateNotes = (roadmapId: string, notes: string) => {
    setItems((prev) => prev.map((item) => (item.id === roadmapId ? { ...item, notes } : item)));
  };

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.colors.background.primary, paddingTop: insets.top },
      ]}
    >
      <Header title="Roadmap & Backlog" subtitle="Planeje sua próxima platina" />

      <ScrollView
        contentContainerStyle={{
          padding: theme.spacing[4],
          gap: theme.spacing[4],
          paddingBottom: theme.spacing[8],
        }}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: theme.spacing[2] }}
        >
          <FilterChip
            label="Mais fácil de platinar"
            selected={sortBy === "easiest"}
            onPress={() => setSortBy("easiest")}
          />
          <FilterChip
            label="Menor tempo"
            selected={sortBy === "fastest"}
            onPress={() => setSortBy("fastest")}
          />
          <FilterChip
            label="Mais perto (100%)"
            selected={sortBy === "closest"}
            onPress={() => setSortBy("closest")}
          />
        </ScrollView>

        {sortedItems.length === 0 ? (
          <EmptyState
            title="Nenhum roadmap salvo ainda"
            description="Adicione jogos a partir da aba Troféus para planejar checklists e anotações de platina."
          />
        ) : (
          sortedItems.map((item) => {
          const completedSteps = item.steps.filter((s) => s.completed).length;
          const checklistProgress =
            item.steps.length > 0 ? Math.round((completedSteps / item.steps.length) * 100) : 0;

          return (
            <View
              key={item.id}
              style={[
                styles.card,
                {
                  backgroundColor: theme.colors.surface.level1,
                  borderColor: theme.colors.border.luminous,
                  borderRadius: theme.radius.lg,
                  padding: theme.spacing[4],
                  gap: theme.spacing[3],
                },
                theme.shadows.card,
              ]}
            >
              <View style={styles.cardHeader}>
                <Text
                  style={{
                    flex: 1,
                    color: theme.colors.text.primary,
                    fontFamily: theme.typography.fontFamily.display,
                    fontSize: theme.typography.scale.h2.fontSize,
                  }}
                >
                  {item.gameTitle}
                </Text>
                <View
                  style={[
                    styles.platformTag,
                    {
                      backgroundColor: theme.colors.surface.level3,
                      borderColor: theme.colors.border.subtle,
                      borderRadius: theme.radius.xs,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: theme.colors.text.primary,
                      fontFamily: theme.typography.fontFamily.bodySemiBold,
                      fontSize: 11,
                    }}
                  >
                    {item.platform}
                  </Text>
                </View>
              </View>

              <View style={styles.metricsRow}>
                <View style={styles.metricPill}>
                  <Gauge size={15} color={theme.colors.brand.accent} />
                  <Text
                    style={{
                      color: theme.colors.text.secondary,
                      fontFamily: theme.typography.fontFamily.bodySemiBold,
                      fontSize: 12,
                    }}
                  >
                    Dificuldade {item.difficulty}/10
                  </Text>
                </View>
                <View style={styles.metricPill}>
                  <Clock size={15} color={theme.colors.trophy.gold} />
                  <Text
                    style={{
                      color: theme.colors.text.secondary,
                      fontFamily: theme.typography.fontFamily.bodySemiBold,
                      fontSize: 12,
                    }}
                  >
                    ~{item.estimatedHours}h restantes
                  </Text>
                </View>
              </View>

              <ProgressBar
                progress={checklistProgress}
                label={`Checklist (${completedSteps}/${item.steps.length})`}
                variant={item.progressPercent >= 80 ? "almostPlatinum" : "default"}
              />

              {item.missableAlert ? (
                <View
                  style={[
                    styles.alertBox,
                    {
                      backgroundColor: theme.colors.semantic.warningSoft,
                      borderColor: theme.colors.semantic.warning,
                      borderRadius: theme.radius.sm,
                    },
                  ]}
                >
                  <AlertCircle size={16} color={theme.colors.semantic.warningText} />
                  <Text
                    style={{
                      flex: 1,
                      color: theme.colors.semantic.warningText,
                      fontFamily: theme.typography.fontFamily.bodyMedium,
                      fontSize: 12,
                    }}
                  >
                    Troféu perdível: {item.missableAlert}
                  </Text>
                </View>
              ) : null}

              <View style={{ gap: theme.spacing[2] }}>
                {item.steps.map((step) => (
                  <Pressable
                    key={step.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: step.completed }}
                    accessibilityLabel={step.label}
                    onPress={() => toggleStep(item.id, step.id)}
                    style={[
                      styles.stepRow,
                      {
                        backgroundColor: theme.colors.surface.level2,
                        borderColor: step.completed
                          ? theme.colors.semantic.success
                          : theme.colors.border.subtle,
                        borderRadius: theme.radius.sm,
                      },
                    ]}
                  >
                    {step.completed ? (
                      <CheckSquare size={20} color={theme.colors.semantic.successText} />
                    ) : (
                      <Square size={20} color={theme.colors.text.muted} />
                    )}
                    <TrophyIcon type={step.trophyType} size={18} locked={!step.completed} />
                    <Text
                      style={{
                        flex: 1,
                        color: step.completed ? theme.colors.text.muted : theme.colors.text.primary,
                        fontFamily: theme.typography.fontFamily.body,
                        fontSize: 13,
                        textDecorationLine: step.completed ? "line-through" : "none",
                      }}
                    >
                      {step.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View style={{ gap: 6 }}>
                <Text
                  style={{
                    color: theme.colors.text.muted,
                    fontFamily: theme.typography.fontFamily.bodySemiBold,
                    fontSize: 12,
                  }}
                >
                  Anotações do caçador
                </Text>
                <TextInput
                  multiline
                  maxLength={1000}
                  spellCheck={false}
                  value={item.notes}
                  onChangeText={(txt) => updateNotes(item.id, txt)}
                  placeholder="Escreva lembretes para sua platina..."
                  placeholderTextColor={theme.colors.text.muted}
                  accessibilityLabel={`Notas para ${item.gameTitle}`}
                  style={[
                    styles.notesInput,
                    {
                      backgroundColor: theme.colors.surface.level2,
                      borderColor: theme.colors.border.subtle,
                      borderRadius: theme.radius.sm,
                      color: theme.colors.text.primary,
                      fontFamily: theme.typography.fontFamily.body,
                      fontSize: 13,
                    },
                  ]}
                />
              </View>
            </View>
          );
        })
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  card: {
    borderWidth: 1,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  platformTag: {
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  metricsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  metricPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  alertBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    padding: 10,
  },
  stepRow: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  notesInput: {
    borderWidth: 1,
    minHeight: 56,
    padding: 10,
    textAlignVertical: "top",
  },
});
