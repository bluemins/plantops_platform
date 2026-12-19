import { CircleCheck, ChevronRight, MessageCircle, Phone, Plus, RotateCcw } from "lucide-react";
import { useState } from "react";
import { BUSINESS_TYPES, call, type BusinessType, type Home } from "../api";
import { EmptyJarArt, GiftDrop, ProductIcon, TruckArt, WavingDrop, kindOf } from "../art";
import { day, longDay, num, rupees, PRIVACY_URL, telLink, waLink } from "../format";
import { useLoad } from "../load";
import { BrandHeader, SectionTitle, outline, solid } from "../ui";
import { t } from "../text/en";
import { Status } from "./Status";

const BRAND_DOTS = ["bg-brand", "bg-amber-500", "bg-pink-400", "bg-teal-600"];

/** Home: the current order, due per brand, boxes bought, points, Call / WhatsApp. No rates, no bill amounts. */
export type EliteNav = { deliveries: () => void; payments: () => void; statement: () => void };
/** Elite's points left from before (null = none): the Points screen is reached from Home, not a tab */
export type Leftover = { balance: number; ends_on: string | null } | null;

/** 0.7: open the Order screen, filled with the last delivery's boxes (again) or empty */
export type GoOrder = (again: boolean) => void;

export function HomeScreen({ token, onEnded, goPoints, nav, leftover, goOrder, goProfile }: { token: string; onEnded: () => void; goPoints: () => void; nav: EliteNav; leftover: Leftover; goOrder?: GoOrder; goProfile?: () => void }) {
  const { s, reload } = useLoad(() => call<Home>("/api/app/v1/home", { token }), onEnded);
  if (s.state !== "ready") return <Status s={s} retry={reload} />;
  const askType = async (business_type: BusinessType) => {
    const r = await call("/api/app/v1/profile/type", { token, body: { business_type } });
    if (r.ok || r.status === 409) return reload();
    return t.home.askFail;
  };
  return <HomeView home={s.data} goPoints={goPoints} nav={nav} leftover={leftover} goOrder={goOrder} goProfile={goProfile} askType={askType} />;
}

