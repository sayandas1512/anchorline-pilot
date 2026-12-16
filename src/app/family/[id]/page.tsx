import { notFound } from "next/navigation";
import { cls, EquityChart, pct, Stat, usd, When } from "@/components/ui";
import { PILOT_CAPITAL } from "@/lib/config";
import { equityCurve, families, overview, trades } from "@/lib/data";
import { Topo } from "@/components/Art";

export const dynamic = "force-dynamic";

export default async function Family({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [fams, o, ts, curve] = await Promise.all([families(), overview(), trades(50), equityCurve()]);
  const fam = fams.find((f) => f.id === id.padStart(2, "0"));
  if (!fam) notFound();
  const totalUnits = fams.reduce((s, f) => s + Number(f.units), 0);
  const share = Number(fam.units) / totalUnits;
  const start = PILOT_CAPITAL * share;
  const value = o.equity * share;
  const recent = ts.filter((t) => t.status !== "pending").slice(0, 10);
  return (
    <>
      <header className="pagehead">
        <Topo />
        <span className="eyebrow">Client family</span>
        <h1>{fam.name}: your share of the pilot</h1>
        <p className="sub">
          For {fam.contact}. Your family holds {(share * 100).toFixed(1)}% of the $100,000 pilot portfolio. This page shows only
          your family&apos;s share; other families&apos; details are not shown.
        </p>
      </header>
      <div className="grid g4">
        <Stat k="Your share at the start" v={usd(start)} d={`${(share * 100).toFixed(1)}% of the portfolio`} />
        <Stat k="Your share today" v={usd(value)} tone={cls(value - start)} d={`${pct(o.pnlPct)} · ${value >= start ? "gain" : "loss"} of ${usd(Math.abs(value - start))}`} />
        <Stat k="Held in cash" v={`${o.cashPct.toFixed(0)}%`} d="kept aside so the account never runs out of cash" />
        <Stat k="Trades so far" v={`${o.completed} completed`} d={`${o.open} in progress`} />
      </div>
      <section className="card">
        <h2>Your share over the pilot</h2>
        <EquityChart points={curve.map((c) => ({ ts: c.ts, equity: Number(c.equity) * share }))} base={start} />
      </section>
      <section className="card">
        <h2>What the fund did recently, in plain words</h2>
        {recent.length === 0 ? (
          <p className="small">No trades yet. The system waits for a specific piece of company news before it buys anything.</p>
        ) : (
          recent.map((t) => (
            <p key={t.id}>
              <b>{t.symbol}</b>: {t.status === "closed" ? (
                <>
                  bought and sold; result <span className={cls(Number(t.pnl_pct))}>{pct(Number(t.pnl_pct))}</span>, your share{" "}
                  <span className={cls(Number(t.pnl))}>{usd(Number(t.pnl) * share, 2)}</span>.
                </>
              ) : (
                <>held now, to be sold by {t.exit_by_date ?? "within three trading days"}.</>
              )}{" "}
              <span className="small">Why: {t.reason.split(". ")[0]}. <When at={t.entry_at ?? t.created_at} /></span>
            </p>
          ))
        )}
      </section>
      <p className="small">Values are your family&apos;s proportional share of one pooled paper portfolio. Paper trading only; no real money is invested.</p>
    </>
  );
}
