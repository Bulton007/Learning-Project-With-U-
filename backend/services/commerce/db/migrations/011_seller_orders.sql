ALTER PROCEDURE commerce.GetInventorySellers @account_id uniqueidentifier
AS
BEGIN
  SET NOCOUNT ON;
  SELECT s.id,s.name,
    MAX(CASE WHEN r.role_name='manager' THEN 1 ELSE 0 END) AS can_manage,
    MAX(CASE WHEN r.role_name IN ('manager','inventory') THEN 1 ELSE 0 END) AS can_stock,
    MAX(CASE WHEN r.role_name IN ('manager','fulfillment') THEN 1 ELSE 0 END) AS can_fulfill
  FROM commerce.sellers s JOIN commerce.seller_roles r ON r.seller_id=s.id
  JOIN commerce.accounts a ON a.id=r.account_id
  WHERE a.id=@account_id AND a.disabled_at IS NULL AND r.role_name IN ('manager','inventory','fulfillment')
  GROUP BY s.id,s.name ORDER BY s.name,s.id;
END;
GO

-- Single full shipment per seller. Persist both the request ID and the action
-- so retries cannot create a second cash collection, refund or stock movement.
CREATE TABLE commerce.seller_order_events (
  request_id uniqueidentifier PRIMARY KEY,
  seller_id uniqueidentifier NOT NULL REFERENCES commerce.sellers(id),
  order_id uniqueidentifier NOT NULL REFERENCES commerce.order_delivery(order_id),
  actor_id uniqueidentifier NOT NULL REFERENCES commerce.accounts(id),
  action_name varchar(12) NOT NULL CHECK(action_name IN ('accept','pack','dispatch','deliver','collect','return','refund')),
  note nvarchar(200) NOT NULL,
  amount_khr bigint NULL CHECK(amount_khr>=0),
  recorded_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  UNIQUE(order_id,seller_id,action_name)
);
GO

CREATE VIEW commerce.seller_orders AS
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
  e.tracking,e.collected,e.refunded,
  CASE WHEN p.status='voided' THEN 'Cancelled'
       WHEN e.refunded IS NOT NULL THEN 'Refunded'
       WHEN e.returned=1 THEN 'Returned'
       WHEN e.collected IS NOT NULL THEN 'Collected'
       WHEN e.delivered=1 THEN 'Delivered'
       WHEN e.tracking IS NOT NULL THEN 'Shipped'
       WHEN e.packed=1 THEN 'Packed'
       WHEN e.accepted=1 THEN 'Accepted' ELSE 'New' END AS stage
FROM shipments x JOIN commerce.orders o ON o.id=x.order_id
JOIN commerce.payments p ON p.order_id=x.order_id AND p.method='cash_on_delivery' AND p.reference=o.reference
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

CREATE PROCEDURE commerce.ReadSellerOrders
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
    SELECT s.order_id,s.reference,s.created_at,s.stage,s.units,s.tracking,s.fee AS fee_khr,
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
  SELECT s.order_id,s.reference,s.created_at,s.stage,s.units,s.total AS total_khr,s.tracking,
    COUNT(*) OVER() AS filtered_count
  FROM commerce.seller_orders s
  WHERE s.seller_id=@seller_id AND (@stage='All' OR s.stage=@stage)
    AND (@search='' OR CHARINDEX(@search,s.reference)>0 OR CHARINDEX(@search,s.tracking)>0)
  ORDER BY s.created_at DESC,s.order_id OFFSET @offset ROWS FETCH NEXT 20 ROWS ONLY;
END;
GO

CREATE PROCEDURE commerce.ApplySellerOrder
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
    WHERE p.order_id=@order_id AND p.method='cash_on_delivery';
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
  IF @action IS NULL OR @action<>CASE @stage WHEN 'New' THEN 'accept' WHEN 'Accepted' THEN 'pack'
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
GRANT EXECUTE ON OBJECT::commerce.ReadSellerOrders TO commerce_runtime;
GRANT EXECUTE ON OBJECT::commerce.ApplySellerOrder TO commerce_runtime;
GO
-- The customer sees the carrier reference and seller totals only. Keep staff
-- names, warehouse locations, cash receipts and internal notes in admin.
CREATE PROCEDURE commerce.ReadOrderDelivery @actor_id uniqueidentifier,@order_id uniqueidentifier
AS
BEGIN
  SET NOCOUNT ON;
  EXEC commerce.OrderDelivery @actor_id,@order_id,0;
  SELECT s.name AS seller,f.stage,f.tracking,f.total AS total_khr
  FROM commerce.seller_orders f JOIN commerce.sellers s ON s.id=f.seller_id
  JOIN commerce.orders o ON o.id=f.order_id JOIN commerce.accounts a ON a.id=o.customer_id
  WHERE f.order_id=@order_id AND a.id=@actor_id AND a.disabled_at IS NULL
  ORDER BY s.name,s.id;
END;
GO
GRANT EXECUTE ON OBJECT::commerce.ReadOrderDelivery TO commerce_runtime;
