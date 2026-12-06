import { redirect } from "next/navigation";
import { Card } from "@plantops/ui";
import { fmtDate, fmtDateTime } from "@plantops/module-kit/format";
import { LinkButton } from "@/lib/ui";
import { uuidParam } from "@/server/http";
import { kit } from "@/server/kit";
import { machineHistory } from "@/server/machines";
import { requirePageUser } from "@/server/session";
import { Header } from "../../header";
import { dueText } from "../../machine-card";
import { BackLink } from "../../parts";
import { AddPhoto, CancelEntry } from "./entry-actions";

/** One item's changes, newest first (owner, store keepers, support). */
export default async function MachinePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; photo?: string }> }) {
  const { id } = await params;
  const user = await requirePageUser(`/machines/${id}`);
  if (!user.canCount && !user.isSupport) redirect("/");
  const [plant, h, sp] = await Promise.all([kit.branding(user.tenantId), machineHistory(user, uuidParam(id)), searchParams]);
  const s = h.item;
  return (
    <div className="space-y-5">
      <Header user={user} plant={plant} />
      <BackLink />
      <div>
        <h1 className="text-2xl font-bold">{s.name}</h1>
        <p className="text-slate-600">
          {s.remind_days ? `Change every ${s.remind_days} days` : "No reminder"}
          {h.usual_gap !== null && ` · usual gap ${h.usual_gap} days`}
          {s.status === "off" && " · switched off"}
        </p>
      </div>
      {sp.saved && <p className="rounded-xl bg-green-50 px-4 py-3 text-green-900">✓ Saved.</p>}
      {sp.photo && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-red-800">{sp.photo.slice(0, 200)}</p>}
      {s.due && s.last && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 font-semibold text-amber-900">
          {dueText(s)} (last changed {fmtDate(s.last.done_on)})
        </p>
      )}
      {user.canCount && !user.isSupport && s.status === "active" && <LinkButton href={`/machines/log?item=${s.id}`}>+ Log a change</LinkButton>}

      <Card className="p-0">
        {h.entries.length === 0 ? (
          <p className="px-5 py-4 text-slate-500">No changes logged yet.</p>
        ) : (
          <ul>
            {h.entries.map((e, k) => (
              <li key={e.id} className={`space-y-2 px-5 py-4 ${k ? "border-t border-slate-100" : ""}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className={`font-semibold ${e.cancelled ? "text-slate-400 line-through" : ""}`}>{fmtDate(e.done_on)}</span>
                  {e.cancelled ? (
                    <span className="text-sm font-semibold text-red-700">Cancelled</span>
                  ) : (
                    e.gap_days !== null && <span className="text-sm text-slate-500">{e.gap_days} days after the last</span>
                  )}
                </div>
                {e.note && <p className={e.cancelled ? "text-slate-400" : "text-slate-700"}>{e.note}</p>}
                <p className="text-sm text-slate-500">
                  {e.by} · entered {fmtDateTime(e.entered_at)}
                </p>
                {e.cancelled && (
                  <p className="text-sm text-slate-500">
                    Cancelled by {e.cancelled.by}, {fmtDateTime(e.cancelled.at)}: “{e.cancelled.reason}”
                  </p>
                )}
                {e.photos.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {e.photos.map((p, i) => (
                      <a key={p.id} href={`/machine-photos/${p.id}`} target="_blank" rel="noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element -- served by this module, login checked */}
                        <img src={`/machine-photos/${p.id}`} alt={`Photo ${i + 1} of ${fmtDate(e.done_on)}`} className="h-20 w-20 rounded-lg object-cover" />
                      </a>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {e.can_add_photo && <AddPhoto entryId={e.id} left={3 - e.photos.length} />}
                  {user.isOwner && !user.isSupport && !e.cancelled && <CancelEntry entryId={e.id} />}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
