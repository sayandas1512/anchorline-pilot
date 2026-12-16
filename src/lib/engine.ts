// One "tick" of the autonomous system. Called every few minutes by the schedulers; decides what to do from the clock.
import { alpaca, enforceAccountSafety, Order, Position } from "./alpaca";
import { analyse, AnalystInput } from "./analyst";
import { env, Rules, TARGET_COMPLETED_TRADES } from "./config";
import { claimOnce, finishOnce, kvGet, kvSet, logRun, one, q, releaseOnce } from "./db";
import { processInbox } from "./inbox";
import { collectNews, fetchFilingText, NewsItem } from "./news";
import { sendDailyReport } from "./report";
import { Book, Candidate, gate, pacedBar, sizeOrder } from "./risk";
import { currentRules } from "./rules";
import { addTradingDays, hm, nyDate, nyParts } from "./time";
import { getTrust, learn } from "./trust";

export interface TickOptions {
  dry?: boolean;          // no orders, no emails, no decisions stored
  forceScan?: boolean;    // scan even outside the normal window (still no orders if the market is closed)
  forceReport?: boolean;  // send the daily report now
  skipInbox?: boolean;
}

export interface TradeRow {
  id: number;
  news_id: string;
  symbol: string;
  event_type: string;
  source: string;
  reason: string;
  risk: string;
  confidence: string;
  score: string;
  qty: string;
  status: string;
  entry_order_id: string | null;
  entry_client_id: string | null;
  entry_price: string | null;
  entry_at: string | null;
  entry_date: string | null;
  stop_price: string | null;
  target_price: string | null;
  exit_by_date: string | null;
  exit_order_id: string | null;
  exit_client_id: string | null;
  exit_price: string | null;
  exit_at: string | null;
  exit_reason: string | null;
  pnl: string | null;
  pnl_pct: string | null;
  lesson: string | null;
  stop_order_id: string | null;
  news_url: string | null;
  headline: string | null;
  rules_version: number | null;
  created_at: string;
}

/** Trading days around the pilot, cached for the day. */
export async function tradingDays(): Promise<string[]> {
  const key = `calendar:${nyDate()}`;
  const cached = await kvGet<string[]>(key);
  if (cached) return cached;
  const cal = await alpaca.calendar("2026-12-01", "2027-01-31");
  const days = cal.map((c) => c.date);
  await kvSet(key, days);
  return days;
}

