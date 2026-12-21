-- OpenGrower: production records for a garden centre or nursery that grows
-- its own plants. What is growing where, what it costs per pot, what was
-- sprayed, what was lost and what was sold.
--
-- The app owns the records and the arithmetic. Reading supplier invoices, the
-- till sync and reminders are done by the workspace's agent over this app's
-- JSON API (see agent.md).
--
-- Conventions: one D1 database per deployed app, so there is no org_id column.
-- Primary keys are UUID text set by the server. Dates are 'YYYY-MM-DD' text.
-- Totals are integer cents. A material's unit cost is REAL cents, because one
-- litre of substrate or one label costs a fraction of a cent and rounding it
-- to whole cents would put the cost per pot several percent out.
-- This file is DDL only: demo data lives in demo/seed.sql.

-- ─── Settings (one row) ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  business_name TEXT NOT NULL DEFAULT 'My nursery',
  currency TEXT NOT NULL DEFAULT 'EUR',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ─── Suppliers ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS suppliers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_suppliers_name ON suppliers(name);

-- ─── Materials: pots, substrate, plugs, fertiliser, sprays, labels ──────────
-- `unit` is the unit the cost is per (pot, litre, plug, kg, label).
-- `unit_cost_cents` is kept current by reconciled supplier invoices; every
-- change is also appended to price_history.
CREATE TABLE IF NOT EXISTS materials (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'other'
    CHECK (category IN ('pot','substrate','plug','seed','fertiliser','crop_protection','label','other')),
  unit TEXT NOT NULL DEFAULT 'unit',
  unit_cost_cents REAL NOT NULL DEFAULT 0,
  supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_materials_name ON materials(name);

-- ─── Crops: what goes into one pot ──────────────────────────────────────────
-- A crop is a recipe for one finished pot: its materials per pot plus an
-- overhead per pot (heating, water, labour) the grower estimates.
CREATE TABLE IF NOT EXISTS crops (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  pot_size TEXT,
  weeks_to_ready INTEGER,
  pots_per_m2 REAL NOT NULL DEFAULT 25,
  overhead_cents_per_pot REAL NOT NULL DEFAULT 0,
  sale_price_cents INTEGER,
  notes TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_crops_name ON crops(name);

CREATE TABLE IF NOT EXISTS crop_materials (
  id TEXT PRIMARY KEY,
  crop_id TEXT NOT NULL REFERENCES crops(id) ON DELETE CASCADE,
  material_id TEXT NOT NULL REFERENCES materials(id) ON DELETE RESTRICT,
  qty_per_pot REAL NOT NULL CHECK (qty_per_pot > 0),
  UNIQUE (crop_id, material_id)
);
CREATE INDEX IF NOT EXISTS idx_crop_materials_crop ON crop_materials(crop_id);
CREATE INDEX IF NOT EXISTS idx_crop_materials_material ON crop_materials(material_id);

-- ─── Houses: greenhouses, tunnels and outdoor beds ──────────────────────────
CREATE TABLE IF NOT EXISTS houses (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'greenhouse'
    CHECK (kind IN ('greenhouse','tunnel','outdoor','shade')),
  bench_area_m2 REAL NOT NULL CHECK (bench_area_m2 > 0),
  notes TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ─── Batches: one sowing or potting of one crop in one house ────────────────
-- The material cost per pot is copied from the crop when the batch is
-- started, so later price changes reprice new batches, not ones already potted.
-- Pots alive = pots_started - losses - sales.
-- Space taken = pots alive / pots_per_m2.
CREATE TABLE IF NOT EXISTS batches (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  crop_id TEXT NOT NULL REFERENCES crops(id) ON DELETE RESTRICT,
  house_id TEXT REFERENCES houses(id) ON DELETE SET NULL,
  started_on TEXT NOT NULL,
  ready_on TEXT,
  pots_started INTEGER NOT NULL CHECK (pots_started > 0),
  pots_per_m2 REAL NOT NULL CHECK (pots_per_m2 > 0),
  material_cents_per_pot REAL NOT NULL DEFAULT 0,
  overhead_cents_per_pot REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'growing' CHECK (status IN ('growing','ready','closed')),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_batches_house ON batches(house_id, status);
CREATE INDEX IF NOT EXISTS idx_batches_crop ON batches(crop_id, status);
CREATE INDEX IF NOT EXISTS idx_batches_ready ON batches(ready_on);

-- ─── Losses ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS losses (
  id TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  recorded_on TEXT NOT NULL,
  pots INTEGER NOT NULL CHECK (pots > 0),
  reason TEXT NOT NULL DEFAULT 'other'
    CHECK (reason IN ('disease','pests','cold','heat','drought','damage','unsold','other')),
  note TEXT,
  recorded_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_losses_batch ON losses(batch_id);
CREATE INDEX IF NOT EXISTS idx_losses_date ON losses(recorded_on);

-- ─── Treatments: the spray and fertiliser log ───────────────────────────────
-- Applied to one batch or to a whole house. When the product is a material,
-- `quantity` (in the material's unit) is costed and charged to the batch; a
-- whole-house treatment is not charged to any one batch.
CREATE TABLE IF NOT EXISTS treatments (
  id TEXT PRIMARY KEY,
  applied_on TEXT NOT NULL,
  batch_id TEXT REFERENCES batches(id) ON DELETE CASCADE,
  house_id TEXT REFERENCES houses(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'spray'
    CHECK (kind IN ('spray','fertiliser','biocontrol','growth_regulator','other')),
  material_id TEXT REFERENCES materials(id) ON DELETE SET NULL,
  product TEXT NOT NULL,
  target TEXT,
  rate TEXT,
  quantity REAL,
  cost_cents REAL NOT NULL DEFAULT 0,
  reentry_hours INTEGER,
  applied_by TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (batch_id IS NOT NULL OR house_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_treatments_batch ON treatments(batch_id);
CREATE INDEX IF NOT EXISTS idx_treatments_house ON treatments(house_id);
CREATE INDEX IF NOT EXISTS idx_treatments_date ON treatments(applied_on);

-- ─── Sales out of a batch ───────────────────────────────────────────────────
-- Entered by hand or imported from the till. A till import replaces that
-- provider's sales for that day, so a retried sync never counts twice.
CREATE TABLE IF NOT EXISTS sales (
  id TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  sold_on TEXT NOT NULL,
  pots INTEGER NOT NULL CHECK (pots > 0),
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','till')),
  provider TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sales_batch ON sales(batch_id);
CREATE INDEX IF NOT EXISTS idx_sales_import ON sales(source, provider, sold_on);

-- A till product mapped to a crop. Sales import against the oldest batch of
-- that crop with pots left.
CREATE TABLE IF NOT EXISTS till_items (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  till_item_id TEXT NOT NULL,
  till_item_name TEXT,
  crop_id TEXT NOT NULL REFERENCES crops(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (provider, till_item_id)
);

-- ─── Supplier invoices ──────────────────────────────────────────────────────
-- The agent reads an invoice and posts it with its lines. Reconciling writes
-- each matched line's unit cost to the material and appends price_history.
CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
  invoice_number TEXT,
  invoice_date TEXT,
  total_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','reconciled')),
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','agent')),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_invoices_date ON invoices(invoice_date);

CREATE TABLE IF NOT EXISTS invoice_lines (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  material_id TEXT REFERENCES materials(id) ON DELETE SET NULL,
  description TEXT NOT NULL,
  qty REAL NOT NULL DEFAULT 0,
  unit_cost_cents REAL NOT NULL DEFAULT 0,
  line_total_cents INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_invoice_lines_invoice ON invoice_lines(invoice_id);

CREATE TABLE IF NOT EXISTS price_history (
  id TEXT PRIMARY KEY,
  material_id TEXT NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  unit_cost_cents REAL NOT NULL,
  effective_on TEXT NOT NULL,
  invoice_id TEXT REFERENCES invoices(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_price_history_material ON price_history(material_id, effective_on);

-- ─── Documents with an expiry: plant passport registration, spray licences ──
-- Whether a document is expiring is worked out from expiry_date when read,
-- never stored, so it cannot go stale.
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT 'other'
    CHECK (kind IN ('plant_passport','spray_licence','certificate','insurance','other')),
  name TEXT NOT NULL,
  reference TEXT,
  expiry_date TEXT,
  reminded_on TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_documents_expiry ON documents(expiry_date);
