// The risk gate and sizing. Pure functions: the LLM cannot override any of this. Unit-tested in tests/risk.test.ts.
import type { Rules } from "./config";

export interface Candidate {
  symbol: string;
  confidence: number;      // analyst confidence 0..1
  sourceTrust: number;     // 0..1
  eventTrust: number;      // 0..1
  price: number;           // current ask/last
  prevClose: number;
  dollarVolume: number;    // previous day's dollar volume
  spreadPct: number;
  newsAgeHours: number;
  hasUrl: boolean;
  tradable: boolean;
  compliesWithNotes: boolean;
}

export interface Book {
  equity: number;
  cash: number;
  heldSymbols: string[];
  newTradesToday: number;
}

export function compositeScore(c: Pick<Candidate, "confidence" | "sourceTrust" | "eventTrust">): number {
  const mult = (s: number) => 0.6 + 0.8 * s;
  // Source trust matters most; event-type trust is a gentler second signal.
  return c.confidence * mult(c.sourceTrust) * (0.85 + 0.3 * c.eventTrust);
}

/** Lower the bar a little when behind the 20-trade pace, never below the floor. */
export function pacedBar(rules: Rules, completedOrOpen: number, target: number, sessionsLeft: number, tradesToday: number): number {
  const needed = Math.max(0, target - completedOrOpen);
  if (needed === 0 || sessionsLeft <= 0) return rules.confidenceBar;
  const perSession = Math.ceil(needed / sessionsLeft);
  const behind = Math.max(0, perSession - tradesToday);
  return Math.max(rules.confidenceFloor, rules.confidenceBar - 0.02 * Math.min(behind, 4));
}

export function gate(c: Candidate, book: Book, rules: Rules, bar: number): { ok: true; score: number } | { ok: false; reason: string; score: number } {
  const score = compositeScore(c);
  const no = (reason: string) => ({ ok: false as const, reason, score });
  if (!rules.tradingEnabled) return no("new trading is paused by the current rules");
  if (!c.hasUrl) return no("no link to the news it came from");
  if (!c.tradable) return no("not tradable on Alpaca (or not a US-listed stock)");
  if (rules.blockedSymbols.includes(c.symbol)) return no("symbol is blocked by the rules");
  if (!c.compliesWithNotes) return no("conflicts with a condition set by Karthik");
  if (book.heldSymbols.includes(c.symbol)) return no("already holding this stock");
  if (book.newTradesToday >= rules.maxNewTradesPerDay) return no(`daily limit of ${rules.maxNewTradesPerDay} new trades reached`);
  if (c.newsAgeHours > rules.newsMaxAgeHours) return no(`news is ${c.newsAgeHours.toFixed(1)} h old (limit ${rules.newsMaxAgeHours} h)`);
  if (!(c.price > 0)) return no("no live price");
  if (c.price < rules.minPrice) return no(`price $${c.price.toFixed(2)} is under $${rules.minPrice}`);
  if (c.dollarVolume < rules.minDollarVolume) return no(`too thinly traded ($${(c.dollarVolume / 1e6).toFixed(1)}M a day)`);
  if (c.spreadPct > 0.6) return no(`bid-ask spread ${c.spreadPct.toFixed(2)}% is too wide`);
  const move = c.prevClose > 0 ? ((c.price - c.prevClose) / c.prevClose) * 100 : 0;
  if (move > rules.maxChasePct) return no(`already up ${move.toFixed(1)}% since the prior close: the news looks priced in`);
  if (score < bar) return no(`score ${score.toFixed(2)} is below the bar ${bar.toFixed(2)}`);
  return { ok: true, score };
}

/** Whole shares to buy: entry size, capped by the per-stock limit and by cash above the reserve. */
export function sizeOrder(price: number, book: Book, rules: Rules): { qty: number; reason: string } {
  const target = (rules.entryPositionPct / 100) * book.equity;
  const cap = (rules.maxPositionPct / 100) * book.equity * 0.95;
  const spendable = book.cash - (rules.minCashPct / 100) * book.equity;
  const dollars = Math.min(target, cap, spendable);
  if (dollars <= 0) return { qty: 0, reason: `cash $${book.cash.toFixed(0)} is at the ${rules.minCashPct}% reserve` };
  const qty = Math.floor(dollars / (price * 1.005));
  if (qty < 1) return { qty: 0, reason: "position would be under one share" };
  return { qty, reason: "" };
}

/** Shares to sell so a position falls back under the per-stock cap (trim at 95% of the cap). */
export function trimQty(marketValue: number, price: number, equity: number, rules: Rules): number {
  const cap = (rules.maxPositionPct / 100) * equity;
  if (marketValue <= cap * 0.95) return 0;
  const excess = marketValue - cap * 0.85;
  return Math.max(1, Math.ceil(excess / price));
}
