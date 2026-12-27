import {
  caller,
  createApp,
  createRoute,
  hasRole,
  PageQuery,
  pageParams,
  user,
  widgets,
  z,
} from "@clawnify/app";
import { get, query, run } from "./db";
import { insertRow, updateRow } from "./store";
import {
  batchFigures,
  cropCost,
  cropCosts,
  DOC_STATUS_SQL,
  houseOccupancy,
  listBatches,
  openBatches,
  today,
} from "./domain/figures";
import { importTillDay, mapTillItem } from "./domain/till";

type Env = {
  Bindings: {
    DB: D1Database;
    CLAWNIFY_ORG_ID?: string;
  };
};

const app = createApp<Env>({
  title: "OpenGrower",
  version: "1.0.0",
  description:
    "Production records for a garden centre or nursery that grows its own plants: batches, greenhouse space, the spray and fertiliser log, losses, cost per pot from supplier invoices, and sales from the till.",
});

// ── Who may write ───────────────────────────────────────────────────────────
// Reads are open to anyone the platform lets in. A write needs a member of
// the org, or the org's own agent. Outside Clawnify (local development, no
// org and no caller header) everything is allowed.
app.use("/api/*", async (c, next) => {
  if (c.req.method === "GET" || c.req.method === "HEAD") return next();
  const kind = caller(c);
  const allowed =
    kind === "agent" ||
    kind === "agent-browser" ||
    ((kind === "user" || kind === "api") && hasRole(c, "member")) ||
    (!c.env.CLAWNIFY_ORG_ID && !c.req.header("X-Clawnify-Caller"));
  if (!allowed) return c.json({ error: "Only members of this workspace can change records." }, 403);
  await next();
});

// One settings row, created on first use so schema.sql stays DDL only.
let settingsReady = false;
app.use("*", async (_c, next) => {
  if (!settingsReady) {
    try {
      await run("INSERT OR IGNORE INTO settings (id) VALUES (1)");
      settingsReady = true;
    } catch {
      // Schema not applied yet: the next request tries again.
    }
  }
  await next();
});

function actor(c: Parameters<typeof user>[0]): string | null {
  const u = user(c);
  if (u) return u.name || u.email || null;
  return caller(c).startsWith("agent") ? "Agent" : null;
}

// ── Schemas ─────────────────────────────────────────────────────────────────

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const Id = z.object({ id: z.string() });
const Err = z.object({ error: z.string() }).openapi("Error");
const Any = z.record(z.string(), z.any());
const json = (schema: z.ZodTypeAny, description = "OK") => ({
  content: { "application/json": { schema } },
  description,
});
const body = (schema: z.ZodTypeAny) => ({
  body: { content: { "application/json": { schema } }, required: true },
});
const notFound = { 404: json(Err, "Not found") };

const Supplier = z.object({
  name: z.string().trim().min(1),
  email: z.string().nullish(),
  phone: z.string().nullish(),
  notes: z.string().nullish(),
});
// Defaults belong to new records only. In an edit, a field left out must stay
// as it is, and some zod versions fill a default in even through .partial().
const MATERIAL_CATEGORIES = ["pot", "substrate", "plug", "seed", "fertiliser", "crop_protection", "label", "other"] as const;
const MaterialFields = z.object({
  name: z.string().trim().min(1),
  category: z.enum(MATERIAL_CATEGORIES),
  unit: z.string().trim().min(1).openapi({ description: "What the cost is per: pot, litre, plug, kg, label" }),
  unit_cost_cents: z.number().min(0).openapi({ description: "Cost of one unit in cents; fractions allowed (9.72 = €0.0972)" }),
  supplier_id: z.string().nullish(),
  active: z.number().int().min(0).max(1).optional(),
});
const MaterialEdit = MaterialFields.partial();
const Material = MaterialFields.extend({
  category: MaterialFields.shape.category.default("other"),
  unit: MaterialFields.shape.unit.default("unit"),
  unit_cost_cents: MaterialFields.shape.unit_cost_cents.default(0),
});
const CropFields = z.object({
  name: z.string().trim().min(1),
  pot_size: z.string().nullish(),
  weeks_to_ready: z.number().int().min(0).nullish(),
  pots_per_m2: z.number().positive(),
  overhead_cents_per_pot: z.number().min(0).openapi({ description: "Heating, water and labour per pot, the grower's estimate" }),
  sale_price_cents: z.number().int().min(0).nullish(),
  notes: z.string().nullish(),
  active: z.number().int().min(0).max(1).optional(),
});
const CropEdit = CropFields.partial();
const Crop = CropFields.extend({
  pots_per_m2: CropFields.shape.pots_per_m2.default(25),
  overhead_cents_per_pot: CropFields.shape.overhead_cents_per_pot.default(0),
});
const HOUSE_KINDS = ["greenhouse", "tunnel", "outdoor", "shade"] as const;
const HouseFields = z.object({
  name: z.string().trim().min(1),
  kind: z.enum(HOUSE_KINDS),
  bench_area_m2: z.number().positive(),
  notes: z.string().nullish(),
  active: z.number().int().min(0).max(1).optional(),
});
const HouseEdit = HouseFields.partial();
const House = HouseFields.extend({
  kind: HouseFields.shape.kind.default("greenhouse"),
});
const BatchStart = z.object({
  crop_id: z.string(),
  house_id: z.string().nullish(),
  started_on: Day.optional().openapi({ description: "Defaults to today" }),
  ready_on: Day.nullish().openapi({ description: "Defaults to started_on plus the crop's weeks_to_ready" }),
  pots_started: z.number().int().positive(),
  pots_per_m2: z.number().positive().optional().openapi({ description: "Spacing on the bench; defaults to the crop's" }),
  code: z.string().trim().min(1).optional().openapi({ description: "Defaults to the next number of the year, e.g. 26-014" }),
  notes: z.string().nullish(),
});
const BatchPatch = z.object({
  house_id: z.string().nullish(),
  ready_on: Day.nullish(),
  pots_per_m2: z.number().positive().optional().openapi({ description: "Change it when the plants are spaced out" }),
  status: z.enum(["growing", "ready", "closed"]).optional(),
  notes: z.string().nullish(),
});
const LOSS_REASONS = ["disease", "pests", "cold", "heat", "drought", "damage", "unsold", "other"] as const;
const Loss = z.object({
  pots: z.number().int().positive(),
  reason: z.enum(LOSS_REASONS).default("other"),
  recorded_on: Day.optional(),
  note: z.string().nullish(),
});
const Sale = z.object({ pots: z.number().int().positive(), sold_on: Day.optional() });
const TREATMENT_KINDS = ["spray", "fertiliser", "biocontrol", "growth_regulator", "other"] as const;
const Treatment = z
  .object({
    applied_on: Day.optional(),
    batch_id: z.string().nullish(),
    house_id: z.string().nullish(),
    kind: z.enum(TREATMENT_KINDS).default("spray"),
    material_id: z.string().nullish().openapi({ description: "The product, when it is a material: its cost is charged to the batch" }),
    product: z.string().trim().min(1).optional().openapi({ description: "Product name; defaults to the material's name" }),
    target: z.string().nullish().openapi({ description: "What it was applied against, e.g. botrytis, aphids" }),
    rate: z.string().nullish().openapi({ description: "As written on the label, e.g. 1 ml/L" }),
    quantity: z.number().positive().nullish().openapi({ description: "Amount used, in the material's unit" }),
    reentry_hours: z.number().int().min(0).nullish(),
    note: z.string().nullish(),
  })
  .refine((t) => t.batch_id || t.house_id, { message: "Give batch_id or house_id" })
  .refine((t) => t.material_id || t.product, { message: "Give material_id or product" });
