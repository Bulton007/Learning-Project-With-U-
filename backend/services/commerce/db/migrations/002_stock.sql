-- The caller supplies a stable UUID for each operation on one line.
-- Retrying a UUID cannot change balances twice.
CREATE TABLE stock_movements (
  event_id uuid PRIMARY KEY,
  position_id uuid NOT NULL REFERENCES stock_positions,
  kind text NOT NULL CHECK (kind IN (
    'receive','cancel_incoming','adjust_in','adjust_out','hold','clear_hold',
    'reserve','cancel','dispatch','deliver','return'
  )),
  units integer NOT NULL CHECK (units > 0),
  purchase_line_id uuid,
  order_line_id uuid,
  actor_id uuid NOT NULL REFERENCES accounts,
  reason text NOT NULL CHECK (btrim(reason) <> ''),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (position_id, purchase_line_id) REFERENCES purchase_lines (position_id, id),
  FOREIGN KEY (position_id, order_line_id) REFERENCES order_lines (position_id, id),
  CHECK ((kind IN ('receive','cancel_incoming')) = (purchase_line_id IS NOT NULL)),
  CHECK ((kind IN ('reserve','cancel','dispatch','deliver','return')) = (order_line_id IS NOT NULL))
);
CREATE INDEX position_history ON stock_movements (position_id, recorded_at DESC);
CREATE INDEX order_line_history ON stock_movements (order_line_id) WHERE order_line_id IS NOT NULL;
CREATE INDEX purchase_line_history ON stock_movements (purchase_line_id) WHERE purchase_line_id IS NOT NULL;

CREATE FUNCTION apply_movement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, commerce, pg_temp
AS $$
BEGIN
  -- Serialize changes with arithmetic UPDATEs. Constraints test the latest row
  -- after concurrent writers finish. Any violation rolls back the whole insert.
  IF NEW.purchase_line_id IS NOT NULL THEN
    UPDATE purchase_lines SET
      received = received + CASE WHEN NEW.kind = 'receive' THEN NEW.units ELSE 0 END,
      cancelled = cancelled + CASE WHEN NEW.kind = 'cancel_incoming' THEN NEW.units ELSE 0 END
    WHERE id = NEW.purchase_line_id AND position_id = NEW.position_id;
    IF NOT FOUND THEN
      RAISE foreign_key_violation USING MESSAGE = 'Purchase line does not match position';
    END IF;
  END IF;

  IF NEW.order_line_id IS NOT NULL THEN
    UPDATE order_lines SET
      reserved = reserved + CASE NEW.kind
        WHEN 'reserve' THEN NEW.units
        WHEN 'cancel' THEN -NEW.units
        WHEN 'dispatch' THEN -NEW.units
        ELSE 0 END,
      cancelled = cancelled + CASE WHEN NEW.kind = 'cancel' THEN NEW.units ELSE 0 END,
      dispatched = dispatched + CASE WHEN NEW.kind = 'dispatch' THEN NEW.units ELSE 0 END,
      delivered = delivered + CASE WHEN NEW.kind = 'deliver' THEN NEW.units ELSE 0 END,
      returned = returned + CASE WHEN NEW.kind = 'return' THEN NEW.units ELSE 0 END
    WHERE id = NEW.order_line_id AND position_id = NEW.position_id;
    IF NOT FOUND THEN
      RAISE foreign_key_violation USING MESSAGE = 'Order line does not match position';
    END IF;
  END IF;

  IF NEW.kind NOT IN ('cancel_incoming','deliver') THEN
    UPDATE stock_positions SET
      on_hand = on_hand + CASE
        WHEN NEW.kind IN ('receive','adjust_in','return') THEN NEW.units
        WHEN NEW.kind IN ('adjust_out','dispatch') THEN -NEW.units
        ELSE 0 END,
      reserved = reserved + CASE
        WHEN NEW.kind = 'reserve' THEN NEW.units
        WHEN NEW.kind IN ('cancel','dispatch') THEN -NEW.units
        ELSE 0 END,
      held = held + CASE
        WHEN NEW.kind IN ('hold','return') THEN NEW.units
        WHEN NEW.kind = 'clear_hold' THEN -NEW.units
        ELSE 0 END
    WHERE id = NEW.position_id;
    IF NOT FOUND THEN
      RAISE foreign_key_violation USING MESSAGE = 'Unknown stock position';
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION apply_movement() FROM PUBLIC;

-- AFTER matters here. ON CONFLICT DO NOTHING must have no side effects.
CREATE TRIGGER post_stock AFTER INSERT ON stock_movements
FOR EACH ROW EXECUTE FUNCTION apply_movement();

CREATE FUNCTION reject_movement_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Stock history is append-only. Record a compensating event.';
END;
$$;
CREATE TRIGGER immutable_stock BEFORE UPDATE OR DELETE OR TRUNCATE ON stock_movements
FOR EACH STATEMENT EXECUTE FUNCTION reject_movement_change();

CREATE VIEW incoming_stock AS
SELECT po.seller_id, po.warehouse_id, po.reference, po.supplier_id, po.expected_on,
       pl.id AS purchase_line_id, pl.position_id, pl.ordered, pl.received, pl.outstanding
FROM purchase_lines pl JOIN purchase_orders po ON po.id = pl.purchase_id
WHERE pl.outstanding > 0;

CREATE VIEW inventory_dashboard AS
SELECT sp.id AS position_id, sp.seller_id, sp.warehouse_id, sp.sku_id,
       s.code AS sku, p.name, p.category, s.active, s.price_khr,
       sp.on_hand, sp.reserved, sp.held, sp.available, sp.reorder_point,
       coalesce(i.incoming, 0) AS incoming, i.next_arrival,
       CASE WHEN sp.available = 0 THEN 'Out of stock'
            WHEN sp.available <= sp.reorder_point THEN 'Low stock'
            ELSE 'In stock' END AS status
FROM stock_positions sp
JOIN skus s ON s.id = sp.sku_id
JOIN products p ON p.id = s.product_id
LEFT JOIN (
  SELECT position_id, sum(outstanding) AS incoming, min(expected_on) AS next_arrival
  FROM incoming_stock GROUP BY position_id
) i ON i.position_id = sp.id;
