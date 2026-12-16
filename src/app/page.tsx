import { cls, pct, usd, When } from "@/components/ui";
import { overview } from "@/lib/data";

export const dynamic = "force-dynamic";

function Orb() {
  // Abstract "glass object" with chart overlays, drawn in CSS/SVG (no image downloads).
  return (
    <div className="orb" aria-hidden>
      <div className="blob" />
      <div className="ring" />
      <div className="ring r2" />
      <svg viewBox="0 0 500 400" fill="none" stroke="white" strokeWidth="0.8">
        <path d="M60 260 L110 240 L150 252 L200 205 L245 214 L290 160 L330 175 L380 120 L430 132" strokeOpacity=".75" />
        {[110, 200, 290, 380].map((x, i) => (
          <g key={x} strokeOpacity=".7">
            <line x1={x} x2={x} y1={150 + i * 8} y2={300 - i * 20} />
            <rect x={x - 6} y={190 - i * 12} width="12" height={28 + i * 6} />
            <text x={x + 10} y={186 - i * 12} fill="white" stroke="none" fontSize="9" opacity=".8">{["8-K", "PR", "NEWS", "T+2"][i]}</text>
          </g>
        ))}
        <circle cx="380" cy="120" r="4" fill="white" />
      </svg>
    </div>
  );
}

const STEPS = [
  { n: "01", t: "Read", d: "Every few minutes in US market hours: company press releases, SEC 8-K filings and market news, with links kept." },
  { n: "02", t: "Judge", d: "An AI analyst asks whether a specific, fresh event should move the stock in 1–3 days. Trust in the source and event type weighs in." },
  { n: "03", t: "Trade safely", d: "Only above the bar: no stock over 10%, at least 15% cash, no margin or shorting, sold within three trading days." },
  { n: "04", t: "Learn & report", d: "Closed trades update how far each source is trusted. Karthik gets an email before every US open, quiet days included." },
];

export default async function Home() {
  const o = await overview();
  const stale = !o.lastTick || Date.now() - new Date(o.lastTick).getTime() > 75 * 60_000;
  return (
    <>
      <section className="hero">
        <Orb />
        <div>
          <span className={`tag ${stale ? "stale" : ""}`}>
            <i /> {stale ? "Waiting for the next scheduled run" : "System running on its own"}
          </span>
          <h1>Autonomous News-Driven Pilot.</h1>
          <p className="lead">
            Reads the news, makes careful and explainable paper trades in US stocks, follows Karthik&apos;s rule changes by email,
            and learns which sources to trust. Pilot window {o.pilotStart} to {o.pilotEnd}.
          </p>
          <div className="ctas">
            <a className="btn white" href="/karthik">
              See every trade <span className="dot" aria-hidden>›</span>
            </a>
            <a className="btn glass" href="#how">
              How it works
            </a>
          </div>
        </div>
        <div className="glassrow">
          <div>
            <div className="k">Portfolio</div>
            <div className={`v ${cls(o.pnl)}`}>{usd(o.equity)}</div>
            <div className="d">{pct(o.pnlPct)} since the $100,000 start</div>
          </div>
          <div>
            <div className="k">Completed trades</div>
            <div className="v">
              {o.completed} <span style={{ opacity: 0.6, fontSize: 18 }}>/ {o.target}</span>
            </div>
            <div className="d">{o.open} open now</div>
          </div>
          <div>
            <div className="k">Cash kept aside</div>
            <div className="v">{o.cashPct.toFixed(0)}%</div>
            <div className="d">never below {o.rules.rules.minCashPct}%</div>
          </div>
          <div>
            <div className="k">Rules in force</div>
            <div className="v">v{o.rules.version}</div>
            <div className="d">
              last run <When at={o.lastTick} />
            </div>
          </div>
        </div>
      </section>

      <div className="section-head">
        <h2>Three views, one portfolio.</h2>
        <p>Each person at Anchorline sees what they need, from every reason and cost to a single family&apos;s share.</p>
      </div>
      <section className="grid g4 views" style={{ marginTop: 0 }}>
        <a className="card" href="/karthik">
          <span className="eyebrow">Karthik · investment head</span>
          <h3>The full picture</h3>
          <p className="small">Every trade with its reason and news link, rejected ideas, source trust, rule changes from email, and the daily running cost.</p>
          <span className="go">Open</span>
        </a>
        <a className="card" href="/family/07">
          <span className="eyebrow">Client family</span>
          <h3>Your family&apos;s share</h3>
          <p className="small">One family&apos;s value, gain or loss, and what the fund did, in plain words.</p>
          <span className="go">Open</span>
        </a>
        <a className="card" href="/owner">
          <span className="eyebrow">Mr Anand · owner</span>
          <h3>Overall summary</h3>
          <p className="small">How the portfolio is doing against the S&amp;P 500, in four numbers and one chart.</p>
          <span className="go">Open</span>
        </a>
        <a className="card" href="/audit">
          <span className="eyebrow">Committee</span>
          <h3>Rule checks</h3>
          <p className="small">Live pass/fail proof of every rule: position size, cash, holding period, reasons and links.</p>
          <span className="go">Open</span>
        </a>
      </section>

      <div className="section-head" id="how">
        <h2>How a trade happens.</h2>
        <p>A trade without a good reason is worse than no trade, so most news is read and then left alone, with the reason recorded.</p>
      </div>
      <section className="steps" style={{ marginTop: 0 }}>
        {STEPS.map((s) => (
          <div className="card" key={s.n}>
            <div className="n">{s.n}</div>
            <h3>{s.t}</h3>
            <p className="small">{s.d}</p>
          </div>
        ))}
      </section>
    </>
  );
}
