// Learning: a Beta(alpha, beta) trust score per news source and per event type, updated on every closed trade.
import { q } from "./db";

export type TrustKind = "source" | "event";

// Starting beliefs: primary sources (regulator filings, company releases) start a little more trusted.
export function prior(kind: TrustKind, key: string): [number, number] {
  if (kind === "source") {
    if (/SEC/.test(key)) return [3, 2];
    if (/press release/.test(key)) return [3, 2];
    return [2, 2];
  }
  return [2, 2];
}

export function score(alpha: number, beta: number): number {
  return alpha / (alpha + beta);
}

/** Multiplier on the analyst's confidence: 0.6 (distrusted) .. 1.0 (neutral, 0.5) .. 1.4 (trusted). */
export function multiplier(s: number): number {
  return 0.6 + 0.8 * s;
}

/** How a closed trade's return updates the belief. Bigger moves count a little more. */
export function update(alpha: number, beta: number, retPct: number): [number, number, "win" | "loss" | "flat"] {
  if (retPct > 0.25) return [alpha + 1 + Math.min(1, retPct / 5), beta, "win"];
  if (retPct < -0.25) return [alpha, beta + 1 + Math.min(1, -retPct / 5), "loss"];
  return [alpha + 0.5, beta + 0.5, "flat"];
}

interface Row {
  kind: TrustKind;
  key: string;
  alpha: string;
  beta: string;
  trades: number;
  wins: number;
  losses: number;
  sum_ret: string;
}

export async function getTrust(kind: TrustKind, key: string): Promise<number> {
  const rows = await q<Row>("select * from source_trust where kind = $1 and key = $2", [kind, key]);
  if (!rows[0]) {
    const [a, b] = prior(kind, key);
    return score(a, b);
  }
  return score(Number(rows[0].alpha), Number(rows[0].beta));
}

export async function allTrust() {
  const rows = await q<Row>("select * from source_trust order by kind, key");
  return rows.map((r) => ({
    kind: r.kind,
    key: r.key,
    score: score(Number(r.alpha), Number(r.beta)),
    trades: r.trades,
    wins: r.wins,
    losses: r.losses,
    avgRet: r.trades ? Number(r.sum_ret) / r.trades : 0,
  }));
}

/** Apply a closed trade to both its source and its event type. Returns plain-language lessons. */
export async function learn(tradeId: number, source: string, eventType: string, retPct: number): Promise<string> {
  const lessons: string[] = [];
  for (const [kind, key] of [
    ["source", source],
    ["event", eventType],
  ] as [TrustKind, string][]) {
    const rows = await q<Row>("select * from source_trust where kind = $1 and key = $2", [kind, key]);
    const [pa, pb] = prior(kind, key);
    const a0 = rows[0] ? Number(rows[0].alpha) : pa;
    const b0 = rows[0] ? Number(rows[0].beta) : pb;
    const [a1, b1, outcome] = update(a0, b0, retPct);
    const before = score(a0, b0);
    const after = score(a1, b1);
    await q(
      `insert into source_trust (kind, key, alpha, beta, trades, wins, losses, sum_ret)
       values ($1,$2,$3,$4,1,$5,$6,$7)
       on conflict (kind, key) do update set alpha = $3, beta = $4, trades = source_trust.trades + 1,
         wins = source_trust.wins + $5, losses = source_trust.losses + $6, sum_ret = source_trust.sum_ret + $7`,
      [kind, key, a1, b1, outcome === "win" ? 1 : 0, outcome === "loss" ? 1 : 0, retPct],
    );
    const dir = after > before + 0.004 ? "raised" : after < before - 0.004 ? "lowered" : "kept";
    const text = `${kind === "source" ? "Source" : "Event type"} "${key}": trust ${dir} ${before.toFixed(2)} → ${after.toFixed(2)} after a ${retPct >= 0 ? "+" : ""}${retPct.toFixed(2)}% result.`;
    await q("insert into learning_events (trade_id, kind, key, before, after, text) values ($1,$2,$3,$4,$5,$6)", [
      tradeId,
      kind,
      key,
      before,
      after,
      text,
    ]);
    lessons.push(text);
  }
  return lessons.join(" ");
}
