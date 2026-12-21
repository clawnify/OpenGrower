import { useState } from "react";
import { Droplets } from "lucide-react";
import { date, label, money, send, todayISO, useApi, type Paged } from "../lib";
import { Button, Chip, Empty, Note, Table, TableSkeleton, Td, Th, Toolbar, Tr } from "../ui";
import { Combobox, Field, FormDialog, NumberInput, TextInput, num, useSubmit } from "../forms";
import { TREATMENT_KINDS, choicesOf, useChoices, type Treatment } from "../types";

export function TreatmentsPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [logging, setLogging] = useState(false);
  const { data, loading, reload } = useApi<Paged<Treatment>>(
    `/api/treatments?page=${page}&limit=50${search ? `&search=${encodeURIComponent(search)}` : ""}`,
  );
  const rows = data?.items ?? [];
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  return (
    <>
      <Toolbar
        title="Spray log"
        count={data?.total}
        action={
          <Button variant="primary" onClick={() => setLogging(true)}>
            <Droplets /> Log treatment
          </Button>
        }
      />
      <div className="flex items-center border-b border-rule px-4 py-2">
        <TextInput
          aria-label="Search the log"
          placeholder="Search product or pest"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          className="h-7 w-full sm:w-64"
        />
      </div>
      {loading && !data ? (
        <TableSkeleton columns={7} />
      ) : rows.length === 0 ? (
        search ? (
          <Empty title="Nothing matches" action={<Button onClick={() => setSearch("")}>Clear the search</Button>}>
            No product or target matches "{search}".
          </Empty>
        ) : (
          <Empty title="Nothing logged yet" action={<Button variant="primary" onClick={() => setLogging(true)}>Log a treatment</Button>}>
            Every spray, feed and biological release, with what it was against and the rate. A product taken from your materials is costed to the batch.
          </Empty>
        )
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th>Product</Th>
                <Th>Kind</Th>
                <Th>Applied to</Th>
                <Th>Against</Th>
                <Th>Rate</Th>
                <Th num>Re-entry</Th>
                <Th num>Cost</Th>
                <Th>By</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <Tr key={t.id} to={t.batch_id ? `/batches/${t.batch_id}` : undefined}>
                  <Td>{date(t.applied_on)}</Td>
                  <Td className="font-medium">{t.product}</Td>
                  <Td muted>{label(t.kind)}</Td>
                  <Td>
                    {t.batch_code ? `${t.batch_code} ${t.crop_name}` : <span>{t.house_name} <Chip>Whole house</Chip></span>}
                  </Td>
                  <Td muted>{t.target}</Td>
                  <Td muted>{t.rate}</Td>
                  <Td num muted>{t.reentry_hours != null ? `${t.reentry_hours} h` : ""}</Td>
                  <Td num>{t.cost_cents ? money(t.cost_cents) : ""}</Td>
                  <Td muted>{t.applied_by}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          <div className="flex items-center justify-between px-4 py-3">
            <Note>Keep this log for inspections and for your customers' questions about what a plant was treated with.</Note>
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
      <TreatmentDialog open={logging} onOpenChange={setLogging} onDone={reload} />
    </>
  );
}

export function TreatmentDialog({
  open,
  onOpenChange,
  onDone,
  batchId,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onDone: () => void;
  batchId?: string;
}) {
  const choices = useChoices();
  const [scope, setScope] = useState<"batch" | "house">("batch");
  const [batch, setBatch] = useState(batchId ?? "");
  const [house, setHouse] = useState("");
  const [kind, setKind] = useState("spray");
  const [material, setMaterial] = useState("");
  const [product, setProduct] = useState("");
  const [target, setTarget] = useState("");
  const [rate, setRate] = useState("");
  const [quantity, setQuantity] = useState("");
  const [reentry, setReentry] = useState("");
  const [day, setDay] = useState(todayISO());
  const { busy, error, run } = useSubmit();
  const m = choices.materialById.get(material);
  const materialOptions = [{ value: "", label: "Not in my materials" }, ...choices.materials];

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Log a treatment"
      description="A product from your materials, with the amount used, is charged to the batch."
      submitLabel="Log treatment"
      busy={busy}
      error={error}
      onSubmit={() =>
        run(
          async () => {
            if (scope === "batch" && !batch) throw new Error("Choose a batch.");
            if (scope === "house" && !house) throw new Error("Choose a house.");
            if (!material && !product.trim()) throw new Error("Choose a material or name the product.");
            const q = num(quantity);
            const r = num(reentry);
            if (Number.isNaN(q) || Number.isNaN(r)) throw new Error("Quantity and re-entry must be numbers.");
            await send("POST", "/api/treatments", {
              ...(scope === "batch" ? { batch_id: batch } : { house_id: house }),
              kind,
              material_id: material || null,
              ...(product.trim() ? { product: product.trim() } : {}),
              target: target || null,
              rate: rate || null,
              quantity: q ?? null,
              reentry_hours: r ?? null,
              applied_on: day,
            });
          },
          () => { onOpenChange(false); onDone(); },
        )
      }
    >
      {!batchId && (
        <div className="flex gap-1.5" role="radiogroup" aria-label="Applied to">
          {(["batch", "house"] as const).map((s) => (
            <Button
              key={s}
              type="button"
              role="radio"
              aria-checked={scope === s}
              variant="ghost"
              className={scope === s ? "bg-sunken text-foreground" : ""}
              onClick={() => setScope(s)}
            >
              {s === "batch" ? "One batch" : "A whole house"}
            </Button>
          ))}
        </div>
      )}
      {!batchId &&
        (scope === "batch" ? (
          <Field label="Batch">
            <Combobox ariaLabel="Batch" options={choices.batches} value={batch} onChange={setBatch} placeholder="Choose a batch" />
          </Field>
        ) : (
          <Field label="House" hint="Not charged to any one batch.">
            <Combobox ariaLabel="House" options={choices.houses} value={house} onChange={setHouse} placeholder="Choose a house" />
          </Field>
        ))}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Kind">
          <Combobox ariaLabel="Kind" options={choicesOf(TREATMENT_KINDS)} value={kind} onChange={setKind} />
        </Field>
        <Field label="Date">
          <TextInput type="date" value={day} onChange={(e) => setDay(e.target.value)} required />
        </Field>
      </div>
      <Field label="Material">
        <Combobox ariaLabel="Material" options={materialOptions} value={material} onChange={setMaterial} />
      </Field>
      {!material && (
        <Field label="Product">
          <TextInput value={product} onChange={(e) => setProduct(e.target.value)} placeholder="Aphid parasitoids" />
        </Field>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Against">
          <TextInput value={target} onChange={(e) => setTarget(e.target.value)} placeholder="Botrytis" />
        </Field>
        <Field label="Rate">
          <TextInput value={rate} onChange={(e) => setRate(e.target.value)} placeholder="1 ml/L" />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={m ? `Amount used (${m.unit})` : "Amount used"}>
          <NumberInput value={quantity} onChange={setQuantity} />
        </Field>
        <Field label="Re-entry (hours)">
          <NumberInput value={reentry} onChange={setReentry} />
        </Field>
      </div>
    </FormDialog>
  );
}
