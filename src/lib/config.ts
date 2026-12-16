// Environment and default pilot rules.
import { z } from "zod";

export const env = {
  alpacaKey: process.env.ALPACA_API_KEY_ID ?? "",
  alpacaSecret: process.env.ALPACA_API_SECRET_KEY ?? "",
  geminiKey: process.env.GEMINI_API_KEY ?? "",
  geminiModel: process.env.GEMINI_MODEL || "gemini-3.5-flash",
  // USD per 1M tokens, used for the daily running-cost figure (paid-tier list price; free tier bills $0).
  geminiInPrice: Number(process.env.GEMINI_PRICE_IN ?? 0.3),
  geminiOutPrice: Number(process.env.GEMINI_PRICE_OUT ?? 2.5),
  databaseUrl: process.env.DATABASE_URL ?? "",
  gmailUser: process.env.GMAIL_USER ?? "",
  gmailPass: (process.env.GMAIL_APP_PASSWORD ?? "").replace(/\s+/g, ""),
  // Optional no-password route: a Google Apps Script web app in the Gmail account (see bridge/gmail-bridge.gs).
  gmailBridgeUrl: process.env.GMAIL_BRIDGE_URL ?? "",
  gmailBridgeSecret: process.env.GMAIL_BRIDGE_SECRET ?? "",
  reportTo: process.env.REPORT_TO || "squad_1@pg27.mesaschool.co",
  // Which mail the system reads (the mailbox may be a personal one):
  //  - INBOX_ADDRESS set to a plus-address (name+anchorline@gmail.com): every email sent TO it, from any sender, and nothing else.
  //  - otherwise: only emails FROM this domain or its subdomains.
  allowedSenderDomain: (process.env.ALLOWED_SENDER_DOMAIN || "mesaschool.co").toLowerCase(),
  inboxAddress: (process.env.INBOX_ADDRESS || "").toLowerCase(),
  commandFrom: (process.env.COMMAND_FROM || "squad_1@pg27.mesaschool.co").toLowerCase(),
  secUserAgent: process.env.SEC_USER_AGENT || "AnchorlinePilot research-bot@example.com",
  cronSecret: process.env.CRON_SECRET ?? "",
  appUrl: (process.env.APP_URL || "").replace(/\/$/, ""),
  pilotStart: process.env.PILOT_START || "2026-12-14",
  pilotEnd: process.env.PILOT_END || "2026-12-18",
  tradingEnabled: (process.env.TRADING_ENABLED ?? "true") !== "false",
};

// The paper endpoint is hard-coded on purpose: this build must never touch a live account.
export const ALPACA_TRADING = "https://paper-api.alpaca.markets";
export const ALPACA_DATA = "https://data.alpaca.markets";

export const RulesSchema = z.object({
  maxPositionPct: z.number().min(1).max(25),      // hard cap per stock, % of equity
  entryPositionPct: z.number().min(0.5).max(25),  // size used for a new buy, % of equity
  minCashPct: z.number().min(5).max(95),          // cash kept aside at all times, % of equity
  maxHoldDays: z.number().int().min(1).max(5),    // sold by the close of this trading day after entry
  maxNewTradesPerDay: z.number().int().min(0).max(10),
  confidenceFloor: z.number().min(0.4).max(0.95), // bar never goes below this
  confidenceBar: z.number().min(0.4).max(0.95),   // normal bar for score
  stopLossPct: z.number().min(0.5).max(15),
  takeProfitPct: z.number().min(0.5).max(40),
  maxChasePct: z.number().min(0.5).max(20),       // skip if already up this much since the prior close
  newsMaxAgeHours: z.number().min(1).max(72),
  minPrice: z.number().min(1).max(1000),
  minDollarVolume: z.number().min(1e6).max(1e9),
  blockedSymbols: z.array(z.string()),
  notes: z.array(z.string()),                     // free-text conditions from Karthik; applied to every decision
  reportCc: z.array(z.string()),
  tradingEnabled: z.boolean(),
});
export type Rules = z.infer<typeof RulesSchema>;

export const DEFAULT_RULES: Rules = {
  maxPositionPct: 10,
  entryPositionPct: 8,
  minCashPct: 15,
  maxHoldDays: 3,
  maxNewTradesPerDay: 6,
  confidenceFloor: 0.55,
  confidenceBar: 0.62,
  stopLossPct: 4,
  takeProfitPct: 8,
  maxChasePct: 4,
  newsMaxAgeHours: 18,
  minPrice: 5,
  minDollarVolume: 20_000_000,
  blockedSymbols: [],
  notes: [],
  reportCc: [],
  tradingEnabled: true,
};

export const PILOT_CAPITAL = 100_000;
export const TARGET_COMPLETED_TRADES = 20;
