#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Never reuse a developer's database or volume.
project="bbtest$(openssl rand -hex 8)"
export SQL_USER=sa SQL_PASSWORD="Bb1!$(openssl rand -hex 24)" SQL_TRUST_LOCAL_CERT=true
export REDIS_PASSWORD="$(openssl rand -hex 24)" SQL_HOST=127.0.0.1
export SQL_PORT=0 REDIS_PORT=0 SQL_DATABASE=ByteBayTests
compose=(docker compose -p "$project" -f docker/compose.yaml -f docker/database.yaml)
"${compose[@]}" config --quiet
trap '"${compose[@]}" down -v' EXIT
"${compose[@]}" up -d --wait --wait-timeout 180 db redis
sql_address=$("${compose[@]}" port db 1433)
redis_address=$("${compose[@]}" port redis 6379)
export SQL_PORT="${sql_address##*:}" REDIS_URL="redis://$redis_address"
(
  cd backend/services/commerce
  node db/migrate.js --create
  npm run migrate
  npm run test:integration
  # The demo mutates the public catalog. Keep it in its own disposable
  # database so exact catalog counts and browser fixtures remain untouched.
  (
    export SQL_DATABASE=ByteBayDemoTests
    node db/migrate.js --create
    npm run test:demo
  )
  node --test tests/api.test.js
)
