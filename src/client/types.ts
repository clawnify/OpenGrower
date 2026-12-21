import { useApi, type Paged } from "./lib";
import type { Option } from "./forms";

export interface Batch {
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
  cost_cents_per_good_pot: number;
  sale_price_cents: number | null;
  notes: string | null;
}

export interface Crop {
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

export interface House {
  id: string;
  name: string;
  kind: string;
  bench_area_m2: number;
  notes: string | null;
  space_used_m2: number;
  pct_full: number;
  batches: Array<Pick<Batch, "id" | "code" | "crop_name" | "started_on" | "ready_on" | "status" | "pots_alive" | "space_m2">>;
}

export interface Material {
  id: string;
  name: string;
  category: string;
  unit: string;
  unit_cost_cents: number;
  supplier_id: string | null;
  supplier_name: string | null;
  used_in_crops: number;
  price_updated_on: string | null;
}

export interface Treatment {
  id: string;
  applied_on: string;
  batch_id: string | null;
  house_id: string | null;
  kind: string;
  material_id: string | null;
  product: string;
  target: string | null;
  rate: string | null;
  quantity: number | null;
  cost_cents: number;
  reentry_hours: number | null;
  applied_by: string | null;
  note: string | null;
  batch_code?: string | null;
  crop_name?: string | null;
  house_name?: string | null;
}

export interface Supplier {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
}

export const MATERIAL_CATEGORIES = ["pot", "substrate", "plug", "seed", "fertiliser", "crop_protection", "label", "other"];
export const LOSS_REASONS = ["disease", "pests", "cold", "heat", "drought", "damage", "unsold", "other"];
export const TREATMENT_KINDS = ["spray", "fertiliser", "biocontrol", "growth_regulator", "other"];
export const HOUSE_KINDS = ["greenhouse", "tunnel", "outdoor", "shade"];
export const DOC_KINDS = ["plant_passport", "spray_licence", "certificate", "insurance", "other"];

/** Lists that the pickers in the dialogs choose from. */
export function useChoices() {
  const crops = useApi<Crop[]>("/api/crops");
  const houses = useApi<House[]>("/api/houses");
  const materials = useApi<Material[]>("/api/materials");
  const batches = useApi<Paged<Batch>>("/api/batches?status=open&limit=100");
  return {
    crops: (crops.data ?? []).map<Option>((c) => ({ value: c.id, label: c.name, hint: c.pot_size ?? undefined })),
    cropById: new Map((crops.data ?? []).map((c) => [c.id, c])),
    houses: (houses.data ?? []).map<Option>((h) => ({ value: h.id, label: h.name, hint: `${Math.round(h.pct_full)}% full` })),
    materials: (materials.data ?? []).map<Option>((m) => ({ value: m.id, label: m.name, hint: m.unit })),
    materialById: new Map((materials.data ?? []).map((m) => [m.id, m])),
    batches: (batches.data?.items ?? []).map<Option>((b) => ({ value: b.id, label: `${b.code} ${b.crop_name}`, hint: b.house_name ?? undefined })),
  };
}

export const choicesOf = (values: string[]): Option[] =>
  values.map((v) => ({ value: v, label: (v.charAt(0).toUpperCase() + v.slice(1)).replaceAll("_", " ") }));
