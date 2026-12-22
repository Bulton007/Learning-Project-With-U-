# ByteBay API

Spring Boot and Spring Security serve the [OpenAPI contract](contracts/openapi/bytebay.yaml)
under `/api/v1`. Registration, login and catalog reads are public. Personal lists and seller operations require a session.

| Method | Path | Result |
| --- | --- | --- |
| POST | `/auth/register` | Send JSON with `email`, `displayName` and a 15–128 character `password`. Returns 204 for a new customer or an unchanged existing account. |
| POST | `/auth/login` | Send `email` and `password` as JSON. Returns `accessToken`, `tokenType` and `expiresIn` in seconds. |
| POST | `/auth/browser` | Same credentials as login. Sets an HttpOnly session cookie and returns 204. Requires the client header below. |
| GET | `/auth/me` | Read `sub` (UUID), `displayName`, `email` and `inventorySellers` (authorized IDs and names). |
| POST | `/auth/logout` | Revoke this session immediately. Returns 204. |
| GET | `/orders` | Filter by `view` before reading orders from `offset` with `limit` (default 25). |
| GET | `/saved-items` | Read a page of saved items (default 8) with current availability and prices. |
| GET | `/sellers/{sellerId}/stock-summary` | Read warehouse totals and low and out-of-stock position counts. |
| GET | `/sellers/{sellerId}/inventory` | Filter stock by `warehouse`, `status` and `search`. Page with `offset` and `limit`. |
| GET | `/sellers/{sellerId}/incoming` | Read outstanding deliveries, optionally up to `through` (YYYY-MM-DD) or by `positionId`; page with `offset` and `limit`. |

## Collection pagination

Catalog, inventory, saved items, customer/seller orders, payment history, suppliers, incoming
stock, purchase lines, and activity history accept zero-based `offset` and
`limit`. The limit is 1–100 (catalog 1–48). Defaults are 12 for catalog,
50 for inventory, 8 for saved items, 20 for seller orders and payment history,
and 25 for other paged collections. Filters apply before pagination. For example,
`GET /api/v1/orders?view=Active&offset=25&limit=25` requests the second
page of active orders. Invalid offsets or limits return HTTP 400.

A successful response is still a JSON array; empty or out-of-range pages
return `[]`. Each nonempty row includes the matching count before pagination
as `total` (catalog, saved items, suppliers, incoming stock, purchase lines
and history) or `filtered_count` (orders and payments). Inventory uses one extra
record to detect the next page. Suppliers also support `search` (name substring) and
`activeOnly=true`. Cart/wishlist state, catalog filter options, warehouse
summaries, identity memberships and order details intentionally remain complete
so counts, checkout and permission checks are not based on partial lists.
Offset pages use deterministic ordering; refresh when records change between
requests.

## Storefront

| Method | Path | Result |
| --- | --- | --- |
| GET | `/catalog` | Active listings with a count on each row, ordered by newest, name or price. |
| GET | `/catalog/options` | Distinct brand and seller combinations. |
| GET | `/catalog/{skuId}` | A single row with specifications, or an empty array if missing or inactive. |
| GET | `/wishlist`, `/cart` | Current account's complete list, including inactive products for removal. |
| PUT, DELETE | `/wishlist/{skuId}` | Save or unsave a listing. No request body. |
| PUT | `/cart/{skuId}` | Send `{"quantity":2,"previous":0}` to set two units on a new line. |
| DELETE | `/cart/{skuId}?previous=2` | Remove the line if its current quantity is two. |

Catalog query parameters include `search`, `brand`, `category`, `sellerId`,
`minimum`, `maximum`, `inStock`, `sort`, `offset` and `limit` (1–48).
Prices and aggregated availability arrive as decimal strings. Send integer
quantities only. Spring takes the account ID from the session. All successful
list changes return the entire affected list. On HTTP 409 refresh the product
and cart before retrying. A replay of an already applied quantity succeeds if
the listing still has enough stock. Cart writes do not reserve inventory.

## Checkout

Set `DELIVERY_FEE_KHR` on the Spring service to a whole number of riel per
distinct seller. The default is 8000. Shipment splits across warehouses
do not change this charge. The browser cannot override it.

