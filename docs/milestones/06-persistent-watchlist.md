# Milestone 6 — Persistent watchlist

**M06 · Specification 1.0 · Implemented locally; verification recorded separately · 30 November 2026**  
Planning baseline is [main at `1190d28e10b987328a8c311484328ff2a60511bd`](https://github.com/jpdevpersonal/trading-platform/commit/1190d28e10b987328a8c311484328ff2a60511bd).

## 1. Objective

Open **Watchlists**, choose a catalogue listing, add it, and find it there after a restart. Open its saved Price history in one click. Remove it from the watchlist and keep its catalogue entry and price history.

## 2. Dependencies and baseline evidence

[Milestone 5 PR #5](https://github.com/jpdevpersonal/trading-platform/pull/5) merged into main at 15:19:45 UTC on 29 November 2026. Its merge commit equals the planning baseline. The [M05 verification report](05-daily-price-chart-verification.md) records 15 local passes and M05-OPS-001 pending at the time of the report. Subsequently the [Foundation / verify job](https://github.com/jpdevpersonal/trading-platform/actions/runs/46277517074/job/141392009429) passed for PR head `4ab0d7c567291fb7442ba33bb3dbb8e0ba1ab154`, including the real PostgreSQL browser step. GitHub listed zero submitted PR reviews when checked. The merge is verified, separate owner-review evidence is unconfirmed. The earlier M04 live-provider check is still recorded as blocked. Neither evidence gap prevents a keyless local watchlist or deterministic verification with saved bars.

Use [requirements](../requirements.md), [architecture](../architecture.md), [ADR 0001](../decisions/0001-local-first-modular-monolith.md), [engineering standards](../engineering-standards.md) and the [milestone index](../milestones.md).

| Inspected entry point on main | Consequence for M06 |
| --- | --- |
| `frontend/src/app/[section]/page.tsx`, `features/previews/section-previews.tsx` and `fixtures.ts` under `frontend/src/` | The generated `watchlists` section currently renders a fictional three-stock list and a shared sample banner. Replace only this route's content. If using a dedicated static route, exclude its slug from the dynamic route's generated paths and preview map. Keep the three remaining previews and unknown-route 404. |
| `frontend/src/lib/sections.ts`, Dashboard and workspace navigation | Keep the existing plural URL, nav label and active state. Change the Watchlists description and any dashboard wording that would identify the working page as a preview. Update the specific shell tests that expect fixture rows or zero buttons there. |
| `InstrumentEndpoints.cs`, `InstrumentCatalogue.cs`, `InstrumentReader.cs`, `frontend/src/lib/daily-prices.ts` | Catalogue list is paged with offset and limit, defaults 0/50, max 100, no count. It orders by exchange MIC then symbol. Reuse the existing typed listing/page contract and `listInstruments` (50/page); the UUID identifies a listing. |
| `frontend/src/app/price-history/page.tsx`, `features/prices/price-history.tsx` | The route accepts `instrument`, `from`, `to`. It resolves a deep-linked listing by ID, even outside the current catalogue page. `defaultPriceRange` supplies the last 30 completed New York calendar dates. The selected snapshot already drives the chart and table. |
| `TradingContext.cs`, `Persistence.cs`, `Program.cs`, `DailyPriceEndpoints.cs` | EF already owns instruments, daily bars and refreshes. The catalogue key is a UUID with a unique MIC/symbol pair. Default CORS is GET-only; price import uses a named policy plus explicit Origin validation. Reuse this boundary for new writes. |

## 3. In scope

One implicit watchlist per local application database. It starts empty and accepts any existing catalogue listing, including labelled samples and stocks without saved bars. The owner can browse catalogue pages, add/remove a listing and open Price history. These design defaults fit the current single-user architecture. No external account or key is required.

## 4. Out of scope

Named or multiple lists, accounts, sharing, sorting by preference, notes, alerts, screeners, ticker entry or discovery, live quotes, background imports, broker access, trade execution and deployment. Retain the existing explicit price import on its own page.

## 5. Technical design

### Storage and ownership

Add one Infrastructure EF migration after `20261128153241_DailyPrices` and update the model snapshot. Create `WatchlistMembers` with one column, `InstrumentId uuid`, a non-generated primary key and restrictive FK to `Instruments.Id`. Project member details by joining the catalogue. No parent list, user ID, copied instrument fields, timestamp, backfill or seed is needed. Removing a member deletes only its row.

Application owns list/ensure/remove use cases and the persistence port. Infrastructure implements the port with EF/Npgsql. API owns DTOs, OpenAPI, request validation, DI and route policy. Preserve Domain independence. Reuse the instrument projection where compatible. Prefer an atomic insert with a conflict target on the membership PK, or equivalent insert-safe behavior. A preliminary existence check alone cannot prevent concurrent duplicates. Do not swallow unrelated database errors. Propagate cancellation and use existing bounded database timeouts.

### HTTP contract

All routes are under `/api/v1`. Member writes are bodyless and address the instrument by its nonempty hyphenated UUID. A successful response reflects a committed change or an already-satisfied request.

| Method and path | Success | Other outcomes |
| --- | --- | --- |
| GET `/watchlist` | 200 JSON `{"items":[]}` on first use. Otherwise one catalogue projection per member, ordered by `exchangeMic`, then `symbol`. Return all members of this single local list. | Safe 500 Problem Details for unexpected database failure. Set `Cache-Control: no-store`. |
| PUT `/watchlist/items/{id}` | 204, empty body for first add and repeat add. | 400 malformed/zero UUID, 404 missing catalogue listing, 403 disallowed explicit Origin, safe 500 on unexpected failure. |
| DELETE `/watchlist/items/{id}` | 204, empty body whether a **known** listing is watched or already absent. | Same errors as PUT, including 404 when the catalogue UUID does not exist. |

Each member has `id`, `symbol`, `exchangeMic`, `name`, `currency` and `isSample` with the catalogue's existing JSON types. Use the same API UUID rules for both writes. Enforce a named, route-scoped CORS policy for configured loopback origins and the required methods/headers. Check any supplied Origin against the configured origins on both mutations, before side effects; allow originless local clients as the import endpoint does. Preserve the default and daily-price policies. Keep problem responses free of SQL, connection strings and stack traces.

### Browser behavior

Use the existing `/watchlists` entry from both Dashboard and navigation. Render catalogue choices and saved members separately. Show listing name, symbol, MIC, currency and sample status where applicable. Key options and actions by UUID. Support Previous/Next and a way back from an empty trailing page. Mark already-watched choices or disable Add. With an empty catalogue, explain the existing opt-in listing setup from the README and offer reload. Catalogue failure must not hide a successfully loaded watchlist or prevent opening a known member.

Use a typed, cancellable client with the existing public API base URL, bounded waits, omitted credentials and fresh reads. Validate list JSON and handle successful mutations without parsing a 204 body. Confirm membership from GET after mutations; serialize UI writes if convenient. Ignore stale or superseded reads. Distinguish a failed write from a confirmed write whose refresh failed. For an ambiguous timeout, reload membership before claiming the outcome; repeating the same intent is safe. Announce loading, success, errors and retry; preserve focus on a sensible control if a row disappears.

Use a real link to `/price-history?instrument=<encoded UUID>` on each row. Omit date parameters so the existing route sets both defaults. It uses the existing catalogue-detail and saved daily-prices GETs. Open, reload and Back perform no import or watchlist mutation. A stock with no saved bars is a valid destination. Existing saved-read, manual import, chart and table behavior remain covered by their suites.

## 6. Deliverables for implementation

One reviewed additive migration and snapshot, application/storage/API changes, a typed accessible Watchlists view, tests, README updates to the route and migration workflow, the M06 milestone-index row, and a filled [verification checklist](06-persistent-watchlist-verification.md). The [VS Code prompt](../../.github/prompts/milestone-06-persistent-watchlist.prompt.md) describes implementation order.

## 7. Acceptance criteria

All criteria are required. Results belong in the verification checklist.

| ID | Area | Pass condition and evidence |
| --- | --- | --- |
| M06-REP-001 | Baseline and scope | Record the fetched main SHA, ancestry and diff scope. Preserve owner edits and link M06 in the milestone index. |
| M06-DB-001 | Safe migration | From the populated M05 schema, migrate explicitly twice. Membership starts empty, all existing catalogue, OHLCV and refresh values survive, and the second update has no pending work. Verify the UUID primary/foreign key and restrictive delete rule on PostgreSQL. |
| M06-API-001 | Read membership | A fresh list returns 200 with an empty items array. With two listings sharing a symbol on different MICs, GET returns exactly the watched UUIDs, all six catalogue fields and deterministic MIC/symbol order. GET reflects current catalogue metadata. |
| M06-API-002 | Ensure membership | First and repeated PUT of a known UUID return empty 204. Two concurrent PUTs from independent clients also return 204 and leave exactly one committed row, visible to a new client/context. A sample or import-ineligible catalogue listing is eligible. |
| M06-API-003 | Remove only membership | DELETE of a watched listing and repeats for an unwatched known listing return empty 204. Another member, both instrument records, saved OHLCV and last-refresh metadata survive. Re-adding works. |
| M06-API-004 | Validation and contracts | For PUT and DELETE, malformed or zero UUID returns 400 and an unknown valid UUID returns 404, with no membership change. Development OpenAPI describes paths, success payloads, UUID and safe problems. A database failure returns a safe 500, never a successful empty list. |
| M06-ORG-001 | Browser writes stay local | Configured loopback origins pass watchlist PUT/DELETE preflights. A supplied disallowed Origin reaches neither write on a direct request and yields 403. Absent Origin works for local test clients. The existing health and daily-price CORS contracts still pass. |
| M06-UI-001 | Live Watchlists route | Dashboard and navigation open /watchlists with one Watchlists heading, active navigation and a dashboard return link. It displays actual membership on direct visit and reload. The three other preview routes retain their fixtures and sample notices. |
| M06-UI-002 | Catalogue selection | Select from the paged catalogue, including a later page. Show enough identity to tell same-symbol listings apart and mark sample rows individually. Distinguish empty watchlist, empty catalogue, page past the end, and failed reads. Empty catalogue offers existing opt-in setup guidance. |
| M06-UI-003 | Add, remove and recover | Explicit actions change the intended row. Refetch membership after a successful write. Guard repeated clicks and stale responses. Read/write failures give a retry path. A committed write followed by a failed refresh is identified as unconfirmed on screen and reconciles on retry. |
| M06-NAV-001 | Open the watched listing | The row link carries the exact UUID and omits dates. Price history selects that UUID even off page one, restores its normal default dates, and reads the correct saved chart/table or empty state. Reload and Back work. Opening sends no import or membership mutation. |
| M06-ACC-001 | Keyboard and narrow screen | At desktop and 360 CSS px, keyboard users can select, add, open and remove. Links/buttons identify their target, focus remains usable after deletion, progress/results are announced, and the page fits without horizontal document scrolling. |
| M06-ARC-001 | Architecture and data boundaries | Production references conform to ADR 0001. Typed client validates reads and handles empty 204s. No new package, provider call, credential exposure, broker write or automatic migration/seed. Only membership changes in this workflow. |
| M06-E2E-001 | Durable browser workflow | Run real Next.js → Kestrel → disposable PostgreSQL. Add two distinct listings, open one, return, remove one, reopen in a fresh browser context and compare membership with the API/database. A recreated API host on the same database reads the same membership. |
| M06-TST-001 | Regression gates | Record passing backend, EF drift, frontend, launcher, database-independent browser smoke and PostgreSQL browser suites, including existing import and chart journeys. A skipped or mocked persistence journey supplies no pass evidence. |
| M06-OPS-001 | Review and closure | Record the final tested revision, hosted verify job with the new journey and owner review evidence. Owner controls push, PR and merge. Keep local verification and hosted closure distinct. |

## 8. Testing

Use the phased checks and concrete scenarios in the [checklist](06-persistent-watchlist-verification.md). Use an owned loopback PostgreSQL database ending in `_test`. Exercise both a populated M05 upgrade and an empty watchlist. Verify navigation and persistence with the real API. Keep tests independent of provider keys, wall-clock fixture availability and browser storage.

## 9. Definition of done

Record evidence by ID and run the existing PR gates plus the new journey. Local implementation is ready for owner review when all local criteria pass. Track hosted checks and owner review under M06-OPS-001. Record any blocked requirement and missing evidence. The owner controls push, PR and merge.

## 10. Completion report

The [verification checklist](06-persistent-watchlist-verification.md) records implementation and actual local checks. Hosted verification and owner review remain separate closure requirements.
