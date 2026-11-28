// Floor Stock's quantities for Books F2 (scope stock_quantities, owner 2026-11-28): items, Contents, recipes, the closing
// count on or before dates, production in a period. Counts only; the answer is never stored. Its own module so the tests
// can stand in for Floor Stock.
import { fetchLookupTicket } from "@plantops/auth";
import { StockQuantities } from "@plantops/types";
import { kit } from "./kit";

export type QuantitiesAnswer = { state: "in"; q: StockQuantities } | { state: "off" | "unreachable" };

/** Floor Stock's quantities (scope stock_quantities): closing on each date in `on`, production from `from` to `to`. */
export async function fetchStockQuantities(tenantId: string, on: string[], from?: string, to?: string): Promise<QuantitiesAnswer> {
  try {
    const t = await fetchLookupTicket(kit.creds(), tenantId, "floor_stock", "stock_quantities");
    if (!t) return { state: "off" };
    const q = new URLSearchParams({ on: [...new Set(on)].slice(0, 40).join(","), ...(from && to ? { from, to } : {}) });
    const res = await fetch(new URL(`/api/plantops/stock-quantities?${q.toString()}`, t.url), { headers: { authorization: `Bearer ${t.ticket}` }, signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return { state: "unreachable" };
    return { state: "in", q: StockQuantities.parse(await res.json()) };
  } catch {
    return { state: "unreachable" };
  }
}

