\set ON_ERROR_STOP on
\ir fixtures.sql
BEGIN;
-- Raise real errors even on servers with plpgsql.check_asserts disabled.
CREATE FUNCTION pg_temp.verify(ok boolean, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF ok IS NOT TRUE THEN RAISE EXCEPTION 'Failed check: %', label; END IF;
END;
$$;
CREATE FUNCTION pg_temp.reject(statement text, expected text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE = expected THEN RETURN; END IF;
    RAISE;
  END;
  RAISE EXCEPTION 'Expected SQLSTATE % from %', expected, statement;
END;
$$;

SELECT pg_temp.reject(format(
  'INSERT INTO stock_positions(seller_id, warehouse_id, sku_id) VALUES (%L,%L,%L)',
  :'seller', :'wh', :'other_sku'), '23503');
SELECT pg_temp.reject(
  'INSERT INTO accounts(email,display_name) VALUES (''BUYER@example.test'',''Dupe'')', '23505');

CREATE TEMP VIEW laptop_balance AS SELECT * FROM inventory_dashboard WHERE position_id = :'pos';
SELECT pg_temp.verify((SELECT incoming = 24 AND available = 0 AND next_arrival = current_date + 1
  AND status = 'Out of stock' FROM laptop_balance), 'pending stock stays unavailable');

CREATE FUNCTION pg_temp.move(action text, n integer, key uuid DEFAULT gen_random_uuid())
RETURNS void LANGUAGE sql AS $$
  INSERT INTO stock_movements(event_id, position_id, actor_id, kind, units, reason, purchase_line_id, order_line_id)
  SELECT key, p.id, a.id, action, n, 'Test',
    CASE WHEN action IN ('receive','cancel_incoming') THEN pl.id END,
    CASE WHEN action IN ('reserve','dispatch','deliver','cancel','return') THEN ol.id END
  FROM stock_positions p
  JOIN purchase_lines pl ON pl.position_id = p.id
  JOIN order_lines ol ON ol.position_id = p.id
  JOIN accounts a ON a.email = 'staff@example.test'
  ON CONFLICT (event_id) DO NOTHING;
$$;

SELECT gen_random_uuid() AS receipt \gset
SELECT pg_temp.move('receive', 3, :'receipt');
SELECT pg_temp.move('receive', 3, :'receipt');
SELECT pg_temp.verify((SELECT available = 3 AND incoming = 21 AND status = 'Low stock'
  FROM laptop_balance), 'partial receipt, threshold and duplicate event');
SELECT pg_temp.reject($q$SELECT pg_temp.move('receive',22)$q$, '23514');
SELECT pg_temp.move('cancel_incoming', 21);
SELECT pg_temp.verify((SELECT incoming = 0 AND next_arrival IS NULL AND available = 3
  FROM laptop_balance), 'cancel only outstanding units');

-- If a second component is unavailable the entire bundle must roll back.
SELECT pg_temp.reject($q$
  INSERT INTO stock_movements(event_id,position_id,actor_id,kind,units,order_line_id,reason)
  SELECT gen_random_uuid(), l.position_id, o.customer_id, 'reserve', 1, l.id, 'Setup bundle'
  FROM order_lines l JOIN orders o ON o.id = l.order_id
  WHERE o.reference IN ('BB-7291','RACE-A','RACE-B')
  ORDER BY o.reference
$q$, '23514');
SELECT pg_temp.verify((SELECT sum(reserved) = 0 FROM stock_positions), 'all or nothing reservation');
SELECT pg_temp.move('hold', 1);
SELECT pg_temp.reject($q$SELECT pg_temp.move('reserve',3)$q$, '23514');
SELECT pg_temp.verify((SELECT reserved = 0 FROM order_lines WHERE id = :'line'), 'rollback line balance');
SELECT pg_temp.move('clear_hold', 1);
SELECT pg_temp.move('reserve', 3);
SELECT pg_temp.reject($q$SELECT pg_temp.move('adjust_out',1)$q$, '23514');
SELECT pg_temp.move('cancel', 1);
SELECT pg_temp.reject($q$SELECT pg_temp.move('dispatch',3)$q$, '23514');
SELECT pg_temp.move('dispatch', 2);
SELECT pg_temp.verify((SELECT on_hand = 1 AND reserved = 0 AND available = 1
  FROM laptop_balance), 'dispatch removes physical and reserved stock together');
SELECT pg_temp.reject($q$SELECT pg_temp.move('return',1)$q$, '23514');
SELECT pg_temp.move('deliver', 2);
SELECT pg_temp.move('return', 2);
SELECT pg_temp.reject($q$SELECT pg_temp.move('return',1)$q$, '23514');
SELECT pg_temp.verify((SELECT on_hand = 3 AND held = 2 AND available = 1
  FROM laptop_balance), 'returns require inspection');
SELECT pg_temp.move('clear_hold', 2);
SELECT pg_temp.verify((SELECT available = 3 FROM laptop_balance), 'inspection complete');
SELECT pg_temp.reject('DELETE FROM stock_movements', 'P0001');
SELECT pg_temp.reject('UPDATE stock_movements SET units = 1', 'P0001');
SELECT pg_temp.reject('TRUNCATE stock_movements', 'P0001');
SELECT pg_temp.verify((SELECT count(*) = 10 FROM stock_movements WHERE position_id = :'pos'),
  'rejected and duplicate events leave no movement');

UPDATE skus SET price_khr = 3500000 WHERE id = :'laptop_sku';
SELECT pg_temp.verify((SELECT total_khr = 9608000 FROM order_totals WHERE order_id = :'sale'),
  'original quote includes shipping and survives price changes');
INSERT INTO payments(order_id, method, reference, amount_khr, status)
VALUES (:'sale', 'khqr', 'test-01', 9608000, 'paid') RETURNING id AS pay \gset
SELECT pg_temp.reject(format(
  'INSERT INTO payments(order_id,method,reference,amount_khr,status) VALUES (%L,''khqr'',''test-02'',9608000,''paid'')',
  :'sale'), '23505');
INSERT INTO payment_events(method,event_id,payment_id,event_type)
VALUES ('khqr','test-event',:'pay','settled');
SELECT pg_temp.reject('INSERT INTO payment_events SELECT * FROM payment_events','23505');
ROLLBACK;
