-- Bind one transaction to one order at checkout. Never store a bank credential.
CREATE TABLE commerce.qr_sessions (
  order_id uniqueidentifier PRIMARY KEY REFERENCES commerce.order_delivery(order_id),
  provider varchar(16) NOT NULL,
  merchant varchar(64) NOT NULL,
  transaction_id varchar(20) NOT NULL UNIQUE,
  expires_at datetime2(3) NOT NULL,
  next_check datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  issued_at datetime2(3),
  qr_image varchar(max),
  lookup_id char(32),
  bank_hash char(64),
  verified_at datetime2(3),
  reviewed bit NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX unique_bank_payment ON commerce.qr_sessions(bank_hash) WHERE bank_hash IS NOT NULL;
CREATE UNIQUE INDEX unique_khqr ON commerce.qr_sessions(lookup_id) WHERE lookup_id IS NOT NULL;
CREATE INDEX payment_queue ON commerce.qr_sessions(next_check) WHERE verified_at IS NULL;
GO
ALTER PROCEDURE commerce.Checkout
  @actor_id uniqueidentifier, @fee int, @quote_id uniqueidentifier=NULL,
  @recipient nvarchar(100)=NULL, @phone varchar(16)=NULL,
  @address nvarchar(350)=NULL, @city nvarchar(100)=NULL,
  @method varchar(24)='cash_on_delivery', @provider varchar(16)=NULL, @merchant varchar(64)=NULL
AS
BEGIN
  SET XACT_ABORT, NOCOUNT ON;
  IF @method IS NULL OR @method NOT IN ('cash_on_delivery','khqr') OR
     (@method='khqr' AND (@provider IS NULL OR @merchant IS NULL))
    THROW 51001, 'Invalid method.', 1;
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
      SELECT 1 FROM commerce.payments p JOIN commerce.orders o ON o.id=p.order_id
      WHERE o.id=@order AND p.reference=o.reference AND p.method=@method)
      THROW 51004, 'Payment method changed.', 1;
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

    IF @method='khqr' AND @subtotal+@delivery NOT BETWEEN 100 AND 9999999999999
      THROW 51004, 'Minimum payment is 100 KHR.', 1;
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
      VALUES(@order,@method,@reference,@subtotal+@delivery);
    IF @method='khqr'
    BEGIN
      INSERT commerce.qr_sessions(order_id,provider,merchant,transaction_id,expires_at)
        VALUES(@order,@provider,@merchant,LEFT(REPLACE(CONVERT(varchar(36),@order),'-',''),20),
          DATEADD(minute,15,SYSUTCDATETIME()));
      INSERT commerce.payment_events(method,event_id,payment_id,event_type)
        SELECT method,@reference+N'/created',id,N'created' FROM commerce.payments WHERE order_id=@order;
    END;
    DELETE commerce.cart_items WHERE account_id=@actor_id;
    DELETE commerce.checkout_quotes WHERE account_id=@actor_id;
  END;
  COMMIT;
  SELECT o.id AS order_id,o.reference,p.method,p.status AS payment_status,
    CONVERT(varchar(20),p.amount_khr) AS total_khr
  FROM commerce.orders o JOIN commerce.payments p ON p.order_id=o.id
    WHERE o.id=@order AND p.method=@method AND p.reference=o.reference;
END;
GO

-- Only the owner can read delivery details or cancel a fully reserved COD order.
ALTER PROCEDURE commerce.OrderDelivery @actor_id uniqueidentifier,@order_id uniqueidentifier,@cancel bit=0
AS
BEGIN
  SET XACT_ABORT, NOCOUNT ON;
  BEGIN TRANSACTION;
  DECLARE @payment uniqueidentifier,@status varchar(20),@reference nvarchar(128);
  SELECT @payment=p.id,@status=p.status,@reference=o.reference
  FROM commerce.orders o JOIN commerce.order_delivery d ON d.order_id=o.id
  JOIN commerce.accounts a ON a.id=o.customer_id
  JOIN commerce.payments p WITH (UPDLOCK,HOLDLOCK) ON p.order_id=o.id AND p.reference=o.reference
  WHERE o.id=@order_id AND o.customer_id=@actor_id AND a.disabled_at IS NULL AND (p.method='cash_on_delivery' OR (@cancel=0 AND p.method='khqr'));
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
    CONVERT(bit,CASE WHEN p.method='cash_on_delivery' AND p.status='pending' AND NOT EXISTS (
      SELECT 1 FROM commerce.order_lines WHERE order_id=d.order_id AND reserved<>quantity
    ) THEN 1 ELSE 0 END) AS can_cancel
  FROM commerce.order_delivery d JOIN commerce.payments p ON p.order_id=d.order_id WHERE p.id=@payment;
