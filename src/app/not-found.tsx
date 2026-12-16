export default function NotFound() {
  return (
    <section className="card" style={{ marginTop: 40, maxWidth: 640 }}>
      <span className="eyebrow">404</span>
      <h1 style={{ marginTop: 12 }}>This page doesn&apos;t exist.</h1>
      <p className="sub">
        The dashboard has five views. The family view is one representative family (family 07); families are numbered 01 to 14.
      </p>
      <a className="btn white" href="/">
        Back to the overview <span className="dot" aria-hidden>›</span>
      </a>
    </section>
  );
}
