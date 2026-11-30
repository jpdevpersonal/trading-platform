# Milestone 6 - Verification checklist and completion report

**30 November 2026: 15 Pass locally, 1 Blocked (hosted verification and owner review).**
Implemented the [specification](06-persistent-watchlist.md) locally. No commit, push, PR,
deployment or merge was performed. No live provider key, licensed prices or development
database was used. M06 is ready for owner review, not closed.

## 1. Baseline and migration

- [x] Inspected `milestone-6-watchlist` before editing. Only the owner's untracked M06
  specification, verification template and prompt existed. Preserved the prompt; updated
  the specification status and completed this report as requested.
- [x] Fetched main. HEAD and `origin/main` both equal
  `503a530896bf251ed635835cb5a8b1dd8b523f22`. The M05 planning baseline
  `1190d28e10b987328a8c311484328ff2a60511bd` is an ancestor (exit 0).
  Intervening commits `7b82ad3` and `503a530` contain the compatible M04 `DELAYED`
  response fix, its tests and evidence. No rebase or branch switch was necessary.
- [x] Read repository instructions, requirements, architecture, ADR 0001, engineering
  standards, README, milestone index, M05 report and both M06 documents. Inspected all
  prompt-listed entry points. No material architecture conflict.
- [x] Used owned PostgreSQL 17.12 container `m06-91e7e2b8-postgres`, bound to
  `127.0.0.1:55446`, database `trading_assistant_test`, with dummy credentials.
  `pg_isready` succeeded. `TRADING_TEST_CONNECTION` targeted that database; EF received
  a separate explicit `ConnectionStrings__TradingAssistant` for the same target.
  Existing test isolation creates/drops a unique `m03_` schema per fixture.
- [x] Generated and reviewed migration
  `20261130172500_PersistentWatchlist`, incremental SQL and snapshot. SQL adds only
  `WatchlistMembers`, its single UUID PK/restrictive FK, and migration history.
  No previous migration or existing table definition was changed.
- [x] `FreshAndPopulatedM05UpgradePreservesAllValuesAndEnforcesMembershipConstraints`
  passed for both an empty schema and an upgrade explicitly starting at
  `20261128153241_DailyPrices`. The upgrade seeds catalogue, exact decimal OHLCV and
  UTC refresh fixtures before applying M06 twice. Ordered JSON snapshots of all three
  existing tables match afterwards; membership starts empty; no migrations remain pending.
  PostgreSQL reports the non-null UUID/no-default column, PK and `ON DELETE RESTRICT` FK.
  Duplicate/orphan inserts and deletion of a watched instrument fail with the expected
  PostgreSQL constraint codes. An independent context reads the same membership.
- [x] Also explicitly ran EF `database update` twice on the owned disposable database's
  public schema. Both exited 0. Direct SQL listed exactly the three expected migrations.

**Tested revision:** the uncommitted M06 working tree on the HEAD above, not HEAD alone.
Principal tested Git blob hashes (before documentation-only handoff updates):

| File | Git blob |
| --- | --- |
| [WatchlistEndpoints.cs](../../backend/src/TradingAssistant.Api/WatchlistEndpoints.cs) | `249a9f7691e75bf92a25cfdb20acf4b8b6a34da9` |
| [WatchlistStore.cs](../../backend/src/TradingAssistant.Infrastructure/WatchlistStore.cs) | `06772625047125153d8f7fc89b687078c64cbbee` |
| [watchlists.tsx](../../frontend/src/features/watchlist/watchlists.tsx) | `22baaabed8f4c490d0bfed15bd8a55e42ec15c55` |
| [watchlist.ts](../../frontend/src/lib/watchlist.ts) | `1a1239adf9deb907f9d1d2213c750a89f88e0e76` |
| [watchlist.spec.ts](../../frontend/tests/prices/watchlist.spec.ts) | `4966f8339601793ee96c53f72fc59421039e651b` |

## 2. API and browser scenarios

Backend evidence: [WatchlistTests.cs](../../backend/tests/TradingAssistant.IntegrationTests/WatchlistTests.cs).
Controlled UI evidence: [watchlists.test.tsx](../../frontend/src/features/watchlist/watchlists.test.tsx)
and [watchlist.test.ts](../../frontend/src/lib/watchlist.test.ts).
Real browser evidence: [watchlist.spec.ts](../../frontend/tests/prices/watchlist.spec.ts).