const InvoiceLineFields = z.object({
  description: z.string().trim().min(1),
  material_id: z.string().nullish().openapi({ description: "The matched material; null when no material matches yet" }),
  qty: z.number().min(0).openapi({ description: "In the material's unit, after converting packs" }),
  unit_cost_cents: z.number().min(0),
  line_total_cents: z.number().int(),
});
const InvoiceLineEdit = InvoiceLineFields.partial();
const InvoiceLine = InvoiceLineFields.extend({
  qty: InvoiceLineFields.shape.qty.default(0),
  unit_cost_cents: InvoiceLineFields.shape.unit_cost_cents.default(0),
  line_total_cents: InvoiceLineFields.shape.line_total_cents.default(0),
});
const Invoice = z.object({
  supplier_id: z.string().nullish(),
  invoice_number: z.string().nullish(),
  invoice_date: Day.nullish(),
  total_cents: z.number().int().default(0),
  source: z.enum(["manual", "agent"]).default("manual"),
  notes: z.string().nullish(),
  lines: z.array(InvoiceLine).max(500).default([]),
});
const DOC_KINDS = ["plant_passport", "spray_licence", "certificate", "insurance", "other"] as const;
const DocFields = z.object({
  kind: z.enum(DOC_KINDS),
  name: z.string().trim().min(1),
  reference: z.string().nullish(),
  expiry_date: Day.nullish(),
  reminded_on: Day.nullish(),
  notes: z.string().nullish(),
});
const DocEdit = DocFields.partial();
const Doc = DocFields.extend({
  kind: DocFields.shape.kind.default("other"),
});

// ── Widgets on the workspace home ───────────────────────────────────────────

widgets(app, async () => {
  const [batches, houses, losses] = await Promise.all([
    openBatches(),
    houseOccupancy(),
    get<{ lost: number; started: number }>(
      `SELECT COALESCE(SUM(l.pots), 0) AS lost,
              (SELECT COALESCE(SUM(pots_started), 0) FROM batches WHERE status != 'closed') AS started
         FROM losses l WHERE l.recorded_on >= date('now', 'start of month')`,
    ),
  ]);
  const soon = batches
    .filter((b) => b.ready_on && b.ready_on <= addDays(today(), 14))
    .sort((a, b) => (a.ready_on ?? "").localeCompare(b.ready_on ?? ""))
    .slice(0, 5);
  return [
    {
      key: "pots-growing",
      kind: "metric",
      title: "Pots on the benches",
      value: batches.reduce((s, b) => s + b.pots_alive, 0),
      at: "/batches",
      icon: "layers",
      color: "green",
    },
    {
      key: "losses-month",
      kind: "metric",
      title: "Lost this month",
      value: losses && losses.started > 0 ? Number((losses.lost / losses.started).toFixed(3)) : 0,
      format: "percent",
      at: "/batches",
      icon: "activity",
      color: "red",
    },
    {
      key: "houses-full",
      kind: "breakdown",
      title: "How full each house is",
      items: houses.map((h) => ({ label: h.name, value: Math.round(h.pct_full) })),
      at: "/houses",
      icon: "building-2",
      color: "sky",
    },
    {
      key: "ready-soon",
      kind: "list",
      title: "Ready now or within two weeks",
      items: soon.map((b) => ({
        label: `${b.code} · ${b.crop_name}`,
        meta: `${b.pots_alive} pots, ${b.ready_on}`,
        at: `/batches/${b.id}`,
      })),
      at: "/batches",
      icon: "calendar",
      color: "amber",
    },
  ];
});

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// ── Overview: the home screen in one call ───────────────────────────────────

