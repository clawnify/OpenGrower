import { useState } from "react";
import { Plus } from "lucide-react";
import { date, daysFromToday, label, send, useApi } from "../lib";
import { Badge, Button, Empty, Note, Table, TableSkeleton, Td, Th, Toolbar, Tr } from "../ui";
import { Combobox, Field, FormDialog, TextInput, useSubmit } from "../forms";
import { DOC_KINDS, choicesOf } from "../types";

interface Doc {
  id: string;
  kind: string;
  name: string;
  reference: string | null;
  expiry_date: string | null;
  reminded_on: string | null;
  status: "valid" | "expiring" | "expired";
}

export function DocStatus({ status, expiry }: { status: Doc["status"]; expiry: string | null }) {
  const d = daysFromToday(expiry);
  if (status === "expired") return <Badge tone="danger">Expired</Badge>;
  if (status === "expiring") return <Badge tone="warning">{d === 0 ? "Expires today" : `${d} days left`}</Badge>;
  return <Badge tone="success">Valid</Badge>;
}

export function DocumentsPage() {
  const { data, loading, reload } = useApi<Doc[]>("/api/documents");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState("plant_passport");
  const [reference, setReference] = useState("");
  const [expiry, setExpiry] = useState("");
  const { busy, error, run } = useSubmit();
  const rows = data ?? [];
  return (
    <>
      <Toolbar title="Documents" count={data?.length} action={<Button variant="primary" onClick={() => setAdding(true)}><Plus /> Add document</Button>} />
      {loading && !data ? (
        <TableSkeleton columns={5} />
      ) : rows.length === 0 ? (
        <Empty title="No documents yet" action={<Button variant="primary" onClick={() => setAdding(true)}>Add a document</Button>}>
          Your plant passport registration, spray licences and insurance, with their expiry dates. Your agent reminds you a month before one lapses.
        </Empty>
      ) : (
        <>
          <Table>
            <thead>
              <tr><Th>Document</Th><Th>Kind</Th><Th>Reference</Th><Th>Expires</Th><Th>Status</Th></tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <Tr key={d.id}>
                  <Td className="font-medium">{d.name}</Td>
                  <Td muted>{label(d.kind)}</Td>
                  <Td muted>{d.reference}</Td>
                  <Td>{date(d.expiry_date)}</Td>
                  <Td><DocStatus status={d.status} expiry={d.expiry_date} /></Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          <Note>Selling plants by post or online needs a plant passport on every plant in the EU, so keep the registration current.</Note>
        </>
      )}
      <FormDialog
        open={adding}
        onOpenChange={setAdding}
        title="Add a document"
        submitLabel="Add document"
        busy={busy}
        error={error}
        onSubmit={() =>
          run(
            () => send("POST", "/api/documents", { name, kind, reference: reference || null, expiry_date: expiry || null }),
            () => { setAdding(false); setName(""); setReference(""); setExpiry(""); reload(); },
          )
        }
      >
        <Field label="Name">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Plant passport registration" required autoFocus />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Kind">
            <Combobox ariaLabel="Kind" options={choicesOf(DOC_KINDS)} value={kind} onChange={setKind} />
          </Field>
          <Field label="Expires">
            <TextInput type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
          </Field>
        </div>
        <Field label="Reference">
          <TextInput value={reference} onChange={(e) => setReference(e.target.value)} />
        </Field>
      </FormDialog>
    </>
  );
}