export async function tick(opts: TickOptions = {}) {
  const log: string[] = [];
  const say = (s: string) => log.push(s);
  const now = new Date();
  const ny = nyParts(now);
  const today = ny.date;
  const days = await tradingDays();
  const isTradingDay = days.includes(today);
  const inPilot = today >= env.pilotStart && today <= env.pilotEnd;
  say(`NY ${today} ${String(ny.hour).padStart(2, "0")}:${String(ny.minute).padStart(2, "0")} · trading day: ${isTradingDay} · in pilot: ${inPilot}`);

  // 1. Inbox: Karthik's emails can arrive at any time.
  if (!opts.skipInbox && !opts.dry) {
    try {
      say(`inbox: ${await processInbox()}`);
    } catch (e) {
      say(`inbox error: ${String(e).slice(0, 200)}`);
    }
  }

  // 2. Account safety once a day (cash-only, no shorting).
  if (!opts.dry && (await claimOnce(today, "safety"))) {
    try {
      const s = await enforceAccountSafety();
      await finishOnce(today, "safety", "ok", s);
      say(`account safety: ${s}`);
    } catch (e) {
      await releaseOnce(today, "safety");
      say(`account safety error: ${String(e).slice(0, 200)}`);
    }
  }

  // 3. Reconcile with the broker, then snapshot equity.
  if (!opts.dry) {
    try {
      say(`reconcile: ${await reconcile(days)}`);
    } catch (e) {
      say(`reconcile error: ${String(e).slice(0, 200)}`);
    }
    await snapshotEquity().catch((e) => say(`snapshot error: ${String(e).slice(0, 120)}`));
  }

  const clock = await alpaca.clock();
  const rulesV = await currentRules();
  const rules = rulesV.rules;

  // 4. Exits (market open only).
  if (clock.is_open && !opts.dry) {
    try {
      say(`exits: ${await manageExits(days, today, ny.minutes, rules)}`);
    } catch (e) {
      say(`exits error: ${String(e).slice(0, 200)}`);
    }
  }

  // 5. News scan and entries.
  const lastScan = (await kvGet<string>("lastScanAt")) ?? "1970-01-01T00:00:00Z";
  const minutesSinceScan = (now.getTime() - new Date(lastScan).getTime()) / 60000;
  const entryWindow =
    clock.is_open &&
    inPilot &&
    ny.minutes >= hm(9, 35) &&
    ny.minutes < (today === env.pilotEnd ? hm(14, 0) : hm(15, 20));
  if ((entryWindow && minutesSinceScan >= 7) || opts.forceScan) {
    try {
      if (!opts.dry) await kvSet("lastScanAt", now.toISOString());
      say(`scan: ${await scanAndTrade({ days, today, canTrade: entryWindow && !opts.dry && env.tradingEnabled, dry: !!opts.dry })}`);
    } catch (e) {
      say(`scan error: ${String(e).slice(0, 300)}`);
    }
  }

  // 6. Daily report before the open (08:15-09:29 New York = about 18:45-19:59 IST), and a final summary after the last close.
  const reportWindow = isTradingDay && today >= env.pilotStart && today <= env.pilotEnd && ny.minutes >= hm(8, 15) && ny.minutes < hm(9, 30);
  if (opts.forceReport || reportWindow) {
    const phase = opts.forceReport ? `report-forced-${now.toISOString()}` : "report";
    if (opts.dry) {
      say("report: (dry run) not sent");
    } else if (await claimOnce(today, phase)) {
      try {
        const r = await sendDailyReport("daily");
        await finishOnce(today, phase, "ok", r);
        say(`report: ${r}`);
      } catch (e) {
        await releaseOnce(today, phase);
        say(`report error: ${String(e).slice(0, 200)}`);
      }
    }
  }
  if (!opts.dry && today === env.pilotEnd && ny.minutes >= hm(16, 10) && (await claimOnce(today, "final"))) {
    try {
      const r = await sendDailyReport("final");
      await finishOnce(today, "final", "ok", r);
      say(`final report: ${r}`);
    } catch (e) {
      await releaseOnce(today, "final");
      say(`final report error: ${String(e).slice(0, 200)}`);
    }
  }

  if (!opts.dry) await logRun("tick", "ok", log.join("\n"));
  await kvSet("lastTickAt", now.toISOString()).catch(() => {});
  return { at: now.toISOString(), log };
}

// ------------------------------------------------------------------------------------------------
// Reconcile: the broker is the truth for money, the DB for reasons.

function avgFill(orders: Order[]): { qty: number; price: number; at: string | null } {
  let qty = 0;
  let notional = 0;
  let at: string | null = null;
  for (const o of orders) {
    const fq = Number(o.filled_qty || 0);
    if (!fq || !o.filled_avg_price) continue;
    qty += fq;
    notional += fq * Number(o.filled_avg_price);
    if (!at || (o.filled_at && o.filled_at > at)) at = o.filled_at;
  }
  return { qty, price: qty ? notional / qty : 0, at };
}

async function closeTrade(t: TradeRow, exitPrice: number, exitAt: string, reason: string): Promise<string> {
  const entry = Number(t.entry_price);
  const qty = Number(t.qty);
  const pnl = (exitPrice - entry) * qty;
  const pnlPct = entry ? ((exitPrice - entry) / entry) * 100 : 0;
  const lesson = await learn(t.id, t.source, t.event_type, pnlPct);
  await q(
    `update trades set status='closed', exit_price=$2, exit_at=$3, exit_reason=coalesce(exit_reason,$4), pnl=$5, pnl_pct=$6, lesson=$7 where id=$1`,
    [t.id, exitPrice, exitAt, reason, pnl, pnlPct, lesson],
  );
  return `${t.symbol} closed ${pnlPct >= 0 ? "+" : ""}${pnlPct.toFixed(2)}%`;
}