app.openapi(
  createRoute({
    method: "get",
    path: "/api/overview",
    summary: "Home screen: totals, houses, batches ready soon, recent losses, price rises, documents due, first-run counts",
    responses: { 200: json(Any) },
  }),
  async (c) => {
    const [settings, batches, houses, recentLosses, drift, docs, counts] = await Promise.all([
      get("SELECT business_name, currency FROM settings WHERE id = 1"),
      openBatches(),
      houseOccupancy(),
      query(
        `SELECT l.id, l.recorded_on, l.pots, l.reason, l.note, b.id AS batch_id, b.code, c.name AS crop_name
           FROM losses l JOIN batches b ON b.id = l.batch_id JOIN crops c ON c.id = b.crop_id
          ORDER BY l.recorded_on DESC, l.created_at DESC LIMIT 6`,
      ),
      priceDrift(5),
      query(
        `SELECT id, kind, name, reference, expiry_date, ${DOC_STATUS_SQL} AS status
           FROM documents WHERE ${DOC_STATUS_SQL} != 'valid' ORDER BY expiry_date LIMIT 10`,
      ),
      get<{ houses: number; materials: number; crops: number; batches: number }>(
        `SELECT (SELECT COUNT(*) FROM houses) AS houses, (SELECT COUNT(*) FROM materials) AS materials,
                (SELECT COUNT(*) FROM crops) AS crops, (SELECT COUNT(*) FROM batches) AS batches`,
      ),
    ]);
    const started = batches.reduce((s, b) => s + b.pots_started, 0);
    const lost = batches.reduce((s, b) => s + b.pots_lost, 0);
    const cost = batches.reduce((s, b) => s + b.total_cost_cents, 0);
    return c.json(
      {
        settings,
        counts,
        totals: {
          batches_open: batches.length,
          pots_alive: batches.reduce((s, b) => s + b.pots_alive, 0),
          loss_pct: started > 0 ? Math.round((lost / started) * 1000) / 10 : 0,
          avg_cost_cents_per_good_pot: started - lost > 0 ? cost / (started - lost) : null,
          stock_cost_cents: Math.round(
            batches.reduce((s, b) => s + b.pots_alive * b.cost_cents_per_good_pot, 0),
          ),
        },
        houses,
        ready_soon: batches
          .filter((b) => b.ready_on && b.ready_on <= addDays(today(), 14))
          .sort((a, b) => (a.ready_on ?? "").localeCompare(b.ready_on ?? ""))
          .slice(0, 8),
        recent_losses: recentLosses,
        price_drift: drift,
        documents_due: docs,
      },
      200,
    );
  },
);

/** The latest price change of each material, largest first. */
async function priceDrift(limit: number) {
  const rows = await query<{
    material_id: string;
    name: string;
    unit: string;
    current: number;
    previous: number;
    effective_on: string;
  }>(
    `WITH ranked AS (
       SELECT material_id, unit_cost_cents, effective_on,
              ROW_NUMBER() OVER (PARTITION BY material_id ORDER BY effective_on DESC, created_at DESC) AS rn
         FROM price_history)
     SELECT m.id AS material_id, m.name, m.unit, a.unit_cost_cents AS current,
            b.unit_cost_cents AS previous, a.effective_on
       FROM ranked a JOIN ranked b ON b.material_id = a.material_id AND b.rn = 2
       JOIN materials m ON m.id = a.material_id
      WHERE a.rn = 1 AND b.unit_cost_cents > 0 AND a.unit_cost_cents != b.unit_cost_cents`,
  );
  return rows
    .map((r) => ({ ...r, pct_change: Math.round(((r.current - r.previous) / r.previous) * 1000) / 10 }))
    .sort((a, b) => Math.abs(b.pct_change) - Math.abs(a.pct_change))
    .slice(0, limit);
}

// ── Settings ────────────────────────────────────────────────────────────────

const SettingsBody = z.object({
  business_name: z.string().trim().min(1).optional(),
  currency: z.string().length(3).toUpperCase().optional(),
});
app.openapi(
  createRoute({ method: "get", path: "/api/settings", summary: "Business name and currency", responses: { 200: json(Any) } }),
  async (c) => c.json((await get("SELECT business_name, currency FROM settings WHERE id = 1")) ?? {}, 200),
);
app.openapi(
  createRoute({ method: "patch", path: "/api/settings", summary: "Change the business name or currency", request: body(SettingsBody), responses: { 200: json(Any) } }),
  async (c) => {
    const b = c.req.valid("json");
    await run("INSERT OR IGNORE INTO settings (id) VALUES (1)");
    await updateRow("settings", "1", b);
    return c.json((await get("SELECT business_name, currency FROM settings WHERE id = 1")) ?? {}, 200);
  },
);

// ── Suppliers ───────────────────────────────────────────────────────────────

app.openapi(
  createRoute({ method: "get", path: "/api/suppliers", summary: "All suppliers", responses: { 200: json(z.array(Any)) } }),
  async (c) => c.json(await query("SELECT * FROM suppliers ORDER BY name LIMIT 500"), 200),
);
app.openapi(
  createRoute({ method: "post", path: "/api/suppliers", summary: "Add a supplier", request: body(Supplier), responses: { 201: json(Any) } }),
  async (c) => {
    const id = await insertRow("suppliers", c.req.valid("json"));
    return c.json((await get("SELECT * FROM suppliers WHERE id = ?", [id]))!, 201);
  },
);
app.openapi(
  createRoute({ method: "patch", path: "/api/suppliers/{id}", summary: "Change a supplier", request: { params: Id, ...body(Supplier.partial()) }, responses: { 200: json(Any), ...notFound } }),
  async (c) => {
    const { id } = c.req.valid("param");
    if (!(await updateRow("suppliers", id, c.req.valid("json")))) return c.json({ error: "Supplier not found" }, 404);
    return c.json((await get("SELECT * FROM suppliers WHERE id = ?", [id]))!, 200);
  },
);

// ── Materials ───────────────────────────────────────────────────────────────

