# Anchorline Capital: News-Driven Pilot

An autonomous system that reads company press releases and SEC filings, makes careful, explainable **paper** trades in
US stocks (Alpaca paper account, $100,000 of pretend money), emails a report before every US market open, follows changes
to the pilot's conditions sent by email, learns which news sources to trust, and shows everything on a live dashboard.
It runs on every US trading day from 14 to 18 December 2026 with nobody at the keyboard.

> Paper trading only. Trading calls go only to `paper-api.alpaca.markets`, and the account is set to cash-only with
> shorting disabled. A learning exercise, not investment advice.

## Stack

| Layer | Tool |
|---|---|
| App, API, dashboard | Next.js 16 (App Router) on **Vercel** |
| Database | **Neon** Postgres (`@neondatabase/serverless`), schema in `db/schema.sql` |
| AI | **Gemini** (`@google/genai`), JSON output checked with **Zod**; every call's tokens priced and logged |
| Broker and data | **Alpaca** paper: trading, market data snapshots, News API (Benzinga feed) |
| Filings | **SEC EDGAR** current 8-K feed + CIK→ticker map, with the press-release exhibit read for context |
| Email | The bot's **Gmail**: SMTP to send (nodemailer), IMAP to read (imapflow + mailparser) |
| Schedulers | **GitHub Actions** (10-min heartbeat + 5-min market-session loop), **Vercel cron** backups, optional cron-job.org |

## How one "tick" works (`src/lib/engine.ts`)

```
Schedulers ──► POST /api/tick (Bearer CRON_SECRET) ──► Postgres advisory lock (no double runs)
 1 Inbox      read new mail → Gemini classifies → Karthik's rule change → checked → new rules version → reply
 2 Safety     once a day: account set to cash-only (margin multiplier 1) and no shorting
 3 Reconcile  fills → open trades (+ protective stop order) · positions gone → close trade, record P&L
 4 Learn      each closed trade updates trust in its news source and its event type
 5 Exits      take-profit · stop-loss · planned exit at the close of trading day 3 · position over the cap · Friday flatten
 6 Scan       Alpaca News + SEC 8-K → drop noise → live prices → screen → Gemini analyst → risk gate → size → order
 7 Report     daily email 08:15–09:30 New York (≈ 18:45–20:00 IST), final summary after Friday's close
```

## The pilot's rules and where they are enforced

| Rule | Where |
|---|---|
| Every position opened because of a specific news event | `trades.news_id` is NOT NULL; analyst may only pick from stored news items (`analyst.ts`), the gate needs a link (`risk.ts`) |
| Sold within three trading days | `exit_by_date` = entry day + 2 sessions; planned sell from 15:30 ET that day (`engine.ts › manageExits`); GTC stop order as a backstop |
| No stock above 10% of the portfolio | buys sized at 8% (`sizeOrder`), sold if a holding drifts near the cap |
| Never run out of cash | broker set to cash-only and no shorting; buys use cash only and keep 15% aside (`sizeOrder`) |
| ≥ 20 completed trades, but no trade without a good reason | up to 6 new trades a day; the bar drops slightly when behind pace but never below 0.55 (`pacedBar`) |
| Written, checkable reason with the news it came from | `trades.reason`, `risk`, `source`, `news_url`, `headline`, shown on `/karthik` and in every email |
| Learns from closed trades | `trust.ts`: Beta(α, β) per source and per event type; multiplies the next trades' confidence by 0.6–1.4 |
| Follows changes emailed by Karthik | `inbox.ts`: only `COMMAND_FROM` may change rules; Zod- and range-checked; saved as a new `rules_versions` row; reply confirms |
| Ignores other or unsafe emails | unauthorised senders are logged, not answered; live money, margin, shorting, sharing keys, >25% in a stock are refused |

## Dashboard

| Page | For |
|---|---|
| `/` | Overview and system heartbeat |
| `/karthik` | Every trade with reason and news link, open positions, rejected ideas, source trust, rule history, email log, **cost per day** |
| `/family/07` | One client family's share (units of the pooled fund), in plain words. Any of `/family/01` … `/family/14` works |
| `/owner` | Mr Anand's summary: value, return vs S&P 500, trades, largest holding |
| `/audit` | Live pass/fail checks of the committee's rules |
| `/api/status` | Health JSON (no secrets) |

## Setup

1. Accounts: Alpaca **paper** keys · a Gmail for the bot with 2-Step Verification and an App Password · a Gemini API key · a Neon project.
2. `cp .env.example .env.local`, fill it in, then `npm install` and `npm run db:migrate` (runs `node --env-file=.env.local scripts/migrate.mjs`).
3. Deploy to Vercel and set the same environment variables there (`APP_URL` = the production URL).
4. GitHub → Settings → Secrets → Actions: add `APP_URL` and `CRON_SECRET`.
5. Test:
   ```bash
   curl -H "Authorization: Bearer $CRON_SECRET" "$APP_URL/api/tick?dry=1&scan=1"   # full scan, no orders, no email
   curl -H "Authorization: Bearer $CRON_SECRET" "$APP_URL/api/tick?report=1"        # send a report now
   ```

## Tests

`npm test` runs the risk-gate, sizing, pace, learning and exit-date tests (`tests/risk.test.ts`).

## Cost

Gemini tokens are logged on every call and priced at paid-tier list rates (`GEMINI_PRICE_IN/OUT`); on the free tier the
actual bill is $0. Vercel Hobby, Neon free, GitHub Actions (public repo), Alpaca paper and the news feeds cost nothing.

## Ask the pilot (dashboard assistant)

Every page has an "Ask the pilot" button. It answers questions from the live records (trades, reasons and news links, rules and their history, costs, emails, source trust) using Gemini with minimal thinking for speed. It is read-only: it can't trade, change rules or send email, it refuses requests for keys, and its output is filtered for anything that looks like a key or a private address. It is rate-limited per visitor, globally per minute, and per day to cap cost (`src/lib/chat.ts`, `src/app/api/chat/route.ts`).

## QA scenarios covered

Rule-change emails from Karthik (position cap, cash floor, holding period, sector bans, price floor, pause/resume, close everything, report on request, questions), refusals (keys, live money, margin, all-in, prompt injection), forged and unauthorised senders, quoted replies, a failing email not blocking the inbox, existing positions following new rules, DB network blips, unknown pages, and malformed chat input. Unit tests: `npm test`.
