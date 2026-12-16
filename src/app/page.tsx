import { Fragment } from "react";
import { Ring, Signal, Topo } from "@/components/Art";
import { Count } from "@/components/Motion";
import { cls, When } from "@/components/ui";
import { overview } from "@/lib/data";

export const dynamic = "force-dynamic";

const STEPS = [
  { t: "Read the news", d: "Every few minutes in US market hours: company press releases, SEC 8-K filings and market news, with every link kept." },
  { t: "Judge the event", d: "An AI analyst asks whether a specific, fresh event should move the stock in one to three days. Learned trust in the source weighs in." },
  { t: "Trade within the rules", d: "Only above the bar: no stock over 10%, at least 15% in cash, no margin or shorting, and every position sold within three trading days." },
  { t: "Learn and report", d: "Each closed trade updates how far its source is trusted. Karthik gets an email before every US open, quiet days included." },
];

const VIEWS = [
  { href: "/karthik", who: "Karthik · investment head", t: "The full picture", d: "Every trade with its reason and news link, rejected ideas, source trust, rule changes from email, and the daily running cost." },
  { href: "/family/07", who: "Client family", t: "Your family's share", d: "One family's value, gain or loss, and what the fund did, in plain words." },
  { href: "/owner", who: "Mr Anand · owner", t: "Overall summary", d: "How the portfolio is doing against the S&P 500, in four numbers and one chart." },
  { href: "/audit", who: "Committee", t: "Rule checks", d: "Live pass/fail proof of every rule: position size, cash, holding period, reasons and links." },
];

const RULES = [
  "Every trade starts from a specific news event",
  "No stock above 10% of the portfolio",
  "At least 15% always kept in cash",
  "Sold within three trading days",
  "A written reason and a link for every trade",
  "Rule changes taken from Karthik's email",
  "A report before every US open",
];

function Words({ text, delay = 0 }: { text: string; delay?: number }) {
  return (
    <>
      {text.split(" ").map((w, i) => (
        <Fragment key={i}>
          <span className="w">
            <span style={{ animationDelay: `${delay + i * 90}ms` }}>{w}</span>
          </span>{" "}
        </Fragment>
      ))}
    </>
  );
}

