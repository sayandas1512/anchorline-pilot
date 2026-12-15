// Alpaca PAPER trading + market data + news. Only paper-api.alpaca.markets is ever called for trading.
import { ALPACA_DATA, ALPACA_TRADING, env } from "./config";

function headers() {
  return {
    "APCA-API-KEY-ID": env.alpacaKey,
    "APCA-API-SECRET-KEY": env.alpacaSecret,
    "Content-Type": "application/json",
  };
}

async function call<T>(base: string, path: string, init: RequestInit = {}, params?: Record<string, string>): Promise<T> {
  const url = new URL(base + path);
  if (params) for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") url.searchParams.set(k, v);
  const res = await fetch(url, { ...init, headers: { ...headers(), ...(init.headers ?? {}) }, cache: "no-store" });
  const text = await res.text();
  if (!res.ok) throw new Error(`Alpaca ${init.method ?? "GET"} ${path} ${res.status}: ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : null) as T;
}

export interface Account {
  equity: string;
  last_equity: string;
  cash: string;
  buying_power: string;
  long_market_value: string;
  status: string;
  trading_blocked: boolean;
  multiplier: string;
  shorting_enabled: boolean;
}
export interface Position {
  symbol: string;
  qty: string;
  avg_entry_price: string;
  current_price: string;
  market_value: string;
  unrealized_plpc: string;
  unrealized_pl: string;
}
export interface Order {
  id: string;
  client_order_id: string;
  symbol: string;
  side: "buy" | "sell";
  type: string;
  qty: string | null;
  filled_qty: string;
  filled_avg_price: string | null;
  status: string;
  created_at: string;
  filled_at: string | null;
  order_class?: string;
  legs?: Order[] | null;
}
export interface Snapshot {
  latestTrade?: { p: number; t: string };
  latestQuote?: { ap: number; bp: number };
  dailyBar?: { o: number; c: number; v: number; h: number; l: number };
  prevDailyBar?: { c: number; v: number };
}
export interface Asset {
  symbol: string;
  tradable: boolean;
  status: string;
  exchange: string;
  class: string;
  name: string;
}

export const alpaca = {
  account: () => call<Account>(ALPACA_TRADING, "/v2/account"),
  configure: (body: Record<string, unknown>) =>
    call<Record<string, unknown>>(ALPACA_TRADING, "/v2/account/configurations", { method: "PATCH", body: JSON.stringify(body) }),
  configuration: () => call<Record<string, unknown>>(ALPACA_TRADING, "/v2/account/configurations"),
  clock: () => call<{ is_open: boolean; next_open: string; next_close: string; timestamp: string }>(ALPACA_TRADING, "/v2/clock"),
  calendar: (start: string, end: string) =>
    call<{ date: string; open: string; close: string }[]>(ALPACA_TRADING, "/v2/calendar", {}, { start, end }),
  positions: () => call<Position[]>(ALPACA_TRADING, "/v2/positions"),
  asset: (symbol: string) => call<Asset>(ALPACA_TRADING, `/v2/assets/${encodeURIComponent(symbol)}`),
  orders: (params: Record<string, string>) => call<Order[]>(ALPACA_TRADING, "/v2/orders", {}, params),
  order: (id: string) => call<Order>(ALPACA_TRADING, `/v2/orders/${id}`, {}, { nested: "true" }),
  orderByClientId: (cid: string) =>
    call<Order>(ALPACA_TRADING, "/v2/orders:by_client_order_id", {}, { client_order_id: cid }),
  submit: (body: Record<string, unknown>) =>
    call<Order>(ALPACA_TRADING, "/v2/orders", { method: "POST", body: JSON.stringify(body) }),
  cancel: (id: string) => call<null>(ALPACA_TRADING, `/v2/orders/${id}`, { method: "DELETE" }),
  closePosition: (symbol: string) =>
    call<Order>(ALPACA_TRADING, `/v2/positions/${encodeURIComponent(symbol)}`, { method: "DELETE" }),
  portfolioHistory: (params: Record<string, string>) =>
    call<{ timestamp: number[]; equity: (number | null)[]; profit_loss_pct: (number | null)[] }>(
      ALPACA_TRADING,
      "/v2/account/portfolio/history",
      {},
      params,
    ),
  snapshots: async (symbols: string[]) => {
    if (!symbols.length) return {} as Record<string, Snapshot>;
    return call<Record<string, Snapshot>>(ALPACA_DATA, "/v2/stocks/snapshots", {}, {
      symbols: symbols.join(","),
      feed: "iex",
    });
  },
  news: (params: Record<string, string>) =>
    call<{ news: AlpacaNews[]; next_page_token: string | null }>(ALPACA_DATA, "/v1beta1/news", {}, params),
};

export interface AlpacaNews {
  id: number;
  headline: string;
  author: string;
  created_at: string;
  summary: string;
  url: string;
  symbols: string[];
  source: string;
}

/** Safety settings applied before any trading: cash-only (no margin) and no shorting. */
export async function enforceAccountSafety(): Promise<string> {
  const cfg = await alpaca.configuration();
  if (cfg.max_margin_multiplier === "1" && cfg.no_shorting === true) return "already cash-only, no shorting";
  await alpaca.configure({ max_margin_multiplier: "1", no_shorting: true });
  return "set to cash-only (margin multiplier 1) and no shorting";
}
