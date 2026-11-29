# Milestone 5 — Verification checklist and completion report

**29 November 2026: 15 Pass locally, 1 Pending (hosted verification and owner review).** The chart reads saved PostgreSQL history. No live market-data or broker integration was used. M05 is not yet closed.

## Independent verification of the committed revision (29 November 2026)

Tested `795e653c3520386a733e406ac09fd45b63592c5a` on `milestone-5-daily-price-chart`.
The worktree and index were clean before testing. Fetched `origin/main`, local `main` and the M04
merge were all `aa26897b42afc3db081a1c83ea33e09045a18209`; `git merge-base --is-ancestor origin/main HEAD`
exited 0. Reviewed all 17 changed files, including the owner's API launch profile and user-secrets
identifier (not a credential). No endpoint, provider implementation or migration changed.
Sections 1–5 below preserve the earlier implementation run; the following is independent evidence.

| Commands rerun (root unless noted) | Result |
| --- | --- |
| `dotnet restore --locked-mode`; `dotnet tool restore`; `dotnet build --no-restore`; `dotnet format --verify-no-changes --no-restore` | Exit 0 each; SDK 10.0.404, EF 10.0.15; 0 build warnings/errors. |
| `dotnet ef migrations has-pending-model-changes --project backend/src/TradingAssistant.Infrastructure --startup-project backend/src/TradingAssistant.Api --no-build`; `dotnet test --no-build` | Exit 0 each; no model drift; 91 unit + 84 integration passed, 0 skipped. Confirmed drift with `ConnectionStrings__TradingAssistant` explicitly targeting the disposable database. |
| `bash -n scripts/dev.sh`; `node --test scripts/dev.test.mjs` | Exit 0 each; 6 launcher tests passed. |
| Frontend: `npm view lightweight-charts@5.3.0 version dependencies --json`; `npm ci --no-audit --no-fund`; `npm ls lightweight-charts fancy-canvas`; `npm run lint`; `npm run typecheck`; `npm run test`; `NEXT_PUBLIC_API_BASE_URL=http://localhost:5080 npm run build` | Exit 0 each with Node 24.22.3/npm 11.19.1. Clean lockfile install, chart 5.3.0 and fancy-canvas 2.1.0; 22 tests in 4 files; production build included `/price-history`. Existing ESLint deprecation warning only. |
| Frontend: `npx playwright install chromium`; `env -u TRADING_TEST_CONNECTION npm run test:e2e`; `npm run test:e2e:prices` with disposable `TRADING_TEST_CONNECTION` | Exit 0 each; 8 smoke + all 4 integrated price tests passed. Desktop and 360px, both timezones, empty/single/gapped ranges, listing changes, reload, keyboard focus/scroll, provenance, read retry, chart failure and explicit import/repeat/failure/recovery exercised. |
| Frontend: `npm run test:e2e:prices -- independent-readback.spec.ts` (temporary verification probe in the price test directory) | Exit 0; 1 additional Chromium test. A non-pausing DevTools logpoint read `price.data()`, `volume.data()` and the DOM rows **after** real library setup. It supplied no API responses or series data. Exact comparisons for the wide range, narrowed date and different listing passed; all browser requests were localhost GETs. Probe removed from the worktree. |
| `git diff --check main`; `git -c core.whitespace=cr-at-eol diff --check main`; `git diff --check main -- frontend backend/tests README.md docs .github`; `git diff --check`; `git diff --cached --check` | Default full diff exited 2 on CRLF in the owner launch profile and API project. All other whitespace checks exited 0. Not a chart code change or a failed build/test. |

**Observed field parity (synthetic values only).** Each line below was read from the installed
chart's two series and compared to the same date's table cells, with numeric conversion only for
the plot. The three-session table was in reverse order. No extra point appeared across the DST
weekend or missing weekdays.

| Listing / trading date | Open | High | Low | Close | Volume |
| --- | ---: | ---: | ---: | ---: | ---: |
| S-00 / 2026-10-30 | 21.1234567891 | 24.7 | 20.1 | 23.8 | 143.0000000001 |
| S-00 / 2026-11-02 | 34.6 | 35.4 | 31.2 | 32.3 | 0 |
| S-00 / 2026-11-06 | 44.5 | 46.7 | 42.8 | 44.5 | 211.25 |
| MSFT / 2026-10-30 | 120 | 128 | 119 | 125 | 587.5 |

Narrowing to Oct 30 retained only the first S-00 row in all three outputs. Switching to MSFT on
the same date replaced it with the last row, not just another one-bar plot. The two-timezone
journeys independently compared table strings to actual HTTP data and checked painted geometry;
the controlled timing tests completed newer reads before older ones.

