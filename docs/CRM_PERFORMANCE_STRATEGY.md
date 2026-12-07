# CRM Performance and Calling Summary

## Implemented

### Calling Desk range summary

- Open Calling Desk > Range Summary. Choose inclusive From/To dates and either All sources (the default) or one accessible source.
- Dates use India time. Future end dates are rejected; a request covers at most 366 inclusive days. Longer histories can be reviewed in consecutive ranges.
- PostgreSQL aggregates the complete matching activity history, not the visible 50-row queue or a capped API row download.
- Admins see team calls. Sales users see their own recorded calls against leads currently shared with them. Existing source/access checks remain enforced server-side.
- Calls dialed, connected, interested/follow-up, not interested and meetings are call-event counts, not distinct people. Unique leads called is a distinct count.
- Outcomes and daily charts use the selected date range. The separately labelled current active lead status is a current snapshot, not a reconstructed historical status.
- Archived leads' historical calls are included when the lead remains accessible. Permanently deleted activity cannot be reconstructed.
- Summary requests are cancellable and independent from queue pagination. No lead export or new Sales data download is introduced.

### Reduce repeated network work

- `authFetch` shares concurrent identical simple GET requests. Every caller receives a separately readable response.
- There is no completed-response cache, so subsequent requests still fetch current data. Auth changes and mutations invalidate pending shared reads.
- Requests with cancellation signals remain independent. Mutations are never deduplicated.
- Calling Desk directory and lead reads run concurrently instead of serially.
- Dashboard birthday retrieval overlaps other dashboard work. Notification generation still finishes before notification counts are read.

### Reduce first-render JavaScript

- Dashboard charts and Calling Desk insights load through lazy component boundaries with loading placeholders.
- KYC spreadsheet code loads only when exporting, not whenever the tracker opens.
- The range summary loads when its tab is opened, rather than adding chart and form work to the initial queue view.

### Reduce server and database work

- Task performance calculations group activity by task once instead of scanning all activity for every task. Existing lifecycle calculations are retained.
- New indexes support active source/status queue reads and date/actor call-history scans.
- Range aggregation stays in PostgreSQL and returns compact counts/daily series rather than transferring every call to the browser.

## Deployment

1. Apply `supabase/migrations/202612070001_sales_range_summary_performance.sql` after the existing Sales migrations, using the Supabase SQL editor or the project's migration workflow.
2. The migration adds indexes and a role-checked summary function. It does not delete, rename, backfill or rewrite client/lead/activity records. It is rerunnable.
3. Index creation can briefly lock writes; schedule a quiet period for a large production database.
4. No new application npm dependencies or environment variables are required. Local PostgreSQL-compatible test dependencies were installed outside the repository only.
5. Open Range Summary and check All sources, an individual source, an empty period, and both Admin and Sales accounts. A missing migration produces a specific setup error rather than a misleading zero count.

## Verification

- Automated coverage includes over 15,000 call records, India-time date boundaries, full-data aggregation, role separation, invalid dates and migration idempotence without record loss.
- Request tests cover concurrent read deduplication, independently readable responses, fresh subsequent reads, auth/mutation invalidation and independent abortable requests.
- Existing Calling Desk bucket, source, bookmark, EOD, notification, user visibility and performance regressions were run alongside these tests: 32 tests passed.
- Browser checks use mocked API data with the actual Calling Desk UI at 1440px and 390px, including mobile dark mode, date filtering, summary charts, no horizontal overflow and existing call-edit flows. Database integration is covered separately by SQL tests, not the mocked browser.

```powershell
$env:PGLITE_MODULE = "<external-test-runtime>/node_modules/@electric-sql/pglite"
node --experimental-vm-modules --test --test-concurrency=1 scripts/test-auth-fetch-performance.mjs scripts/test-sales-range-summary.mjs scripts/test-sales-lead-buckets.mjs scripts/test-sales-calling-workspace.mjs scripts/test-user-visibility.mjs scripts/test-calling-followup-eod.mjs scripts/test-sales-tools-notifications.mjs
```

## Measurement and Next Steps

- Record production-build cold/warm navigation times, dashboard API duration, request count and transferred JavaScript before claiming a percentage improvement. Development compilation time is not a production load-time benchmark.
- After applying the indexes, inspect query plans and timings on representative production-size staging data. Track slow API routes and database calls independently from browser render time.
- Audit other large dashboard/report reads for database API row caps; this change removes that limitation for the new range summary, not every existing report in the CRM.
- Prioritize measured slow routes for server aggregation, pagination and narrower selects. Do not add long-lived authenticated response caches without explicit per-user isolation and mutation invalidation.
- Move periodic notification generation to scheduled jobs only with a durable retry/deduplication strategy; do not make delivery depend solely on a browser visit or an unawaited server promise.

No production speedup percentage or live-database performance result is asserted by these changes. Production timing and live migration verification remain deployment checks.
