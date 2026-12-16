/** Line-art graphics drawn in SVG (no image downloads). Animation lives in globals.css. */

/** Topographic contour lines, like a nautical chart: concentric wobbly rings around two "peaks". */
export function Topo({ className = "" }: { className?: string }) {
  const ring = (cx: number, cy: number, r: number, k: number) => {
    const pts: string[] = [];
    const n = 48;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const wob = 1 + 0.09 * Math.sin(a * 3 + k) + 0.05 * Math.sin(a * 5 - k * 1.7) + 0.03 * Math.cos(a * 7 + k * 0.6);
      pts.push(`${(cx + Math.cos(a) * r * wob * 1.35).toFixed(1)},${(cy + Math.sin(a) * r * wob).toFixed(1)}`);
    }
    return `M${pts.join(" L")}Z`;
  };
  const a = Array.from({ length: 14 }, (_, i) => ring(1180, 120, 40 + i * 46, i * 0.45));
  const b = Array.from({ length: 10 }, (_, i) => ring(160, 620, 30 + i * 52, 2 + i * 0.5));
  return (
    <svg className={`topo ${className}`} viewBox="0 0 1440 760" preserveAspectRatio="xMidYMid slice" aria-hidden fill="none">
      <g className="topo-a">
        {a.map((d, i) => (
          <path key={i} d={d} pathLength={1} style={{ animationDelay: `${i * 70}ms` }} />
        ))}
      </g>
      <g className="topo-b">
        {b.map((d, i) => (
          <path key={i} d={d} pathLength={1} style={{ animationDelay: `${300 + i * 70}ms` }} />
        ))}
      </g>
    </svg>
  );
}

/** A thin ring that draws itself around a big number (the "55%" device). */
export function Ring() {
  return (
    <svg className="ring-draw" viewBox="0 0 100 100" aria-hidden fill="none">
      <circle cx="50" cy="50" r="48" pathLength={1} />
    </svg>
  );
}

/** News → judgement → trade: a signal line that travels across the hero. */
export function Signal() {
  return (
    <svg className="signal" viewBox="0 0 600 120" aria-hidden fill="none">
      <path className="base" d="M0 90 C 80 90, 110 40, 170 52 S 260 96, 320 70 S 420 18, 470 34 S 560 60, 600 30" />
      <path className="pulse" pathLength={1} d="M0 90 C 80 90, 110 40, 170 52 S 260 96, 320 70 S 420 18, 470 34 S 560 60, 600 30" />
      {[
        [170, 52, "NEWS"],
        [320, 70, "JUDGE"],
        [470, 34, "TRADE"],
      ].map(([x, y, t], i) => (
        <g key={t as string} className="node" style={{ animationDelay: `${0.9 + i * 0.5}s` }}>
          <circle cx={x as number} cy={y as number} r="4" />
          <circle className="halo" cx={x as number} cy={y as number} r="10" />
          <text x={(x as number) + 12} y={(y as number) - 12}>
            {t}
          </text>
        </g>
      ))}
    </svg>
  );
}