async function reconcile(days: string[]): Promise<string> {
  const out: string[] = [];
  const trades = await q<TradeRow>("select * from trades where status in ('pending','open','closing') order by id");
  if (!trades.length) return "nothing open";
  const positions = await alpaca.positions();
  const posBy = new Map(positions.map((p) => [p.symbol, p]));
  const rules = (await currentRules()).rules;

  for (const t of trades) {
    if (t.status === "pending" && t.entry_client_id) {
      const o = await alpaca.orderByClientId(t.entry_client_id).catch(() => null);
      if (!o) continue;
      const filled = Number(o.filled_qty || 0);
      const ageMin = (Date.now() - new Date(o.created_at).getTime()) / 60000;
      if (o.status === "filled" || (filled > 0 && ["canceled", "expired"].includes(o.status))) {
        const entryPrice = Number(o.filled_avg_price);
        const entryDate = nyDate(new Date(o.filled_at ?? Date.now()));
        let exitBy = addTradingDays(days, entryDate, rules.maxHoldDays - 1);
        if (exitBy > env.pilotEnd) exitBy = env.pilotEnd;
        const stop = +(entryPrice * (1 - rules.stopLossPct / 100)).toFixed(2);
        const target = +(entryPrice * (1 + rules.takeProfitPct / 100)).toFixed(2);
        let stopId: string | null = null;
        try {
          const so = await alpaca.submit({
            symbol: t.symbol,
            qty: String(filled),
            side: "sell",
            type: "stop",
            stop_price: stop.toFixed(2),
            time_in_force: "gtc",
            client_order_id: `anc-${t.id}-stop`,
          });
          stopId = so.id;
        } catch (e) {
          out.push(`${t.symbol} stop order failed: ${String(e).slice(0, 100)}`);
        }
        await q(
          `update trades set status='open', qty=$2, entry_price=$3, entry_at=$4, entry_date=$5, exit_by_date=$6, stop_price=$7, target_price=$8, stop_order_id=$9 where id=$1`,
          [t.id, filled, entryPrice, o.filled_at, entryDate, exitBy, stop, target, stopId],
        );
        out.push(`${t.symbol} bought ${filled} @ ${entryPrice.toFixed(2)}, sell by ${exitBy}`);
      } else if (["canceled", "expired", "rejected"].includes(o.status)) {
        await q("update trades set status='cancelled', exit_reason=$2 where id=$1", [t.id, `entry order ${o.status}`]);
        out.push(`${t.symbol} entry ${o.status}`);
      } else if (ageMin > 10) {
        // Unfilled limit order: the price ran away. Cancel instead of chasing.
        await alpaca.cancel(o.id).catch(() => {});
        out.push(`${t.symbol} entry cancelled after ${ageMin.toFixed(0)} min unfilled`);
      }
      continue;
    }

    if (t.status === "open" || t.status === "closing") {
      const pos = posBy.get(t.symbol);
      if (pos && Number(pos.qty) > 0) {
        // Still held. If an exit order was placed and is dead, mark back to open so exits retry.
        if (t.status === "closing" && t.exit_client_id) {
          const o = await alpaca.orderByClientId(t.exit_client_id).catch(() => null);
          if (o && ["canceled", "expired", "rejected"].includes(o.status)) {
            await q("update trades set status='open', exit_client_id=null, exit_order_id=null where id=$1", [t.id]);
            out.push(`${t.symbol} exit ${o.status}, will retry`);
          }
        }
        continue;
      }
      // Position is gone: find the sells (our exit, the stop, or a trim) after entry and close the trade.
      const sells = (await alpaca.orders({ status: "closed", symbols: t.symbol, after: t.entry_at ?? t.created_at, direction: "asc", limit: "50", nested: "true" }))
        .flatMap((o) => [o, ...(o.legs ?? [])])
        .filter((o) => o.side === "sell" && Number(o.filled_qty) > 0);
      const f = avgFill(sells);
      if (!f.qty) {
        out.push(`${t.symbol} position missing but no sell fill found yet`);
        continue;
      }
      const reason =
        t.exit_reason ?? (sells.some((s) => s.client_order_id === `anc-${t.id}-stop`) ? `stop-loss hit at -${rules.stopLossPct}%` : "sold");
      out.push(await closeTrade(t, f.price, f.at ?? new Date().toISOString(), reason));
    }
  }
  return out.join("; ") || "in sync";
}

async function snapshotEquity() {
  const last = await one<{ ts: string }>("select ts from equity_snapshots order by ts desc limit 1");
  if (last && Date.now() - new Date(last.ts).getTime() < 4 * 60000) return;
  const a = await alpaca.account();
  await q("insert into equity_snapshots (equity, cash, positions_value) values ($1,$2,$3)", [
    Number(a.equity),
    Number(a.cash),
    Number(a.long_market_value),
  ]);
}

// ------------------------------------------------------------------------------------------------
// Exits

