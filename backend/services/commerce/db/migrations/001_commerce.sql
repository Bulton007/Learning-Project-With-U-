-- Amounts are whole Cambodian riel. No floating-point money or card data.
CREATE TABLE commerce.accounts (
  id uniqueidentifier PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
  email nvarchar(320) NOT NULL CHECK (email = TRIM(email) AND email <> ''),
  email_key AS LOWER(TRIM(email)) PERSISTED,
  display_name nvarchar(128) NOT NULL CHECK (TRIM(display_name) <> ''),
  created_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  disabled_at datetime2(3) NULL
);
CREATE UNIQUE INDEX account_email_ci ON commerce.accounts (email_key);

CREATE TABLE commerce.sellers (
  inventory_revision uniqueidentifier NOT NULL DEFAULT NEWID(),
  id uniqueidentifier PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
  name nvarchar(128) NOT NULL CHECK (TRIM(name) <> '')
);

-- Customer ownership is independent of staff permissions.
CREATE TABLE commerce.seller_roles (
  seller_id uniqueidentifier NOT NULL REFERENCES commerce.sellers(id),
  account_id uniqueidentifier NOT NULL REFERENCES commerce.accounts(id),
  role_name nvarchar(32) NOT NULL CHECK (role_name IN ('manager','inventory','fulfillment','finance')),
  PRIMARY KEY (seller_id, account_id, role_name)
);
CREATE INDEX roles_by_account ON commerce.seller_roles (account_id, seller_id);

CREATE TABLE commerce.warehouses (
  id uniqueidentifier PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
  seller_id uniqueidentifier NOT NULL REFERENCES commerce.sellers(id),
  code nvarchar(128) NOT NULL CHECK (TRIM(code) <> ''),
  name nvarchar(128) NOT NULL,
  UNIQUE (seller_id, code),
  UNIQUE (seller_id, id)
);

CREATE TABLE commerce.suppliers (
  id uniqueidentifier PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
  seller_id uniqueidentifier NOT NULL REFERENCES commerce.sellers(id),
  name nvarchar(128) NOT NULL CHECK (TRIM(name) <> ''),
  UNIQUE (seller_id, id)
);

CREATE TABLE commerce.products (
  id uniqueidentifier PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
  name nvarchar(128) NOT NULL CHECK (TRIM(name) <> ''),
  category nvarchar(128) NOT NULL CHECK (category IN ('desktop','laptop','component','accessory','furniture')),
  brand nvarchar(128) NULL
);

-- The same model can have multiple configurations and seller-specific prices.
CREATE TABLE commerce.skus (
  id uniqueidentifier PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
  seller_id uniqueidentifier NOT NULL REFERENCES commerce.sellers(id),
  product_id uniqueidentifier NOT NULL REFERENCES commerce.products(id),
  code varchar(64) COLLATE Latin1_General_100_BIN2 NOT NULL CHECK (LEN(code) >= 2 AND code LIKE '[A-Z0-9]%' AND code NOT LIKE '%[^A-Z0-9._-]%'),
  specs nvarchar(max) NOT NULL DEFAULT N'{}' CHECK (ISJSON(specs, OBJECT) = 1),
  price_khr bigint NOT NULL CHECK (price_khr >= 0),
  warranty_months integer NOT NULL DEFAULT 0 CHECK (warranty_months >= 0),
  active bit NOT NULL DEFAULT 1,
  UNIQUE (seller_id, code),
  UNIQUE (seller_id, id)
);
CREATE INDEX skus_by_product ON commerce.skus (product_id);

CREATE TABLE commerce.saved_items (
  account_id uniqueidentifier NOT NULL REFERENCES commerce.accounts(id),
  sku_id uniqueidentifier NOT NULL REFERENCES commerce.skus(id),
  saved_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  PRIMARY KEY (account_id, sku_id)
);

-- These counters are maintained by the stock ledger. Start new locations at zero.
CREATE TABLE commerce.stock_positions (
  id uniqueidentifier PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
  seller_id uniqueidentifier NOT NULL,
  warehouse_id uniqueidentifier NOT NULL,
  sku_id uniqueidentifier NOT NULL,
  reorder_point integer NOT NULL DEFAULT 3 CHECK (reorder_point >= 0),
  on_hand integer NOT NULL DEFAULT 0 CHECK (on_hand >= 0),
  reserved integer NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  held integer NOT NULL DEFAULT 0 CHECK (held >= 0),
  available AS (on_hand - reserved - held) PERSISTED,
  CONSTRAINT sufficient_stock CHECK (on_hand >= reserved + held),
  FOREIGN KEY (seller_id, warehouse_id) REFERENCES commerce.warehouses (seller_id, id),
  FOREIGN KEY (seller_id, sku_id) REFERENCES commerce.skus (seller_id, id),
  UNIQUE (warehouse_id, sku_id),
  UNIQUE (warehouse_id, id)
);
CREATE INDEX positions_by_sku ON commerce.stock_positions (sku_id);
CREATE INDEX positions_reorder ON commerce.stock_positions (seller_id, available);

