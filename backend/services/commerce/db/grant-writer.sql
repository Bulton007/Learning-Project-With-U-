-- Optional, run as the migration owner with -v writer=existing_service_role.
-- The service is trusted across sellers. Never use these grants for browser users.
\set ON_ERROR_STOP on
GRANT USAGE ON SCHEMA commerce TO :"writer";
GRANT SELECT ON commerce.inventory_dashboard, commerce.incoming_stock,
  commerce.stock_movements TO :"writer";
GRANT INSERT (event_id, position_id, kind, units, purchase_line_id,
  order_line_id, actor_id, reason) ON commerce.stock_movements TO :"writer";
