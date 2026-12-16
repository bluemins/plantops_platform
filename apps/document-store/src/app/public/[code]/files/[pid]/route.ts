// PUBLIC, no login: the latest file of one ticked document (never older versions, never an expired one).
// ?download=1 saves it instead of showing it. Each open is counted for the owner (no address or device kept).
import { env } from "@/server/env";
import { clientIp, HttpError, rateLimit } from "@/server/http";
import { corsHeaders, publicFile } from "@/server/public";

type Ctx = { params: Promise<{ code: string; pid: string }> };

export async function GET(req: Request, ctx: Ctx) {
  const cors = corsHeaders(req.headers.get("origin"), env.publicSiteOrigins);
  try {
    rateLimit(`public:${clientIp(req)}`, 120, 60_000, "Too many requests. Please try again in a minute.");
    const { code, pid } = await ctx.params;
    const file = await publicFile(code, pid);
    const download = new URL(req.url).searchParams.get("download") ? "attachment" : "inline";
    const ascii = file.fileName.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "'");
    return new Response(new Uint8Array(file.data), {
      headers: {
        ...cors,
        "content-type": file.contentType,
        "content-length": String(file.data.length),
        "content-disposition": `${download}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
        "x-content-type-options": "nosniff",
        ...(file.contentType.startsWith("image/") ? { "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'" } : {}),
        "cache-control": "public, max-age=300",
      },
    });
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (!(err instanceof HttpError)) console.error(err);
    return new Response(err instanceof HttpError ? err.message : "Something went wrong", { status, headers: { ...cors, "cache-control": "no-store", "content-type": "text/plain; charset=utf-8" } });
  }
}

export function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("origin"), env.publicSiteOrigins) });
}
