# ByteBay API

Spring Boot and Spring Security serve the [OpenAPI contract](contracts/openapi/bytebay.yaml)
under `/api/v1`. Only registration and login accept anonymous requests. The React dashboards use the same protected reads as other clients.

| Method | Path | Result |
| --- | --- | --- |
| POST | `/auth/register` | Send JSON with `email`, `displayName` and a 15–128 character `password`. Returns 204 for a new customer or an unchanged existing account. |
| POST | `/auth/login` | Send `email` and `password` as JSON. Returns `accessToken`, `tokenType` and `expiresIn` in seconds. |
| POST | `/auth/browser` | Same credentials as login. Sets an HttpOnly session cookie and returns 204. Requires the client header below. |
| GET | `/auth/me` | Read `sub` (UUID), `displayName`, `email` and `inventorySellers` (authorized IDs and names). |
| POST | `/auth/logout` | Revoke this session immediately. Returns 204. |
| GET | `/orders` | Filter by `view` before reading up to 25 orders from `offset`. |
| GET | `/saved-items` | Read your eight latest saved items with current availability and prices. |
| GET | `/sellers/{sellerId}/stock-summary` | Read warehouse totals and low and out-of-stock position counts. |
| GET | `/sellers/{sellerId}/inventory` | Filter stock by `warehouse`, `status` and `search`. Page with `offset` and `limit`. |
| GET | `/sellers/{sellerId}/incoming` | Read outstanding deliveries, optionally up to `through` (YYYY-MM-DD). |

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

Use Java 21, Maven 3.9, Node.js 24 and Bash. Run commands from the repository
root. Follow [local database setup](../docker/README.md) through migration.
For an existing installation, run `npm run migrate --prefix backend/services/commerce`
with the installer credentials to apply migrations through 006.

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
unset COMMERCE_SECRET commerce_password auth_password redis_password SQL_TRUST_LOCAL_CERT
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

Email ownership verification, recovery and staff MFA are still pending. The API currently exposes read-only commerce operations.
