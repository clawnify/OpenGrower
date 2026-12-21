import { get, query } from "../db";

// The arithmetic the app owns: cost per pot for a crop, the running figures
// of a batch, and how full each house is. Each function is a fixed number of
// queries, however many crops or batches there are.

export const today = () => new Date().toISOString().slice(0, 10);

// ── Crops ───────────────────────────────────────────────────────────────────

export interface CropCost {
  id: string;
  name: string;
  pot_size: string | null;
  weeks_to_ready: number | null;
  pots_per_m2: number;
  sale_price_cents: number | null;
  material_cents_per_pot: number;
  overhead_cents_per_pot: number;
  cost_cents_per_pot: number;
  margin_cents_per_pot: number | null;
  materials_count: number;
}

const CROP_COST_SQL = `
  SELECT c.id, c.name, c.pot_size, c.weeks_to_ready, c.pots_per_m2, c.sale_price_cents,
         c.overhead_cents_per_pot,
         COALESCE(SUM(cm.qty_per_pot * m.unit_cost_cents), 0) AS material_cents_per_pot,
         COUNT(cm.id) AS materials_count
    FROM crops c
    LEFT JOIN crop_materials cm ON cm.crop_id = c.id
    LEFT JOIN materials m ON m.id = cm.material_id`;

function withTotals(r: Omit<CropCost, "cost_cents_per_pot" | "margin_cents_per_pot">): CropCost {
  const cost = r.material_cents_per_pot + r.overhead_cents_per_pot;
  return {
    ...r,
    cost_cents_per_pot: cost,
    margin_cents_per_pot: r.sale_price_cents == null ? null : r.sale_price_cents - cost,
  };
}

export async function cropCosts(): Promise<CropCost[]> {
  const rows = await query<Omit<CropCost, "cost_cents_per_pot" | "margin_cents_per_pot">>(
    `${CROP_COST_SQL} WHERE c.active = 1 GROUP BY c.id ORDER BY c.name`,
  );
  return rows.map(withTotals);
}

export async function cropCost(id: string): Promise<CropCost | undefined> {
  const row = await get<Omit<CropCost, "cost_cents_per_pot" | "margin_cents_per_pot">>(
    `${CROP_COST_SQL} WHERE c.id = ? GROUP BY c.id`,
    [id],
  );
  return row ? withTotals(row) : undefined;
}

// ── Batches ─────────────────────────────────────────────────────────────────

export interface BatchFigures {
  id: string;
  code: string;
  crop_id: string;
  crop_name: string;
  house_id: string | null;
  house_name: string | null;
  started_on: string;
  ready_on: string | null;
  status: "growing" | "ready" | "closed";
  pots_started: number;
  pots_lost: number;
  pots_sold: number;
  pots_alive: number;
  loss_pct: number;
  pots_per_m2: number;
  space_m2: number;
  material_cents_per_pot: number;
  overhead_cents_per_pot: number;
  treatment_cents: number;
  total_cost_cents: number;
  /** Total cost spread over the pots that did not die: what one sellable pot cost. */
  cost_cents_per_good_pot: number;
  sale_price_cents: number | null;
  notes: string | null;
}

const BATCH_SQL = `
  SELECT b.id, b.code, b.crop_id, c.name AS crop_name, b.house_id, h.name AS house_name,
         b.started_on, b.ready_on, b.status, b.pots_started, b.pots_per_m2,
         b.material_cents_per_pot, b.overhead_cents_per_pot, c.sale_price_cents, b.notes,
         COALESCE(l.pots, 0) AS pots_lost,
         COALESCE(s.pots, 0) AS pots_sold,
         COALESCE(t.cost, 0) AS treatment_cents
    FROM batches b
    JOIN crops c ON c.id = b.crop_id
    LEFT JOIN houses h ON h.id = b.house_id
    LEFT JOIN (SELECT batch_id, SUM(pots) AS pots FROM losses GROUP BY batch_id) l ON l.batch_id = b.id
    LEFT JOIN (SELECT batch_id, SUM(pots) AS pots FROM sales GROUP BY batch_id) s ON s.batch_id = b.id
    LEFT JOIN (SELECT batch_id, SUM(cost_cents) AS cost FROM treatments
                WHERE batch_id IS NOT NULL GROUP BY batch_id) t ON t.batch_id = b.id`;

type BatchRow = Omit<
  BatchFigures,
  "pots_alive" | "loss_pct" | "space_m2" | "total_cost_cents" | "cost_cents_per_good_pot"
>;

