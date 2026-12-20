# ByteBay services

Run `npm run dev` from the root after [local setup](../docker/README.md).
Both React clients send requests to the same [public contract](../api/README.md).

| Process | Container port | Responsibility | SQL role |
| --- | --- | --- | --- |
| Spring gateway | 8090 | Validate requests, handle browser cookies, resolve identity and route operations | None |
| Spring identity | 8094 | Register, sign in, resolve and revoke sessions, read seller memberships | `bytebay_auth` |
| [Catalog](services/commerce/src/catalog/) | 8092 | Public products, filters, saved items and shopping lists | `bytebay_catalog` |
| [Inventory](services/commerce/src/inventory/) | 8091 | Seller administration, purchasing and stock, optional Redis cache | `bytebay_inventory` |
| [Orders](services/commerce/src/orders/) | 8093 | Checkout, reservations, customer history, seller fulfillment and cancellation | `bytebay_orders` |

The two Spring profiles share a JAR. Each Node process loads its own routes
and data access module. The [local Compose stack](../docker/services.yaml)
exposes only the gateway to host applications. Each private service has its
own gateway credential and SQL login. The gateway supplies the actor from
the authenticated session. The client cannot choose it.

The [database](services/commerce/db/) is still shared. This keeps order creation,
reservations and inventory updates in the same SQL transaction. Schema changes
and procedure signatures need coordination across services. The original
combined service remains available for native installations.

## Read and write paths

```mermaid
flowchart TD
  A[Inventory service] -->|Inventory page| B[Check staff access and revision in SQL Server]
  B -->|Authorized| C{Redis hit?}
  C -->|Yes| D[Return page]
  C -->|No| E[GetInventory]
  E --> F[Cache page for 30 seconds]
  F --> D
  A -->|Stock transaction| G[PostStockMovements]
  G --> H[Update SQL balances and change seller revision]
```

Only inventory pages use Redis. Each key includes the seller, revision and
a digest of the warehouse, status, search and pagination parameters. Even
on hits the service checks access in SQL Server. Changes to positions,
products, prices or incoming deliveries update the revision in the same
transaction. Old keys expire in 30 seconds. Cache commands time out after
150 ms. A missing or unavailable cache falls back to the authorized SQL read.
A database error propagates to the caller. Reservations, payments and customer
history never rely on the cache.

For a service process, open one database pool and one optional Redis client
and reuse them across requests. The following example assumes the working
directory is `backend/services/commerce` and the environment is set as in
[local setup](../docker/README.md).

```js
import { openDatabase, openCache } from './src/connection.js'
import { commerce } from './src/inventory/service.js'

const pool = await openDatabase()
const cache = openCache(() => console.warn('Inventory cache unavailable'))
const store = commerce(pool, cache)

export async function incomingPage(authenticatedAccountId, sellerId) {
  return store.inventory(authenticatedAccountId, sellerId, { status: 'Incoming' })
}
```

Close the pool and destroy the Redis client during service shutdown. Warehouse summaries, customer orders, catalog listings, carts and wishlists are read directly from SQL Server. Email verification and
external integrations are separate milestones. Reporting remains optional.