async function sellTrade(t: TradeRow, pos: Position, reason: string) {
  if (t.stop_order_id) await alpaca.cancel(t.stop_order_id).catch(() => {});
  // Give the cancel a moment so the shares are free to sell.
  await new Promise((r) => setTimeout(r, 600));
  const cid = `anc-${t.id}-x${Date.now().toString(36)}`;
  const o = await alpaca.submit({
    symbol: t.symbol,
    qty: String(Math.abs(Number(pos.qty))),
    side: "sell",
    type: "market",
    time_in_force: "day",
    client_order_id: cid,
  });
  await q("update trades set status='closing', exit_order_id=$2, exit_client_id=$3, exit_reason=$4 where id=$1", [t.id, o.id, cid, reason]);
}

async function manageExits(days: string[], today: string, nyMinutes: number, rules: Rules): Promise<string> {
  const { takeProfitPct: tp, stopLossPct: sl, maxPositionPct: capPct } = rules;
  const open = await q<TradeRow>("select * from trades where status='open'");
  if (!open.length) return "no open positions";
  const positions = await alpaca.positions();
  const posBy = new Map(positions.map((p) => [p.symbol, p]));
  const account = await alpaca.account();
  const equity = Number(account.equity);
  const out: string[] = [];
  const nearClose = nyMinutes >= hm(15, 30); // ticks can be ~20 min apart (Vercel Hobby schedule jitter), so start exits early enough for two tries
  const flatten = (await kvGet<boolean>("flattenAll")) === true;
  if (flatten) await kvSet("flattenAll", false);
  for (const t of open) {
    const pos = posBy.get(t.symbol);
    if (!pos) continue;
    const plPct = Number(pos.unrealized_plpc) * 100;
    const weight = (Number(pos.market_value) / equity) * 100;
    const day = days.filter((d) => d > (t.entry_date ?? today) && d <= today).length + 1;
    // Karthik may shorten the holding period by email: the stricter of the date set at entry and today's rule applies.
    const ruleExit = t.entry_date ? addTradingDays(days, t.entry_date, rules.maxHoldDays - 1) : null;
    const exitBy = [t.exit_by_date, ruleExit, env.pilotEnd].filter(Boolean).sort()[0] as string;
    let reason = "";
    if (flatten) reason = "Karthik asked by email to close all positions";
    else if (rules.blockedSymbols.includes(t.symbol)) reason = "Karthik's rules now block this stock";
    else if (today > exitBy) reason = `holding limit passed (day ${day})`;
    else if (today === exitBy && nearClose)
      reason = today === env.pilotEnd ? "pilot ends today: all positions closed" : `planned exit at the close of trading day ${day} (3-day limit)`;
    else if (plPct >= tp) reason = `take-profit: up ${plPct.toFixed(2)}%`;
    else if (plPct <= -sl) reason = `stop-loss: down ${plPct.toFixed(2)}%`;
    else if (weight > capPct * 0.97) reason = `position grew to ${weight.toFixed(1)}% of the portfolio (cap ${capPct}%)`;
    if (!reason) continue;
    try {
      await sellTrade(t, pos, reason);
      out.push(`${t.symbol}: ${reason}`);
    } catch (e) {
      out.push(`${t.symbol} sell failed: ${String(e).slice(0, 120)}`);
    }
  }
  return out.join("; ") || `${open.length} open, none due`;
}

// ------------------------------------------------------------------------------------------------
// Scan and entries

interface Pair {
  item: NewsItem;
  symbol: string;
}

