# Checks

Run `npm ci` and `npm run check` from the root. The Node tests in [tests](tests)
exercise the same functions imported by the dashboards. Both production builds must pass.
The [GitHub Actions entry point](../.github/workflows/ci.yml) also validates the Compose
configuration on pull requests and pushes to main. There is no deployment job.

## Database job

Run `bash pipeline/test-database.sh` with Bash, PostgreSQL 17 client tools and a
disposable local PostgreSQL 17 server. Configure standard libpq connection settings
(`PGHOST`, `PGPORT`, `PGUSER` and a password file if needed). The test account needs
database and role creation rights. The script creates an isolated database, applies
migrations twice, exercises constraints and a restricted writer, races two checkouts
for a single unit and drops only the database it created. CI uses a fresh service
container with test-only credentials.
