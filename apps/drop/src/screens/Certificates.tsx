import { BadgeCheck, FileText } from "lucide-react";
import { call, type Certificates } from "../api";
import { WavingDrop } from "../art";
import { longDay } from "../format";
import { useLoad } from "../load";
import { BrandHeader } from "../ui";
import { t } from "../text/en";
import { Status } from "./Status";

/** 0.7, Elite only: the licences and test reports the plant shows on its website (Document Store's public list). */
export function CertificatesScreen({ token, onEnded }: { token: string; onEnded: () => void }) {
  const { s, reload } = useLoad(() => call<Certificates>("/api/app/v1/certificates", { token }), onEnded);
  if (s.state !== "ready") return <Status s={s} retry={reload} />;
  return <CertificatesView data={s.data} />;
}

const TAG: Record<Certificates["documents"][number]["status"], string> = {
  valid: "bg-good-soft text-good",
  current: "bg-soft text-link",
  renewal: "bg-amber-100 text-amber-800",
};

export function CertificatesView({ data }: { data: Certificates }) {
  return (
    <>
      <BrandHeader className="h-[170px]" art={<WavingDrop className="absolute top-3 right-3 h-[92px] w-[82px]" />}>
        <div className="max-w-[230px] px-5 pt-4">
          <h1 className="font-display text-4xl leading-none font-extrabold">{t.certificates.title}</h1>
          <p className="mt-1.5 text-[15px] leading-snug opacity-90">{t.certificates.tagline}</p>
        </div>
      </BrandHeader>
      <div className="relative -mt-8 flex flex-col gap-3 px-4 pb-6">
        {data.documents.length === 0 && <p className="card card-lift p-5 text-center text-sm text-muted">{data.set_up ? t.certificates.none : t.certificates.notSetUp}</p>}
        {data.documents.map((d, i) => (
          <div key={`${d.name}${i}`} className={`card flex flex-col gap-1.5 p-4 ${i === 0 ? "card-lift" : ""}`}>
            <div className="flex items-start gap-3">
              <BadgeCheck className="mt-0.5 h-6 w-6 shrink-0 text-link" aria-hidden />
              <span className="flex flex-1 flex-col gap-0.5">
                <span className="font-display text-lg leading-tight font-bold">{d.name}</span>
                {d.line && <span className="text-sm text-muted">{d.line}</span>}
              </span>
              <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${TAG[d.status]}`}>{t.certificates[d.status]}</span>
            </div>
            <p className="pl-9 text-[13px] text-muted">
              {[d.authority, d.certificate_no && t.certificates.no(d.certificate_no), d.issued_on && t.certificates.issued(longDay(d.issued_on)), d.expires_on && t.certificates.until(longDay(d.expires_on))].filter(Boolean).join(" · ")}
            </p>
            {d.file && (
              <a href={d.file.url} target="_blank" rel="noopener" className="ml-9 inline-flex h-11 items-center gap-1.5 self-start rounded-full bg-soft px-4 font-bold text-link">
                <FileText className="h-4 w-4" aria-hidden /> {t.certificates.open}
              </a>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
