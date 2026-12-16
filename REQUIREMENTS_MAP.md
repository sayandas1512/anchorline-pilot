# Anchorline pilot: requirements map

Status as of Wed 16 Dec 2026, 13:30 IST (03:00 New York), before Wednesday's open.
Legend: ✅ built and verified live · 🟡 built, not yet proven live · 🔴 gap or blocker

## 1. What the brief asks for, and where it stands

| # | Requirement (brief) | How the system meets it | Status |
|---|---|---|---|
| 1 | Autonomous paper trading on Alpaca, 14–18 Dec, $100k | Heartbeat calls `/api/tick`; engine runs inbox → safety → reconcile → exits → scan → report | ✅ trading live (1 trade: UNH) |
| 2 | Every position comes from a specific news event | Alpaca news + SEC 8-K filings → Gemini analyst → risk gate; each trade stores headline, link, source, event type | ✅ |
| 3 | Sold within 3 trading days | `exit_by_date` = entry + 2 sessions, sold from 15:30 ET; capped at 18 Dec | 🟡 **bug fixed today** (c877a4a): date columns came back as Date objects, so the holding-limit exit never fired. First real test: UNH exit on Thu 17 Dec |
| 4 | No stock above 10% of portfolio | Entry 8%, trim when a position grows past 97% of the cap | ✅ |
| 5 | Never run out of cash | Cash-only account (multiplier 1, no shorting), 15% cash reserve, limit orders | ✅ |
| 6 | ≥ 20 completed trades | Pace-aware confidence bar | 🔴 **at risk**, see §3 |
| 7 | No trade without a good reason | Strict analyst prompt + composite score bar 0.55–0.62 | ✅ (399 rejected, 1 traded) |
| 8 | Written reason with the news link for every trade | Stored per trade; shown on dashboard, audit page and report | ✅ |
| 9 | Learns source trust from closed trades | Beta(α,β) per source and per event type, updated on every close; scales the next score | 🟡 nothing has closed yet |
| 10 | Karthik's email changes the rules from then on | Gemini classifies the email → validated rule change → new rules version, safety limits enforced | 🔴 blocked on the Gmail bridge |
| 11 | Other emails may arrive | Every email to the plus-address is read and logged; only Karthik's address can change rules; others get no action | 🔴 blocked on the Gmail bridge |
| 12 | Daily report to squad_1@pg27.mesaschool.co before the US open, quiet days too | Report window 08:15–09:30 ET (18:45–20:00 IST) + final report on 18 Dec after 16:10 ET | 🔴 blocked on the Gmail bridge; no report has gone out yet |
| 13 | Dashboard for Karthik (full picture + daily cost) | `/karthik`: positions, trades, decisions, trust, rules history, emails, Gemini cost per day | ✅ |
| 14 | Family view | `/family/[id]`: 14 families with their share of the fund | ✅ |
| 15 | Owner summary | `/owner`: P&L, vs SPY, risk use | ✅ |
| 16 | Submit the form | Email, name, system email, Alpaca key ID + secret, Vercel link, GitHub link | 🔴 user to do (deadline was 13 Dec) |

## 2. Infrastructure

| Piece | Choice | Status |
|---|---|---|
| Code | GitHub `sayandas1512/anchorline-pilot` (public, no secrets in history) | ✅ |
| Hosting | Vercel, Next.js 16, `anchorline-pilot-ashen.vercel.app` | ✅ |
| Database | Neon Postgres (us-east-1), 12 tables, advisory lock against overlapping ticks | ✅ |
| LLM | Gemini `gemini-3.5-flash`, JSON-schema output, every call's cost logged | ✅ |
| Broker | Alpaca **paper** only (URL hard-coded) | ✅ |
| Email | Google Apps Script web app using the Gmail API with **only** view + send permissions (no compose, no delete); reads only mail delivered to the `+anchorline` address | ✅ live, tested (ping, list, send) |
| Heartbeat | **Vercel Schedules**: two offset 15-minute schedules, 12:00–21:59 UTC on weekdays (Hobby adds up to 15 min jitter, so about one tick every 7–8 min); GitHub Actions kept as a backup; an advisory lock prevents overlapping ticks | ✅ live, invoked and verified |

## 3. The two risks that can fail the brief

**A. Twenty completed trades is out of reach under the current rules.**
Three sessions are left (Wed, Thu, Fri; Friday entries stop at 14:00 ET). One position is open and none have closed.
- At most 6 new trades a day × 3 = 18, plus UNH = **19 maximum**, even if every day is full.
- Every position still open on Friday is sold, so Wed–Fri buys are held at the same time. At 8% each with a 15% cash reserve, only about 10 positions fit.
- Fix (a rules change, logged as a new version with its reason): entry size 4%, up to 8 new trades a day, cap and cash reserve unchanged. The analyst may also need a slightly wider net (it rejected 399 of 400), but the "good reason" standard stays.

**B. The heartbeat must run every few minutes from 09:30 to 16:00 ET each day.**
- Fix: an external scheduler that calls `/api/tick` every 5 minutes, such as cron-job.org (free; needs an account you create). A launchd job on this Mac could serve as a backup while the Mac is awake.

## 4. Email alias (plus-address)

- Gmail delivers `sayandas1512+anchorline@gmail.com` to the normal inbox, with no setup. Reading works without an alias.
- An alias only changes the **From** line on reports. Gmail → Settings → Accounts → "Send mail as" → add the plus-address, with "Treat as an alias" ticked. For a plus-address on the same account, Gmail usually skips the verification email; if one arrives, it lands in the same inbox.
- Without the alias, reports come from `sayandas1512@gmail.com`, with Reply-To set to the plus-address. Either way, the form's "system email" is the plus-address.

## 5. Order of work, today

1. Deploy the Gmail bridge (Apps Script), then set `GMAIL_BRIDGE_URL`, test read and send, and send today's report before 20:00 IST.
2. Put a reliable 5-minute heartbeat in place before 20:00 IST (market open).
3. Apply the pacing rules change (§3A).
4. Submit the form.
5. After the core loop is proven: the optional events strip and the read-only chatbot.
