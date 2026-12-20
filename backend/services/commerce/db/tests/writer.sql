-- The CI role can create a transient NOLOGIN role. ROLLBACK also removes the grants.
\set ON_ERROR_STOP on
SELECT 'bytebay_test_writer_' || pg_backend_pid() AS writer \gset
BEGIN;
CREATE ROLE :"writer" NOLOGIN;
GRANT :"writer" TO CURRENT_USER;
\ir ../grant-writer.sql
SELECT id AS staff FROM commerce.accounts WHERE email = 'staff@example.test' \gset
SELECT position_id AS pos FROM commerce.inventory_dashboard WHERE sku = 'NB-14' \gset
SET LOCAL ROLE :"writer";
INSERT INTO commerce.stock_movements(event_id, position_id, kind, units, actor_id, reason)
VALUES (gen_random_uuid(), :'pos', 'adjust_in', 1, :'staff', 'Opening balance');
DO $$
BEGIN
  BEGIN
    UPDATE commerce.stock_positions SET on_hand = 100;
    RAISE EXCEPTION 'Writer must not be able to bypass the ledger';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$$;
RESET ROLE;
ROLLBACK;
