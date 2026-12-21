import { useState } from "react";
import { Plus } from "lucide-react";
import { date, label, qty, send, todayISO, useApi } from "../lib";
import { Button, Card, CardTitle, Chip, Empty, Toolbar } from "../ui";
import { Combobox, Field, FormDialog, NumberInput, TextInput, num, useSubmit } from "../forms";
import { HOUSE_KINDS, choicesOf, type House } from "../types";
import { StatusBadge } from "./batches";
import { navigate } from "../router";

/** How full a house is, as a real bar: green, amber past 85%, red past 100%. */
export function FullBar({ pct }: { pct: number }) {
  const tone = pct > 100 ? "bg-danger-solid" : pct >= 85 ? "bg-warning-solid" : "bg-success-solid";
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-sunken" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="Space used">
      <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </div>
  );
}

export function HousesPage() {
  const [on, setOn] = useState(todayISO());
  const [adding, setAdding] = useState(false);
  const { data, loading, reload } = useApi<House[]>(`/api/houses?on=${on}`);
  const houses = data ?? [];
  return (
    <>
      <Toolbar
        title="Houses"
        count={data?.length}
        action={
          <Button variant="primary" onClick={() => setAdding(true)}>
            <Plus /> Add house
          </Button>
        }
      />
      <div className="flex items-center gap-1.5 border-b border-rule px-4 py-2">
        <label className="flex items-center gap-2 text-[0.8125rem] whitespace-nowrap text-muted">
          Space on
          <TextInput type="date" value={on} onChange={(e) => setOn(e.target.value || todayISO())} className="h-7 w-40" />
        </label>
        {on !== todayISO() && <Button variant="ghost" onClick={() => setOn(todayISO())}>Today</Button>}
      </div>
      <div className="mx-auto max-w-6xl p-4 sm:p-6">
        {loading && !data ? (
          <div aria-busy="true" aria-label="Loading" className="grid gap-4 md:grid-cols-2">
            {[0, 1].map((i) => <div key={i} className="h-48 animate-pulse rounded-md bg-sunken" />)}
          </div>
        ) : houses.length === 0 ? (
          <Empty title="No houses yet" action={<Button variant="primary" onClick={() => setAdding(true)}>Add a house</Button>}>
            Add each greenhouse, tunnel or outdoor bed with its bench area, and you can see how full it is on any day.
          </Empty>
        ) : (
          <>
            {on !== todayISO() && (
              <p className="mb-4 text-sm text-muted">
                On {date(on)}, counting batches started by then and still on the benches today.
              </p>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              {houses.map((h) => (
                <Card key={h.id}>
                  <CardTitle count={`${Math.round(h.pct_full)}% full`}>{h.name}</CardTitle>
                  <div className="space-y-2 px-5 pb-3">
                    <FullBar pct={h.pct_full} />
                    <div className="flex items-center gap-2 text-[0.8125rem] text-muted">
                      <Chip>{label(h.kind)}</Chip>
                      <span className="tnum">{qty(h.space_used_m2)} of {qty(h.bench_area_m2, "m²")} used</span>
                    </div>
                  </div>
                  {h.batches.length === 0 ? (
                    <p className="border-t border-rule px-5 py-3 text-sm text-muted">Empty.</p>
                  ) : (
                    <ul>
                      {h.batches.map((b) => (
                        <li key={b.id}>
                          <button
                            type="button"
                            onClick={() => navigate(`/batches/${b.id}`)}
                            className="flex h-9 w-full items-center gap-3 border-t border-rule px-5 text-left text-[0.8125rem] hover:bg-sunken focus-visible:outline-2 focus-visible:outline-ring"
                          >
                            <span className="shrink-0 font-medium whitespace-nowrap">{b.code}</span>
                            <span className="min-w-0 truncate">{b.crop_name}</span>
                            <span className="tnum ml-auto shrink-0 whitespace-nowrap text-muted">
                              {qty(b.pots_alive)} pots<span className="hidden sm:inline">, {qty(b.space_m2, "m²")}</span>
                            </span>
                            <StatusBadge status={b.status} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              ))}
            </div>
          </>
        )}
      </div>
      <HouseDialog open={adding} onOpenChange={setAdding} onDone={reload} />
    </>
  );
}

export function HouseDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState("greenhouse");
  const [area, setArea] = useState("");
  const { busy, error, run } = useSubmit();
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Add a house"
      description="Bench area is the space plants stand on, not the floor area."
      submitLabel="Add house"
      busy={busy}
      error={error}
      onSubmit={() =>
        run(
          () => {
            const a = num(area);
            if (!a || a <= 0) throw new Error("Bench area must be above 0.");
            return send("POST", "/api/houses", { name, kind, bench_area_m2: a });
          },
          () => { onOpenChange(false); setName(""); setArea(""); onDone(); },
        )
      }
    >
      <Field label="Name">
        <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="House 1" required autoFocus />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Kind">
          <Combobox ariaLabel="Kind" options={choicesOf(HOUSE_KINDS)} value={kind} onChange={setKind} />
        </Field>
        <Field label="Bench area (m²)">
          <NumberInput value={area} onChange={setArea} placeholder="160" />
        </Field>
      </div>
    </FormDialog>
  );
}
