// Floor Stock's quantities for Sales' Books F2 (owner 2026-11-28, F2-j; packages/types StockQuantities): every item with
// its section kind, unit, Contents and recipe, the latest count version on or before each asked date, and production in a
// period. Read only, nothing stored; only with a platform lookup ticket (scope stock_quantities). Counts only: prices stay
// in Sales, so a Store keeper never sees one.
import { and, asc, desc, eq, gte, inArray, lte } from "drizzle-orm";
import type { StockQuantities } from "@plantops/types";
import { sum } from "@/lib/compare";
import { schema, withTenant } from "./db";
import { kit } from "./kit";
import { perBox, recipeData } from "./recipes";

const { countLines, countVersions, counts, items, sections } = schema;

export async function stockQuantities(tenantId: string, on: string[], from: string | null, to: string | null): Promise<StockQuantities> {
  const products = await kit.products(tenantId);
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({ item: items, section: sections }).from(items).innerJoin(sections, eq(sections.id, items.sectionId)).where(eq(items.tenantId, tenantId));
    rows.sort((a, b) => a.section.sortOrder - b.section.sortOrder || a.item.sortOrder - b.item.sortOrder || a.item.createdAt.getTime() - b.item.createdAt.getTime());
    const data = await recipeData(tx, tenantId);

    /** the latest version's lines of each count */
    const linesOfCounts = async (countIds: string[]) => {
      if (!countIds.length) return new Map<string, (typeof countLines.$inferSelect)[]>();
      const versions = await tx.select().from(countVersions).where(inArray(countVersions.countId, countIds)).orderBy(desc(countVersions.version));
      const latest = new Map<string, string>();
      for (const v of versions) if (!latest.has(v.countId)) latest.set(v.countId, v.id);
      const lines = await tx.select().from(countLines).where(inArray(countLines.versionId, [...latest.values()]));
      return new Map([...latest].map(([countId, vId]) => [countId, lines.filter((l) => l.versionId === vId)]));
    };

    const stocks: StockQuantities["stocks"] = [];
    for (const asked of on) {
      const [c] = await tx.select().from(counts).where(and(eq(counts.tenantId, tenantId), lte(counts.countDate, asked))).orderBy(desc(counts.countDate)).limit(1);
      if (!c) {
        stocks.push({ asked, counted_on: null, closing: [] });
        continue;
      }
      const lines = (await linesOfCounts([c.id])).get(c.id) ?? [];
      const closing = new Map<string, { qty: number; second: number | null }>();
      for (const l of lines) {
        if (l.kind !== "stock") continue;
        const cur = closing.get(l.itemId);
        const second = l.secondQty === null ? (cur?.second ?? null) : sum([cur?.second ?? 0, Number(l.secondQty)]);
        closing.set(l.itemId, { qty: sum([cur?.qty ?? 0, Number(l.qty)]), second });
      }
      stocks.push({ asked, counted_on: c.countDate, closing: [...closing].map(([item_id, v]) => ({ item_id, ...v })) });
    }

    let production: StockQuantities["production"] = { from, to, counted_days: 0, items: [] };
    if (from && to && from <= to) {
      const inRange = await tx.select().from(counts).where(and(eq(counts.tenantId, tenantId), gte(counts.countDate, from), lte(counts.countDate, to))).orderBy(asc(counts.countDate));
      const byCount = await linesOfCounts(inRange.map((c) => c.id));
      const made = new Map<string, number>();
      for (const lines of byCount.values()) for (const l of lines) if (l.kind === "production") made.set(l.itemId, sum([made.get(l.itemId) ?? 0, Number(l.qty)]));
      production = { from, to, counted_days: inRange.length, items: [...made].map(([item_id, qty]) => ({ item_id, qty })) };
    }

    return {
      items: rows.map(({ item, section }) => {
        const recipe = data.recipes.get(item.id);
        const content = data.contents.get(item.id);
        return {
          item_id: item.id,
          name: item.name,
          section: section.name,
          kind: section.kind,
          unit: item.unit,
          second_unit: item.secondUnit,
          sku_id: item.skuId,
          active: item.status === "active" && section.status === "active",
          content: content ? { qty: content.qty, measure: content.measure, second_is_pieces: content.second_is_pieces, damage_pct: content.damage_pct } : null,
          recipe: recipe ? { per_box: section.kind === "finished" && products ? perBox(item, recipe, products) : null, lines: recipe.lines } : null,
        };
      }),
      stocks,
      production,
    };
  });
}