app.openapi(
  createRoute({
    method: "get",
    path: "/api/materials",
    summary: "Materials with their current unit cost and the crops that use them",
    request: { query: z.object({ q: z.string().optional(), category: z.enum(MATERIAL_CATEGORIES).optional() }) },
    responses: { 200: json(z.array(Any)) },
  }),
  async (c) => {
    const { q, category } = c.req.valid("query");
    const where = ["m.active = 1"];
    const params: unknown[] = [];
    if (q) {
      where.push("lower(m.name) LIKE ?");
      params.push(`%${q.toLowerCase()}%`);
    }
    if (category) {
      where.push("m.category = ?");
      params.push(category);
    }
    return c.json(
      await query(
        `SELECT m.*, s.name AS supplier_name,
                (SELECT COUNT(*) FROM crop_materials cm WHERE cm.material_id = m.id) AS used_in_crops,
                (SELECT MAX(effective_on) FROM price_history ph WHERE ph.material_id = m.id) AS price_updated_on
           FROM materials m LEFT JOIN suppliers s ON s.id = m.supplier_id
          WHERE ${where.join(" AND ")} ORDER BY m.category, m.name LIMIT 500`,
        params,
      ),
      200,
    );
  },
);
app.openapi(
  createRoute({ method: "post", path: "/api/materials", summary: "Add a material", request: body(Material), responses: { 201: json(Any) } }),
  async (c) => {
    const b = c.req.valid("json");
    const id = await insertRow("materials", b);
    if (b.unit_cost_cents > 0) {
      await insertRow("price_history", { material_id: id, unit_cost_cents: b.unit_cost_cents, effective_on: today() });
    }
    return c.json((await get("SELECT * FROM materials WHERE id = ?", [id]))!, 201);
  },
);
app.openapi(
  createRoute({
    method: "patch",
    path: "/api/materials/{id}",
    summary: "Change a material. A new unit_cost_cents is also added to its price history.",
    request: { params: Id, ...body(MaterialEdit) },
    responses: { 200: json(Any), ...notFound },
  }),
  async (c) => {
    const { id } = c.req.valid("param");
    const b = c.req.valid("json");
    const before = await get<{ unit_cost_cents: number }>("SELECT unit_cost_cents FROM materials WHERE id = ?", [id]);
    if (!before) return c.json({ error: "Material not found" }, 404);
    await updateRow("materials", id, b);
    if (b.unit_cost_cents != null && b.unit_cost_cents !== before.unit_cost_cents) {
      await insertRow("price_history", { material_id: id, unit_cost_cents: b.unit_cost_cents, effective_on: today() });
    }
    return c.json((await get("SELECT * FROM materials WHERE id = ?", [id]))!, 200);
  },
);
app.openapi(
  createRoute({ method: "get", path: "/api/materials/{id}/prices", summary: "A material's price history, newest first", request: { params: Id }, responses: { 200: json(z.array(Any)) } }),
  async (c) =>
    c.json(
      await query(
        `SELECT ph.*, i.invoice_number FROM price_history ph LEFT JOIN invoices i ON i.id = ph.invoice_id
          WHERE ph.material_id = ? ORDER BY ph.effective_on DESC, ph.created_at DESC LIMIT 100`,
        [c.req.valid("param").id],
      ),
      200,
    ),
);

// ── Crops ───────────────────────────────────────────────────────────────────

app.openapi(
  createRoute({ method: "get", path: "/api/crops", summary: "Crops with their cost per pot at today's material prices", responses: { 200: json(z.array(Any)) } }),
  async (c) => c.json(await cropCosts(), 200),
);
app.openapi(
  createRoute({ method: "post", path: "/api/crops", summary: "Add a crop", request: body(Crop), responses: { 201: json(Any) } }),
  async (c) => {
    const id = await insertRow("crops", c.req.valid("json"));
    return c.json((await cropCost(id))!, 201);
  },
);
app.openapi(
  createRoute({
    method: "get",
    path: "/api/crops/{id}",
    summary: "A crop: cost per pot, its materials per pot, and its open batches",
    request: { params: Id },
    responses: { 200: json(Any), ...notFound },
  }),
  async (c) => {
    const { id } = c.req.valid("param");
    const crop = await get("SELECT * FROM crops WHERE id = ?", [id]);
    if (!crop) return c.json({ error: "Crop not found" }, 404);
    const [cost, materials, batches] = await Promise.all([
      cropCost(id),
      query(
        `SELECT cm.id, cm.material_id, cm.qty_per_pot, m.name, m.unit, m.category, m.unit_cost_cents,
                cm.qty_per_pot * m.unit_cost_cents AS cents_per_pot
           FROM crop_materials cm JOIN materials m ON m.id = cm.material_id
          WHERE cm.crop_id = ? ORDER BY m.category, m.name`,
        [id],
      ),
      listBatches({ crop_id: id, status: "open", limit: 50, offset: 0 }),
    ]);
    return c.json({ crop, cost, materials, batches: batches.items }, 200);
  },
);
app.openapi(
  createRoute({ method: "patch", path: "/api/crops/{id}", summary: "Change a crop", request: { params: Id, ...body(CropEdit) }, responses: { 200: json(Any), ...notFound } }),
  async (c) => {
    const { id } = c.req.valid("param");
    if (!(await updateRow("crops", id, c.req.valid("json")))) return c.json({ error: "Crop not found" }, 404);
    return c.json((await cropCost(id))!, 200);
  },
);
app.openapi(
  createRoute({
    method: "put",
    path: "/api/crops/{id}/materials/{material_id}",
    summary: "Set how much of a material goes into one pot of this crop",
    request: {
      params: z.object({ id: z.string(), material_id: z.string() }),
      ...body(z.object({ qty_per_pot: z.number().positive() })),
    },
    responses: { 200: json(Any), ...notFound },
  }),
  async (c) => {
    const { id, material_id } = c.req.valid("param");
    const { qty_per_pot } = c.req.valid("json");
    const ok = await get(
      "SELECT (SELECT 1 FROM crops WHERE id = ?) AS crop, (SELECT 1 FROM materials WHERE id = ?) AS material",
      [id, material_id],
    );
    if (!ok?.crop || !ok?.material) return c.json({ error: "Crop or material not found" }, 404);
    await run(
      `INSERT INTO crop_materials (id, crop_id, material_id, qty_per_pot) VALUES (?, ?, ?, ?)
       ON CONFLICT (crop_id, material_id) DO UPDATE SET qty_per_pot = excluded.qty_per_pot`,
      [crypto.randomUUID(), id, material_id, qty_per_pot],
    );
    return c.json((await cropCost(id))!, 200);
  },
);
app.openapi(
  createRoute({
    method: "delete",
    path: "/api/crops/{id}/materials/{material_id}",
    summary: "Take a material out of this crop",
    request: { params: z.object({ id: z.string(), material_id: z.string() }) },
    responses: { 200: json(Any), ...notFound },
  }),
  async (c) => {
    const { id, material_id } = c.req.valid("param");
    await run("DELETE FROM crop_materials WHERE crop_id = ? AND material_id = ?", [id, material_id]);
    const cost = await cropCost(id);
    return cost ? c.json(cost, 200) : c.json({ error: "Crop not found" }, 404);
  },
);

