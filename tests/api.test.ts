import { describe, expect, it } from "vitest";
import app from "../src/server/index";
import { createTestD1 } from "./d1";

// The deployed shape: the org is set and every request says who is calling.
const MEMBER = {
  "Content-Type": "application/json",
  "X-Clawnify-Caller": "user",
  "X-Clawnify-User-Id": "usr_1",
  "X-Clawnify-User-Name": "Sam Grower",
  "X-Clawnify-User-Role": "member",
};
const AGENT = { "Content-Type": "application/json", "X-Clawnify-Caller": "agent" };

function client(opts: { seed?: boolean } = {}) {
  const env = { DB: createTestD1(opts), CLAWNIFY_ORG_ID: "org_test" };
  const call = async (method: string, path: string, data?: unknown, headers: Record<string, string> = MEMBER) => {
    const res = await app.request(
      path,
      { method, headers, body: data === undefined ? undefined : JSON.stringify(data) },
      env,
    );
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  return {
    get: (p: string, h?: Record<string, string>) => call("GET", p, undefined, h),
    post: (p: string, d: unknown, h?: Record<string, string>) => call("POST", p, d, h),
    patch: (p: string, d: unknown, h?: Record<string, string>) => call("PATCH", p, d, h),
    put: (p: string, d: unknown, h?: Record<string, string>) => call("PUT", p, d, h),
    del: (p: string, h?: Record<string, string>) => call("DELETE", p, undefined, h),
  };
}

/** A geranium crop costing 34 cents of materials and 7 of overhead, and House 2. */
async function geraniumSetup(api: ReturnType<typeof client>) {
  const m = async (name: string, category: string, unit: string, unit_cost_cents: number) =>
    (await api.post("/api/materials", { name, category, unit, unit_cost_cents })).body.id as string;
  const pot = await m("Pot 12 cm", "pot", "pot", 7);
  const compost = await m("Potting compost", "substrate", "litre", 9);
  const plug = await m("Geranium plug", "plug", "plug", 19);
  const feed = await m("Slow-release fertiliser", "fertiliser", "g", 0.4);
  const label = await m("Plant label", "label", "label", 1);
  const fungicide = await m("Fungicide", "crop_protection", "ml", 3.8);
  const crop = (
    await api.post("/api/crops", { name: "Geranium", pot_size: "12 cm", weeks_to_ready: 7, pots_per_m2: 40, overhead_cents_per_pot: 7 })
  ).body.id as string;
  for (const [id, qty] of [[pot, 1], [compost, 0.6], [plug, 1], [feed, 4], [label, 1]] as const) {
    expect((await api.put(`/api/crops/${crop}/materials/${id}`, { qty_per_pot: qty })).status).toBe(200);
  }
  const house = (await api.post("/api/houses", { name: "House 2", bench_area_m2: 160 })).body.id as string;
  return { crop, house, compost, fungicide };
}

describe("OpenGrower", () => {
  it("costs a pot from its materials and shows the space a batch takes", async () => {
    const api = client();
    const { crop, house } = await geraniumSetup(api);

    const cost = (await api.get(`/api/crops/${crop}`)).body.cost;
    expect(cost.material_cents_per_pot).toBeCloseTo(34, 6);
    expect(cost.cost_cents_per_pot).toBeCloseTo(41, 6);

    const start = await api.post("/api/batches", { crop_id: crop, house_id: house, started_on: "2026-03-01", pots_started: 2000 });
    expect(start.status).toBe(201);
    expect(start.body.code).toBe("26-001");
    expect(start.body.ready_on).toBe("2026-04-19"); // seven weeks
    expect(start.body.space_m2).toBe(50);

    // A second batch in the same house brings it to about 60%.
    const petunia = (await api.post("/api/crops", { name: "Petunia", pots_per_m2: 45 })).body.id;
    await api.post("/api/batches", { crop_id: petunia, house_id: house, started_on: "2026-03-10", pots_started: 2000 });
    const [h] = (await api.get("/api/houses?on=2026-03-15")).body;
    expect(h.space_used_m2).toBeCloseTo(94.4, 1);
    expect(h.pct_full).toBeCloseTo(59, 0);
    // Before the petunias were potted, only the geraniums were there.
    const [early] = (await api.get("/api/houses?on=2026-03-05")).body;
    expect(early.space_used_m2).toBe(50);
  });

  it("reprices the crop from a supplier invoice but keeps a started batch at its cost", async () => {
    const api = client();
    const { crop, house, compost } = await geraniumSetup(api);
    const batch = (await api.post("/api/batches", { crop_id: crop, house_id: house, pots_started: 2000 })).body;

    const inv = await api.post(
      "/api/invoices",
      {
        invoice_number: "VS-5002",
        invoice_date: "2099-01-10",
        source: "agent",
        total_cents: 29160,
        lines: [
          { description: "Potting compost 70 L x 43", material_id: compost, qty: 3000, unit_cost_cents: 9.72, line_total_cents: 29160 },
          { description: "Pallet charge", qty: 1, unit_cost_cents: 1000, line_total_cents: 1000 },
        ],
      },
      AGENT,
    );
    expect(inv.status).toBe(201);
    const rec = await api.post(`/api/invoices/${inv.body.id}/reconcile`, {}, AGENT);
    expect(rec.body).toMatchObject({ materials_updated: 1, lines_unmatched: 1 });
    // Reconciling again must not add the price to the history twice.
    await api.post(`/api/invoices/${inv.body.id}/reconcile`, {}, AGENT);
    const prices = (await api.get(`/api/materials/${compost}/prices`)).body;
    expect(prices.filter((p: { invoice_id: string }) => p.invoice_id === inv.body.id)).toHaveLength(1);

    const cost = (await api.get(`/api/crops/${crop}`)).body.cost;
    expect(cost.cost_cents_per_pot).toBeCloseTo(41 + 0.6 * 0.72, 6); // compost up 8%
    const after = (await api.get(`/api/batches/${batch.id}`)).body.batch;
    expect(after.cost_cents_per_good_pot).toBeCloseTo(41, 6);

    const overview = (await api.get("/api/overview")).body;
    expect(overview.price_drift[0]).toMatchObject({ name: "Potting compost", pct_change: 8 });
  });

  it("spreads losses and a spray over the pots that are left", async () => {
    const api = client();
    const { crop, house, fungicide } = await geraniumSetup(api);
    const batch = (await api.post("/api/batches", { crop_id: crop, house_id: house, started_on: "2026-03-01", pots_started: 2000 })).body;

    const spray = await api.post("/api/treatments", {
      batch_id: batch.id,
      applied_on: "2026-03-20",
      material_id: fungicide,
      quantity: 250,
      target: "Botrytis",
      rate: "1 ml/L",
    });
    expect(spray.status).toBe(201);
    expect(spray.body).toMatchObject({ product: "Fungicide", cost_cents: 950, house_id: house, applied_by: "Sam Grower" });

    const loss = await api.post(`/api/batches/${batch.id}/losses`, { pots: 140, reason: "disease", recorded_on: "2026-03-22" });
    expect(loss.status).toBe(201);
    expect(loss.body.pots_alive).toBe(1860);
    expect(loss.body.loss_pct).toBe(7);
    expect(loss.body.cost_cents_per_good_pot).toBeCloseTo((2000 * 41 + 950) / 1860, 6);

    // More pots than are left is refused.
    expect((await api.post(`/api/batches/${batch.id}/losses`, { pots: 5000 })).status).toBe(400);

    // A sale takes pots off the bench but does not change what a pot cost.
    const sold = (await api.post(`/api/batches/${batch.id}/sales`, { pots: 60 })).body;
    expect(sold.pots_alive).toBe(1800);
    expect(sold.cost_cents_per_good_pot).toBeCloseTo((2000 * 41 + 950) / 1860, 6);

    const log = (await api.get(`/api/treatments?batch_id=${batch.id}`)).body;
    expect(log.items[0]).toMatchObject({ target: "Botrytis", batch_code: "26-001", house_name: "House 2" });
  });

  it("imports a day of till sales oldest batch first, and posting the day again replaces it", async () => {
    const api = client();
    const { crop, house } = await geraniumSetup(api);
    const old = (await api.post("/api/batches", { crop_id: crop, house_id: house, started_on: "2026-02-01", pots_started: 100 })).body;
    const fresh = (await api.post("/api/batches", { crop_id: crop, house_id: house, started_on: "2026-03-01", pots_started: 500 })).body;
    await api.post("/api/till/items", { provider: "lightspeed", till_item_id: "GER-12", till_item_name: "Geranium 12cm", crop_id: crop }, AGENT);

    const day = { provider: "lightspeed", date: "2026-04-20", items: [{ till_item_id: "GER-12", pots: 130 }, { till_item_id: "MYSTERY", pots: 3 }] };
    const first = (await api.post("/api/till/import", day, AGENT)).body;
    expect(first.imported_pots).toBe(130);
    expect(first.unmapped).toEqual([{ till_item_id: "MYSTERY", pots: 3 }]);
    expect(first.short).toEqual([]);
    expect((await api.get(`/api/batches/${old.id}`)).body.batch.pots_alive).toBe(0);
    expect((await api.get(`/api/batches/${fresh.id}`)).body.batch.pots_alive).toBe(470);

    // The same day posted again counts once.
    await api.post("/api/till/import", day, AGENT);
    expect((await api.get(`/api/batches/${fresh.id}`)).body.batch.pots_alive).toBe(470);

    // Selling more than the benches hold is reported, not invented.
    const over = (await api.post("/api/till/import", { ...day, date: "2026-04-21", items: [{ till_item_id: "GER-12", pots: 1000 }] }, AGENT)).body;
    expect(over.imported_pots).toBe(470);
    expect(over.short).toEqual([{ crop_id: crop, till_item_id: "GER-12", pots: 530 }]);
  });

  it("lets members and the agent write, and nobody else", async () => {
    const api = client();
    const house = { name: "Tunnel A", bench_area_m2: 300 };
    expect((await api.post("/api/houses", house)).status).toBe(201);
    expect((await api.post("/api/houses", house, AGENT)).status).toBe(201);
    const noRole = { ...MEMBER, "X-Clawnify-User-Role": "" };
    expect((await api.post("/api/houses", house, noRole)).status).toBe(403);
    expect((await api.post("/api/houses", house, { "Content-Type": "application/json", "X-Clawnify-Caller": "public" })).status).toBe(403);
    expect((await api.post("/api/houses", house, { "Content-Type": "application/json" })).status).toBe(403);
    // Reads stay open to whoever the platform lets in.
    expect((await api.get("/api/houses", noRole)).status).toBe(200);
  });

  it("changes only the fields sent", async () => {
    const api = client();
    const pot = (await api.post("/api/materials", { name: "Pot 12", category: "pot", unit: "piece", unit_cost_cents: 9.72 })).body;
    const material = (await api.patch(`/api/materials/${pot.id}`, { name: "Pot 12 cm" })).body;
    expect(material).toMatchObject({ name: "Pot 12 cm", category: "pot", unit: "piece", unit_cost_cents: 9.72 });
    const house = (await api.post("/api/houses", { name: "House 4", kind: "tunnel", bench_area_m2: 80 })).body;
    expect((await api.patch(`/api/houses/${house.id}`, { name: "Tunnel 4" })).body).toMatchObject({ kind: "tunnel", bench_area_m2: 80 });
    // Whether .partial() fills a default in depends on the zod version, and a
    // build may resolve another than this one: no edit may carry a default.
    const spec = (await api.get("/api/openapi.json")).body;
    const filled = Object.entries<any>(spec.paths).flatMap(([path, methods]) =>
      Object.entries<any>(methods.patch?.requestBody?.content["application/json"].schema.properties ?? {})
        .filter(([, field]) => "default" in field).map(([name]) => `${path} ${name}`));
    expect(filled).toEqual([]);
  });

  it("ignores columns a request body is not allowed to set", async () => {
    const api = client();
    const res = await api.post("/api/houses", { name: "House 9", bench_area_m2: 10, "id = 'x', name": "y", created_at: "1999-01-01" });
    expect(res.status).toBe(201);
    expect(res.body.created_at).not.toBe("1999-01-01");
    const bad = await api.patch(`/api/houses/${res.body.id}`, { "name = (SELECT 1) --": "x" });
    expect(bad.status).toBe(200);
    expect(bad.body.name).toBe("House 9");
  });

  it("serves the demo seed: House 2 about 60% full, a pending invoice, the plant passport due", async () => {
    const api = client({ seed: true });
    const o = (await api.get("/api/overview")).body;
    const house2 = o.houses.find((h: { name: string }) => h.name === "House 2");
    expect(house2.pct_full).toBeCloseTo(59, 0);
    expect(o.documents_due.map((d: { kind: string }) => d.kind)).toEqual(["plant_passport"]);
    const crops = (await api.get("/api/crops")).body;
    expect(crops.find((c: { name: string }) => c.name === "Geranium").cost_cents_per_pot).toBeCloseTo(41, 6);
    const pending = (await api.get("/api/invoices?status=pending")).body;
    expect(pending.items[0]).toMatchObject({ invoice_number: "GP-20931", unmatched: 1 });
    const batches = (await api.get("/api/batches?status=open")).body;
    expect(batches.total).toBe(5);
    // The agent learns the API from the generated spec: every route is in it.
    const spec = (await api.get("/api/openapi.json")).body;
    expect(Object.keys(spec.paths)).toEqual(
      expect.arrayContaining(["/api/batches", "/api/batches/{id}/losses", "/api/treatments", "/api/invoices/{id}/reconcile", "/api/till/import"]),
    );
  });
});
