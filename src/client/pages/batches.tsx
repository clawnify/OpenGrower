import { useEffect, useState } from "react";
import { CalendarDays, Coins, Layers, Sprout, Trash2 } from "lucide-react";
import {
  date,
  daysFromToday,
  label,
  money,
  pct,
  qty,
  send,
  todayISO,
  unitMoney,
  useApi,
  type Paged,
} from "../lib";
import { Badge, Button, Card, CardTitle, Chip, Empty, Note, StatTile, Table, TableSkeleton, Td, Th, Toolbar, Tr } from "../ui";
import { Combobox, Field, FormDialog, NumberInput, TextInput, num, useSubmit } from "../forms";
import { LOSS_REASONS, choicesOf, useChoices, type Batch, type Treatment } from "../types";
import { TreatmentDialog } from "./treatments";
import { navigate } from "../router";

export function StatusBadge({ status }: { status: Batch["status"] }) {
  if (status === "ready") return <Badge tone="success">Ready</Badge>;
  if (status === "growing") return <Badge tone="info">Growing</Badge>;
  return <Chip>Closed</Chip>;
}

export function ReadyIn({ day }: { day: string | null }) {
  const d = daysFromToday(day);
  if (d == null) return <span className="text-muted">Not set</span>;
  const when = d === 0 ? "today" : d > 0 ? `in ${d} days` : `${-d} days ago`;
  return (
    <span>
      {date(day)} <span className="text-muted">({when})</span>
    </span>
  );
}

const FILTERS = [
  { id: "open", label: "On the benches" },
  { id: "ready", label: "Ready" },
  { id: "growing", label: "Growing" },
  { id: "closed", label: "Closed" },
] as const;

export function BatchesPage() {
  const [status, setStatus] = useState<(typeof FILTERS)[number]["id"]>("open");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [starting, setStarting] = useState(false);
  useEffect(() => setPage(1), [status, search]);
  const path = `/api/batches?status=${status}&page=${page}&limit=50${search ? `&search=${encodeURIComponent(search)}` : ""}`;
  const { data, loading, reload } = useApi<Paged<Batch>>(path);
  const rows = data?.items ?? [];
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <>
      <Toolbar
        title="Batches"
        count={data?.total}
        action={
          <Button variant="primary" onClick={() => setStarting(true)}>
            <Sprout /> Start batch
          </Button>
        }
      />
      <div className="flex flex-wrap items-center gap-1.5 border-b border-rule px-4 py-2">
        {FILTERS.map((f) => (
          <Button
            key={f.id}
            variant="ghost"
            aria-pressed={status === f.id}
            className={status === f.id ? "bg-sunken text-foreground" : ""}
            onClick={() => setStatus(f.id)}
          >
            {f.label}
          </Button>
        ))}
        <TextInput
          aria-label="Search batches"
          placeholder="Search code or crop"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="ml-auto h-7 w-56"
        />
      </div>
      {loading && !data ? (
        <TableSkeleton columns={8} />
      ) : rows.length === 0 ? (
        search || status !== "open" ? (
          <Empty title="No batches match" action={<Button onClick={() => { setSearch(""); setStatus("open"); }}>Clear the filter</Button>}>
            Nothing {status === "open" ? "on the benches" : `marked ${status}`}
            {search ? ` matches "${search}"` : ""}.
          </Empty>
        ) : (
          <Empty title="Nothing on the benches" action={<Button variant="primary" onClick={() => setStarting(true)}>Start a batch</Button>}>
            A batch is one potting of one crop in one house. Its cost per pot is fixed from the crop's materials when it starts.
          </Empty>
        )
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Batch</Th>
                <Th>Crop</Th>
                <Th>House</Th>
                <Th>Ready</Th>
                <Th num>Pots left</Th>
                <Th num>Lost</Th>
                <Th num>Space</Th>
                <Th num>Cost per pot</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((b) => (
                <Tr key={b.id} to={`/batches/${b.id}`}>
                  <Td className="font-medium">{b.code}</Td>
                  <Td>{b.crop_name}</Td>
                  <Td muted>{b.house_name ?? "No house"}</Td>
                  <Td><ReadyIn day={b.ready_on} /></Td>
                  <Td num>
                    {qty(b.pots_alive)} <span className="text-muted">of {qty(b.pots_started)}</span>
                  </Td>
                  <Td num muted={b.loss_pct === 0}>{pct(b.loss_pct)}</Td>
                  <Td num muted>{qty(b.space_m2, "m²")}</Td>
                  <Td num>{unitMoney(b.cost_cents_per_good_pot)}</Td>
                  <Td><StatusBadge status={b.status} /></Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          <div className="flex items-center justify-between px-4 py-3">
            <Note>Cost per pot spreads everything spent on a batch over the pots that did not die.</Note>
            {pages > 1 && (
              <div className="flex items-center gap-1.5">
                <span className="tnum text-[0.8125rem] text-muted">Page {page} of {pages}</span>
                <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
                <Button disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
              </div>
            )}
          </div>
        </>
      )}
      <StartBatchDialog open={starting} onOpenChange={setStarting} onDone={(b) => { reload(); navigate(`/batches/${b.id}`); }} />
    </>
  );
}

export function StartBatchDialog({
  open,
  onOpenChange,
  onDone,
  cropId,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onDone: (b: Batch) => void;
  cropId?: string;
}) {
  const choices = useChoices();
  const [crop, setCrop] = useState(cropId ?? "");
  const [house, setHouse] = useState("");
  const [pots, setPots] = useState("");
  const [started, setStarted] = useState(todayISO());
  const [ready, setReady] = useState("");
  const { busy, error, run } = useSubmit();
  const c = choices.cropById.get(crop);
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Start a batch"
      description="The crop's material cost per pot is fixed on the batch today. Later price changes reprice new batches only."
      submitLabel="Start batch"
      busy={busy}
      error={error}
      onSubmit={() =>
        run(
          async () => {
            if (!crop) throw new Error("Choose a crop.");
            const n = num(pots);
            if (!n || !Number.isInteger(n) || n <= 0) throw new Error("Pots must be a whole number above 0.");
            const b = (await send("POST", "/api/batches", {
              crop_id: crop,
              house_id: house || null,
              pots_started: n,
              started_on: started,
              ...(ready ? { ready_on: ready } : {}),
            })) as Batch;
            onDone(b);
          },
          () => onOpenChange(false),
        )
      }
    >
      <Field label="Crop" hint={c ? `${unitMoney(c.cost_cents_per_pot)} a pot at today's prices` : undefined}>
        <Combobox ariaLabel="Crop" options={choices.crops} value={crop} onChange={setCrop} placeholder="Choose a crop" />
      </Field>
      <Field label="House">
        <Combobox ariaLabel="House" options={choices.houses} value={house} onChange={setHouse} placeholder="Choose a house" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Pots">
          <NumberInput value={pots} onChange={setPots} placeholder="2000" />
        </Field>
        <Field label="Started on">
          <TextInput type="date" value={started} onChange={(e) => setStarted(e.target.value)} required />
        </Field>
      </div>
      <Field label="Ready on" hint={c?.weeks_to_ready != null ? `Leave empty for ${c.weeks_to_ready} weeks after the start.` : undefined}>
        <TextInput type="date" value={ready} onChange={(e) => setReady(e.target.value)} />
      </Field>
    </FormDialog>
  );
}