export default async function Home() {
  const o = await overview();
  const stale = !o.lastTick || Date.now() - new Date(o.lastTick).getTime() > 75 * 60_000;
  return (
    <>
      <section className="hero bleed on-dark">
        <Topo />
        <Signal />
        <div>
          <span className={`tag ${stale ? "stale" : ""}`}>
            <i /> {stale ? "Waiting for the next scheduled run" : "System running on its own"}
          </span>
          <h1>
            <Words text="News in. Careful trades out." delay={150} />
          </h1>
          <p className="lead">
            An autonomous pilot that reads the news, makes explainable paper trades in US stocks, follows Karthik&apos;s rule
            changes by email, and learns which sources to trust. Pilot window {o.pilotStart} to {o.pilotEnd}.
          </p>
          <div className="ctas">
            <a className="btn solid" href="/karthik">
              See every trade <span className="dot" aria-hidden>→</span>
            </a>
            <a className="btn" href="#how">
              How it works
            </a>
          </div>
        </div>
        <div className="hero-stats">
          <div style={{ animationDelay: "1.1s" }}>
            <div className="k">Portfolio</div>
            <div className={`v ${cls(o.pnl)}`}>
              <Count value={o.equity} kind="usd" />
            </div>
            <div className="d">
              {o.pnlPct >= 0 ? "+" : ""}
              {o.pnlPct.toFixed(2)}% since the $100,000 start
            </div>
          </div>
          <div style={{ animationDelay: "1.2s" }}>
            <div className="k">Completed trades</div>
            <div className="v">
              <Count value={o.completed} /> <span className="of">/ {o.target}</span>
            </div>
            <div className="d">{o.open} open now</div>
          </div>
          <div style={{ animationDelay: "1.3s" }}>
            <div className="k">Cash kept aside</div>
            <div className="v">
              <Count value={o.cashPct} kind="pct" />
            </div>
            <div className="d">never below {o.rules.rules.minCashPct}%</div>
          </div>
          <div style={{ animationDelay: "1.4s" }}>
            <div className="k">Rules in force</div>
            <div className="v">v{o.rules.version}</div>
            <div className="d">
              last run <When at={o.lastTick} />
            </div>
          </div>
        </div>
      </section>

      <section className="ticker" aria-label="The fund's standing rules">
        <div className="track">
          {[...RULES, ...RULES].map((r, i) => (
            <span key={i} aria-hidden={i >= RULES.length}>
              {r}
            </span>
          ))}
        </div>
      </section>

      <section className="intro">
        <div data-rv>
          <span className="eyebrow">What the pilot does</span>
          <h2>It reads every filing and headline, and trades only when a specific event gives it a reason.</h2>
        </div>
        <div data-rv data-rv-delay="150">
          <p>
            Anchorline Capital manages money for 14 families. This pilot runs a <b>$100,000 paper account</b> for one week and
            decides for itself, from the news, what to buy and when to sell, writing down <b>why, with a link</b>, every time.
          </p>
          <p>Most news is read and then left alone, with the reason recorded. A trade without a good reason is worse than no trade.</p>
          <a className="btn white" href="/audit" style={{ marginTop: 14 }}>
            See the rule checks <span className="dot" aria-hidden>→</span>
          </a>
        </div>
      </section>

      <section className="figure-band bleed on-dark" aria-label="Limits the system enforces">
        <Topo />
        <div className="fig" data-rv>
          <span className="eyebrow">Per stock, at most</span>
          <div className="numwrap">
            <Ring />
            <div className="num">{o.rules.rules.maxPositionPct}%</div>
          </div>
          <span className="cap">of the portfolio in any one company</span>
        </div>
        <div className="fig" data-rv data-rv-delay="150">
          <span className="eyebrow">Held for at most</span>
          <div className="numwrap">
            <Ring />
            <div className="num">{o.rules.rules.maxHoldDays}</div>
          </div>
          <span className="cap">trading days, then sold</span>
        </div>
        <div className="fig" data-rv data-rv-delay="300">
          <span className="eyebrow">Cash, at least</span>
          <div className="numwrap">
            <Ring />
            <div className="num">{o.rules.rules.minCashPct}%</div>
          </div>
          <span className="cap">so the account never runs out</span>
        </div>
      </section>

      <section className="panel" id="how">
        <div className="panel-head">
          <div data-rv>
            <span className="eyebrow">The process</span>
            <h2>How a trade happens</h2>
          </div>
          <p data-rv data-rv-delay="120">
            Four steps, every few minutes, on a schedule. Nobody has to press a button.
          </p>
        </div>
        <ol className="numlist">
          {STEPS.map((s, i) => (
            <li key={s.t} data-rv data-rv-delay={String(i * 90)}>
              <div className="row">
                <span className="n">0{i + 1}.</span>
                <div>
                  <h3>{s.t}</h3>
                  <p>{s.d}</p>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="panel">
        <div className="panel-head">
          <div data-rv>
            <span className="eyebrow">Dashboards</span>
            <h2>Four views, one portfolio</h2>
          </div>
          <p data-rv data-rv-delay="120">
            Each person at Anchorline sees what they need, from every reason and cost to a single family&apos;s share.
          </p>
        </div>
        <ul className="numlist">
          {VIEWS.map((v, i) => (
            <li key={v.href} data-rv data-rv-delay={String(i * 90)}>
              <a className="row" href={v.href}>
                <span className="n">0{i + 1}.</span>
                <div>
                  <span className="who">{v.who}</span>
                  <h3>{v.t}</h3>
                  <p>{v.d}</p>
                </div>
                <span className="arrow" aria-hidden>
                  →
                </span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className="closing">
        <div data-rv>
          <h2>Have a question about a trade?</h2>
          <a className="btn" href="/karthik">
            Open the trade log <span className="dot" aria-hidden>→</span>
          </a>
        </div>
        <div className="meta" data-rv data-rv-delay="150">
          <div>
            <span className="eyebrow">Ask the pilot</span>
            <span>Use the assistant in the corner. It answers from the live records.</span>
          </div>
          <div>
            <span className="eyebrow">Rule changes</span>
            <span>Taken from the investment head&apos;s email, applied within minutes.</span>
          </div>
        </div>
      </section>
    </>
  );
}
