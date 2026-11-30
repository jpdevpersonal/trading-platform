# Milestone 6 - Independent verification

**30 November 2026 | 14 Pass, 1 Fail, 1 Blocked | Fixes required.**
Tested the committed implementation at `b7e92d0412ebcae4f9d80c1b3b49d658c826e53b`.
This is the current checklist for the [M06 specification](06-persistent-watchlist.md).
The [implementation-time report](https://github.com/jpdevpersonal/trading-platform/blob/b7e92d0412ebcae4f9d80c1b3b49d658c826e53b/docs/milestones/06-persistent-watchlist-verification.md)
is historical, not evidence of this rerun.

## Findings

**Medium - A confirmed first add can still be presented as an empty watchlist (M06-UI-003).**
In [the member section](../../frontend/src/features/watchlist/watchlists.tsx#L158),
the alert describes the failed refresh, but the next paragraph renders the last empty
array as a fact about *current* membership. It even invites another add while Add is disabled.

1. Open `/watchlists` on an empty list, wait for the catalogue and membership to load, and select a listing.
2. Let the PUT reach the real API. Fail **only the next membership GET**: in Playwright, after the initial load and before Add, use `await page.route('**/api/v1/watchlist', route => route.abort(), { times: 1 })`.
3. Activate Add. Observed: empty HTTP 204; an independent GET already contained the selected UUID. On the same screen Chromium displayed **both** “Write confirmed by the API, but current membership is unconfirmed.” and **“Your watchlist is empty. Choose a catalogue listing below to add it.”**
4. Activate **Reload watchlist**. The saved row appears, the alert clears, and no second PUT is sent. There was no lost write. The defect is the conflicting status *before* retry.

The [component regression](../../frontend/src/features/watchlist/watchlists.test.tsx#L98) checks the alert, disabled button, absence of rows and successful retry, but not the contradictory empty-state text. Acceptance on recheck: while membership is unconfirmed, do not assert that the current list is empty; preserve the GET-only recovery and usable previously saved links.

## Checkout and isolation

- Initial `git status --short --branch --untracked-files=all`: `## milestone-6-watchlist...origin/milestone-6-watchlist`, no file entries. No staged, unstaged or untracked implementation edits. No checkout, reset, stash, commit, push or merge during verification.
- `git fetch origin main`; fetched `FETCH_HEAD` and `origin/main` = `503a530896bf251ed635835cb5a8b1dd8b523f22`. `git ls-remote --heads origin main milestone-6-watchlist` also matched main and the tested HEAD. `git merge-base --is-ancestor` returned 0 for M05 `1190d28e10b987328a8c311484328ff2a60511bd` to both main and HEAD, and for main to HEAD.
- `git log --oneline 1190d28..HEAD`, `git rev-list --count origin/main..HEAD`, `git diff --name-status origin/main` and `git diff --shortstat origin/main`: one M06 commit, 35 files, +1698/-62 before this report. The M04 provider fix and its merge (`7b82ad3`, `503a530`) are already on main. M06 adds the membership migration/store/use cases/API, Watchlists route/client and tests; adjusts previews, Price history Back handling, docs and CI step label. No production project references, dependency manifests/locks, Domain, provider or seed changes.
- Owned PostgreSQL 17.12 container `m06-verify-f44f3120`, published only at `127.0.0.1:32769`, database `m06_verify_test`, dummy credentials. Repository suites used unique isolated schemas; the independent upgrade, process restarts and production-browser probes used **the same public schema** in that disposable database. No development DB or live provider was used.

## Acceptance checklist

Each result is local unless marked otherwise. Independent observations are detailed below;
the named repository tests were also run, not just inspected.

| ID | Result | Evidence |
| --- | --- | --- |
| M06-REP-001 | Pass | Clean initial checkout, fetched SHA and all three ancestry checks above. Reviewed committed delta against fetched main and checked for local changes. [Index](../milestones.md) links M06. |
| M06-DB-001 | Pass | Populated public M05 schema upgraded twice: 51 instruments, 1 OHLCV row, 1 refresh, identical ordered-data SHA-256 at all three checkpoints, zero initial members. Inspected SQL and PostgreSQL PK/restrictive FK. Both fresh/upgrade integration cases also checked no pending migrations, non-null UUID/no default, and actual constraint violations. |
| M06-API-001 | Pass | Live GET: 200, `Cache-Control: no-store`, `{"items":[]}`. `MembershipIsOrderedUsesCurrentCatalogueAndSurvivesARecreatedHostWithoutProviderCalls` checked current six-field catalogue projections, two same-symbol MICs, MIC/symbol order, and reflected metadata edits. |
| M06-API-002 | Pass | Barrier-synchronized independent clients PUT the same sample: `(204, 0 bytes)` twice; SQL and a new HTTP client saw exactly one UUID. `IndependentConcurrentAndRepeatedAddsCommitExactlyOneRow` also covered repeat PUT. |
| M06-API-003 | Pass | First and repeat DELETE and re-add passed in `RemoveAndRepeatDeletePreserveOtherMembershipCatalogueBarsAndRefreshAndAllowReAdd`. In the production browser, deleting MSFT left S-01; the removed stock's exact bar and refresh remained readable in a fresh context/API and the DB digest did not change. |
| M06-API-004 | Pass | [Watchlist integration tests](../../backend/tests/TradingAssistant.IntegrationTests/WatchlistTests.cs) exercised both writes with malformed/zero, noncanonical and missing IDs (400/404; no side effects), response schemas/UUID/bodyless 204 in development OpenAPI, and safe 500 Problem Details for GET, PUT and DELETE on DB failure. |
| M06-ORG-001 | Pass | Both loopback origins passed preflight and actual PUT/DELETE; direct foreign, null and combined explicit origins returned 403 and membership was unchanged. Originless production PUT/DELETE succeeded. Full backend run retained default health and daily-price CORS coverage. |
| M06-UI-001 | Pass | Eight shell journeys included Dashboard and nav entry, separate direct routes, one h1, active destination, Dashboard return and unchanged preview fixtures/notices. Real watchlist rows survived reload. |
| M06-UI-002 | Pass | Browser added S-01 on page one and MSFT on page two. [Component cases](../../frontend/src/features/watchlist/watchlists.test.tsx) covered same-symbol choices by UUID/MIC, sample labels, empty catalogue with opt-in guidance, empty trailing page/Previous, and independent catalogue/member read failures. Post-write stale empty state is recorded separately under UI-003. |
| M06-UI-003 | **Fail** | Real 204 + failed follow-up GET reproduced the contradictory present-tense empty state above. Retry reconciled without repeating the write. Serialization, stale reads, definite rejection and ambiguous timeout/retry cases otherwise passed. |
| M06-NAV-001 | Pass | Date-free link selected the exact page-two UUID. Independently checked default dates, saved table/chart, empty sample, reload and clean Back URL. Only the two intentional PUTs and one DELETE occurred in the completed independent journey, including the fresh context; no import. |
| M06-ACC-001 | Pass | Both 1280 and 360 CSS px keyboard journeys passed. Tab/native select/Enter reached add, open and remove; target-specific names, status/alert regions and visible focus on Reload after deletion. Independent 360 px run measured viewport/document widths `360/360`. Accuracy of the error message is judged under UI-003. |
| M06-ARC-001 | Pass | [Application port](../../backend/src/TradingAssistant.Application/Watchlist.cs), [Infrastructure store](../../backend/src/TradingAssistant.Infrastructure/WatchlistStore.cs) and [API boundary](../../backend/src/TradingAssistant.Api/WatchlistEndpoints.cs) follow ADR 0001. Inspected production references and migration. Validated fresh JSON, duplicate rejection, cancellation/timeout, omitted credentials and empty 204 handling. Zero synthetic provider calls in the host recreation test; no automatic migration/seed, package or broker change. |
| M06-E2E-001 | Pass | Production Next -> Kestrel -> real PostgreSQL, two page-separated adds, reload, open, Back, removal, fresh Chromium context. Surviving UUID matched the independent GET and direct SQL. A new Kestrel process on the **same database after the browser workflow** returned the same survivor and removed stock's saved values. |
| M06-TST-001 | Pass | All 275 unique repository tests passed, zero failed/skipped. Includes real PostgreSQL import/repeat/failure recovery, chart fallbacks and both timezone regressions. Build, format, EF drift, lint, typecheck, production build and launcher syntax passed. The independent UX finding is not covered by the green gates. |
| M06-OPS-001 | **Blocked** | Tested HEAD is already on `origin/milestone-6-watchlist`. GitHub PR queries by branch and SHA returned zero; Actions listed zero workflow runs for that branch. [Foundation](../../.github/workflows/foundation.yml) triggers on `pull_request`, not branch push. No hosted verify job or owner review for this revision was evidenced. No submission or approval performed by verifier. |

## Independent data and browser evidence

1. Applied EF to `20261128153241_DailyPrices`. In native `psql` inserted 50 sample listings on XAAA (`S-01` through `S-50`), MSFT/XNAS, one synthetic 2026-11-23 bar and one refresh. Compared counts and SHA-256 of ordered JSONB of **all columns** of `Instruments`, `DailyPrices` and `DailyPriceRefreshes` before M06, after update #1, after update #2, and after browser removal. Every result was `51|1|1|ce449c3663cf233ead99b9e29c7b7f7c9cd21227313f0f037997180b3c3ec2a3`.
2. Direct SQL found three applied migrations and zero rows in `WatchlistMembers`. `pg_get_constraintdef` reported `PRIMARY KEY ("InstrumentId")` and `FOREIGN KEY ("InstrumentId") REFERENCES "Instruments"("Id") ON DELETE RESTRICT`. EF's incremental SQL created only this table and its migration-history entry.
3. Two `urllib.request` clients on a `threading.Barrier(2)` added `10000000-0000-0000-0000-000000000001` concurrently. Direct `SELECT "InstrumentId", count(*) FROM "WatchlistMembers" GROUP BY 1` returned that UUID and `1`. Stopped Kestrel PID 118294, started PID 118597 with the identical connection, verified readiness and the same UUID by GET. Reset just that membership with DELETE before starting the browser check.
4. Using the production build at 360 px, induced the single GET failure described above on the first add, then reconciled. Added MSFT `20000000-0000-0000-0000-000000000002` from page two. Reloaded; both rows were present. The link was exactly `/price-history?instrument=20000000-0000-0000-0000-000000000002`. On New York date 2026-11-30 the expected defaults were **2026-10-31 through 2026-11-29** (checked as literals, not computed with the code under test). Saved chart and table showed the November 23 bar with `123.1234567891 / 128 / 119 / 125 / 587.5`; reload preserved it. Back, open S-01: its exact UUID, the same dates, normal “No imports yet” state and no table. Back again returned to `/watchlists`.
5. Removed MSFT. Fresh browser context saw only S-01; opening the removed MSFT directly in that context showed the identical bar and chart **without re-adding it**. Across both contexts the browser API-write trace was exactly `PUT S-01`, `PUT MSFT`, `DELETE MSFT`; no POST. Direct SQL again contained only S-01. Stopped the API and started PID 120361: readiness OK, same single UUID, same MSFT OHLCV, refresh `2026-11-24T11:22:33Z` and refresh range `2026-11-23` to `2026-11-23`. All restarts used the same populated public schema.

## Command log

Ran from the root unless marked frontend. Used already-installed .NET SDK 10.0.404, EF 10.0.15,
Node 24.22.3, npm 11.19.1 and Chromium. Prepended `$HOME/.dotnet` and
`$HOME/.nvm/versions/node/v24.22.3/bin` to PATH. For EF below, `$EF` denotes
`--project backend/src/TradingAssistant.Infrastructure --startup-project backend/src/TradingAssistant.Api --no-build`.
`TRADING_TEST_CONNECTION` (tests) and `ConnectionStrings__TradingAssistant` (EF/production API)
were explicitly scoped to the loopback test target above.

| Commands actually run | Result |
| --- | --- |
| `docker run -d --rm --name m06-verify-f44f3120 -p 127.0.0.1::5432 -e POSTGRES_DB=m06_verify_test -e POSTGRES_USER=trading_test -e POSTGRES_PASSWORD=dummy_test_only postgres:17.12`; `docker port m06-verify-f44f3120 5432/tcp`; `docker exec ... pg_isready -h 127.0.0.1 -U trading_test -d m06_verify_test` | Ready on the assigned loopback port. |
| `dotnet build --no-restore`; `dotnet format --verify-no-changes --no-restore` | Passed; build 0 warnings, 0 errors. |
| `dotnet ef dbcontext info $EF`; `dotnet ef migrations has-pending-model-changes $EF`; `dotnet ef migrations script 20261128153241_DailyPrices 20261130172500_PersistentWatchlist $EF` | Correct DB/port, 5-second command timeout, no model drift; reviewed additive SQL. |
| `dotnet ef database update 20261128153241_DailyPrices $EF`; seed/snapshot via `docker exec -i m06-verify-f44f3120 psql -X -v ON_ERROR_STOP=1 -At -U trading_test -d m06_verify_test`; `dotnet ef database update $EF`; `dotnet ef database update --verbose $EF` | Both M06 updates completed; schema/data checks above. |
| `dotnet test --no-build --filter 'FullyQualifiedName~WatchlistTests\|FullyQualifiedName~StartupAndReadinessDoNotCreateSchema\|FullyQualifiedName~FreshAndPopulatedM03Upgrade'`; `dotnet test --no-build` | Focused: 17 integration, no matching unit tests. Full: **110 unit + 99 integration**, 0 failed/skipped. Focused cases not counted twice. |
| `bash -n scripts/dev.sh`; `env -u ConnectionStrings__TradingAssistant -u TRADING_TEST_CONNECTION node --test scripts/dev.test.mjs` | Syntax OK; **6 passed**, 0 skipped. |
| frontend: `npm run lint`; `npm run typecheck`; `npm run test`; `NEXT_PUBLIC_API_BASE_URL=http://localhost:5080 npm run build` | All passed. **46 tests in 6 files**, 0 skipped; `/watchlists` static, `/price-history` dynamic, three generated preview paths. |
| frontend: `env -u TRADING_TEST_CONNECTION npm run test:e2e` | **8 passed**, 0 skipped; database-independent shell, not persistence evidence. |
| frontend: `npm run test:e2e:prices -- watchlist.spec.ts`; `npm run test:e2e:prices` with disposable connection | **2 focused**, then **6 full**, 0 failed/skipped. Real Next/Kestrel/PostgreSQL; synthetic upstream for import regressions only. |
| `dotnet backend/src/TradingAssistant.Api/bin/Debug/net10.0/TradingAssistant.Api.dll --contentRoot "$PWD/backend/src/TradingAssistant.Api"` (three successive processes); frontend: `npm run start -- --hostname 127.0.0.1 --port 3000`; `curl -fsS`, `python3 -` HTTP concurrency/restart checks, `node` with Playwright Chromium via stdin, native `psql` queries | Independent production-mode scenarios above; blank provider key, explicit loopback URLs. First ad hoc probe stopped on a locator matching Next's route announcer as well as the app alert. Reset the single test member, scoped the locator to “Your watchlist”, reran the entire journey and reproduced the UI defect. The selector error is not an application failure. |
| `git diff --check`; `git diff --cached --check`; `git diff --check origin/main` | Working/staged checks clean. Whole branch vs main exited **2** solely for an existing Markdown hard break at [spec line 3](06-persistent-watchlist.md#L3); not a runtime failure. Left intact. |
| `docker stop m06-verify-f44f3120`; `docker ps -a --filter name=m06-verify-f44f3120`; `ss -ltnp '( sport = :5080 or sport = :3000 )'` | Zero remaining `m03_` schemas before shutdown. Owned container removed; neither application port listening. |

No dependency install/restore, migration generation or formatting rewrite was needed or run:
this verified the existing implementation without changing it. The count of **275** is
`110 + 99 + 46 + 6 + 8 + 6`; focused reruns and independent probes are excluded.
Hosted CI and owner review are not included in local passes.

**Verdict: fixes required.** Leave the UI change, hosted submission and merge decision to the owner.
