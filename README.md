# ByteBay

A PC and accessories store with separate customer and staff apps. The project includes
two React dashboards with light and dark themes and a [SQL Server database](backend/services/commerce/db/).
The dashboards still use local sample data. The [Spring Boot API](api/) supports registration, sign-in and protected reads.

## Start locally

Use Node.js 24 and npm. Run the following commands from the repository root.

```sh
npm ci
npm run check
npm run dev:web
```

Open [My dashboard](http://localhost:5173/dashboard). In a second terminal run
`npm run dev:admin` for the [inventory dashboard](http://localhost:5174/dashboard).
Both apps also open their dashboard at the root URL. Each app remembers its theme
on its own origin. Stop each development server with Ctrl+C.

## Database

See the [relationship diagram, stock rules and migrations](backend/services/commerce/db/).
For local development, follow the [Docker instructions](docker/README.md).
Database checks use their own temporary database. They do not require starting the dashboards.

## Project map

| Directory | Responsibility | Current state |
| --- | --- | --- |
| [admin](admin/) | React, JavaScript and Tailwind CSS for staff | Search and filter stock |
| [web](web/) | React, JavaScript and Tailwind CSS for shoppers | Orders, tracking, saved gear and PC build |
| [mobile](mobile/) | Flutter for Android and iOS | Source layout |
| [api](api/) | Spring Boot and external contracts | Authentication, customer orders and seller inventory |
| [backend](backend/) | Node.js commerce and optional Django reports | Stored procedures, stock ledger and Redis cache |
| [docker](docker/) | Local containers and Nginx | Two frontends, SQL Server 2022 and Redis |
| [pipeline](pipeline/) | Tests and build checks | Dashboard, API, SQL Server and Redis checks |

## Next development steps

1. Connect dashboard sign-in and protected data to the [API contract](api/contracts/openapi/bytebay.yaml).
2. Add email verification, account recovery and multi-factor authentication for staff.
3. Expose stock writes, shopping and checkout with server-side total validation.
4. Build the Flutter flows against the same contracts. Add partner integrations only
   after defining test credentials and failure handling.

The original empty `helloword.java` files remain outside the application source trees.
