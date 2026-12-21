import { useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as Popover from "@radix-ui/react-popover";
import { Command } from "cmdk";
import { Check, ChevronsUpDown, X } from "lucide-react";
import { Button } from "./ui";

// Form parts on the design tokens: the shadcn Dialog (Radix) and a combobox
// built from Popover + Command (cmdk), searchable. No native <select>.

export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  submitLabel,
  busy,
  error,
  onSubmit,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  submitLabel: string;
  busy?: boolean;
  error?: string | null;
  onSubmit: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-foreground/20" />
        <Dialog.Content
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[90dvh] w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-lg bg-surface shadow-float focus:outline-none"
        >
          <form
            className="flex min-h-0 flex-col"
            onSubmit={(e) => {
              e.preventDefault();
              onSubmit();
            }}
          >
            <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
              <div>
                <Dialog.Title className="text-[1.0625rem] font-semibold text-foreground">{title}</Dialog.Title>
                {description ? (
                  <Dialog.Description className="mt-1 text-sm text-muted">{description}</Dialog.Description>
                ) : (
                  <Dialog.Description className="sr-only">{title}</Dialog.Description>
                )}
              </div>
              <Dialog.Close asChild>
                <Button type="button" variant="ghost" aria-label="Close" className="-mr-1.5 px-1.5">
                  <X />
                </Button>
              </Dialog.Close>
            </div>
            <div className="min-h-0 space-y-3 overflow-y-auto px-5 pb-2">{children}</div>
            {error && (
              <p role="alert" className="mx-5 mt-2 rounded-sm bg-danger-tint px-3 py-2 text-sm text-danger">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2 px-5 pt-3 pb-5">
              <Dialog.Close asChild>
                <Button type="button">Cancel</Button>
              </Dialog.Close>
              <Button type="submit" variant="primary" disabled={busy}>
                {submitLabel}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[0.8125rem] font-medium text-foreground">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[0.8125rem] text-muted">{hint}</span>}
    </label>
  );
}

const INPUT =
  "h-8 w-full rounded-sm bg-surface px-2.5 text-sm text-foreground shadow-edge placeholder:text-faint focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring";

/** The base input classes, minus a width or height the caller sets itself. */
function inputClass(extra = ""): string {
  const own = (p: string) => new RegExp(`(^|\\s)${p}-`).test(extra);
  const base = INPUT.split(" ").filter((c) => !((c.startsWith("w-") && own("w")) || (c.startsWith("h-") && own("h"))));
  return `${base.join(" ")} ${extra}`.trim();
}

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={inputClass(props.className)} />;
}

export function NumberInput({
  value,
  onChange,
  ...rest
}: { value: string; onChange: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return (
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      value={value}
      onChange={(e) => onChange(e.target.value.replace(",", "."))}
      className={`tnum ${INPUT}`}
    />
  );
}

export interface Option {
  value: string;
  label: string;
  hint?: string;
}

/** A searchable single choice: a trigger that opens a Popover holding a Command list. */
export function Combobox({
  options,
  value,
  onChange,
  placeholder = "Choose…",
  searchPlaceholder = "Search…",
  emptyText = "Nothing matches.",
  ariaLabel,
}: {
  options: Option[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-label={ariaLabel}
          className={`${INPUT} flex items-center justify-between gap-2 text-left`}
        >
          <span className={`truncate ${selected ? "" : "text-faint"}`}>{selected?.label ?? placeholder}</span>
          <ChevronsUpDown className="size-4 shrink-0 text-faint" aria-hidden />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={4}
          className="z-50 w-[var(--radix-popover-trigger-width)] min-w-56 overflow-hidden rounded-sm bg-surface shadow-float"
        >
          <Command loop>
            {options.length > 6 && (
              <Command.Input
                autoFocus
                placeholder={searchPlaceholder}
                className="h-8 w-full border-b border-border bg-transparent px-2.5 text-sm text-foreground outline-none placeholder:text-faint"
              />
            )}
            <Command.List className="max-h-64 overflow-y-auto p-1">
              <Command.Empty className="px-2 py-4 text-center text-sm text-muted">{emptyText}</Command.Empty>
              {options.map((o) => (
                <Command.Item
                  key={o.value}
                  value={`${o.label} ${o.hint ?? ""} ${o.value}`}
                  onSelect={() => {
                    onChange(o.value);
                    setOpen(false);
                  }}
                  className="flex h-8 cursor-pointer items-center gap-2 rounded-xs px-2 text-sm text-foreground data-[selected=true]:bg-sunken"
                >
                  <Check className={`size-4 shrink-0 ${o.value === value ? "opacity-100" : "opacity-0"}`} aria-hidden />
                  <span className="truncate">{o.label}</span>
                  {o.hint && <span className="ml-auto shrink-0 text-[0.8125rem] text-muted">{o.hint}</span>}
                </Command.Item>
              ))}
            </Command.List>
          </Command>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** Submit state for a dialog: busy, the server's error message, and a reset. */
export function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>, onDone: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, reset: () => setError(null) };
}

/** "12.5" -> 12.5, "" -> undefined, junk -> NaN (caught by the caller). */
export function num(s: string): number | undefined {
  if (s.trim() === "") return undefined;
  return Number(s);
}
