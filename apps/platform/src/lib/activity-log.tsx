"use client";

// The owner's Activity log (docs/ACTIVITY_LOG_PHASE_PLAN.md; layout as the owner's approved mock-up,
// https://claude.ai/artifact/HweQcJnrYT68AK3PqkxRMj). Read-only: every module's changes for the chosen India dates, read
// live and grouped by day. Who / module / search / "only cancels" / logins filter what came back, in the browser.
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { MODULES } from "@/lib/modules";

type Line = { at: string; by: string; user_id: string | null; text: string; flag: boolean; reason: string | null; link: string | null; source: string; login: boolean };
type Answer = { from: string; to: string; lines: Line[]; sources: string[]; missing: string[]; more: string[]; people: { id: string; name: string }[] };

const TAG: Record<string, string> = {
  order_capture: "bg-blue-100 text-blue-900",
  attendance_salary: "bg-green-100 text-green-900",
  floor_stock: "bg-orange-100 text-orange-900",
  lab_records: "bg-indigo-100 text-indigo-900",
  document_store: "bg-purple-100 text-purple-900",
  complaint_box: "bg-pink-100 text-pink-900",
  job_applications: "bg-teal-100 text-teal-900",
  platform: "bg-slate-200 text-slate-800",
};
const sourceName = (s: string) => (s === "platform" ? "Users & roles" : (MODULES[s as keyof typeof MODULES]?.label ?? s));
const istDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const dayTitle = (iso: string) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
const time = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const csvCell = (v: string) => {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** `url` = /api/admin/activity (owner) or /api/super/tenants/:id/activity; `me` = the owner's user id ("Everyone except me");
 * `links` = false on the super_admin page (the links open plant screens). */
export function ActivityLog({ url, me = null, links = true }: { url: string; me?: string | null; links?: boolean }) {
  const today = istDay(new Date());
  const [from, setFrom] = useState(addDays(today, -1));
  const [to, setTo] = useState(today);
  const [data, setData] = useState<Answer>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [who, setWho] = useState(me ? "not-me" : "all");
  const [source, setSource] = useState("all");
  const [search, setSearch] = useState("");
  const [onlyFlag, setOnlyFlag] = useState(false);
  const [logins, setLogins] = useState(false);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError(undefined);
    api<Answer>(`${url}?from=${from}&to=${to}`).then((r) => {
      if (!live) return;
      setLoading(false);
      if (r.ok) setData(r.data);
      else setError(r.error);
    });
    return () => {
      live = false;
    };
  }, [url, from, to]);

  const shown = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.lines.filter(
      (l) =>
        (logins || !l.login) &&
        (source === "all" || l.source === source) &&
        (!onlyFlag || l.flag) &&
        (who === "all" || (who === "not-me" ? l.user_id !== me : l.user_id === who)) &&
        (!q || `${l.text} ${l.by} ${l.reason ?? ""}`.toLowerCase().includes(q)),
    );
  }, [data, search, logins, source, onlyFlag, who, me]);

  const days = useMemo(() => {
    const out: { key: string; title: string; lines: Line[] }[] = [];
    for (const l of shown) {
      const key = istDay(new Date(l.at));
      let d = out[out.length - 1];
      if (!d || d.key !== key) out.push((d = { key, title: dayTitle(l.at), lines: [] }));
      d.lines.push(l);
    }
    return out;
  }, [shown]);

  const quick = [
    { label: "Today", from: today, to: today },
    { label: "Yesterday + today", from: addDays(today, -1), to: today },
    { label: "Last 7 days", from: addDays(today, -6), to: today },
    { label: "This month", from: `${today.slice(0, 8)}01`, to: today },
  ];
  const setRange = (f: string, t: string) => {
    if (f > t) [f, t] = [t, f];
    if (Date.parse(`${t}T00:00:00Z`) - Date.parse(`${f}T00:00:00Z`) > 30 * 86_400_000) f = addDays(t, -30);
    setFrom(f);
    setTo(t);
  };

  function downloadCsv() {
    const rows = [["Date", "Time", "Module", "Who", "What", "Reason", "Cancel / correction"]];
    for (const l of shown) rows.push([istDay(new Date(l.at)), time(l.at), sourceName(l.source), l.by, l.text, l.reason ?? "", l.flag ? "yes" : ""]);
    const blob = new Blob(["﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `activity-${from}-to-${to}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const chip = (on: boolean) => `rounded-full border px-3 py-1.5 text-sm ${on ? "border-(--brand) bg-(--brand) text-(--brand-contrast)" : "border-slate-300 bg-white"}`;
  const flagged = shown.filter((l) => l.flag).length;
  const field = "rounded-lg border border-slate-300 px-2 py-2 text-base";

  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3">
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-xs text-slate-600">
            From
            <input type="date" className={field} value={from} max={today} onChange={(e) => e.target.value && setRange(e.target.value, to)} />
          </label>
          <label className="flex flex-col gap-1 text-xs text-slate-600">
            To
            <input type="date" className={field} value={to} max={today} onChange={(e) => e.target.value && setRange(from, e.target.value)} />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          {quick.map((q) => (
            <button key={q.label} type="button" className={chip(from === q.from && to === q.to)} onClick={() => setRange(q.from, q.to)}>
              {q.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-500">Up to 31 days at a time.</p>
        <label className="flex flex-col gap-1 text-xs text-slate-600">
          Who did it
          <select className={field} value={who} onChange={(e) => setWho(e.target.value)}>
            {me && <option value="not-me">Everyone except me</option>}
            <option value="all">Everyone</option>
            {(data?.people ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-slate-600">
          Search
          <input className={field} placeholder="Customer, bill no., person, item…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <div className="space-y-1">
          <span className="text-xs text-slate-600">Module</span>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={chip(source === "all")} onClick={() => setSource("all")}>
              All
            </button>
            {(data?.sources ?? []).map((s) => (
              <button key={s} type="button" className={chip(source === s)} onClick={() => setSource(s)}>
                {sourceName(s)}
              </button>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-5 w-5" checked={onlyFlag} onChange={(e) => setOnlyFlag(e.target.checked)} />
          Only cancels, corrections and removals
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-5 w-5" checked={logins} onChange={(e) => setLogins(e.target.checked)} />
          Show logins
        </label>
      </section>

      {error && <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {!data && !error && <p className="text-sm text-slate-500">Reading every module…</p>}

      {data && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="rounded-full bg-white px-3 py-1">{shown.length} change{shown.length === 1 ? "" : "s"}</span>
            <span className="rounded-full bg-red-100 px-3 py-1 text-red-900">{flagged} cancel{flagged === 1 ? "" : "s"} / corrections</span>
            {loading && <span className="text-slate-500">Updating…</span>}
          </div>

          {data.missing.length > 0 && (
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
              {data.missing.map(sourceName).join(", ")} didn&apos;t answer, so {data.missing.length === 1 ? "its" : "their"} changes are missing here. Try again in a minute.
            </p>
          )}
          {data.more.length > 0 && (
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
              {data.more.map(sourceName).join(", ")} had more changes than fit; only the newest are shown. Pick fewer days to see all.
            </p>
          )}

          {days.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white p-4 text-slate-600">No changes for these dates and filters.</p>
          ) : (
            days.map((d) => (
              <section key={d.key} className="space-y-2">
                <div className="flex items-baseline justify-between px-1">
                  <h2 className="text-base font-bold">{d.title}</h2>
                  <span className="text-sm text-slate-500">
                    {d.lines.length} change{d.lines.length === 1 ? "" : "s"}
                  </span>
                </div>
                <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
                  {d.lines.map((l, i) => (
                    <li key={i} className={`flex gap-3 px-3 py-2.5 ${l.flag ? "bg-red-50" : ""}`}>
                      <span className="w-11 shrink-0 pt-0.5 text-sm text-slate-500">{time(l.at)}</span>
                      <div className="min-w-0 space-y-0.5">
                        <span className={`inline-block rounded-md px-2 py-0.5 text-xs font-semibold ${TAG[l.source] ?? TAG.platform}`}>{sourceName(l.source)}</span>
                        <p className={`break-words ${l.flag ? "font-semibold text-red-900" : ""}`}>{l.text}</p>
                        {l.reason && <p className="text-sm text-red-900">Reason: {l.reason}</p>}
                        <p className="text-sm text-slate-500">
                          {l.by}
                          {links && l.link && (
                            <>
                              {" · "}
                              <a href={l.link} className="font-medium text-(--brand)">
                                Open
                              </a>
                            </>
                          )}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}

          {shown.length > 0 && (
            <button type="button" onClick={downloadCsv} className="w-full rounded-xl border border-(--brand) bg-white py-3 font-semibold text-(--brand)">
              Download CSV
            </button>
          )}
        </>
      )}
    </div>
  );
}
