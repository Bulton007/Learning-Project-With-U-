# Checks

Run `npm ci` and `npm run check` from the root. The Node tests in [tests](tests)
exercise the same functions imported by the dashboards. Both production builds must pass.
The [GitHub Actions entry point](../.github/workflows/ci.yml) also validates the Compose
configuration on pull requests and pushes to main. There is no deployment job.

## API and database job

With Java 21 and Maven 3.9, run `mvn -f api/pom.xml verify` from the repository
root. This runs HTTP tests with a simulated auth store and creates the runnable
JAR used by the integration script. Leave loopback ports 8090 through 8094 free.

From the repository root run `npm ci` to install all three workspaces. Run
`npm test -w @bytebay/commerce` for cache tests. The root tests also import the
migration entry point without opening a database connection.

With Docker Compose and Bash, after reviewing the SQL Server Developer license,
run `ACCEPT_EULA=Y bash pipeline/test-commerce.sh`. The script creates a unique
Compose project with generated local passwords and temporary ports. It installs
the schema twice, runs integration tests against SQL Server 2022 and Redis
and removes only that test project and its volume on exit. Use this script
for integration tests. The fixtures are intended for an empty test database.

The tests cover access to cached reads, cache hits and invalidation, duplicate
receipts, rejected batches, stock lifecycle, competing reservations, customer
history, duplicate payments and an offline cache. The final test starts Spring
and Node with separate restricted SQL logins and checks registration, login,
customer order isolation, seller access changes, logout, expiry, account
disablement and rate limiting through the public API.

The five-process test also checks route isolation, independent service keys,
SQL permissions and catalog browsing while the orders service is down.
The first-run job builds the Docker images, starts the local launcher and
verifies readiness, catalog, filters and guest sessions through both Vite
proxies. It also registers a disposable customer and signs in.

## Browser integration

To exercise the production React bundles with real Spring Boot and SQL Server
sessions, run `npm ci` and `npm run build` at the root before the integration
script. Export `CHROME_BIN` as the full path to a Chrome or Chromium executable.
CI runs this check on every PR. The test starts two Vite previews on loopback
ports 4173 and 4174 and covers registration, validation, sign-in, cookie
isolation, reload, role assignment and removal, and logout.

The browser check also verifies empty and populated order history, original
prices, returns, saved items, seller switching, warehouse filters, incoming
shipments and stock searches. Only disposable test accounts receive fixtures.

The [admin browser scenario](operations.mjs) creates a warehouse, a SKU,
a supplier and a purchase order. It tests a partial receipt, a hold, resulting
availability, journal entries and deactivation at mobile width. The API tests
also reject over-receipts, stale edits, conflicting replays and seller mismatches.

The [storefront browser scenario](storefront.mjs) follows the same SKU across
the two apps. Receiving three units and holding one leaves two for sale. A
customer searches and filters, checks specifications, saves the SKU, adds both
units and reloads. After deactivation the SKU disappears from search and its
cart line can be removed. The API suite also covers anonymous reads, private
lists, invalid quantities, stale writes and retries.

Checkout tests use disposable accounts and no bank credentials. The API suite
checks quote expiry, repricing, two sellers, warehouse splits, concurrent
retries, competing purchases, owner-only access and rejection after dispatch.
The mobile-width browser flow reviews the non-payable demo QR, places a COD
order and verifies the stock count before and after cancellation.

Seller order tests cover multi-seller visibility, partial collection across
sellers, duplicate commands, returns on inspection hold and full refunds.
The browser test processes a fresh checkout at mobile width and verifies
the payment state and tracking reference in the customer dashboard.
