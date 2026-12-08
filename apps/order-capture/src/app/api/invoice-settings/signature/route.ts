import { handleUpload, HttpError, json } from "@/server/http";
import { MAX_SIGNATURE_BYTES, readSignatureFile, uploadSignature } from "@/server/invoice";
import { currentUser, requireApiUser } from "@/server/session";

/** Owner: upload the signature printed on invoices (PNG / JPG / WebP as the raw body, ≤ 1 MB). The newest is used. */
export const POST = handleUpload(MAX_SIGNATURE_BYTES, async (_req, body) => {
  const user = await requireApiUser();
  return json(await uploadSignature(user, body), { status: 201 });
});

/** The signature picture, for the settings page (owner, PlantOps support). */
export async function GET() {
  const user = await currentUser();
  if (!user) return new Response("Please log in again", { status: 401 });
  try {
    const f = await readSignatureFile(user);
    if (!f) return new Response("No signature yet", { status: 404 });
    return new Response(new Uint8Array(f.data), {
      headers: {
        "content-type": f.contentType,
        "x-content-type-options": "nosniff",
        "cache-control": "private, no-store",
        "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
      },
    });
  } catch (err) {
    if (err instanceof HttpError) return new Response(err.message, { status: err.status });
    throw err;
  }
}
