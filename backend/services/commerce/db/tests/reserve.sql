\set ON_ERROR_STOP on
\set VERBOSITY verbose
BEGIN;
SET LOCAL search_path = commerce, pg_catalog;
SET LOCAL statement_timeout = '12s';
INSERT INTO stock_movements (event_id, position_id, actor_id, kind, units, reason, order_line_id)
SELECT gen_random_uuid(), l.position_id, o.customer_id, 'reserve', 1, o.reference, l.id
FROM orders o JOIN order_lines l ON l.order_id = o.id
WHERE o.reference = :'sale';
-- Keep the winner open so the competing UPDATE must wait on its row lock.
SELECT pg_sleep(1);
COMMIT;
