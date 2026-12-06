// Machine log card on the Floor Stock home (owner, 2026-12-06; mock-up https://claude.ai/artifact/1GtrfAKGhHaaFtwjMiuUxk):
// each item's last change, amber when due, "+ Log a change". Owner, store keepers and support only (never Stock viewers).
import { Card } from "@plantops/ui";
import { fmtDate } from "@plantops/module-kit/format";
import { LinkButton } from "@/lib/ui";
import type { MachineStatus } from "@/server/machines";

const daysAgo = (n: number) => (n === 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`);

export function dueText(s: MachineStatus) {
  if (!s.remind_days) return "no reminder";
  if (!s.last) return `every ${s.remind_days} days`;
  if (!s.due) {
    const left = s.remind_days - (s.days_since ?? 0);
    return `due in ${left} day${left === 1 ? "" : "s"}`;
  }
  return s.overdue_days === 0 ? "Due today" : `Due ${daysAgo(s.overdue_days)}`;
}

export function MachineCard({ items, canLog, isOwner }: { items: MachineStatus[]; canLog: boolean; isOwner: boolean }) {
  if (!items.length) {
    if (!isOwner) return null;
    return (
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold">Machine log</p>
          <p className="text-sm text-slate-600">Keep the dates of filter changes and inkjet make-up solution.</p>
        </div>
        <LinkButton href="/machines/setup" variant="secondary">
          Set up
        </LinkButton>
      </Card>
    );
  }
  return (
    <Card className="p-0">
      <div className="flex items-baseline justify-between px-5 pt-4 pb-2">
        <h2 className="text-lg font-bold">Machine log</h2>
        <span className="text-sm text-slate-500">Last changed</span>
      </div>
      <ul>
        {items.map((s) => (
          <li key={s.id} className="border-t border-slate-100">
            <a href={`/machines/${s.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50">
              <span className="min-w-0">
                <span className="block font-semibold">{s.name}</span>
                <span className="block text-sm text-slate-500">{s.last ? `${fmtDate(s.last.done_on)} · ${daysAgo(s.days_since ?? 0)}` : "Not logged yet"}</span>
              </span>
              {s.due ? (
                <span className="shrink-0 rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold whitespace-nowrap text-amber-900">{dueText(s)}</span>
              ) : (
                <span className="shrink-0 text-sm whitespace-nowrap text-slate-500">{dueText(s)}</span>
              )}
            </a>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2 border-t border-slate-100 px-5 py-4">
        {canLog && <LinkButton href="/machines/log">+ Log a change</LinkButton>}
        {isOwner && (
          <LinkButton href="/machines/setup" variant="secondary">
            ⚙ List
          </LinkButton>
        )}
      </div>
    </Card>
  );
}
