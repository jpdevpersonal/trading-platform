# Milestone 5 — Saved daily price chart

**ID** M05 · **Specification** 1.0 · **Status** Locally verified, hosted verification and owner review pending, 29 November 2026
**Baseline** [main at `aa26897b42afc3db081a1c83ea33e09045a18209`](https://github.com/jpdevpersonal/trading-platform/commit/aa26897b42afc3db081a1c83ea33e09045a18209)

## 1. Objective

Open Dashboard → **Price history**, choose a listing and inclusive dates, and see saved daily prices as candlesticks with aligned volume bars. The existing newest-first OHLCV table remains available on the same page. Changing either filter reads local PostgreSQL through the existing API and updates both views together.

## 2. Dependencies and decisions

[PR #4](https://github.com/jpdevpersonal/trading-platform/pull/4) was merged into `main` on 28 November 2026 at 16:11 UTC. The [M04 verification report](04-daily-price-history-verification.md) records 18 local passes, one blocked check and one pending check. Later GitHub evidence resolves the hosted part of M04-OPS-001. The [Foundation / verify job](https://github.com/jpdevpersonal/trading-platform/actions/runs/46163647643/job/141036280399) passed, including the real PostgreSQL browser journey with simulated upstream HTTP. Its checkout was PR test merge `5e1683dd2b168f7d4a0f36c3ebb09af4dcc17070` for PR head `d97ad34a4a8d426b23074a669a43dd02f3723e92`. GitHub showed the merge and zero submitted PR reviews. Formal owner review evidence remains unconfirmed.

M04-LIVE-001 remains blocked in recorded evidence. The development attempt returned 503 before outbound HTTP because the backend lacked an authorized Massive key. Live entitlement, reference identities, real bar comparison and repeat-import persistence remain to be verified under M04. This affects whether real candles are available in the owner's local database. M05 can be implemented and verified against deterministic saved data with no live key. A catalogue populated by the opt-in listing script alone contains no price history.

Use [AGENTS.md](../../AGENTS.md), the [requirements](../requirements.md), [architecture](../architecture.md), [ADR 0001](../decisions/0001-local-first-modular-monolith.md), [engineering standards](../engineering-standards.md) and [milestone index](../milestones.md). The architecture already selects TradingView Lightweight Charts for charting. Recommended display choices are a volume pane below the price pane on a shared trading-session axis, chart above the table, and omitted dates compressed out of the axis. Invocation of the supplied implementation prompt accepts these defaults. State any preference for literal calendar spacing before implementation because that would change the gap behavior and its tests. Exact dependency version selection is an implementation task within the approved library. No additional product decision is required.

## 3. In scope

- Add a responsive candlestick and volume chart to the existing results section on `/price-history`.
- Reuse its listing selector, inclusive dates, URL selection and saved-history request. Render chart, metadata and table from one current response.
- Preserve the explicit **Import daily prices** action and its post-success read. Preserve its existing eligibility, feedback and failure behavior.
- Verify per-date field parity, empty history, one session, session gaps, reload, stock/range changes, stale responses and a narrow viewport.

## 4. Out of scope

New routes, API contract or schema changes, alternative providers, provider calls for chart data, background imports, new market coverage, adjusted prices, indicators, overlays, intraday intervals, broker integration, trade execution, public deployment and paid services.

## 5. Technical design

### Existing entry points and data contract

| Baseline path | Behavior to carry forward |
| --- | --- |
| [`frontend/src/app/price-history/page.tsx`](../../frontend/src/app/price-history/page.tsx) | Reads `instrument`, `from` and `to` from search parameters. The default remains the last 30 completed New York calendar dates. |
| [`frontend/src/features/prices/price-history.tsx`](../../frontend/src/features/prices/price-history.tsx) | Owns catalogue paging, filter/URL state, keyed saved snapshot, cancellable reads, the explicit import and newest-first table. Preserve these entry points. |
| [`frontend/src/lib/daily-prices.ts`](../../frontend/src/lib/daily-prices.ts) | Typed localhost transport. Reuse `readDailyPrices` and its returned `PriceHistory`. |
| [`DailyPriceEndpoints.cs`](../../backend/src/TradingAssistant.Api/DailyPriceEndpoints.cs) and [`DailyPriceStore.cs`](../../backend/src/TradingAssistant.Infrastructure/DailyPriceStore.cs) | Versioned GET serializes the PostgreSQL snapshot. Rows have inclusive bounds and descending trading dates. Stock-level refresh is read in the same database snapshot. |

Use `GET /api/v1/instruments/{id}/daily-prices?from=YYYY-MM-DD&to=YYYY-MM-DD`. The canonical listing UUID identifies the stock. The existing read range allows 366 calendar days inclusive and can load older saved dates. Import-specific restrictions stay on the existing POST. The response fields used here are `instrumentId`, `currency`, `canImport`, `source`, `priceBasis`, `lastRefreshedAtUtc`, `lastRefreshFrom`, `lastRefreshTo` and `items`. Each item has `tradingDate` in `YYYY-MM-DD` and invariant decimal **strings** `open`, `high`, `low`, `close` and `volume`. The response can contain zero items and null provenance before the first successful import. GET is keyless and uses `Cache-Control: no-store`. It can calculate import eligibility locally and makes zero upstream HTTP calls.

Use the current selection-keyed snapshot for both views. The chart receives rows via props or a derived model and performs zero data fetches. Cancel or ignore stale responses, including late import re-reads. Hide previously selected results during a new selection load or read error. If an explicit import fails while the same snapshot is displayed, retain both views and the last successful refresh with the existing error feedback. On successful import, refresh both views from the follow-up GET. Preserve the URL-backed filters on reload. Visiting, selecting, changing dates, retrying a saved read or reloading issues zero import POSTs.

### Chart data and presentation

- Use a dedicated client chart component and a small, independently testable data mapping in the existing prices feature. Use the chart library's date-only time representation, preserving the API trading date across browser timezones. Feed both series in strictly ascending trading-date order. Leave the original rows and the table's descending order intact.
- For every saved date, map open/high/low/close directly to its candle and volume directly to its bar on the aligned date. Use a distinct, labelled volume pane with its own numeric scale and a zero baseline. Fractional and zero volumes remain valid. A zero volume has a data point with zero height. Convert decimal strings to finite numbers only at the chart boundary, without rounding to cents, truncating volume or changing units. JavaScript plotting uses floating-point geometry. Keep precise source strings in the table and in any per-date textual chart details.
- Treat saved dates as the complete set of plottable sessions. Leave weekends, holidays and missing sessions absent. Adjacent saved sessions occupy adjacent positions even across missing calendar dates. Give the axis enough context to understand this with a short caption such as “Only saved trading dates are shown.” Use recognizable date ticks. Fit the selected history when the selection changes, and make one candle and its matching volume data readable for `from = to`. Keep price and volume aligned when resizing.
- Keep the existing listing identity and provenance visible above the chart and table. Preserve source, **Unadjusted daily prices** for `raw`, quote currency, UTC **Last successful refresh for this stock**, its checked range and latest trading date in the view. The refresh range can differ from the displayed range. Retain the first-import and previously-refreshed empty messages. Empty results render no chart data or stale canvas.
- Use an accessible chart heading/caption and retain the semantic table with its caption, row/column headers, precise values and focusable horizontal scroll region. All controls and exact values remain usable by keyboard. Chart inspection may supplement the table. If adding textual point details, resolve the trading date back to the exact source strings. At 360 CSS pixels, keep overflow confined to the table region and preserve readable chart, date inputs and metadata.
- Render and size the chart only in the browser using the installed library version. Clean up the chart, resize observation and any event subscriptions on unmount or failed initialization. Leave the table and metadata available with a concise chart-unavailable status if chart initialization or plotting fails. Keep the chart bundled locally with no CDN or datafeed. Use one exact `lightweight-charts` dependency in `frontend/package.json` with its lockfile, and satisfy the pinned version's NOTICE and visible TradingView link requirements. [Library setup and attribution](https://tradingview.github.io/lightweight-charts/docs) · [Panes](https://tradingview.github.io/lightweight-charts/docs/panes) · [Date-only chart input](https://tradingview.github.io/lightweight-charts/docs/api/type-aliases/Time)

## 6. Deliverables

- Chart on the existing Price history page, typed mapping and chart integration, and the frontend dependency pin and lockfile.
- Targeted mapping and component tests, plus chart coverage in the existing PostgreSQL-backed Playwright suite. Include deterministic fixtures in test wiring only. Production API, database schema and provider settings need no changes.
- A short README update for chart usage and running checks, a linked M05 entry in the milestone index, and the completed [verification report](05-daily-price-chart-verification.md). Retain M04's historical report.

## 7. Numbered acceptance criteria

All 16 criteria are required. Record actual evidence in the verification checklist.

| # | ID | Requirement and pass evidence |
| --- | --- | --- |
| 01 | M05-REP-001 | Use current merged `main` with the reviewed M04 merge as an ancestor. Record base/head/ancestry, review intervening changes, and work on a local M05 branch without losing existing edits. |
| 02 | M05-UI-001 | Reach Price history from Dashboard. With saved data, show daily OHLC candles above a labelled volume pane, then the semantic newest-first table on that page. Verify in Chromium. |
| 03 | M05-DAT-001 | Use the same existing saved history response for both views. Changing stock or dates, retrying or reloading issues saved-history GETs as needed, zero chart-specific requests and zero import POSTs. Verify real HTTP locally without a live key. |
| 04 | M05-DAT-002 | Match every plotted date and each mapped OHLC and volume value against its table row/API item in a fixture with distinct dates and values, fractional volume, zero volume, an up day, a down day and a flat day. Chart series are chronologically ordered; the table remains descending with exact strings. Test the actual series inputs. |
| 05 | M05-DAT-003 | Keep the API trading date across browser timezones and omit missing sessions. Verify a weekend/DST-spanning fixture has exactly its saved dates in each series and no extra or shifted dates. |
| 06 | M05-UI-002 | Both views and metadata track the active listing/range together. Verify rapid changes and late responses cannot show mismatched stock, dates or metadata. Reload restores both filters and their results. |
| 07 | M05-UI-003 | Preserve listing identity, source, currency, unadjusted label, UTC last successful refresh and its checked range. Verify the distinction between last refresh and latest trading date in the view, including when the chosen range differs from the last import range. |
| 08 | M05-UI-004 | No saved rows yields the correct first-import or previously-refreshed message, with no previous chart/table contents. Return to a populated range and verify recovery. |
| 09 | M05-UI-005 | A one-day range with one stored row displays one readable candle, one aligned volume point and one corresponding table row. Verify in Chromium. |
| 10 | M05-UI-006 | Desktop and a 360px viewport keep both panes aligned and readable, without document overflow. Verify keyboard access to filters and the focusable table region, visible focus and announced status. |
| 11 | M05-UI-007 | A read failure shows existing retry feedback and excludes results from another selection. A chart setup failure leaves current metadata and table readable. Verify recovery and no unhandled lifecycle errors on repeated navigation. |
| 12 | M05-IMP-001 | Explicit manual import stays functional. After success both views use the saved re-read, and after same-selection failure both retain the previous snapshot. Existing repeat import and recovery assertions still pass. |
| 13 | M05-ARC-001 | Only the architecture-approved chart dependency is added, exact-pinned and locked with visible attribution. Local bundles make zero remote chart/datafeed requests. Review scope for production API, DB, integration and credential boundaries. |
| 14 | M05-TST-001 | Existing repository checks and focused added tests pass. Record commands, exit codes, counts and any environmental dependencies. |
| 15 | M05-TST-002 | Existing price Playwright suite exercises the chart through real browser → real API → isolated PostgreSQL with no live secret. Preserve existing import, repeat, failure and recovery evidence. |
| 16 | M05-OPS-001 | Cover usage in README and report all IDs with evidence. The owner has hosted verification for the tested revision and a recorded review before marking M05 complete. |

## 8. Testing

Follow the [verification checklist](05-daily-price-chart-verification.md). Use Vitest/RTL for mapping and controlled stale/error scenarios and the existing Chromium price suite for the assembled workflow. Preserve the original smoke suite's independence from PostgreSQL. No live import is needed for M05 verification.

## 9. Definition of done

Local gates pass on the tested revision and each implementation criterion has recorded evidence. Hosted verification and owner review complete milestone closure. The owner controls pushes, PR submission and merging. Keep M04's open provider check separate from M05's results.

## 10. Completion report

The [verification report](05-daily-price-chart-verification.md) records local outcomes, the tested working tree and the remaining closure gate.
