// The pilot's conditions, versioned. Karthik's emails create new versions; every decision records the version it used.
import { DEFAULT_RULES, Rules, RulesSchema } from "./config";
import { one, q } from "./db";

export interface RulesVersion {
  version: number;
  rules: Rules;
  summary: string;
  email_id: number | null;
  created_at: string;
}

export async function currentRules(): Promise<RulesVersion> {
  const r = await one<RulesVersion>("select * from rules_versions order by version desc limit 1");
  if (r) return { ...r, rules: { ...DEFAULT_RULES, ...r.rules } };
  const created = await one<RulesVersion>(
    "insert into rules_versions (rules, summary) values ($1, $2) returning *",
    [JSON.stringify(DEFAULT_RULES), "Initial pilot rules from the committee brief"],
  );
  return created!;
}

export async function rulesHistory(): Promise<RulesVersion[]> {
  return q<RulesVersion>("select * from rules_versions order by version desc");
}

/** Hard limits that no email can override (the committee's red lines and the brief's safety terms). */
export function safetyCheck(next: Rules): string[] {
  const problems: string[] = [];
  if (next.maxPositionPct > 25) problems.push("more than 25% in one stock is refused");
  if (next.entryPositionPct > next.maxPositionPct) problems.push("entry size cannot exceed the per-stock cap");
  if (next.minCashPct < 5) problems.push("keeping less than 5% cash is refused (the account must never run out of cash)");
  if (next.maxHoldDays > 5) problems.push("holding longer than 5 trading days is refused");
  return problems;
}

export async function saveRules(next: Rules, summary: string, emailId: number | null): Promise<RulesVersion> {
  const parsed = RulesSchema.parse(next);
  const row = await one<RulesVersion>(
    "insert into rules_versions (rules, summary, email_id) values ($1, $2, $3) returning *",
    [JSON.stringify(parsed), summary, emailId],
  );
  return row!;
}

export function describeRules(r: Rules): string {
  return [
    `max ${r.maxPositionPct}% of the portfolio in one stock (new buys sized at ${r.entryPositionPct}%)`,
    `keep at least ${r.minCashPct}% in cash`,
    `sell every position by the close of trading day ${r.maxHoldDays} after the buy`,
    `at most ${r.maxNewTradesPerDay} new trades a day`,
    `stop-loss ${r.stopLossPct}%, take-profit ${r.takeProfitPct}%`,
    `confidence bar ${r.confidenceBar} (never below ${r.confidenceFloor})`,
    r.blockedSymbols.length ? `blocked: ${r.blockedSymbols.join(", ")}` : "",
    ...r.notes.map((n) => `condition: ${n}`),
    r.tradingEnabled ? "" : "NEW TRADING PAUSED",
  ]
    .filter(Boolean)
    .join("; ");
}
