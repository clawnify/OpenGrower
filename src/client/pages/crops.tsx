import { useState } from "react";
import { Plus, Sprout, Trash2 } from "lucide-react";
import { label, money, qty, send, unitMoney, useApi } from "../lib";
import { Badge, Button, Card, CardTitle, Chip, Empty, Note, Table, TableSkeleton, Td, Th, Toolbar, Tr } from "../ui";
import { Combobox, Field, FormDialog, NumberInput, TextInput, num, useSubmit } from "../forms";
import { useChoices, type Batch, type Crop } from "../types";
import { ReadyIn, StartBatchDialog, StatusBadge } from "./batches";
import { navigate } from "../router";

function Margin({ c }: { c: Pick<Crop, "margin_cents_per_pot" | "sale_price_cents"> }) {
  if (c.margin_cents_per_pot == null || !c.sale_price_cents) return <Chip>No price</Chip>;
  const share = c.margin_cents_per_pot / c.sale_price_cents;
  return <Badge tone={share < 0.5 ? "warning" : "success"}>{unitMoney(c.margin_cents_per_pot)}</Badge>;
}

export function CropsPage() {
  const { data, loading, reload } = useApi<Crop[]>("/api/crops");
  const [adding, setAdding] = useState(false);
  const crops = data ?? [];
  return (
    <>
      <Toolbar
        title="Crops"
        count={data?.length}
        action={<Button variant="primary" onClick={() => setAdding(true)}><Plus /> Add crop</Button>}
      />
      {loading && !data ? (
        <TableSkeleton columns={6} />
      ) : crops.length === 0 ? (
        <Empty title="No crops yet" action={<Button variant="primary" onClick={() => setAdding(true)}>Add a crop</Button>}>
          A crop is what goes into one pot: the pot, the compost, the plug, the feed and the label, plus an overhead for heat and labour.
        </Empty>
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Crop</Th>
                <Th>Pot</Th>
                <Th num>Weeks</Th>
                <Th num>Materials</Th>
                <Th num>Overhead</Th>
                <Th num>Cost per pot</Th>
                <Th num>Sells at</Th>
                <Th num>Margin</Th>
              </tr>
            </thead>
            <tbody>
              {crops.map((c) => (
                <Tr key={c.id} to={`/crops/${c.id}`}>
                  <Td className="font-medium">{c.name}</Td>
                  <Td muted>{c.pot_size}</Td>
                  <Td num muted>{c.weeks_to_ready ?? ""}</Td>
                  <Td num>{unitMoney(c.material_cents_per_pot)}</Td>
                  <Td num muted>{unitMoney(c.overhead_cents_per_pot)}</Td>
                  <Td num className="font-medium">{unitMoney(c.cost_cents_per_pot)}</Td>
                  <Td num muted>{money(c.sale_price_cents)}</Td>
                  <Td num><Margin c={c} /></Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          <Note>At today's material prices. A batch keeps the cost per pot it had when it was started.</Note>
        </>
      )}
      <CropDialog open={adding} onOpenChange={setAdding} onDone={(id) => { reload(); navigate(`/crops/${id}`); }} />
    </>
  );
}

interface Detail {
  crop: { id: string; name: string; notes: string | null };
  cost: Crop;
  materials: Array<{ id: string; material_id: string; qty_per_pot: number; name: string; unit: string; category: string; unit_cost_cents: number; cents_per_pot: number }>;
  batches: Batch[];
}

export function CropDetailPage({ id }: { id: string }) {
  const { data, loading, reload } = useApi<Detail>(`/api/crops/${id}`);
  const choices = useChoices();
  const [starting, setStarting] = useState(false);
  const [material, setMaterial] = useState("");
  const [perPot, setPerPot] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const m = choices.materialById.get(material);

  const setLine = async (materialId: string, value: number) => {
    setErr(null);
    try {
      await send("PUT", `/api/crops/${id}/materials/${materialId}`, { qty_per_pot: value });
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <>
      <Toolbar
        back={{ label: "Crops", to: "/crops" }}
        title={data?.crop.name ?? "Crop"}
        action={<Button variant="primary" onClick={() => setStarting(true)}><Sprout /> Start batch</Button>}
      />
      <div className="mx-auto max-w-4xl space-y-4 p-6">
        {loading && !data ? (
          <div aria-busy="true" aria-label="Loading" className="h-64 animate-pulse rounded-md bg-sunken" />
        ) : data ? (
          <>
            <Card>
              <CardTitle>One pot</CardTitle>
              <div className="grid grid-cols-2 gap-4 px-5 pb-5 sm:grid-cols-4">
                <Mini label="Materials" value={unitMoney(data.cost.material_cents_per_pot)} />
                <Mini label="Overhead" value={unitMoney(data.cost.overhead_cents_per_pot)} />
                <Mini label="Cost per pot" value={unitMoney(data.cost.cost_cents_per_pot)} />
                <div>
                  <div className="text-[0.8125rem] text-muted">Margin at {money(data.cost.sale_price_cents)}</div>
                  <div className="mt-1"><Margin c={data.cost} /></div>
                </div>
              </div>
            </Card>

            <Card>
              <CardTitle count={data.materials.length}>Materials per pot</CardTitle>
              <table className="w-full border-collapse text-[0.8125rem]">
                <thead>
                  <tr>
                    <th className="h-8 border-b border-rule pl-5 text-left font-medium text-muted">Material</th>
                    <th className="h-8 border-b border-rule px-3 text-right font-medium text-muted">Per pot</th>
                    <th className="h-8 border-b border-rule px-3 text-right font-medium text-muted">Unit cost</th>
                    <th className="h-8 border-b border-rule px-3 text-right font-medium text-muted">Per pot cost</th>
                    <th className="h-8 border-b border-rule pr-5" />
                  </tr>
                </thead>
                <tbody>
                  {data.materials.map((l) => (
                    <tr key={l.id} className="border-b border-rule">
                      <td className="h-9 pl-5">
                        {l.name} <span className="text-muted">{label(l.category)}</span>
                      </td>
                      <td className="h-9 px-3 text-right">
                        <QtyCell unit={l.unit} value={l.qty_per_pot} onSave={(v) => setLine(l.material_id, v)} />
                      </td>
                      <td className="tnum h-9 px-3 text-right text-muted">{unitMoney(l.unit_cost_cents)} / {l.unit}</td>
                      <td className="tnum h-9 px-3 text-right">{unitMoney(l.cents_per_pot)}</td>
                      <td className="h-9 pr-5 text-right">
                        <Button
                          variant="ghost"
                          className="px-1.5"
                          aria-label={`Take ${l.name} out of this crop`}
                          onClick={() => send("DELETE", `/api/crops/${id}/materials/${l.material_id}`).then(reload)}
                        >
                          <Trash2 />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <form
                className="flex flex-wrap items-end gap-2 px-5 py-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  const v = num(perPot);
                  if (!material) return setErr("Choose a material.");
                  if (!v || v <= 0) return setErr("The amount per pot must be above 0.");
                  setLine(material, v).then(() => { setMaterial(""); setPerPot(""); });
                }}
              >
                <div className="min-w-56 flex-1">
                  <Field label="Add a material">
                    <Combobox ariaLabel="Material" options={choices.materials} value={material} onChange={setMaterial} placeholder="Choose a material" />
                  </Field>
                </div>
                <div className="w-32">
                  <Field label={m ? `Per pot (${m.unit})` : "Per pot"}>
                    <NumberInput value={perPot} onChange={setPerPot} placeholder="0.6" />
                  </Field>
                </div>
                <Button type="submit">Add</Button>
              </form>
              {err && <p role="alert" className="mx-5 mb-4 rounded-sm bg-danger-tint px-3 py-2 text-sm text-danger">{err}</p>}
            </Card>

            <Card>
              <CardTitle count={data.batches.length}>On the benches</CardTitle>
              {data.batches.length === 0 ? (
                <p className="px-5 pb-4 text-sm text-muted">No open batches of this crop.</p>
              ) : (
                <ul>
                  {data.batches.map((b) => (
                    <li key={b.id}>
                      <button
                        type="button"
                        onClick={() => navigate(`/batches/${b.id}`)}
                        className="flex h-9 w-full items-center gap-3 border-t border-rule px-5 text-left text-[0.8125rem] hover:bg-sunken focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <span className="font-medium">{b.code}</span>
                        <span className="text-muted">{b.house_name}</span>
                        <span className="tnum ml-auto">{qty(b.pots_alive)} pots at {unitMoney(b.cost_cents_per_good_pot)}</span>
                        <span className="hidden text-muted sm:inline"><ReadyIn day={b.ready_on} /></span>
                        <StatusBadge status={b.status} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            {data.crop.notes && <Note>{data.crop.notes}</Note>}
          </>
        ) : null}
      </div>
      {data && (
        <StartBatchDialog open={starting} onOpenChange={setStarting} cropId={id} onDone={(b) => navigate(`/batches/${b.id}`)} />
      )}
    </>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[0.8125rem] text-muted">{label}</div>
      <div className="tnum mt-1 text-sm font-semibold text-foreground">{value}</div>
    </div>
  );
}

/** The amount per pot, edited in place and saved when the field is left. */
function QtyCell({ value, unit, onSave }: { value: number; unit: string; onSave: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  return (
    <span className="inline-flex items-center gap-1.5">
      <input
        aria-label={`Amount per pot in ${unit}`}
        inputMode="decimal"
        value={text}
        onChange={(e) => setText(e.target.value.replace(",", "."))}
        onBlur={() => {
          const v = Number(text);
          if (Number.isFinite(v) && v > 0 && v !== value) onSave(v);
          else setText(String(value));
        }}
        className="tnum h-7 w-16 rounded-xs bg-transparent px-1.5 text-right hover:shadow-edge focus-visible:shadow-edge focus-visible:outline-2 focus-visible:outline-ring"
      />
      <span className="text-muted">{unit}</span>
    </span>
  );
}

function CropDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; onDone: (id: string) => void }) {
  const [name, setName] = useState("");
  const [pot, setPot] = useState("");
  const [weeks, setWeeks] = useState("");
  const [spacing, setSpacing] = useState("");
  const [overhead, setOverhead] = useState("");
  const [price, setPrice] = useState("");
  const { busy, error, run } = useSubmit();
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Add a crop"
      description="Add its materials per pot on the next screen."
      submitLabel="Add crop"
      busy={busy}
      error={error}
      onSubmit={() =>
        run(
          async () => {
            const w = num(weeks), s = num(spacing), o = num(overhead), p = num(price);
            if ([w, s, o, p].some((v) => Number.isNaN(v))) throw new Error("Weeks, spacing, overhead and price must be numbers.");
            const c = (await send("POST", "/api/crops", {
              name,
              pot_size: pot || null,
              weeks_to_ready: w == null ? null : Math.round(w),
              ...(s ? { pots_per_m2: s } : {}),
              overhead_cents_per_pot: o == null ? 0 : o * 100,
              sale_price_cents: p == null ? null : Math.round(p * 100),
            })) as Crop;
            onDone(c.id);
          },
          () => onOpenChange(false),
        )
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Name">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Geranium" required autoFocus />
        </Field>
        <Field label="Pot size">
          <TextInput value={pot} onChange={(e) => setPot(e.target.value)} placeholder="12 cm" />
        </Field>
        <Field label="Weeks to ready">
          <NumberInput value={weeks} onChange={setWeeks} placeholder="7" />
        </Field>
        <Field label="Pots per m² on the bench">
          <NumberInput value={spacing} onChange={setSpacing} placeholder="25" />
        </Field>
        <Field label="Overhead per pot" hint="Heat, water and labour, e.g. 0.07">
          <NumberInput value={overhead} onChange={setOverhead} placeholder="0.07" />
        </Field>
        <Field label="Sells at" hint="Price of one pot, e.g. 2.49">
          <NumberInput value={price} onChange={setPrice} placeholder="2.49" />
        </Field>
      </div>
    </FormDialog>
  );
}
