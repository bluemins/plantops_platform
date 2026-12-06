// Where Machine log photos live: the shared storage in packages/module-kit/src/storage.ts, in Floor Stock's OWN folder
// (STOCK_STORAGE_DIR, on Railway the volume) or bucket (STOCK_STORAGE_BUCKET), never another module's.
import { eq, sql } from "drizzle-orm";
import { fileStorageFrom, type FileStorage } from "@plantops/module-kit/storage";
import { schema, type StockTx } from "./db";
import { env } from "./env";
import { kit } from "./kit";

/** The storage this server is set up for. */
export function fileStorage(): FileStorage {
  return fileStorageFrom({
    dir: env.storageDir,
    bucket: env.storageBucket,
    endpoint: env.storageEndpoint,
    region: env.storageRegion,
    accessKey: env.storageAccessKey,
    secretKey: env.storageSecretKey,
    bucketVar: "STOCK_STORAGE_BUCKET",
  });
}

/** Photos only, ≤ 10 MB before shrinking (they are shrunk on the phone), up to 3 per entry (owner, 2026-12-06). */
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const MAX_PHOTOS = 3;

/** The plan's Floor Stock storage limit in bytes (super_admin sets MB on the plan screen; blank = unlimited). */
export async function storageLimitBytes(tenantId: string) {
  const mb = (await kit.plan(tenantId))?.limits.modules.floor_stock?.storage_mb;
  return mb ? mb * 1024 * 1024 : null;
}

/** Everything the plant has stored in Floor Stock. The caller holds `lockStorage`. */
export async function storageUsedBytes(tx: StockTx, tenantId: string): Promise<number> {
  const f = schema.machineLogFiles;
  const [row] = await tx.select({ n: sql<number>`coalesce(sum(${f.sizeBytes}), 0)::bigint` }).from(f).where(eq(f.tenantId, tenantId));
  return Number(row?.n ?? 0);
}

/** One upload per plant at a time while the limit is checked. */
export const lockStorage = (tx: StockTx, tenantId: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtext('floor_stock.storage'), hashtext(${tenantId}))`);