| Endpoint | Behavior |
| --- | --- |
| `POST /checkout/quote` | Issue the signed-in shopper a new 15-minute review of their full cart. Returns line snapshots, totals as strings and a quote UUID. |
| `POST /checkout` | Submit the quote and delivery fields. Returns the order UUID, reference, total and payment status. |
| `GET /orders/{orderId}/delivery` | Returns one delivery row for an owned checkout order, otherwise an empty array. |
| `POST /orders/{orderId}/cancel` | Cancel a fully reserved order and void its pending COD payment. Returns the updated delivery row in an array. |

Example placement body, using the UUID from the quote response.

```json
{
  "quoteId": "78f4db6e-6a2d-4531-bfde-80b4b3bd108f",
  "recipient": "Example customer",
  "phone": "012345678",
  "address": "Street 103",
  "city": "Phnom Penh",
  "method": "cash_on_delivery"
}
```

A retry with the same quote and delivery fields returns the original receipt.
A changed destination on a placed quote returns 409. A changed cart, stale
price, new fee, insufficient stock or expired quote also returns 409. Request
a new quote and review it before placing. A quote supports 1–100 product lines
and at most 100 warehouse allocations. The supported total is 1 through
9,007,199,254,740,991 KHR. Delivery details belong in the authenticated JSON
body. Keep them out of URLs and request logs.

When the quote contains `khqr` set to `sit` or `production`, the shopper can
submit `method` as `khqr`. Changing the method on a placed quote returns 409.
Use [direct Bakong setup](../docker/BAKONG.md) for credentials and reconciliation.

| Route | Result |
| --- | --- |
| GET `/payments` | Customer transactions, 20 per page by default. Filter using state, search, offset and limit. |
| POST `/payments/{orderId}/verify` | Create or reopen the owner's QR, then check the stored transaction with Bakong. |
| GET `/sellers/{sellerId}/payments` | Manager-only seller shares and references; accepts state, search, offset and limit. |
| POST `/sellers/{sellerId}/payments/{orderId}/verify` | Recheck a seller order without exposing a customer QR. |

Verification accepts no client payment data. Pending QR orders are locked
against fulfillment and direct cancellation. A verified QR delivery skips
cash collection. Cash return and refund commands are for COD orders only.

## Admin operations

Use the seller IDs from `GET /auth/me`. Each seller includes `canManage` for
catalog and warehouse operations, `canStock` for purchasing and stock, and
`canFulfill` for seller order access.
The server rechecks the role on every request. All paths below follow
`/api/v1/sellers/{sellerId}`. See the [OpenAPI schemas](contracts/openapi/bytebay.yaml)
for field names and limits.

| Path | Methods | Purpose |
| --- | --- | --- |
| `/warehouses` | POST | Create a warehouse. |
| `/products` | POST | Create a listing and initial zero-stock position. |
| `/products/{skuId}` | GET, PUT | Read listing details or replace editable fields. |
| `/products/{skuId}/positions` | POST | Add the SKU at another warehouse. |
| `/suppliers`, `/suppliers/{supplierId}` | GET and POST on collection, PUT on member | Read, create and edit suppliers. |
| `/purchase-orders` | GET, POST | List lines or place a multi-line purchase order. |
| `/stock-movements` | POST | Receive, cancel incoming, add, remove, hold or release units. |
| `/positions/{positionId}/reorder-point` | PUT | Send the previous threshold and new reorder point. |
| `/history` | GET | List activity or filter stock movements by `positionId`. |

Send a fresh UUID in the `Idempotency-Key` header for every new admin write.
On an uncertain response, retry the identical request with the same key.
A successful response has `applied` equal to 1 for a new write or 0 for a replay.
For PUT, copy the latest `edit_version` to the request's `version`. On HTTP 409,
check the record, stock or order before sending a new command. History and
purchase lines accept `offset` and `limit` (default 25) and return rows with the matching total.

## Browser clients

