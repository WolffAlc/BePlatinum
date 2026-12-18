import { Platform } from "react-native";
import {
  BACKLOG_MAX_ITEMS,
  BACKLOG_MAX_STEPS_PER_ITEM,
  BacklogItemSchema,
  type BacklogItem,
  type BacklogStatus,
  type BacklogStep,
  type Platform as GamePlatform,
  type TrophyType,
} from "@beplatinum/shared";
import { z } from "zod";
import { openBacklogSqliteDb, type BacklogDatabaseHandle } from "./sqlite-driver";

const WEB_STORAGE_KEY = "beplatinum:backlog:v1";

interface RawItemRow {
  readonly id: string;
  readonly title_id: string | null;
  readonly game_title: string;
  readonly platform: string;
  readonly status: string;
  readonly difficulty: number;
  readonly estimated_hours: number;
  readonly progress_percent: number;
  readonly notes: string;
  readonly created_at: string;
  readonly updated_at: string;
}

interface RawStepRow {
  readonly id: string;
  readonly item_id: string;
  readonly title: string;
  readonly trophy_type: string;
  readonly completed: number;
  readonly sort_order: number;
}

const webMemoryFallback = new Map<string, string>();

async function getDb(): Promise<BacklogDatabaseHandle> {
  const db = await openBacklogSqliteDb();
  if (!db) {
    throw new Error("Driver SQLite nativo indisponível nesta plataforma.");
  }
  return db;
}

