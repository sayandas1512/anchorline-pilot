"use client";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <section className="card" style={{ marginTop: 40, maxWidth: 680 }}>
      <span className="eyebrow">Temporarily unavailable</span>
      <h1 style={{ marginTop: 12 }}>The live data didn&apos;t load this time.</h1>
      <p className="sub">
        One of the data services (the broker&apos;s paper API or the database) didn&apos;t answer in time. The trading system runs
        separately on a schedule and is not affected. Please try again.
      </p>
      <button className="btn white" onClick={() => reset()}>
        Try again <span className="dot" aria-hidden>›</span>
      </button>
    </section>
  );
}