// ── Houses ──────────────────────────────────────────────────────────────────

app.openapi(
  createRoute({
    method: "get",
    path: "/api/houses",
    summary: "Houses with the space their batches take on a day (default today)",
    request: { query: z.object({ on: Day.optional() }) },
    responses: { 200: json(z.array(Any)) },
  }),
  async (c) => c.json(await houseOccupancy(c.req.valid("query").on), 200),
);
app.openapi(
  createRoute({ method: "post", path: "/api/houses", summary: "Add a greenhouse, tunnel or outdoor bed", request: body(House), responses: { 201: json(Any) } }),
  async (c) => {
    const id = await insertRow("houses", c.req.valid("json"));
    return c.json((await get("SELECT * FROM houses WHERE id = ?", [id]))!, 201);
  },
);
app.openapi(
  createRoute({ method: "patch", path: "/api/houses/{id}", summary: "Change a house", request: { params: Id, ...body(HouseEdit) }, responses: { 200: json(Any), ...notFound } }),
  async (c) => {
    const { id } = c.req.valid("param");
    if (!(await updateRow("houses", id, c.req.valid("json")))) return c.json({ error: "House not found" }, 404);
    return c.json((await get("SELECT * FROM houses WHERE id = ?", [id]))!, 200);
  },
);

// ── Batches ─────────────────────────────────────────────────────────────────

app.openapi(
  createRoute({
    method: "get",
    path: "/api/batches",
    summary: "Batches with pots alive, losses, space and cost per pot. Filter by status (open = not closed), house or crop.",
    request: {
      query: PageQuery.extend({
        status: z.enum(["growing", "ready", "closed", "open"]).optional(),
        house_id: z.string().optional(),
        crop_id: z.string().optional(),
      }),
    },
    responses: { 200: json(Any) },
  }),
  async (c) => {
    const q = c.req.valid("query");
    const { page, limit, offset, search } = pageParams(q);
    const { items, total } = await listBatches({ ...q, search, limit, offset });
    return c.json({ items, total, page, limit }, 200);
  },
);

async function nextBatchCode(startedOn: string): Promise<string> {
  const yy = startedOn.slice(2, 4);
  const row = await get<{ n: number | null }>(
    "SELECT MAX(CAST(substr(code, 4) AS INTEGER)) AS n FROM batches WHERE code LIKE ?",
    [`${yy}-%`],
  );
  return `${yy}-${String((row?.n ?? 0) + 1).padStart(3, "0")}`;
}

app.openapi(
  createRoute({
    method: "post",
    path: "/api/batches",
    summary: "Start a batch. The crop's material cost and overhead per pot are fixed on the batch at this moment.",
    request: body(BatchStart),
    responses: { 201: json(Any), 400: json(Err), 409: json(Err) },
  }),
  async (c) => {
    const b = c.req.valid("json");
    const crop = await cropCost(b.crop_id);
    if (!crop) return c.json({ error: "Crop not found" }, 400);
    if (b.house_id && !(await get("SELECT 1 FROM houses WHERE id = ?", [b.house_id]))) {
      return c.json({ error: "House not found" }, 400);
    }
    const started = b.started_on ?? today();
    const ready =
      b.ready_on !== undefined ? b.ready_on : crop.weeks_to_ready != null ? addDays(started, crop.weeks_to_ready * 7) : null;
    let code = b.code ?? (await nextBatchCode(started));
    for (let attempt = 0; ; attempt++) {
      try {
        const id = await insertRow("batches", {
          code,
          crop_id: b.crop_id,
          house_id: b.house_id ?? null,
          started_on: started,
          ready_on: ready,
          pots_started: b.pots_started,
          pots_per_m2: b.pots_per_m2 ?? crop.pots_per_m2,
          material_cents_per_pot: crop.material_cents_per_pot,
          overhead_cents_per_pot: crop.overhead_cents_per_pot,
          notes: b.notes ?? null,
        });
        return c.json((await batchFigures(id))!, 201);
      } catch (e) {
        // Two batches started at once can pick the same next number.
        if (b.code || attempt > 2 || !/unique/i.test(String(e))) {
          if (/unique/i.test(String(e))) return c.json({ error: `Batch code ${code} is already used` }, 409);
          throw e;
        }
        code = await nextBatchCode(started);
      }
    }
  },
);
app.openapi(
  createRoute({
    method: "get",
    path: "/api/batches/{id}",
    summary: "A batch: its figures, losses, treatments and sales",
    request: { params: Id },
    responses: { 200: json(Any), ...notFound },
  }),
  async (c) => {
    const { id } = c.req.valid("param");
    const batch = await batchFigures(id);
    if (!batch) return c.json({ error: "Batch not found" }, 404);
    const [losses, treatments, sales] = await Promise.all([
      query("SELECT * FROM losses WHERE batch_id = ? ORDER BY recorded_on DESC, created_at DESC", [id]),
      query(
        `SELECT * FROM treatments WHERE batch_id = ? OR (batch_id IS NULL AND house_id = ? AND applied_on >= ?)
          ORDER BY applied_on DESC, created_at DESC LIMIT 200`,
        [id, batch.house_id, batch.started_on],
      ),
      query("SELECT * FROM sales WHERE batch_id = ? ORDER BY sold_on DESC LIMIT 200", [id]),
    ]);
    return c.json({ batch, losses, treatments, sales }, 200);
  },
);
app.openapi(
  createRoute({
    method: "patch",
    path: "/api/batches/{id}",
    summary: "Move a batch, change its ready date or spacing, mark it ready or close it",
    request: { params: Id, ...body(BatchPatch) },
    responses: { 200: json(Any), 400: json(Err), ...notFound },
  }),
  async (c) => {
    const { id } = c.req.valid("param");
    const b = c.req.valid("json");
    if (b.house_id && !(await get("SELECT 1 FROM houses WHERE id = ?", [b.house_id]))) {
      return c.json({ error: "House not found" }, 400);
    }
    if (!(await updateRow("batches", id, b))) return c.json({ error: "Batch not found" }, 404);
    return c.json((await batchFigures(id))!, 200);
  },
);

