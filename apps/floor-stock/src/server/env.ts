// Settings come from environment variables only (CLAUDE.md). Read lazily, so tests can set them first.
function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name} (see .env.example)`);
  return value;
}

export const env = {
  get platformUrl() {
    return required("PLATFORM_URL");
  },
  /** This module's client secret; the platform stores only its hash (super_admin > Modules). */
  get clientSecret() {
    return required("MODULE_SECRET_FLOOR_STOCK");
  },
  /** Signs this module's own cookies. Never the platform's key. */
  get sessionSecret() {
    return required("STOCK_SESSION_SECRET");
  },
  get databaseUrl() {
    return required("STOCK_DATABASE_URL_APP");
  },
  get secureCookies() {
    return (process.env.MODULE_URL_FLOOR_STOCK ?? "").startsWith("https://");
  },
  /** shared secret the scheduler sends to POST /api/cron/daily; the endpoint is off without it */
  get cronSecret() {
    return process.env.CRON_SECRET ?? "";
  },
  /**
   * Machine log photos (src/server/storage.ts): a folder on this server (on Railway the volume, e.g. /data/stock), or
   * S3-compatible storage when STOCK_STORAGE_BUCKET is set (same STORAGE_ENDPOINT / REGION / keys as the other modules).
   */
  get storageDir() {
    return process.env.STOCK_STORAGE_DIR || new URL("../../.data/stock", `file://${process.cwd()}/`).pathname;
  },
  get storageBucket() {
    return process.env.STOCK_STORAGE_BUCKET ?? "";
  },
  get storageEndpoint() {
    return process.env.STORAGE_ENDPOINT ?? "https://s3.ap-south-1.amazonaws.com";
  },
  get storageRegion() {
    return process.env.STORAGE_REGION ?? "ap-south-1";
  },
  get storageAccessKey() {
    return process.env.STORAGE_ACCESS_KEY_ID ?? "";
  },
  get storageSecretKey() {
    return process.env.STORAGE_SECRET_ACCESS_KEY ?? "";
  },
};
