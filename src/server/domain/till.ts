import { get, query, run } from "../db";
import { openBatches } from "./figures";

// Sales from the till. The agent pulls a day of item sales from the till's
// API and posts them here; each till item is mapped to a crop once, and its
// sales are taken from the oldest batch of that crop that still has pots.

export interface TillSale {
  till_item_id: string;
  pots: number;
  name?: string;
}

export interface TillImportResult {
  provider: string;
  date: string;
  imported_pots: number;
  /** Items with no crop mapped yet: map them, then post the same day again. */
  unmapped: TillSale[];
  /** Pots sold that no open batch had left: a count is probably wrong. */
  short: Array<{ crop_id: string; till_item_id: string; pots: number }>;
}

/**
 * Replaces this provider's till sales for the day, so a retried or repeated
 * sync never counts a sale twice.
 * shortcut: the delete and the inserts are separate statements with no
 * transaction (D1 through @clawnify/db has none); a run cut off half way is
 * repaired by posting the same day again.
 */
export async function importTillDay(
  provider: string,
  date: string,
  items: TillSale[],
): Promise<TillImportResult> {
  await run("DELETE FROM sales WHERE source = 'till' AND provider = ? AND sold_on = ?", [provider, date]);

  const maps = await query<{ till_item_id: string; crop_id: string }>(
    "SELECT till_item_id, crop_id FROM till_items WHERE provider = ?",
    [provider],
  );
  const cropOf = new Map(maps.map((m) => [m.till_item_id, m.crop_id]));
  // Oldest first; pots alive are tracked here as the day is allocated.
  const batches = (await openBatches()).filter((b) => b.started_on <= date);
  const left = new Map(batches.map((b) => [b.id, b.pots_alive]));

  const result: TillImportResult = { provider, date, imported_pots: 0, unmapped: [], short: [] };
  for (const item of items) {
    const crop = cropOf.get(item.till_item_id);
    if (!crop) {
      result.unmapped.push(item);
      continue;
    }
    let need = item.pots;
    for (const b of batches) {
      if (need === 0) break;
      if (b.crop_id !== crop) continue;
      const take = Math.min(need, left.get(b.id) ?? 0);
      if (take === 0) continue;
      await run(
        "INSERT INTO sales (id, batch_id, sold_on, pots, source, provider) VALUES (?, ?, ?, ?, 'till', ?)",
        [crypto.randomUUID(), b.id, date, take, provider],
      );
      left.set(b.id, (left.get(b.id) ?? 0) - take);
      need -= take;
      result.imported_pots += take;
    }
    if (need > 0) result.short.push({ crop_id: crop, till_item_id: item.till_item_id, pots: need });
  }
  return result;
}

export async function mapTillItem(input: {
  provider: string;
  till_item_id: string;
  till_item_name?: string | null;
  crop_id: string;
}): Promise<string> {
  const existing = await get<{ id: string }>(
    "SELECT id FROM till_items WHERE provider = ? AND till_item_id = ?",
    [input.provider, input.till_item_id],
  );
  if (existing) {
    await run("UPDATE till_items SET till_item_name = ?, crop_id = ? WHERE id = ?", [
      input.till_item_name ?? null,
      input.crop_id,
      existing.id,
    ]);
    return existing.id;
  }
  const id = crypto.randomUUID();
  await run(
    "INSERT INTO till_items (id, provider, till_item_id, till_item_name, crop_id) VALUES (?, ?, ?, ?, ?)",
    [id, input.provider, input.till_item_id, input.till_item_name ?? null, input.crop_id],
  );
  return id;
}
