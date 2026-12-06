"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ErrorText } from "@plantops/ui";
import { api } from "@/lib/api";
import { fmtDayLong, weekdayMon0 } from "@/lib/days";
import { PAST_LETTER, PLAN_KINDS, PLAN_LABEL, PLAN_LETTER, PLAN_NOTE_MAX, type PastStatus, type PlanKind } from "@/lib/plan";
import type { MonthPlan, PlanCell, PlanPerson } from "@/server/plan";

const WD = ["M", "T", "W", "T", "F", "S", "S"];

const PLAN_TONE: Record<PlanKind, string> = {
  working: "border border-slate-300 bg-white text-slate-400",
  weekly_off: "bg-slate-200 text-slate-800",
  leave: "bg-orange-200 text-orange-950",
  holiday: "bg-violet-200 text-violet-950",
};
const PAST_TONE: Record<PastStatus, string> = {
  present: "bg-emerald-100 text-emerald-900",
  in: "bg-emerald-100 text-emerald-900",
  short: "border border-emerald-400 bg-emerald-50 text-emerald-900",
  absent: "bg-red-100 text-red-900",
  off: "bg-slate-200 text-slate-800",
  holiday: "bg-violet-200 text-violet-950",
  not_yet: "border border-dashed border-slate-400 text-slate-500",
  none: "bg-slate-50 text-slate-300",
};
const PAST_WORDS: Record<PastStatus, string> = {
  present: "present",
  in: "came in",
  short: "short day",
  absent: "absent",
  off: "day off (OFF mark)",
  holiday: "holiday",
  not_yet: "not marked yet",
  none: "not employed",
};

interface Picked {
  person: PlanPerson;
  date: string;
}

/** What one box shows: the plan for today and days ahead; what happened for days gone by (an absence on a planned day off shows the plan). */
function boxOf(cell: PlanCell, date: string, today: string): { letter: string; tone: string; words: string } {
  if (date >= today || !cell.past) {
    return { letter: PLAN_LETTER[cell.plan], tone: PLAN_TONE[cell.plan], words: PLAN_LABEL[cell.plan] + (cell.note ? `: ${cell.note}` : "") };
  }
  if (cell.past === "absent" && cell.plan !== "working") {
    return { letter: PLAN_LETTER[cell.plan], tone: PLAN_TONE[cell.plan], words: `${PLAN_LABEL[cell.plan]} as planned${cell.note ? `: ${cell.note}` : ""}` };
  }
  const ring = cell.flag === "unplanned_absence" ? " ring-2 ring-red-700 ring-inset" : cell.flag === "came_on_off" ? " ring-2 ring-blue-700 ring-inset" : "";
  const flagWords = cell.flag === "unplanned_absence" ? " (not planned)" : cell.flag === "came_on_off" ? ` (planned ${PLAN_LABEL[cell.plan].toLowerCase()})` : "";
  return { letter: PAST_LETTER[cell.past], tone: PAST_TONE[cell.past] + ring, words: PAST_WORDS[cell.past] + flagWords };
}