END;
GO

ALTER VIEW commerce.seller_orders AS
WITH shipments AS (
  SELECT l.order_id,sp.seller_id,SUM(CONVERT(bigint,l.quantity)) AS units,
    SUM(l.unit_price_khr*CONVERT(bigint,l.quantity)) AS merchandise,
    COUNT(*) OVER(PARTITION BY l.order_id) AS seller_count
  FROM commerce.order_lines l JOIN commerce.stock_positions sp ON sp.id=l.position_id
  JOIN commerce.order_delivery d ON d.order_id=l.order_id
  GROUP BY l.order_id,sp.seller_id
)
SELECT x.order_id,x.seller_id,o.reference,o.created_at,x.units,x.merchandise,
  o.delivery_khr/x.seller_count AS fee,x.merchandise+o.delivery_khr/x.seller_count AS total,
  p.method,p.status AS payment_status,e.tracking,e.collected,e.refunded,
  CASE WHEN p.status IN ('voided','failed') THEN 'Cancelled'
       WHEN p.method='khqr' AND p.status<>'paid' THEN 'Awaiting payment'
       WHEN p.method='khqr' AND e.delivered=1 THEN 'Delivered (QR)'
       WHEN e.refunded IS NOT NULL THEN 'Refunded'
       WHEN e.returned=1 THEN 'Returned'
       WHEN e.collected IS NOT NULL THEN 'Collected'
       WHEN e.delivered=1 THEN 'Delivered'
       WHEN e.tracking IS NOT NULL THEN 'Shipped'
       WHEN e.packed=1 THEN 'Packed'
       WHEN e.accepted=1 THEN 'Accepted' ELSE 'New' END AS stage
FROM shipments x JOIN commerce.orders o ON o.id=x.order_id
JOIN commerce.payments p ON p.order_id=x.order_id AND p.method IN ('cash_on_delivery','khqr') AND p.reference=o.reference
OUTER APPLY (
  SELECT MAX(CASE WHEN action_name='accept' THEN 1 END) AS accepted,
    MAX(CASE WHEN action_name='pack' THEN 1 END) AS packed,
    MAX(CASE WHEN action_name='dispatch' THEN note END) AS tracking,
    MAX(CASE WHEN action_name='deliver' THEN 1 END) AS delivered,
    MAX(CASE WHEN action_name='collect' THEN amount_khr END) AS collected,
    MAX(CASE WHEN action_name='return' THEN 1 END) AS returned,
    MAX(CASE WHEN action_name='refund' THEN amount_khr END) AS refunded
  FROM commerce.seller_order_events ev WHERE ev.order_id=x.order_id AND ev.seller_id=x.seller_id
) e;
GO

ALTER PROCEDURE commerce.ReadSellerOrders
  @actor_id uniqueidentifier,@seller_id uniqueidentifier,@order_id uniqueidentifier=NULL,
  @summary bit=0,@stage varchar(16)='All',@search nvarchar(100)=N'',@offset int=0
