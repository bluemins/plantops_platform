"use client";

// Business details → Setup checklist (docs/SETUP_CHECKLIST_PHASE_PLAN.md SC-1; layout as the owner's approved mock-up,
// https://claude.ai/artifact/P6S6mX9abAcQxCTZF8r4do). Read-only: every status is worked out live from the plant's data, so
// there is nothing to tick (SC2). Filters: Open (default) / Everything. Finished cards go last.
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

type Status = "done" | "doing" | "todo" | "waiting" | "unknown";
type Step = { key: string; label: string; why: string; href: string; status: Status; detail: string | null };
type Feature = { id: string; title: string; state: "ok" | "unavailable"; steps: Step[] };

const PILL: Record<Status, { text: string; cls: string }> = {
  done: { text: "Done", cls: "bg-emerald-50 text-emerald-800" },
  doing: { text: "In progress", cls: "bg-amber-50 text-amber-800" },
  todo: { text: "To do", cls: "bg-slate-100 text-slate-700" },
  waiting: { text: "Waiting", cls: "bg-violet-50 text-violet-800" },
  unknown: { text: "Couldn't check", cls: "bg-slate-100 text-slate-500" },
};
const open = (s: Step) => s.status !== "done";

/** `url` = /api/admin/setup (owner) or /api/super/tenants/:id/setup; `links` = false on the super_admin page (the links open plant screens). */
export function SetupChecklist({ url, links = true }: { url: string; links?: boolean }) {
  const [features, setFeatures] = useState<Feature[]>();
  const [error, setError] = useState<string>();
  const [all, setAll] = useState(false);

  useEffect(() => {
    api<{ features: Feature[] }>(url).then((r) => (r.ok ? setFeatures(r.data.features) : setError(r.error)));
  }, [url]);

  if (error) return <section className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">Setup checklist: {error}</section>;
  if (!features) return <section className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-500">Checking your setup…</section>;

  const steps = features.flatMap((f) => f.steps);
  const ready = features.filter((f) => f.state === "ok" && f.steps.every((s) => !open(s))).length;
  const left = steps.filter(open).length;
  const shown = features.filter((f) => all || f.state === "unavailable" || f.steps.some(open));

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4" aria-labelledby="setup-h">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="setup-h" className="text-lg font-bold">Setup checklist</h2>
        <span className="text-sm text-slate-500">Checked from your data each time this page opens</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-slate-200 px-3 py-2">
          <b className="block text-xl tabular-nums">{ready} of {features.length}</b>
          <span className="text-xs tracking-wide text-slate-500 uppercase">Features ready</span>
        </div>
        <div className="rounded-xl border border-slate-200 px-3 py-2">
          <b className="block text-xl tabular-nums">{left}</b>
          <span className="text-xs tracking-wide text-slate-500 uppercase">Steps left</span>
        </div>
      </div>
      <div className="flex gap-2" role="group" aria-label="Show">
        {[["Open", false], ["Everything", true]].map(([label, v]) => (
          <button key={String(label)} type="button" aria-pressed={all === v} onClick={() => setAll(v as boolean)}
            className={`min-h-9 rounded-full border px-3 text-sm font-medium ${all === v ? "border-(--brand) bg-(--brand) text-(--brand-contrast)" : "border-slate-300 bg-white text-slate-700"}`}>
            {label as string}
          </button>
        ))}
      </div>
      {!shown.length && <p className="rounded-xl border border-dashed border-slate-300 p-3 text-sm text-slate-600">Everything is set up. ✓</p>}
      <div className="space-y-3">
        {shown.map((f) => {
          const done = f.steps.filter((s) => !open(s)).length;
          const rows = all ? f.steps : f.steps.filter(open);
          const complete = f.state === "ok" && done === f.steps.length;
          return (
            <article key={f.id} className="overflow-hidden rounded-xl border border-slate-200">
              <div className="space-y-1.5 px-3 py-2.5">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="font-semibold">{f.title}{complete && <span className="ml-2 text-sm font-semibold text-emerald-700">✓ ready</span>}</h3>
                  {f.state === "ok" && <span className="text-sm whitespace-nowrap text-slate-500 tabular-nums">{done} / {f.steps.length}</span>}
                </div>
                {f.state === "ok" ? (
                  <div className="h-1.5 overflow-hidden rounded bg-slate-100" aria-hidden="true">
                    <i className="block h-full bg-emerald-600" style={{ width: `${f.steps.length ? Math.round((done / f.steps.length) * 100) : 0}%` }} />
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">Couldn&apos;t check right now. Open this page again in a minute.</p>
                )}
              </div>
              {rows.length > 0 && (
                <ul className="divide-y divide-slate-100 border-t border-slate-100">
                  {rows.map((s) => (
                    <li key={s.key} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 px-3 py-2.5">
                      <span className={`min-w-0 text-sm ${s.status === "done" ? "text-slate-500 line-through decoration-slate-300" : "font-medium"}`}>
                        {links && s.status !== "done" ? <a href={s.href} className="text-(--brand) underline-offset-2 hover:underline">{s.label}</a> : s.label}
                      </span>
                      <span className={`self-start rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${PILL[s.status].cls}`}>{PILL[s.status].text}</span>
                      <span className="col-span-2 text-xs text-slate-500">{s.detail ? `${s.detail} · ` : ""}{s.why}</span>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