/** The Month plan grid: the whole month on a PC, one week at a time on a phone; tapping a box ahead opens the sheet. */
export function PlanGrid({ plan, prevLabel }: { plan: MonthPlan; prevLabel: string }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Picked | null>(null);
  const [copyMsg, setCopyMsg] = useState<string>();
  const [copyErr, setCopyErr] = useState<string>();
  const [busy, setBusy] = useState(false);

  // phone: Mon-Sun weeks of the month; opens on the week with today (or the first week)
  const weeks = useMemo(() => {
    const out: string[][] = [];
    for (const d of plan.dates) {
      if (out.length === 0 || weekdayMon0(d) === 0) out.push([]);
      out.at(-1)!.push(d);
    }
    return out;
  }, [plan.dates]);
  const [week, setWeek] = useState(() => Math.max(0, weeks.findIndex((w) => w.includes(plan.today))));

  const short = plan.dates.filter((d) => d >= plan.today && plan.minOnDuty != null && plan.onDuty[d] != null && plan.onDuty[d]! < plan.minOnDuty);

  async function copy() {
    if (!window.confirm(`Copy each person's weekly offs from ${prevLabel}? Days already planned as leave or holiday stay as they are.`)) return;
    setBusy(true);
    setCopyErr(undefined);
    setCopyMsg(undefined);
    const r = await api<{ days: number; people: number }>("/api/plan/copy", { body: { month: plan.month } });
    setBusy(false);
    if (!r.ok) return setCopyErr(r.error);
    setCopyMsg(r.data.days === 0 ? `Nothing to copy: no weekly offs in ${prevLabel}, or they are already set.` : `Copied ${r.data.days} weekly offs for ${r.data.people} people.`);
    router.refresh();
  }

  const box = (p: PlanPerson, d: string, size: string) => {
    const cell = p.cells[d]!;
    const b = boxOf(cell, d, plan.today);
    const label = `${p.name}, ${fmtDayLong(d)}: ${b.words}`;
    const cls = `${size} grid place-items-center rounded-md text-xs font-semibold ${b.tone} ${d === plan.today ? "outline-2 outline-offset-1 outline-(--brand)" : ""}`;
    return cell.editable ? (
      <button key={d} type="button" aria-label={label} title={label} onClick={() => setPicked({ person: p, date: d })} className={`${cls} cursor-pointer`}>
        {b.letter}
      </button>
    ) : (
      <div key={d} role="img" aria-label={label} title={label} className={cls}>
        {b.letter}
      </div>
    );
  };

  const dutyBox = (d: string, size: string) => {
    const n = plan.onDuty[d];
    const low = d >= plan.today && plan.minOnDuty != null && n != null && n < plan.minOnDuty;
    return (
      <div key={d} title={d < plan.today ? "Came in" : "Planned on duty"} className={`${size} grid place-items-center rounded-md text-xs font-bold ${low ? "bg-amber-200 text-amber-950" : d < plan.today ? "text-slate-600" : "text-emerald-800"}`}>
        {n == null ? "–" : n}
      </div>
    );
  };

  const head = (d: string, size: string) => (
    <div key={d} className={`${size} text-center leading-tight ${d === plan.today ? "rounded-md bg-(--brand) text-(--brand-contrast)" : weekdayMon0(d) === 6 ? "rounded-md bg-slate-100 text-slate-900" : "text-slate-600"}`}>
      <div className="text-xs font-bold">{Number(d.slice(8))}</div>
      <div className="text-[10px]">{WD[weekdayMon0(d)]}</div>
    </div>
  );

  return (
    <div className="space-y-3">
      {(plan.unplannedAbsences.length > 0 || plan.cameOnOff.length > 0 || short.length > 0) && (
        <div className="grid gap-2 sm:grid-cols-2">
          {plan.unplannedAbsences.length > 0 && (
            <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-950">
              <strong>Absent, not planned: {plan.unplannedAbsences.length}</strong>
              <br />
              {plan.unplannedAbsences.slice(0, 6).map((x) => `${x.name} ${Number(x.date.slice(8))}`).join(" · ")}
              {plan.unplannedAbsences.length > 6 ? ` · +${plan.unplannedAbsences.length - 6} more` : ""}
            </p>
          )}
          {plan.cameOnOff.length > 0 && (
            <p className="rounded-xl bg-blue-50 px-3 py-2 text-sm text-blue-950">
              <strong>Came on a planned day off: {plan.cameOnOff.length}</strong>
              <br />
              {plan.cameOnOff.slice(0, 6).map((x) => `${x.name} ${Number(x.date.slice(8))}`).join(" · ")}
              {plan.cameOnOff.length > 6 ? ` · +${plan.cameOnOff.length - 6} more` : ""}
            </p>
          )}
          {short.length > 0 && (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950">
              <strong>Fewer than {plan.minOnDuty} on duty:</strong> {short.map((d) => Number(d.slice(8))).join(", ")}
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-700">
        <Key tone={PLAN_TONE.working} letter="" text="Working" />
        <Key tone={PLAN_TONE.weekly_off} letter="W" text="Weekly off" />
        <Key tone={PLAN_TONE.leave} letter="L" text="Leave (told in advance)" />
        <Key tone={PLAN_TONE.holiday} letter="H" text="Holiday" />
        {/* a ticked person sees no days gone by, so no keys for them */}
        {!plan.shared && (
          <>
            <span className="text-slate-400">|</span>
            <Key tone={PAST_TONE.present} letter="P" text="Came" />
            <Key tone={PAST_TONE.short} letter="S" text="Short day" />
            <Key tone={PAST_TONE.absent} letter="A" text="Absent" />
            <Key tone={`${PAST_TONE.absent} ring-2 ring-red-700 ring-inset`} letter="A" text="Absent, not planned" />
            <Key tone={`${PAST_TONE.present} ring-2 ring-blue-700 ring-inset`} letter="P" text="Came on a day off" />
          </>
        )}
      </div>

      {plan.anyEditable && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={copy} disabled={busy} className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 disabled:opacity-50">
            Copy weekly offs from {prevLabel}
          </button>
          <span className="text-xs text-slate-600">Tap a box (today or later) to change it.</span>
        </div>
      )}
      {copyErr && <ErrorText>{copyErr}</ErrorText>}
      {copyMsg && <p className="text-sm font-semibold text-emerald-700">{copyMsg}</p>}

      {/* PC: the whole month, wider than the page column */}
      <section aria-label="Month plan" className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white p-3 lg:relative lg:left-1/2 lg:block lg:w-[min(80rem,calc(100vw-2rem))] lg:-translate-x-1/2">
        <div className="grid w-max gap-x-[3px] gap-y-1" style={{ gridTemplateColumns: `8rem repeat(${plan.dates.length}, 1.75rem) 3.5rem 2.75rem` }}>
          <div className="sticky left-0 bg-white text-xs font-semibold text-slate-500">Staff</div>
          {plan.dates.map((d) => head(d, "w-7"))}
          <div className="text-center text-[11px] font-semibold text-slate-500">Working</div>
          <div className="text-center text-[11px] font-semibold text-slate-500">Off</div>
          {plan.people.map((p) => (
            <Row key={p.userId}>
              <div className="sticky left-0 truncate bg-white pr-1 text-sm font-semibold" title={p.name}>
                {p.name}
              </div>
              {plan.dates.map((d) => box(p, d, "h-8 w-7"))}
              <div className="text-center text-sm font-bold">{p.working}</div>
              <div className="text-center text-sm text-slate-600">{p.off}</div>
            </Row>
          ))}
          <div className="sticky left-0 border-t border-slate-200 bg-white pt-1 text-xs font-semibold">On duty</div>
          {plan.dates.map((d) => (
            <div key={d} className="border-t border-slate-200 pt-1">
              {dutyBox(d, "h-7 w-7")}
            </div>
          ))}
          <div className="border-t border-slate-200" />
          <div className="border-t border-slate-200" />
        </div>
      </section>

      {/* Phone: one week at a time */}
      <section aria-label="Month plan, one week" className="space-y-2 rounded-2xl border border-slate-200 bg-white p-2 lg:hidden">
        <div className="flex items-center justify-between">
          <button type="button" aria-label="Previous week" disabled={week === 0} onClick={() => setWeek(week - 1)} className="grid h-11 w-11 place-items-center text-xl disabled:opacity-30">
            ‹
          </button>
          <strong className="text-base">
            {Number(weeks[week]![0]!.slice(8))}–{Number(weeks[week]!.at(-1)!.slice(8))} {fmtDayLong(weeks[week]![0]!).split(" ").at(-1)}
          </strong>
          <button type="button" aria-label="Next week" disabled={week === weeks.length - 1} onClick={() => setWeek(week + 1)} className="grid h-11 w-11 place-items-center text-xl disabled:opacity-30">
            ›
          </button>
        </div>
        <div className="grid gap-x-1 gap-y-1" style={{ gridTemplateColumns: `5.5rem repeat(7, minmax(0, 1fr))` }}>
          <div />
          {Array.from({ length: 7 }, (_, i) => {
            const d = weeks[week]!.find((x) => weekdayMon0(x) === i);
            return d ? head(d, "") : <div key={`e${i}`} />;
          })}
          {plan.people.map((p) => (
            <Row key={p.userId}>
              <div className="truncate text-sm font-semibold" title={p.name}>
                {p.name}
              </div>
              {Array.from({ length: 7 }, (_, i) => {
                const d = weeks[week]!.find((x) => weekdayMon0(x) === i);
                return d ? box(p, d, "h-10 w-full") : <div key={`e${i}`} />;
              })}
            </Row>
          ))}
          <div className="border-t border-slate-200 pt-1 text-xs font-semibold">On duty</div>
          {Array.from({ length: 7 }, (_, i) => {
            const d = weeks[week]!.find((x) => weekdayMon0(x) === i);
            return (
              <div key={`o${i}`} className="border-t border-slate-200 pt-1">
                {d ? dutyBox(d, "h-7 w-full") : null}
              </div>
            );
          })}
        </div>
      </section>

      {picked && <PlanSheet plan={plan} picked={picked} onClose={() => setPicked(null)} onSaved={() => { setPicked(null); router.refresh(); }} />}
    </div>
  );
}

/** A grid row's cells, placed straight into the parent grid. */
function Row({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

function Key({ tone, letter, text }: { tone: string; letter: string; text: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden="true" className={`grid h-5 w-5 place-items-center rounded text-[11px] font-semibold ${tone}`}>
        {letter}
      </span>
      {text}
    </span>
  );
}

/** The box sheet (mock-up "Phone"): Working / Weekly off / Leave / Holiday, an optional note, and the on-duty warning. */
function PlanSheet({ plan, picked, onClose, onSaved }: { plan: MonthPlan; picked: Picked; onClose: () => void; onSaved: () => void }) {
  const cell = picked.person.cells[picked.date]!;
  const [kind, setKind] = useState<PlanKind>(cell.plan);
  const [note, setNote] = useState(cell.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  // what "On duty" would become with this choice
  const was = plan.onDuty[picked.date];
  const after = was == null ? null : was - (cell.plan === "working" ? 1 : 0) + (kind === "working" ? 1 : 0);
  const low = plan.minOnDuty != null && after != null && after < plan.minOnDuty;

  async function save() {
    setBusy(true);
    setError(undefined);
    const r = await api("/api/plan", { body: { user_id: picked.person.userId, days: [picked.date], kind, note: kind === "working" ? null : note.trim() || null } });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onSaved();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="plan-sheet-title" onClick={onClose}>
      <div className="w-full max-w-md space-y-3 rounded-t-2xl bg-white p-4 pb-6 shadow-xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <h2 id="plan-sheet-title" className="text-lg font-bold">
          {picked.person.name} · {fmtDayLong(picked.date)}
        </h2>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Plan for this day">
          {PLAN_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
              className={`min-h-12 rounded-xl text-sm font-semibold ${PLAN_TONE[k]} ${kind === k ? "outline-2 outline-offset-1 outline-(--brand)" : ""}`}
            >
              {PLAN_LABEL[k]}
              {kind === k ? " ✓" : ""}
            </button>
          ))}
        </div>
        {kind !== "working" && (
          <label className="block space-y-1 text-sm text-slate-700">
            <span>Note (optional)</span>
            <input value={note} maxLength={PLAN_NOTE_MAX} onChange={(e) => setNote(e.target.value)} placeholder="e.g. told on 3 Dec: sister's wedding" className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-base" />
          </label>
        )}
        {low && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950">
            With this, {fmtDayLong(picked.date)} has <strong>{after} on duty</strong> (fewer than {plan.minOnDuty}).
          </p>
        )}
        {error && <ErrorText>{error}</ErrorText>}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="min-h-12 flex-1 rounded-xl border border-slate-300 bg-white font-semibold text-slate-800">
            Cancel
          </button>
          <button type="button" onClick={save} disabled={busy} className="min-h-12 flex-[2] rounded-xl bg-(--brand) font-semibold text-(--brand-contrast) disabled:opacity-50">
            Save
          </button>
        </div>
        <p className="text-xs text-slate-500">For planning only: this doesn&apos;t change attendance or salary.</p>
      </div>
    </div>
  );
}
