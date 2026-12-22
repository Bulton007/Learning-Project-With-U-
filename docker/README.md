# Local containers

## Windows first run with PowerShell

Use this option for a new local development database. It runs SQL Server 2022
Developer and Redis in a dedicated Compose project named `bytebay-local`.
You do not need to install SQL Server separately. Use an x86-64 machine with
[Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/)
running Linux containers. Review the [Microsoft license](https://aka.ms/useterms)
before accepting the prompt. Run these commands from the repository root.

```powershell
docker info
npm ci
npm run dev
```

The installer checks Docker, creates private local credentials, waits for SQL
Server and Redis, applies migrations and provisions restricted logins for the services.
The ports are 14333 for SQL Server and 16379 for Redis on 127.0.0.1.
The generated credentials are in `$HOME\.bytebay\local-sql.json` outside the
repository. Keep the file private. Keep it with the database volume when
moving or backing up the setup. Losing the file does not reset the SQL login.

The launcher builds the two local images and runs five independent containers
using [services.yaml](services.yaml). It also starts Mailpit on loopback for
development email. Open http://127.0.0.1:8025 for codes. SMTP listens on
127.0.0.1:1025. Anyone with local access to this inbox can read all test messages.
Keep it private and never use it with real accounts or publish either port.
The local identity data key is derived from the private installer credentials. You do not need a local JDK, Maven, SQL installation or a hand-written
`.env` for this workflow. Use `npm run dev` again after pulling backend changes.
Vite watches UI changes at 127.0.0.1 on ports 5173 and 5174.

| Command | Effect |
| --- | --- |
| `npm run dev:up` | Set up the database, build and launch the five services, then wait for readiness. Leave existing Vite processes running. |
| `npm run dev:stop` | Stop the local containers without removing the SQL volume. Use Ctrl+C for Vite. |
| `npm run db:setup` | Start or update just SQL Server and Redis. |
| `npm run db:seed-demo` | Optionally add the local demo store and inventory. |
| `npm run migrate` | Apply migrations using explicit installer credentials or the running local profile when no SQL settings are present. |
| `npm run db:stop` | Same as `npm run dev:stop`. |

### Optional demo store

A new database intentionally has no public listings. To populate the shop for
local testing, keep `npm run dev` running and open a second terminal at the repository root:

```powershell
npm run db:seed-demo
```

Refresh [the shop](http://127.0.0.1:5173/shop) or the mobile catalog. The command
creates 18 listings, initial stock movements, and a separate **ByteBay Demo
(local test)** seller. The web and mobile use labeled reference images for
the sample listings; this is not a seller's real merchandise photography.
Run again safely: existing SKUs, prices and stock are not overwritten.

To manage the demo store in the dashboard, first register a local customer
account and run `npm run db:seed-demo -- --manager=your-registered-email`.
This grants manager access only to the demo seller. Sign out and back in to
refresh permissions. The seed never runs on startup or migrations and refuses
custom SQL connection settings.

### Check a proxy failure

In another PowerShell terminal run

```powershell
docker ps -a --filter label=com.docker.compose.project=bytebay-local
curl.exe -i http://127.0.0.1:8090/api/v1/ready
curl.exe -i http://127.0.0.1:5173/api/v1/catalog/options
```

A connection refusal means the gateway is unreachable. Start Docker Desktop
and run `npm run dev:up`. HTTP 503 from readiness means a private dependency
is unavailable. Inspect the service logs in Docker Desktop under `bytebay-local`.
HTTP 204 means the gateway and private services can reach SQL Server.
Expect HTTP 200 for catalog options, even on a fresh store with no listings.
A guest gets HTTP 401 for `/api/v1/auth/me` until sign-in.

### Native compatibility mode

To use the original two application processes instead, run `npm run db:setup`,
build with `mvn -f api/pom.xml verify` (Java 21 and Maven 3.9), then run
`npm run dev:services`. Use `npm run dev:web` and `npm run dev:admin` in
separate terminals. This mode also uses port 8090 and has no readiness route.

If Docker is missing or stopped, install or open Docker Desktop and wait for
`docker info` to report a running engine. If a port is occupied or an existing
volume has no matching credentials, check your other local services and
restore the original credentials before continuing. Do not delete the volume.

## Optional static frontend containers

From the repository root run `docker compose -f docker/compose.yaml up --build`.
The store runs at http://localhost:8080/shop and admin at http://localhost:8081/dashboard.
Run `docker compose -f docker/compose.yaml down` to stop the stack.

Each service builds one npm workspace and serves static assets on port 8080 inside the container.
Only the loopback interface is published. Both frontends proxy `/api/` to
`host.docker.internal:8090`. Start [Spring Boot](../api/README.md) separately.
On Linux, set `API_BIND` to the host gateway address reachable from the containers
and restrict inbound connections to the local Docker network. If the API is
bound to loopback, use the Vite development servers on the host instead.

## Manual SQL Server and Redis setup for local development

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
npm ci
npm run migrate -- --create
```

The first run creates the database if needed. Run `npm run migrate`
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
