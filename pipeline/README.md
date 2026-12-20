# Checks

Run `npm ci` and `npm run check` from the root. The Node tests in [tests](tests)
exercise the same functions imported by the dashboards. Both production builds must pass.
The [GitHub Actions entry point](../.github/workflows/ci.yml) also validates the Compose
configuration on pull requests and pushes to main. There is no deployment job.
