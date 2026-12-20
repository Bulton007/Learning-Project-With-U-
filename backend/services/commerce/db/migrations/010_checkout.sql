-- One expiring, server-priced review per customer. Reviewing never holds stock.
CREATE TABLE commerce.checkout_quotes (
  account_id uniqueidentifier PRIMARY KEY REFERENCES commerce.accounts(id),
  quote_id uniqueidentifier NOT NULL UNIQUE,
  items_json nvarchar(max) NOT NULL,
  delivery_khr bigint NOT NULL,
  expires_at datetime2(3) NOT NULL
);
CREATE TABLE commerce.order_delivery (
  order_id uniqueidentifier PRIMARY KEY REFERENCES commerce.orders(id),
  quote_id uniqueidentifier NOT NULL UNIQUE,
  recipient nvarchar(100) NOT NULL,
  phone varchar(16) NOT NULL,
  address nvarchar(350) NOT NULL,
  city nvarchar(100) NOT NULL
);
GO

-- @quote_id is absent when reviewing, required when placing. Price, quantities
-- and seller count come from the locked cart, never from a browser request.
CREATE PROCEDURE commerce.Checkout
  @actor_id uniqueidentifier, @fee int, @quote_id uniqueidentifier=NULL,
  @recipient nvarchar(100)=NULL, @phone varchar(16)=NULL,
  @address nvarchar(350)=NULL, @city nvarchar(100)=NULL
