// Receivables on paper: one A4 page whenever it can still be read (src/lib/print-fit.ts).
import { describe, expect, it } from "vitest";
import { fitToPage } from "@/lib/print-fit";

const lines = (n: number) => Array.from({ length: n }, (_, i) => i);
const flat = (p: number[][][]) => p.flat(2);

describe("fitToPage", () => {
  it("a short report: one full-width column", () => {
    const f = fitToPage(lines(40), true);
    expect([f.columns, f.pages.length]).toEqual([1, 1]);
  });
  it("199 customers + total: one page, two columns, nothing lost", () => {
    const f = fitToPage(lines(200), true);
    expect([f.columns, f.pages.length]).toEqual([2, 1]);
    expect(f.rowMm * 101).toBeLessThanOrEqual(258.001);
    expect(flat(f.pages)).toEqual(lines(200));
  });
  it("too long to read on one page: more pages, every line once", () => {
    for (const [n, split] of [[221, true], [222, true], [500, true], [112, false], [300, false]] as const) {
      const f = fitToPage(lines(n), split);
      expect(flat(f.pages)).toEqual(lines(n));
      expect(f.rowMm).toBeGreaterThanOrEqual(2.3);
    }
    expect(fitToPage(lines(500), true).pages.length).toBeGreaterThan(1);
  });
  it("no lines", () => expect(fitToPage([], true).pages).toEqual([[[]]]));
});
