// New York and India time helpers. The engine reasons in New York time (the market's clock).

export function nyParts(d = new Date()) {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    weekday: "short",
  });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  const hour = Number(p.hour) % 24;
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    hour,
    minute: Number(p.minute),
    minutes: hour * 60 + Number(p.minute),
    weekday: p.weekday as string,
  };
}

export function nyDate(d = new Date()): string {
  return nyParts(d).date;
}

export function fmtIST(d: Date | string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(d));
}

export function fmtNY(d: Date | string): string {
  return (
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(d)) + " ET"
  );
}

export function hm(h: number, m: number): number {
  return h * 60 + m;
}

/** Trading days (YYYY-MM-DD, ascending) strictly after `from`, up to and including `count` of them. */
export function nextTradingDays(days: string[], from: string, count: number): string[] {
  return days.filter((d) => d > from).slice(0, count);
}

/** The trading day `n` sessions after `from` (n=0 → from itself). Falls back to the last known day. */
export function addTradingDays(days: string[], from: string, n: number): string {
  if (n <= 0) return from;
  const after = days.filter((d) => d > from);
  return after[n - 1] ?? after[after.length - 1] ?? from;
}

/** Number of sessions from `from` to `to` inclusive of `to`, exclusive of `from` (same day → 0). */
export function sessionsBetween(days: string[], from: string, to: string): number {
  return days.filter((d) => d > from && d <= to).length;
}
