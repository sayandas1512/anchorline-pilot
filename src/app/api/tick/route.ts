// The heartbeat endpoint. cron-job.org, GitHub Actions and Vercel cron all call it; a DB lock stops overlaps.
import { authorized } from "@/lib/auth";
import { withLock } from "@/lib/db";
import { tick } from "@/lib/engine";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function handle(req: Request) {
  if (!authorized(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const u = new URL(req.url);
  const opts = {
    dry: u.searchParams.get("dry") === "1",
    forceScan: u.searchParams.get("scan") === "1",
    forceReport: u.searchParams.get("report") === "1",
    skipInbox: u.searchParams.get("inbox") === "0",
  };
  const r = await withLock(424242, () => tick(opts));
  if (!r.ran) return Response.json({ skipped: "another tick is running" });
  return Response.json(r.result);
}

export const GET = handle;
export const POST = handle;