AS
BEGIN
  SET NOCOUNT ON;
  IF NOT EXISTS (SELECT 1 FROM commerce.seller_roles r JOIN commerce.accounts a ON a.id=r.account_id
    WHERE a.id=@actor_id AND a.disabled_at IS NULL AND r.seller_id=@seller_id AND r.role_name IN ('manager','fulfillment'))
    THROW 51003, 'Order access denied.', 1;
  IF @summary=1
  BEGIN
    SELECT COUNT(*) AS orders,COUNT(CASE WHEN stage='New' THEN 1 END) AS incoming,
      COUNT(CASE WHEN stage='Shipped' THEN 1 END) AS in_transit,
      CONVERT(varchar(40),COALESCE(SUM(CONVERT(decimal(38,0),collected)),0)) AS collected_khr,
      CONVERT(varchar(40),COALESCE(SUM(CONVERT(decimal(38,0),refunded)),0)) AS refunded_khr,
      CONVERT(varchar(40),COALESCE(SUM(CASE WHEN stage='Delivered' THEN CONVERT(decimal(38,0),total) ELSE 0 END),0)) AS due_khr
    FROM commerce.seller_orders WHERE seller_id=@seller_id;
    RETURN;
  END;
  IF @order_id IS NOT NULL
  BEGIN
    SELECT s.order_id,s.reference,s.created_at,s.method,s.payment_status,s.stage,s.units,s.tracking,s.fee AS fee_khr,
      s.merchandise AS merchandise_khr,s.total AS total_khr,
      d.recipient,d.phone,d.address,d.city,
      (SELECT l.description,l.quantity,l.unit_price_khr,k.code AS sku,w.name AS warehouse
       FROM commerce.order_lines l JOIN commerce.stock_positions sp ON sp.id=l.position_id
       JOIN commerce.skus k ON k.id=sp.sku_id JOIN commerce.warehouses w ON w.id=sp.warehouse_id
       WHERE l.order_id=s.order_id AND sp.seller_id=@seller_id ORDER BY w.name,l.id FOR JSON PATH) AS items_json,
      (SELECT ev.action_name,ev.note,ev.recorded_at,ev.amount_khr,a.display_name AS staff
       FROM commerce.seller_order_events ev JOIN commerce.accounts a ON a.id=ev.actor_id
       WHERE ev.order_id=s.order_id AND ev.seller_id=@seller_id ORDER BY ev.recorded_at FOR JSON PATH) AS events_json
    FROM commerce.seller_orders s LEFT JOIN commerce.order_delivery d
      ON d.order_id=s.order_id AND s.stage IN ('New','Accepted','Packed','Shipped')
    WHERE s.order_id=@order_id AND s.seller_id=@seller_id;
    RETURN;
  END;
  SELECT s.order_id,s.reference,s.created_at,s.method,s.payment_status,s.stage,s.units,s.total AS total_khr,s.tracking,
    COUNT(*) OVER() AS filtered_count
  FROM commerce.seller_orders s
  WHERE s.seller_id=@seller_id AND (@stage='All' OR s.stage=@stage)
    AND (@search='' OR CHARINDEX(@search,s.reference)>0 OR CHARINDEX(@search,s.tracking)>0)
  ORDER BY s.created_at DESC,s.order_id OFFSET @offset ROWS FETCH NEXT 20 ROWS ONLY;
END;
GO

ALTER PROCEDURE commerce.ApplySellerOrder
  @actor_id uniqueidentifier,@seller_id uniqueidentifier,@order_id uniqueidentifier,
  @request_id uniqueidentifier,@action varchar(12),@note nvarchar(200),@amount bigint=NULL