interface Detail {
  batch: Batch;
  losses: Array<{ id: string; recorded_on: string; pots: number; reason: string; note: string | null; recorded_by: string | null }>;
  treatments: Treatment[];
  sales: Array<{ id: string; sold_on: string; pots: number; source: string; provider: string | null }>;
}

export function BatchDetailPage({ id }: { id: string }) {
  const { data, loading, error, reload } = useApi<Detail>(`/api/batches/${id}`);
  const [dialog, setDialog] = useState<"loss" | "sale" | "treatment" | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const b = data?.batch;

  const act = async (fn: () => Promise<unknown>) => {
    setActionError(null);
    try {
      await fn();
      reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    }
  };

  if (error) {
    return (
      <>
        <Toolbar back={{ label: "Batches", to: "/batches" }} title="Batch" />
        <Empty title="This batch could not be loaded">{error}</Empty>
      </>
    );
  }

  return (
    <>
      <Toolbar
        back={{ label: "Batches", to: "/batches" }}
        title={b ? `${b.code} ${b.crop_name}` : "Batch"}
        action={
          b && b.status !== "closed" ? (
            <Button variant="primary" onClick={() => setDialog("loss")}>Record loss</Button>
          ) : undefined
        }
      />
      <div className="mx-auto max-w-5xl space-y-4 p-6">
        {actionError && <p role="alert" className="rounded-sm bg-danger-tint px-3 py-2 text-sm text-danger">{actionError}</p>}
        {loading && !data ? (
          <div aria-busy="true" aria-label="Loading" className="space-y-4">
            <div className="h-24 animate-pulse rounded-md bg-sunken" />
            <div className="h-64 animate-pulse rounded-md bg-sunken" />
          </div>
        ) : b && data ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={b.status} />
              <Chip>{b.house_name ?? "No house"}</Chip>
              <span className="text-sm text-muted">Started {date(b.started_on)}, ready <ReadyIn day={b.ready_on} /></span>
              <span className="flex flex-wrap gap-1.5 sm:ml-auto">
                {b.status !== "closed" && (
                  <>
                    <Button onClick={() => setDialog("treatment")}>Log treatment</Button>
                    <Button onClick={() => setDialog("sale")}>Record sale</Button>
                  </>
                )}
                {b.status === "growing" && <Button onClick={() => act(() => send("PATCH", `/api/batches/${b.id}`, { status: "ready" }))}>Mark ready</Button>}
                {b.status !== "closed" ? (
                  <Button onClick={() => act(() => send("PATCH", `/api/batches/${b.id}`, { status: "closed" }))}>Close batch</Button>
                ) : (
                  <Button onClick={() => act(() => send("PATCH", `/api/batches/${b.id}`, { status: "ready" }))}>Reopen</Button>
                )}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <StatTile icon={Layers} value={qty(b.pots_alive)} label="Pots left" meta={`of ${qty(b.pots_started)} started`} />
              <StatTile
                icon={Sprout}
                value={pct(b.loss_pct)}
                label="Lost"
                meta={`${qty(b.pots_lost)} pots`}
                tone={b.loss_pct >= 10 ? "danger" : b.loss_pct >= 5 ? "warning" : undefined}
              />
              <StatTile icon={Coins} value={unitMoney(b.cost_cents_per_good_pot)} label="Cost per pot" meta={b.sale_price_cents ? `sells at ${money(b.sale_price_cents)}` : undefined} />
              <StatTile icon={CalendarDays} value={qty(b.space_m2, "m²")} label="Bench space" meta={`${qty(b.pots_per_m2)} pots a m²`} />
            </div>

            <Card>
              <CardTitle>What a pot cost</CardTitle>
              <table className="w-full border-collapse text-[0.8125rem]">
                <tbody>
                  <CostRow label="Materials" detail={`${unitMoney(b.material_cents_per_pot)} a pot × ${qty(b.pots_started)} pots`} cents={b.material_cents_per_pot * b.pots_started} />
                  <CostRow label="Overhead" detail={`${unitMoney(b.overhead_cents_per_pot)} a pot × ${qty(b.pots_started)} pots`} cents={b.overhead_cents_per_pot * b.pots_started} />
                  <CostRow label="Treatments" detail="Products charged to this batch" cents={b.treatment_cents} />
                  <CostRow label="Total" cents={b.total_cost_cents} strong />
                  <CostRow
                    label="Per pot that did not die"
                    detail={`${money(b.total_cost_cents)} ÷ ${qty(b.pots_started - b.pots_lost)} pots`}
                    value={unitMoney(b.cost_cents_per_good_pot)}
                    strong
                  />
                </tbody>
              </table>
            </Card>

            <Card>
              <CardTitle count={data.losses.length}>Losses</CardTitle>
              {data.losses.length === 0 ? (
                <p className="px-5 pb-4 text-sm text-muted">No pots lost.</p>
              ) : (
                <SubTable
                  head={["Date", "Pots", "Reason", "Note", "By", ""]}
                  rows={data.losses.map((l) => [
                    date(l.recorded_on),
                    <span className="tnum">{qty(l.pots)}</span>,
                    label(l.reason),
                    <span className="text-muted">{l.note}</span>,
                    <span className="text-muted">{l.recorded_by}</span>,
                    <DeleteButton label="Remove this loss" onClick={() => act(() => send("DELETE", `/api/losses/${l.id}`))} />,
                  ])}
                />
              )}
            </Card>

            <Card>
              <CardTitle count={data.treatments.length}>Sprays and feeds</CardTitle>
              {data.treatments.length === 0 ? (
                <p className="px-5 pb-4 text-sm text-muted">Nothing applied yet.</p>
              ) : (
                <SubTable
                  head={["Date", "Product", "Against", "Rate", "Cost", ""]}
                  rows={data.treatments.map((t) => [
                    date(t.applied_on),
                    <span>{t.product} {!t.batch_id && <Chip>Whole house</Chip>}</span>,
                    t.target ?? "",
                    t.rate ?? "",
                    <span className="tnum">{t.cost_cents ? money(t.cost_cents) : ""}</span>,
                    t.batch_id ? <DeleteButton label="Remove this treatment" onClick={() => act(() => send("DELETE", `/api/treatments/${t.id}`))} /> : "",
                  ])}
                />
              )}
            </Card>

            <Card>
              <CardTitle count={data.sales.length}>Sales</CardTitle>
              {data.sales.length === 0 ? (
                <p className="px-5 pb-4 text-sm text-muted">No pots sold yet. Your agent can bring sales in from the till each day.</p>
              ) : (
                <SubTable
                  head={["Date", "Pots", "From", ""]}
                  rows={data.sales.map((s) => [
                    date(s.sold_on),
                    <span className="tnum">{qty(s.pots)}</span>,
                    s.source === "till" ? `Till (${label(s.provider ?? "")})` : "Entered by hand",
                    s.source === "manual" ? <DeleteButton label="Remove this sale" onClick={() => act(() => send("DELETE", `/api/sales/${s.id}`))} /> : "",
                  ])}
                />
              )}
            </Card>
            {b.notes && <Note>{b.notes}</Note>}

            <LossDialog batch={b} open={dialog === "loss"} onOpenChange={(o) => setDialog(o ? "loss" : null)} onDone={reload} />
            <SaleDialog batch={b} open={dialog === "sale"} onOpenChange={(o) => setDialog(o ? "sale" : null)} onDone={reload} />
            <TreatmentDialog batchId={b.id} open={dialog === "treatment"} onOpenChange={(o) => setDialog(o ? "treatment" : null)} onDone={reload} />
          </>
        ) : null}
      </div>
    </>
  );
}

