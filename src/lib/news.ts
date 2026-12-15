// News and filings collectors. Two independent public sources:
//  1. Alpaca News API (Benzinga feed): company press releases from Business Wire, GlobeNewswire,
//     PR Newswire, ACCESSWIRE, plus Benzinga's own newsroom. Tickers come tagged.
//  2. SEC EDGAR "current 8-K filings" Atom feed: regulator filings, mapped CIK → ticker with SEC's own list.
// Each item gets a `source` key; the system learns how far to trust each key.
import { XMLParser } from "fast-xml-parser";
import { alpaca } from "./alpaca";
import { env } from "./config";
import { q } from "./db";

export interface NewsItem {
  id: string;
  source: string;
  headline: string;
  summary: string;
  url: string;
  symbols: string[];
  publishedAt: string;
}

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@" });

// Recaps and market-colour pieces are reactions to news, not news. Skip them.
export const NOISE =
  /(stocks? (?:moving|to watch)|movers|top (?:gainers|losers)|pre-?market|after-?hours|mid-?day|market (?:wrap|update|clubhouse)|earnings (?:scheduled|preview|calendar)|options activity|whale|unusual options|short interest|52-week|price target|target price|analyst ratings?|upgrades? .* to|downgrades? .* to|top pick|maintains (?:buy|hold|sell)|why .* (?:shares|stock) (?:is|are) (?:trading|moving|falling|rising)|here's why|what's going on|trading higher|trading lower|shares are|class action|investor alert|shareholder alert|lawsuit filed|deadline reminder|investigation of)/i;

