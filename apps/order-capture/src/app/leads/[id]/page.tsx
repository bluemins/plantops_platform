import { notFound } from "next/navigation";
import { Card } from "@plantops/ui";
import { STAGE_TEXT, STAGES, STATUS_TEXT } from "@/lib/leads";
import { can } from "@/server/access";
import { HttpError } from "@/server/http";
import { kit } from "@/server/kit";
import { leadPage } from "@/server/leads";
import { requirePageUser } from "@/server/session";
import { Header } from "../../header";
import { LeadActions } from "./actions";

type Params = Promise<{ id: string }>;
const spaced = (p: string) => `${p.slice(0, 5)} ${p.slice(5)}`;
const BADGE = { waiting: "bg-orange-100 text-orange-900", order: "bg-green-100 text-green-800", not_interested: "bg-slate-200 text-slate-700", came_back: "bg-green-100 text-green-800" } as const;

/** One WhatsApp lead (mock-up screen 2): what they asked, why it waits, Make order, notes, Not interested, history. */
export default async function LeadPage({ params }: { params: Params }) {
  const { id } = await params;
  const user = await requirePageUser(`/leads/${id}`);
  const plant = await kit.branding(user.tenantId);
  if (!can(user, "leads_view")) {
    return (
      <div className="space-y-5">
        <Header user={user} plant={plant} />
        <Card>You don&apos;t have access to WhatsApp leads. Ask the plant owner.</Card>
      </div>
    );
  }
  const page = await leadPage(user, id).catch((e) => {
    if (e instanceof HttpError && e.status === 404) notFound();
    throw e;
  });
  const c = page.card;
  const who = c.who;
  const chat = c.reason === "unfinished";
  const canEnter = can(user, "enter") && !user.isSupport;
  const canWork = can(user, "leads_work") && !user.isSupport;
  const waiting = c.state.status === "waiting";

  return (
    <div className="space-y-4 pb-24">
      <Header user={user} plant={plant} />
      <a href={chat ? "/leads?f=unfinished" : "/leads"} className="inline-flex min-h-11 items-center text-sm font-semibold text-(--brand)">
        ‹ Leads
      </a>
      <div className="flex items-baseline justify-between gap-2">
        <h1 className="min-w-0 truncate text-2xl font-bold">{who}</h1>
        <span className={`shrink-0 rounded-md px-2 py-0.5 text-sm font-semibold ${BADGE[c.state.status]}`}>
          {c.state.status === "order" ? `${chat ? "Came back:" : "Became"} ${c.state.order!.ref}` : c.state.status === "came_back" ? `Came back: ${c.state.lead!.ref}` : chat && c.state.status === "waiting" ? "Unfinished chat" : STATUS_TEXT[c.state.status]}
        </span>
      </div>
      <p className="text-sm text-slate-600">
        {c.ref} · WhatsApp, {chat ? `stopped ${c.when} · no reply for 30 min` : c.when}
        {c.wa_name && " · WhatsApp name"}
      </p>

      <Card>
        <dl className="space-y-3">
          <div>
            <dt className="text-xs text-slate-500">Phone</dt>
            <dd className="font-mono text-lg font-semibold">{spaced(c.phone)}</dd>
          </div>
          {c.profile_name && (
            <div>
              <dt className="text-xs text-slate-500">WhatsApp name</dt>
              <dd>{c.profile_name}</dd>
            </div>
          )}
          {(c.name || c.address) && (
            <div>
              <dt className="text-xs text-slate-500">Name and address they typed</dt>
              <dd>{[c.name, c.address].filter(Boolean).join(" · ")}</dd>
            </div>
          )}
          {c.customer && (
            <div>
              <dt className="text-xs text-slate-500">Sales customer with this phone</dt>
              <dd>
                {c.customer.name}, {c.customer.place}
                {!c.customer.active && " (switched off)"}
              </dd>
            </div>
          )}
          <div>
            <dt className="text-xs text-slate-500">{chat ? "In the basket when they stopped" : "Asked for"}</dt>
            <dd className="text-lg font-semibold">{c.lines.length ? c.boxes : "Nothing picked yet"}</dd>
          </div>
        </dl>
        {!user.isSupport && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <a href={`tel:+91${c.phone}`} className="flex min-h-12 items-center justify-center rounded-xl border border-slate-300 bg-white font-semibold text-(--brand)">
              📞 Call
            </a>
            <a href={`https://wa.me/91${c.phone}`} target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center justify-center rounded-xl border border-slate-300 bg-white font-semibold text-(--brand)">
              WhatsApp
            </a>
          </div>
        )}
      </Card>

      {chat && c.stage && (
        <section aria-label="How far they got" className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
          <p className="font-semibold">How far they got</p>
          <ol className="space-y-2">
            {STAGES.map((k, i) => {
              const at = STAGES.indexOf(c.stage!);
              const done = i < at;
              const stop = i === at;
              return (
                <li key={k} className="flex items-center gap-3">
                  <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${stop ? "bg-orange-500 text-white" : done ? "bg-(--brand) text-(--brand-contrast)" : "bg-slate-200 text-slate-500"}`} aria-hidden="true">
                    {stop ? "!" : done ? "✓" : ""}
                  </span>
                  <span className={stop ? "font-semibold text-orange-900" : done ? "text-slate-900" : "text-slate-400"}>
                    {STAGE_TEXT[k]}
                    {stop && " ← stopped here"}
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="text-sm text-slate-600">If this phone orders or sends a WhatsApp lead within 7 days, this chat shows &ldquo;Came back&rdquo; and leaves the list by itself.</p>
        </section>
      )}

      {!chat && (
      <section aria-label="Why" className={`space-y-2 rounded-2xl border p-4 ${c.reason === "switched_off" ? "border-orange-300 bg-orange-50" : "border-slate-200 bg-white"}`}>
        <p className="font-semibold">Why it didn&apos;t become an order by itself</p>
        <p className="text-slate-700">
          {c.reason === "switched_off" && c.customer
            ? `This phone is the customer ${c.customer.name} (${c.customer.place}), ${page.switched_off ?? "switched off in Sales"}.`
            : c.reason_text + "."}
        </p>
        {c.reason === "switched_off" && c.customer && !c.customer.active && waiting && user.isOwner && !user.isSupport && (
          <a href={`/new?lead=${c.id}`} className="flex min-h-12 items-center justify-center rounded-xl border border-orange-400 bg-white px-3 font-semibold text-orange-900">
            Switch customer on and make order
          </a>
        )}
      </section>
      )}

      {waiting && canEnter && (
        <a href={`/new?lead=${c.id}`} className="flex min-h-14 items-center justify-center rounded-xl bg-(--brand) text-lg font-semibold text-(--brand-contrast)">
          Make order
        </a>
      )}
      {c.state.status === "order" && (
        <a href={`/o/${c.state.order!.id}`} className="flex min-h-12 items-center justify-center rounded-xl border border-(--brand) bg-white font-semibold text-(--brand)">
          Open {c.state.order!.ref}
        </a>
      )}
      {c.state.status === "came_back" && (
        <a href={`/leads/${c.state.lead!.id}`} className="flex min-h-12 items-center justify-center rounded-xl border border-(--brand) bg-white font-semibold text-(--brand)">
          Open {c.state.lead!.ref}
        </a>
      )}

      {canWork && <LeadActions id={c.id} status={c.state.status} />}

      <Card>
        <h2 className="mb-2 font-semibold">History</h2>
        <ul className="divide-y divide-slate-100">
          {page.history.map((h, i) => (
            <li key={i} className="flex gap-3 py-2 text-sm">
              <span className="w-24 shrink-0 whitespace-nowrap text-slate-500">{h.at}</span>
              <span className="min-w-0">{h.text}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
