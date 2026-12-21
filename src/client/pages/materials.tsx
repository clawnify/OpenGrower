import { useState } from "react";
import { Plus } from "lucide-react";
import { date, label, send, unitMoney, useApi } from "../lib";
import { Button, Empty, Note, Table, TableSkeleton, Td, Th, Toolbar, Tr } from "../ui";
import { Combobox, Field, FormDialog, NumberInput, TextInput, num, useSubmit } from "../forms";
import { MATERIAL_CATEGORIES, choicesOf, type Material, type Supplier } from "../types";

export function MaterialsPage() {
  const { data, loading, reload } = useApi<Material[]>("/api/materials");
  const [editing, setEditing] = useState<Material | "new" | null>(null);
  const rows = data ?? [];
  return (
    <>
      <Toolbar
        title="Materials"
        count={data?.length}
        action={<Button variant="primary" onClick={() => setEditing("new")}><Plus /> Add material</Button>}
      />
      {loading && !data ? (
        <TableSkeleton columns={6} />
      ) : rows.length === 0 ? (
        <Empty title="No materials yet" action={<Button variant="primary" onClick={() => setEditing("new")}>Add a material</Button>}>
          Pots, compost, plugs, feed, sprays and labels, each with the cost of one unit. Supplier invoices keep the costs current.
        </Empty>
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Material</Th>
                <Th>Kind</Th>
                <Th num>Unit cost</Th>
                <Th>Supplier</Th>
                <Th num>Used in crops</Th>
                <Th>Price from</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <Tr key={m.id}>
                  <Td className="font-medium">
                    <button type="button" className="text-left hover:underline focus-visible:outline-2 focus-visible:outline-ring" onClick={() => setEditing(m)}>
                      {m.name}
                    </button>
                  </Td>
                  <Td muted>{label(m.category)}</Td>
                  <Td num>{unitMoney(m.unit_cost_cents)} <span className="text-muted">/ {m.unit}</span></Td>
                  <Td muted>{m.supplier_name}</Td>
                  <Td num muted>{m.used_in_crops || ""}</Td>
                  <Td muted>{date(m.price_updated_on)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          <Note>Applying a supplier invoice updates these costs. Click a name to change it by hand.</Note>
        </>
      )}
      <MaterialDialog
        material={editing === "new" ? null : editing}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        onDone={reload}
      />
    </>
  );
}

function MaterialDialog({
  material,
  open,
  onOpenChange,
  onDone,
}: {
  material: Material | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onDone: () => void;
}) {
  const suppliers = useApi<Supplier[]>("/api/suppliers");
  const key = material?.id ?? "new";
  return (
    <MaterialForm
      key={`${key}-${open}`}
      material={material}
      suppliers={suppliers.data ?? []}
      open={open}
      onOpenChange={onOpenChange}
      onDone={onDone}
    />
  );
}

function MaterialForm({
  material,
  suppliers,
  open,
  onOpenChange,
  onDone,
}: {
  material: Material | null;
  suppliers: Supplier[];
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onDone: () => void;
}) {
  const [name, setName] = useState(material?.name ?? "");
  const [category, setCategory] = useState(material?.category ?? "other");
  const [unit, setUnit] = useState(material?.unit ?? "");
  const [cost, setCost] = useState(material ? String(material.unit_cost_cents / 100) : "");
  const [supplier, setSupplier] = useState(material?.supplier_id ?? "");
  const { busy, error, run } = useSubmit();
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={material ? material.name : "Add a material"}
      description="The cost of one unit: one pot, one litre of compost, one gram of feed."
      submitLabel={material ? "Save" : "Add material"}
      busy={busy}
      error={error}
      onSubmit={() =>
        run(
          () => {
            const c = num(cost);
            if (c == null || Number.isNaN(c) || c < 0) throw new Error("Unit cost must be a number, 0 or more.");
            const body = {
              name,
              category,
              unit: unit || "unit",
              unit_cost_cents: Math.round(c * 1_000_000) / 10_000,
              supplier_id: supplier || null,
            };
            return material ? send("PATCH", `/api/materials/${material.id}`, body) : send("POST", "/api/materials", body);
          },
          () => { onOpenChange(false); onDone(); },
        )
      }
    >
      <Field label="Name">
        <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Potting compost" required autoFocus />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Kind">
          <Combobox ariaLabel="Kind" options={choicesOf(MATERIAL_CATEGORIES)} value={category} onChange={setCategory} />
        </Field>
        <Field label="Unit">
          <TextInput value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="litre" />
        </Field>
      </div>
      <Field label="Cost of one unit" hint="Fractions are fine: compost at 0.09 a litre.">
        <NumberInput value={cost} onChange={setCost} placeholder="0.09" />
      </Field>
      <Field label="Supplier">
        <Combobox
          ariaLabel="Supplier"
          options={[{ value: "", label: "None" }, ...suppliers.map((s) => ({ value: s.id, label: s.name }))]}
          value={supplier}
          onChange={setSupplier}
        />
      </Field>
    </FormDialog>
  );
}

export function SuppliersPage() {
  const { data, loading, reload } = useApi<Supplier[]>("/api/suppliers");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const { busy, error, run } = useSubmit();
  const rows = data ?? [];
  return (
    <>
      <Toolbar title="Suppliers" count={data?.length} action={<Button variant="primary" onClick={() => setAdding(true)}><Plus /> Add supplier</Button>} />
      {loading && !data ? (
        <TableSkeleton columns={3} />
      ) : rows.length === 0 ? (
        <Empty title="No suppliers yet" action={<Button variant="primary" onClick={() => setAdding(true)}>Add a supplier</Button>}>
          Your agent adds suppliers as their invoices arrive, or add them here.
        </Empty>
      ) : (
        <Table>
          <thead>
            <tr><Th>Supplier</Th><Th>Email</Th><Th>Phone</Th></tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <Tr key={s.id}>
                <Td className="font-medium">{s.name}</Td>
                <Td muted>{s.email}</Td>
                <Td muted>{s.phone}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
      <FormDialog
        open={adding}
        onOpenChange={setAdding}
        title="Add a supplier"
        submitLabel="Add supplier"
        busy={busy}
        error={error}
        onSubmit={() =>
          run(
            () => send("POST", "/api/suppliers", { name, email: email || null, phone: phone || null }),
            () => { setAdding(false); setName(""); setEmail(""); setPhone(""); reload(); },
          )
        }
      >
        <Field label="Name">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Email">
            <TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="Phone">
            <TextInput value={phone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
        </div>
      </FormDialog>
    </>
  );
}
