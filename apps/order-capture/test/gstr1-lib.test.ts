// GSTR-1 rules (GI4): which table each invoice goes to, the HSN summary split B2B / B2C, documents issued, the checks,
// the portal JSON and the offline tool's Excel sheets.
import { describe, expect, it } from "vitest";
import { buildGstr1, cleanHsn, dueDay, gstr1Json, gstr1Sheets, uqcOf, type Gstr1Invoice } from "@/lib/gstr1";
import type { InvoiceLineIn } from "@/lib/invoice";

const line = (x: Partial<InvoiceLineIn> = {}): InvoiceLineIn => ({
  item: "Bluemins Water - 20 Litre", description: null, hsn: "002201", quantity: "20.000", unit: "box", rate: "45.00", discount: "0.00",
  tax_percent: "5.00", tax_amount: "45.00", taxable: "900.00", total: "900.00", free: false, ...x,
});
let n = 1851;
const inv = (x: Partial<Gstr1Invoice> = {}): Gstr1Invoice => {
  n++;
  return { bill_id: `b${n}`, bill_no: `B-${n}`, no: `INV-00${n}`, seq: n, series_id: "s1", date: "2026-12-08", value: "945.00", customer: "Shop", gstin: null, place: "21", inclusive: false, cancelled: false, lines: [line()], ...x };
};
const LT = "21AAACL0140P4ZS"; // a GSTIN with the right check letter

describe("which table", () => {
  it("customer with a GSTIN → B2B, one item per rate (INV-001850: 900 + 22.50 + 22.50)", () => {
    const g = buildGstr1("21", [inv({ gstin: LT, customer: "LARSEN & TOUBRO LIMITED" })]);
    expect(g.b2b).toHaveLength(1);
    expect(g.b2b[0]).toMatchObject({ ctin: LT, name: "LARSEN & TOUBRO LIMITED", place: "21" });
    expect(g.b2b[0]!.items).toEqual([{ rt: 5, txval: 90000n, iamt: 0n, camt: 2250n, samt: 2250n }]);
    expect(g.b2cs).toEqual([]);
    expect(g.totals).toEqual({ taxable: 90000n, cgst: 2250n, sgst: 2250n, igst: 0n, value: 94500n });
  });

  it("no GSTIN, same state → B2CS, added up per place + rate", () => {
    const g = buildGstr1("21", [inv(), inv(), inv({ lines: [line({ tax_percent: "18.00", tax_amount: "162.00" })] })]);
    expect(g.b2cs).toEqual([
      { intra: true, place: "21", rt: 5, txval: 180000n, iamt: 0n, camt: 4500n, samt: 4500n },
      { intra: true, place: "21", rt: 18, txval: 90000n, iamt: 0n, camt: 8100n, samt: 8100n },
    ]);
  });

  it("no GSTIN, other state: over ₹1 lakh → B2CL invoice-wise; up to ₹1 lakh → B2CS INTER with IGST", () => {
    const big = inv({ place: "27", value: "105000.00", lines: [line({ quantity: "2000.000", taxable: "100000.00", total: "100000.00", tax_amount: "5000.00" })] });
    const small = inv({ place: "27", value: "100000.00", lines: [line({ quantity: "1904.000", taxable: "95238.10", total: "95238.10", tax_amount: "4761.90" })] });
    const g = buildGstr1("21", [big, small]);
    expect(g.b2cl.map((x) => x.no)).toEqual([big.no]);
    expect(g.b2cl[0]!.items[0]).toMatchObject({ iamt: 500000n, camt: 0n });
    expect(g.b2cs).toEqual([{ intra: false, place: "27", rt: 5, txval: 9523810n, iamt: 476190n, camt: 0n, samt: 0n }]);
  });

  it("a cancelled invoice is in no table but counted in documents issued", () => {
    const a = inv();
    const c = inv({ cancelled: true });
    const g = buildGstr1("21", [a, c]);
    expect(g.b2cs[0]!.txval).toBe(90000n);
    expect(g.docs).toEqual([{ from: a.no, to: c.no, total: 2, cancelled: 1 }]);
    expect([g.count, g.cancelled]).toEqual([1, 1]);
  });
});

describe("HSN summary", () => {
  it("split B2B / B2C, one row per HSN + rate + unit, Zoho's 002201 read as 2201", () => {
    const g = buildGstr1("21", [inv({ gstin: LT }), inv(), inv({ lines: [line({ quantity: "5.000" })] })]);
    expect(g.hsn_b2b).toEqual([{ hsn: "2201", desc: "Bluemins Water - 20 Litre", uqc: "BOX", qty: 20, rt: 5, txval: 90000n, iamt: 0n, camt: 2250n, samt: 2250n }]);
    expect(g.hsn_b2c).toHaveLength(1);
    expect(g.hsn_b2c[0]).toMatchObject({ qty: 25, txval: 180000n });
  });
  it("units and HSN codes", () => {
    expect([uqcOf("box"), uqcOf("Bottle"), uqcOf("pcs"), uqcOf("litre"), uqcOf("jar"), uqcOf(null)]).toEqual(["BOX", "BTL", "PCS", "LTR", "NOS", "NOS"]);
    expect([cleanHsn("002201"), cleanHsn("2201"), cleanHsn("040110"), cleanHsn(null)]).toEqual(["2201", "2201", "040110", ""]);
  });
});

