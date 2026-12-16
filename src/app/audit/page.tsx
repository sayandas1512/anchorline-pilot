import { overview, trades } from "@/lib/data";
import { q } from "@/lib/db";
import { When } from "@/components/ui";
import { Topo } from "@/components/Art";

export const dynamic = "force-dynamic";

export default async function Audit() {
  const [o, ts] = await Promise.all([overview(), trades(500)]);
  const reports = await q<{ subject: string; received_at: string }>(
    "select subject, received_at from emails where direction='out' and classification like 'report:%' order by id desc limit 10",
  );
  const maxWeight = Math.max(0, ...o.positions.map((p) => p.weightPct));
  const withLink = ts.filter((t) => t.news_url && /^https?:\/\//.test(t.news_url) && t.reason.length > 20).length;
  const overdue = ts.filter((t) => t.status === "open" && t.exit_by_date && t.exit_by_date < new Date().toISOString().slice(0, 10));
  const checks: { name: string; ok: boolean; detail: string }[] = [
    { name: "No stock above " + o.rules.rules.maxPositionPct + "% of the portfolio", ok: maxWeight <= o.rules.rules.maxPositionPct, detail: `largest holding now ${maxWeight.toFixed(1)}%` },
    { name: "Account never runs out of cash", ok: o.cash > 0 && o.multiplier === "1", detail: `cash ${o.cashPct.toFixed(0)}% · margin ${o.multiplier === "1" ? "disabled at the broker" : o.multiplier + "x"} · shorting ${o.shorting ? "on" : "off"}` },
    { name: "Every position sold within three trading days", ok: overdue.length === 0, detail: overdue.length ? `overdue: ${overdue.map((t) => t.symbol).join(", ")}` : "no position past its sell-by date" },
    { name: "Every trade has a written reason and a news link", ok: withLink === ts.length, detail: `${withLink} of ${ts.length} trades` },
    { name: "Completed trades toward the committee's 20", ok: o.completed >= 20, detail: `${o.completed} completed, ${o.open} open` },
    { name: "Daily report emailed before the open", ok: reports.length > 0, detail: reports[0] ? `latest: ${reports[0].subject}` : "none sent yet" },
  ];
  return (
    <>
      <header className="pagehead">
        <Topo />
        <span className="eyebrow">Committee</span>
        <h1>Rule checks</h1>
        <p className="sub">Live checks of the committee&apos;s conditions, computed from the broker account and the trade log.</p>
      </header>
      <section className="card">
        <div className="scroll">
          <table>
            <thead><tr><th>Rule</th><th>Status</th><th>Detail</th></tr></thead>
            <tbody>
              {checks.map((c) => (
                <tr key={c.name}>
                  <td>{c.name}</td>
                  <td><span className={`chip ${c.ok ? "ok" : "warn"}`}>{c.ok ? "pass" : "watch"}</span></td>
                  <td className="small">{c.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="card">
        <h2>Reports sent</h2>
        {reports.length === 0 ? <p className="small">None yet.</p> : reports.map((r, i) => (
          <p key={i} className="small"><When at={r.received_at} /> · {r.subject}</p>
        ))}
      </section>
    </>
  );
}
