// Detailed format (G5): laid out like the Tally-style Mina Minerals invoice the owner sent.
import { Fragment } from "react";
import { fyOf } from "@/lib/invoice";
import { amt, tallyDay, type InvoiceProps } from "./types";

/** Tally prints "100 Box", "2,400 Btl": no decimals for whole numbers, unit with a capital first letter. */
const tQty = (q: string) => Number(q).toLocaleString("en-IN", { maximumFractionDigits: 3 });
const TALLY_UNIT: Record<string, string> = { bottle: "Btl", btl: "Btl", pcs: "Pcs", piece: "Pcs", pieces: "Pcs", box: "Box", case: "Box" };
const tUnit = (u: string) => TALLY_UNIT[u.toLowerCase()] ?? (u ? u[0]!.toUpperCase() + u.slice(1).toLowerCase() : "");
/** 2.5 → "2.50%", 9 → "9%" (as in the sample's HSN table) */
const pct = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(2)}%`;

const c = "border border-black px-1.5 py-1 align-top";

function Box({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="min-h-[38px] border-b border-black px-1.5 py-0.5 odd:border-r">
      <p>{label}</p>
      <p className="font-bold">{value || " "}</p>
    </div>
  );
}

/**
 * Printed exactly like the owner's Tally invoice PE/26-27/183 (owner, 2026-12-15: "completely as PE/26-27/183"):
 * plant name with the financial year, no copy label, no phone, only Invoice No. and Dated filled on the right, no
 * notes, no total quantity.
 */
export function DetailedInvoice({ inv, t, lines, plant, settings, signature, words, taxWords, intra }: InvoiceProps & { taxWords: string; delivered: string | null; destination: string | null }) {
  const company = `${plant.name} - ${fyOf(inv.date)}`;
  // Address as typed, then the town (the State Name line carries the state; Tally prints no PIN code).
  const seller = [plant.address, plant.city].filter((x): x is string => !!x && !!x.trim()).filter((x, i, a) => i === 0 || !a[0]!.toLowerCase().includes(x.toLowerCase()));
  // One "OutPut" row per tax, all rates together (the sample: OutPut Cgst 828.03 = 196.50 @ 2.5% + 631.53 @ 9%).
  const taxRows: [string, string][] = intra ? [["OutPut Cgst", t.cgst], ["OutPut Sgst", t.sgst]] : [["OutPut Igst", t.igst]];
  const adj = Number(inv.adjustment);
  const taxNames = intra ? (["CGST", "SGST"] as const) : (["IGST"] as const);
  return (
    <div className="text-[11px] leading-snug" style={{ fontFamily: "Arial, Helvetica, sans-serif" }}>
      <p className="mb-0.5 text-center text-[14px] font-bold">Tax Invoice{inv.cancelled ? " (CANCELLED)" : ""}</p>
      <div className="grid grid-cols-2 border border-b-0 border-black">
        <div className="flex flex-col border-r border-black">
          <div className="border-b border-black px-1.5 py-1">
            <p className="text-[12px] font-bold">{company}</p>
            {seller.map((l, i) => <p key={i}>{l}</p>)}
            {plant.gstin && <p>GSTIN/UIN: {plant.gstin}</p>}
            {plant.state_name && <p>State Name : {plant.state_name}, Code : {plant.state_code}</p>}
          </div>
          <div className="border-b border-black px-1.5 py-1">
            <p>Consignee (Ship to)</p>
            <p className="text-[12px] font-bold">{inv.bill_to}</p>
            {inv.bill_to_address && <p>{inv.bill_to_address}</p>}
            {inv.gstin && <p>GSTIN/UIN : {inv.gstin}</p>}
            {inv.place_name && <p>State Name : {inv.place_name}, Code : {inv.place_code}</p>}
          </div>
          <div className="px-1.5 py-1">
            <p>Buyer (Bill to)</p>
            <p className="text-[12px] font-bold">{inv.bill_to}</p>
            {inv.bill_to_address && <p>{inv.bill_to_address}</p>}
            {inv.gstin && <p>GSTIN/UIN : {inv.gstin}</p>}
            {inv.place_name && <p>State Name : {inv.place_name}, Code : {inv.place_code}</p>}
          </div>
        </div>
        <div className="grid grid-cols-2 content-start">
          <Box label="Invoice No." value={inv.no} />
          <Box label="Dated" value={tallyDay(inv.date)} />
          <Box label="Delivery Note" />
          <Box label="Mode/Terms of Payment" />
          <Box label="Reference No. & Date." />
          <Box label="Other References" />
          <Box label="Buyer's Order No." />
          <Box label="Dated" />
          <Box label="Dispatch Doc No." />
          <Box label="Delivery Note Date" />
          <Box label="Dispatched through" />
          <Box label="Destination" />
          <div className="col-span-2 min-h-[38px] px-1.5 py-0.5">Terms of Delivery</div>
        </div>
      </div>
      <table className="w-full border-collapse">
        <thead>
          <tr className="text-center">
            <td className={`${c} w-6`}>Sl<br />No.</td><td className={c}>Description of Goods</td><td className={c}>HSN/SAC</td><td className={c}>Quantity</td>
            <td className={c}>Rate</td><td className={c}>per</td><td className={c}>Disc. %</td><td className={c}>Amount</td>
          </tr>
        </thead>
        <tbody>
          {t.rows.map((r, i) => (
            <tr key={i} className={i ? "[&>td]:border-t-0" : ""}>
              <td className={`${c} border-b-0 text-right`}>{i + 1}</td>
              <td className={`${c} border-b-0`}><b>{r.item}</b>{(r.description || lines[i]?.free) && <i className="block pl-4">{r.description ?? "Free"}</i>}</td>
              <td className={`${c} border-b-0`}>{r.hsn}</td>
              <td className={`${c} border-b-0 text-right font-bold`}>{tQty(r.quantity)} {tUnit(r.unit)}</td>
              <td className={`${c} border-b-0 text-right`}>{amt(r.rate)}</td>
              <td className={`${c} border-b-0`}>{tUnit(r.unit)}</td>
              <td className={`${c} border-b-0 text-right`}>{r.discount_pct ? `${r.discount_pct} %` : ""}</td>
              <td className={`${c} border-b-0 text-right font-bold`}>{amt(r.taxable)}</td>
            </tr>
          ))}
          <tr>
            <td className={`${c} border-t-0`} />
            <td className={`${c} border-t-0 pt-7 text-right font-bold italic`}>
              {taxRows.map(([label]) => <p key={label}>{label}</p>)}
              {adj !== 0 && <p className="flex justify-between">{adj < 0 ? <span className="font-normal">Less :</span> : <span />}<span>Round Off</span></p>}
            </td>
            <td className={`${c} border-t-0`} /><td className={`${c} border-t-0`} /><td className={`${c} border-t-0`} /><td className={`${c} border-t-0`} /><td className={`${c} border-t-0`} />
            <td className={`${c} border-t-0 text-right`}>
              <p className="border-t border-black pt-0.5">{amt(t.taxable)}</p>
              <div className="font-bold">
                {taxRows.map(([label, v]) => <p key={label}>{amt(v)}</p>)}
                {adj !== 0 && <p>{adj < 0 ? `(-)${amt(String(-adj))}` : amt(inv.adjustment)}</p>}
              </div>
            </td>
          </tr>
          <tr>
            <td className={c} /><td className={`${c} text-right`}>Total</td><td className={c} /><td className={c} />
            <td className={c} /><td className={c} /><td className={c} /><td className={`${c} text-right text-[14px] font-bold italic`}>₹ {amt(inv.total)}</td>
          </tr>
        </tbody>
      </table>
      <div className="flex justify-between border border-t-0 border-black px-1.5 pt-0.5"><span>Amount Chargeable (in words)</span><i>E. &amp; O.E</i></div>
      <p className="border border-t-0 border-black px-1.5 pb-1 text-[13px] font-bold">{words}</p>
      <table className="w-full border-collapse text-right">
        <thead>
          <tr>
            <td rowSpan={2} className={`${c} border-t-0 text-center`}>HSN/SAC</td>
            <td rowSpan={2} className={`${c} border-t-0 text-center`}>Taxable<br />Value</td>
            {taxNames.map((n) => <td key={n} colSpan={2} className={`${c} border-t-0 text-center`}>{n === "SGST" ? "SGST/UTGST" : n}</td>)}
            <td rowSpan={2} className={`${c} border-t-0 text-center`}>Total<br />Tax Amount</td>
          </tr>
          <tr className="text-center">{taxNames.map((n) => <Fragment key={n}><td className={c}>Rate</td><td className={c}>Amount</td></Fragment>)}</tr>
        </thead>
        <tbody>
          {t.hsn.map((h, i) => (
            <tr key={i}>
              <td className={`${c} text-left`}>{h.hsn}</td>
              <td className={c}>{amt(h.taxable)}</td>
              {intra ? (
                <>
                  <td className={c}>{pct(Number(h.pct) / 2)}</td><td className={c}>{amt(h.cgst)}</td>
                  <td className={c}>{pct(Number(h.pct) / 2)}</td><td className={c}>{amt(h.sgst)}</td>
                </>
              ) : (
                <><td className={c}>{pct(Number(h.pct))}</td><td className={c}>{amt(h.igst)}</td></>
              )}
              <td className={c}>{amt(h.tax)}</td>
            </tr>
          ))}
          <tr className="font-bold">
            <td className={c}>Total</td><td className={c}>{amt(t.taxable)}</td>
            {intra ? (
              <><td className={c} /><td className={c}>{amt(t.cgst)}</td><td className={c} /><td className={c}>{amt(t.sgst)}</td></>
            ) : (
              <><td className={c} /><td className={c}>{amt(t.igst)}</td></>
            )}
            <td className={c}>{amt((Number(t.cgst) + Number(t.sgst) + Number(t.igst)).toFixed(2))}</td>
          </tr>
        </tbody>
      </table>
      <p className="border border-t-0 border-black px-1.5 py-1.5">Tax Amount (in words) : <b className="text-[12.5px]">{taxWords}</b></p>
      <div className="grid grid-cols-2 border border-t-0 border-black">
        <div className="flex flex-col justify-end px-1.5 py-1">
          {settings.declaration && (
            <>
              <u>Declaration</u>
              <p>{settings.declaration}</p>
            </>
          )}
        </div>
        <div className="flex flex-col">
          {settings.show_bank && settings.bank_account && (
            <div className="px-1.5 py-1">
              <p>Company&apos;s Bank Details</p>
              <p>A/c Holder&apos;s Name : <b>{settings.bank_holder ?? plant.name}</b></p>
              {settings.bank_name && <p>Bank Name : <b>{settings.bank_name}</b></p>}
              <p>A/c No. : <b>{settings.bank_account}</b></p>
              {settings.bank_branch_ifsc && <p>Branch &amp; IFS Code : <b>{settings.bank_branch_ifsc}</b></p>}
            </div>
          )}
          <div className="mt-auto flex min-h-[90px] flex-col justify-between border-t border-l border-black px-1.5 py-1 text-right">
            <b>for {company}</b>
            {signature && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={signature} alt="" className="ml-auto h-14 max-w-[200px] object-contain" />
            )}
            <span>Authorised Signatory</span>
          </div>
        </div>
      </div>
      {settings.jurisdiction && <p className="mt-1.5 text-center">SUBJECT TO {settings.jurisdiction.toUpperCase()} JURISDICTION</p>}
      {settings.footer && <p className="mt-1 text-center">{settings.footer}</p>}
    </div>
  );
}