app.openapi(
  createRoute({
    method: "post",
    path: "/api/batches/{id}/losses",
    summary: "Record pots lost from a batch, with the reason",
    request: { params: Id, ...body(Loss) },
    responses: { 201: json(Any), 400: json(Err), ...notFound },
  }),
  async (c) => {
    const { id } = c.req.valid("param");
    const b = c.req.valid("json");
    const batch = await batchFigures(id);
    if (!batch) return c.json({ error: "Batch not found" }, 404);
    if (b.pots > batch.pots_alive) {
      return c.json({ error: `Batch ${batch.code} has ${batch.pots_alive} pots left` }, 400);
    }
    await insertRow("losses", { ...b, batch_id: id, recorded_on: b.recorded_on ?? today(), recorded_by: actor(c) });
    return c.json((await batchFigures(id))!, 201);
  },
);
app.openapi(
  createRoute({
    method: "post",
    path: "/api/batches/{id}/sales",
    summary: "Record pots sold from a batch by hand (till sales use /api/till/import)",
    request: { params: Id, ...body(Sale) },
    responses: { 201: json(Any), 400: json(Err), ...notFound },
  }),
  async (c) => {
    const { id } = c.req.valid("param");
    const b = c.req.valid("json");
    const batch = await batchFigures(id);
    if (!batch) return c.json({ error: "Batch not found" }, 404);
    if (b.pots > batch.pots_alive) {
      return c.json({ error: `Batch ${batch.code} has ${batch.pots_alive} pots left` }, 400);
    }
    await insertRow("sales", { batch_id: id, pots: b.pots, sold_on: b.sold_on ?? today(), source: "manual" });
    return c.json((await batchFigures(id))!, 201);
  },
);
for (const table of ["losses", "sales"] as const) {
  app.openapi(
    createRoute({
      method: "delete",
      path: `/api/${table}/{id}`,
      summary: table === "losses" ? "Remove a loss entered by mistake" : "Remove a sale entered by mistake",
      request: { params: Id },
      responses: { 200: json(Any), ...notFound },
    }),
    async (c) => {
      const res = await run(`DELETE FROM ${table} WHERE id = ?`, [c.req.valid("param").id]);
      return res.changes ? c.json({ ok: true }, 200) : c.json({ error: "Not found" }, 404);
    },
  );
}

// ── Treatments: the spray and fertiliser log ────────────────────────────────

app.openapi(
  createRoute({
    method: "get",
    path: "/api/treatments",
    summary: "The spray and fertiliser log, newest first. Filter by batch, house, kind or dates.",
    request: {
      query: PageQuery.extend({
        batch_id: z.string().optional(),
        house_id: z.string().optional(),
        kind: z.enum(TREATMENT_KINDS).optional(),
        from: Day.optional(),
        to: Day.optional(),
      }),
    },
    responses: { 200: json(Any) },
  }),
  async (c) => {
    const q = c.req.valid("query");
    const { page, limit, offset, search } = pageParams(q);
    const where: string[] = [];
    const params: unknown[] = [];
    if (q.batch_id) {
      where.push("t.batch_id = ?");
      params.push(q.batch_id);
    }
    if (q.house_id) {
      where.push("(t.house_id = ? OR b.house_id = ?)");
      params.push(q.house_id, q.house_id);
    }
    if (q.kind) {
      where.push("t.kind = ?");
      params.push(q.kind);
    }
    if (q.from) {
      where.push("t.applied_on >= ?");
      params.push(q.from);
    }
    if (q.to) {
      where.push("t.applied_on <= ?");
      params.push(q.to);
    }
    if (search) {
      where.push("(lower(t.product) LIKE ? OR lower(COALESCE(t.target, '')) LIKE ?)");
      params.push(`%${search.toLowerCase()}%`, `%${search.toLowerCase()}%`);
    }
    const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const from = `FROM treatments t LEFT JOIN batches b ON b.id = t.batch_id
                  LEFT JOIN crops c ON c.id = b.crop_id
                  LEFT JOIN houses h ON h.id = COALESCE(t.house_id, b.house_id)`;
    const [total, items] = await Promise.all([
      get<{ n: number }>(`SELECT COUNT(*) AS n ${from} ${clause}`, params),
      query(
        `SELECT t.*, b.code AS batch_code, c.name AS crop_name, h.name AS house_name ${from} ${clause}
          ORDER BY t.applied_on DESC, t.created_at DESC LIMIT ? OFFSET ?`,
        [...params, limit, offset],
      ),
    ]);
    return c.json({ items, total: total?.n ?? 0, page, limit }, 200);
  },
);
app.openapi(
  createRoute({
    method: "post",
    path: "/api/treatments",
    summary:
      "Log a spray or feed on a batch or a whole house. With a material and a quantity, its cost is charged to the batch.",
    request: body(Treatment),
    responses: { 201: json(Any), 400: json(Err) },
  }),
  async (c) => {
    const b = c.req.valid("json");
    let houseId = b.house_id ?? null;
    if (b.batch_id) {
      const batch = await get<{ house_id: string | null }>("SELECT house_id FROM batches WHERE id = ?", [b.batch_id]);
      if (!batch) return c.json({ error: "Batch not found" }, 400);
      houseId = houseId ?? batch.house_id;
    }
    let product = b.product;
    let cost = 0;
    if (b.material_id) {
      const m = await get<{ name: string; unit_cost_cents: number }>(
        "SELECT name, unit_cost_cents FROM materials WHERE id = ?",
        [b.material_id],
      );
      if (!m) return c.json({ error: "Material not found" }, 400);
      product = product ?? m.name;
      // Only a treatment on one batch is charged to a batch.
      if (b.batch_id && b.quantity) cost = b.quantity * m.unit_cost_cents;
    }
    const id = await insertRow("treatments", {
      ...b,
      product,
      house_id: houseId,
      applied_on: b.applied_on ?? today(),
      cost_cents: cost,
      applied_by: actor(c),
    });
    return c.json((await get("SELECT * FROM treatments WHERE id = ?", [id]))!, 201);
  },
);
app.openapi(
  createRoute({ method: "delete", path: "/api/treatments/{id}", summary: "Remove a treatment entered by mistake", request: { params: Id }, responses: { 200: json(Any), ...notFound } }),
  async (c) => {
    const res = await run("DELETE FROM treatments WHERE id = ?", [c.req.valid("param").id]);
    return res.changes ? c.json({ ok: true }, 200) : c.json({ error: "Not found" }, 404);
  },
);