AS
BEGIN
  SET XACT_ABORT, NOCOUNT ON;
  IF @fee IS NULL OR @fee<0 OR (@quote_id IS NOT NULL AND (
    NULLIF(TRIM(@recipient),'') IS NULL OR NULLIF(TRIM(@phone),'') IS NULL OR
    NULLIF(TRIM(@address),'') IS NULL OR NULLIF(TRIM(@city),'') IS NULL))
    THROW 51001, 'Invalid checkout.', 1;

  BEGIN TRANSACTION;
  IF NOT EXISTS (SELECT 1 FROM commerce.accounts WITH (UPDLOCK,HOLDLOCK)
                 WHERE id=@actor_id AND disabled_at IS NULL)
    THROW 51003, 'Inactive account.', 1;

  DECLARE @order uniqueidentifier, @reference nvarchar(128);
  IF @quote_id IS NOT NULL
  BEGIN
    -- A retry returns the same receipt even after the cart has changed.
    SELECT @order=d.order_id FROM commerce.order_delivery d
      JOIN commerce.orders o ON o.id=d.order_id
      WHERE d.quote_id=@quote_id AND o.customer_id=@actor_id;
    IF @order IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM commerce.order_delivery WHERE order_id=@order
        AND CONVERT(varbinary(200),recipient)=CONVERT(varbinary(200),@recipient)
        AND phone=@phone AND CONVERT(varbinary(700),address)=CONVERT(varbinary(700),@address)
        AND CONVERT(varbinary(200),city)=CONVERT(varbinary(200),@city))
      THROW 51004, 'Checkout already submitted.', 1;
  END;

  IF @order IS NULL
  BEGIN
    DECLARE @cart TABLE (
      sku_id uniqueidentifier PRIMARY KEY, sku varchar(64), seller_id uniqueidentifier,
      seller nvarchar(128), name nvarchar(128), price bigint, quantity int, active bit
    );
    INSERT @cart
    SELECT k.id,k.code,k.seller_id,s.name,p.name,k.price_khr,c.quantity,k.active
    FROM commerce.cart_items c WITH (UPDLOCK,HOLDLOCK)
    JOIN commerce.skus k WITH (HOLDLOCK) ON k.id=c.sku_id
    JOIN commerce.sellers s ON s.id=k.seller_id
    JOIN commerce.products p WITH (HOLDLOCK) ON p.id=k.product_id
    WHERE c.account_id=@actor_id;
    IF (SELECT COUNT(*) FROM @cart) NOT BETWEEN 1 AND 100 OR EXISTS (SELECT 1 FROM @cart WHERE active=0)
      THROW 51004, 'Cart is not eligible.', 1;

    DECLARE @items nvarchar(max) = (
      SELECT sku_id,sku,seller_id,seller,name,quantity,CONVERT(varchar(20),price) AS price_khr,
             CONVERT(varchar(40),CONVERT(decimal(20,0),price)*quantity) AS line_khr
      FROM @cart ORDER BY seller_id,sku_id FOR JSON PATH
    );
    DECLARE @delivery bigint, @subtotal decimal(38,0);
    SELECT @delivery=CONVERT(bigint,@fee)*COUNT(DISTINCT seller_id),
      @subtotal=SUM(CONVERT(decimal(20,0),price)*quantity) FROM @cart;
    -- Also keep the existing dashboard's numeric totals exact in JavaScript.
    IF @subtotal+@delivery NOT BETWEEN 1 AND 9007199254740991
      THROW 51004, 'Total is outside the supported range.', 1;

    IF @quote_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM commerce.checkout_quotes WITH (UPDLOCK,HOLDLOCK)
      WHERE account_id=@actor_id AND quote_id=@quote_id AND expires_at>SYSUTCDATETIME()
        AND delivery_khr=@delivery AND CONVERT(varbinary(max),items_json)=CONVERT(varbinary(max),@items))
      THROW 51004, 'Review the latest cart.', 1;

    -- Fill each SKU from larger available positions first. Partition the
    -- requested units so a split never charges for or reserves a unit twice.
    DECLARE @allocation TABLE (
      position_id uniqueidentifier PRIMARY KEY, sku_id uniqueidentifier, units int
    );
    ;WITH positions AS (
      SELECT sp.id,sp.sku_id,sp.available,
        c.quantity - SUM(CONVERT(bigint,sp.available)) OVER (
          PARTITION BY sp.sku_id ORDER BY sp.available DESC,sp.id ROWS UNBOUNDED PRECEDING
        ) + sp.available AS needed
      FROM commerce.stock_positions sp WITH (UPDLOCK,HOLDLOCK)
      JOIN @cart c ON c.sku_id=sp.sku_id WHERE sp.available>0
    )
    INSERT @allocation
    SELECT id,sku_id,CASE WHEN needed>available THEN available ELSE needed END
      FROM positions WHERE needed>0;
    IF (SELECT COUNT(*) FROM @allocation)>100 OR EXISTS (
      SELECT sku_id,quantity FROM @cart EXCEPT SELECT sku_id,SUM(units) FROM @allocation GROUP BY sku_id)
      THROW 51004, 'Insufficient inventory or too many allocations.', 1;

    IF @quote_id IS NULL
    BEGIN
      SET @quote_id=NEWID();
      DECLARE @expires datetime2(3)=DATEADD(minute,15,SYSUTCDATETIME());
      DELETE commerce.checkout_quotes WHERE account_id=@actor_id;
      INSERT commerce.checkout_quotes(account_id,quote_id,items_json,delivery_khr,expires_at)
        VALUES (@actor_id,@quote_id,@items,@delivery,@expires);
      COMMIT;
      SELECT @quote_id AS quote_id,@expires AS expires_at,@items AS items_json,
        CONVERT(varchar(20),@subtotal) AS subtotal_khr,CONVERT(varchar(20),@delivery) AS delivery_khr,
        CONVERT(varchar(20),@subtotal+@delivery) AS total_khr;
      RETURN;
    END;

    SET @order=NEWID();
    SET @reference=N'BB-'+LEFT(REPLACE(CONVERT(varchar(36),@order),'-',''),16);
    INSERT commerce.orders(id,reference,customer_id,delivery_khr) VALUES(@order,@reference,@actor_id,@delivery);
    INSERT commerce.order_delivery(order_id,quote_id,recipient,phone,address,city)
      VALUES(@order,@quote_id,@recipient,@phone,@address,@city);
    INSERT commerce.order_lines(order_id,position_id,description,unit_price_khr,quantity)
      SELECT @order,a.position_id,c.name,c.price,a.units FROM @allocation a JOIN @cart c ON a.sku_id=c.sku_id;
    DECLARE @events commerce.MovementBatch;
    INSERT @events(event_id,position_id,units,order_line_id,reason)
      SELECT NEWID(),position_id,quantity,id,@reference FROM commerce.order_lines WHERE order_id=@order;
    EXEC commerce.PostStockMovements @actor_id,'reserve',@events;
    INSERT commerce.payments(order_id,method,reference,amount_khr)
      VALUES(@order,'cash_on_delivery',@reference,@subtotal+@delivery);
    DELETE commerce.cart_items WHERE account_id=@actor_id;
    DELETE commerce.checkout_quotes WHERE account_id=@actor_id;
  END;
  COMMIT;
  SELECT o.id AS order_id,o.reference,p.method,p.status AS payment_status,
    CONVERT(varchar(20),p.amount_khr) AS total_khr
  FROM commerce.orders o JOIN commerce.payments p ON p.order_id=o.id
    WHERE o.id=@order AND p.method='cash_on_delivery' AND p.reference=o.reference;
