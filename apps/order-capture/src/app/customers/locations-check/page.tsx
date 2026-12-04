import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { mapsLink } from "@/lib/customer-page";
import { CHECK_PAIR_M, CHECK_ROUGH_M, FAR_KM, type Pin } from "@/lib/shop-map";
import { can } from "@/server/access";
import { kit } from "@/server/kit";
import { requirePageUser } from "@/server/session";
import { locationsToCheck } from "@/server/shop-map";
import { Header } from "../../header";
import { BackLink } from "../../parts";
import { ClearPin } from "./clear-pin";

const SHORT = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const saved = (p: Pin) => `Saved by ${p.by}, ${SHORT.format(new Date(p.at))}${p.accuracy !== null ? ` · ±${p.accuracy} m` : ""}`;

function Card({ title, tone, note, children }: { title: string; tone: "red" | "amber"; note: string; children: ReactNode }) {
  return (
    <li className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
      <h3 className="font-semibold break-words">{title}</h3>
      <p className={`rounded-md border-l-4 px-3 py-2 text-sm ${tone === "red" ? "border-red-600 bg-red-50 text-red-950" : "border-amber-500 bg-amber-50 text-amber-950"}`}>{note}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </li>
  );
}

const OpenPin = ({ p, label = "Open on map" }: { p: Pin; label?: string }) => (
  <a href={mapsLink(p.lat, p.lng)} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-(--brand)">
    {label}
  </a>
);

/**
 * Locations to check (docs/SHOP_MAP_PHASE_PLAN.md SM1, mock-up C): pins far from the plant's other shops, two different
 * shops on one spot, rough pins, and places spelled two ways. Worked out when the page opens; never stored. The fix is
 * to save again from inside the shop, or clear the wrong pin (owner and Order desk).
 */
export default async function LocationsCheckPage() {
  const user = await requirePageUser("/customers/locations-check");
  if (!can(user, "locations_check")) redirect("/");
  const [plant, c] = await Promise.all([kit.branding(user.tenantId), locationsToCheck(user)]);
  const n = c.far.length + c.pairs.length + c.rough.length;
  return (
    <div className="space-y-4 pb-8">
      <Header user={user} plant={plant} />
      <BackLink href="/map">← Shop map</BackLink>
      <h1 className="text-2xl font-bold">Locations to check</h1>
      <p className="text-sm text-slate-600">
        {n === 0 ? `All ${c.pinned} pins look right.` : `${n} pin${n === 1 ? "" : "s"} look${n === 1 ? "s" : ""} wrong.`} Fix one by saving it again from inside the shop
        (the customer&apos;s 📍 Location), or clear the wrong pin.
      </p>
      {c.far.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">Far from your other shops (over {FAR_KM} km)</h2>
          <ul className="space-y-2">
            {c.far.map(({ pin, km }) => (
              <Card key={pin.customerId} title={pin.name} tone="red" note={`${km.toLocaleString("en-IN")} km from your other shops. ${saved(pin)}.`}>
                <OpenPin p={pin} />
                <a href={`/shops/${pin.customerId}`} className="inline-flex min-h-11 items-center px-1 text-sm font-semibold text-(--brand)">📍 Location ›</a>
                {c.canClear && <ClearPin customerId={pin.customerId} name={pin.name} />}
              </Card>
            ))}
          </ul>
        </section>
      )}
      {c.pairs.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">Two shops on one spot (within {CHECK_PAIR_M} m)</h2>
          <ul className="space-y-2">
            {c.pairs.map(({ a, b, metres }) => (
              <Card key={`${a.customerId}-${b.customerId}`} title={`${a.name} · ${b.name}`} tone="amber" note={`${metres} m apart. ${a.name}: ${saved(a)}. ${b.name}: ${saved(b)}.`}>
                <OpenPin p={a} />
                {c.canClear && <ClearPin customerId={a.customerId} name={a.name} />}
                {c.canClear && <ClearPin customerId={b.customerId} name={b.name} />}
              </Card>
            ))}
          </ul>
        </section>
      )}
      {c.rough.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">Rough pins (GPS worse than ±{CHECK_ROUGH_M} m)</h2>
          <ul className="space-y-2">
            {c.rough.map((p) => (
              <Card key={p.customerId} title={p.name} tone="amber" note={`${saved(p)}. Save it again from inside the shop with a better signal.`}>
                <OpenPin p={p} />
                <a href={`/shops/${p.customerId}`} className="inline-flex min-h-11 items-center px-1 text-sm font-semibold text-(--brand)">📍 Location ›</a>
              </Card>
            ))}
          </ul>
        </section>
      )}
      {c.spellings.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">Places written more than one way</h2>
          <p className="text-sm text-slate-600">
            The map and By place count these as one place.{" "}
            {can(user, "places_merge") ? (
              <a href="/customers/places" className="font-semibold text-(--brand)">Merge them on Places ›</a>
            ) : (
              "To make them the same, edit the customers' place."
            )}
          </p>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {c.spellings.map((g) => (
              <li key={g.names.map((x) => x.place).join("|")} className="px-3 py-2 text-sm">
                {g.names.map((x, i) => (
                  <span key={x.place}>
                    {i > 0 && " · "}
                    <a href={`/customers?q=${encodeURIComponent(x.place)}`} className="font-semibold text-(--brand)">{x.place}</a> <span className="text-slate-500">({x.count})</span>
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
