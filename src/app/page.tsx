import { cls, pct, Stat, usd, When } from "@/components/ui";
import { overview } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function Home() {
  const o = await overview();
  const stale = !o.lastTick || Date.now() - new Date(o.lastTick).getTime() > 30 * 60_000;
  return (
    <>
      <h1>News-Driven Pilot</h1>
      <p className="sub">
        An autonomous system that reads company press releases and SEC filings, makes careful, explainable paper trades in US
        stocks, emails a report before every US open, follows rule changes sent by email, and learns which sources to trust.
        Pilot window {o.pilotStart} to {o.pilotEnd}.
      </p>
      <div className="grid g4">
        <Stat k="Portfolio" v={usd(o.equity)} d={`${pct(o.pnlPct)} since the $100,000 start`} tone={cls(o.pnl)} />
        <Stat k="Completed trades" v={`${o.completed} / ${o.target}`} d={`${o.open} open now`} />
        <Stat k="Cash" v={`${o.cashPct.toFixed(0)}%`} d={`${usd(o.cash)} · never below ${o.rules.rules.minCashPct}%`} />
        <Stat k="System heartbeat" v={stale ? "check" : "running"} tone={stale ? "down" : "up"} d={o.lastTick ? `last run` : "not run yet"} />
      </div>
      <p className="small" style={{ marginTop: 6 }}>
        Last run: <When at={o.lastTick} /> · rules version {o.rules.version}
      </p>
      <section className="grid g4 views">
        <a className="card" href="/karthik">
          <h2>Investment head (Karthik)</h2>
          <p className="small">Every trade, its reason and news link, rejected ideas, source trust, rule changes from email, and the daily running cost.</p>
        </a>
        <a className="card" href="/family/07">
          <h2>Client family view</h2>
          <p className="small">One family&apos;s share of the portfolio: value, gain or loss, and what the fund did, in plain words.</p>
        </a>
        <a className="card" href="/owner">
          <h2>Owner summary (Mr Anand)</h2>
          <p className="small">How the portfolio is doing overall, against the S&amp;P 500, in four numbers and one chart.</p>
        </a>
        <a className="card" href="/audit">
          <h2>Rule checks</h2>
          <p className="small">Live pass/fail checks of the committee&apos;s rules: position size, cash, holding period, reasons and links.</p>
        </a>
      </section>
    </>
  );
}
