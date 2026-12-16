"use client";

import { useState, type FormEvent } from "react";
import { Button, Card, ErrorText, TextField } from "@plantops/ui";
import { api } from "@/lib/api";
import { localizedDateTime } from "@/lib/i18n";
import type { PublicBox as Box } from "@/server/public";
import type { PublicKind } from "@/server/schema";
import { useTranslation } from "../../language-provider";

const KINDS: [PublicKind, "kindLicence" | "kindReport" | "kindCertificate"][] = [
  ["licence", "kindLicence"],
  ["report", "kindReport"],
  ["certificate", "kindCertificate"],
];

/**
 * The owner's Public website box on a document's page (docs/PUBLIC_DOCUMENTS_PHASE_PLAN.md): tick it for the plant's
 * website, the name and one line customers see, how often it was opened. Support sees it read-only.
 */
export function PublicBox({ id, box, defaultName, readOnly, archived, expired, pageUrl }: { id: string; box: Box; defaultName: string; readOnly: boolean; archived: boolean; expired: boolean; pageUrl: string }) {
  const { t, locale } = useTranslation();
  const l = box.listing;
  const [shown, setShown] = useState(l?.shown ?? false);
  const [name, setName] = useState(l?.public_name ?? defaultName.slice(0, 80));
  const [line, setLine] = useState(l?.public_line ?? "");
  const [kind, setKind] = useState<PublicKind>(l?.kind ?? box.suggested_kind);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [copied, setCopied] = useState(false);
  const changed = shown !== (l?.shown ?? false) || (shown && (name !== l?.public_name || (line || null) !== (l?.public_line ?? null) || kind !== l?.kind));

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    const r = await api(`/api/documents/${id}/public`, { body: { shown, public_name: name, public_line: line || null, kind } });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    window.location.reload();
  }

  async function copy() {
    await navigator.clipboard?.writeText(pageUrl).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Card className="space-y-3">
      <p className="text-lg font-semibold">🌐 {t("publicWebsite")}</p>
      <form onSubmit={save} className="space-y-3">
        <label className={`flex gap-3 rounded-xl border-2 p-3 ${shown ? "border-(--brand) bg-(--brand-soft)" : "border-slate-200"}`}>
          <input type="checkbox" checked={shown} disabled={readOnly || (archived && !shown)} onChange={(e) => setShown(e.target.checked)} className="mt-1 h-5 w-5 accent-(--brand)" />
          <span>
            <b>{t("publicShow")}</b>
            <br />
            <span className="text-sm text-slate-600">{t("publicShowHint")}</span>
          </span>
        </label>
        {archived && <p className="text-sm text-slate-500">{t("publicArchivedNote")}</p>}
        {shown && expired && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{t("publicExpiredNote")}</p>}
        {shown && (
          <>
            <TextField label={t("publicName")} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} disabled={readOnly} required />
            <label className="block text-sm font-semibold">
              {t("publicLine")} <span className="font-normal text-slate-500">({t("publicLineHint")})</span>
              <textarea value={line} maxLength={160} rows={2} onChange={(e) => setLine(e.target.value)} disabled={readOnly} className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-4 py-2 font-normal" />
            </label>
            <fieldset className="space-y-1">
              <legend className="text-sm font-semibold">{t("publicKind")}</legend>
              <div className="flex flex-wrap gap-2">
                {KINDS.map(([k, label]) => (
                  <label key={k} className={`cursor-pointer rounded-full border px-4 py-2 text-sm font-semibold ${kind === k ? "border-(--brand) bg-(--brand) text-(--brand-contrast)" : "border-slate-300 bg-white"}`}>
                    <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} disabled={readOnly} className="sr-only" />
                    {t(label)}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="grid gap-2 text-sm sm:grid-cols-2">
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="text-slate-500">{t("publicShownLabel")}</div>
                <b>{t("publicShownFields")}</b>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="text-slate-500">{t("publicHiddenLabel")}</div>
                <b>{t("publicHiddenFields")}</b>
              </div>
            </div>
          </>
        )}
        <ErrorText>{error}</ErrorText>
        <div className="flex flex-wrap items-center gap-2">
          {!readOnly && (
            <Button type="submit" disabled={busy || !changed}>
              {busy ? t("saving") : t("save")}
            </Button>
          )}
          {l?.shown && pageUrl && (
            <>
              <Button type="button" variant="secondary" onClick={copy}>
                {copied ? t("publicCopied") : t("publicCopy")}
              </Button>
              <a href={pageUrl} target="_blank" rel="noopener" className="font-semibold text-(--brand) underline">
                {t("publicOpen")} ↗
              </a>
            </>
          )}
        </div>
      </form>
      <p className="border-t border-slate-100 pt-3 text-sm text-slate-500">
        {l?.shown ? (
          <>
            <b className="text-slate-800">{t("publicOpened", { count: box.views_this_month })}</b>
            {l.shown_since && <> · {t("publicSince", { time: localizedDateTime(locale, l.shown_since.at), name: l.shown_since.by_name })}</>}
          </>
        ) : (
          t("publicOff")
        )}
      </p>
    </Card>
  );
}
