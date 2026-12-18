import { Platform } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import {
  BACKLOG_BACKUP_MAX_BYTES,
  BacklogBackupV1Schema,
  parseBacklogBackupJson,
  type BacklogBackupV1,
  type BacklogItem,
} from "@beplatinum/shared";

export type BackupExportResult =
  | { readonly ok: true; readonly count: number; readonly via: "share" | "web-download" }
  | { readonly ok: false; readonly error: string };

export type BackupImportResult =
  | { readonly ok: true; readonly count: number; readonly items: readonly BacklogItem[] }
  | { readonly ok: false; readonly canceled?: boolean; readonly error?: string };

export function serializeBacklogBackup(items: readonly BacklogItem[]): string {
  const payload: BacklogBackupV1 = {
    schemaVersion: 1,
    app: "beplatinum",
    exportedAt: new Date().toISOString(),
    items: [...items],
  };
  BacklogBackupV1Schema.parse(payload);
  return JSON.stringify(payload, null, 2);
}

export async function exportBacklogBackup(
  items: readonly BacklogItem[],
): Promise<BackupExportResult> {
  try {
    const serialized = serializeBacklogBackup(items);
    if (new TextEncoder().encode(serialized).byteLength > BACKLOG_BACKUP_MAX_BYTES) {
      return {
        ok: false,
        error: "Backup excedeu o limite de 512 KB. Reduza notas muito longas antes de exportar.",
      };
    }

    if (Platform.OS === "web") {
      if (typeof document !== "undefined" && typeof Blob !== "undefined") {
        const blob = new Blob([serialized], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `beplatinum-backlog-v1.json`;
        anchor.click();
        URL.revokeObjectURL(url);
        return { ok: true, count: items.length, via: "web-download" };
      }
      return { ok: false, error: "Exportação de arquivo indisponível neste navegador." };
    }

    const file = new File(Paths.cache, `beplatinum-backlog-${Date.now()}.json`);
    try {
      file.create({ overwrite: true });
      await file.write(serialized);

      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        return { ok: false, error: "Compartilhamento de arquivo não disponível neste aparelho." };
      }

      await Sharing.shareAsync(file.uri, {
        mimeType: "application/json",
        dialogTitle: "Exportar backup do Backlog (contém suas notas)",
      });

      return { ok: true, count: items.length, via: "share" };
    } finally {
      try {
        if (file.exists) file.delete();
      } catch {
        // Ignora erro na remoção do arquivo temporário de cache
      }
    }
  } catch {
    return { ok: false, error: "Não foi possível exportar o backup local." };
  }
}

export async function importBacklogBackup(): Promise<BackupImportResult> {
  try {
    const picked = await DocumentPicker.getDocumentAsync({
      type: ["application/json", "text/plain"],
      copyToCacheDirectory: true,
      multiple: false,
    });

    if (picked.canceled || !picked.assets || picked.assets.length === 0) {
      return { ok: false, canceled: true };
    }

    const asset = picked.assets[0];
    if (!asset) {
      return { ok: false, canceled: true };
    }

    if (typeof asset.size === "number" && asset.size > BACKLOG_BACKUP_MAX_BYTES) {
      return {
        ok: false,
        error: "Arquivo selecionado excede o limite de 512 KB.",
      };
    }

    let rawText: string;
    if (Platform.OS === "web" && asset.file) {
      rawText = await asset.file.text();
    } else {
      const pickedFile = new File(asset.uri);
      rawText = await pickedFile.text();
    }

    const parsed = parseBacklogBackupJson(rawText);
    if (!parsed.ok) {
      return { ok: false, error: parsed.error };
    }

    return {
      ok: true,
      count: parsed.data.items.length,
      items: parsed.data.items,
    };
  } catch {
    return {
      ok: false,
      error: "Não foi possível ler ou validar o arquivo selecionado.",
    };
  }
}
