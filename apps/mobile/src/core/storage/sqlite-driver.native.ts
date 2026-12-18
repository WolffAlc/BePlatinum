import * as SQLite from "expo-sqlite";
import type { BacklogDatabaseHandle } from "./sqlite-driver";

const DB_NAME = "beplatinum_backlog.db";
const SCHEMA_VERSION = 1;

let dbPromise: Promise<BacklogDatabaseHandle> | null = null;

async function runMigrations(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  const versionRow = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version");
  const currentVersion = versionRow?.user_version ?? 0;

  if (currentVersion < 1) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS backlog_items (
        id TEXT PRIMARY KEY NOT NULL,
        title_id TEXT,
        game_title TEXT NOT NULL,
        platform TEXT NOT NULL,
        status TEXT NOT NULL,
        difficulty INTEGER NOT NULL,
        estimated_hours REAL NOT NULL,
        progress_percent REAL NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS backlog_steps (
        id TEXT PRIMARY KEY NOT NULL,
        item_id TEXT NOT NULL REFERENCES backlog_items(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        trophy_type TEXT NOT NULL,
        completed INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_backlog_steps_item_id ON backlog_steps(item_id);
      PRAGMA user_version = ${SCHEMA_VERSION};
    `);
  }
}

export async function openBacklogSqliteDb(): Promise<BacklogDatabaseHandle | null> {
  if (!dbPromise) {
    dbPromise = SQLite.openDatabaseAsync(DB_NAME).then(async (db) => {
      await runMigrations(db);
      return {
        execAsync: (source) => db.execAsync(source),
        getFirstAsync: <T,>(source: string, params?: unknown[]) =>
          params ? db.getFirstAsync<T>(source, params as SQLite.SQLiteBindParams) : db.getFirstAsync<T>(source),
        getAllAsync: <T,>(source: string, params?: unknown[]) =>
          params ? db.getAllAsync<T>(source, params as SQLite.SQLiteBindParams) : db.getAllAsync<T>(source),
        runAsync: (source: string, params?: unknown[]) =>
          params ? db.runAsync(source, params as SQLite.SQLiteBindParams) : db.runAsync(source),
        withTransactionAsync: (task) => db.withTransactionAsync(task),
      };
    });
  }
  return dbPromise;
}
