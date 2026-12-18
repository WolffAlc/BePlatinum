import { z } from "zod";
import { PlatformSchema } from "./game";
import { TrophyTypeSchema } from "./trophy";

export const BACKLOG_BACKUP_MAX_BYTES = 512 * 1024;
export const BACKLOG_MAX_ITEMS = 200;
export const BACKLOG_MAX_STEPS_PER_ITEM = 100;

export const BacklogStatusSchema = z.enum(["planned", "in_progress", "platinum", "paused"]);
export type BacklogStatus = z.infer<typeof BacklogStatusSchema>;

export const BacklogStepSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    title: z.string().trim().min(1, "Título do passo é obrigatório").max(120),
    trophyType: TrophyTypeSchema,
    completed: z.boolean(),
    sortOrder: z.number().int().min(0).max(500),
  })
  .strict();
export type BacklogStep = z.infer<typeof BacklogStepSchema>;

export const BacklogItemSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    titleId: z
      .string()
      .trim()
      .regex(/^NPWR\d{5}_\d{2}$/)
      .nullable()
      .default(null),
    gameTitle: z.string().trim().min(1, "Nome do jogo é obrigatório").max(140),
    platform: PlatformSchema,
    status: BacklogStatusSchema,
    difficulty: z.number().int().min(1).max(5),
    estimatedHours: z.number().min(0).max(1000),
    progressPercent: z.number().min(0).max(100),
    notes: z.string().max(2000).default(""),
    steps: z.array(BacklogStepSchema).max(BACKLOG_MAX_STEPS_PER_ITEM),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
  })
  .strict();
export type BacklogItem = z.infer<typeof BacklogItemSchema>;

export const BacklogBackupV1Schema = z
  .object({
    schemaVersion: z.literal(1),
    app: z.literal("beplatinum"),
    exportedAt: z.string().datetime(),
    items: z.array(BacklogItemSchema).max(BACKLOG_MAX_ITEMS),
  })
  .strict();
export type BacklogBackupV1 = z.infer<typeof BacklogBackupV1Schema>;

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function hasForbiddenKeys(value: unknown, depth = 0): boolean {
  if (depth > 16 || value === null || typeof value !== "object") return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasForbiddenKeys(item, depth + 1));
  }
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_KEYS.has(key)) return true;
    if (Object.prototype.hasOwnProperty.call(obj, key) && hasForbiddenKeys(obj[key], depth + 1)) {
      return true;
    }
  }
  return false;
}

export type ParseBacklogBackupResult =
  | { readonly ok: true; readonly data: BacklogBackupV1 }
  | { readonly ok: false; readonly error: string };

/**
 * Valida backup JSON importado como dado não confiável (tamanho, poluição de protótipo, versão e schema Zod).
 */
export function parseBacklogBackupJson(rawText: string): ParseBacklogBackupResult {
  const byteLength = new TextEncoder().encode(rawText).byteLength;
  if (byteLength === 0) {
    return { ok: false, error: "Arquivo de backup vazio." };
  }
  if (byteLength > BACKLOG_BACKUP_MAX_BYTES) {
    return {
      ok: false,
      error: "Arquivo excede o limite de 512 KB permitido para importação.",
    };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    return { ok: false, error: "Arquivo JSON inválido ou corrompido." };
  }

  if (hasForbiddenKeys(parsedJson)) {
    return { ok: false, error: "Arquivo contém propriedades não permitidas." };
  }

  const parsed = BacklogBackupV1Schema.safeParse(parsedJson);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Backup incompatível com o formato BePlatinum v1.",
    };
  }

  const itemIds = new Set<string>();
  const stepIds = new Set<string>();
  for (const item of parsed.data.items) {
    if (itemIds.has(item.id)) {
      return { ok: false, error: "Backup contém IDs de jogos duplicados." };
    }
    itemIds.add(item.id);
    for (const step of item.steps) {
      if (stepIds.has(step.id)) {
        return { ok: false, error: "Backup contém IDs de etapas duplicados." };
      }
      stepIds.add(step.id);
    }
  }

  return { ok: true, data: parsed.data };
}
