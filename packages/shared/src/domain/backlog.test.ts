import { describe, expect, it } from "vitest";
import { BACKLOG_BACKUP_MAX_BYTES, parseBacklogBackupJson } from "./backlog";

describe("parseBacklogBackupJson", () => {
  const validPayload = {
    schemaVersion: 1,
    app: "beplatinum",
    exportedAt: "2026-12-18T12:00:00.000Z",
    items: [
      {
        id: "item-1",
        titleId: "NPWR21085_00",
        gameTitle: "Grand Theft Auto VI",
        platform: "PS5",
        status: "in_progress",
        difficulty: 4,
        estimatedHours: 70,
        progressPercent: 82,
        notes: "Faltam colecionáveis no capítulo 4",
        steps: [
          {
            id: "step-1",
            title: "Finalizar modo história",
            trophyType: "gold",
            completed: true,
            sortOrder: 0,
          },
        ],
        createdAt: "2026-12-18T12:00:00.000Z",
        updatedAt: "2026-12-18T12:00:00.000Z",
      },
    ],
  };

  it("aceita backup v1 válido", () => {
    const res = parseBacklogBackupJson(JSON.stringify(validPayload));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.items).toHaveLength(1);
      expect(res.data.items[0]?.gameTitle).toBe("Grand Theft Auto VI");
    }
  });

  it("rejeita arquivo acima do limite de 512 KB", () => {
    const oversized = JSON.stringify({
      ...validPayload,
      items: [
        {
          ...validPayload.items[0],
          notes: "a".repeat(BACKLOG_BACKUP_MAX_BYTES + 1024),
        },
      ],
    });
    const res = parseBacklogBackupJson(oversized);
    expect(res.ok).toBe(false);
  });

  it("rejeita tentativa de prototype pollution (__proto__ / constructor)", () => {
    const poisoned = '{"schemaVersion":1,"app":"beplatinum","exportedAt":"2026-12-18T12:00:00.000Z","__proto__":{"admin":true},"items":[]}';
    const res = parseBacklogBackupJson(poisoned);
    expect(res.ok).toBe(false);
  });

  it("rejeita versão de schema desconhecida", () => {
    const wrongVersion = JSON.stringify({ ...validPayload, schemaVersion: 2 });
    const res = parseBacklogBackupJson(wrongVersion);
    expect(res.ok).toBe(false);
  });

  it("rejeita campos extras (.strict()) e IDs duplicados (MOB-24-01)", () => {
    const extraField = JSON.stringify({ ...validPayload, unexpected: "payload" });
    expect(parseBacklogBackupJson(extraField).ok).toBe(false);

    const dupItems = JSON.stringify({
      ...validPayload,
      items: [validPayload.items[0], validPayload.items[0]],
    });
    expect(parseBacklogBackupJson(dupItems).ok).toBe(false);
  });
});
