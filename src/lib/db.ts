// Thin Postgres access over Neon's serverless driver.
import { Pool, neon, types } from "@neondatabase/serverless";
import { env } from "./config";

// Return Postgres DATE columns as plain "YYYY-MM-DD" strings. By default they become JS Date objects at
// local midnight, which breaks string comparisons such as `today > exit_by_date` and shifts days by time zone.
types.setTypeParser(1082, (v: string) => v);

let _sql: ReturnType<typeof neon> | null = null;
function client() {
  if (!_sql) _sql = neon(env.databaseUrl);
  return _sql;
}

/** Run a parameterised query and return rows. */
export async function q<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  // Network blips happen (and a cold Neon compute can take a few seconds). Reads are retried on any network error;
  // writes only when the connection was never made, so a write is never applied twice.
  const isRead = /^\s*(select|with)\b/i.test(text);
  for (let attempt = 0; ; attempt++) {
    try {
      const rows = await client().query(text, params);
      return rows as T[];
    } catch (e) {
      const msg = `${String(e)} ${String((e as { sourceError?: { cause?: unknown } }).sourceError?.cause ?? "")}`;
      const neverConnected = /CONNECT_TIMEOUT|ECONNREFUSED|ENOTFOUND|EAI_AGAIN/i.test(msg);
      const network = neverConnected || /fetch failed|ECONNRESET|socket|terminated/i.test(msg);
      if (attempt >= 2 || !(neverConnected || (isRead && network))) throw e;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
}

export async function one<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await q<T>(text, params);
  return rows[0] ?? null;
}

export async function kvGet<T>(key: string): Promise<T | null> {
  const r = await one<{ value: T }>("select value from kv where key = $1", [key]);
  return r ? r.value : null;
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  await q(
    "insert into kv (key, value, updated_at) values ($1, $2, now()) on conflict (key) do update set value = excluded.value, updated_at = now()",
    [key, JSON.stringify(value)],
  );
}

/**
 * Run fn while holding a Postgres advisory lock, so two heartbeats never trade at the same time.
 * Uses a dedicated pooled connection because advisory locks are per-session.
 */
export async function withLock<T>(lockId: number, fn: () => Promise<T>): Promise<{ ran: boolean; result?: T }> {
  const pool = new Pool({ connectionString: env.databaseUrl });
  const conn = await pool.connect();
  try {
    const r = await conn.query("select pg_try_advisory_lock($1) as ok", [lockId]);
    if (!r.rows[0]?.ok) return { ran: false };
    try {
      return { ran: true, result: await fn() };
    } finally {
      await conn.query("select pg_advisory_unlock($1)", [lockId]);
    }
  } finally {
    conn.release();
    await pool.end();
  }
}

/** Mark a once-per-day phase as done. Returns false if it already ran today. */
export async function claimOnce(day: string, phase: string): Promise<boolean> {
  const rows = await q(
    "insert into runs (day, phase, status) values ($1, $2, 'running') on conflict do nothing returning id",
    [day, `once:${phase}`],
  );
  return rows.length > 0;
}

export async function finishOnce(day: string, phase: string, status: string, detail = ""): Promise<void> {
  await q("update runs set status = $3, detail = $4, finished_at = now() where day = $1 and phase = $2", [
    day,
    `once:${phase}`,
    status,
    detail.slice(0, 2000),
  ]);
}

export async function releaseOnce(day: string, phase: string): Promise<void> {
  await q("delete from runs where day = $1 and phase = $2", [day, `once:${phase}`]);
}

export async function logRun(phase: string, status: string, detail: string): Promise<void> {
  await q("insert into runs (day, phase, status, detail, finished_at) values (current_date, $1, $2, $3, now())", [
    phase,
    status,
    detail.slice(0, 4000),
  ]);
}