/** Owner 2026-12-18: a Standard shop sees its type's scheme only once it has told us its type; asked here, one tap. */
function SchemeAsk({ askType }: { askType?: (k: BusinessType) => Promise<string | void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function pick(k: BusinessType) {
    if (!askType) return;
    setBusy(true);
    setError(undefined);
    const err = await askType(k);
    setBusy(false);
    if (err) setError(err);
  }
  return (
    <div className="card card-lift flex flex-col gap-2 border-2 border-good p-4">
      <p className="text-[13px] font-bold tracking-wide text-good uppercase">{t.home.askTitle}</p>
      <p className="text-sm">{t.home.askText}</p>
      <div className="flex flex-wrap gap-2">
        {BUSINESS_TYPES.map((k) => (
          <button key={k} type="button" disabled={busy} onClick={() => pick(k)} className="h-11 rounded-full border border-line bg-white px-4 text-sm font-bold text-ink disabled:opacity-50">
            {t.profile.kinds[k]}
          </button>
        ))}
      </div>
      {error && <p className="text-sm font-semibold text-red-700">{error}</p>}
    </div>
  );
}

export function HomeView({ home, goPoints, nav, leftover = null, hour = new Date().getHours(), goOrder, goProfile, askType }: { home: Home; goPoints: () => void; nav?: EliteNav; leftover?: Leftover; hour?: number; goOrder?: GoOrder; goProfile?: () => void; askType?: (k: BusinessType) => Promise<string | void> }) {
  const boxes = home.boxes ? Object.entries(home.boxes)[0] : null;
  const allZero = home.dues.every((d) => d.paise <= 0);
  const elite = home.tier === "elite" && home.elite ? home.elite : null;
  const canOrder = Boolean(goOrder) && !home.orders.some((o) => o.status === "received");
  return (
    <>
      <BrandHeader className="h-[210px]" art={<WavingDrop className="absolute top-3 right-3 h-[112px] w-[100px]" />}>
        <div className="max-w-[250px] px-5 pt-3">
          <p className="flex items-center gap-2 text-[15px] opacity-90">
            {t.home.greet(hour)}
            {elite && <span className="rounded-full bg-amber-300 px-2 py-0.5 text-xs font-bold text-[#3b2a03]">★ {t.home.elite}</span>}
          </p>
          <p className="mt-0.5 font-display text-[30px] leading-[1.1] font-bold">{t.home.hello(home.shop.name)}</p>
        </div>
      </BrandHeader>

      <div className="relative -mt-12 flex flex-col gap-4 px-4">
        {home.new_shop && (
          <div className="card card-lift flex flex-col gap-2 p-5">
            <p className="font-display text-xl font-bold">{t.home.newShopTitle}</p>
            <p className="text-sm text-muted">{t.home.newShopText}</p>
            {goProfile && (
              <button type="button" onClick={goProfile} className={`${outline} mt-1`}>
                {t.home.profileAsk}
              </button>
            )}
          </div>
        )}
        {/* first on Home, so it shows without scrolling (owner, 2026-12-19: shops saw the schemes but not how to order).
            One order on the way at a time (Sales refuses a second): the buttons show when none is waiting */}
        {canOrder && (
          <div className="card card-lift grid grid-cols-2 gap-3 p-4">
            <button type="button" onClick={() => goOrder!(true)} className={outline}>
              <RotateCcw className="h-5 w-5" aria-hidden /> {t.home.orderAgain}
            </button>
            <button type="button" onClick={() => goOrder!(false)} className={solid}>
              <Plus className="h-5 w-5" aria-hidden /> {t.home.newOrder}
            </button>
          </div>
        )}
        {home.scheme_ask && <SchemeAsk askType={askType} />}
        {(home.schemes ?? []).map((sc) => (
          <div key={sc.sku_id} className="card flex flex-col gap-1 border-2 border-good p-4">
            <p className="text-[13px] font-bold tracking-wide text-good uppercase">{t.home.schemeTitle}</p>
            <p className="font-display text-lg font-bold">{t.home.scheme(sc.product, sc.every, sc.free)}</p>
            <p className="text-[13px] text-muted">{t.home.schemeTill(day(sc.ends_on))}</p>
          </div>
        ))}
        {home.orders.length === 0 ? (
          <div className="card card-lift flex flex-col items-center gap-2 p-5 text-center">
            <EmptyJarArt />
            <p className="font-display text-xl font-bold">{t.home.order}</p>
            <p className="text-sm text-muted">{t.home.noOrder}</p>
          </div>
        ) : (
          home.orders.map((o, i) => (
            <div key={i} className="card card-lift flex flex-col gap-3 p-[18px]">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-bold">{t.home.order}</h2>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-soft px-3 py-1 text-[13px] font-bold text-link">
                  <span className="h-2 w-2 rounded-full bg-brand" />
                  {o.status === "delivered" ? t.home.pillDelivered : t.home.pillReceived}
                </span>
              </div>
              <TruckArt />
              <ul>
                {o.lines.map((l) => (
                  <li key={l.product} className="flex items-center gap-3 border-b border-well py-2.5 last:border-0">
                    <ProductIcon kind={kindOf(l.size, l.unit)} />
                    <span className="flex-1 text-[15px] font-semibold">{l.product}</span>
                    <span className="flex flex-col items-end gap-0.5">
                      <span className="font-display text-lg leading-tight font-bold">
                        {num(l.qty)} {l.unit}
                      </span>
                      {l.free > 0 && <span className="rounded-full bg-good-soft px-2 text-xs font-bold text-good">{t.home.free(l.free)}</span>}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-[13px] text-muted">
                {o.status === "delivered" ? t.home.delivered(o.time ?? "") : t.home.received(day(o.date))}
                {elite && o.status === "received" ? ` ${t.home.billedLater}` : ""}
              </p>
            </div>
          ))
        )}
      </div>

      {elite && nav ? (
        <EliteBlock e={elite} nav={nav} />
      ) : (
        <>
      <SectionTitle>{t.home.due}</SectionTitle>
      {allZero ? (
        <div className="card mx-4 flex items-center gap-2 p-4 font-display text-lg font-bold text-good">
          <CircleCheck className="h-5 w-5" aria-hidden /> {t.home.nothingDue}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 px-4">
          {home.dues.map((d, i) => (
            <div key={d.brand} className="card flex flex-col gap-1.5 p-4">
              <span className="flex items-center gap-2 text-sm font-semibold text-muted">
                <span className={`h-2.5 w-2.5 rounded-full ${BRAND_DOTS[i % BRAND_DOTS.length]}`} />
                {d.brand}
              </span>
              {d.paise > 0 ? (
                <span className="font-display text-[28px] leading-tight font-extrabold">{rupees(d.paise)}</span>
              ) : (
                <span className="flex items-center gap-1.5 font-display text-lg leading-normal font-bold text-good">
                  <CircleCheck className="h-5 w-5" aria-hidden /> {t.home.nothingDue}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
        </>
      )}

      {boxes && <Boxes b={boxes[1]} />}

      {elite && leftover && leftover.balance > 0 && (
        <button type="button" onClick={goPoints} className="mx-4 mt-4 flex w-[calc(100%-2rem)] items-center gap-3 rounded-3xl bg-soft px-4 py-3 text-left text-sm font-semibold">
          <GiftDrop />
          <span className="flex-1">{leftover.ends_on ? t.home.pointsLeft(num(leftover.balance), longDay(leftover.ends_on)) : t.home.pointsLeftNoDate(num(leftover.balance))}</span>
          <ChevronRight className="h-5 w-5" aria-hidden />
        </button>
      )}

      {home.points && (
        <button type="button" onClick={goPoints} className="mx-4 mt-4 flex w-[calc(100%-2rem)] items-center gap-3.5 rounded-3xl bg-soft px-4 py-3.5 text-left">
          <GiftDrop />
          <span className="flex flex-1 flex-col gap-0.5">
            <span className="text-[13px] font-semibold text-muted">{t.home.points}</span>
            <span className="font-display text-[28px] leading-none font-extrabold">{num(home.points.balance)}</span>
            {home.points.next && (
              <span className="text-sm">{home.points.next.missing > 0 ? t.home.toNext(num(home.points.next.missing), home.points.next.label) : t.home.canUse(home.points.next.label)}</span>
            )}
          </span>
          <ChevronRight className="h-[22px] w-[22px]" aria-hidden />
        </button>
      )}

      {home.support && (
        <div className="px-4 pt-5">
          <div className="grid grid-cols-2 gap-3">
            <a href={telLink(home.support.phone)} className={outline}>
              <Phone className="h-5 w-5" aria-hidden /> {t.home.call}
            </a>
            <a href={waLink(home.support.phone)} className={solid}>
              <MessageCircle className="h-5 w-5" aria-hidden /> {t.home.whatsapp}
            </a>
          </div>
          {home.support.hours && <p className="mt-2.5 text-center text-[13px] text-muted">{t.home.hours(home.support.hours)}</p>}
        </div>
      )}
      <div className="flex flex-wrap justify-center gap-x-6 pt-4 pb-6">
        {goProfile && (
          <button type="button" onClick={goProfile} className="inline-flex min-h-11 items-center text-[13px] font-bold text-link underline">
            {t.home.profileLink}
          </button>
        )}
        <a href={PRIVACY_URL} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center text-[13px] text-muted underline">
          {t.common.privacy}
        </a>
      </div>
    </>
  );
}

/** Elite: what they owe in all (the statement's closing) with the Statement link, the last delivery and payment. */
function EliteBlock({ e, nav }: { e: NonNullable<Home["elite"]>; nav: EliteNav }) {
  const tile = "card flex min-h-11 flex-col gap-1 p-3.5 text-left";
  return (
    <div className="flex flex-col gap-3 px-4 pt-5">
      <button type="button" onClick={nav.statement} className="card flex items-center justify-between gap-3 p-4 text-left">
        <span className="flex flex-col gap-0.5">
          <span className="text-sm font-semibold text-muted">{e.balance >= 0 ? t.home.youOwe : t.home.advance}</span>
          {e.balance > 0 ? (
            <span className="font-display text-[30px] leading-tight font-extrabold">{rupees(e.balance)}</span>
          ) : e.balance < 0 ? (
            <span className="font-display text-[30px] leading-tight font-extrabold text-good">{rupees(-e.balance)}</span>
          ) : (
            <span className="flex items-center gap-1.5 font-display text-lg font-bold text-good">
              <CircleCheck className="h-5 w-5" aria-hidden /> {t.home.nothingDue}
            </span>
          )}
        </span>
        <span className="inline-flex items-center gap-1 font-bold text-link">
          {t.home.statement} <ChevronRight className="h-4 w-4" aria-hidden />
        </span>
      </button>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={nav.deliveries} className={tile}>
          <span className="text-[13px] font-semibold text-muted">{t.home.lastDelivery}</span>
          <span className="line-clamp-2 text-[15px] font-bold">{e.last_delivery ? `${day(e.last_delivery.date)} · ${e.last_delivery.text}` : t.home.noneYet}</span>
          <span className="text-[13px] font-bold text-link">{t.home.allDeliveries} ›</span>
        </button>
        <button type="button" onClick={nav.payments} className={tile}>
          <span className="text-[13px] font-semibold text-muted">{t.home.lastPayment}</span>
          <span className="text-[15px] font-bold">{e.last_payment ? `${rupees(e.last_payment.amount)} · ${day(e.last_payment.date)}` : t.home.noneYet}</span>
          <span className="text-[13px] font-bold text-link">{t.home.allPayments} ›</span>
        </button>
      </div>
    </div>
  );
}

function Boxes({ b }: { b: NonNullable<Home["boxes"]>[string] }) {
  const most = Math.max(b.this_month.total, b.last_month.total, 1);
  const bar = (n: number, fill: string, label: string, bold = false) => (
    <div className="flex items-center gap-2.5">
      <span className="w-[86px] text-[13px] text-muted">{label}</span>
      <span className="h-3 flex-1 overflow-hidden rounded-full bg-well">
        <span className={`block h-3 rounded-full ${fill}`} style={{ width: `${(n / most) * 100}%` }} />
      </span>
      <span className={`w-10 text-right text-sm ${bold ? "font-bold" : "font-semibold"}`}>{num(n)}</span>
    </div>
  );
  return (
    <div className="card mx-4 mt-4 flex flex-col gap-3 p-[18px]">
      <h2 className="font-display text-xl font-bold">{t.home.boxes}</h2>
      <div className="flex items-baseline gap-2">
        <span className="font-display text-[44px] leading-none font-extrabold text-link">{num(b.this_month.total)}</span>
        <span className="text-[15px] text-muted">{t.home.thisMonth.toLowerCase()}</span>
      </div>
      {b.this_month.sizes.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {b.this_month.sizes.map((x) => (
            <span key={x.size} className="rounded-full bg-well px-2.5 py-1 text-[13px] font-semibold">
              {x.size} · {num(x.boxes)}
            </span>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-2">
        {bar(b.this_month.total, "bg-brand", t.home.thisMonth, true)}
        {bar(b.last_month.total, "bg-mid", t.home.lastMonth)}
      </div>
      <p className="border-t border-well pt-2.5 text-sm text-muted">
        {t.home.thisYear} <strong className="text-ink">{num(b.this_year.total)}</strong> · {t.home.lastYear(num(b.this_year.last_year_same_days))}
      </p>
    </div>
  );
}