| Check | Observed evidence |
| --- | --- |
| HTTP matrix | Empty GET is 200 with only `items: []` and no-store. Three members sort by MIC/symbol, including S-AO on XAAA/XBBB. Each complete six-field projection equals catalogue detail JSON. Catalogue name/currency changes appear immediately. First/repeat writes return empty 204. Malformed, zero, unhyphenated, braced and padded IDs return 400; unknown valid ID returns 404. Invalid requests leave membership unchanged. OpenAPI describes payload, UUID, bodyless 204 and problem statuses. GET/PUT/DELETE database failures return safe 500 without internal details. |
| Concurrent add and restart | Two independent clients PUT the same sample concurrently; both return 204, repeat returns 204 and PostgreSQL contains exactly one row. A fresh client sees it. A separate test disposes the first API host and starts another against the same live schema; all membership survives. Its synthetic provider handler call count remains zero, including a saved-price read. |
| Removal isolation | First and repeated DELETE retain the other member. Ordered JSON snapshots of all catalogue rows, OHLCV and refresh metadata remain exactly equal. Re-add works without changing those values. |
| Origin handling | Both configured loopback origins pass PUT/DELETE OPTIONS and actual writes. Foreign, null and combined explicit origins return 403 without changes. Originless writes work. Existing health/default and daily-price policy tests pass in the full backend suite. |
| Empty and paged catalogue | RTL distinguishes initial membership failure from an empty list; catalogue failure leaves saved links usable. Empty catalogue offers sample/real opt-in setup and reload. Tests cover a full 50-item page, later-page selection, empty trailing page and Previous recovery. Superseded catalogue and membership reads cannot overwrite newer state. |
| Mutations and timing | RTL holds writes and post-write GETs to verify disabled repeated actions and no optimistic membership. Covers definite 403 rejection/retry, confirmed 204 followed by failed refresh, ambiguous timeout with committed and uncommitted outcomes, and failed reconciliation followed by reload recovery. Unknown membership disables writes; recovery uses GET without resubmitting. Client tests validate JSON, reject malformed/duplicate IDs, bound waits to eight seconds, propagate cancellation, omit credentials and never parse a 204 body. |
| Real browser journey | At 1280px and 360px, keyboard Dashboard -> Watchlists -> select S-01/XAAA -> Add -> page 2 -> select MSFT/XNAS -> Add -> reload -> open MSFT -> reload history -> Back -> open S-01 -> Back -> Remove MSFT -> new browser context -> re-add MSFT. Actual API GETs match complete expected membership; backend tests separately verify committed PostgreSQL rows and recreated-host persistence. Each journey observes exactly three PUTs and one DELETE, no POST/import or foreign-origin request. |
| Both Price history outcomes | Links contain exact UUID and no dates. MSFT resolves despite being off page one; both inputs initially equal `defaultPriceRange()`. Then Oct 30, 2026 is selected explicitly: each exact table value equals the real saved GET and Chromium detects one aligned candle/volume bar. Reload retains UUID/range. S-01 uses default dates, has no bars and renders the normal empty history, not a chart/table. Back returns to the clean Watchlists URL. |
| Shell and accessibility | Single Watchlists h1, active nav and dashboard-return link observed. Keyboard Tab/Enter/native select controls complete the workflow at both widths; focus moves to Reload watchlist after removing the focused row, with a visible outline. Status and error regions expose progress/results. Document scroll width never exceeds viewport width. Other three previews, fixture notices, unknown-route 404 and dashboard history remain covered by the eight database-independent shell tests. |

## 3. Command and evidence log

Commands ran from repository root unless marked frontend. Pinned tools were already installed:
.NET SDK 10.0.404 under `~/.dotnet`, EF 10.0.15, Node 24.22.3/npm 11.19.1 under
`~/.nvm/versions/node/v24.22.3`. Their directories were explicitly prepended to PATH.
Dependency manifests and lockfiles did not change; no package/tool restore or Chromium
installation was needed. Planned install commands (`dotnet restore --locked-mode`,
`dotnet tool restore`, `npm ci`, `npx playwright install chromium`) were **not run**.
Builds and tests used the existing installed dependency graph. No test was skipped.

