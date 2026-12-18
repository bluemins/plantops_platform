// Elite statement as a PDF, made on the phone from the statement already on screen (nothing extra is fetched or sent),
// then handed to Android's share sheet (WhatsApp, Drive, Files…). jsPDF's built-in font has no ₹ sign, so the PDF says
// "Rs.". Loaded only when the shop taps Share, so the app starts as fast as before.
import { Capacitor } from "@capacitor/core";
import type { Statement } from "./api";
import { longDay } from "./format";
import { t } from "./text/en";

/** "Rs. 12,450" / "Rs. 99.50" (no ₹: the PDF font has none). */
export function rs(paise: number) {
  const r = Math.abs(paise) / 100;
  return `${paise < 0 ? "-" : ""}Rs. ${r.toLocaleString("en-IN", { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

/** The PDF's lines (kept apart from drawing, so they can be tested). */
export function statementLines(st: Statement, plant: string) {
  const head = [`${plant}: ${t.statement.title}`, st.shop, `${longDay(st.from)} to ${longDay(st.to)}`];
  const rows = [
    [longDay(st.from), t.statement.opening, "", "", rs(st.opening)],
    ...st.rows.map((r) => [longDay(r.date), `${t.statement.kinds[r.kind] ?? r.kind} ${r.number}`, r.debit ? rs(r.debit) : "", r.credit ? rs(r.credit) : "", rs(r.balance)]),
  ];
  const foot = st.closing >= 0 ? `${t.statement.owesOn(longDay(st.to))}: ${rs(st.closing)}` : `${t.statement.advanceOn(longDay(st.to))}: ${rs(-st.closing)}`;
  return { head, rows, foot };
}

export async function shareStatement(st: Statement, plant: string) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const { head, rows, foot } = statementLines(st, plant);
  // columns: Date and Details from the left; Bill, Paid and Balance right-aligned at 136 / 166 / 196 mm
  const x = [14, 44, 136, 166, 196];
  const put = (c: string, i: number) => doc.text(c, x[i]!, y, i >= 2 ? { align: "right" } : undefined);
  let y = 18;
  doc.setFontSize(15).setFont("helvetica", "bold").text(head[0]!, 14, y);
  doc.setFontSize(11).setFont("helvetica", "normal").text(head[1]!, 14, (y += 7)).text(head[2]!, 14, (y += 6));
  y += 10;
  doc.setFont("helvetica", "bold");
  ["Date", "Details", "Bill", "Paid", "Balance"].forEach(put);
  doc.setFont("helvetica", "normal");
  for (const r of rows) {
    y += 7;
    if (y > 280) {
      doc.addPage();
      y = 18;
    }
    r.forEach(put);
  }
  doc.setFont("helvetica", "bold").text(foot, 14, (y += 12));
  const name = `statement-${st.from}-to-${st.to}.pdf`;
  if (!Capacitor.isNativePlatform()) return doc.save(name);
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([import("@capacitor/filesystem"), import("@capacitor/share")]);
  const data = doc.output("datauristring").split(",")[1]!;
  const file = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache });
  await Share.share({ title: t.statement.title, files: [file.uri] });
}
