import { cls, EquityChart, pct, Stat, usd } from "@/components/ui";
import { alpaca } from "@/lib/alpaca";
import { equityCurve, overview } from "@/lib/data";
import { Topo } from "@/components/Art";

export const dynamic = "force-dynamic";

async function spyChange(start: string): Promise<number | null> {
  try {
    const s = await alpaca.snapshots(["SPY"]);
    const now = s.SPY?.latestTrade?.p ?? s.SPY?.dailyBar?.c;
    const url = new URL("https://data.alpaca.markets/v2/stocks/SPY/bars");
    url.searchParams.set("timeframe", "1Day");
    url.searchParams.set("start", start);
    url.searchParams.set("limit", "1");
    url.searchParams.set("feed", "iex");
    const r = await fetch(url, {
      headers: { "APCA-API-KEY-ID": process.env.ALPACA_API_KEY_ID ?? "", "APCA-API-SECRET-KEY": process.env.ALPACA_API_SECRET_KEY ?? "" },
      cache: "no-store",
    });
    const j = (await r.json()) as { bars?: { o: number }[] };
    const open = j.bars?.[0]?.o;
    return now && open ? ((now - open) / open) * 100 : null;
  } catch {
    return null;
  }
}

export default async function Owner() {
  const [o, curve] = await Promise.all([overview(), equityCurve()]);
  const spy = await spyChange(o.pilotStart);
  const biggest = [...o.positions].sort((a, b) => b.weightPct - a.weightPct)[0];
  return (
    <>
      <header className="pagehead">
        <Topo />
        <span className="eyebrow">Owner · Mr Anand</span>
        <h1>Owner summary</h1>
        <p className="sub">How the $100,000 pilot portfolio is doing overall.</p>
      </header>
      <div className="grid g4">
        <Stat k="Portfolio value" v={usd(o.equity)} tone={cls(o.pnl)} d={`${o.pnl >= 0 ? "up" : "down"} ${usd(Math.abs(o.pnl))} since the start`} />
        <Stat k="Return" v={pct(o.pnlPct)} tone={cls(o.pnlPct)} d={spy != null ? `S&P 500 (SPY) over the same days: ${pct(spy)}` : "S&P 500 comparison loading"} />
        <Stat k="Trades completed" v={`${o.completed}`} d={`${o.target} needed for the committee · ${o.completed ? `${o.winRate.toFixed(0)}% profitable` : "none closed yet"}`} />
        <Stat k="Largest single holding" v={biggest ? `${biggest.weightPct.toFixed(1)}%` : "none"} d={biggest ? `${biggest.symbol} · limit ${o.rules.rules.maxPositionPct}% per stock` : `limit ${o.rules.rules.maxPositionPct}% per stock`} />
      </div>
      <section className="card">
        <h2>Portfolio value over the pilot</h2>
        <EquityChart points={curve.map((c) => ({ ts: c.ts, equity: Number(c.equity) }))} />
      </section>
      <section className="card">
        <h2>In one paragraph</h2>
        <p>
          The system has completed {o.completed} trades and holds {o.positions.length} position{o.positions.length === 1 ? "" : "s"} today, with{" "}
          {o.cashPct.toFixed(0)}% of the portfolio in cash. Every buy came from a specific news event or filing, no stock is
          allowed above {o.rules.rules.maxPositionPct}% of the portfolio, and every position is sold within three trading days, so
          one bad call cannot sink the portfolio. The investment head&apos;s page has the reason behind every trade.
        </p>
      </section>
    </>
  );
}
