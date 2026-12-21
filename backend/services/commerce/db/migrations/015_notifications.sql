-- One event per transition. Recipients are resolved from the current order
-- owner at read time. Do not replicate addresses, staff notes or bank data.
CREATE TABLE commerce.order_notices (
  id bigint IDENTITY PRIMARY KEY,
  order_id uniqueidentifier NOT NULL REFERENCES commerce.orders(id),
  kind varchar(20) NOT NULL,
  seller_id uniqueidentifier NULL REFERENCES commerce.sellers(id),
  created_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME()
);
CREATE INDEX notices_by_order ON commerce.order_notices(order_id,id);
GO
CREATE TRIGGER commerce.notify_payment ON commerce.payments AFTER INSERT, UPDATE AS
BEGIN
  SET NOCOUNT ON;
  INSERT commerce.order_notices(order_id,kind)
  SELECT i.order_id,CASE WHEN i.status='pending' THEN 'placed' ELSE i.status END
    FROM inserted i LEFT JOIN deleted d ON d.id=i.id
    JOIN commerce.orders o ON o.id=i.order_id AND o.reference=i.reference
    WHERE d.id IS NULL OR i.status<>d.status;
END;
GO
CREATE TRIGGER commerce.notify_review ON commerce.qr_sessions AFTER UPDATE AS
BEGIN
  SET NOCOUNT ON;
  IF UPDATE(reviewed)
    INSERT commerce.order_notices(order_id,kind)
    SELECT i.order_id,'review' FROM inserted i JOIN deleted d ON i.order_id=d.order_id
      WHERE i.reviewed=1 AND d.reviewed=0;
END;
GO
CREATE TRIGGER commerce.notify_fulfillment ON commerce.seller_order_events AFTER INSERT AS
BEGIN
  SET NOCOUNT ON;
  INSERT commerce.order_notices(order_id,kind,seller_id)
  SELECT order_id,action_name,seller_id FROM inserted
    WHERE action_name IN ('accept','pack','dispatch','deliver','return');
END;
GO

-- The same low-stock condition keeps its ID across quantity updates. Recovery
-- retires that ID, so a later shortage is unread even at the same warehouse.
CREATE TABLE commerce.stock_alerts (
  position_id uniqueidentifier PRIMARY KEY REFERENCES commerce.stock_positions(id) ON DELETE CASCADE,
  id uniqueidentifier NOT NULL DEFAULT NEWSEQUENTIALID(),
  created_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME()
);
INSERT commerce.stock_alerts(position_id)
  SELECT id FROM commerce.stock_positions WHERE available<=reorder_point;
GO
CREATE TRIGGER commerce.track_shortage ON commerce.stock_positions AFTER INSERT, UPDATE AS
BEGIN
  SET NOCOUNT ON;
  DELETE a FROM commerce.stock_alerts a JOIN inserted i ON a.position_id=i.id
    JOIN deleted d ON d.id=i.id
    WHERE i.available>i.reorder_point OR (d.available=0 AND i.available>0)
      OR (d.available>0 AND i.available=0);
  INSERT commerce.stock_alerts(position_id)
    SELECT i.id FROM inserted i WHERE i.available<=i.reorder_point
      AND NOT EXISTS (SELECT 1 FROM commerce.stock_alerts a WHERE a.position_id=i.id);
END;
GO

CREATE TABLE commerce.notice_reads (
  account_id uniqueidentifier NOT NULL REFERENCES commerce.accounts(id),
  notice_key varchar(64) NOT NULL,
  read_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  PRIMARY KEY(account_id, notice_key)
);
GO

-- Only the two role-specific wrappers below can call this procedure.
CREATE PROCEDURE commerce.NotificationFeed
  @actor_id uniqueidentifier, @seller_id uniqueidentifier, @offset int, @unread bit,
  @ids nvarchar(1600)