export function figures(r: BatchRow): BatchFigures {
  const alive = Math.max(0, r.pots_started - r.pots_lost - r.pots_sold);
  const good = Math.max(0, r.pots_started - r.pots_lost);
  const total =
    r.pots_started * (r.material_cents_per_pot + r.overhead_cents_per_pot) + r.treatment_cents;
  return {
    ...r,
    pots_alive: alive,
    loss_pct: Math.round((r.pots_lost / r.pots_started) * 1000) / 10,
    space_m2: Math.round((alive / r.pots_per_m2) * 10) / 10,
    total_cost_cents: Math.round(total),
    cost_cents_per_good_pot: good > 0 ? total / good : 0,
  };
}

export interface BatchFilter {
  status?: "growing" | "ready" | "closed" | "open";
  house_id?: string;
  crop_id?: string;
  search?: string;
  limit: number;
  offset: number;
}

export async function listBatches(f: BatchFilter) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (f.status === "open") where.push("b.status != 'closed'");
  else if (f.status) {
    where.push("b.status = ?");
    params.push(f.status);
  }
  if (f.house_id) {
    where.push("b.house_id = ?");
    params.push(f.house_id);
  }
  if (f.crop_id) {
    where.push("b.crop_id = ?");
    params.push(f.crop_id);
  }
  if (f.search) {
    where.push("(lower(b.code) LIKE ? OR lower(c.name) LIKE ?)");
    const pat = `%${f.search.toLowerCase()}%`;
    params.push(pat, pat);
  }
  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = await get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM batches b JOIN crops c ON c.id = b.crop_id ${clause}`,
    params,
  );
  const rows = await query<BatchRow>(
    `${BATCH_SQL} ${clause}
      ORDER BY CASE b.status WHEN 'ready' THEN 0 WHEN 'growing' THEN 1 ELSE 2 END,
               COALESCE(b.ready_on, '9999-12-31'), b.code
      LIMIT ? OFFSET ?`,
    [...params, f.limit, f.offset],
  );
  return { items: rows.map(figures), total: total?.n ?? 0 };
}

export async function batchFigures(id: string): Promise<BatchFigures | undefined> {
  const row = await get<BatchRow>(`${BATCH_SQL} WHERE b.id = ?`, [id]);
  return row ? figures(row) : undefined;
}

/** Batches still on the benches (not closed), every one: houses and the till need them all. */
export async function openBatches(): Promise<BatchFigures[]> {
  const rows = await query<BatchRow>(
    `${BATCH_SQL} WHERE b.status != 'closed' ORDER BY b.started_on, b.code`,
  );
  return rows.map(figures);
}

// ── Houses ──────────────────────────────────────────────────────────────────

export interface HouseOccupancy {
  id: string;
  name: string;
  kind: string;
  bench_area_m2: number;
  notes: string | null;
  space_used_m2: number;
  pct_full: number;
  batches: Array<Pick<BatchFigures, "id" | "code" | "crop_name" | "started_on" | "ready_on" | "status" | "pots_alive" | "space_m2">>;
}

/**
 * How full each house is on a day. A batch takes its space from the day it
 * is started until it is closed; pots still on the bench are assumed to stay
 * until they are sold or lost, because sales cannot be known in advance.
 */
export async function houseOccupancy(on: string = today()): Promise<HouseOccupancy[]> {
  const [houses, batches] = await Promise.all([
    query<{ id: string; name: string; kind: string; bench_area_m2: number; notes: string | null }>(
      "SELECT id, name, kind, bench_area_m2, notes FROM houses WHERE active = 1 ORDER BY name",
    ),
    openBatches(),
  ]);
  return houses.map((h) => {
    const here = batches.filter((b) => b.house_id === h.id && b.started_on <= on);
    const used = here.reduce((s, b) => s + b.space_m2, 0);
    return {
      ...h,
      space_used_m2: Math.round(used * 10) / 10,
      pct_full: Math.round((used / h.bench_area_m2) * 1000) / 10,
      batches: here.map(({ id, code, crop_name, started_on, ready_on, status, pots_alive, space_m2 }) => ({
        id, code, crop_name, started_on, ready_on, status, pots_alive, space_m2,
      })),
    };
  });
}

// ── Documents ───────────────────────────────────────────────────────────────

/** valid, expiring (within 30 days) or expired, from the expiry date. */
export const DOC_STATUS_SQL = `CASE
    WHEN expiry_date IS NULL THEN 'valid'
    WHEN expiry_date < date('now') THEN 'expired'
    WHEN expiry_date <= date('now', '+30 days') THEN 'expiring'
    ELSE 'valid' END`;