| Where | Actual commands/checks | Final outcome |
| --- | --- | --- |
| Root | `git status --short --branch`; `git fetch origin main`; `git rev-parse HEAD origin/main`; `git merge-base --is-ancestor 1190d28e10b987328a8c311484328ff2a60511bd origin/main`; `git merge-base --is-ancestor origin/main HEAD`; upstream log/diff inspection | Exit 0; exact baseline and scope above. |
| Root | `docker run -d --rm --name m06-91e7e2b8-postgres -p 127.0.0.1:55446:5432 ... postgres:17.12`; bounded `docker exec ... pg_isready` loop | Exit 0; owned loopback database ready. Only dummy credentials supplied. |
| Root | `dotnet ef migrations add PersistentWatchlist --project backend/src/TradingAssistant.Infrastructure --startup-project backend/src/TradingAssistant.Api` | Exit 0; generated one additive migration plus designer/snapshot. |
| Root | `dotnet ef dbcontext info --project backend/src/TradingAssistant.Infrastructure --startup-project backend/src/TradingAssistant.Api --no-build` | Exit 0; confirmed test database, loopback port 55446 and five-second command timeout. |
| Root | `dotnet ef migrations script 20261128153241_DailyPrices 20261130172500_PersistentWatchlist --project backend/src/TradingAssistant.Infrastructure --startup-project backend/src/TradingAssistant.Api --no-build` | Exit 0; reviewed CREATE TABLE, UUID PK, restrictive FK and history INSERT only. An earlier no-build script before rebuilding the newly generated migration returned no SQL; explicit-target rerun supplied the reviewed SQL. |
| Root | `dotnet ef database update --project backend/src/TradingAssistant.Infrastructure --startup-project backend/src/TradingAssistant.Api --no-build` twice | Exit 0 each. Populated-M05 preservation/repeat evidence additionally supplied by the two upgrade integration cases. |
| Root | `dotnet test --no-restore --filter 'FullyQualifiedName~WatchlistTests\|FullyQualifiedName~StartupAndReadinessDoNotCreateSchema\|FullyQualifiedName~FreshAndPopulatedM03Upgrade'` | Exit 0; 17 integration cases passed, zero failed/skipped. No unit tests matched this targeted filter. |
| Root | `dotnet build --no-restore`; `dotnet test --no-build` with disposable `TRADING_TEST_CONNECTION` | Exit 0 each; zero build warnings/errors; **110 unit + 99 integration passed**, zero failed/skipped. |
| Root | `dotnet format --verify-no-changes --no-restore`; `dotnet ef migrations has-pending-model-changes --project backend/src/TradingAssistant.Infrastructure --startup-project backend/src/TradingAssistant.Api --no-build` | Exit 0 each; no model drift. Generated migration encoding was normalized first using scoped `dotnet format whitespace --no-restore --include backend/src/TradingAssistant.Infrastructure/Migrations/20261130172500_PersistentWatchlist.cs`. |
| Root | `bash -n scripts/dev.sh`; `env -u ConnectionStrings__TradingAssistant -u TRADING_TEST_CONNECTION node --test scripts/dev.test.mjs` | Exit 0; **6 passed**, zero failed/skipped. |
| frontend | `npm run lint`; `npm run typecheck`; `npm run test`; `NEXT_PUBLIC_API_BASE_URL=http://localhost:5080 npm run build` | Exit 0 each; **46 tests in 6 files**, zero failed/skipped. Production build includes static `/watchlists`, three preview paths and dynamic `/price-history`. |
| frontend | `env -u TRADING_TEST_CONNECTION npm run test:e2e` | Exit 0; **8 passed**, zero failed/skipped. Explicit offline API database; both localhost UI origins, shell accessibility, route history and fixtures passed. |
| frontend | `npm run test:e2e:prices -- watchlist.spec.ts`; then `npm run test:e2e:prices` with disposable connection | Final exit 0; **2 focused watchlist journeys**, then **all 6 integrated journeys passed**, zero failed/skipped. Real Next.js -> Kestrel -> PostgreSQL. |
| Root | `git diff --check`; `git diff --cached --check`; tracked diff plus untracked implementation review against fetched main; project-reference/manifests/provider diff checks | Final exit 0 for whitespace; dependency files, Domain and provider unchanged. No staged files. |
| GitHub | Hosted Foundation verify job and owner review for this working tree | **Blocked**: no submitted revision. Owner controls commit, push, PR and review. Existing hosted results cannot verify uncommitted M06 work. |

**Failures corrected before final evidence.**

- System PATH initially selected the wrong runtimes; used already-installed pinned runtimes.
- React lint rejected synchronous state initialization through the effect's async helper;
  initialization now remains in state defaults and read callbacks, with user retries updating
  progress explicitly. Fixed an unsupported RTL `exact` role option.
- Real Chromium exposed Price history writing its query parameters onto `/watchlists` during
  Back navigation. Route guards now prevent price URL synchronization/reads while leaving the
  page. Added a focused RTL regression; both watchlist journeys and all existing chart journeys pass.
- Generated migration BOM and a shared-client trailing blank line failed formatting/whitespace;
  normalized only those new changes and rechecked.
- The first launcher run inherited the EF connection variable from the validation shell.
  Its fake frontend correctly refused backend configuration (4 pass, 2 fail). Removing that
  variable for the rerun produced all six passes; no launcher source change was needed.

**Final unique test total: 275 passed, zero failed or skipped** (110 + 99 + 46 + 6 + 8 + 6).
Focused reruns are not counted again.

## 4. Criterion results