The React apps call `/api/v1/` on their own origin through Vite or Nginx.
They send `X-ByteBay-Client` set to `web` or `admin` for a separate HttpOnly,
SameSite=Strict session in each app. Cookies alone are ignored. The custom
header requires a preflight across origins. Keep CORS disabled on this API
and both proxies. Never inject this header on behalf of a caller. It selects
a cookie and confers no permissions.

Cookies default to Secure with a `__Host-` prefix. For loopback HTTP development
only, set `BROWSER_COOKIE_SECURE=false` before starting the JAR. In production,
use HTTPS and separate hosts for the storefront and admin. The UI checks the
session after refresh, on focus and once a minute while visible.

## Bearer clients

Mobile and other API clients use `/auth/login`. Pass the token in the `Authorization: Bearer <accessToken>` header. Keep it out
of URLs and logs. Login creates a 30-minute session. Sign in again after expiry.
SQL Server stores a SHA-256 digest of each random token and an Argon2id password
hash. Disabling an account invalidates all of its sessions.

Registration cannot grant staff access. Provision staff separately in
`commerce.seller_roles` after confirming the account owner's identity.
Spring supplies the signed-in account ID. SQL checks permissions for the requested
seller even on a Redis cache hit. Invalid sessions return 401 and insufficient
seller permissions return 403.

## Run locally

Run `npm ci` and `npm run dev` at the repository root with Docker Desktop
running. See the [service map](../backend/README.md) and [Compose settings](../docker/services.yaml).
The `gateway` profile serves the public endpoints on port 8090. Its
`GET /api/v1/ready` returns 204 when all four services can query SQL Server,
or 503 when a dependency is unavailable. Redis is optional for inventory.
The `identity` profile accepts authenticated internal operations on port 8094.
The local network uses HTTP. Keep private ports unpublished and use encrypted,
authenticated service connections before deploying outside local development.

### Native two-process compatibility mode

Use Java 21, Maven 3.9, Node.js 24 and Bash. Run commands from the repository
root. Follow [local database setup](../docker/README.md) through migration.
For an existing installation, run `npm ci` at the repository root, then `npm run migrate`
with the installer credentials to apply migrations through 014.

Using a SQL Server administrator connection, create two SQL logins named
`bb_auth` and `bb_commerce` with different generated passwords. For example,
use the **Security → Logins** menu in SQL Server Management Studio. Map them
once in the application database, skipping any existing mappings.

```sql
USE [ByteBay];
CREATE USER [bb_auth] FOR LOGIN [bb_auth];
ALTER ROLE [bytebay_auth] ADD MEMBER [bb_auth];
CREATE USER [bb_commerce] FOR LOGIN [bb_commerce];
ALTER ROLE [commerce_runtime] ADD MEMBER [bb_commerce];
```

Build the API in a fresh terminal and start both services on the same machine.
If the database uses different settings, set `SQL_HOST`, `SQL_PORT` and
`SQL_DATABASE` for both processes. Trust the self-signed certificate only
for the local development container.

```bash
mvn -f api/pom.xml verify
export SQL_TRUST_LOCAL_CERT=true
export COMMERCE_SECRET="$(openssl rand -hex 32)"
# Load the persistent identity key and SMTP settings described below.
read -rsp 'Identity data key> ' AUTH_DATA_KEY
export AUTH_DATA_KEY
read -rsp 'Commerce SQL password> ' commerce_password
read -rsp 'Auth SQL password> ' auth_password
read -rsp 'Redis password> ' redis_password
SQL_USER=bb_commerce SQL_PASSWORD="$commerce_password" \
  REDIS_URL="redis://127.0.0.1:${REDIS_PORT:-6379}" REDIS_PASSWORD="$redis_password" \
  node backend/services/commerce/src/server.js &
commerce_pid=$!
BROWSER_COOKIE_SECURE=false AUTH_SQL_USER=bb_auth AUTH_SQL_PASSWORD="$auth_password" java -jar api/target/bytebay-api.jar
# After stopping Java with Ctrl+C
kill "$commerce_pid"
unset AUTH_DATA_KEY COMMERCE_SECRET commerce_password auth_password redis_password SQL_TRUST_LOCAL_CERT
```

