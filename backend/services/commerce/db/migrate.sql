\set ON_ERROR_STOP on
BEGIN;
-- Serialize installers even on an empty database.
SELECT pg_advisory_xact_lock(14039, 1);
CREATE SCHEMA IF NOT EXISTS commerce;
SET LOCAL search_path = commerce, pg_catalog;
CREATE TABLE IF NOT EXISTS schema_migrations (
  version integer PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

SELECT NOT EXISTS (SELECT FROM schema_migrations WHERE version = 1) AS apply_core \gset
\if :apply_core
  \ir migrations/001_commerce.sql
  INSERT INTO schema_migrations (version) VALUES (1);
\endif

SELECT NOT EXISTS (SELECT FROM schema_migrations WHERE version = 2) AS apply_stock \gset
\if :apply_stock
  \ir migrations/002_stock.sql
  INSERT INTO schema_migrations (version) VALUES (2);
\endif
COMMIT;