describe("checks", () => {
  it("a GSTIN with a wrong check letter, a missing HSN, no place of supply, a gap in the numbers", () => {
    const a = inv({ gstin: "21AAACL0140P4ZT", customer: "Maa Tarini" });
    n++; // one number unused
    const b = inv({ place: null, lines: [line({ hsn: null })] });
    const g = buildGstr1("21", [a, b]);
    expect(g.checks.map((c) => c.kind).sort()).toEqual(["gap", "gstin", "hsn", "place"]);
    expect(g.checks.find((c) => c.kind === "gstin")!.text).toMatch(/Maa Tarini.*doesn't match/);
    expect(g.checks.find((c) => c.kind === "gap")!.text).toMatch(/1 number unused/);
  });
  it("GSTR-1 for December is due on 11 January", () => {
    expect(dueDay("2026-12")).toBe("2027-01-11");
    expect(dueDay("2027-01")).toBe("2027-02-11");
  });
});

describe("files", () => {
  const a = inv({ gstin: LT, customer: "L&T" });
  const b = inv();
  const c = inv({ place: "27", value: "105000.00", lines: [line({ quantity: "2000.000", taxable: "100000.00", total: "100000.00", tax_amount: "5000.00" })] });
  const g = buildGstr1("21", [a, b, c]);

  it("JSON in the portal's layout", () => {
    const j = gstr1Json("21NWSPS1732J1ZX", "2026-12", g) as Record<string, any>;
    expect(j).toMatchObject({ gstin: "21NWSPS1732J1ZX", fp: "122026" });
    expect(j.b2b).toEqual([{ ctin: LT, inv: [{ inum: a.no, idt: "08-12-2026", val: 945, pos: "21", rchrg: "N", inv_typ: "R", itms: [{ num: 501, itm_det: { txval: 900, rt: 5, camt: 22.5, samt: 22.5, csamt: 0 } }] }] }]);
    expect(j.b2cl).toEqual([{ pos: "27", inv: [{ inum: c.no, idt: "08-12-2026", val: 105000, itms: [{ num: 501, itm_det: { txval: 100000, rt: 5, iamt: 5000, csamt: 0 } }] }] }]);
    expect(j.b2cs).toEqual([{ sply_ty: "INTRA", pos: "21", typ: "OE", txval: 900, rt: 5, camt: 22.5, samt: 22.5, csamt: 0 }]);
    expect(Object.keys(j.hsn)).toEqual(["hsn_b2b", "hsn_b2c"]);
    expect(j.hsn.hsn_b2b[0]).toMatchObject({ num: 1, hsn_sc: "2201", uqc: "BOX", qty: 20, rt: 5, txval: 900 });
    expect(j.doc_issue.doc_det[0].docs).toEqual([{ num: 1, from: a.no, to: c.no, totnum: 3, cancel: 0, net_issue: 3 }]);
  });

  it("no empty arrays in the JSON (the portal refuses them)", () => {
    const j = gstr1Json("21NWSPS1732J1ZX", "2026-12", buildGstr1("21", [inv()])) as Record<string, any>;
    expect(j.b2b).toBeUndefined();
    expect(j.b2cl).toBeUndefined();
    expect(Object.keys(j.hsn)).toEqual(["hsn_b2c"]);
  });

  it("the offline tool's sheets: headings on row 4, one row per invoice and rate", () => {
    const s = gstr1Sheets(g);
    expect(s.map((x) => x.name)).toEqual(["b2b, sez, de", "b2cl", "b2cs", "cdnr", "cdnur", "hsn(b2b)", "hsn(b2c)", "docs"]);
    const b2b = s[0]!.rows;
    expect(b2b[3]![0]).toBe("GSTIN/UIN of Recipient");
    expect(b2b[4]).toEqual([LT, "L&T", a.no, "08-Dec-2026", 945, "21-Odisha", "N", "", "Regular B2B", "", 5, 900, 0]);
    expect(s[2]!.rows[4]).toEqual(["OE", "21-Odisha", "", 5, 900, 0, ""]);
    expect(s[5]!.rows[4]).toEqual(["2201", "Bluemins Water - 20 Litre", "BOX-BOX", 20, 945, 5, 900, 0, 22.5, 22.5, 0]);
    expect(s[7]!.rows[4]).toEqual(["Invoices for outward supply", a.no, c.no, 3, 0]);
  });
});