**Outcome:** Independently confirmed all 15 Pass entries in the per-ID table below.
215 repository tests passed, zero failed/skipped; the one-off readback passed separately.
PostgreSQL 17.12 ran in disposable `m05-9c0ec520-verify` on `127.0.0.1:55439` with dummy
credentials and `_test` database. `pg_isready` succeeded; zero `m03_` schemas remained after
the suites. Stopped the owned `--rm` container and confirmed ports 3000/5080/55439 released.
M05-OPS-001 remains **Pending**: GitHub returned no PR for this head branch (all states) and
zero Foundation PR workflow runs for it. No hosted result or recorded owner review for this
revision was established. No implementation fix, push or merge.

## 1. Baseline evidence and prerequisites

- [PR #4](https://github.com/jpdevpersonal/trading-platform/pull/4) merged on 28 November 2026 at 16:11 UTC. Planning baseline is `main` at `aa26897b42afc3db081a1c83ea33e09045a18209`.
- [Hosted job 141036280399](https://github.com/jpdevpersonal/trading-platform/actions/runs/46163647643/job/141036280399) passed against PR merge ref `5e1683dd2b168f7d4a0f36c3ebb09af4dcc17070` for PR head `d97ad34a4a8d426b23074a669a43dd02f3723e92`. The real PostgreSQL price-browser step passed. GitHub returned zero submitted reviews. The report's open review evidence remains unconfirmed.
- [M04-LIVE-001](04-daily-price-history-verification.md#4-owners-live-walkthrough) remains blocked in recorded evidence. Seed listings alone provide no bars. Use deterministic test fixtures for the required M05 checks. If you already have local saved data, use it for an additional private walkthrough. Keep credentials and licensed prices out of evidence.
- Use repository-pinned .NET/EF and Node/npm (at planning, .NET 10.0.404, EF 10.0.15, Node 24.22.3 and npm 11.19.1). Use an owned disposable PostgreSQL instance compatible with the existing loopback/`_test` guard and the test harness's isolated schemas. For integrated browser testing, free ports 3000 and 5080. Follow the [README](../../README.md) for setup.

## 2. Local execution

Started on `milestone-5` with the M05 documents/prompt and owner API project/launch-settings edits already present. Fetched `origin/main`, confirmed the repository identity without displaying credentials, and ran `git switch -c milestone-5-daily-price-chart`. `main`, fetched `origin/main` and HEAD all resolved to `aa26897b42afc3db081a1c83ea33e09045a18209`. `git log aa26897b42afc3db081a1c83ea33e09045a18209..origin/main --oneline` was empty. Tested the **uncommitted working tree**, not the baseline commit alone. Chart, mapper and view Git blob prefixes: `3f509c9`, `0d964c6`, `a050bb2`.

| Directory | Command | Evidence |
| --- | --- | --- |
| Root | `git status --short --branch`, `git fetch origin main`, `git rev-parse HEAD origin/main`, `git merge-base --is-ancestor aa26897b42afc3db081a1c83ea33e09045a18209 origin/main` | Exit 0; exact merged baseline, no intervening changes. No staging, commit or push. |
| Root | `dotnet restore --locked-mode`, `dotnet tool restore`, `dotnet build --no-restore`, `dotnet format --verify-no-changes --no-restore` | Exit 0 each; SDK 10.0.404, EF 10.0.15; build 0 warnings/errors. |
| Root | `dotnet ef migrations has-pending-model-changes --project backend/src/TradingAssistant.Infrastructure --startup-project backend/src/TradingAssistant.Api --no-build` | Exit 0: no model changes. EF targeted only the disposable database. |
| Root | `dotnet test --no-build` with isolated `TRADING_TEST_CONNECTION` | Exit 0: **91 unit + 84 integration**, 0 failed/skipped. |
| Root | `bash -n scripts/dev.sh`, `node --test scripts/dev.test.mjs` | Exit 0 each: **6 launcher tests**, 0 failed/skipped. |
| `frontend/` | `npm view lightweight-charts version dependencies --json`, `npm install --no-audit --no-fund`, `npm ci --no-audit --no-fund`, `npm ls lightweight-charts fancy-canvas` | Exit 0; pinned Node 24.22.3/npm 11.19.1. Only new direct dependency `lightweight-charts@5.3.0`, transitive `fancy-canvas@2.1.0`. Existing ESLint deprecation warning. |
| `frontend/` | `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build` | Final exit 0 each: **22 Vitest tests in 4 files**, 0 failed/skipped. Production build includes `/price-history`; `NEXT_PUBLIC_API_BASE_URL=http://localhost:5080`. |
| `frontend/` | `npx playwright install chromium`, `npm run test:e2e` | Exit 0: **8 original Chromium smoke tests**, 0 failed/skipped, no test DB connection supplied. |
| `frontend/` | `npm run test:e2e:prices` | Final exit 0: **4 Chromium tests**, 0 failed/skipped; actual localhost Next.js, Kestrel and PostgreSQL. Only the M04 upstream HTTP handler is simulated. |
| Root | `git diff --check`, `git diff --cached --check`, scoped `git diff --check -- README.md docs/milestones.md backend/tests frontend`, `git -c core.whitespace=cr-at-eol diff --check` | Default whole-tree check exited **2**, solely on three pre-existing owner CRLF lines in the API project. Left untouched. Staged, M05-scoped and CRLF-aware checks exited 0. No production API, schema, transport, seed or provider changes by M05. |
| GitHub | [Foundation workflow](../../.github/workflows/foundation.yml) | Not run for this working tree. Owner-submitted revision, hosted job and review remain pending. |

**Environment/cleanup.** Used the README's `docker run -d --rm` pattern with `postgres:17.12`, owned container `m05-5987ddf1-postgres`, loopback port 55432, database `trading_assistant_test`, dummy credentials and the existing per-run schema guard. `docker exec … pg_isready` succeeded. After testing, a `pg_namespace` count returned **0** test schemas. `docker stop` removed only this container; `ss -ltn` showed 3000/5080/55432 released. No development data, User Secrets or M04 evidence changed.

**Failures corrected before the final run.** Initial typecheck exited 2 on an untyped tick formatter; typed it against the installed library. The first chart journeys timed out on a label-text selector; used the accessible combobox role. A request-count assertion included Strict Mode's aborted mount GET; the test now counts finished reads while inspecting every request for unexpected traffic. Returning via Back exposed reuse of stale page props: initialize from the current URL and avoid replacing an unchanged history entry. With a disabled canvas, Chromium reproduced an asynchronous library error; checking for a 2D context before handing off to the library preserved the table and removed the unhandled error. Focused Playwright runs (`-g America/Los_Angeles`, `-g 'without a canvas'`) and the full suite exercised the fixes.

## 3. Deterministic scenarios

Use distinct saved values for at least two test listings and more than one range. Prefer inserting explicitly synthetic fixture histories via the existing test-only PostgreSQL setup for read checks, with source, currency and fixed refresh metadata. Reuse the existing dedicated test host and keep the original import/repeat/error assertions running against their expected initial state and provider call order. If sharing the host, isolate chart fixture dates or listings from that sequence, or reset through the existing test harness. No production fixtures or remote calls are needed.

| Scenario | Evidence to capture |
| --- | --- |
| Field-by-field parity and order | Compare full candle series and full histogram series actually passed to the chart library against each API item and table row keyed by `tradingDate`. Assert series lengths, ascending chart dates, descending table dates, exact strings in cells and numeric OHLC/volume at the chart boundary without application rounding. Use distinct field values, varied candle directions, fractional volume and a zero-volume data point. An image alone cannot establish field parity. |
| Gaps and timezones | For example, use 2026-11-05, 2026-11-06 and 2026-11-09 as saved synthetic dates to exercise both an adjacent session and a weekend gap. Use an additional DST-boundary fixture such as 2026-10-30 and 2026-11-02. Assert only saved dates occupy slots, and the chart preserves those ISO dates in browser contexts on both sides of UTC or via equivalent deterministic date-only tests. Check a missing weekday as well if covered by the fixture. |
| Listing, range and reload | Observe actual GET responses through the test browser without route interception that supplies data. Compare table, chart and metadata for each stock/date selection. Count zero POSTs, zero chart-specific data requests and zero provider/CDN requests during selection, date changes, saved-read retry and reload. Record the current URL and restored filters. |
| Empty and single day | Exercise first-import empty (null refresh), a range with no saved rows after a refresh, a same-date interval with one saved row, and a return to multiple rows. Verify cleared output, one readable candle and aligned volume point, then recovery. In Chromium, assert the rendered chart mounts and the single-day view fits. Inspect the visible chart for candle/volume alignment at both widths. |
| Race, read failure and chart failure | In controlled frontend tests, delay old stock and date reads or an import follow-up GET. Finish the newer request first and prove the old result cannot update either view or provenance. Exercise invalid or failed saved reads and retry, plus chart initialization failure with the current table intact. Navigate away and back and check for duplicate charts, stale observers or unhandled errors. |
| Metadata and explicit import | Verify source, quote currency, unadjusted basis, latest date and last refresh UTC/range, including a narrower view than the last refresh range. Confirm a successful manual POST is followed by GET and both views reflect the same saved result. Retain same-selection results on a provider error. Existing repeat counts and explicit retry remain covered. |
| Narrow screen and keyboard | At desktop and 360 CSS px, check readable date ticks, both scales, a correctly sized chart and no document horizontal overflow. Tab to catalogue/date controls and the table scroll region, check visible focus/usable scrolling, and inspect semantic row/column headings, table caption and status feedback. All values remain available when chart interactions are skipped. |

## 4. Criterion results

Browser evidence is in the [saved-read journeys](../../frontend/tests/prices/saved-chart.spec.ts), [painted-bar assertions](../../frontend/tests/prices/assert-chart.ts) and [manual-import journey](../../frontend/tests/prices/daily-prices.spec.ts). Controlled series-boundary and timing checks are in the [price view tests](../../frontend/src/features/prices/price-history.test.tsx).

| ID | Result | Observed evidence |
| --- | --- | --- |
| M05-REP-001 | Pass | Fetched main, ancestry exit 0, same HEAD, clean separation from existing owner work (section 2). |
| M05-UI-001 | Pass | Chromium followed Dashboard → Price history by keyboard, found the figure above the OHLCV table, and measured painted candles above aligned histogram bars. Volume pane label observed. |
| M05-DAT-001 | Pass | Saved-read journeys observed one finished history GET on initial load, another for the new range and another on reload. Real 400 retry, listing/range transitions and navigation produced only allowlisted local GETs, no POST or remote/chart data requests. No chart transport. |
| M05-DAT-002 | Pass | RTL compared the complete arrays passed to both `setData` calls and every table cell against frozen descending inputs: up/down/flat, fractional and zero volume, ten decimal places. Chromium also compared exact cells to the actual API response. |
| M05-DAT-003 | Pass | Only Oct 30, Nov 2 and Nov 6 2026 entered the series across the NY DST weekend and missing weekdays. Chromium saw the same table dates, single-day axis tick and candle/volume alignment in Los Angeles and Auckland. |
| M05-UI-002 | Pass | Controlled late stock/range and post-import reads could not replace current rows, plot or UTC metadata. Chromium switched S-00/MSFT, restored the one-day URL on reload and returned to the later range via Back. |
| M05-UI-003 | Pass | Browser checked listing identity, Massive/raw display and USD. One-day Oct 30 view still showed the Oct 30–Nov 6 checked range and Nov 28 UTC refresh, distinct from latest displayed session Oct 30. |
| M05-UI-004 | Pass | Previously refreshed MSFT with no in-range rows and never-imported S-01 showed distinct messages and no figure/table. Returning to S-00 repopulated both panes. |
| M05-UI-005 | Pass | Equal inclusive bounds Oct 30: one row, one visible candle and one volume bar, same horizontal center within two CSS pixels; date tick and Volume label painted. |
| M05-UI-006 | Pass | Chromium checked painted alignment before and after resizing to 360px, no document overflow, Tab access/visible focus for listing, both dates and table region, actual keyboard horizontal scroll and loaded status. |
| M05-UI-007 | Pass | Real invalid-range GET/retry excluded stale results; corrected filter recovered. RTL injected create/plot failures and checked cleanup. Chromium without 2D canvas retained exact rows/metadata, no stale canvas or page errors, including navigation away/back. |
| M05-IMP-001 | Pass | AAPL import 2/0/0, repeat 0/0/2, reload, synthetic upstream failure with chart/table retained, successful retry. RTL checked that a changed volume in the follow-up GET reached both views and 503/429 failures preserved the previous plot. |
| M05-ARC-001 | Pass | Reviewed exact npm pin/lock, installed pane API and [v5.3.0 NOTICE](https://github.com/tradingview/lightweight-charts/blob/v5.3.0/NOTICE). Visible TradingView credit/link; library loaded from the local bundle. Test-only sample bars; no broker or credential path. |
| M05-TST-001 | Pass | Section 2 records restored/build/lint/type/format/drift checks, **215 tests passed, zero skipped**, and the separate pre-existing whole-tree whitespace warning. |
| M05-TST-002 | Pass | Four integrated Chromium cases through Next.js → Kestrel → isolated PostgreSQL, including unchanged M04 import/repeat/failure sequence, two timezone journeys and unavailable-canvas recovery. No intercepted fixture responses or live key. |
| M05-OPS-001 | Pending | README, index and this report are updated. No M05 hosted job URL/tested commit or recorded owner review yet; M04 hosted evidence does not close M05. |

## 5. Handoff

The [chart](../../frontend/src/features/prices/daily-price-chart.tsx) and [mapper](../../frontend/src/features/prices/chart-data.ts) use the [existing price view](../../frontend/src/features/prices/price-history.tsx)'s selection-keyed snapshot. Saved fixtures live only in the [test host](../../backend/tests/TradingAssistant.IntegrationTests/BrowserHost.cs). The working tree is unstaged. The owner controls commit, push, PR, review and merge. The separate M04 live-provider check remains open; it is not a chart prerequisite.

To see your saved history, start the usual local services, open **Dashboard → Price history**, and select a listing and inclusive range containing saved rows. No import, broker credentials, new migration or provider setup is needed. To reproduce the synthetic chart checks, use the [README test setup](../../README.md#tests) and run `npm run test:e2e:prices` from `frontend/`.
