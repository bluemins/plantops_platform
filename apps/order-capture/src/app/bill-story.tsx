// "Find a bill" (owner, 2026-12-05; mock-up https://claude.ai/artifact/4qgz7dyLJTrqoZCBnShFFW): the Find box, a bill's
// status box and its timeline. Server components, no client code.
import type { StoryStatus, StoryStep, StoryTone } from "@/lib/bill-story";
import { money } from "@/lib/money";

const BOX: Record<StoryTone, string> = {
  ok: "border-green-300 bg-green-50 text-green-900",
  info: "border-sky-300 bg-sky-50 text-sky-900",
  warn: "border-amber-300 bg-amber-50 text-amber-900",
  bad: "border-red-300 bg-red-50 text-red-900",
  muted: "border-slate-300 bg-slate-100 text-slate-800",
};
export const PILL: Record<StoryTone, string> = {
  ok: "bg-green-50 text-green-800",
  info: "bg-sky-50 text-sky-800",
  warn: "bg-amber-50 text-amber-900",
  bad: "bg-red-50 text-red-800",
  muted: "bg-slate-100 text-slate-700",
};
const DOT: Record<StoryStep["tone"], string> = {
  done: "bg-green-600",
  warn: "bg-orange-600",
  bad: "bg-red-600",
  todo: "border-2 border-dashed border-slate-400 bg-white",
};

/** One box: "Find a bill" (owner, Accounts, support). Sends to /find, which opens the bill when only one matches. */
export function FindBillBox({ q = "" }: { q?: string }) {
  return (
    <form method="get" action="/find" role="search" className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 print:hidden">
      <label htmlFor="find-bill" className="block font-semibold">Find a bill</label>
      <div className="flex gap-2">
        <input id="find-bill" name="q" defaultValue={q} required minLength={2} maxLength={60} autoComplete="off" enterKeyHint="search"
          className="min-h-12 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-base focus:border-(--brand) focus:outline-none" />
        <button className="min-h-12 shrink-0 rounded-xl bg-(--brand) px-4 font-semibold text-(--brand-contrast)">Find</button>
      </div>
      <p className="text-xs text-slate-600">Bill no. (B-…), GST invoice no. (INV-…), Zoho bill no., purchase bill (PB-…) or the vendor&apos;s invoice no.</p>
    </form>
  );
}

/** The coloured status box at the top of a bill page. */
export function StatusBox({ status, total, paid, due, settled, promise, owed = "Still due" }: { status: StoryStatus; total: string; paid: string; due: string; settled?: string; promise?: string | null; owed?: string }) {
  return (
    <section aria-label="Status" className={`space-y-2 rounded-2xl border p-4 print:hidden ${BOX[status.tone]}`}>
      <p className="text-xs font-semibold tracking-wide uppercase opacity-80">Status</p>
      <p className="text-xl font-bold">{status.text}</p>
      <dl className="grid grid-cols-3 gap-2 text-sm">
        <div><dt className="opacity-80">Total</dt><dd className="font-bold">{money(total)}</dd></div>
        <div><dt className="opacity-80">Paid</dt><dd className="font-bold">{money(paid)}</dd></div>
        <div><dt className="opacity-80">{owed}</dt><dd className="font-bold">{money(due)}</dd></div>
      </dl>
      {settled && Number(settled) > 0 ? <p className="text-xs">Also settled without a payment: {money(settled)}</p> : null}
      {promise ? <p className="text-sm">{promise}</p> : null}
    </section>
  );
}

/** The dated steps, oldest first; a dashed dot = not happened yet. */
export function Timeline({ title, steps }: { title: string; steps: StoryStep[] }) {
  return (
    <section aria-label={title} className="rounded-2xl border border-slate-200 bg-white p-4">
      <h2 className="mb-3 font-bold">{title}</h2>
      <ol>
        {steps.map((s, i) => (
          <li key={i} className="flex gap-3">
            <div className="flex flex-col items-center" aria-hidden="true">
              <span className={`mt-1 size-3.5 shrink-0 rounded-full ${DOT[s.tone]}`} />
              {i < steps.length - 1 && <span className="w-0.5 grow bg-slate-300" />}
            </div>
            <div className="min-w-0 pb-4">
              <p className={`text-sm font-semibold ${s.tone === "todo" ? "text-slate-600" : s.tone === "warn" ? "text-orange-800" : s.tone === "bad" ? "text-red-800" : ""}`}>
                {s.href ? <a href={s.href} className="text-(--brand)">{s.title}</a> : s.title}
                {s.tone === "todo" && <span className="sr-only"> (not yet)</span>}
              </p>
              {s.detail && <p className="text-sm break-words text-slate-600">{s.detail}</p>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
