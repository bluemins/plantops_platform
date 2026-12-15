// GST invoice rules (GI1): number shape, financial year, amounts in words as the owner's two samples print them.
import { describe, expect, it } from "vitest";
import { formatInvoiceNo, fyOf, invoiceRows, numberInWords, rupeesInWords, sameShape } from "@/lib/invoice";

describe("invoice numbers", () => {
  it("continues Zoho's series: INV- + 6 digits", () => {
    expect(formatInvoiceNo({ prefix: "INV-", digits: 6, year_in_number: false }, 1852, "2026-27")).toBe("INV-001852");
  });
  it("puts the financial year in the number when asked", () => {
    expect(formatInvoiceNo({ prefix: "PV/", digits: 4, year_in_number: true }, 1, "2026-27")).toBe("PV/26-27/0001");
  });
  it("financial year runs April to March", () => {
    expect(fyOf("2026-12-08")).toBe("2026-27");
    expect(fyOf("2027-03-31")).toBe("2026-27");
    expect(fyOf("2027-04-01")).toBe("2027-28");
    expect(fyOf("2099-06-01")).toBe("2099-00");
  });
  it("same shape = same run of numbers", () => {
    expect(sameShape({ prefix: "INV-", digits: 6, year_in_number: false }, { prefix: "INV-", digits: 6, year_in_number: false })).toBe(true);
    expect(sameShape({ prefix: "INV-", digits: 6, year_in_number: false }, { prefix: "INV-", digits: 5, year_in_number: false })).toBe(false);
  });
});

describe("amount in words", () => {
  it("Standard prints like INV-001850", () => {
    expect(rupeesInWords("945.00", "standard")).toBe("Indian Rupee Nine Hundred Forty-Five Only");
  });
  it("Detailed prints like the Mina Minerals invoice", () => {
    expect(rupeesInWords("24544.00", "detailed")).toBe("INR Twenty Four Thousand Five Hundred Forty Four Only");
    expect(rupeesInWords("3744.00", "detailed")).toBe("INR Three Thousand Seven Hundred Forty Four Only");
    // PE/26-27/183
    expect(rupeesInWords("16533.00", "detailed")).toBe("INR Sixteen Thousand Five Hundred Thirty Three Only");
    expect(rupeesInWords("1656.06", "detailed")).toBe("INR One Thousand Six Hundred Fifty Six and Six paise Only");
  });
  it("lakh, crore and paise", () => {
    expect(numberInWords(2454400)).toBe("Twenty-Four Lakh Fifty-Four Thousand Four Hundred");
    expect(numberInWords(123456789, false)).toBe("Twelve Crore Thirty Four Lakh Fifty Six Thousand Seven Hundred Eighty Nine");
    expect(rupeesInWords("126.50", "standard")).toBe("Indian Rupee One Hundred Twenty-Six and Fifty Paise Only");
    expect(rupeesInWords("0.00", "detailed")).toBe("INR Zero Only");
  });
});


const line = (x: Partial<Parameters<typeof invoiceRows>[0][number]>) => ({
  item: "Bluemins Water - 20 Litre", description: null, hsn: "002201", quantity: "20.000", unit: "pcs", rate: "45.00", discount: "0.00",
  tax_percent: "5.00", tax_amount: "45.00", taxable: "900.00", total: "900.00", free: false, ...x,
});

describe("printed lines", () => {
  it("INV-001850: 20 × ₹45 at 5 %, GST on top, same state", () => {
    const r = invoiceRows([line({})], { inclusive: false, intra: true });
    expect(r.rows[0]).toMatchObject({ rate: "45.00", taxable: "900.00", cgst: "22.50", sgst: "22.50", igst: "0.00", pct: "5" });
    expect(r.taxes).toEqual([{ label: "CGST2.5 (2.5%)", amount: "22.50" }, { label: "SGST2.5 (2.5%)", amount: "22.50" }]);
    expect(r.taxable).toBe("900.00");
  });
  it("Mina Minerals: 1,000 × ₹20.80 at 18 %: HSN summary 20,800 / 1,872 / 1,872 / 3,744", () => {
    const r = invoiceRows([line({ item: "5 LTR PET BOTTLES", hsn: "3915", quantity: "1000.000", rate: "20.80", tax_percent: "18.00", tax_amount: "3744.00", taxable: "20800.00", total: "20800.00" })], { inclusive: false, intra: true });
    expect(r.hsn).toEqual([{ hsn: "3915", pct: "18", taxable: "20800.00", cgst: "1872.00", sgst: "1872.00", igst: "0.00", tax: "3744.00" }]);
  });
  it("rates incl. GST: the rate is printed without GST and CGST / SGST split like Make bill (59.52 + 59.53)", () => {
    const r = invoiceRows([line({ quantity: "25.000", rate: "100.00", tax_amount: "119.05", taxable: "2380.95", total: "2500.00" })], { inclusive: true, intra: true });
    expect(r.rows[0]).toMatchObject({ rate: "95.24", taxable: "2380.95", cgst: "59.52", sgst: "59.53" });
  });
  it("another state: IGST only", () => {
    const r = invoiceRows([line({})], { inclusive: false, intra: false });
    expect(r.rows[0]).toMatchObject({ cgst: "0.00", sgst: "0.00", igst: "45.00" });
    expect(r.taxes).toEqual([{ label: "IGST5 (5%)", amount: "45.00" }]);
  });
  it("a line discount shows as Disc. %", () => {
    const r = invoiceRows([line({ discount: "90.00", total: "810.00", taxable: "810.00", tax_amount: "40.50" })], { inclusive: false, intra: true });
    expect(r.rows[0]!.discount_pct).toBe("10");
  });
});
