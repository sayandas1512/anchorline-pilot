import { cls, EquityChart, pct, Stat, StatusChip, usd, When } from "@/components/ui";
import { allTrust, dailyCosts, emailLog, equityCurve, learningEvents, overview, recentDecisions, rulesHistory, trades } from "@/lib/data";
import { describeRules } from "@/lib/rules";
import { Topo } from "@/components/Art";

export const dynamic = "force-dynamic";

export default async function Karthik() {
  const [o, ts, curve, costs, trust, decisions, lessons, rules, mails] = await Promise.all([
    overview(),
    trades(),
    equityCurve(),
    dailyCosts(),
    allTrust(),
    recentDecisions(40),
    learningEvents(20),
    rulesHistory(),
    emailLog(30),
  ]);
  const costTotal = costs.reduce((s, c) => s + Number(c.usd), 0);
  return (
    <>
      <header className="pagehead">
        <Topo />
        <span className="eyebrow">Investment head · Karthik</span>
        <h1>Investment head: the full picture</h1>
        <p className="sub">Every trade with its reason and the news it came from, what was rejected and why, what the system learned, and what it costs to run.</p>
      </header>
      <div className="grid g4">
        <Stat k="Portfolio" v={usd(o.equity)} d={`${pct(o.pnlPct)} total · today ${pct(((o.equity - o.lastEquity) / o.lastEquity) * 100)}`} tone={cls(o.pnl)} />
        <Stat k="Completed trades" v={`${o.completed} / ${o.target}`} d={`${o.completed ? `win rate ${o.winRate.toFixed(0)}%` : "win rate n/a until a trade closes"} · realised ${usd(o.realized)}`} />
        <Stat k="Cash" v={`${o.cashPct.toFixed(0)}%`} d={`margin ${o.multiplier === "1" ? "off" : o.multiplier + "x"} · shorting ${o.shorting ? "on" : "off"}`} />
        <Stat k="Running cost" v={`$${costTotal.toFixed(3)}`} d="AI tokens in total; hosting, DB and data $0" />
      </div>

      <section className="card">
        <h2>Portfolio value</h2>
        <EquityChart points={curve.map((c) => ({ ts: c.ts, equity: Number(c.equity) }))} />
      </section>

      <section className="card">
        <h2>Open positions</h2>
        {o.positions.length === 0 ? (
          <p className="small">No open positions.</p>
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr><th>Stock</th><th>Shares</th><th>Value</th><th>% of portfolio</th><th>Gain/loss</th><th>Sell by</th></tr>
              </thead>
              <tbody>
                {o.positions.map((p) => {
                  const t = ts.find((x) => x.symbol === p.symbol && (x.status === "open" || x.status === "closing"));
                  return (
                    <tr key={p.symbol}>
                      <td><b>{p.symbol}</b></td>
                      <td>{p.qty}</td>
                      <td>{usd(p.value)}</td>
                      <td>{p.weightPct.toFixed(1)}%</td>
                      <td className={cls(p.plPct)}>{pct(p.plPct)} ({usd(p.pl)})</td>
                      <td>{t?.exit_by_date ?? "–"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <h2>Every trade</h2>
        {ts.length === 0 ? (
          <p className="small">No trades yet. The system only trades when a specific news event clears its bar.</p>
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr><th>#</th><th>Stock</th><th>Status</th><th>Bought</th><th>Sold</th><th>Result</th><th>Why (and the news it came from)</th></tr>
              </thead>
              <tbody>
                {ts.map((t) => (
                  <tr key={t.id}>
                    <td className="small">{t.id}</td>
                    <td><b>{t.symbol}</b><div className="small">{t.event_type.replace(/_/g, " ")}</div></td>
                    <td><StatusChip s={t.status} /></td>
                    <td>
                      {t.entry_price ? `${Number(t.qty)} @ $${Number(t.entry_price).toFixed(2)}` : `${Number(t.qty)} ordered`}
                      <div><When at={t.entry_at ?? t.created_at} /></div>
                    </td>
                    <td>
                      {t.exit_price ? `$${Number(t.exit_price).toFixed(2)}` : t.exit_by_date ? `by ${t.exit_by_date}` : "–"}
                      <div className="small">{t.exit_reason ?? ""}</div>
                    </td>
                    <td className={cls(Number(t.pnl ?? 0))}>{t.pnl_pct != null ? `${pct(Number(t.pnl_pct))} (${usd(Number(t.pnl))})` : "–"}</td>
                    <td className="reason">
                      {t.reason}
                      <div className="small">
                        Risk: {t.risk} · confidence {Number(t.confidence).toFixed(2)}, score {Number(t.score).toFixed(2)} · rules v{t.rules_version}
                      </div>
                      <div className="small">
                        {t.source}: <a href={t.news_url ?? "#"} target="_blank" rel="noreferrer">{t.headline ?? "news link"}</a>
                      </div>
                      {t.lesson ? <div className="small">Learned: {t.lesson}</div> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid g2">
        <section className="card">
          <h2>How far each source is trusted (learned from closed trades)</h2>
          {trust.length === 0 ? (
            <p className="small">Starting beliefs: SEC filings and company press releases 0.60, Benzinga newsroom 0.50. They move after every closed trade.</p>
          ) : (
            <div className="scroll">
              <table>
                <thead><tr><th>Source / event type</th><th>Trust</th><th>Trades</th><th>W/L</th><th>Avg</th></tr></thead>
                <tbody>
                  {trust.map((t) => (
                    <tr key={t.kind + t.key}>
                      <td>{t.key}<div className="small">{t.kind}</div></td>
                      <td><div className="bar" style={{ width: 80 }}><div style={{ width: `${t.score * 100}%` }} /></div>{t.score.toFixed(2)}</td>
                      <td>{t.trades}</td>
                      <td>{t.wins}/{t.losses}</td>
                      <td className={cls(t.avgRet)}>{pct(t.avgRet)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {lessons.length ? (
            <>
              <h2 style={{ marginTop: 14 }}>Recent lessons</h2>
              {lessons.slice(0, 8).map((l, i) => (
                <p key={i} className="small">{l.text}</p>
              ))}
            </>
          ) : null}
        </section>

        <section className="card">
          <h2>Cost of running the system, per day</h2>
          <div className="scroll">
            <table>
              <thead><tr><th>Day (New York)</th><th>AI calls</th><th>Tokens</th><th>AI cost</th><th>Other</th></tr></thead>
              <tbody>
                {costs.length === 0 ? (
                  <tr><td colSpan={5} className="small">No AI calls yet.</td></tr>
                ) : (
                  costs.map((c) => (
                    <tr key={c.day}>
                      <td>{c.day}</td><td>{c.calls}</td><td>{Number(c.tokens).toLocaleString()}</td><td>${Number(c.usd).toFixed(3)}</td><td className="small">$0</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <p className="small">AI cost is priced at Gemini paid-tier list rates. Vercel (Hobby), Neon (free), GitHub Actions, Alpaca paper and the news feeds cost nothing.</p>
        </section>
      </div>

      <section className="card">
        <h2>Pilot conditions: current and history (changed by email)</h2>
        {rules.map((r) => (
          <div key={r.version} style={{ marginBottom: 10 }}>
            <b>Version {r.version}</b> <When at={r.created_at} /> · {r.summary}
            <div className="small">{describeRules(r.rules)}</div>
          </div>
        ))}
      </section>

      <section className="card">
        <h2>Ideas considered and why (latest)</h2>
        <div className="scroll">
          <table>
            <thead><tr><th>When</th><th>Stock</th><th>Verdict</th><th>Reason</th></tr></thead>
            <tbody>
              {decisions.map((d) => (
                <tr key={d.id}>
                  <td><When at={d.created_at} /></td>
                  <td><b>{d.symbol}</b></td>
                  <td><span className={`chip ${d.verdict === "traded" ? "ok" : d.verdict === "watch" ? "warn" : ""}`}>{d.verdict}</span></td>
                  <td className="reason">
                    {d.reason}
                    <div className="small">{d.source}: <a href={d.url} target="_blank" rel="noreferrer">{d.headline}</a></div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h2>Email log</h2>
        <div className="scroll">
          <table>
            <thead><tr><th>When</th><th>Direction</th><th>From / to</th><th>Subject</th><th>What the system did</th></tr></thead>
            <tbody>
              {mails.map((m) => (
                <tr key={m.id}>
                  <td><When at={m.received_at} /></td>
                  <td>{m.direction === "in" ? "received" : "sent"}</td>
                  <td className="small">{m.direction === "in" ? m.from_addr : m.to_addr}</td>
                  <td>{m.subject}</td>
                  <td className="small">{m.classification} {m.action_taken ? `· ${m.action_taken}` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
