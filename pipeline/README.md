# Checks

Run `npm ci` and `npm run check` from the root. The Node tests in [tests](tests)
exercise the same functions imported by the dashboards. Both production builds must pass.
The [GitHub Actions entry point](../.github/workflows/ci.yml) also validates the Compose
configuration on pull requests and pushes to main. There is no deployment job.

## Database job

From the repository root run `npm ci --prefix backend/services/commerce` and
`npm test --prefix backend/services/commerce` for cache unit tests.

With Docker Compose and Bash, after reviewing the SQL Server Developer license,
run `ACCEPT_EULA=Y bash pipeline/test-commerce.sh`. The script creates a unique
Compose project with generated local passwords and temporary ports. It installs
the schema twice, runs integration tests against SQL Server 2022 and Redis
and removes only that test project and its volume on exit. Use this script
for integration tests. The fixtures are intended for an empty test database.

The tests cover access to cached reads, cache hits and invalidation, duplicate
receipts, rejected batches, stock lifecycle, competing reservations, customer
history, duplicate payments and an offline cache.
