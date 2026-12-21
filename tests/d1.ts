import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

/**
 * A minimal D1Database over Node's built-in `node:sqlite`, so the tests run
 * the real schema, the demo seed and the Hono routes.
 */
export function createTestD1(opts: { seed?: boolean } = {}): D1Database {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  sqlite.exec(readFileSync(resolve(process.cwd(), "src/server/schema.sql"), "utf8"));
  if (opts.seed) sqlite.exec(readFileSync(resolve(process.cwd(), "demo/seed.sql"), "utf8"));

  const makeStatement = (sql: string, bound: unknown[] = []) => {
    const stmtObj = {
      bind(...values: unknown[]) {
        return makeStatement(sql, values);
      },
      async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
        const stmt = sqlite.prepare(sql);
        const row = stmt.get(...(bound as never[])) as Record<string, unknown> | undefined;
        if (!row) return null;
        if (colName) return (row[colName] as T) ?? null;
        return row as T;
      },
      async all<T = Record<string, unknown>>() {
        const stmt = sqlite.prepare(sql);
        const results = stmt.all(...(bound as never[])) as T[];
        return { results, success: true, meta: { changes: 0 } };
      },
      async run() {
        const stmt = sqlite.prepare(sql);
        const info = stmt.run(...(bound as never[]));
        return {
          results: [],
          success: true,
          meta: { changes: Number(info.changes ?? 0), last_row_id: Number(info.lastInsertRowid ?? 0) },
        };
      },
      async raw() {
        const stmt = sqlite.prepare(sql);
        return stmt.all(...(bound as never[])).map((r: unknown) => Object.values(r as Record<string, unknown>));
      },
    };
    return stmtObj;
  };

  return {
    prepare(sql: string) {
      return makeStatement(sql);
    },
    async batch(stmts: Array<{ all(): Promise<unknown> }>) {
      const out = [];
      for (const s of stmts) out.push(await s.all());
      return out;
    },
    async exec(sql: string) {
      sqlite.exec(sql);
      return { count: 1, duration: 0 };
    },
  } as unknown as D1Database;
}