async function scanAndTrade(ctx: { days: string[]; today: string; canTrade: boolean; dry: boolean }): Promise<string> {
  const rulesV = await currentRules();
  const rules = rulesV.rules;
  const since = new Date(Date.now() - rules.newsMaxAgeHours * 3600_000);
  const collected = await collectNews(since);

  // Only items not yet decided on.
  const decided = new Set(
    (await q<{ news_id: string }>("select distinct news_id from decisions where created_at > now() - interval '4 days'")).map((r) => r.news_id),
  );
  const fresh = collected.items.filter((n) => !decided.has(n.id));
  const pairs: Pair[] = fresh.flatMap((item) => item.symbols.slice(0, 2).map((symbol) => ({ item, symbol })));
  if (!pairs.length) return `read ${collected.items.length} items (${JSON.stringify(collected.counts)}), nothing new${collected.errors.length ? `; errors: ${collected.errors.join(" | ")}` : ""}`;

  // Prices for everything, in chunks.
  const symbols = [...new Set(pairs.map((p) => p.symbol))];
  const snaps: Record<string, Awaited<ReturnType<typeof alpaca.snapshots>>[string]> = {};
  for (let i = 0; i < symbols.length; i += 80) Object.assign(snaps, await alpaca.snapshots(symbols.slice(i, i + 80)).catch(() => ({})));

  const positions = await alpaca.positions();
  const account = await alpaca.account();
  const book: Book = {
    equity: Number(account.equity),
    cash: Number(account.cash),
    heldSymbols: positions.map((p) => p.symbol),
    newTradesToday: Number(
      (await one<{ n: number }>(
        "select count(*)::int as n from trades where status <> 'cancelled' and (created_at at time zone 'America/New_York')::date = $1",
        [ctx.today],
      ))?.n ?? 0,
    ),
  };
  const done = Number((await one<{ n: number }>("select count(*)::int as n from trades where status <> 'cancelled'"))?.n ?? 0);
  const sessionsLeft = ctx.days.filter((d) => d >= ctx.today && d <= env.pilotEnd).length;
  const bar = pacedBar(rules, done, TARGET_COMPLETED_TRADES, sessionsLeft, book.newTradesToday);

  const record = async (newsId: string, symbol: string | null, verdict: string, reason: string, extra: { confidence?: number; trust?: number; score?: number } = {}) => {
    if (ctx.dry) return;
    await q(
      `insert into decisions (news_id, symbol, verdict, reason, confidence, trust, score, bar, rules_version)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict do nothing`,
      [newsId, symbol, verdict, reason, extra.confidence ?? null, extra.trust ?? null, extra.score ?? null, bar, rulesV.version],
    );
  };

  // Cheap prefilter before spending LLM tokens.
  const shortlist: (Pair & { price: number; prevClose: number; movePct: number; dollarVolume: number; spreadPct: number })[] = [];
  for (const p of pairs) {
    const s = snaps[p.symbol];
    const price = s?.latestTrade?.p ?? s?.dailyBar?.c ?? 0;
    const prevClose = s?.prevDailyBar?.c ?? 0;
    const dollarVolume = (s?.prevDailyBar?.v ?? 0) * (s?.prevDailyBar?.c ?? 0);
    const ask = s?.latestQuote?.ap ?? 0;
    const bid = s?.latestQuote?.bp ?? 0;
    const spreadPct = ask > 0 && bid > 0 ? ((ask - bid) / ((ask + bid) / 2)) * 100 : 0;
    const movePct = prevClose ? ((price - prevClose) / prevClose) * 100 : 0;
    let why = "";
    if (!price) why = "no live price (not a listed US stock or no trades)";
    else if (price < rules.minPrice) why = `price $${price.toFixed(2)} under $${rules.minPrice}`;
    else if (dollarVolume < rules.minDollarVolume) why = `thinly traded ($${(dollarVolume / 1e6).toFixed(1)}M/day)`;
    else if (movePct > rules.maxChasePct) why = `already up ${movePct.toFixed(1)}%: priced in`;
    else if (movePct < -6) why = `down ${movePct.toFixed(1)}% today: the market disagrees`;
    else if (book.heldSymbols.includes(p.symbol)) why = "already held";
    else if (rules.blockedSymbols.includes(p.symbol)) why = "blocked by the rules";
    if (why) await record(p.item.id, p.symbol, "rejected", `screen: ${why}`);
    else shortlist.push({ ...p, price, prevClose, movePct, dollarVolume, spreadPct });
  }

  // Newest first, at most 18 to the analyst per scan (rate limits, focus).
  shortlist.sort((a, b) => b.item.publishedAt.localeCompare(a.item.publishedAt));
  const batch = shortlist.slice(0, 18);
  let filings = 0;
  const inputs: AnalystInput[] = [];
  for (const c of batch) {
    let extra = "";
    if (c.item.source === "SEC 8-K filing" && filings < 6) {
      extra = await fetchFilingText(c.item.url);
      filings++;
    }
    inputs.push({
      newsId: c.item.id,
      symbol: c.symbol,
      source: c.item.source,
      headline: c.item.headline,
      summary: c.item.summary,
      extraText: extra,
      publishedAt: c.item.publishedAt,
      price: c.price,
      movePct: c.movePct,
    });
  }
  const verdicts = await analyse(inputs, rules);
  const placed: string[] = [];
  const watch: string[] = [];

  for (const v of verdicts) {
    const c = batch.find((b) => b.item.id === v.newsId && b.symbol === v.symbol)!;
    if (!v.buy) {
      await record(v.newsId, v.symbol, "rejected", `analyst: ${v.reason}`, { confidence: v.confidence });
      continue;
    }
    const [sourceTrust, eventTrust] = await Promise.all([getTrust("source", c.item.source), getTrust("event", v.eventType)]);
    const asset = await alpaca.asset(v.symbol).catch(() => null);
    const tradable = !!asset && asset.tradable && asset.status === "active" && asset.class === "us_equity" && asset.exchange !== "OTC";
    const cand: Candidate = {
      symbol: v.symbol,
      confidence: v.confidence,
      sourceTrust,
      eventTrust,
      price: c.price,
      prevClose: c.prevClose,
      dollarVolume: c.dollarVolume,
      spreadPct: c.spreadPct,
      newsAgeHours: (Date.now() - new Date(c.item.publishedAt).getTime()) / 3600_000,
      hasUrl: /^https?:\/\//.test(c.item.url),
      tradable,
      compliesWithNotes: v.compliesWithNotes,
    };
    const g = gate(cand, book, rules, bar);
    const extra = { confidence: v.confidence, trust: sourceTrust, score: g.score };
    if (!g.ok) {
      await record(v.newsId, v.symbol, "rejected", `gate: ${g.reason}. Analyst view: ${v.reason}`, extra);
      watch.push(`${v.symbol}(${g.reason.slice(0, 40)})`);
      continue;
    }
    if (!ctx.canTrade) {
      await record(v.newsId, v.symbol, "watch", `would buy (market closed or dry run): ${v.reason}`, extra);
      watch.push(`${v.symbol}: would buy`);
      continue;
    }
    const s = snaps[v.symbol];
    const ref = Math.max(s?.latestQuote?.ap ?? 0, c.price);
    const size = sizeOrder(ref, book, rules);
    if (size.qty < 1) {
      await record(v.newsId, v.symbol, "rejected", `sizing: ${size.reason}`, extra);
      continue;
    }
    const limit = +(ref * 1.003).toFixed(2);
    const trade = await one<{ id: number }>(
      `insert into trades (news_id, symbol, event_type, source, reason, risk, confidence, score, qty, status, rules_version, news_url, headline)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'pending',$10,$11,$12) returning id`,
      [c.item.id, v.symbol, v.eventType, c.item.source, v.reason, v.risk, v.confidence, g.score, size.qty, rulesV.version, c.item.url, c.item.headline],
    );
    const cid = `anc-${trade!.id}`;
    try {
      const o = await alpaca.submit({
        symbol: v.symbol,
        qty: String(size.qty),
        side: "buy",
        type: "limit",
        limit_price: limit.toFixed(2),
        time_in_force: "day",
        client_order_id: cid,
      });
      await q("update trades set entry_order_id=$2, entry_client_id=$3 where id=$1", [trade!.id, o.id, cid]);
      await record(v.newsId, v.symbol, "traded", v.reason, extra);
      book.cash -= size.qty * limit;
      book.heldSymbols.push(v.symbol);
      book.newTradesToday += 1;
      placed.push(`${v.symbol} x${size.qty} @≤${limit} (score ${g.score.toFixed(2)})`);
    } catch (e) {
      await q("update trades set status='cancelled', exit_reason=$2 where id=$1", [trade!.id, `order rejected: ${String(e).slice(0, 200)}`]);
      await record(v.newsId, v.symbol, "rejected", `broker rejected the order: ${String(e).slice(0, 150)}`, extra);
    }
  }

  return [
    `read ${collected.items.length} (${Object.entries(collected.counts).map(([k, n]) => `${k}: ${n}`).join(", ")})`,
    `${pairs.length} new, ${shortlist.length} passed screen, ${inputs.length} to analyst, bar ${bar.toFixed(2)}`,
    placed.length ? `BUY ${placed.join(", ")}` : "no buys",
    `analyst top: ${[...verdicts]
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, 5)
      .map((v) => `${v.symbol} ${v.buy ? "buy" : "pass"} ${v.confidence.toFixed(2)}`)
      .join(", ")}`,
    watch.length ? `watch: ${watch.join(", ")}` : "",
    collected.errors.length ? `errors: ${collected.errors.join(" | ")}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