CREATE TABLE commerce.purchase_orders (
  id uniqueidentifier PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
  seller_id uniqueidentifier NOT NULL,
  warehouse_id uniqueidentifier NOT NULL,
  supplier_id uniqueidentifier NOT NULL,
  reference nvarchar(128) NOT NULL CHECK (TRIM(reference) <> ''),
  expected_on date NOT NULL,
  created_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  FOREIGN KEY (seller_id, warehouse_id) REFERENCES commerce.warehouses (seller_id, id),
  FOREIGN KEY (seller_id, supplier_id) REFERENCES commerce.suppliers (seller_id, id),
  UNIQUE (seller_id, reference),
  UNIQUE (warehouse_id, id)
);
CREATE INDEX po_by_arrival ON commerce.purchase_orders (seller_id, expected_on);

CREATE TABLE commerce.purchase_lines (
  id uniqueidentifier PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
  warehouse_id uniqueidentifier NOT NULL,
  purchase_id uniqueidentifier NOT NULL,
  position_id uniqueidentifier NOT NULL,
  ordered integer NOT NULL CHECK (ordered > 0),
  unit_cost_khr bigint NOT NULL CHECK (unit_cost_khr >= 0),
  received integer NOT NULL DEFAULT 0 CHECK (received >= 0),
  cancelled integer NOT NULL DEFAULT 0 CHECK (cancelled >= 0),
  outstanding AS (ordered - received - cancelled) PERSISTED,
  CONSTRAINT purchase_limit CHECK (ordered >= received + cancelled),
  FOREIGN KEY (warehouse_id, purchase_id) REFERENCES commerce.purchase_orders (warehouse_id, id),
  FOREIGN KEY (warehouse_id, position_id) REFERENCES commerce.stock_positions (warehouse_id, id),
  UNIQUE (purchase_id, position_id),
  UNIQUE (position_id, id)
);
CREATE INDEX open_purchase_lines ON commerce.purchase_lines (position_id);

-- One customer checkout may contain lines from several sellers.
CREATE TABLE commerce.orders (
  id uniqueidentifier PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
  reference nvarchar(128) NOT NULL UNIQUE CHECK (TRIM(reference) <> ''),
  customer_id uniqueidentifier NOT NULL REFERENCES commerce.accounts(id),
  delivery_khr bigint NOT NULL DEFAULT 0 CHECK (delivery_khr >= 0),
  created_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME()
);
CREATE INDEX customer_history ON commerce.orders (customer_id, created_at DESC);

CREATE TABLE commerce.order_lines (
  id uniqueidentifier PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
  order_id uniqueidentifier NOT NULL REFERENCES commerce.orders(id),
  position_id uniqueidentifier NOT NULL REFERENCES commerce.stock_positions(id),
  -- Snapshot the quoted description and unit price for order history.
  description nvarchar(128) NOT NULL CHECK (TRIM(description) <> ''),
  unit_price_khr bigint NOT NULL CHECK (unit_price_khr >= 0),
  quantity integer NOT NULL CHECK (quantity > 0),
  reserved integer NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  cancelled integer NOT NULL DEFAULT 0 CHECK (cancelled >= 0),
  dispatched integer NOT NULL DEFAULT 0 CHECK (dispatched >= 0),
  delivered integer NOT NULL DEFAULT 0,
  returned integer NOT NULL DEFAULT 0,
  CONSTRAINT delivery_limit CHECK (delivered BETWEEN 0 AND dispatched),
  CONSTRAINT return_limit CHECK (returned BETWEEN 0 AND delivered),
  CONSTRAINT order_limit CHECK (reserved + cancelled + dispatched <= quantity),
  UNIQUE (position_id, id)
);
CREATE INDEX lines_by_order ON commerce.order_lines (order_id);

GO
CREATE VIEW commerce.order_totals AS
SELECT o.id AS order_id, o.customer_id, o.reference, o.created_at,
       coalesce(sum(CONVERT(decimal(28,0),l.unit_price_khr) * l.quantity), 0) AS subtotal_khr,
       o.delivery_khr,
       coalesce(sum(CONVERT(decimal(28,0),l.unit_price_khr) * l.quantity), 0) + o.delivery_khr AS total_khr
FROM commerce.orders o LEFT JOIN commerce.order_lines l ON l.order_id = o.id
GROUP BY o.id, o.customer_id, o.reference, o.created_at, o.delivery_khr;
GO

