import { useEffect, type ComponentType } from "react";
import { AppNav, reportLocation, useChatCommands, useHostNavigate, type AppNavGroup } from "@clawnify/app/client";
import { navigate, usePath } from "./router";
import { HomePage } from "./pages/home";
import { BatchesPage, BatchDetailPage } from "./pages/batches";
import { HousesPage } from "./pages/houses";
import { TreatmentsPage } from "./pages/treatments";
import { CropsPage, CropDetailPage } from "./pages/crops";
import { MaterialsPage, SuppliersPage } from "./pages/materials";
import { InvoicesPage, InvoiceDetailPage } from "./pages/invoices";
import { DocumentsPage } from "./pages/documents";

// One <AppNav>: standalone it is this app's sidebar; inside Clawnify the
// dashboard lists the same groups in its own sidebar.
const NAV: AppNavGroup[] = [
  {
    items: [
      { id: "/", label: "Home", href: "/", icon: "home", home: true },
      { id: "/batches", label: "Batches", href: "/batches", icon: "layers", color: "green" },
      { id: "/houses", label: "Houses", href: "/houses", icon: "building-2", color: "sky" },
      { id: "/treatments", label: "Spray log", href: "/treatments", icon: "clipboard-list", color: "violet" },
    ],
  },
  {
    label: "Costs",
    items: [
      { id: "/crops", label: "Crops", href: "/crops", icon: "book-open", color: "amber" },
      { id: "/materials", label: "Materials", href: "/materials", icon: "package", color: "orange" },
      { id: "/invoices", label: "Supplier invoices", href: "/invoices", icon: "file-text", color: "blue" },
      { id: "/suppliers", label: "Suppliers", href: "/suppliers", icon: "truck", color: "pink" },
    ],
  },
  {
    label: "Compliance",
    items: [{ id: "/documents", label: "Documents", href: "/documents", icon: "check-square", color: "red" }],
  },
];

export function App() {
  const path = usePath();
  useEffect(() => {
    reportLocation(window.location.pathname + window.location.search);
  }, [path]);
  useHostNavigate((to) => navigate(to));
  useChatCommands([
    {
      id: "read-invoice",
      label: "Read a supplier invoice",
      description: "Add an invoice from a PDF or photo and match its lines to materials",
      icon: "file-text",
      color: "blue",
      prompt:
        "I'll send you a supplier invoice. Read it, find or create the supplier, convert each line to the material's unit, POST it to /api/invoices with source 'agent', and tell me which lines you could not match before I apply the prices.",
    },
    {
      id: "record-loss",
      label: "Record a loss",
      description: "Pots that died, with the reason",
      icon: "activity",
      color: "red",
      prompt: "Record a loss: ask me which batch, how many pots and why, then POST it to /api/batches/{id}/losses.",
    },
    {
      id: "week-report",
      label: "This week on the benches",
      description: "What is ready, what was lost, what needs spraying",
      icon: "calendar",
      color: "green",
      prompt:
        "Read GET /api/overview and GET /api/treatments for the last 14 days. Tell me which batches are ready this week, where losses are above 5%, which houses are over 85% full, and any document due.",
    },
  ]);
  return (
    <div className="flex h-dvh min-h-0 flex-col overflow-hidden bg-background text-foreground md:flex-row">
      <AppNav
        title="Crops"
        icon="layers"
        active={"/" + (path.split("/")[1] || "")}
        groups={NAV}
        onNavigate={(item) => navigate(item.href ?? "/")}
      />
      <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        <Route path={path} />
      </main>
    </div>
  );
}

function Route({ path }: { path: string }) {
  const detail = path.match(/^\/(batches|crops|invoices)\/([^/]+)$/);
  if (detail) {
    const [, kind, id] = detail;
    if (kind === "batches") return <BatchDetailPage key={id} id={id} />;
    if (kind === "crops") return <CropDetailPage key={id} id={id} />;
    return <InvoiceDetailPage key={id} id={id} />;
  }
  const routes: Record<string, ComponentType> = {
    "/": HomePage,
    "/batches": BatchesPage,
    "/houses": HousesPage,
    "/treatments": TreatmentsPage,
    "/crops": CropsPage,
    "/materials": MaterialsPage,
    "/invoices": InvoicesPage,
    "/suppliers": SuppliersPage,
    "/documents": DocumentsPage,
  };
  const Page = routes[path] ?? HomePage;
  return <Page />;
}
