import { env } from "./config";

/** Scheduler calls must carry the shared secret (Vercel cron sends it as a Bearer header automatically). */
export function authorized(req: Request): boolean {
  if (!env.cronSecret) return false;
  const h = req.headers.get("authorization") ?? "";
  const url = new URL(req.url);
  return h === `Bearer ${env.cronSecret}` || url.searchParams.get("key") === env.cronSecret;
}