CREATE TABLE commerce.payments (
  id uniqueidentifier PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
  order_id uniqueidentifier NOT NULL REFERENCES commerce.orders(id),
  method varchar(24) NOT NULL CHECK (method IN ('khqr','aba_pay','cash_on_delivery')),
  reference nvarchar(128) NOT NULL CHECK (TRIM(reference) <> ''),
  amount_khr bigint NOT NULL CHECK (amount_khr > 0),
  status varchar(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','paid','failed','voided','refunded')),
  created_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  UNIQUE (method, reference),
  UNIQUE (method, id)
);
CREATE INDEX payments_by_order ON commerce.payments (order_id);
CREATE UNIQUE INDEX one_settlement ON commerce.payments (order_id) WHERE status = 'paid';

-- Record only references and normalized event types after provider verification.
CREATE TABLE commerce.payment_events (
  method varchar(24) NOT NULL,
  event_id nvarchar(128) COLLATE Latin1_General_100_BIN2 NOT NULL CHECK (TRIM(event_id) <> ''),
  payment_id uniqueidentifier NOT NULL,
  event_type nvarchar(128) NOT NULL CHECK (TRIM(event_type) <> ''),
  received_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  PRIMARY KEY (method, event_id),
  FOREIGN KEY (method, payment_id) REFERENCES commerce.payments (method, id)
);
CREATE INDEX events_by_payment ON commerce.payment_events (payment_id, received_at);


CREATE TABLE commerce.stock_movements (
  event_id uniqueidentifier PRIMARY KEY,
  position_id uniqueidentifier NOT NULL REFERENCES commerce.stock_positions(id),
  kind varchar(24) NOT NULL CHECK (kind IN (
    'receive','cancel_incoming','adjust_in','adjust_out','hold','clear_hold',
    'reserve','cancel','dispatch','deliver','return'
  )),
  units int NOT NULL CHECK (units > 0),
  purchase_line_id uniqueidentifier NULL,
  order_line_id uniqueidentifier NULL,
  actor_id uniqueidentifier NOT NULL REFERENCES commerce.accounts(id),
  reason nvarchar(300) NOT NULL CHECK (LEN(TRIM(reason)) > 0),
  recorded_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  FOREIGN KEY (position_id, purchase_line_id) REFERENCES commerce.purchase_lines (position_id, id),
  FOREIGN KEY (position_id, order_line_id) REFERENCES commerce.order_lines (position_id, id),
  CHECK (
    (kind IN ('receive','cancel_incoming') AND purchase_line_id IS NOT NULL AND order_line_id IS NULL)
    OR (kind IN ('reserve','cancel','dispatch','deliver','return') AND order_line_id IS NOT NULL AND purchase_line_id IS NULL)
    OR (kind IN ('adjust_in','adjust_out','hold','clear_hold') AND purchase_line_id IS NULL AND order_line_id IS NULL)
  )
);
CREATE INDEX position_history ON commerce.stock_movements (position_id, recorded_at DESC);
CREATE INDEX order_line_history ON commerce.stock_movements (order_line_id) WHERE order_line_id IS NOT NULL;
CREATE INDEX purchase_line_history ON commerce.stock_movements (purchase_line_id) WHERE purchase_line_id IS NOT NULL;
GO
CREATE TRIGGER commerce.immutable_stock ON commerce.stock_movements INSTEAD OF UPDATE, DELETE AS
BEGIN
  THROW 51000, 'Stock history is append-only. Record a compensating event.', 1;
END;
GO
CREATE VIEW commerce.incoming_stock AS
SELECT po.seller_id, po.warehouse_id, po.reference, po.supplier_id, po.expected_on,
       pl.id AS purchase_line_id, pl.position_id, pl.ordered, pl.received, pl.outstanding
FROM commerce.purchase_lines pl JOIN commerce.purchase_orders po ON po.id = pl.purchase_id
WHERE pl.outstanding > 0;

GO
CREATE VIEW commerce.inventory_dashboard AS
SELECT sp.id AS position_id, sp.seller_id, sp.warehouse_id, sp.sku_id,
       s.code AS sku, p.name, p.category, s.active, s.price_khr,
       sp.on_hand, sp.reserved, sp.held, sp.available, sp.reorder_point,
       coalesce(i.incoming, 0) AS incoming, i.next_arrival,
       CASE WHEN sp.available = 0 THEN 'Out of stock'
            WHEN sp.available <= sp.reorder_point THEN 'Low stock'
            ELSE 'In stock' END AS status
FROM commerce.stock_positions sp
JOIN commerce.skus s ON s.id = sp.sku_id
JOIN commerce.products p ON p.id = s.product_id
LEFT JOIN (
  SELECT position_id, SUM(CONVERT(bigint,outstanding)) AS incoming, min(expected_on) AS next_arrival
  FROM commerce.incoming_stock GROUP BY position_id
) i ON i.position_id = sp.id;
GO
