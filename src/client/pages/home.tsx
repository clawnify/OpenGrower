import { useEffect, useState } from "react";
import { CheckCircle2, ChevronRight, Circle, Coins, Layers, Package, Sprout } from "lucide-react";
import { date, label, money, pct, qty, setCurrency, unitMoney, useApi } from "../lib";
import { Button, Card, CardTitle, Empty, StatTile, Toolbar } from "../ui";
import { navigate } from "../router";
import type { Batch, House } from "../types";
import { FullBar, HouseDialog } from "./houses";
import { ReadyIn, StartBatchDialog } from "./batches";
import { DocStatus } from "./documents";

interface Overview {
  settings?: { business_name: string; currency: string };
  counts: { houses: number; materials: number; crops: number; batches: number };
  totals: {
    batches_open: number;
    pots_alive: number;
    loss_pct: number;
    avg_cost_cents_per_good_pot: number | null;
    stock_cost_cents: number;
  };
  houses: House[];
  ready_soon: Batch[];
  recent_losses: Array<{ id: string; recorded_on: string; pots: number; reason: string; note: string | null; batch_id: string; code: string; crop_name: string }>;
  price_drift: Array<{ material_id: string; name: string; unit: string; current: number; previous: number; pct_change: number; effective_on: string }>;
  documents_due: Array<{ id: string; name: string; expiry_date: string | null; status: "valid" | "expiring" | "expired" }>;
}

