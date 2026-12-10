# Worlds / Feed initial loading — 2026-12-08

Production baseline: `2452236f7544dbbc5fe5ebbffece805c6722268a`, Chrome Weile, signed-in applicant, 390×844. Browser cache retained. CUA timings include the automation bridge and navigation completion; media is excluded from core readiness.

| Scenario | Worlds | Feed |
| --- | ---: | ---: |
| Today's monitor, new-tab median (three samples) | 3683 ms | 2001 ms |
| First navigation via primary tabs | 4133 ms | 1210 ms |
| Return via primary tabs, sample 2 | 105 ms | 219 ms |
| Return via primary tabs, sample 3 | 160 ms | 182 ms |

Core readiness: Worlds location/device state, queue and selected tabpanel; Feed actual articles. These samples measure the current production build, before this change.

## Findings and changes

- The round feed loaded all published rounds, their assets, responses and authors before discarding closed investigations. A read-only production count found 186 published rounds and zero current public voting windows. Shortlist worlds with a possible public window or eligible original-submitter fallback before loading details. Keep every published day in the current replay cycle for shortlisted worlds; history reads remain complete. The Explore update on main now requests complete history for its observation feature, so that page deliberately retains its full-history read; shortlisting applies to live-only consumers. The final response-based eligibility check remains authoritative.
- Video catalog metadata was awaited on the core page path. Start that read independently and resolve it inside a video-only Suspense boundary; room state, queue and dispatch can render with the existing video fallback while it streams.
- Room registry, jobs and round state had avoidable sequential queries. Share the request's verified user and load independent reads concurrently. The effective-access RPC is deduplicated only within a server render, never across users.
- Load the legacy and round feeds concurrently, load legacy task rows alongside world metadata, and start the current observation lookup as soon as the viewer is available rather than after the entire feed.
- Feed previously waited for browser hydration and client auth, then made a server-action round trip for its first page. Begin that existing authenticated read in the page's server render. Pass a timestamped snapshot to the existing account-scoped client cache. Reject snapshots for another account/role, prefer newer cached edits/ranges and revalidate stale router payloads.
- Remove the optional outer Worlds page argument default that failed Next's generated page-prop type constraint on the current main revision.

The feed view's read-only privileged EXPLAIN completed in 0.688 ms (planning 12.437 ms). This is a database execution check, not an authenticated PostgREST/RLS latency measurement or an end-user speed result. No database indexes, schema, permissions, production data or environment configuration were changed.

## Verification

- `npm run design:check`: passed.
- `npx tsc --noEmit`: passed after production type generation.
- `npm run lint`: zero errors; 26 existing warnings.
- `npm test`: 131 files, 1190 tests passed; no live services used by tests.
- `npm run build`: passed, production webpack build.
- Regression coverage: empty dispatch avoids archive detail reads; active worlds keep earlier days; expired fallback remains registered-original-submitter-only; complete history and >1000 response counts; server Feed snapshots reject logout/account/role changes; existing cache invalidation/edit tests.
- Preview browser QA: results and the exact tested deployment are recorded in PR #360. Post-release signed-in timing comparison remains pending. The production measurements above must not be presented as after-change timings.

Visual scope: existing layouts, type scale, controls and content rendering retained. Reference: `docs/design-system.md` and existing production Worlds / Feed. Browser QA should use 390×844 first, then desktop, and verify feed return, stale refresh and public visitor behavior without production writes. Production sign-in cookies must not be exported to a preview host.
