-- Load once, in an isolated test database.
SET search_path = commerce, pg_catalog;
INSERT INTO accounts (email, display_name) VALUES ('staff@example.test', 'Inventory') RETURNING id AS staff \gset
INSERT INTO accounts (email, display_name) VALUES ('buyer@example.test', 'Customer') RETURNING id AS buyer \gset
INSERT INTO sellers (name) VALUES ('Circuit Hub') RETURNING id AS seller \gset
INSERT INTO sellers (name) VALUES ('Byte Works') RETURNING id AS other_seller \gset
INSERT INTO seller_roles VALUES (:'seller', :'staff', 'inventory');
INSERT INTO suppliers (seller_id, name) VALUES (:'seller', 'Mekong Tech') RETURNING id AS supplier \gset
INSERT INTO warehouses (seller_id, code, name) VALUES (:'seller', 'BKK1', 'Phnom Penh') RETURNING id AS wh \gset
INSERT INTO products (name, category) VALUES ('NovaBook 14','laptop') RETURNING id AS laptop \gset
INSERT INTO products (name, category) VALUES ('Arc Mouse','accessory') RETURNING id AS mouse \gset
INSERT INTO skus (seller_id, product_id, code, price_khr)
VALUES (:'seller', :'laptop', 'NB-14', 3200000) RETURNING id AS laptop_sku \gset
INSERT INTO skus (seller_id, product_id, code, price_khr)
VALUES (:'seller', :'mouse', 'MS-02', 48000) RETURNING id AS mouse_sku \gset
INSERT INTO skus (seller_id, product_id, code, price_khr)
VALUES (:'other_seller', :'mouse', 'MS-02', 50000) RETURNING id AS other_sku \gset
INSERT INTO stock_positions (seller_id, warehouse_id, sku_id)
VALUES (:'seller', :'wh', :'laptop_sku') RETURNING id AS pos \gset
INSERT INTO stock_positions (seller_id, warehouse_id, sku_id)
VALUES (:'seller', :'wh', :'mouse_sku') RETURNING id AS mouse_pos \gset
INSERT INTO purchase_orders (seller_id, warehouse_id, supplier_id, reference, expected_on)
VALUES (:'seller', :'wh', :'supplier', 'PO-8101', current_date + 1) RETURNING id AS po \gset
INSERT INTO purchase_lines (warehouse_id, purchase_id, position_id, ordered, unit_cost_khr)
VALUES (:'wh', :'po', :'pos', 24, 2500000) RETURNING id AS incoming_line \gset
INSERT INTO orders (customer_id, reference, delivery_khr)
VALUES (:'buyer', 'BB-7291', 8000) RETURNING id AS sale \gset
INSERT INTO order_lines (order_id, position_id, description, quantity, unit_price_khr)
VALUES (:'sale', :'pos', 'NovaBook 14', 3, 3200000) RETURNING id AS line \gset
INSERT INTO orders (customer_id, reference)
VALUES (:'buyer', 'RACE-A'), (:'buyer', 'RACE-B');
INSERT INTO order_lines (order_id, position_id, description, quantity, unit_price_khr)
SELECT id, :'mouse_pos', 'Arc Mouse', 1, 48000 FROM orders WHERE reference LIKE 'RACE-%';
INSERT INTO stock_movements (event_id, position_id, actor_id, kind, units, reason)
VALUES (gen_random_uuid(), :'mouse_pos', :'staff', 'adjust_in', 1, 'Opening count');