AS
BEGIN
  SET NOCOUNT,XACT_ABORT ON;
  BEGIN TRANSACTION;
  IF NOT EXISTS (SELECT 1 FROM commerce.seller_roles r WITH (HOLDLOCK)
    JOIN commerce.accounts a ON a.id=r.account_id WHERE r.seller_id=@seller_id AND a.id=@actor_id
    AND a.disabled_at IS NULL AND (r.role_name='manager' OR
      (r.role_name='fulfillment' AND @action IN ('accept','pack','dispatch','deliver'))))
    THROW 51003, 'Action denied.', 1;

  -- Serialize the different sellers of one checkout with customer cancellation.
  DECLARE @payment uniqueidentifier,@stage varchar(16),@total bigint;
  SELECT @payment=p.id FROM commerce.payments p WITH (UPDLOCK,HOLDLOCK)
    JOIN commerce.orders o ON o.id=p.order_id AND p.reference=o.reference
    WHERE p.order_id=@order_id AND p.method IN ('cash_on_delivery','khqr');
  SELECT @stage=stage,@total=total FROM commerce.seller_orders
    WHERE order_id=@order_id AND seller_id=@seller_id;
  IF @payment IS NULL OR @stage IS NULL THROW 51003, 'Order unavailable.', 1;

  IF EXISTS (SELECT 1 FROM commerce.seller_order_events WITH (UPDLOCK,HOLDLOCK) WHERE request_id=@request_id)
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM commerce.seller_order_events WHERE request_id=@request_id
      AND seller_id=@seller_id AND actor_id=@actor_id AND order_id=@order_id AND action_name=@action
      AND CONVERT(varbinary(400),note)=CONVERT(varbinary(400),@note) AND ISNULL(amount_khr,-1)=ISNULL(@amount,-1))
      THROW 51004, 'Request ID conflict.', 1;
    COMMIT;
    SELECT 0 AS applied;
    RETURN;
  END;
  IF @stage IN ('Awaiting payment','Delivered (QR)') OR @action IS NULL OR @action<>CASE @stage WHEN 'New' THEN 'accept' WHEN 'Accepted' THEN 'pack'
      WHEN 'Packed' THEN 'dispatch' WHEN 'Shipped' THEN 'deliver' WHEN 'Delivered' THEN 'collect'
      WHEN 'Collected' THEN 'return' WHEN 'Returned' THEN 'refund' ELSE 'closed' END
      OR @stage IN ('Refunded','Cancelled')
    THROW 51004, 'Order stage changed.', 1;
  IF @action IN ('dispatch','return','collect','refund') AND NULLIF(TRIM(@note),'') IS NULL
    THROW 51001, 'Enter a reference or reason.', 1;
  IF (@action IN ('collect','refund') AND (@amount IS NULL OR @amount<>@total))
    OR (@action NOT IN ('collect','refund') AND @amount IS NOT NULL)
    THROW 51004, 'Amount mismatch.', 1;

  IF @action IN ('dispatch','deliver','return')
  BEGIN
    DECLARE @events commerce.MovementBatch;
    INSERT @events(event_id,position_id,units,order_line_id,reason)
      SELECT NEWID(),l.position_id,l.quantity,l.id,CONCAT(@action,N' ',@note)
      FROM commerce.order_lines l JOIN commerce.stock_positions sp ON sp.id=l.position_id
      WHERE l.order_id=@order_id AND sp.seller_id=@seller_id;
    EXEC commerce.PostStockMovements @actor_id,@action,@events;
  END;
  INSERT commerce.seller_order_events(request_id,seller_id,order_id,actor_id,action_name,note,amount_khr)
    VALUES(@request_id,@seller_id,@order_id,@actor_id,@action,@note,@amount);
  IF @action='collect' AND NOT EXISTS (SELECT 1 FROM commerce.seller_orders WHERE order_id=@order_id AND collected IS NULL)
    UPDATE commerce.payments SET status='paid' WHERE id=@payment AND status='pending';
  IF @action='refund' AND NOT EXISTS (SELECT 1 FROM commerce.seller_orders WHERE order_id=@order_id AND refunded IS NULL)
    UPDATE commerce.payments SET status='refunded' WHERE id=@payment AND status='paid';
  COMMIT;
  SELECT 1 AS applied;
END;
GO

-- Customer totals cover the order. Managers see only their seller's share.
CREATE PROCEDURE commerce.PaymentHistory
  @actor_id uniqueidentifier, @seller_id uniqueidentifier=NULL, @offset int=0,
  @state varchar(16)='all', @search nvarchar(100)=N''