// ── Supplier invoices ───────────────────────────────────────────────────────

app.openapi(
  createRoute({
    method: "get",
    path: "/api/invoices",
    summary: "Supplier invoices, newest first",
    request: { query: PageQuery.extend({ status: z.enum(["pending", "reconciled"]).optional() }) },
    responses: { 200: json(Any) },
  }),
  async (c) => {
    const q = c.req.valid("query");
    const { page, limit, offset } = pageParams(q);
    const clause = q.status ? "WHERE i.status = ?" : "";
    const params = q.status ? [q.status] : [];
    const [total, items] = await Promise.all([
      get<{ n: number }>(`SELECT COUNT(*) AS n FROM invoices i ${clause}`, params),
      query(
        `SELECT i.*, s.name AS supplier_name,
                (SELECT COUNT(*) FROM invoice_lines l WHERE l.invoice_id = i.id) AS lines,
                (SELECT COUNT(*) FROM invoice_lines l WHERE l.invoice_id = i.id AND l.material_id IS NULL) AS unmatched
           FROM invoices i LEFT JOIN suppliers s ON s.id = i.supplier_id ${clause}
          ORDER BY COALESCE(i.invoice_date, i.created_at) DESC LIMIT ? OFFSET ?`,
        [...params, limit, offset],
      ),
    ]);
    return c.json({ items, total: total?.n ?? 0, page, limit }, 200);
  },
);
app.openapi(
  createRoute({
    method: "post",
    path: "/api/invoices",
    summary: "Add a supplier invoice with its lines (the agent posts what it read from the PDF or photo)",
    request: body(Invoice),
    responses: { 201: json(Any) },
  }),
  async (c) => {
    const { lines, ...inv } = c.req.valid("json");
    const id = await insertRow("invoices", inv);
    for (const line of lines) await insertRow("invoice_lines", { ...line, invoice_id: id });
    return c.json((await get("SELECT * FROM invoices WHERE id = ?", [id]))!, 201);
  },
);
app.openapi(
  createRoute({ method: "get", path: "/api/invoices/{id}", summary: "An invoice and its lines", request: { params: Id }, responses: { 200: json(Any), ...notFound } }),
  async (c) => {
    const { id } = c.req.valid("param");
    const invoice = await get(
      "SELECT i.*, s.name AS supplier_name FROM invoices i LEFT JOIN suppliers s ON s.id = i.supplier_id WHERE i.id = ?",
      [id],
    );
    if (!invoice) return c.json({ error: "Invoice not found" }, 404);
    const lines = await query(
      `SELECT l.*, m.name AS material_name, m.unit AS material_unit, m.unit_cost_cents AS current_unit_cost_cents
         FROM invoice_lines l LEFT JOIN materials m ON m.id = l.material_id WHERE l.invoice_id = ?`,
      [id],
    );
    return c.json({ invoice, lines }, 200);
  },
);
app.openapi(
  createRoute({
    method: "patch",
    path: "/api/invoice-lines/{id}",
    summary: "Match an invoice line to a material, or correct its quantity or unit cost",
    request: { params: Id, ...body(InvoiceLineEdit) },
    responses: { 200: json(Any), ...notFound },
  }),
  async (c) => {
    const { id } = c.req.valid("param");
    const b = c.req.valid("json");
    const cols = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
    if (cols.length) {
      const res = await run(
        `UPDATE invoice_lines SET ${cols.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`,
        [...cols.map((k) => (b as Record<string, unknown>)[k]), id],
      );
      if (!res.changes) return c.json({ error: "Invoice line not found" }, 404);
    }
    const line = await get("SELECT * FROM invoice_lines WHERE id = ?", [id]);
    return line ? c.json(line, 200) : c.json({ error: "Invoice line not found" }, 404);
  },
);
app.openapi(
  createRoute({
    method: "post",
    path: "/api/invoices/{id}/reconcile",
    summary:
      "Apply an invoice's prices: each line matched to a material sets that material's unit cost and adds it to its price history. Crop costs follow; batches already started keep their cost.",
    request: { params: Id },
    responses: { 200: json(Any), ...notFound },
  }),
  async (c) => {
    const { id } = c.req.valid("param");
    const inv = await get<{ invoice_date: string | null; status: string }>(
      "SELECT invoice_date, status FROM invoices WHERE id = ?",
      [id],
    );
    if (!inv) return c.json({ error: "Invoice not found" }, 404);
    const lines = await query<{ material_id: string; unit_cost_cents: number }>(
      "SELECT material_id, unit_cost_cents FROM invoice_lines WHERE invoice_id = ? AND material_id IS NOT NULL AND unit_cost_cents > 0",
      [id],
    );
    // Reconciling twice must not add the same prices to the history twice.
    await run("DELETE FROM price_history WHERE invoice_id = ?", [id]);
    const on = inv.invoice_date ?? today();
    for (const l of lines) {
      await insertRow("price_history", { material_id: l.material_id, unit_cost_cents: l.unit_cost_cents, effective_on: on, invoice_id: id });
      // A newer invoice already set this material's price: leave it.
      await run(
        `UPDATE materials SET unit_cost_cents = ?, updated_at = datetime('now')
          WHERE id = ? AND NOT EXISTS (
            SELECT 1 FROM price_history WHERE material_id = ? AND effective_on > ?)`,
        [l.unit_cost_cents, l.material_id, l.material_id, on],
      );
    }
    await updateRow("invoices", id, { status: "reconciled" });
    const unmatched = await get<{ n: number }>(
      "SELECT COUNT(*) AS n FROM invoice_lines WHERE invoice_id = ? AND material_id IS NULL",
      [id],
    );
    return c.json({ ok: true, materials_updated: lines.length, lines_unmatched: unmatched?.n ?? 0 }, 200);
  },
);