export function HomePage() {
  const { data, loading, reload } = useApi<Overview>("/api/overview");
  useEffect(() => setCurrency(data?.settings?.currency), [data?.settings?.currency]);
  const name = data?.settings?.business_name ?? "Home";

  if (loading && !data) {
    return (
      <>
        <Toolbar title="Home" />
        <div aria-busy="true" aria-label="Loading" className="mx-auto grid max-w-6xl gap-4 p-6 md:grid-cols-3">
          {[0, 1, 2].map((i) => <div key={i} className="h-40 animate-pulse rounded-md bg-sunken" />)}
        </div>
      </>
    );
  }
  if (!data) return <Empty title="The overview could not be loaded">Reload the page to try again.</Empty>;
  if (data.counts.batches === 0) return <FirstRun name={name} counts={data.counts} onChange={reload} />;

  const t = data.totals;
  return (
    <>
      <Toolbar title={name} />
      <div className="mx-auto max-w-6xl space-y-4 p-6">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatTile icon={Layers} value={qty(t.pots_alive)} label="Pots on the benches" meta={`in ${t.batches_open} batches`} />
          <StatTile icon={Sprout} value={pct(t.loss_pct)} label="Lost so far" meta="of pots in open batches" tone={t.loss_pct >= 10 ? "danger" : t.loss_pct >= 5 ? "warning" : undefined} />
          <StatTile icon={Coins} value={unitMoney(t.avg_cost_cents_per_good_pot)} label="Average cost per pot" meta="after losses" />
          <StatTile icon={Package} value={money(t.stock_cost_cents)} label="Stock at cost" meta="what the pots left cost" />
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <Card className="md:col-span-2">
            <CardTitle to="/houses" count={data.houses.length}>Houses</CardTitle>
            <ul className="space-y-3 px-5 pb-5">
              {data.houses.map((h) => (
                <li key={h.id}>
                  <div className="mb-1 flex items-baseline justify-between text-[0.8125rem]">
                    <span className="font-medium">{h.name}</span>
                    <span className="tnum text-muted">{Math.round(h.pct_full)}% of {qty(h.bench_area_m2, "m²")}</span>
                  </div>
                  <FullBar pct={h.pct_full} />
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <CardTitle count={data.documents_due.length}>Documents due</CardTitle>
            {data.documents_due.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-muted">Nothing expires in the next 30 days.</p>
            ) : (
              <RowList
                rows={data.documents_due.map((d) => ({
                  key: d.id,
                  to: "/documents",
                  left: d.name,
                  right: <DocStatus status={d.status} expiry={d.expiry_date} />,
                }))}
              />
            )}
          </Card>

          <Card className="md:col-span-2">
            <CardTitle to="/batches" count={data.ready_soon.length}>Ready now or within two weeks</CardTitle>
            {data.ready_soon.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-muted">Nothing is ready or due in the next two weeks.</p>
            ) : (
              <RowList
                rows={data.ready_soon.map((b) => ({
                  key: b.id,
                  to: `/batches/${b.id}`,
                  left: (
                    <>
                      <span className="font-medium">{b.code}</span> {b.crop_name} <span className="text-muted">{b.house_name}</span>
                    </>
                  ),
                  right: (
                    <span className="tnum text-muted">
                      {qty(b.pots_alive)} pots, <ReadyIn day={b.ready_on} />
                    </span>
                  ),
                }))}
              />
            )}
          </Card>

          <Card>
            <CardTitle to="/materials" count={data.price_drift.length}>Price changes</CardTitle>
            {data.price_drift.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-muted">No material has changed price yet.</p>
            ) : (
              <RowList
                rows={data.price_drift.map((d) => ({
                  key: d.material_id,
                  to: "/materials",
                  left: d.name,
                  right: (
                    <span className={`tnum ${d.pct_change > 0 ? "text-danger" : "text-success"}`}>
                      {d.pct_change > 0 ? "+" : ""}
                      {d.pct_change.toFixed(1)}%
                    </span>
                  ),
                }))}
              />
            )}
          </Card>

          <Card className="md:col-span-3">
            <CardTitle count={data.recent_losses.length}>Recent losses</CardTitle>
            {data.recent_losses.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-muted">No losses recorded.</p>
            ) : (
              <RowList
                rows={data.recent_losses.map((l) => ({
                  key: l.id,
                  to: `/batches/${l.batch_id}`,
                  left: (
                    <>
                      <span className="tnum font-medium">{qty(l.pots)} pots</span> of {l.code} {l.crop_name}
                      <span className="text-muted">, {label(l.reason).toLowerCase()}{l.note ? `: ${l.note}` : ""}</span>
                    </>
                  ),
                  right: <span className="text-muted">{date(l.recorded_on)}</span>,
                }))}
              />
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

function RowList({ rows }: { rows: Array<{ key: string; to: string; left: React.ReactNode; right: React.ReactNode }> }) {
  return (
    <ul className="pb-2">
      {rows.map((r) => (
        <li key={r.key}>
          <button
            type="button"
            onClick={() => navigate(r.to)}
            className="flex min-h-9 w-full items-center gap-3 border-t border-rule px-5 py-1.5 text-left text-[0.8125rem] hover:bg-sunken focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span className="min-w-0 flex-1 truncate">{r.left}</span>
            <span className="shrink-0">{r.right}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Before the first batch: four steps, the first unfinished one open. */
function FirstRun({ name, counts, onChange }: { name: string; counts: Overview["counts"]; onChange: () => void }) {
  const [dialog, setDialog] = useState<"house" | "batch" | null>(null);
  const steps = [
    {
      id: "house",
      done: counts.houses > 0,
      title: "Add your houses",
      body: "Each greenhouse, tunnel or outdoor bed with its bench area, so you can see how full it is.",
      action: <Button variant="primary" onClick={() => setDialog("house")}>Add a house</Button>,
    },
    {
      id: "materials",
      done: counts.materials > 0,
      title: "Add your materials",
      body: "Pots, compost, plugs, feed and labels with what one unit costs. Or forward a supplier invoice to your agent and it adds them.",
      action: <Button variant="primary" onClick={() => navigate("/materials")}>Add materials</Button>,
    },
    {
      id: "crops",
      done: counts.crops > 0,
      title: "Describe a crop",
      body: "What goes into one pot, and an overhead for heat and labour. This gives its cost per pot.",
      action: <Button variant="primary" onClick={() => navigate("/crops")}>Add a crop</Button>,
    },
    {
      id: "batch",
      done: counts.batches > 0,
      title: "Start your first batch",
      body: "Pot up a crop in a house. From then on, record losses and sprays against it.",
      action: <Button variant="primary" onClick={() => setDialog("batch")}>Start a batch</Button>,
    },
  ];
  const open = steps.find((s) => !s.done)?.id;
  const done = steps.filter((s) => s.done).length;
  return (
    <>
      <Toolbar title={name} />
      <div className="mx-auto max-w-2xl p-6">
        <Card>
          <div className="px-5 pt-5 pb-3">
            <h2 className="text-xl font-semibold text-foreground">Get set up</h2>
            <p className="tnum mt-1 text-sm text-muted">{done} of {steps.length} steps</p>
          </div>
          <ol>
            {steps.map((s) => (
              <li key={s.id} className="border-t border-rule px-5">
                {s.id === open ? (
                  <div className="flex gap-3 py-4">
                    <Circle className="mt-0.5 size-5 shrink-0 text-muted" aria-hidden />
                    <div className="space-y-3">
                      <div>
                        <h3 className="text-[0.9375rem] font-semibold text-foreground">{s.title}</h3>
                        <p className="mt-1 text-sm text-muted">{s.body}</p>
                      </div>
                      {s.action}
                    </div>
                  </div>
                ) : (
                  <div className="flex h-14 items-center gap-3">
                    {s.done ? (
                      <CheckCircle2 className="size-5 shrink-0 text-success" aria-label="Done" />
                    ) : (
                      <Circle className="size-5 shrink-0 text-faint" aria-hidden />
                    )}
                    <span className={`flex-1 text-[0.9375rem] ${s.done ? "text-muted" : "text-foreground"}`}>{s.title}</span>
                    <ChevronRight className="size-4 text-faint" aria-hidden />
                  </div>
                )}
              </li>
            ))}
          </ol>
        </Card>
        <p className="mt-4 text-sm text-muted">
          Or ask your agent: "Set up OpenGrower from my supplier invoices and my greenhouse list."
        </p>
      </div>
      <HouseDialog open={dialog === "house"} onOpenChange={(o) => setDialog(o ? "house" : null)} onDone={onChange} />
      <StartBatchDialog open={dialog === "batch"} onOpenChange={(o) => setDialog(o ? "batch" : null)} onDone={onChange} />
    </>
  );
}
