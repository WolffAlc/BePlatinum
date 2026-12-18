import React, { useCallback, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import {
  CheckSquare,
  Clock,
  Download,
  Gauge,
  Plus,
  ShieldAlert,
  Square,
  Trash2,
  Upload,
} from "lucide-react-native";
import type { BacklogItem, BacklogStatus, Platform as GamePlatform } from "@beplatinum/shared";
import { useTheme } from "@beplatinum/design-tokens";
import {
  Button,
  EmptyState,
  FilterChip,
  GlassCard,
  GradientButton,
  Header,
  PlatinumUnlockAnimation,
  ProgressBar,
  ProgressRing,
  TrophyIcon,
} from "@/components";
import { triggerHaptic } from "@/core/haptics";
import { exportBacklogBackup, importBacklogBackup } from "@/core/storage/backlog-backup";
import { backlogStorage } from "@/core/storage/backlog-db";

type SortMode = "easiest" | "fastest" | "closest";

const STATUS_LABELS: Record<BacklogStatus, string> = {
  planned: "Planejado",
  in_progress: "Em progresso",
  platinum: "Platinado",
  paused: "Pausado",
};

const STATUS_ORDER: readonly BacklogStatus[] = ["planned", "in_progress", "platinum", "paused"];

export function RoadmapScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

  const [items, setItems] = useState<readonly BacklogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState<SortMode>("easiest");
  const [statusFilter, setStatusFilter] = useState<"all" | BacklogStatus>("all");

  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newPlatform, setNewPlatform] = useState<GamePlatform>("PS5");
  const [newDifficulty, setNewDifficulty] = useState("3");
  const [newHours, setNewHours] = useState("25");
  const [formError, setFormError] = useState<string | null>(null);

  const [stepDrafts, setStepDrafts] = useState<Record<string, string>>({});
  const [feedbackMessage, setFeedbackMessage] = useState<{
    readonly ok: boolean;
    readonly text: string;
  } | null>(null);
  const [confirmClearVisible, setConfirmClearVisible] = useState(false);
  const [platinumCelebration, setPlatinumCelebration] = useState<{
    readonly visible: boolean;
    readonly gameTitle: string;
  }>({ visible: false, gameTitle: "" });

  const reloadItems = useCallback(async () => {
    try {
      const list = await backlogStorage.listItems();
      setItems(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void reloadItems();
    }, [reloadItems]),
  );

  const visibleItems = useMemo(() => {
    const filtered =
      statusFilter === "all" ? [...items] : items.filter((item) => item.status === statusFilter);
    if (sortBy === "easiest") return filtered.sort((a, b) => a.difficulty - b.difficulty);
    if (sortBy === "fastest") return filtered.sort((a, b) => a.estimatedHours - b.estimatedHours);
    return filtered.sort((a, b) => b.progressPercent - a.progressPercent);
  }, [items, sortBy, statusFilter]);

  const handleCreateItem = async () => {
    const cleanTitle = newTitle.trim();
    if (cleanTitle.length < 2) {
      void triggerHaptic("warning");
      setFormError("Informe o nome do jogo (mínimo 2 caracteres).");
      return;
    }
    const diffNum = Math.max(1, Math.min(5, Number(newDifficulty) || 3));
    const hoursNum = Math.max(0, Math.min(1000, Number(newHours) || 25));
    setFormError(null);

    const created = await backlogStorage.createItem({
      gameTitle: cleanTitle,
      platform: newPlatform,
      status: "planned",
      difficulty: diffNum,
      estimatedHours: hoursNum,
      progressPercent: 0,
      steps: [{ title: "Concluir troféus principais", trophyType: "platinum" }],
    });
    await triggerHaptic("success");
    setItems((prev) => [created, ...prev]);
    setNewTitle("");
    setShowAddForm(false);
    setFeedbackMessage({ ok: true, text: `${created.gameTitle} salvo no aparelho.` });
  };

  const handleChangeStatus = async (item: BacklogItem, nextStatus: BacklogStatus) => {
    const nextProgress = nextStatus === "platinum" ? 100 : item.progressPercent;
    await backlogStorage.updateItemFields(item.id, {
      status: nextStatus,
      progressPercent: nextProgress,
    });
    setItems((prev) =>
      prev.map((row) =>
        row.id === item.id ? { ...row, status: nextStatus, progressPercent: nextProgress } : row,
      ),
    );
    if (nextStatus === "platinum") {
      await triggerHaptic("success");
      setPlatinumCelebration({ visible: true, gameTitle: item.gameTitle });
    } else {
      await triggerHaptic("light");
    }
  };

  const handleToggleStep = async (itemId: string, stepId: string, current: boolean) => {
    const nextCompleted = !current;
    await backlogStorage.toggleStep(itemId, stepId, nextCompleted);
    await triggerHaptic("light");
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const nextSteps = item.steps.map((s) =>
          s.id === stepId ? { ...s, completed: nextCompleted } : s,
        );
        const doneCount = nextSteps.filter((s) => s.completed).length;
        const pct =
          nextSteps.length > 0 ? Math.round((doneCount / nextSteps.length) * 100) : item.progressPercent;
        void backlogStorage.updateItemFields(item.id, { progressPercent: pct });
        return { ...item, steps: nextSteps, progressPercent: pct };
      }),
    );
  };

  const handleAddStep = async (itemId: string) => {
    const draft = (stepDrafts[itemId] ?? "").trim();
    if (!draft) return;
    const created = await backlogStorage.addStep(itemId, draft, "gold");
    await triggerHaptic("light");
    setStepDrafts((prev) => ({ ...prev, [itemId]: "" }));
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId ? { ...item, steps: [...item.steps, created] } : item,
      ),
    );
  };

  const handleUpdateNotes = async (itemId: string, notes: string) => {
    setItems((prev) => prev.map((item) => (item.id === itemId ? { ...item, notes } : item)));
    await backlogStorage.updateItemFields(itemId, { notes });
  };

  const handleDeleteItem = async (itemId: string) => {
    await backlogStorage.deleteItem(itemId);
    await triggerHaptic("medium");
    setItems((prev) => prev.filter((item) => item.id !== itemId));
  };

  const handleExport = async () => {
    const res = await exportBacklogBackup(items);
    if (res.ok) {
      await triggerHaptic("success");
      setFeedbackMessage({
        ok: true,
        text: `Backup exportado com ${res.count} jogo(s). Lembrete: o arquivo contém suas notas.`,
      });
    } else {
      await triggerHaptic("warning");
      setFeedbackMessage({ ok: false, text: res.error });
    }
  };

  const handleImport = async () => {
    const res = await importBacklogBackup();
    if (!res.ok) {
      if (res.canceled) return;
      await triggerHaptic("warning");
      setFeedbackMessage({ ok: false, text: res.error ?? "Falha ao importar backup." });
      return;
    }
    try {
      await backlogStorage.replaceAllFromBackup(res.items);
      await triggerHaptic("success");
      await reloadItems();
      setFeedbackMessage({
        ok: true,
        text: `Backup importado e validado: ${res.count} jogo(s) restaurados.`,
      });
    } catch {
      await triggerHaptic("warning");
      setFeedbackMessage({
        ok: false,
        text: "Erro ao gravar os itens importados no banco local.",
      });
    }
  };

  const handleConfirmClearAll = async () => {
    await backlogStorage.clearAll();
    await triggerHaptic("warning");
    setItems([]);
    setConfirmClearVisible(false);
    setFeedbackMessage({ ok: true, text: "Todos os dados locais do Backlog foram apagados." });
  };

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.colors.background.primary, paddingTop: insets.top },
      ]}
    >
      <LinearGradient
        colors={theme.gradients.ambientTop}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={styles.topBackdrop}
      />

      <Header
        title="Roadmap & Backlog"
        subtitle="Salvo localmente neste aparelho"
        rightSlot={
          showAddForm ? (
            <Button
              testID="backlog-add-toggle"
              label="Fechar"
              variant="secondary"
              onPress={() => setShowAddForm(false)}
            />
          ) : (
            <GradientButton
              testID="backlog-add-toggle"
              label="+ Jogo"
              onPress={() => setShowAddForm(true)}
            />
          )
        }
      />

      <ScrollView
        contentContainerStyle={{
          padding: theme.spacing[4],
          gap: theme.spacing[4],
          paddingBottom: 112,
        }}
      >
        {/* Aviso de Privacidade Local & Backup */}
        <GlassCard
          testID="backlog-privacy-notice"
          variant="subtle"
          padding={theme.spacing[3]}
          contentStyle={{ gap: theme.spacing[2] }}
        >
          <View style={styles.noticeHeader}>
            <ShieldAlert size={16} color={theme.colors.brand.accent} />
            <Text
              style={{
                flex: 1,
                color: theme.colors.text.secondary,
                fontFamily: theme.typography.fontFamily.body,
                fontSize: 12,
                lineHeight: 17,
              }}
            >
              Backlog guardado apenas neste aparelho (SQLite local sem criptografia). O arquivo de
              backup exportado contém suas anotações pessoais.
            </Text>
          </View>
          <View style={styles.backupActions}>
            <Button
              testID="backlog-export-button"
              label="Exportar"
              variant="secondary"
              onPress={() => void handleExport()}
              disabled={items.length === 0}
              leftIcon={<Upload size={14} color={theme.colors.text.primary} />}
            />
            <Button
              testID="backlog-import-button"
              label="Importar"
              variant="secondary"
              onPress={() => void handleImport()}
              leftIcon={<Download size={14} color={theme.colors.text.primary} />}
            />
            <Button
              testID="backlog-clear-all-button"
              label="Apagar tudo"
              variant="ghost"
              onPress={() => setConfirmClearVisible(true)}
              disabled={items.length === 0}
              leftIcon={<Trash2 size={14} color={theme.colors.semantic.errorText} />}
            />
          </View>
        </GlassCard>

        {feedbackMessage ? (
          <View
            testID="backlog-feedback-banner"
            style={[
              styles.feedbackBox,
              {
                backgroundColor: feedbackMessage.ok
                  ? theme.colors.semantic.successSoft
                  : theme.colors.semantic.errorSoft,
                borderColor: feedbackMessage.ok
                  ? theme.colors.semantic.success
                  : theme.colors.semantic.error,
                borderRadius: theme.radius.sm,
              },
            ]}
          >
            <Text
              style={{
                color: feedbackMessage.ok
                  ? theme.colors.semantic.successText
                  : theme.colors.semantic.errorText,
                fontFamily: theme.typography.fontFamily.bodyMedium,
                fontSize: 12,
              }}
            >
              {feedbackMessage.text}
            </Text>
          </View>
        ) : null}

        {/* Formulário de criação */}
        {showAddForm ? (
          <GlassCard
            testID="backlog-add-form"
            variant="glass"
            padding={theme.spacing[4]}
            contentStyle={{ gap: theme.spacing[3] }}
          >
            <Text
              style={{
                color: theme.colors.text.primary,
                fontFamily: theme.typography.fontFamily.display,
                fontSize: theme.typography.scale.h3.fontSize,
              }}
            >
              Novo jogo no Backlog
            </Text>

            <TextInput
              testID="backlog-new-title-input"
              value={newTitle}
              onChangeText={setNewTitle}
              maxLength={140}
              placeholder="Nome do jogo (ex.: Astro Bot)"
              placeholderTextColor={theme.colors.text.muted}
              style={[
                styles.input,
                {
                  backgroundColor: theme.colors.surface.level2,
                  borderColor: theme.colors.border.subtle,
                  borderRadius: theme.radius.sm,
                  color: theme.colors.text.primary,
                  fontFamily: theme.typography.fontFamily.body,
                },
              ]}
            />

            <View style={{ flexDirection: "row", gap: theme.spacing[2] }}>
              {(["PS5", "PS4"] as const).map((plat) => (
                <FilterChip
                  key={plat}
                  label={plat}
                  selected={newPlatform === plat}
                  onPress={() => setNewPlatform(plat)}
                />
              ))}
            </View>

            <View style={{ flexDirection: "row", gap: theme.spacing[3] }}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text
                  style={{
                    color: theme.colors.text.muted,
                    fontFamily: theme.typography.fontFamily.bodySemiBold,
                    fontSize: 12,
                  }}
                >
                  Dificuldade (1–5)
                </Text>
                <TextInput
                  testID="backlog-new-difficulty-input"
                  value={newDifficulty}
                  onChangeText={setNewDifficulty}
                  keyboardType="numeric"
                  maxLength={1}
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.colors.surface.level2,
                      borderColor: theme.colors.border.subtle,
                      borderRadius: theme.radius.sm,
                      color: theme.colors.text.primary,
                      fontFamily: theme.typography.fontFamily.body,
                    },
                  ]}
                />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text
                  style={{
                    color: theme.colors.text.muted,
                    fontFamily: theme.typography.fontFamily.bodySemiBold,
                    fontSize: 12,
                  }}
                >
                  Horas estimadas
                </Text>
                <TextInput
                  testID="backlog-new-hours-input"
                  value={newHours}
                  onChangeText={setNewHours}
                  keyboardType="numeric"
                  maxLength={4}
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.colors.surface.level2,
                      borderColor: theme.colors.border.subtle,
                      borderRadius: theme.radius.sm,
                      color: theme.colors.text.primary,
                      fontFamily: theme.typography.fontFamily.body,
                    },
                  ]}
                />
              </View>
            </View>

            {formError ? (
              <Text
                style={{
                  color: theme.colors.semantic.errorText,
                  fontFamily: theme.typography.fontFamily.bodyMedium,
                  fontSize: 12,
                }}
              >
                {formError}
              </Text>
            ) : null}

            <GradientButton
              testID="backlog-save-new-button"
              label="Salvar no aparelho"
              onPress={() => void handleCreateItem()}
              fullWidth
            />
          </GlassCard>
        ) : null}

        {/* Filtros de ordenação e status */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: theme.spacing[2] }}
        >
          <FilterChip
            label="Mais fácil"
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

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: theme.spacing[2] }}
        >
          <FilterChip
            label="Todos status"
            selected={statusFilter === "all"}
            onPress={() => setStatusFilter("all")}
          />
          {STATUS_ORDER.map((st) => (
            <FilterChip
              key={st}
              label={STATUS_LABELS[st]}
              selected={statusFilter === st}
              onPress={() => setStatusFilter(st)}
            />
          ))}
        </ScrollView>

        {loading ? (
          <EmptyState
            title="Carregando backlog local..."
            description="Lendo seus planejamentos salvos neste aparelho."
          />
        ) : visibleItems.length === 0 ? (
          <EmptyState
            testID="backlog-empty-state"
            variant="empty"
            title="Nenhum jogo salvo ainda"
            description="Toque em '+ Jogo' acima ou adicione direto pelo detalhe de um jogo na aba Troféus."
            actionLabel="Adicionar primeiro jogo"
            onAction={() => setShowAddForm(true)}
          />
        ) : (
          visibleItems.map((item) => {
            const completedSteps = item.steps.filter((s) => s.completed).length;
            const checklistProgress =
              item.steps.length > 0
                ? Math.round((completedSteps / item.steps.length) * 100)
                : item.progressPercent;

            return (
              <GlassCard
                key={item.id}
                testID={`backlog-card-${item.id}`}
                variant="subtle"
                disableBlur
                padding={theme.spacing[4]}
                contentStyle={{ gap: theme.spacing[3] }}
                style={
                  item.status === "platinum"
                    ? { borderColor: theme.colors.trophy.platinum }
                    : undefined
                }
              >
                <View style={styles.cardHeader}>
                  <ProgressRing
                    progress={checklistProgress}
                    size={46}
                    strokeWidth={4}
                    almostPlatinum={checklistProgress >= 80 && checklistProgress < 100}
                  />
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
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remover ${item.gameTitle}`}
                    onPress={() => void handleDeleteItem(item.id)}
                    style={styles.iconButton}
                  >
                    <Trash2 size={16} color={theme.colors.text.muted} />
                  </Pressable>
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
                      Dificuldade {item.difficulty}/5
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
                      ~{item.estimatedHours}h
                    </Text>
                  </View>
                </View>

                {/* Status selector */}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: theme.spacing[2] }}
                >
                  {STATUS_ORDER.map((st) => (
                    <FilterChip
                      key={st}
                      label={STATUS_LABELS[st]}
                      selected={item.status === st}
                      onPress={() => void handleChangeStatus(item, st)}
                    />
                  ))}
                </ScrollView>

                <ProgressBar
                  progress={checklistProgress}
                  label={`Checklist (${completedSteps}/${item.steps.length})`}
                  variant={checklistProgress >= 80 && checklistProgress < 100 ? "almostPlatinum" : "default"}
                />

                <View style={{ gap: theme.spacing[2] }}>
                  {item.steps.map((step) => (
                    <Pressable
                      key={step.id}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: step.completed }}
                      accessibilityLabel={step.title}
                      onPress={() => void handleToggleStep(item.id, step.id, step.completed)}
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
                          color: step.completed
                            ? theme.colors.text.muted
                            : theme.colors.text.primary,
                          fontFamily: theme.typography.fontFamily.body,
                          fontSize: 13,
                          textDecorationLine: step.completed ? "line-through" : "none",
                        }}
                      >
                        {step.title}
                      </Text>
                    </Pressable>
                  ))}

                  <View style={styles.addStepRow}>
                    <TextInput
                      value={stepDrafts[item.id] ?? ""}
                      onChangeText={(txt) =>
                        setStepDrafts((prev) => ({ ...prev, [item.id]: txt }))
                      }
                      maxLength={120}
                      placeholder="Adicionar etapa ou troféu..."
                      placeholderTextColor={theme.colors.text.muted}
                      onSubmitEditing={() => void handleAddStep(item.id)}
                      style={[
                        styles.input,
                        {
                          flex: 1,
                          backgroundColor: theme.colors.surface.level2,
                          borderColor: theme.colors.border.subtle,
                          borderRadius: theme.radius.sm,
                          color: theme.colors.text.primary,
                          fontFamily: theme.typography.fontFamily.body,
                        },
                      ]}
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Adicionar etapa ao checklist"
                      onPress={() => void handleAddStep(item.id)}
                      style={[
                        styles.addStepBtn,
                        {
                          backgroundColor: theme.colors.surface.level2,
                          borderColor: theme.colors.border.subtle,
                          borderRadius: theme.radius.sm,
                        },
                      ]}
                    >
                      <Plus size={18} color={theme.colors.brand.accent} />
                    </Pressable>
                  </View>
                </View>

                <View style={{ gap: 6 }}>
                  <Text
                    style={{
                      color: theme.colors.text.muted,
                      fontFamily: theme.typography.fontFamily.bodySemiBold,
                      fontSize: 12,
                    }}
                  >
                    Anotações pessoais (somente no aparelho)
                  </Text>
                  <TextInput
                    multiline
                    maxLength={2000}
                    spellCheck={false}
                    value={item.notes}
                    onChangeText={(txt) => void handleUpdateNotes(item.id, txt)}
                    placeholder="Escreva lembretes, rotas de guia ou troféus perdíveis..."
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
              </GlassCard>
            );
          })
        )}
      </ScrollView>

      <Modal
        visible={confirmClearVisible}
        transparent
        animationType="none"
        onRequestClose={() => setConfirmClearVisible(false)}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: theme.colors.background.scrim }]}>
          <View
            testID="backlog-confirm-clear-modal"
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.colors.surface.level2,
                borderColor: theme.colors.semantic.error,
                borderRadius: theme.radius.lg,
                padding: theme.spacing[5],
                gap: theme.spacing[3],
              },
            ]}
          >
            <Text
              style={{
                color: theme.colors.text.primary,
                fontFamily: theme.typography.fontFamily.display,
                fontSize: theme.typography.scale.h2.fontSize,
              }}
            >
              Apagar todo o Backlog?
            </Text>
            <Text
              style={{
                color: theme.colors.text.secondary,
                fontFamily: theme.typography.fontFamily.body,
                fontSize: 13,
                lineHeight: 19,
              }}
            >
              Isso remove permanentemente todos os jogos, checklists e notas salvos neste aparelho.
            </Text>
            <View style={{ flexDirection: "row", gap: theme.spacing[2] }}>
              <View style={{ flex: 1 }}>
                <Button
                  label="Cancelar"
                  variant="secondary"
                  onPress={() => setConfirmClearVisible(false)}
                  fullWidth
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  testID="backlog-confirm-clear-yes"
                  label="Apagar tudo"
                  onPress={() => void handleConfirmClearAll()}
                  fullWidth
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>

      <PlatinumUnlockAnimation
        visible={platinumCelebration.visible}
        trophyTitle="Platina Conquistada"
        gameTitle={platinumCelebration.gameTitle}
        onClose={() => setPlatinumCelebration({ visible: false, gameTitle: "" })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topBackdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 170,
  },
  noticeHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  backupActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  feedbackBox: {
    borderWidth: 1,
    padding: 10,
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
  iconButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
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
  stepRow: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  addStepRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  addStepBtn: {
    width: 44,
    height: 44,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  input: {
    borderWidth: 1,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
  },
  notesInput: {
    borderWidth: 1,
    minHeight: 56,
    padding: 10,
    textAlignVertical: "top",
  },
  modalBackdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  modalCard: {
    width: "100%",
    maxWidth: 360,
    borderWidth: 1.5,
  },
});
