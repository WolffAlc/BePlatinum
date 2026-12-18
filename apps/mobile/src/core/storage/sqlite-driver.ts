export interface BacklogDatabaseHandle {
  execAsync(source: string): Promise<void>;
  getFirstAsync<T>(source: string, params?: unknown[]): Promise<T | null>;
  getAllAsync<T>(source: string, params?: unknown[]): Promise<T[]>;
  runAsync(source: string, params?: unknown[]): Promise<unknown>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

/**
 * Fallback Web: retorna null para evitar empacotar wa-sqlite.wasm no Metro Web
 * (Web utiliza persistência via localStorage em backlog-db.ts).
 */
export async function openBacklogSqliteDb(): Promise<BacklogDatabaseHandle | null> {
  return null;
}
