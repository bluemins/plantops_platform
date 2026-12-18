// Bluemins Connect 0.7: the Elite Certificates tab (owner, 2026-12-18: Elite only). The documents the owner ticked
// "Show on public website" in Document Store, read from Document Store's public list (the same one bluemins.life
// shows), so a renewal reaches the app by itself. Cached 10 minutes per plant. Only a short list of fields is passed
// on (they are public already); the file address is made absolute so the app opens the PDF from Document Store.
import { DropError } from "./api";
import { requireElite } from "./elite";
import { kit } from "../kit";
import type { AppSession } from "./session";

export type AppCertificate = {
  name: string;
  line: string | null;
  authority: string | null;
  certificate_no: string | null;
  issued_on: string | null;
  expires_on: string | null;
  status: "valid" | "renewal" | "current";
  file: { url: string; type: "pdf" | "image" } | null;
};

const TTL_MS = 10 * 60_000;
const cache = new Map<string, { at: number; list: AppCertificate[] }>();

const str = (v: unknown, max = 200) => (typeof v === "string" && v.length <= max ? v : null);
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const ymd = (v: unknown) => (typeof v === "string" && YMD.test(v) ? v : null);

/** Document Store's public answer → the app's list (anything unexpected is dropped). */
export function toCertificates(base: string, body: unknown): AppCertificate[] {
  const docs = (body as { documents?: unknown })?.documents;
  if (!Array.isArray(docs)) return [];
  return docs.slice(0, 30).flatMap((d): AppCertificate[] => {
    const name = str(d?.name, 120);
    const status = d?.status === "valid" || d?.status === "renewal" || d?.status === "current" ? d.status : null;
    if (!name || !status) return [];
    const path = str(d?.file?.url, 300);
    const file = status !== "renewal" && path && /^\/public\/[A-Za-z0-9_-]+\/files\/[A-Za-z0-9_-]+$/.test(path) ? { url: `${base}${path}`, type: d.file.type === "image" ? ("image" as const) : ("pdf" as const) } : null;
    return [{ name, line: str(d?.line), authority: str(d?.authority), certificate_no: str(d?.certificate_no, 80), issued_on: ymd(d?.issued_on), expires_on: ymd(d?.expires_on), status, file }];
  });
}

export async function certificates(s: AppSession, now = Date.now(), fetcher: typeof fetch = fetch): Promise<{ set_up: boolean; documents: AppCertificate[] }> {
  requireElite(s);
  const base = s.app.documentsUrl;
  if (!base) return { set_up: false, documents: [] };
  const hit = cache.get(s.app.tenantId);
  if (hit && now - hit.at < TTL_MS) return { set_up: true, documents: hit.list };
  const code = (await kit.branding(s.app.tenantId))?.code;
  if (!code) throw new DropError(503, "unavailable", "Please try again in a minute");
  let list: AppCertificate[];
  try {
    const res = await fetcher(`${base}/public/${encodeURIComponent(code)}/documents.json`, { signal: AbortSignal.timeout(4000), cache: "no-store" });
    if (res.status === 404) list = [];
    else if (!res.ok) throw new Error(`status ${res.status}`);
    else list = toCertificates(base, await res.json());
  } catch (err) {
    console.error("[order-capture] Connect certificates failed:", (err as Error).message);
    if (hit) return { set_up: true, documents: hit.list };
    throw new DropError(503, "unavailable", "Certificates can't be loaded right now. Please try again.");
  }
  cache.set(s.app.tenantId, { at: now, list });
  return { set_up: true, documents: list };
}

/** For tests. */
export const clearCertificateCache = () => cache.clear();