function readWebItems(): BacklogItem[] {
  try {
    const raw =
      typeof globalThis.localStorage !== "undefined"
        ? globalThis.localStorage.getItem(WEB_STORAGE_KEY)
        : webMemoryFallback.get(WEB_STORAGE_KEY);
    if (!raw) return [];
    const parsed = z.array(BacklogItemSchema).safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

function writeWebItems(items: readonly BacklogItem[]): void {
  const payload = JSON.stringify(items.slice(0, BACKLOG_MAX_ITEMS));
  try {
    if (typeof globalThis.localStorage !== "undefined") {
      globalThis.localStorage.setItem(WEB_STORAGE_KEY, payload);
      return;
    }
  } catch {
    // Fallback em memória quando storage não estiver disponível
  }
  webMemoryFallback.set(WEB_STORAGE_KEY, payload);
}

function createLocalId(prefix: string): string {
  const rnd = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rnd}`;
}

export interface CreateBacklogItemInput {
  readonly titleId?: string | null;
  readonly gameTitle: string;
  readonly platform: GamePlatform;
  readonly status?: BacklogStatus;
  readonly difficulty?: number;
  readonly estimatedHours?: number;
  readonly progressPercent?: number;
  readonly notes?: string;
  readonly steps?: readonly { readonly title: string; readonly trophyType: TrophyType }[];
}

export const backlogStorage = {
  async listItems(): Promise<BacklogItem[]> {
    if (Platform.OS === "web") {
      return readWebItems();
    }

    const db = await getDb();
    const itemRows = await db.getAllAsync<RawItemRow>(
      "SELECT * FROM backlog_items ORDER BY updated_at DESC LIMIT ?",
      [BACKLOG_MAX_ITEMS],
    );
    if (itemRows.length === 0) return [];

    const stepRows = await db.getAllAsync<RawStepRow>(
      "SELECT * FROM backlog_steps ORDER BY sort_order ASC",
    );
    const stepsByItem = new Map<string, BacklogStep[]>();
    for (const row of stepRows) {
      const list = stepsByItem.get(row.item_id) ?? [];
      list.push({
        id: row.id,
        title: row.title,
        trophyType: (row.trophy_type as TrophyType) || "bronze",
        completed: row.completed === 1,
        sortOrder: row.sort_order,
      });
      stepsByItem.set(row.item_id, list);
    }

    const results: BacklogItem[] = [];
    for (const row of itemRows) {
      const candidate = BacklogItemSchema.safeParse({
        id: row.id,
        titleId: row.title_id,
        gameTitle: row.game_title,
        platform: row.platform,
        status: row.status,
        difficulty: row.difficulty,
        estimatedHours: row.estimated_hours,
        progressPercent: row.progress_percent,
        notes: row.notes,
        steps: (stepsByItem.get(row.id) ?? []).slice(0, BACKLOG_MAX_STEPS_PER_ITEM),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      });
      if (candidate.success) {
        results.push(candidate.data);
      }
    }
    return results;
  },

  async createItem(input: CreateBacklogItemInput): Promise<BacklogItem> {
    const now = new Date().toISOString();
    const itemId = createLocalId("bl");
    const steps: BacklogStep[] = (input.steps ?? [])
      .slice(0, BACKLOG_MAX_STEPS_PER_ITEM)
      .map((s, idx) => ({
        id: createLocalId("st"),
        title: s.title.trim().slice(0, 120),
        trophyType: s.trophyType,
        completed: false,
        sortOrder: idx,
      }));

    const item: BacklogItem = BacklogItemSchema.parse({
      id: itemId,
      titleId: input.titleId ?? null,
      gameTitle: input.gameTitle.trim().slice(0, 140),
      platform: input.platform,
      status: input.status ?? "planned",
      difficulty: Math.max(1, Math.min(5, Math.round(input.difficulty ?? 3))),
      estimatedHours: Math.max(0, Math.min(1000, input.estimatedHours ?? 25)),
      progressPercent: Math.max(0, Math.min(100, input.progressPercent ?? 0)),
      notes: (input.notes ?? "").slice(0, 2000),
      steps,
      createdAt: now,
      updatedAt: now,
    });

    if (Platform.OS === "web") {
      const current = readWebItems();
      writeWebItems([item, ...current]);
      return item;
    }

    const db = await getDb();
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO backlog_items
          (id, title_id, game_title, platform, status, difficulty, estimated_hours, progress_percent, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          item.id,
          item.titleId,
          item.gameTitle,
          item.platform,
          item.status,
          item.difficulty,
          item.estimatedHours,
          item.progressPercent,
          item.notes,
          item.createdAt,
          item.updatedAt,
        ],
      );
      for (const step of item.steps) {
        await db.runAsync(
          `INSERT INTO backlog_steps (id, item_id, title, trophy_type, completed, sort_order)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [step.id, item.id, step.title, step.trophyType, step.completed ? 1 : 0, step.sortOrder],
        );
      }
    });
    return item;
  },

  async updateItemFields(
    itemId: string,
    patch: {
      readonly status?: BacklogStatus;
      readonly difficulty?: number;
      readonly estimatedHours?: number;
      readonly progressPercent?: number;
      readonly notes?: string;
    },
  ): Promise<void> {
    const now = new Date().toISOString();
    if (Platform.OS === "web") {
      const items = readWebItems().map((item) =>
        item.id === itemId
          ? {
              ...item,
              ...patch,
              notes: patch.notes !== undefined ? patch.notes.slice(0, 2000) : item.notes,
              updatedAt: now,
            }
          : item,
      );
      writeWebItems(items);
      return;
    }

    const db = await getDb();
    const existing = await db.getFirstAsync<RawItemRow>(
      "SELECT * FROM backlog_items WHERE id = ?",
      [itemId],
    );
    if (!existing) return;

    await db.runAsync(
      `UPDATE backlog_items
         SET status = ?, difficulty = ?, estimated_hours = ?, progress_percent = ?, notes = ?, updated_at = ?
       WHERE id = ?`,
      [
        patch.status ?? existing.status,
        patch.difficulty !== undefined ? Math.max(1, Math.min(5, patch.difficulty)) : existing.difficulty,
        patch.estimatedHours !== undefined
          ? Math.max(0, Math.min(1000, patch.estimatedHours))
          : existing.estimated_hours,
        patch.progressPercent !== undefined
          ? Math.max(0, Math.min(100, patch.progressPercent))
          : existing.progress_percent,
        patch.notes !== undefined ? patch.notes.slice(0, 2000) : existing.notes,
        now,
        itemId,
      ],
    );
  },

  async addStep(itemId: string, title: string, trophyType: TrophyType = "gold"): Promise<BacklogStep> {
    const cleanTitle = title.trim().slice(0, 120);
    if (!cleanTitle) {
      throw new Error("Título da etapa é obrigatório.");
    }
    const now = new Date().toISOString();

    if (Platform.OS === "web") {
      const items = readWebItems();
      let created: BacklogStep | null = null;
      const updated = items.map((item) => {
        if (item.id !== itemId || item.steps.length >= BACKLOG_MAX_STEPS_PER_ITEM) return item;
        created = {
          id: createLocalId("st"),
          title: cleanTitle,
          trophyType,
          completed: false,
          sortOrder: item.steps.length,
        };
        return { ...item, steps: [...item.steps, created], updatedAt: now };
      });
      writeWebItems(updated);
      if (!created) throw new Error("Limite de etapas atingido ou jogo não encontrado.");
      return created;
    }

    const db = await getDb();
    const countRow = await db.getFirstAsync<{ cnt: number }>(
      "SELECT COUNT(*) as cnt FROM backlog_steps WHERE item_id = ?",
      [itemId],
    );
    const sortOrder = countRow?.cnt ?? 0;
    if (sortOrder >= BACKLOG_MAX_STEPS_PER_ITEM) {
      throw new Error("Limite máximo de etapas por jogo atingido.");
    }
    const step: BacklogStep = {
      id: createLocalId("st"),
      title: cleanTitle,
      trophyType,
      completed: false,
      sortOrder,
    };
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO backlog_steps (id, item_id, title, trophy_type, completed, sort_order)
         VALUES (?, ?, ?, ?, 0, ?)`,
        [step.id, itemId, step.title, step.trophyType, step.sortOrder],
      );
      await db.runAsync("UPDATE backlog_items SET updated_at = ? WHERE id = ?", [now, itemId]);
    });
    return step;
  },

  async toggleStep(itemId: string, stepId: string, completed: boolean): Promise<void> {
    const now = new Date().toISOString();
    if (Platform.OS === "web") {
      const items = readWebItems().map((item) =>
        item.id === itemId
          ? {
              ...item,
              steps: item.steps.map((s) => (s.id === stepId ? { ...s, completed } : s)),
              updatedAt: now,
            }
          : item,
      );
      writeWebItems(items);
      return;
    }

    const db = await getDb();
    await db.withTransactionAsync(async () => {
      await db.runAsync("UPDATE backlog_steps SET completed = ? WHERE id = ? AND item_id = ?", [
        completed ? 1 : 0,
        stepId,
        itemId,
      ]);
      await db.runAsync("UPDATE backlog_items SET updated_at = ? WHERE id = ?", [now, itemId]);
    });
  },

  async deleteItem(itemId: string): Promise<void> {
    if (Platform.OS === "web") {
      writeWebItems(readWebItems().filter((i) => i.id !== itemId));
      return;
    }
    const db = await getDb();
    await db.runAsync("DELETE FROM backlog_items WHERE id = ?", [itemId]);
  },

  async replaceAllFromBackup(items: readonly BacklogItem[]): Promise<void> {
    const bounded = items.slice(0, BACKLOG_MAX_ITEMS);
    if (Platform.OS === "web") {
      writeWebItems(bounded);
      return;
    }

    const db = await getDb();
    await db.withTransactionAsync(async () => {
      await db.runAsync("DELETE FROM backlog_steps");
      await db.runAsync("DELETE FROM backlog_items");
      for (const item of bounded) {
        await db.runAsync(
          `INSERT INTO backlog_items
            (id, title_id, game_title, platform, status, difficulty, estimated_hours, progress_percent, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            item.id,
            item.titleId,
            item.gameTitle,
            item.platform,
            item.status,
            item.difficulty,
            item.estimatedHours,
            item.progressPercent,
            item.notes,
            item.createdAt,
            item.updatedAt,
          ],
        );
        for (const step of item.steps.slice(0, BACKLOG_MAX_STEPS_PER_ITEM)) {
          await db.runAsync(
            `INSERT INTO backlog_steps (id, item_id, title, trophy_type, completed, sort_order)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
              step.id,
              item.id,
              step.title,
              step.trophyType,
              step.completed ? 1 : 0,
              step.sortOrder,
            ],
          );
        }
      }
    });
  },

  async clearAll(): Promise<void> {
    if (Platform.OS === "web") {
      writeWebItems([]);
      return;
    }
    const db = await getDb();
    await db.withTransactionAsync(async () => {
      await db.runAsync("DELETE FROM backlog_steps");
      await db.runAsync("DELETE FROM backlog_items");
    });
  },
};
