# ByteBay

A PC and accessories store with separate customer and staff apps. The project includes
a customer storefront and two React dashboards with light and dark themes and a [SQL Server database](backend/services/commerce/db/).
The [Spring Boot API](api/) supports registration, sign-in, protected reads and seller-scoped stock changes.

## Start locally

Use Node.js 24 or a compatible newer version. From the repository root,
install the admin, web and commerce workspaces with one command. This includes
the SQL Server driver (`mssql`) and Redis client.

```sh
npm ci
```

For a fresh Windows installation, start Docker Desktop in Linux container
mode and run the following command. It creates the development database,
starts Redis and applies the migrations. No SQL account is required in advance.

```powershell
npm run db:setup
```

See the [local setup guide](docker/README.md) for prerequisites and startup.

For an existing database, set the SQL installer environment in this terminal
and run `npm run migrate`. This applies pending migrations through 010. On
Windows the same commands work in PowerShell from the folder containing this
README. If a dependency is missing after pulling changes, rerun the root
`npm ci` before migrating.

Start the [commerce service and Spring Boot API](api/README.md), then run

```sh
npm run check
npm run dev:web
```

Browse the [storefront](http://localhost:5173/shop), open [customer sign-in](http://localhost:5173/login) or [create an account](http://localhost:5173/register).
Run `npm run dev:admin` in another terminal for [staff sign-in](http://localhost:5174/login).
The [admin registration page](http://localhost:5174/register) also creates a regular
account. A [seller assignment](admin/README.md) unlocks the staff dashboard.
Each app remembers its theme and uses a separate browser session. Stop each development server with Ctrl+C.

## Checkout

Use the [shop](http://localhost:5173/shop) to add available items, sign in and
check out. Cash on delivery creates an order and reserves inventory. The QR
preview displays demo text only. See [checkout configuration](api/README.md#checkout)
for delivery fees and limits.

## Database

See the [relationship diagram, stock rules and migrations](backend/services/commerce/db/).
For local development, follow the [Docker instructions](docker/README.md).
Database checks use their own temporary database. They do not require starting the dashboards.

## Project map

| Directory | Responsibility | Current state |
| --- | --- | --- |
| [shared](shared/) | React account and dashboard components | Sessions, protected reads and dialogs |
| [admin](admin/) | React, JavaScript and Tailwind CSS for staff | Products, warehouses, purchasing and stock history |
| [web](web/) | React, JavaScript and Tailwind CSS for shoppers | Search, filters, product details, wishlist, cart, COD checkout, tracking and cancellation |
| [mobile](mobile/) | Flutter for Android and iOS | Source layout |
| [api](api/) | Spring Boot and external contracts | Authentication, catalog, shopping lists, orders and seller inventory |
| [backend](backend/) | Node.js commerce and optional Django reports | Stored procedures, stock ledger and Redis cache |
| [docker](docker/) | Local containers and Nginx | Two frontends, SQL Server 2022 and Redis |
| [pipeline](pipeline/) | Tests and build checks | Dashboard, API, SQL Server and Redis checks |

## Next development steps

1. Add seller dispatch tools, delivery confirmation and cash collection records.
2. Add email verification, account recovery and multi-factor authentication for staff.
3. Connect a verified payment provider and replace the non-payable QR preview.
4. Build the Flutter flows against the same contracts. Add partner integrations only
   after defining test credentials and failure handling.

The original empty `helloword.java` files remain outside the application source trees.
