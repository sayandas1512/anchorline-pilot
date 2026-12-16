import { fmtIST } from "@/lib/time";

export const usd = (n: number, dp = 0) =>
  `${n < 0 ? "-" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;
export const pct = (n: number, dp = 2) => `${n >= 0 ? "+" : ""}${n.toFixed(dp)}%`;
export const cls = (n: number) => (n > 0 ? "up" : n < 0 ? "down" : "");

export function Stat({ k, v, d, tone }: { k: string; v: string; d?: string; tone?: string }) {
  return (
    <div className="card stat">
      <div className="k">{k}</div>
      <div className={`v ${tone ?? ""}`}>{v}</div>
      {d ? <div className="d">{d}</div> : null}
    </div>
  );
}

export function When({ at }: { at: string | null | undefined }) {
  if (!at) return <span className="small">–</span>;
  return <span className="small">{fmtIST(at)} IST</span>;
}

/** Simple SVG equity curve with the $100k baseline. */
export function EquityChart({ points, base = 100_000 }: { points: { ts: string; equity: number }[]; base?: number }) {
  if (points.length < 2)
    return <p className="small">The equity curve appears once the system has recorded a few snapshots during market hours.</p>;
  const W = 900;
  const H = 220;
  const pad = 36;
  const xs = points.map((p) => new Date(p.ts).getTime());
  const ys = points.map((p) => p.equity);
  const minY = Math.min(base, ...ys) * 0.998;
  const maxY = Math.max(base, ...ys) * 1.002;
  const x = (t: number) => pad + ((t - xs[0]) / Math.max(1, xs[xs.length - 1] - xs[0])) * (W - pad * 2);
  const y = (v: number) => H - pad + 10 - ((v - minY) / (maxY - minY)) * (H - pad * 1.5);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(xs[i]).toFixed(1)},${y(p.equity).toFixed(1)}`).join(" ");
  const last = ys[ys.length - 1];
  const color = last >= base ? "var(--up)" : "var(--down)";
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Portfolio equity over time">
      <line x1={pad} x2={W - pad} y1={y(base)} y2={y(base)} stroke="rgba(47,50,67,.3)" strokeDasharray="4 4" />
      <text x={W - pad} y={y(base) - 6} textAnchor="end" fontSize="11" fill="#6b737a">
        $100,000 start
      </text>
      <text x={pad} y={14} fontSize="11" fill="#6b737a">
        {usd(maxY)}
      </text>
      <text x={pad} y={H - 6} fontSize="11" fill="#6b737a">
        {usd(minY)}
      </text>
      <path className="draw" pathLength={1} d={d} fill="none" stroke={color} strokeWidth="1.6" />
      <circle cx={x(xs[xs.length - 1])} cy={y(last)} r="4" fill={color} />
    </svg>
  );
}

export function StatusChip({ s }: { s: string }) {
  const tone = s === "closed" ? "" : s === "open" ? "ok" : s === "closing" || s === "pending" ? "warn" : "";
  return <span className={`chip ${tone}`}>{s}</span>;
}
