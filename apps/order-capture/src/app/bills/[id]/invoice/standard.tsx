// Standard format (G5): laid out like the owner's Zoho invoice INV-001850.
import { Fragment } from "react";
import { amt, dmy, plantLines, qty, type InvoiceProps } from "./types";

const B = "border-[#9a9a9a]";
const cell = `border ${B} px-1.5 py-1 align-top`;

export function StandardInvoice({ inv, t, lines, plant, settings, signature, words, copy, intra }: InvoiceProps) {
  const free = (i: number) => lines[i]?.free;
  const showDiscount = inv.discount !== "0.00" && !inv.inclusive;
  return (
    <div className="text-[11px] leading-snug" style={{ fontFamily: "'Noto Sans', Arial, sans-serif" }}>
      <p className="mb-1 text-right text-[10px]">{copy}</p>
      <div className={`border ${B}`}>
        <div className={`flex items-end justify-between gap-4 border-b ${B} px-2.5 py-2`}>
          <div>
            <p className="text-[17px] font-bold">{plant.name}</p>
            {plantLines(plant).map((l, i) => <p key={i}>{l}</p>)}
            <p>India</p>
            {plant.phone && <p>Phone {plant.phone}</p>}
            {plant.gstin && <p>GSTIN {plant.gstin}</p>}
          </div>
          <p className="text-[21px]">TAX INVOICE{inv.cancelled ? " (CANCELLED)" : ""}</p>
        </div>
        <div className={`grid grid-cols-2 border-b ${B}`}>
          <div className={`grid grid-cols-[130px_1fr] border-r ${B} px-2.5 py-1`}>
            <span>Invoice No.</span><b>: {inv.no}</b>
            <span>Invoice Date</span><b>: {dmy(inv.date)}</b>
            {inv.terms && <><span>Terms</span><b>: {inv.terms}</b></>}
            {inv.due && <><span>Due Date</span><b>: {dmy(inv.due)}</b></>}
            {inv.reference_no && <><span>P.O.#</span><b>: {inv.reference_no}</b></>}
          </div>
          <div className="grid grid-cols-[130px_1fr] content-start px-2.5 py-1">
            <span>Place Of Supply</span><b>: {inv.place}</b>
          </div>
        </div>
        <p className={`border-b ${B} bg-[#f0f0f0] px-2.5 py-0.5 font-bold`}>Bill To</p>
        <div className="px-2.5 pt-1.5 pb-3">
          <p className="text-[12.5px] font-bold">{inv.bill_to}</p>
          {inv.bill_to_address && <p>{inv.bill_to_address}</p>}
          {inv.gstin && <p>GSTIN {inv.gstin}</p>}
        </div>
        <table className="w-full border-collapse">
          <thead className="font-bold">
            <tr>
              <th rowSpan={2} className={`${cell} border-l-0 text-left`}>#</th>
              <th rowSpan={2} className={`${cell} text-left`}>Item &amp; Description</th>
              <th rowSpan={2} className={`${cell} text-left`}>HSN<br />/SAC</th>
              <th rowSpan={2} className={`${cell} text-right`}>Qty</th>
              <th rowSpan={2} className={`${cell} text-right`}>Rate</th>
              {intra ? <><th colSpan={2} className={cell}>CGST</th><th colSpan={2} className={cell}>SGST</th></> : <th colSpan={2} className={cell}>IGST</th>}
              <th rowSpan={2} className={`${cell} border-r-0 text-right`}>Amount</th>
            </tr>
            <tr>
              {(intra ? [1, 2] : [1]).map((k) => <Fragment key={k}><th className={`${cell} text-right`}>%</th><th className={`${cell} text-right`}>Amt</th></Fragment>)}
            </tr>
          </thead>
          <tbody>
            {t.rows.map((r, i) => (
              <tr key={i}>
                <td className={`${cell} border-l-0`}>{i + 1}</td>
                <td className={cell}>{r.item}{(r.description || free(i)) && <span className="block">{r.description ?? "Free"}</span>}</td>
                <td className={cell}>{r.hsn}</td>
                <td className={`${cell} text-right`}>{qty(r.quantity)}<span className="block">{r.unit}</span></td>
                <td className={`${cell} text-right`}>{amt(r.rate)}</td>
                {intra ? (
                  <>
                    <td className={`${cell} text-right`}>{Number(r.pct) / 2}%</td><td className={`${cell} text-right`}>{amt(r.cgst)}</td>
                    <td className={`${cell} text-right`}>{Number(r.pct) / 2}%</td><td className={`${cell} text-right`}>{amt(r.sgst)}</td>
                  </>
                ) : (
                  <><td className={`${cell} text-right`}>{r.pct}%</td><td className={`${cell} text-right`}>{amt(r.igst)}</td></>
                )}
                <td className={`${cell} border-r-0 text-right`}>{amt(r.taxable)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className={`grid grid-cols-[1fr_330px] border-t ${B}`}>
          <div className="px-2.5 py-3">
            <p>Total In Words</p>
            <p className="font-semibold italic">{words}</p>
            {inv.notes && <p className="mt-3 whitespace-pre-line">{inv.notes}</p>}
            {settings.show_bank && settings.bank_account && (
              <div className="mt-3">
                <p className="font-semibold">Bank details</p>
                {settings.bank_holder && <p>A/c holder: {settings.bank_holder}</p>}
                {settings.bank_name && <p>Bank: {settings.bank_name}</p>}
                <p>A/c no.: {settings.bank_account}</p>
                {settings.bank_branch_ifsc && <p>Branch &amp; IFSC: {settings.bank_branch_ifsc}</p>}
              </div>
            )}
          </div>
          <div className={`border-l ${B}`}>
            <div className={`grid grid-cols-[1fr_100px] gap-x-2 gap-y-0.5 border-b ${B} px-2.5 py-2 text-right`}>
              <span>Sub Total</span><span>{amt(showDiscount ? inv.sub_total : t.taxable)}</span>
              {showDiscount && <><span>Discount</span><span>(-) {amt(inv.discount)}</span></>}
              <span>Total Taxable Amount</span><span>{amt(t.taxable)}</span>
              {t.taxes.map((x) => <Fragment key={x.label}><span>{x.label}</span><span>{amt(x.amount)}</span></Fragment>)}
              {inv.adjustment !== "0.00" && <><span>Rounding</span><span>{amt(inv.adjustment)}</span></>}
              <b>Total</b><b>₹{amt(inv.total)}</b>
              <b className="text-[12.5px]">Balance Due</b><b className="text-[12.5px]">₹{amt(inv.cancelled ? "0.00" : inv.due_now)}</b>
            </div>
            <div className="flex flex-col items-center gap-1 px-2.5 pt-1.5 pb-2 text-center">
              <span>For {plant.name}</span>
              {signature ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={signature} alt="" className="h-20 max-w-[260px] object-contain" />
              ) : (
                <span className="h-20" />
              )}
              <span>Authorized Signature</span>
            </div>
          </div>
        </div>
      </div>
      {settings.footer && <p className="mt-2 text-center">{settings.footer}</p>}
    </div>
  );
}