END;
GO

-- Only the owner can read delivery details or cancel a fully reserved COD order.
CREATE PROCEDURE commerce.OrderDelivery @actor_id uniqueidentifier,@order_id uniqueidentifier,@cancel bit=0
AS
BEGIN
  SET XACT_ABORT, NOCOUNT ON;
  BEGIN TRANSACTION;
  DECLARE @payment uniqueidentifier,@status varchar(20),@reference nvarchar(128);
  SELECT @payment=p.id,@status=p.status,@reference=o.reference
  FROM commerce.orders o JOIN commerce.order_delivery d ON d.order_id=o.id
  JOIN commerce.accounts a ON a.id=o.customer_id
  JOIN commerce.payments p WITH (UPDLOCK,HOLDLOCK) ON p.order_id=o.id AND p.reference=o.reference
  WHERE o.id=@order_id AND o.customer_id=@actor_id AND a.disabled_at IS NULL AND p.method='cash_on_delivery';
  IF @cancel=1
  BEGIN
    IF @payment IS NULL THROW 51003, 'Order unavailable.', 1;
    IF @status<>'voided'
    BEGIN
      IF @status<>'pending' OR EXISTS (
        SELECT 1 FROM commerce.order_lines WITH (UPDLOCK,HOLDLOCK)
          WHERE order_id=@order_id AND reserved<>quantity)
        THROW 51004, 'Order is no longer cancellable.', 1;
      DECLARE @events commerce.MovementBatch;
      INSERT @events(event_id,position_id,units,order_line_id,reason)
        SELECT NEWID(),position_id,reserved,id,@reference FROM commerce.order_lines WHERE order_id=@order_id;
      EXEC commerce.PostStockMovements @actor_id,'cancel',@events;
      UPDATE commerce.payments SET status='voided' WHERE id=@payment;
    END;
  END;
  COMMIT;
  SELECT d.recipient,d.phone,d.address,d.city,p.method,p.status AS payment_status,
    CONVERT(bit,CASE WHEN p.status='pending' AND NOT EXISTS (
      SELECT 1 FROM commerce.order_lines WHERE order_id=d.order_id AND reserved<>quantity
    ) THEN 1 ELSE 0 END) AS can_cancel
  FROM commerce.order_delivery d JOIN commerce.payments p ON p.order_id=d.order_id WHERE p.id=@payment;
END;
GO
GRANT EXECUTE ON OBJECT::commerce.Checkout TO commerce_runtime;
GRANT EXECUTE ON OBJECT::commerce.OrderDelivery TO commerce_runtime;