| ID | Check | Result | Evidence |
| --- | --- | --- | --- |
| M06-REP-001 | Baseline and scope | Pass | Exact fetched main/HEAD and ancestry in section 1; existing planning files preserved, M06 index links added. |
| M06-DB-001 | Safe migration | Pass | Both `FreshAndPopulatedM05UpgradePreservesAllValuesAndEnforcesMembershipConstraints` cases; direct EF target/SQL/update twice; PK/FK/no-default and full existing-data parity. |
| M06-API-001 | Read membership | Pass | `MembershipIsOrderedUsesCurrentCatalogueAndSurvivesARecreatedHostWithoutProviderCalls`: empty/exact shape, six-field parity, MIC/symbol order, same-symbol listings and metadata updates. |
| M06-API-002 | Ensure membership | Pass | `IndependentConcurrentAndRepeatedAddsCommitExactlyOneRow`: independent clients, repeated empty 204, one persisted sample member and fresh-client read. |
| M06-API-003 | Remove only membership | Pass | `RemoveAndRepeatDeletePreserveOtherMembershipCatalogueBarsAndRefreshAndAllowReAdd`: repeated known-ID delete, other member and exact catalogue/bar/refresh preservation. |
| M06-API-004 | Validation and contracts | Pass | PUT/DELETE invalid-ID matrix, unknown 404, safe database failure cases and `OpenApiDescribesBodylessWritesUuidReadShapeAndProblems`. |
| M06-ORG-001 | Browser writes stay local | Pass | Allowed preflights/writes for both loopback origins, foreign/null/combined Origin rejection without changes, originless clients; existing CORS regressions pass. |
| M06-UI-001 | Live Watchlists route | Pass | Real desktop/narrow journeys and eight smoke cases: Dashboard/nav/direct/reload, single h1, active link, dashboard return, other preview fixtures unchanged. |
| M06-UI-002 | Catalogue selection | Pass | RTL full/later/empty-trailing pages, same-symbol UUID selection, sample identity, separate read failures and opt-in setup; browser adds MSFT from page two. |
| M06-UI-003 | Add, remove and recover | Pass | RTL serialization, authoritative GET, stale-read guards, definite rejection, timeout/reconciliation, committed-write refresh failure/retry; browser removal/re-add. |
| M06-NAV-001 | Open the watched listing | Pass | Both real journeys assert date-free exact UUID links, off-page detail resolution, normal defaults, saved table/chart parity and empty history, reload/Back and no incidental mutations/imports. |
| M06-ACC-001 | Keyboard and narrow screen | Pass | Full Tab/Enter/native-select workflow at 1280/360px, visible focus after deletion, named status/alert regions and measured no horizontal document overflow. |
| M06-ARC-001 | Architecture and data boundaries | Pass | Application port/use cases, Infrastructure EF/store, API DTOs/DI/CORS. Production references unchanged. Shared typed bounded transport validates reads and handles empty 204. No package/provider/Domain/seed change or automatic migration. |
| M06-E2E-001 | Durable browser workflow | Pass | Two real integrated journeys compare membership with real API reads and a new browser context; PostgreSQL/API tests independently inspect committed membership and recreate the host against the same schema. |
| M06-TST-001 | Regression gates | Pass | Section 3: all 275 unique tests pass, plus build/type/lint/format/drift/whitespace checks. Six integrated tests retain the original import and chart journeys. |
| M06-OPS-001 | Review and closure | Blocked | README/index/report updated and working-tree fingerprints recorded. Foundation already discovers the new journey under `tests/prices`; actual hosted job and owner review require owner submission. No push/PR/deploy/merge authorized. |

## 5. Handoff

Scope includes the Application watchlist port/use cases, Infrastructure store/table and additive
migration, API routes/DI/policy, dedicated Watchlists route, paged accessible UI, shared typed
transport, focused tests, related shell assertions, Price history Back-navigation fix, README,
workflow step label and milestone documents. No dependencies, existing seed, Domain rule,
provider implementation or earlier historical report changed.

Local walkthrough: explicitly apply the reviewed latest migration to the intended local database,
then start the normal services. **Dashboard -> Watchlists -> choose catalogue listing -> Add ->
reload -> Open price history -> Back -> Remove.** Dates default normally; choose a known saved
range if necessary. An empty history is valid, and removal never deletes prices. No key is needed.

The test hosts shut down and dropped their isolated schemas: direct SQL counted **zero `m03_`
schemas**, and ports 3000/5080 were released. The owned disposable PostgreSQL container is stopped
after verification; no development container, volume or process is touched.

Owner actions: review the unstaged working tree and additive migration, commit/push/open a PR
when ready, obtain the hosted Foundation verify result including both watchlist journeys,
record owner review, then decide whether to merge. M06-OPS-001 stays Blocked until those
external closure requirements have evidence.
