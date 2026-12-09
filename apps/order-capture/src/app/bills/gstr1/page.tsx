import { redirect } from "next/navigation";
import { Card } from "@plantops/ui";
import { dueDay, monthName, UQC } from "@/lib/gstr1";
import { rupees } from "@/lib/ledger";
import { money } from "@/lib/money";
import { can } from "@/server/access";
import { waitingCount } from "@/server/calls-tab";
import { gstr1Month } from "@/server/gstr1";
import { kit } from "@/server/kit";
import { requirePageUser } from "@/server/session";
import { Header } from "../../header";
import { SectionTabs } from "../../parts";
import { MarkFiled } from "./mark-filed";

type Search = Promise<{ m?: string }>;
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const when = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const shift = (m: string, by: number) => {
  const [y, mo] = m.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, mo - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
const r = (p: bigint) => money(rupees(p));

function Line({ label, note, value }: { label: string; note?: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="min-w-0">{label}{note && <span className="block text-xs text-slate-500">{note}</span>}</span>
      <span className="shrink-0 text-right">{value}</span>
    </div>
  );
}

/** GSTR-1 for the CA (GI4, mock-up screens 5-7): one month's tables, checks, the Excel / JSON files, Mark filed. */
export default async function Gstr1Page({ searchParams }: { searchParams: Search }) {
  const user = await requirePageUser("/bills/gstr1");
  if (!can(user, "gstr1_view")) redirect("/bills");
  const q = await searchParams;
  const [d, plant, waiting] = await Promise.all([gstr1Month(user, q.m), kit.branding(user.tenantId), waitingCount(user)]);
  const { g } = d;
  const name = monthName(d.month);
  const months = [-2, -1, 0, 1].map((k) => shift(d.month, k));
  const chip = (on: boolean) => `inline-flex min-h-10 items-center rounded-full border px-4 text-sm ${on ? "border-(--brand) bg-(--brand-soft) font-semibold text-(--brand)" : "border-slate-300 bg-white"}`;
  const first = g.docs[0];
  const last = g.docs[g.docs.length - 1];
  const file = (kind: string) => `/api/bills/gstr1/file?m=${d.month}&kind=${kind}`;
  const units = [...new Set([...g.hsn_b2b, ...g.hsn_b2c].map((h) => h.uqc))];

  return (
    <div className="space-y-4">
      <Header user={user} plant={plant} />
      <SectionTabs leads={can(user, "leads_view")} books={can(user, "books_view")} current="bills" waiting={waiting} bills purchases={can(user, "purchases_view")} calls={can(user, "calls_view")} cash={can(user, "cash_view")} />
      <a href="/bills" className="text-sm text-(--brand)">← Bills</a>
      <h1 className="text-2xl font-bold">GSTR-1 for your CA</h1>
      <nav aria-label="Month" className="flex flex-wrap gap-2">
        {months.map((m) => <a key={m} href={`/bills/gstr1?m=${m}`} className={chip(m === d.month)}>{monthName(m).replace(/^(\w{3})\w*/, "$1")}</a>)}
      </nav>
      <div className="flex justify-between gap-3">
        <b>{d.filed ? `Filed · marked ${when(d.filed.at)} by ${d.filed.by}` : "Not filed yet"}</b>
        <span className="text-slate-600">Due {day(dueDay(d.month))}</span>
      </div>

      {!d.gstin && <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">Add the plant&apos;s GSTIN in PlantOps Business details: it goes into the file.</p>}

      {d.zoho.count > 0 && (
        <p className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-sm">
          <b>{d.zoho.count} GST bill{d.zoho.count === 1 ? "" : "s"} of {name} went to Zoho</b> ({money(d.zoho.value)}): their invoices were made in Zoho, so they are not in this file. Your CA takes Zoho&apos;s own GSTR-1 report for them and adds it once.
        </p>
      )}

      <Card className="space-y-2 text-sm">
        {first ? (
          <>
            <Line label="Invoices made in PlantOps" value={g.docs.length === 1 ? `${first.from} – ${first.to}` : `${first.from} – ${last!.to}`} />
            <p className="text-slate-600">{g.count + g.cancelled} numbers · {g.cancelled} cancelled · {g.count} in the return</p>
          </>
        ) : (
          <p>No tax invoices made in PlantOps in {name}.</p>
        )}
      </Card>

      {g.count > 0 && (
        <Card className="space-y-2 text-sm">
          <p className="font-semibold">What goes in each table</p>
          <Line label="B2B · 4A" note="customer has a GSTIN" value={g.b2b.length ? `${g.b2b.length} inv · ${r(g.b2b.reduce((a, x) => a + x.items.reduce((s, i) => s + i.txval, 0n), 0n))}` : "none"} />
          <Line label="B2CL · 5" note="no GSTIN, other state, over ₹1 lakh" value={g.b2cl.length ? `${g.b2cl.length} inv` : "none"} />
          <Line label="B2CS · 7" note="no GSTIN, by state + rate" value={g.b2cs.length ? `${g.b2cs.length} row${g.b2cs.length === 1 ? "" : "s"} · ${r(g.b2cs.reduce((a, x) => a + x.txval, 0n))}` : "none"} />
          <Line label="Credit notes · 9B" value="none (comes later)" />
          <Line label="HSN summary · 12" value={`B2B ${g.hsn_b2b.length} row${g.hsn_b2b.length === 1 ? "" : "s"} · B2C ${g.hsn_b2c.length} row${g.hsn_b2c.length === 1 ? "" : "s"}`} />
          <Line label="Documents issued · 13" value={`${g.count + g.cancelled} · ${g.cancelled} cancelled`} />
          <div className="grid grid-cols-[1fr_auto] gap-1 border-t border-slate-200 pt-2">
            <span>Taxable value</span><span className="text-right">{r(g.totals.taxable)}</span>
            <span>CGST</span><span className="text-right">{r(g.totals.cgst)}</span>
            <span>SGST</span><span className="text-right">{r(g.totals.sgst)}</span>
            <span>IGST</span><span className="text-right">{r(g.totals.igst)}</span>
            <b>Invoice value</b><b className="text-right">{r(g.totals.value)}</b>
          </div>
        </Card>
      )}

      {(g.checks.length > 0 || d.no_gst.count > 0) && (
        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">
          <p className="font-semibold">Check before sending ({g.checks.length + (d.no_gst.count > 0 ? 1 : 0)})</p>
          <ul className="space-y-1">
            {g.checks.map((c, i) => (
              <li key={i}>• {c.text}{c.bill_id && <> <a href={`/bills/${c.bill_id}`} className="text-(--brand)">Open</a></>}</li>
            ))}
            {d.no_gst.count > 0 && (
              <li>• <b>{d.no_gst.count} bill{d.no_gst.count === 1 ? "" : "s"} without the GST tick</b> in {name} ({money(d.no_gst.value)}) are not in this file. <b>Ask your CA</b> how to report them.</li>
            )}
          </ul>
        </div>
      )}

      {units.length > 0 && (
        <Card className="text-sm">
          <p className="font-semibold">Units in the HSN table</p>
          <p className="text-slate-600">box → BOX · bottle → BTL · pcs → PCS · litre → LTR · jar, can and others → NOS. This month: {units.map((u) => UQC[u]).join(", ")}.</p>
        </Card>
      )}

      {d.gstin && g.count + g.cancelled > 0 && (
        <div className="space-y-2">
          <a href={file("xlsx")} className="flex min-h-12 items-center justify-center rounded-xl bg-(--brand) px-4 font-semibold text-(--brand-contrast)">Download Excel (for the GST offline tool)</a>
          <a href={file("json")} className="flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 font-semibold">Download JSON (to upload on the GST portal)</a>
        </div>
      )}
      {d.can_mark && <MarkFiled month={d.month} name={name} />}
      <p className="text-xs text-slate-500">
        Owner and Accounts download; only the owner marks a month filed, once the month is over. Once filed, its invoices can&apos;t be cancelled (a credit note instead). The first month, your CA loads the JSON into the GST offline tool before uploading it; the Excel works either way.
      </p>
    </div>
  );
}
