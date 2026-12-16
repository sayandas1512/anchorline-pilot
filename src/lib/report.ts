// The evening email for Karthik, sent before every US open (and a final summary after the pilot's last close).
import { env } from "./config";
import { dailyCosts, decisionStats, overview } from "./data";
import { kvGet, kvSet, q } from "./db";
import type { TradeRow } from "./engine";
import { esc, sendMail } from "./mail";
import { describeRules } from "./rules";
import { allTrust, prior, score } from "./trust";
import { fmtNY, nyDate } from "./time";

const usd = (n: number) => `${n < 0 ? "-" : ""}$${Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const clip = (s: string, n: number) => (s.length <= n ? s : s.slice(0, s.lastIndexOf(" ", n)).replace(/[.,;:]$/, "") + "…");
const pct = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;

export async function buildReport(kind: "daily" | "final" | "on-request") {
  const since = (await kvGet<string>("lastReportAt")) ?? new Date(Date.now() - 26 * 3600_000).toISOString();
  const o = await overview();
  const bought = await q<TradeRow>(
    "select * from trades where entry_at > $1 and status <> 'cancelled' order by entry_at",
    [since],
  );
  const sold = await q<TradeRow>("select * from trades where status='closed' and exit_at > $1 order by exit_at", [since]);
  const openT = await q<TradeRow>("select * from trades where status in ('open','closing') order by entry_at");
  const stats = await decisionStats(since);
  const read = Number((await q<{ n: number }>("select count(*)::int as n from news_items where fetched_at > $1", [since]))[0]?.n ?? 0);
  const rejectedSample = await q<{ symbol: string; reason: string }>(
    "select symbol, reason from decisions where created_at > $1 and verdict='rejected' and reason not like 'screen:%' order by score desc nulls last limit 4",
    [since],
  );
  const ruleChanges = await q<{ version: number; summary: string; created_at: string }>(
    "select version, summary, created_at from rules_versions where created_at > $1 and version > 1 order by version",
    [since],
  );
  const mailsIn = await q<{ from_addr: string; subject: string; classification: string; action_taken: string }>(
    "select from_addr, subject, classification, action_taken from emails where direction='in' and received_at > $1 order by id",
    [since],
  );
  const trust = await allTrust();
  const newLessons = await q<{ text: string }>("select text from learning_events where created_at > $1 order by id", [since]);
  const costs = await dailyCosts();
  const costTotal = costs.reduce((s, c) => s + Number(c.usd), 0);
  const costLast = costs[0] ? Number(costs[0].usd) : 0;

  const n = (v: string) => stats.find((s) => s.verdict === v)?.n ?? 0;
  const quiet = bought.length === 0 && sold.length === 0;
  const date = nyDate();
  const title =
    kind === "final"
      ? `Anchorline pilot: FINAL summary · equity ${usd(o.equity)} (${pct(o.pnlPct)}) · ${o.completed} completed trades`
      : `Anchorline pilot: ${date} · equity ${usd(o.equity)} (${pct(o.pnlPct)}) · ${bought.length} bought, ${sold.length} sold`;

  const text: string[] = [];
  const html: string[] = [];
  const h = (s: string) => html.push(`<h3 style="margin:18px 0 6px;font-size:15px">${esc(s)}</h3>`);
  const p = (s: string, raw = false) => html.push(`<p style="margin:4px 0">${raw ? s : esc(s)}</p>`);

  const head = `Portfolio ${usd(o.equity)} (${pct(o.pnlPct)} since the $100,000 start; realised ${usd(o.realized)}). Cash ${o.cashPct.toFixed(0)}%. Completed trades ${o.completed} of ${o.target} needed; ${o.open} open. ${o.completed ? `Win rate ${o.winRate.toFixed(0)}%.` : "Win rate: n/a until the first trade closes."}`;
  text.push(head, "");
  p(head);

  h("Bought since the last report");
  text.push("BOUGHT");
  if (!bought.length) {
    p("Nothing.");
    text.push("Nothing.");
  }
  for (const t of bought) {
    const line = `${t.symbol}: ${Number(t.qty)} shares at $${Number(t.entry_price).toFixed(2)} (${fmtNY(t.entry_at!)}), sell by ${t.exit_by_date}. Why: ${t.reason} Source: ${t.source}. News: ${t.news_url}`;
    text.push(`- ${line}`);
    html.push(
      `<p style="margin:6px 0"><b>${esc(t.symbol)}</b>: ${Number(t.qty)} sh @ $${Number(t.entry_price).toFixed(2)}, sell by ${esc(t.exit_by_date)}<br>${esc(t.reason)}<br><span style="color:#666">${esc(t.source)} · <a href="${esc(t.news_url)}">${esc(t.headline ?? "news link")}</a></span></p>`,
    );
  }

  h("Sold since the last report");
  text.push("", "SOLD");
  if (!sold.length) {
    p("Nothing.");
    text.push("Nothing.");
  }
  for (const t of sold) {
    const line = `${t.symbol}: ${pct(Number(t.pnl_pct))} (${usd(Number(t.pnl))}). Exit: ${t.exit_reason}. Learned: ${t.lesson ?? ""}`;
    text.push(`- ${line}`);
    html.push(`<p style="margin:6px 0"><b>${esc(t.symbol)}</b>: ${pct(Number(t.pnl_pct))} (${usd(Number(t.pnl))}) · ${esc(t.exit_reason)}<br><span style="color:#666">${esc(t.lesson)}</span></p>`);
  }

  h("Open positions");
  text.push("", "OPEN");
  if (!openT.length) {
    p("None.");
    text.push("None.");
  }
  for (const t of openT) {
    const pos = o.positions.find((x) => x.symbol === t.symbol);
    const line = `${t.symbol}: ${pos ? pct(pos.plPct) : "n/a"}, ${pos ? pos.weightPct.toFixed(1) : "?"}% of portfolio, stop $${Number(t.stop_price).toFixed(2)}, sell by ${t.exit_by_date}`;
    text.push(`- ${line}`);
    p(line);
  }

  if (quiet) {
    const why = `No trades. The system read ${read} news items and filings; ${n("rejected")} candidates were rejected${n("watch") ? ` and ${n("watch")} were noted for when the market is open` : ""}. A trade without a good reason is worse than no trade.${rejectedSample.length ? " Closest calls: " + rejectedSample.map((r) => `${r.symbol}: ${clip(r.reason.replace(/^analyst:\s*/, ""), 160)}`).join(" | ") : ""}`;
    h("Quiet day: why");
    p(why);
    text.push("", "QUIET DAY", why);
  } else {
    const line = `Read ${read} news items and filings; ${n("traded")} traded, ${n("rejected")} rejected.`;
    p(line);
    text.push("", line);
  }

  // Learning: how far each news source is trusted, and what moved since the last report.
  h("Which sources the system trusts");
  text.push("", "SOURCE TRUST (learned from closed trades)");
  const fmtT = (key: string, sc: number, extra: string) => `${key}: ${sc.toFixed(2)}${extra}`;
  const learnedSources = trust.filter((t) => t.kind === "source" && t.trades > 0).sort((a, b) => b.score - a.score);
  const openSources = [...new Set(openT.map((t) => t.source).filter(Boolean))];
  const trustLines: string[] = [];
  if (learnedSources.length) {
    for (const t of learnedSources.slice(0, 8))
      trustLines.push(fmtT(t.key, t.score, ` (${t.trades} closed, ${t.wins} won / ${t.losses} lost, avg ${pct(t.avgRet)})`));
  } else {
    trustLines.push(
      "No trade has closed yet, so trust is still at the starting beliefs: SEC filings and company press releases 0.60, other outlets 0.50. Each closed trade moves its source up or down, and the score scales the analyst's confidence (0.6x for a distrusted source up to 1.4x for a trusted one).",
    );
  }
  for (const s of openSources.filter((s) => !learnedSources.some((t) => t.key === s))) {
    const [a, b] = prior("source", s);
    trustLines.push(fmtT(s, score(a, b), " (starting belief; first result comes when its open trade closes)"));
  }
  for (const l of trustLines) {
    p(l);
    text.push(`- ${l}`);
  }
  if (newLessons.length) {
    p("What changed since the last report:");
    text.push("Changed since the last report:");
    for (const l of newLessons.slice(0, 10)) {
      p(l.text);
      text.push(`  ${l.text}`);
    }
  }

  h("Changes to the pilot's conditions and emails");
  text.push("", "CONDITIONS AND EMAILS");
  const rc = ruleChanges.length ? ruleChanges.map((r) => `Version ${r.version}: ${r.summary}`).join(" · ") : "No changes since the last report.";
  p(rc);
  p(`Rules in force (v${o.rules.version}): ${describeRules(o.rules.rules)}.`);
  text.push(rc, `Rules in force (v${o.rules.version}): ${describeRules(o.rules.rules)}.`);
  for (const m of mailsIn) {
    const line = `Email from ${m.from_addr} "${m.subject}": ${m.classification}, ${m.action_taken}`;
    p(line);
    text.push(`- ${line}`);
  }

  const cost = `Running cost: AI (Gemini) $${costLast.toFixed(3)} on the latest day, $${costTotal.toFixed(3)} in total. Hosting, database, broker (paper) and data: $0.`;
  h("Cost");
  p(cost);
  text.push("", cost);

  const dash = env.appUrl ? `Dashboard: ${env.appUrl}/karthik` : "";
  if (dash) {
    p(`<a href="${esc(env.appUrl)}/karthik">Open the dashboard</a>`, true);
    text.push("", dash);
  }
  const foot = "Paper trading only (Alpaca paper account). Not investment advice. Sent automatically by the Anchorline pilot.";
  html.push(`<p style="color:#888;font-size:12px;margin-top:20px">${esc(foot)}</p>`);
  text.push("", foot);

  return {
    subject: title,
    text: text.join("\n"),
    html: `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:14px;color:#111;max-width:720px">${html.join("")}</div>`,
    cc: o.rules.rules.reportCc,
  };
}

export async function sendDailyReport(kind: "daily" | "final" | "on-request"): Promise<string> {
  const r = await buildReport(kind);
  const id = await sendMail({ to: env.reportTo, cc: r.cc, subject: r.subject, html: r.html, text: r.text, classification: `report:${kind}` });
  // An on-request report must not shift the window of the next evening report.
  if (kind !== "on-request") await kvSet("lastReportAt", new Date().toISOString());
  return `sent "${r.subject}" (${id})`;
}
