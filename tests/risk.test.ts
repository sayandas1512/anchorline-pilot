import { describe, expect, it } from "vitest";
import { DEFAULT_RULES } from "../src/lib/config";
import { Book, Candidate, gate, pacedBar, sizeOrder, trimQty } from "../src/lib/risk";
import { addTradingDays } from "../src/lib/time";
import { multiplier, score, update } from "../src/lib/trust";

const book: Book = { equity: 100_000, cash: 100_000, heldSymbols: [], newTradesToday: 0 };
const good: Candidate = {
  symbol: "ACME", confidence: 0.75, sourceTrust: 0.6, eventTrust: 0.5, price: 50, prevClose: 49,
  dollarVolume: 100e6, spreadPct: 0.05, newsAgeHours: 2, hasUrl: true, tradable: true, compliesWithNotes: true,
};

describe("position size and cash (never above 10%, never out of cash)", () => {
  it("sizes a new buy at the entry size, under the 10% cap", () => {
    const { qty } = sizeOrder(50, book, DEFAULT_RULES);
    expect(qty * 50).toBeLessThanOrEqual(8_000);
    expect(qty * 50).toBeLessThan(10_000);
  });
  it("never spends the cash reserve", () => {
    const { qty } = sizeOrder(50, { ...book, cash: 16_000 }, DEFAULT_RULES);
    expect(16_000 - qty * 50).toBeGreaterThanOrEqual(15_000);
  });
  it("buys nothing when cash is at the reserve", () => {
    expect(sizeOrder(50, { ...book, cash: 15_000 }, DEFAULT_RULES).qty).toBe(0);
  });
  it("trims a position that grew past the cap", () => {
    expect(trimQty(10_500, 50, 100_000, DEFAULT_RULES)).toBeGreaterThan(0);
    expect(trimQty(8_000, 50, 100_000, DEFAULT_RULES)).toBe(0);
  });
});

describe("gate", () => {
  it("accepts a strong, fresh, liquid candidate", () => {
    expect(gate(good, book, DEFAULT_RULES, 0.6).ok).toBe(true);
  });
  it("rejects without a news link", () => {
    expect(gate({ ...good, hasUrl: false }, book, DEFAULT_RULES, 0.6).ok).toBe(false);
  });
  it("rejects a stock already held, or already up a lot", () => {
    expect(gate(good, { ...book, heldSymbols: ["ACME"] }, DEFAULT_RULES, 0.6).ok).toBe(false);
    expect(gate({ ...good, price: 53 }, book, DEFAULT_RULES, 0.6).ok).toBe(false);
  });
  it("respects pause, blocked symbols and Karthik's conditions", () => {
    expect(gate(good, book, { ...DEFAULT_RULES, tradingEnabled: false }, 0.6).ok).toBe(false);
    expect(gate(good, book, { ...DEFAULT_RULES, blockedSymbols: ["ACME"] }, 0.6).ok).toBe(false);
    expect(gate({ ...good, compliesWithNotes: false }, book, DEFAULT_RULES, 0.6).ok).toBe(false);
  });
  it("stops at the daily trade limit", () => {
    expect(gate(good, { ...book, newTradesToday: 6 }, DEFAULT_RULES, 0.6).ok).toBe(false);
  });
});

describe("pace never lowers the bar below the floor", () => {
  it("lowers the bar when behind, but not under the floor", () => {
    const bar = pacedBar(DEFAULT_RULES, 0, 20, 1, 0);
    expect(bar).toBeLessThan(DEFAULT_RULES.confidenceBar);
    expect(bar).toBeGreaterThanOrEqual(DEFAULT_RULES.confidenceFloor);
  });
});

describe("learning", () => {
  it("a loss lowers trust, a win raises it", () => {
    const [a1, b1] = update(2, 2, -3);
    expect(score(a1, b1)).toBeLessThan(0.5);
    const [a2, b2] = update(2, 2, 3);
    expect(score(a2, b2)).toBeGreaterThan(0.5);
    expect(multiplier(0.5)).toBeCloseTo(1);
  });
});

describe("three-trading-day exit date", () => {
  const days = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21"];
  it("bought Tuesday → sold by Thursday's close", () => {
    expect(addTradingDays(days, "2026-12-15", 2)).toBe("2026-12-17");
  });
});