AS
BEGIN
  SET NOCOUNT ON;
  IF NOT EXISTS (SELECT 1 FROM commerce.accounts a WHERE a.id=@actor_id AND a.disabled_at IS NULL)
    OR (@seller_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM commerce.seller_roles
      WHERE account_id=@actor_id AND seller_id=@seller_id AND role_name='manager'))
    THROW 51003, 'Payment access denied.', 1;

  ;WITH ledger AS (
    SELECT o.id AS order_id,o.reference,p.created_at,p.method,
      CASE WHEN @seller_id IS NOT NULL AND f.refunded IS NOT NULL THEN 'refunded'
           WHEN @seller_id IS NOT NULL AND f.collected IS NOT NULL THEN 'paid'
           ELSE p.status END AS status,
      CONVERT(varchar(20),COALESCE(f.total,p.amount_khr)) AS amount_khr,
      q.transaction_id,q.bank_hash,q.expires_at,q.verified_at,q.provider,q.reviewed
    FROM commerce.orders o JOIN commerce.payments p ON p.order_id=o.id AND p.reference=o.reference
    LEFT JOIN commerce.qr_sessions q ON q.order_id=o.id
    LEFT JOIN commerce.seller_orders f ON f.order_id=o.id AND f.seller_id=@seller_id
    WHERE (@seller_id IS NULL AND o.customer_id=@actor_id) OR f.seller_id IS NOT NULL
  )
  SELECT *,COUNT(*) OVER() AS filtered_count FROM ledger
    WHERE (@state='all' OR status=@state OR (@state='review' AND reviewed=1))
      AND (@search='' OR CHARINDEX(@search,reference)>0 OR CHARINDEX(@search,transaction_id)>0)
    ORDER BY created_at DESC,order_id OFFSET @offset ROWS FETCH NEXT 20 ROWS ONLY;
END;
GO

-- Claim a short lease before contacting Bakong. The orders worker uses a
-- separate queue. No client can supply a provider result or the job identity.
CREATE PROCEDURE commerce.OpenQr
  @order_id uniqueidentifier, @actor_id uniqueidentifier, @seller_id uniqueidentifier=NULL,
  @worker bit=0,@peek bit=0
AS
BEGIN
  SET NOCOUNT,XACT_ABORT ON;
  DECLARE @now datetime2(3)=SYSUTCDATETIME(), @claimed bit=0;
  BEGIN TRANSACTION;
  IF @worker=0 AND (NOT EXISTS (
    SELECT 1 FROM commerce.accounts WHERE id=@actor_id AND disabled_at IS NULL)
    OR (@seller_id IS NULL AND NOT EXISTS (
      SELECT 1 FROM commerce.orders WHERE id=@order_id AND customer_id=@actor_id))
    OR (@seller_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM commerce.seller_roles r JOIN commerce.seller_orders f ON f.seller_id=r.seller_id
      WHERE r.account_id=@actor_id AND r.role_name='manager' AND r.seller_id=@seller_id AND f.order_id=@order_id)))
    THROW 51003, 'Payment unavailable.', 1;
  UPDATE commerce.qr_sessions SET next_check=DATEADD(second,8,@now)
    WHERE @peek=0 AND order_id=@order_id AND verified_at IS NULL AND next_check<=@now
      AND (issued_at IS NOT NULL OR expires_at<=@now OR (@worker=0 AND @seller_id IS NULL));
  IF @@ROWCOUNT=1 SET @claimed=1;
  SELECT q.order_id,q.provider,q.merchant,q.transaction_id,q.issued_at,q.expires_at,q.verified_at,
    q.reviewed,q.qr_image,q.lookup_id,q.bank_hash,@claimed AS claimed,p.status,p.reference,
    CONVERT(varchar(20),p.amount_khr) AS amount_khr,DATEDIFF(second,@now,q.expires_at) AS seconds_left
  FROM commerce.qr_sessions q JOIN commerce.payments p ON p.order_id=q.order_id AND p.method='khqr'
  WHERE q.order_id=@order_id;
  COMMIT;
END;
GO

