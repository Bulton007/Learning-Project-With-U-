# Internal services

The [commerce database](services/commerce/db/) contains the SQL Server migrations,
stored procedures, stock rules and relationship diagrams. The Node.js adapter in
[service.js](services/commerce/src/inventory/service.js) binds typed parameters.
The [Spring Boot API](../api/) authenticates the user and supplies the actor ID
to the [local commerce service](services/commerce/src/server.js).
Never let a browser choose that ID or access database credentials.

## Read and write paths

```mermaid
flowchart TD
  A[Commerce service] -->|Inventory page| B[Check staff access and revision in SQL Server]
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