function CostRow({ label, detail, cents, value, strong }: { label: string; detail?: string; cents?: number; value?: string; strong?: boolean }) {
  return (
    <tr className="border-t border-rule">
      <td className={`h-9 pl-5 ${strong ? "font-semibold" : ""}`}>{label}</td>
      <td className="h-9 px-3 text-muted">{detail}</td>
      <td className={`tnum h-9 pr-5 text-right ${strong ? "font-semibold" : ""}`}>{value ?? money(Math.round(cents ?? 0))}</td>
    </tr>
  );
}

function SubTable({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[0.8125rem] whitespace-nowrap">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} className="h-8 border-b border-rule px-3 text-left font-medium text-muted first:pl-5 last:pr-5">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-rule last:border-0">
              {r.map((cell, j) => (
                <td key={j} className="h-8 px-3 first:pl-5 last:pr-5 last:text-right">{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Two clicks: the first asks, the second removes. No browser confirm(), which an embedded frame may block. */
function DeleteButton({ label, onClick }: { label: string; onClick: () => void }) {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return;
    const t = setTimeout(() => setAsking(false), 4000);
    return () => clearTimeout(t);
  }, [asking]);
  return asking ? (
    <Button variant="danger" onClick={() => { setAsking(false); onClick(); }}>Remove</Button>
  ) : (
    <Button variant="ghost" aria-label={label} title={label} className="px-1.5" onClick={() => setAsking(true)}>
      <Trash2 />
    </Button>
  );
}

function LossDialog({ batch, open, onOpenChange, onDone }: { batch: Batch; open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const [pots, setPots] = useState("");
  const [reason, setReason] = useState("disease");
  const [day, setDay] = useState(todayISO());
  const [note, setNote] = useState("");
  const { busy, error, run } = useSubmit();
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Record a loss in ${batch.code}`}
      description={`${qty(batch.pots_alive)} pots are left in this batch.`}
      submitLabel="Record loss"
      busy={busy}
      error={error}
      onSubmit={() =>
        run(
          () => {
            const n = num(pots);
            if (!n || !Number.isInteger(n) || n <= 0) throw new Error("Pots must be a whole number above 0.");
            return send("POST", `/api/batches/${batch.id}/losses`, { pots: n, reason, recorded_on: day, note: note || null });
          },
          () => { onOpenChange(false); setPots(""); setNote(""); onDone(); },
        )
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Pots lost">
          <NumberInput value={pots} onChange={setPots} placeholder="140" autoFocus />
        </Field>
        <Field label="Date">
          <TextInput type="date" value={day} onChange={(e) => setDay(e.target.value)} required />
        </Field>
      </div>
      <Field label="Reason">
        <Combobox ariaLabel="Reason" options={choicesOf(LOSS_REASONS)} value={reason} onChange={setReason} />
      </Field>
      <Field label="Note">
        <TextInput value={note} onChange={(e) => setNote(e.target.value)} placeholder="What happened" />
      </Field>
    </FormDialog>
  );
}

function SaleDialog({ batch, open, onOpenChange, onDone }: { batch: Batch; open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const [pots, setPots] = useState("");
  const [day, setDay] = useState(todayISO());
  const { busy, error, run } = useSubmit();
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Record a sale from ${batch.code}`}
      description="For sales outside the till, such as a trade order. Till sales come in through your agent."
      submitLabel="Record sale"
      busy={busy}
      error={error}
      onSubmit={() =>
        run(
          () => {
            const n = num(pots);
            if (!n || !Number.isInteger(n) || n <= 0) throw new Error("Pots must be a whole number above 0.");
            return send("POST", `/api/batches/${batch.id}/sales`, { pots: n, sold_on: day });
          },
          () => { onOpenChange(false); setPots(""); onDone(); },
        )
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Pots sold">
          <NumberInput value={pots} onChange={setPots} autoFocus />
        </Field>
        <Field label="Date">
          <TextInput type="date" value={day} onChange={(e) => setDay(e.target.value)} required />
        </Field>
      </div>
    </FormDialog>
  );
}