// ── Till ────────────────────────────────────────────────────────────────────

app.openapi(
  createRoute({
    method: "get",
    path: "/api/till/items",
    summary: "Till products mapped to crops",
    request: { query: z.object({ provider: z.string().optional() }) },
    responses: { 200: json(z.array(Any)) },
  }),
  async (c) => {
    const { provider } = c.req.valid("query");
    return c.json(
      await query(
        `SELECT t.*, c.name AS crop_name FROM till_items t LEFT JOIN crops c ON c.id = t.crop_id
          ${provider ? "WHERE t.provider = ?" : ""} ORDER BY t.provider, t.till_item_name LIMIT 1000`,
        provider ? [provider] : [],
      ),
      200,
    );
  },
);
app.openapi(
  createRoute({
    method: "post",
    path: "/api/till/items",
    summary: "Map a till product to a crop (posting the same product again replaces its crop)",
    request: body(
      z.object({
        provider: z.string().trim().min(1).openapi({ description: "e.g. lightspeed, square, shopify, eposnow" }),
        till_item_id: z.string().trim().min(1),
        till_item_name: z.string().nullish(),
        crop_id: z.string(),
      }),
    ),
    responses: { 201: json(Any), 400: json(Err) },
  }),
  async (c) => {
    const b = c.req.valid("json");
    if (!(await get("SELECT 1 FROM crops WHERE id = ?", [b.crop_id]))) return c.json({ error: "Crop not found" }, 400);
    const id = await mapTillItem(b);
    return c.json((await get("SELECT * FROM till_items WHERE id = ?", [id]))!, 201);
  },
);
app.openapi(
  createRoute({
    method: "post",
    path: "/api/till/import",
    summary:
      "Import one day of till sales. Replaces that provider's sales for the day, so it is safe to post again. Returns products with no crop mapped and pots no batch had left.",
    request: body(
      z.object({
        provider: z.string().trim().min(1),
        date: Day,
        items: z.array(z.object({ till_item_id: z.string(), pots: z.number().int().positive(), name: z.string().optional() })).max(2000),
      }),
    ),
    responses: { 200: json(Any) },
  }),
  async (c) => {
    const b = c.req.valid("json");
    return c.json(await importTillDay(b.provider, b.date, b.items), 200);
  },
);

// ── Documents ───────────────────────────────────────────────────────────────

app.openapi(
  createRoute({
    method: "get",
    path: "/api/documents",
    summary: "Plant passport registration, spray licences and other documents, with status from the expiry date",
    request: { query: z.object({ status: z.enum(["valid", "expiring", "expired"]).optional() }) },
    responses: { 200: json(z.array(Any)) },
  }),
  async (c) => {
    const { status } = c.req.valid("query");
    return c.json(
      await query(
        `SELECT *, ${DOC_STATUS_SQL} AS status FROM documents
          ${status ? `WHERE ${DOC_STATUS_SQL} = ?` : ""} ORDER BY expiry_date IS NULL, expiry_date LIMIT 500`,
        status ? [status] : [],
      ),
      200,
    );
  },
);
app.openapi(
  createRoute({ method: "post", path: "/api/documents", summary: "Add a document", request: body(Doc), responses: { 201: json(Any) } }),
  async (c) => {
    const id = await insertRow("documents", c.req.valid("json"));
    return c.json((await get(`SELECT *, ${DOC_STATUS_SQL} AS status FROM documents WHERE id = ?`, [id]))!, 201);
  },
);
app.openapi(
  createRoute({
    method: "patch",
    path: "/api/documents/{id}",
    summary: "Change a document, e.g. a new expiry date, or reminded_on after reminding the owner",
    request: { params: Id, ...body(DocEdit) },
    responses: { 200: json(Any), ...notFound },
  }),
  async (c) => {
    const { id } = c.req.valid("param");
    if (!(await updateRow("documents", id, c.req.valid("json")))) return c.json({ error: "Document not found" }, 404);
    return c.json((await get(`SELECT *, ${DOC_STATUS_SQL} AS status FROM documents WHERE id = ?`, [id]))!, 200);
  },
);

export default app;
