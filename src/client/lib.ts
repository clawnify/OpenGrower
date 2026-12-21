import { useCallback, useEffect, useState } from "react";

/** Shown where a value is missing. */
export const NONE = "\u2014";

/** Calls the app's API. A failed call throws the server's own message. */
export async function api<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const issue = data?.error?.issues?.[0];
    const msg =
      typeof data?.error === "string"
        ? data.error
        : issue
          ? `${issue.path?.join(".") || "Request"}: ${issue.message}`
          : `${res.status} ${res.statusText}`;
    throw new Error(msg);
  }
  return data as T;
}

export const send = (method: string, path: string, body?: unknown) =>
  api(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => {
    if (!path) return;
    setLoading(true);
    api<T>(path)
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e) => setError(String(e.message ?? e)))
      .finally(() => setLoading(false));
  }, [path]);
  useEffect(() => reload(), [reload]);
  return { data, loading, error, reload };
}

let currency = "EUR";
export function setCurrency(c: string | undefined) {
  if (c) currency = c;
}

/** Whole amounts, e.g. €1,234.50. */
export function money(cents: number | null | undefined): string {
  if (cents == null) return NONE;
  return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(cents / 100);
}

/** A cost per pot or per unit, to a tenth of a cent, e.g. €0.414. */
export function unitMoney(cents: number | null | undefined): string {
  if (cents == null) return NONE;
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    minimumFractionDigits: 3,
    maximumFractionDigits: 4,
  }).format(cents / 100);
}

export function pct(n: number | null | undefined): string {
  return n == null ? NONE : `${n.toFixed(1)}%`;
}

export function qty(n: number | null | undefined, unit?: string | null): string {
  if (n == null) return NONE;
  const s = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(n);
  return unit ? `${s} ${unit}` : s;
}

export function date(d: string | null | undefined): string {
  if (!d) return NONE;
  return new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export const todayISO = () => new Date().toISOString().slice(0, 10);

export function daysFromToday(d: string | null | undefined): number | null {
  if (!d) return null;
  return Math.round((new Date(`${d}T00:00:00Z`).getTime() - new Date(`${todayISO()}T00:00:00Z`).getTime()) / 86_400_000);
}

export const label = (s: string) => (s.charAt(0).toUpperCase() + s.slice(1)).replaceAll("_", " ");

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}