CREATE PROCEDURE commerce.DueQr
AS
BEGIN
  SET NOCOUNT ON;
  SELECT TOP(25) order_id FROM commerce.qr_sessions
    WHERE verified_at IS NULL AND next_check<=SYSUTCDATETIME()
      AND (issued_at IS NOT NULL OR expires_at<=SYSUTCDATETIME())
    ORDER BY next_check,order_id;
END;
GO

-- Apply a verified result once under the same payment lock as fulfillment.
CREATE PROCEDURE commerce.ResolveQr
  @order_id uniqueidentifier,@transaction_id varchar(20),@amount bigint,
  @outcome varchar(12),@image varchar(max)=NULL,@lookup char(32)=NULL,@bank_hash char(64)=NULL
AS
BEGIN
  SET NOCOUNT,XACT_ABORT ON;
  BEGIN TRANSACTION;
  DECLARE @now datetime2(3)=SYSUTCDATETIME(),@payment uniqueidentifier,
    @customer uniqueidentifier,@status varchar(20),@expires datetime2(3),@issued datetime2(3);
  SELECT @payment=p.id,@status=p.status,@customer=o.customer_id
    FROM commerce.payments p WITH (UPDLOCK,HOLDLOCK) JOIN commerce.orders o ON o.id=p.order_id
    WHERE p.order_id=@order_id AND p.method='khqr' AND p.amount_khr=@amount AND p.reference=o.reference;
  SELECT @expires=expires_at,@issued=issued_at FROM commerce.qr_sessions WITH (UPDLOCK,HOLDLOCK)
    WHERE order_id=@order_id AND transaction_id=@transaction_id;
  IF @payment IS NULL OR @expires IS NULL THROW 51004, 'Payment mismatch.', 1;
  IF @status='pending'
  BEGIN
    IF @outcome='issued' AND @issued IS NULL AND @expires>@now AND @image IS NOT NULL AND @lookup IS NOT NULL
      UPDATE commerce.qr_sessions SET lookup_id=@lookup,qr_image=@image,issued_at=@now WHERE order_id=@order_id;
    ELSE IF @outcome='review'
      UPDATE commerce.qr_sessions SET reviewed=1,next_check=DATEADD(second,60,@now) WHERE order_id=@order_id;
    ELSE IF @outcome='paid' AND @issued IS NOT NULL AND @bank_hash IS NOT NULL
    BEGIN
      UPDATE commerce.payments SET status='paid' WHERE id=@payment;
      UPDATE commerce.qr_sessions SET bank_hash=@bank_hash,verified_at=@now,reviewed=0,qr_image=NULL WHERE order_id=@order_id;
    END
    ELSE IF @outcome='voided' AND @expires<=@now
    BEGIN
      DECLARE @events commerce.MovementBatch;
      INSERT @events(event_id,position_id,units,order_line_id,reason)
        SELECT NEWID(),position_id,reserved,id,N'QR expired' FROM commerce.order_lines WHERE order_id=@order_id;
      EXEC commerce.PostStockMovements @customer,'cancel',@events;
      UPDATE commerce.payments SET status='voided' WHERE id=@payment;
      UPDATE commerce.qr_sessions SET verified_at=@now,reviewed=0,qr_image=NULL WHERE order_id=@order_id;
    END
    ELSE THROW 51004, 'Invalid payment transition.', 1;
    IF NOT EXISTS (SELECT 1 FROM commerce.payment_events WHERE method='khqr' AND event_id=CONCAT(@transaction_id,'/',@outcome))
      INSERT commerce.payment_events(method,event_id,payment_id,event_type)
        VALUES('khqr',CONCAT(@transaction_id,'/',@outcome),@payment,@outcome);
  END;
  COMMIT;
END;
GO
GRANT EXECUTE ON OBJECT::commerce.PaymentHistory TO bytebay_orders, commerce_runtime;
GRANT EXECUTE ON OBJECT::commerce.OpenQr TO bytebay_orders, commerce_runtime;
GRANT EXECUTE ON OBJECT::commerce.DueQr TO bytebay_orders, commerce_runtime;
GRANT EXECUTE ON OBJECT::commerce.ResolveQr TO bytebay_orders, commerce_runtime;