AS
BEGIN
  SET NOCOUNT,XACT_ABORT ON;
  IF @offset<0 THROW 51001, 'Invalid offset.', 1;
  IF NOT EXISTS (SELECT 1 FROM commerce.accounts WHERE id=@actor_id AND disabled_at IS NULL)
    THROW 51003, 'Account unavailable.', 1;
  DECLARE @feed TABLE (
    notice_key varchar(64) PRIMARY KEY, kind varchar(20), priority int, created_at datetime2(3),
    order_id uniqueidentifier, reference nvarchar(128), seller nvarchar(128), total_khr varchar(20),
    warehouse_id uniqueidentifier, warehouse nvarchar(128), position_id uniqueidentifier,
    sku varchar(64), product nvarchar(128), quantity int, expected_on date
  );
  IF @seller_id IS NULL
  BEGIN
    INSERT @feed(notice_key,kind,priority,created_at,order_id,reference,seller,total_khr)
    SELECT CONCAT('order-',n.id),n.kind,0,n.created_at,o.id,o.reference,s.name,CONVERT(varchar(20),p.amount_khr)
      FROM commerce.orders o JOIN commerce.order_notices n ON n.order_id=o.id
      JOIN commerce.payments p ON p.order_id=o.id AND p.reference=o.reference
      LEFT JOIN commerce.sellers s ON s.id=n.seller_id
      WHERE o.customer_id=@actor_id;
  END
  ELSE
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM commerce.seller_roles WHERE account_id=@actor_id AND seller_id=@seller_id
      AND role_name IN ('manager','inventory')) THROW 51003, 'Stock access denied.', 1;
    INSERT @feed(notice_key,kind,priority,created_at,warehouse_id,warehouse,position_id,sku,product,quantity)
    SELECT CONCAT('stock-',a.id),CASE WHEN sp.available=0 THEN 'empty' ELSE 'low' END,
      CASE WHEN sp.available=0 THEN 0 ELSE 2 END,a.created_at,w.id,w.name,sp.id,k.code,p.name,sp.available
      FROM commerce.stock_alerts a JOIN commerce.stock_positions sp ON sp.id=a.position_id
      JOIN commerce.warehouses w ON w.id=sp.warehouse_id JOIN commerce.skus k ON k.id=sp.sku_id
      JOIN commerce.products p ON p.id=k.product_id WHERE sp.seller_id=@seller_id AND k.active=1;

    -- Cambodia business date. A due delivery becomes a new alert when overdue.
    DECLARE @today date=CONVERT(date,DATEADD(hour,7,SYSUTCDATETIME()));
    INSERT @feed(notice_key,kind,priority,reference,warehouse_id,warehouse,position_id,sku,product,quantity,expected_on)
    SELECT CONCAT(CASE WHEN i.expected_on<@today THEN 'late-' ELSE 'due-' END,i.purchase_line_id),
      CASE WHEN i.expected_on<@today THEN 'late' ELSE 'due' END,
      CASE WHEN i.expected_on<@today THEN 1 ELSE 3 END,i.reference,w.id,w.name,sp.id,k.code,p.name,
      i.outstanding,i.expected_on
      FROM commerce.incoming_stock i JOIN commerce.stock_positions sp ON sp.id=i.position_id
      JOIN commerce.warehouses w ON w.id=i.warehouse_id JOIN commerce.skus k ON k.id=sp.sku_id
      JOIN commerce.products p ON p.id=k.product_id
      WHERE i.seller_id=@seller_id AND i.expected_on<=DATEADD(day,7,@today);
  END;

  IF @ids IS NOT NULL
  BEGIN
    -- Only mark IDs in this actor's current feed. A stale page cannot mark
    -- arrivals that came in while the user was reading it.
    INSERT commerce.notice_reads(account_id,notice_key)
      SELECT @actor_id,f.notice_key FROM @feed f
      WHERE f.notice_key IN (SELECT value FROM OPENJSON(@ids))
        AND NOT EXISTS (SELECT 1 FROM commerce.notice_reads r WITH (UPDLOCK,HOLDLOCK)
          WHERE r.account_id=@actor_id AND r.notice_key=f.notice_key);
    SELECT @@ROWCOUNT AS acknowledged;
    RETURN;
  END;
  SELECT f.notice_key,f.kind,f.created_at,f.order_id,f.reference,f.seller,f.total_khr,
    f.warehouse_id,f.warehouse,f.position_id,f.sku,f.product,f.quantity,
    CONVERT(varchar(10),f.expected_on,23) AS expected_on,
    CONVERT(bit,CASE WHEN r.read_at IS NULL THEN 1 ELSE 0 END) AS unread,
    COUNT(CASE WHEN r.read_at IS NULL THEN 1 END) OVER() AS unread_count,
    COUNT(*) OVER() AS filtered_count
    FROM @feed f LEFT JOIN commerce.notice_reads r ON r.account_id=@actor_id AND r.notice_key=f.notice_key
    WHERE @unread=0 OR r.read_at IS NULL
    ORDER BY f.priority,f.expected_on,f.created_at DESC,f.notice_key DESC
    OFFSET @offset ROWS FETCH NEXT 15 ROWS ONLY;
END;
GO
CREATE PROCEDURE commerce.CustomerNotifications
  @actor_id uniqueidentifier,@offset int=0,@unread bit=0,@ids nvarchar(1600)=NULL
AS
BEGIN
  SET NOCOUNT ON;
  EXEC commerce.NotificationFeed @actor_id,NULL,@offset,@unread,@ids;
END;
GO
CREATE PROCEDURE commerce.StockNotifications
  @actor_id uniqueidentifier,@seller_id uniqueidentifier,@offset int=0,@unread bit=0,@ids nvarchar(1600)=NULL
AS
BEGIN
  SET NOCOUNT ON;
  IF @seller_id IS NULL THROW 51003, 'Seller required.', 1;
  EXEC commerce.NotificationFeed @actor_id,@seller_id,@offset,@unread,@ids;