Spring listens on `127.0.0.1:8090` by default (`API_BIND`, `API_PORT`).
The internal Node service listens on loopback only (`COMMERCE_PORT`, default
8091). Both services need the same random `COMMERCE_SECRET`. Never send it
to clients. Omit the Redis settings to bypass the inventory cache.
See [integration testing](../pipeline/README.md) for the disposable test stack.

## Before public deployment

Serve the API over HTTPS on the frontend origin. Keep the internal service
private and enable SQL certificate validation. The API ignores forwarded
headers. Configure trusted proxy handling before proxying multiple clients
through one address. The per-minute limits are 60 attempts per client address
across registration and login, and 10 per normalized email per operation.
A 429 response includes a 60-second retry delay.

## Account security

Migration 018 and the identity and gateway updates must be deployed together.
A password session can read its profile, sign out and complete verification.
All private shopping routes require verified email. Every seller route requires
an elevated session plus the existing SQL seller permission check. Both bearer
sessions and browser cookies follow these rules. The public catalog remains open.

| POST under `/api/v1/auth` | Behavior |
| --- | --- |
| `email/send` and `email/verify` | Send to the session owner and submit an eight-digit `code`. A first verification closes other sessions. |
| `forgot` and `reset` | Submit `email`, then `email`, `code` and the new `password`. Requests use the same response for unknown accounts. Reset verifies ownership, closes all sessions and preserves MFA. |
| `mfa/setup` | Requires a seller role and mailbox proof in this session within ten minutes. Returns a Base32 setup secret once for this attempt. |
| `mfa/confirm` | Submit a six-digit authenticator `code`. The service rotates the session, issues a single-use recovery key on enrollment and rejects reused time steps. Browser tokens stay in HttpOnly cookies. Bearer clients replace their token. |
| `mfa/recover` | Sign in with the password, then submit the 32-character offline recovery key as `code`. All sessions close. Sign in, verify email and pair a new device. |

Mail codes last ten minutes with a maximum of five attempts. Request one per
minute per action. A newer challenge replaces the previous one. Do not put
codes or secrets into URLs or logs. Staff who lose both their device and
offline key need a separately verified operator-assisted recovery process.
There is no email-only MFA removal route.

### Deployment configuration

Set `AUTH_DATA_KEY` on the identity service only. Provision 32 random bytes as
64 hex characters once, store them in a secrets manager, and back them up
separately from SQL Server. All identity replicas must share this stable value.
It protects stored authenticator seeds and code digests. Replacing it without
migrating enrolled factors prevents sign-in. Keep clocks synchronized.

Configure `MAIL_HOST`, `MAIL_PORT` (default 587), `MAIL_FROM` and, for authenticated
SMTP, `MAIL_USER` and `MAIL_PASSWORD` on identity. The default SMTP transport
requires STARTTLS with certificate verification. Missing mail configuration
returns HTTP 503 for send requests. Monitor delivery failures. A queued
message may be lost if the process stops. Do not use the local Mailpit override
or `MAIL_LOCAL=true` outside a private test environment.

## Seller orders

Use the authenticated seller routes below with prefix `/api/v1/sellers/{sellerId}`.
Both managers and fulfillment staff can read and advance COD shipments through
delivery. Only managers can record collections, full returns and refunds.

| Method and path | Result |
| --- | --- |
| GET `/orders` | 20 shipments per page by default; supports `stage`, reference `search`, `offset` and `limit`. |
| GET `/order-summary` | Counts and lifetime cash totals for this seller. |
| GET `/orders/{orderId}` | This seller's items, amounts, destination while needed and activity log. |
| POST `/orders/{orderId}/actions` | Record one action with an `Idempotency-Key` UUID. |

Submit actions in sequence. Use an empty `note` for accept, pack and deliver.
Supply the tracking reference for dispatch, the reason for return, and the cash
receipt reference plus `amountKhr` for collect and refund. The submitted amount
must equal the server's full seller share. The same UUID and body can be retried.
A changed request or stale step returns 409. Customer delivery reads include
per-seller tracking and totals without the internal activity log.
