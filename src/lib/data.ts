// Read models shared by the dashboard pages and the email report.
import { alpaca } from "./alpaca";
import { env, PILOT_CAPITAL, TARGET_COMPLETED_TRADES } from "./config";
import { kvGet, q } from "./db";
import type { TradeRow } from "./engine";
import { currentRules, rulesHistory } from "./rules";
import { allTrust } from "./trust";

export async function overview() {
  const [acct, positions, rulesV] = await Promise.all([
    alpaca.account().catch(() => null),
    alpaca.positions().catch(() => []),
    currentRules(),
  ]);
  const equity = acct ? Number(acct.equity) : PILOT_CAPITAL;
  const cash = acct ? Number(acct.cash) : PILOT_CAPITAL;
  const counts = await q<{ status: string; n: number }>("select status, count(*)::int as n from trades group by status");
  const by = Object.fromEntries(counts.map((c) => [c.status, c.n]));
  const closed = await q<{ pnl: string; pnl_pct: string }>("select pnl, pnl_pct from trades where status='closed'");
  const wins = closed.filter((c) => Number(c.pnl) > 0).length;
  const realized = closed.reduce((s, c) => s + Number(c.pnl), 0);
  const lastTick = await kvGet<string>("lastTickAt");
  return {
    equity,
    cash,
    cashPct: (cash / equity) * 100,
    lastEquity: acct ? Number(acct.last_equity) : equity,
    pnl: equity - PILOT_CAPITAL,
    pnlPct: ((equity - PILOT_CAPITAL) / PILOT_CAPITAL) * 100,
    positions: positions.map((p) => ({
      symbol: p.symbol,
      qty: Number(p.qty),
      value: Number(p.market_value),
      weightPct: (Number(p.market_value) / equity) * 100,
      plPct: Number(p.unrealized_plpc) * 100,
      pl: Number(p.unrealized_pl),
      price: Number(p.current_price),
      entry: Number(p.avg_entry_price),
    })),
    completed: by.closed ?? 0,
    open: (by.open ?? 0) + (by.closing ?? 0) + (by.pending ?? 0),
    target: TARGET_COMPLETED_TRADES,
    wins,
    winRate: closed.length ? (wins / closed.length) * 100 : 0,
    realized,
    rules: rulesV,
    lastTick,
    multiplier: acct?.multiplier ?? "?",
    shorting: acct?.shorting_enabled,
    pilotStart: env.pilotStart,
    pilotEnd: env.pilotEnd,
  };
}

export async function trades(limit = 200) {
  return q<TradeRow>("select * from trades where status <> 'cancelled' order by created_at desc limit $1", [limit]);
}

export async function equityCurve() {
  return q<{ ts: string; equity: string }>(
    `select date_trunc('hour', ts) + (extract(minute from ts)::int / 15) * interval '15 min' as ts, avg(equity) as equity
     from equity_snapshots group by 1 order by 1`,
  );
}

export async function dailyCosts() {
  return q<{ day: string; usd: string; calls: number; tokens: number }>(
    `select to_char((ts at time zone 'America/New_York')::date, 'YYYY-MM-DD') as day, sum(usd) as usd, count(*)::int as calls,
            sum(input_tokens + output_tokens)::int as tokens
     from llm_costs group by 1 order by 1 desc`,
  );
}

export async function decisionStats(sinceIso: string) {
  return q<{ verdict: string; n: number }>(
    "select verdict, count(*)::int as n from decisions where created_at > $1 group by verdict",
    [sinceIso],
  );
}

export async function recentDecisions(limit = 60) {
  return q<{ id: number; symbol: string; verdict: string; reason: string; score: string | null; created_at: string; headline: string; url: string; source: string }>(
    `select d.id, d.symbol, d.verdict, d.reason, d.score, d.created_at, n.headline, n.url, n.source
     from decisions d join news_items n on n.id = d.news_id
     where d.reason not like 'screen:%'
     order by d.created_at desc limit $1`,
    [limit],
  );
}

export async function learningEvents(limit = 40) {
  return q<{ text: string; created_at: string; kind: string }>("select text, created_at, kind from learning_events order by id desc limit $1", [limit]);
}

export async function emailLog(limit = 40) {
  return q<{ id: number; direction: string; from_addr: string; to_addr: string; subject: string; classification: string; action_taken: string; received_at: string; authenticated: boolean }>(
    "select id, direction, from_addr, to_addr, subject, classification, action_taken, received_at, authenticated from emails order by id desc limit $1",
    [limit],
  );
}

export async function families() {
  return q<{ id: string; name: string; contact: string; units: string }>("select * from families order by id");
}

export { allTrust, rulesHistory };
