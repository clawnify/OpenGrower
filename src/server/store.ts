import { run } from "./db";

// Insert and update helpers. Column names come only from the keys of a body
// that a zod schema has already parsed (unknown keys stripped), or from code
// literals; values are always bound parameters.

type Row = Record<string, unknown>;

function defined(data: Row): string[] {
  return Object.keys(data).filter((k) => data[k] !== undefined);
}

export async function insertRow(table: string, data: Row): Promise<string> {
  const id = crypto.randomUUID();
  const row: Row = { id, ...data };
  const cols = defined(row);
  await run(
    `INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`,
    cols.map((k) => row[k]),
  );
  return id;
}

/** For tables with an updated_at column. Returns false when no row has that id. */
export async function updateRow(table: string, id: string, data: Row): Promise<boolean> {
  const cols = defined(data);
  const sets = [...cols.map((c) => `${c} = ?`), "updated_at = datetime('now')"];
  const res = await run(`UPDATE ${table} SET ${sets.join(", ")} WHERE id = ?`, [
    ...cols.map((c) => data[c]),
    id,
  ]);
  return res.changes > 0;
}
