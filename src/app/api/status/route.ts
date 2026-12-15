// Public health check: which integrations are configured and when the system last ran. No secrets.
import { alpaca } from "@/lib/alpaca";
import { env } from "@/lib/config";
import { kvGet } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const [clock, acct, lastTick, lastReport] = await Promise.all([
    alpaca.clock().catch((e) => ({ error: String(e).slice(0, 120) })),
    alpaca
      .account()
      .then((a) => ({ equity: Number(a.equity), cash: Number(a.cash), multiplier: a.multiplier, shorting: a.shorting_enabled }))
      .catch((e) => ({ error: String(e).slice(0, 120) })),
    kvGet<string>("lastTickAt").catch(() => null),
    kvGet<string>("lastReportAt").catch(() => null),
  ]);
  return Response.json({
    paperOnly: true,
    configured: {
      alpaca: !!env.alpacaKey,
      gemini: !!env.geminiKey,
      database: !!env.databaseUrl,
      gmail: !!env.gmailUser && (!!env.gmailPass || !!env.gmailBridgeUrl),
      gmailVia: env.gmailBridgeUrl ? "apps-script-bridge" : env.gmailPass ? "smtp-imap" : null,
      cronSecret: !!env.cronSecret,
    },
    mailbox: env.inboxAddress || env.gmailUser || null,
    reads: env.inboxAddress.includes("+") ? `every email sent to ${env.inboxAddress}` : `emails from *${env.allowedSenderDomain}`,
    reportTo: env.reportTo,
    pilot: { start: env.pilotStart, end: env.pilotEnd, tradingEnabled: env.tradingEnabled },
    clock,
    account: acct,
    lastTick,
    lastReport,
  });
}
