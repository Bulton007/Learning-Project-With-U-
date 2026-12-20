# Local containers

From the repository root run `docker compose -f docker/compose.yaml up --build`.
The store runs at http://localhost:8080/dashboard and admin at http://localhost:8081/dashboard.
Run `docker compose -f docker/compose.yaml down` to stop the stack.

Each service builds one npm workspace and serves static assets on port 8080 inside the container.
Only the loopback interface is published. The admin demo has no authentication.

## PostgreSQL 17 for development

The database is an optional Compose overlay. The following example uses Bash in the
repository root. Enter a private local password when prompted. Keep it for future runs
with the same volume.

```bash
read -rsp 'Local database password> ' POSTGRES_PASSWORD
export POSTGRES_PASSWORD
compose=(docker compose -f docker/compose.yaml -f docker/database.yaml)
"${compose[@]}" up -d --wait db
"${compose[@]}" exec -T db psql -X -U bytebay_owner -d bytebay -f /migrations/migrate.sql
"${compose[@]}" exec -T db psql -X -U bytebay_owner -d bytebay -c 'TABLE commerce.schema_migrations'
"${compose[@]}" stop db
unset POSTGRES_PASSWORD
```

Set `BYTEBAY_DB_PORT` before starting if port 5432 is taken. The host port binds
to loopback. The named volume persists after stopping. Subsequent runs of the
migration script skip installed versions. No sample accounts or orders are loaded.
The owner account is for local administration only.
