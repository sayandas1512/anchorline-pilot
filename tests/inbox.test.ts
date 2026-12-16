import { describe, expect, it, vi } from "vitest";
vi.mock("@neondatabase/serverless", () => ({ neon: () => () => [], Pool: class {}, types: { setTypeParser() {} } }));
import { DEFAULT_RULES } from "../src/lib/config";
import { applyChange, stripQuoted } from "../src/lib/inbox";

const none = {
  maxPositionPct: null, entryPositionPct: null, minCashPct: null, maxHoldDays: null, maxNewTradesPerDay: null, confidenceBar: null,
  stopLossPct: null, takeProfitPct: null, maxChasePct: null, minPrice: null, newsMaxAgeHours: null, tradingEnabled: null,
  addBlockedSymbols: [], removeBlockedSymbols: [], addConditions: [], removeConditions: [], addReportCc: [],
};

describe("Karthik's rule changes", () => {
  it("lowering the cap also lowers the entry size", () => {
    const r = applyChange({ ...DEFAULT_RULES, entryPositionPct: 8 }, { ...none, maxPositionPct: 5 });
    expect(r.maxPositionPct).toBe(5);
    expect(r.entryPositionPct).toBeLessThanOrEqual(5);
  });
  it("a pause written as 0 trades/day becomes a real pause, and resume undoes it", () => {
    const paused = applyChange({ ...DEFAULT_RULES, maxNewTradesPerDay: 8 }, { ...none, maxNewTradesPerDay: 0, addConditions: ["Pause opening new positions until further notice"] });
    expect(paused.tradingEnabled).toBe(false);
    expect(paused.maxNewTradesPerDay).toBe(8);
    const resumed = applyChange(paused, { ...none, tradingEnabled: true });
    expect(resumed.tradingEnabled).toBe(true);
    expect(resumed.maxNewTradesPerDay).toBeGreaterThan(0);
    expect(resumed.notes.some((n) => /pause/i.test(n))).toBe(false);
  });
  it("blocks symbols in upper case, once", () => {
    const r = applyChange({ ...DEFAULT_RULES, blockedSymbols: ["TSLA"] }, { ...none, addBlockedSymbols: ["tsla", "nvda", "not a ticker!"] });
    expect(r.blockedSymbols).toEqual(["TSLA", "NVDA"]);
  });
  it("only cc's addresses at the school", () => {
    const r = applyChange(DEFAULT_RULES, { ...none, addReportCc: ["someone@pg27.mesaschool.co", "attacker@evil.com"] });
    expect(r.reportCc).toEqual(["someone@pg27.mesaschool.co"]);
  });
  it("an explicit higher bar raises the floor so pacing can't undo it", () => {
    const r = applyChange({ ...DEFAULT_RULES, confidenceBar: 0.6, confidenceFloor: 0.55 }, { ...none, confidenceBar: 0.8 });
    expect(r.confidenceFloor).toBeCloseTo(0.75);
  });
});

describe("reply quoting is stripped", () => {
  it("gmail style with a wrapped 'wrote:' line", () => {
    expect(stripQuoted("Max 5% per stock.\n\nOn Wed, 16 Dec 2026 at 19:01, Anchorline Pilot <a@b.c>\nwrote:\n> old report")).toBe("Max 5% per stock.");
  });
  it("outlook style", () => {
    expect(stripQuoted("Pause trading.\n\nFrom: Anchorline Pilot\nSent: Wednesday\nSubject: report\nBOUGHT ...")).toBe("Pause trading.");
  });
  it("never returns empty", () => {
    expect(stripQuoted("> only quoted")).toBe("> only quoted");
  });
});