END;
GO
GRANT EXECUTE ON OBJECT::commerce.CustomerNotifications TO bytebay_orders,commerce_runtime;
GRANT EXECUTE ON OBJECT::commerce.StockNotifications TO bytebay_inventory,commerce_runtime;
GO

-- Aggregate before paging, in Cambodia calendar days. Amounts remain decimal
-- strings through the JSON boundary. Never include sandbox money.
CREATE PROCEDURE commerce.CustomerInsights @actor_id uniqueidentifier,@days int
AS
BEGIN
  SET NOCOUNT ON;
  IF @days IS NULL OR @days NOT IN (7,30) THROW 51001,'Invalid period.',1;
  IF NOT EXISTS (SELECT 1 FROM commerce.accounts WHERE id=@actor_id AND disabled_at IS NULL)
    THROW 51003,'Account unavailable.',1;
  DECLARE @today date=DATEADD(hour,7,SYSUTCDATETIME());
  DECLARE @start date=DATEADD(day,1-@days,@today);
  WITH calendar AS (
    SELECT @start AS dt UNION ALL SELECT DATEADD(day,1,dt) FROM calendar WHERE dt<@today
  ), daily AS (
    SELECT CONVERT(date,DATEADD(hour,7,o.created_at)) AS dt,
      SUM(CASE WHEN p.status='paid' THEN CONVERT(decimal(38,0),p.amount_khr) ELSE 0 END) AS paid_khr,
      COUNT(CASE WHEN p.status='paid' THEN 1 END) AS paid,
      COUNT(CASE WHEN p.status='pending' THEN 1 END) AS pending,
      COUNT(CASE WHEN p.status IN ('voided','failed','refunded') THEN 1 END) AS closed
    FROM commerce.orders o JOIN commerce.payments p ON p.order_id=o.id AND p.reference=o.reference
    LEFT JOIN commerce.qr_sessions q ON q.order_id=o.id
    WHERE o.customer_id=@actor_id AND o.created_at>=DATEADD(hour,-7,CONVERT(datetime2,@start))
      AND (q.provider IS NULL OR q.provider<>'sit')
    GROUP BY CONVERT(date,DATEADD(hour,7,o.created_at))
  )
  SELECT CONVERT(char(10),c.dt,23) AS day_key,CONVERT(varchar(40),COALESCE(d.paid_khr,0)) AS paid_khr,
    COALESCE(d.paid,0) AS paid,COALESCE(d.pending,0) AS pending,COALESCE(d.closed,0) AS closed
    FROM calendar c LEFT JOIN daily d ON d.dt=c.dt ORDER BY c.dt;
END;
GO
CREATE PROCEDURE commerce.StockInsights @actor_id uniqueidentifier,@seller_id uniqueidentifier,
  @days int,@warehouse_id uniqueidentifier=NULL
AS
BEGIN
  SET NOCOUNT ON;
  IF @days IS NULL OR @days NOT IN (7,30) THROW 51001,'Invalid period.',1;
  DECLARE @revision uniqueidentifier;
  EXEC commerce.GetInventoryRevision @actor_id,@seller_id,@revision OUTPUT;
  IF @warehouse_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM commerce.warehouses
    WHERE id=@warehouse_id AND seller_id=@seller_id) THROW 51003,'Warehouse unavailable.',1;
  DECLARE @today date=DATEADD(hour,7,SYSUTCDATETIME());
  DECLARE @start date=DATEADD(day,1-@days,@today);
  WITH calendar AS (
    SELECT @start AS dt UNION ALL SELECT DATEADD(day,1,dt) FROM calendar WHERE dt<@today
  ), daily AS (
    SELECT CONVERT(date,DATEADD(hour,7,m.recorded_at)) AS dt,
      SUM(CASE WHEN m.kind='receive' THEN CONVERT(bigint,m.units) ELSE 0 END) AS received,
      SUM(CASE WHEN m.kind='dispatch' THEN CONVERT(bigint,m.units) ELSE 0 END) AS dispatched
    FROM commerce.stock_movements m JOIN commerce.stock_positions s ON s.id=m.position_id
    WHERE s.seller_id=@seller_id AND (@warehouse_id IS NULL OR s.warehouse_id=@warehouse_id)
      AND m.recorded_at>=DATEADD(hour,-7,CONVERT(datetime2,@start)) AND m.kind IN ('receive','dispatch')
    GROUP BY CONVERT(date,DATEADD(hour,7,m.recorded_at))
  )
  SELECT CONVERT(char(10),c.dt,23) AS day_key,COALESCE(d.received,0) AS received,
    COALESCE(d.dispatched,0) AS dispatched FROM calendar c LEFT JOIN daily d ON d.dt=c.dt ORDER BY c.dt;
END;
GO
GRANT EXECUTE ON OBJECT::commerce.CustomerInsights TO bytebay_orders,commerce_runtime;
GRANT EXECUTE ON OBJECT::commerce.StockInsights TO bytebay_inventory,commerce_runtime;