export function clean(s: unknown): string {
  return String(s ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The trust key for an item: the outlet that actually published it (from the link), so learning is per outlet.
 * Company press-release wires are labelled as such; everything else by its site name.
 */
export function sourceFromAuthor(author: string, url = ""): string {
  const a = `${author || ""} ${url}`.toLowerCase();
  if (/business ?wire/.test(a)) return "Business Wire (press release)";
  if (/globe ?newswire/.test(a)) return "GlobeNewswire (press release)";
  if (/pr ?newswire/.test(a)) return "PR Newswire (press release)";
  if (/accesswire|accessnewswire/.test(a)) return "ACCESSWIRE (press release)";
  if (/benzinga/.test(a)) return "Benzinga";
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    const known: Record<string, string> = {
      "marketscreener.com": "MarketScreener",
      "reuters.com": "Reuters",
      "cnbc.com": "CNBC",
      "seekingalpha.com": "Seeking Alpha",
      "fool.com": "Motley Fool",
      "investing.com": "Investing.com",
      "finance.yahoo.com": "Yahoo Finance",
      "sec.gov": "SEC filing (via news feed)",
    };
    for (const [d, name] of Object.entries(known)) if (host === d || host.endsWith(`.${d}`)) return name;
    return host || "Alpaca news feed";
  } catch {
    return "Alpaca news feed";
  }
}

async function fromAlpaca(since: Date): Promise<NewsItem[]> {
  const out: NewsItem[] = [];
  let token: string | null = null;
  for (let page = 0; page < 5; page++) {
    const params: Record<string, string> = {
      start: since.toISOString(),
      limit: "50",
      sort: "desc",
      include_content: "false",
      exclude_contentless: "true",
    };
    if (token) params.page_token = token;
    const r = await alpaca.news(params);
    for (const n of r.news ?? []) {
      const symbols = (n.symbols ?? []).filter((s) => /^[A-Z]{1,5}$/.test(s));
      if (!symbols.length || !n.url) continue;
      out.push({
        id: `alpaca-${n.id}`,
        source: sourceFromAuthor(n.author, n.url),
        headline: clean(n.headline),
        summary: clean(n.summary).slice(0, 600),
        url: n.url,
        symbols,
        publishedAt: n.created_at,
      });
    }
    token = r.next_page_token;
    if (!token) break;
  }
  return out;
}

// --- SEC ---------------------------------------------------------------------------------------
let cikMap: Map<number, string> | null = null;
async function cikToTicker(): Promise<Map<number, string>> {
  if (cikMap) return cikMap;
  const res = await fetch("https://www.sec.gov/files/company_tickers.json", {
    headers: { "User-Agent": env.secUserAgent },
    next: { revalidate: 86400 },
  });
  if (!res.ok) throw new Error(`SEC tickers ${res.status}`);
  const j = (await res.json()) as Record<string, { cik_str: number; ticker: string }>;
  cikMap = new Map();
  for (const v of Object.values(j)) if (!cikMap.has(v.cik_str)) cikMap.set(v.cik_str, v.ticker.replace("-", "."));
  return cikMap;
}

// 8-K items that usually carry price-moving news. Others (e.g. 5.07 vote results, 9.01 alone) are skipped.
const MATERIAL_ITEMS: Record<string, string> = {
  "1.01": "Material definitive agreement",
  "1.02": "Termination of a material agreement",
  "2.01": "Completed acquisition or disposal",
  "2.02": "Results of operations (earnings)",
  "2.05": "Restructuring / exit costs",
  "2.06": "Material impairment",
  "3.01": "Delisting notice",
  "4.02": "Non-reliance on prior financials",
  "5.02": "Executive / director change",
  "7.01": "Regulation FD disclosure",
  "8.01": "Other material events",
};

async function fromSec(since: Date): Promise<NewsItem[]> {
  const url =
    "https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=8-K&company=&dateb=&owner=include&start=0&count=100&output=atom";
  const res = await fetch(url, { headers: { "User-Agent": env.secUserAgent }, cache: "no-store" });
  if (!res.ok) throw new Error(`SEC feed ${res.status}`);
  const feed = xml.parse(await res.text());
  const entries = [feed?.feed?.entry ?? []].flat();
  const map = await cikToTicker();
  const out: NewsItem[] = [];
  for (const e of entries) {
    const title = clean(e.title); // "8-K - FORD MOTOR CO (0000037996) (Filer)"
    const m = title.match(/^8-K(?:\/A)? - (.+?) \((\d{10})\)/);
    if (!m) continue;
    const ticker = map.get(Number(m[2]));
    if (!ticker || !/^[A-Z]{1,5}(\.[A-Z])?$/.test(ticker)) continue;
    const updated = new Date(e.updated);
    if (updated < since) continue;
    const summary = clean(e.summary?.["#text"] ?? e.summary);
    const items = [...summary.matchAll(/Item (\d\.\d\d)/g)].map((x) => x[1]).filter((i) => MATERIAL_ITEMS[i]);
    if (!items.length) continue;
    const link = [e.link].flat().find((l: { "@href"?: string }) => l?.["@href"])?.["@href"] ?? "";
    const acc = String(e.id ?? "").split("=").pop() ?? link;
    out.push({
      id: `sec-${acc}`,
      source: "SEC 8-K filing",
      headline: `8-K: ${m[1]} — ${items.map((i) => `Item ${i} ${MATERIAL_ITEMS[i]}`).join("; ")}`,
      summary,
      url: link,
      symbols: [ticker],
      publishedAt: updated.toISOString(),
    });
  }
  return out;
}

/**
 * For an SEC filing, read the press release / main document text so the analyst sees what the filing says,
 * not only its item numbers.
 */
export async function fetchFilingText(indexUrl: string): Promise<string> {
  try {
    const res = await fetch(indexUrl, { headers: { "User-Agent": env.secUserAgent }, cache: "no-store" });
    if (!res.ok) return "";
    const html = await res.text();
    const docs = [...html.matchAll(/href="(\/Archives\/edgar\/data\/[^"]+\.htm)"/gi)].map((x) => x[1]);
    const pick = docs.find((d) => /ex-?99|ex991|pressrelease|press/i.test(d)) ?? docs.find((d) => !/index/i.test(d));
    if (!pick) return "";
    const doc = await fetch(`https://www.sec.gov${pick.replace(/^\/ix\?doc=/, "")}`, {
      headers: { "User-Agent": env.secUserAgent },
      cache: "no-store",
    });
    if (!doc.ok) return "";
    return clean(await doc.text()).slice(0, 3500);
  } catch {
    return "";
  }
}

export interface CollectResult {
  items: NewsItem[];
  errors: string[];
  counts: Record<string, number>;
}

/** Collect from all sources, drop noise, de-duplicate, and store new items. */
export async function collectNews(since: Date): Promise<CollectResult> {
  const errors: string[] = [];
  const settled = await Promise.allSettled([fromAlpaca(since), fromSec(since)]);
  const all: NewsItem[] = [];
  settled.forEach((s, i) => {
    if (s.status === "fulfilled") all.push(...s.value);
    else errors.push(`${["alpaca", "sec"][i]}: ${String(s.reason).slice(0, 200)}`);
  });
  const seen = new Set<string>();
  const items = all.filter((n) => {
    if (NOISE.test(n.headline)) return false;
    // Wide multi-ticker roundups are not "a specific news event" for one company.
    if (n.symbols.length > 3) return false;
    const key = `${n.symbols[0]}|${n.headline.toLowerCase().slice(0, 80)}`;
    if (seen.has(key) || seen.has(n.id)) return false;
    seen.add(key);
    seen.add(n.id);
    return true;
  });
  const counts: Record<string, number> = {};
  for (const n of items) counts[n.source] = (counts[n.source] ?? 0) + 1;
  // Store (ignore ones already stored).
  for (const n of items) {
    await q(
      `insert into news_items (id, source, url, headline, summary, symbols, published_at)
       values ($1,$2,$3,$4,$5,$6,$7) on conflict (id) do nothing`,
      [n.id, n.source, n.url, n.headline, n.summary, n.symbols, n.publishedAt],
    );
  }
  return { items, errors, counts };
}
