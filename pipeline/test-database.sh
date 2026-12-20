#!/usr/bin/env bash
# Uses standard libpq environment variables. Only the fresh test database is dropped.
set -euo pipefail
cd "$(dirname "$0")/.."
db=backend/services/commerce/db
tmp=$(mktemp -d)
export PGDATABASE="bytebay_test_${BASHPID}_${RANDOM}"
createdb "$PGDATABASE"
cleanup() {
  rm -rf "$tmp"
  dropdb --force "$PGDATABASE"
}
trap cleanup EXIT
psql_test() { psql -X -q -v ON_ERROR_STOP=1 "$@" >/dev/null; }

psql_test -f "$db/migrate.sql"
psql_test -f "$db/migrate.sql"
psql_test -f "$db/tests/invariants.sql"
psql_test -f "$db/tests/writer.sql"
echo 'Migrations and relational checks passed.'

psql_test -v sale=RACE-A -f "$db/tests/reserve.sql" 2>"$tmp/A" &
a=$!
psql_test -v sale=RACE-B -f "$db/tests/reserve.sql" 2>"$tmp/B" &
b=$!
failed=0
wait "$a" || failed=$((failed+1))
wait "$b" || failed=$((failed+1))
if [[ "$failed" != 1 ]] || ! grep -q '23514: .*sufficient_stock' "$tmp/A" "$tmp/B"; then
  cat "$tmp/A" "$tmp/B" >&2
  echo 'Expected only one checkout to fail the stock constraint.' >&2
  exit 1
fi
psql_test <<'SQL'
SET search_path = commerce, pg_catalog;
DO $$
BEGIN
  IF (SELECT count(*) FROM inventory_dashboard
      WHERE sku = 'MS-02' AND available = 0 AND reserved = 1 AND on_hand = 1) <> 1
    OR (SELECT sum(reserved) FROM order_lines) <> 1
    OR (SELECT count(*) FROM stock_movements WHERE kind = 'reserve') <> 1
  THEN
    RAISE EXCEPTION 'Concurrent checkout left inconsistent stock';
  END IF;
END;
$$;
SQL
echo 'Last-unit test passed. Two checkouts created exactly one reservation.'
