// PUBLIC, no login: the documents a plant's owner ticked for its website (docs/PUBLIC_DOCUMENTS_PHASE_PLAN.md).
// Outside the login proxy (src/proxy.ts). One 404 for every refusal; a browser may read it only from the websites in
// PUBLIC_SITE_ORIGINS; cached 5 minutes; at most 120 requests a minute per address.
import { env } from "@/server/env";
import { clientIp, HttpError, rateLimit } from "@/server/http";
import { corsHeaders, publicDocuments } from "@/server/public";

type Ctx = { params: Promise<{ code: string }> };

export async function GET(req: Request, ctx: Ctx) {
  const cors = corsHeaders(req.headers.get("origin"), env.publicSiteOrigins);
  try {
    rateLimit(`public:${clientIp(req)}`, 120, 60_000, "Too many requests. Please try again in a minute.");
    const answer = await publicDocuments((await ctx.params).code);
    return Response.json(answer, { headers: { ...cors, "cache-control": "public, max-age=300", "x-content-type-options": "nosniff" } });
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (!(err instanceof HttpError)) console.error(err);
    return Response.json({ error: err instanceof HttpError ? err.message : "Something went wrong" }, { status, headers: { ...cors, "cache-control": "no-store" } });
  }
}

export function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("origin"), env.publicSiteOrigins) });
}
