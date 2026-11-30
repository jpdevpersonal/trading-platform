---
name: milestone-06-persistent-watchlist
description: Implement and verify one PostgreSQL-backed local watchlist and its Price history links
agent: agent
---

# Implement Milestone 6 locally

Invoke this prompt in VS Code Copilot Agent mode in the full `jpdevpersonal/trading-platform` checkout when ready to implement. Invocation authorizes local M06 work with the design choices in the [specification](../../docs/milestones/06-persistent-watchlist.md). The [checklist](../../docs/milestones/06-persistent-watchlist-verification.md) contains the verification scenarios, commands and result rows. Complete all 16 criteria. Leave push, PR, deployment and merge to the owner.

## 1. Establish the baseline

Read `AGENTS.md`, `.github/copilot-instructions.md`, README, `docs/requirements.md`, `docs/architecture.md`, ADR 0001, `docs/engineering-standards.md`, `docs/milestones.md`, the M05 report and both M06 documents. Inspect workspace status, fetch current main, verify the M05 merge `1190d28e10b987328a8c311484328ff2a60511bd` is in its ancestry, and record exact SHAs. Work locally from fetched main on an M06 branch, preserving unrelated edits and extracted planning files. If main advanced, inspect intervening changes and adapt compatible paths. Raise an actual architecture or scope conflict before changing the plan. Add the M06 row to the index, linking both documents. Outline phases/checks before editing.

Inspect `frontend/src/app/[section]/page.tsx`, section metadata, dashboard, WatchlistsPreview and fixtures, Price history route/view and typed daily-prices client. Inspect catalogue DTOs, ordering and UUID validation, EF model/migrations, API CORS/origin handling, both Playwright configs, BrowserHost, existing shell assertions and Foundation workflow.

## 2. Build the membership API and verify it on PostgreSQL

Implement only the single implicit watchlist. Add one Infrastructure membership table with non-generated instrument UUID PK/restrictive FK. Join to Instruments for reads. Review generated migration SQL and snapshot, test upgrade from populated M05 and apply twice on a disposable loopback database ending in `_test`. Keep existing data and prior migrations intact. Follow the repository's layer boundaries, cancellation, bounded waits, safe errors and DI. No new packages or external integration are needed.

Implement the spec's GET `/api/v1/watchlist` and bodyless PUT/DELETE `/api/v1/watchlist/items/{id}`. Match exact statuses, identity fields, ordering, repeat-write and concurrent-write behavior. Use a route-specific CORS policy and check explicit origins on both writes. Add real PostgreSQL/API tests, including concurrent clients, new-host persistence, removal isolation, unknown UUIDs, OpenAPI and rejected origins. Verify this phase before building the UI.

## 3. Replace the preview and connect Price history

Keep Dashboard and navigation pointing at `/watchlists`. Replace that route's fixture content and outdated copy. Preserve the other previews. Reuse paged catalogue access; identify all actions by listing UUID, show exchange and sample status and support pages beyond the first 50. Use a typed client which handles bodyless 204. Implement independent list/catalogue state, explicit add/remove, authoritative refresh, bounded requests, stale-result protection, error recovery and accessible keyboard focus.

Link each watched row to `/price-history?instrument=<encoded UUID>`. Let the existing page supply dates and load its saved chart/table or empty state. Do not import prices on navigation, contact providers, or change the price API. Cover UI behavior with focused component/client tests. Amend stale fixture-only shell assertions for this route and retain the remaining regression coverage.

## 4. Verify, document and hand off

Run the checklist end to end. Use existing fixtures and the real integrated browser host; run add → reload → open later-page listing → Back → remove → new browser context. Exercise saved and empty histories, database persistence across a new API host, keyboard navigation, narrow layout, failed/ambiguous writes and recovery. Retain the database-independent shell suite and the existing import and chart journeys. Ensure hosted CI will run the new real-database browser test.

Update focused README instructions and the milestone index. Fill the checklist using actual command outcomes, test names, revisions and observations per ID. Keep credentials, licensed values and private data out of logs and reports. Report any failures, blockers and remaining hosted/owner actions truthfully. End with the local walkthrough and criterion status summary. Do not mark hosted verification or owner review as passed without evidence.
