-- Amounts are whole Cambodian riel. No floating-point money or card data.
CREATE DOMAIN khr AS bigint CHECK (VALUE >= 0);

CREATE TABLE accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (email = btrim(email) AND email <> ''),
  display_name text NOT NULL CHECK (btrim(display_name) <> ''),
  created_at timestamptz NOT NULL DEFAULT now(),
  disabled_at timestamptz
);
CREATE UNIQUE INDEX account_email_ci ON accounts (lower(email));

CREATE TABLE sellers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (btrim(name) <> '')
);

-- Customer ownership is independent of staff permissions.
CREATE TABLE seller_roles (
  seller_id uuid NOT NULL REFERENCES sellers,
  account_id uuid NOT NULL REFERENCES accounts,
  role text NOT NULL CHECK (role IN ('manager','inventory','fulfillment','finance')),
  PRIMARY KEY (seller_id, account_id, role)
);
CREATE INDEX roles_by_account ON seller_roles (account_id, seller_id);

CREATE TABLE warehouses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES sellers,
  code text NOT NULL CHECK (btrim(code) <> ''),
  name text NOT NULL,
  UNIQUE (seller_id, code),
  UNIQUE (seller_id, id)
);

CREATE TABLE suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES sellers,
  name text NOT NULL CHECK (btrim(name) <> ''),
  UNIQUE (seller_id, id)
);

CREATE TABLE products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (btrim(name) <> ''),
  category text NOT NULL CHECK (category IN ('desktop','laptop','component','accessory','furniture')),
  brand text
);

-- The same model can have multiple configurations and seller-specific prices.
CREATE TABLE skus (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES sellers,
  product_id uuid NOT NULL REFERENCES products,
  code text NOT NULL CHECK (code ~ '^[A-Z0-9][A-Z0-9._-]{1,63}$'),
  specs jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(specs) = 'object'),
  price_khr khr NOT NULL,
  warranty_months integer NOT NULL DEFAULT 0 CHECK (warranty_months >= 0),
  active boolean NOT NULL DEFAULT true,
  UNIQUE (seller_id, code),
  UNIQUE (seller_id, id)
);
CREATE INDEX skus_by_product ON skus (product_id);

CREATE TABLE saved_items (
  account_id uuid NOT NULL REFERENCES accounts,
  sku_id uuid NOT NULL REFERENCES skus,
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, sku_id)
);

-- These counters are maintained by the stock ledger. Start new locations at zero.
CREATE TABLE stock_positions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL,
  warehouse_id uuid NOT NULL,
  sku_id uuid NOT NULL,
  reorder_point integer NOT NULL DEFAULT 3 CHECK (reorder_point >= 0),
  on_hand integer NOT NULL DEFAULT 0 CHECK (on_hand >= 0),
  reserved integer NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  held integer NOT NULL DEFAULT 0 CHECK (held >= 0),
  available integer GENERATED ALWAYS AS (on_hand - reserved - held) STORED,
  CONSTRAINT sufficient_stock CHECK (available >= 0),
  FOREIGN KEY (seller_id, warehouse_id) REFERENCES warehouses (seller_id, id),
  FOREIGN KEY (seller_id, sku_id) REFERENCES skus (seller_id, id),
  UNIQUE (warehouse_id, sku_id),
  UNIQUE (warehouse_id, id)
);
CREATE INDEX positions_by_sku ON stock_positions (sku_id);
CREATE INDEX positions_reorder ON stock_positions (seller_id, available) WHERE available <= reorder_point;

CREATE TABLE purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL,
  warehouse_id uuid NOT NULL,
  supplier_id uuid NOT NULL,
  reference text NOT NULL CHECK (btrim(reference) <> ''),
  expected_on date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (seller_id, warehouse_id) REFERENCES warehouses (seller_id, id),
  FOREIGN KEY (seller_id, supplier_id) REFERENCES suppliers (seller_id, id),
  UNIQUE (seller_id, reference),
  UNIQUE (warehouse_id, id)
);
CREATE INDEX po_by_arrival ON purchase_orders (seller_id, expected_on);

CREATE TABLE purchase_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id uuid NOT NULL,
  purchase_id uuid NOT NULL,
  position_id uuid NOT NULL,
  ordered integer NOT NULL CHECK (ordered > 0),
  unit_cost_khr khr NOT NULL,
  received integer NOT NULL DEFAULT 0 CHECK (received >= 0),
  cancelled integer NOT NULL DEFAULT 0 CHECK (cancelled >= 0),
  outstanding integer GENERATED ALWAYS AS (ordered - received - cancelled) STORED,
  CONSTRAINT purchase_limit CHECK (outstanding >= 0),
  FOREIGN KEY (warehouse_id, purchase_id) REFERENCES purchase_orders (warehouse_id, id),
  FOREIGN KEY (warehouse_id, position_id) REFERENCES stock_positions (warehouse_id, id),
  UNIQUE (purchase_id, position_id),
  UNIQUE (position_id, id)
);
CREATE INDEX open_purchase_lines ON purchase_lines (position_id) WHERE outstanding > 0;

-- One customer checkout may contain lines from several sellers.
CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE CHECK (btrim(reference) <> ''),
  customer_id uuid NOT NULL REFERENCES accounts,
  delivery_khr khr NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customer_history ON orders (customer_id, created_at DESC);

CREATE TABLE order_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders,
  position_id uuid NOT NULL REFERENCES stock_positions,
  -- Snapshot the quoted description and unit price for order history.
  description text NOT NULL CHECK (btrim(description) <> ''),
  unit_price_khr khr NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  reserved integer NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  cancelled integer NOT NULL DEFAULT 0 CHECK (cancelled >= 0),
  dispatched integer NOT NULL DEFAULT 0 CHECK (dispatched >= 0),
  delivered integer NOT NULL DEFAULT 0 CHECK (delivered BETWEEN 0 AND dispatched),
  returned integer NOT NULL DEFAULT 0 CHECK (returned BETWEEN 0 AND delivered),
  CONSTRAINT order_limit CHECK (reserved + cancelled + dispatched <= quantity),
  UNIQUE (position_id, id)
);
CREATE INDEX lines_by_order ON order_lines (order_id);

CREATE VIEW order_totals AS
SELECT o.id AS order_id, o.customer_id, o.reference, o.created_at,
       coalesce(sum(l.unit_price_khr::numeric * l.quantity), 0) AS subtotal_khr,
       o.delivery_khr,
       coalesce(sum(l.unit_price_khr::numeric * l.quantity), 0) + o.delivery_khr AS total_khr
FROM orders o LEFT JOIN order_lines l ON l.order_id = o.id
GROUP BY o.id;

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders,
  method text NOT NULL CHECK (method IN ('khqr','aba_pay','cash_on_delivery')),
  reference text NOT NULL CHECK (btrim(reference) <> ''),
  amount_khr khr NOT NULL CHECK (amount_khr > 0),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','paid','failed','voided','refunded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (method, reference),
  UNIQUE (method, id)
);
CREATE INDEX payments_by_order ON payments (order_id);
CREATE UNIQUE INDEX one_settlement ON payments (order_id) WHERE status = 'paid';

-- Record only references and normalized event types after provider verification.
CREATE TABLE payment_events (
  method text NOT NULL,
  event_id text NOT NULL CHECK (btrim(event_id) <> ''),
  payment_id uuid NOT NULL,
  event_type text NOT NULL CHECK (btrim(event_type) <> ''),
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (method, event_id),
  FOREIGN KEY (method, payment_id) REFERENCES payments (method, id)
);
CREATE INDEX events_by_payment ON payment_events (payment_id, received_at);
