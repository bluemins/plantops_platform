import { useState } from "react";
import { ChevronLeft, CircleCheck } from "lucide-react";
import { BUSINESS_TYPES, call, type BusinessType, type Profile } from "../api";
import { useLoad } from "../load";
import { BrandHeader, solid } from "../ui";
import { t } from "../text/en";
import { Status } from "./Status";

/**
 * 0.9: the shop's own profile (owner 2026-12-18: onboarding simplified; a new number is in after the WhatsApp code and
 * fills this when it likes). Every save is kept; staff see it on the customer page.
 */
export function ProfileScreen({ token, onEnded, back }: { token: string; onEnded: () => void; back: () => void }) {
  const { s, reload } = useLoad(() => call<Profile>("/api/app/v1/profile", { token }), onEnded);
  if (s.state !== "ready") return <Status s={s} retry={reload} />;
  return (
    <ProfileView
      profile={s.data}
      back={back}
      save={async (body) => {
        const r = await call<{ ok: true }>("/api/app/v1/profile", { token, body });
        if (r.ok) return undefined;
        if (r.status === 401) return void onEnded();
        return r.code === "offline" ? t.common.offlineText : r.message || t.common.error;
      }}
    />
  );
}

export type ProfileBody = { business_type: BusinessType; shop_name: string; contact_name: string; place: string; landmark?: string };

export function ProfileView({ profile, back, save }: { profile: Profile; back: () => void; save: (b: ProfileBody) => Promise<string | undefined> }) {
  const [kind, setKind] = useState<BusinessType | null>(profile.business_type);
  const [shop, setShop] = useState(profile.shop_name);
  const [name, setName] = useState(profile.contact_name);
  const [place, setPlace] = useState(profile.place);
  const [landmark, setLandmark] = useState(profile.landmark);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const ok = kind && shop.trim().length >= 2 && name.trim().length >= 2 && place.trim().length >= 2;

  const submit = async () => {
    if (!ok) return setError(t.profile.missing);
    setBusy(true);
    setError(null);
    const err = await save({ business_type: kind, shop_name: shop.trim(), contact_name: name.trim(), place: place.trim(), ...(landmark.trim().length >= 2 ? { landmark: landmark.trim() } : {}) });
    setBusy(false);
    if (err) return setError(err);
    setDone(true);
  };

  const field = "h-12 rounded-xl border border-line bg-white px-3 text-base";
  const label = (text: string, value: string, set: (v: string) => void, max: number) => (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold">{text}</span>
      <input value={value} maxLength={max} onChange={(e) => set(e.target.value)} className={field} />
    </label>
  );

  if (done)
    return (
      <div className="flex flex-col gap-3 px-4 pt-6 pb-6">
        <div className="card flex flex-col items-center gap-2 p-5 text-center">
          <CircleCheck className="h-14 w-14 text-good" aria-hidden />
          <p className="font-display text-2xl font-bold">{t.profile.saved}</p>
        </div>
        <button type="button" className={solid} onClick={back}>
          {t.order.home}
        </button>
      </div>
    );

  return (
    <>
      <BrandHeader className="h-[150px]">
        <div className="px-5 pt-3">
          <button type="button" onClick={back} className="inline-flex h-11 items-center gap-1 font-bold">
            <ChevronLeft className="h-5 w-5" aria-hidden /> {t.profile.later}
          </button>
          <h1 className="font-display text-3xl leading-none font-extrabold">{t.profile.title}</h1>
          <p className="mt-1.5 text-[15px] opacity-90">{t.profile.tagline}</p>
        </div>
      </BrandHeader>
      <div className="relative -mt-6 flex flex-col gap-3 px-4 pb-6">
        <div className="card flex flex-col gap-2 p-4">
          <p className="text-sm font-semibold">{t.profile.kind}</p>
          <div className="flex flex-wrap gap-2">
            {BUSINESS_TYPES.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                disabled={profile.type_locked && kind !== k}
                onClick={() => !profile.type_locked && setKind(k)}
                className={`h-11 rounded-full px-4 text-sm font-bold ${kind === k ? "bg-brand text-on-brand" : "border border-line bg-white text-ink"} disabled:opacity-40`}
              >
                {t.profile.kinds[k]}
              </button>
            ))}
          </div>
          {profile.type_locked && <p className="text-[13px] text-muted">{t.profile.kindFixed}</p>}
        </div>
        <div className="card flex flex-col gap-3 p-4">
          {label(t.profile.shopName, shop, setShop, 60)}
          {label(t.profile.yourName, name, setName, 60)}
          {label(t.profile.place, place, setPlace, 60)}
          {label(t.profile.landmark, landmark, setLandmark, 120)}
        </div>
        {error && (
          <p role="alert" className="text-center text-sm font-semibold text-red-700">
            {error}
          </p>
        )}
        <button type="button" className={solid} disabled={busy} onClick={submit}>
          {t.profile.save}
        </button>
      </div>
    </>
  );
}
