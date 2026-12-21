import { useState } from "react";
import { date, money, qty, send, unitMoney, useApi, type Paged } from "../lib";
import { Badge, Button, Card, CardTitle, Empty, Note, Table, TableSkeleton, Td, Th, Toolbar, Tr } from "../ui";
import { Combobox } from "../forms";
import { useChoices } from "../types";

interface InvoiceRow {
  id: string;
  supplier_name: string | null;
  invoice_number: string | null;
  invoice_date: string | null;
  total_cents: number;
  status: "pending" | "reconciled";
  source: "manual" | "agent";
  lines: number;
  unmatched: number;
  notes: string | null;
}

function InvoiceStatus({ status }: { status: InvoiceRow["status"] }) {
  return status === "pending" ? <Badge tone="warning">To apply</Badge> : <Badge tone="success">Applied</Badge>;
}

export function InvoicesPage() {
  const [page, setPage] = useState(1);
  const { data, loading } = useApi<Paged<InvoiceRow>>(`/api/invoices?page=${page}&limit=50`);
  const rows = data?.items ?? [];
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  return (
    <>
      <Toolbar title="Supplier invoices" count={data?.total} />
      {loading && !data ? (
        <TableSkeleton columns={6} />
      ) : rows.length === 0 ? (
        <Empty title="No invoices yet">
          Forward supplier invoices to your agent by email or WhatsApp. It reads each one and adds it here for you to apply.
        </Empty>
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th>Supplier</Th>
                <Th>Number</Th>
                <Th num>Lines</Th>
                <Th num>Total</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((i) => (
                <Tr key={i.id} to={`/invoices/${i.id}`}>
                  <Td>{date(i.invoice_date)}</Td>
                  <Td className="font-medium">{i.supplier_name ?? "Unknown supplier"}</Td>
                  <Td muted>{i.invoice_number}</Td>
                  <Td num muted>{i.lines}{i.unmatched ? ` (${i.unmatched} not matched)` : ""}</Td>
                  <Td num>{money(i.total_cents)}</Td>
                  <Td><InvoiceStatus status={i.status} /></Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          <div className="flex items-center justify-between px-4 py-3">
            <Note>Applying an invoice sets each matched material to the price paid. Crop costs follow; batches already started keep theirs.</Note>
            {pages > 1 && (
              <div className="flex items-center gap-1.5">
                <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
                <Button disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
}

interface Detail {
  invoice: InvoiceRow;
  lines: Array<{
    id: string;
    description: string;
    material_id: string | null;
    material_name: string | null;
    material_unit: string | null;
    qty: number;
    unit_cost_cents: number;
    line_total_cents: number;
    current_unit_cost_cents: number | null;
  }>;
}

export function InvoiceDetailPage({ id }: { id: string }) {
  const { data, loading, reload } = useApi<Detail>(`/api/invoices/${id}`);
  const choices = useChoices();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const inv = data?.invoice;

  const apply = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = (await send("POST", `/api/invoices/${id}/reconcile`)) as { materials_updated: number; lines_unmatched: number };
      setMsg({
        tone: "success",
        text: `${r.materials_updated} material prices updated${r.lines_unmatched ? `, ${r.lines_unmatched} lines not matched to a material` : ""}.`,
      });
      reload();
    } catch (e) {
      setMsg({ tone: "danger", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  const match = async (lineId: string, materialId: string) => {
    try {
      await send("PATCH", `/api/invoice-lines/${lineId}`, { material_id: materialId || null });
      reload();
    } catch (e) {
      setMsg({ tone: "danger", text: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <>
      <Toolbar
        back={{ label: "Supplier invoices", to: "/invoices" }}
        title={inv ? `${inv.supplier_name ?? "Invoice"} ${inv.invoice_number ?? ""}` : "Invoice"}
        action={
          inv && (
            <Button variant="primary" disabled={busy} onClick={apply}>
              {inv.status === "pending" ? "Apply prices" : "Apply again"}
            </Button>
          )
        }
      />
      <div className="mx-auto max-w-5xl space-y-4 p-6">
        {msg && (
          <p role="status" className={`rounded-sm px-3 py-2 text-sm ${msg.tone === "success" ? "bg-success-tint text-success" : "bg-danger-tint text-danger"}`}>
            {msg.text}
          </p>
        )}
        {loading && !data ? (
          <div aria-busy="true" aria-label="Loading" className="h-64 animate-pulse rounded-md bg-sunken" />
        ) : data && inv ? (
          <Card>
            <CardTitle count={data.lines.length}>Lines</CardTitle>
            <div className="flex flex-wrap items-center gap-2 px-5 pb-3 text-sm text-muted">
              <InvoiceStatus status={inv.status} />
              <span>{date(inv.invoice_date)}</span>
              <span className="tnum">Total {money(inv.total_cents)}</span>
              {inv.source === "agent" && <span>Read by your agent</span>}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[0.8125rem]">
                <thead>
                  <tr>
                    <th className="h-8 border-b border-rule pl-5 text-left font-medium text-muted">On the invoice</th>
                    <th className="h-8 w-64 border-b border-rule px-3 text-left font-medium text-muted">Material</th>
                    <th className="h-8 border-b border-rule px-3 text-right font-medium text-muted">Quantity</th>
                    <th className="h-8 border-b border-rule px-3 text-right font-medium text-muted">Paid per unit</th>
                    <th className="h-8 border-b border-rule pr-5 text-right font-medium text-muted">Was</th>
                  </tr>
                </thead>
                <tbody>
                  {data.lines.map((l) => {
                    const change =
                      l.current_unit_cost_cents && l.material_id
                        ? ((l.unit_cost_cents - l.current_unit_cost_cents) / l.current_unit_cost_cents) * 100
                        : null;
                    return (
                      <tr key={l.id} className="border-b border-rule last:border-0">
                        <td className="h-10 pl-5">{l.description}</td>
                        <td className="h-10 px-3">
                          <Combobox
                            ariaLabel={`Material for ${l.description}`}
                            options={[{ value: "", label: "Not a material" }, ...choices.materials]}
                            value={l.material_id ?? ""}
                            onChange={(v) => match(l.id, v)}
                          />
                        </td>
                        <td className="tnum h-10 px-3 text-right text-muted">{qty(l.qty, l.material_unit)}</td>
                        <td className="tnum h-10 px-3 text-right">{unitMoney(l.unit_cost_cents)}</td>
                        <td className="tnum h-10 pr-5 text-right text-muted">
                          {l.material_id && l.current_unit_cost_cents != null ? (
                            <>
                              {unitMoney(l.current_unit_cost_cents)}
                              {change != null && Math.abs(change) >= 0.05 && (
                                <span className={change > 0 ? "text-danger" : "text-success"}>
                                  {" "}{change > 0 ? "+" : ""}{change.toFixed(1)}%
                                </span>
                              )}
                            </>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {inv.notes && <Note>{inv.notes}</Note>}
          </Card>
        ) : null}
      </div>
    </>
  );
}
