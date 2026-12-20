# Local containers

From the repository root run `docker compose -f docker/compose.yaml up --build`.
The store runs at http://localhost:8080/dashboard and admin at http://localhost:8081/dashboard.
Run `docker compose -f docker/compose.yaml down` to stop the stack.

Each service builds one npm workspace and serves static assets on port 8080 inside the container.
Only the loopback interface is published. Both frontends proxy `/api/` to
`host.docker.internal:8090`. Start [Spring Boot](../api/README.md) separately.
On Linux, set `API_BIND` to the host gateway address reachable from the containers
and restrict inbound connections to the local Docker network. If the API is
bound to loopback, use the Vite development servers on the host instead.

## SQL Server and Redis for local development

Use Linux containers on x86-64 with Docker Compose v2, Node.js 24 and Bash.
The optional overlay uses SQL Server 2022 Developer and a separate Redis cache.
Review the SQL Server license before setting `ACCEPT_EULA=Y`. Use a strong,
unique local administrator password and a different password for Redis.
From the repository root, run the following in one terminal.

```bash
export ACCEPT_EULA=Y SQL_USER=sa SQL_DATABASE=ByteBay SQL_TRUST_LOCAL_CERT=true
read -rsp 'SQL Server developer password> ' SQL_PASSWORD
read -rsp 'Redis password> ' REDIS_PASSWORD
export SQL_PASSWORD REDIS_PASSWORD
export REDIS_URL="redis://127.0.0.1:${REDIS_PORT:-6379}"
compose=(docker compose -f docker/compose.yaml -f docker/database.yaml)
"${compose[@]}" up -d --wait db redis
npm ci --prefix backend/services/commerce
npm run migrate --prefix backend/services/commerce -- --create
```

The first run creates the database if needed. Run `npm run migrate --prefix backend/services/commerce`
for subsequent upgrades. The SQL volume persists. Redis can start empty.
Set `SQL_PORT` and `REDIS_PORT` before starting to change the loopback ports
(defaults 1433 and 6379). Keep the SQL password consistent when reusing a volume.

Use the administrator account only for installation. Provision a separate
login and database user with the `commerce_runtime` role for the backend.
Follow the [API setup](../api/README.md) to provision a separate `bytebay_auth`
identity and start both services with their own restricted credentials.
For non-local connections keep certificate checks enabled, configure `SQL_HOST`
and use a protected Redis connection. Leave `REDIS_URL` unset to bypass caching.

To stop the local data services in the same terminal, run

```bash
"${compose[@]}" stop db redis
unset SQL_PASSWORD REDIS_PASSWORD SQL_TRUST_LOCAL_CERT
```
