import type { SQLiteDatabase } from 'expo-sqlite';
import { DatabaseSync } from 'node:sqlite';

/**
 * Stand-in for the Expo function of the same name, backed by real SQLite in Node. Use it with
 * `jest.mock('expo-sqlite', () => jest.requireActual('<path>/nodeSqlite'))`.
 */
export function openDatabaseAsync(filename: string): Promise<SQLiteDatabase> {
  return Promise.resolve().then(() => {
    const sqlite = new DatabaseSync(filename);
    const run = <Result>(action: () => Result) => Promise.resolve().then(action);
    const bridge = {
      execAsync: (sql: string) => run(() => sqlite.exec(sql)),
      getAllAsync: (sql: string, ...values: (string | number)[]) =>
        run(() => sqlite.prepare(sql).all(...values)),
      getFirstAsync: (sql: string, ...values: (string | number)[]) =>
        run(() => sqlite.prepare(sql).get(...values) ?? null),
      runAsync: (sql: string, ...values: (string | number)[]) =>
        run(() => sqlite.prepare(sql).run(...values)),
      closeAsync: () => run(() => sqlite.close()),
    };
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- The bridge implements only the Expo methods and positional bindings that ManifestDatabase uses.
    return bridge as unknown as SQLiteDatabase;
  });
}
