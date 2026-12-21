-- One schedule per seller shipment. Keep the last confirmed promise in effect
-- while a customer requests another time. Dates are local to Cambodia.
CREATE TABLE commerce.delivery_window_events (
  order_id uniqueidentifier NOT NULL REFERENCES commerce.orders(id),
  seller_id uniqueidentifier NOT NULL REFERENCES commerce.sellers(id),
  revision int NOT NULL CHECK (revision>0),
  actor_id uniqueidentifier NOT NULL REFERENCES commerce.accounts(id),
  confirmed bit NOT NULL,
  delivery_day date NOT NULL,
  slot varchar(12) NOT NULL CHECK (slot IN ('morning','afternoon','evening')),
  created_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  PRIMARY KEY(order_id,seller_id,revision)
);
GO
CREATE VIEW commerce.delivery_plan AS
SELECT s.*,COALESCE(latest.revision,0) AS schedule_version,
  CONVERT(char(10),DATEADD(day,1,clock.today),23) AS first_day,
  CONVERT(char(10),DATEADD(day,30,clock.today),23) AS last_day,
  CASE WHEN latest.confirmed=0 AND s.stage IN ('New','Accepted','Packed')
    THEN CONVERT(char(10),latest.delivery_day,23) END AS requested_day,
  CASE WHEN latest.confirmed=0 AND s.stage IN ('New','Accepted','Packed')
    THEN latest.slot END AS requested_slot,
  CASE WHEN s.stage<>'Cancelled' THEN CONVERT(char(10),promise.delivery_day,23) END AS confirmed_day,
  CASE WHEN s.stage<>'Cancelled' THEN promise.slot END AS confirmed_slot,
  clock.today
FROM commerce.seller_orders s
CROSS APPLY (SELECT CONVERT(date,DATEADD(hour,7,SYSUTCDATETIME())) AS today) clock
OUTER APPLY (
  SELECT TOP (1) revision,confirmed,delivery_day,slot FROM commerce.delivery_window_events
    WHERE order_id=s.order_id AND seller_id=s.seller_id ORDER BY revision DESC
) latest
OUTER APPLY (
  SELECT TOP (1) delivery_day,slot FROM commerce.delivery_window_events
    WHERE order_id=s.order_id AND seller_id=s.seller_id AND confirmed=1 ORDER BY revision DESC
) promise;
GO

CREATE PROCEDURE commerce.SetDeliveryWindow
  @actor_id uniqueidentifier,@seller_id uniqueidentifier,@order_id uniqueidentifier,
  @confirmed bit,@day date,@slot varchar(12),@version int
AS
BEGIN
  SET NOCOUNT,XACT_ABORT ON;
  IF @day IS NULL OR @confirmed IS NULL OR @version IS NULL OR @version<0 OR @slot IS NULL
    OR @slot NOT IN ('morning','afternoon','evening') THROW 51001,'Invalid delivery window.',1;
  BEGIN TRANSACTION;
  IF NOT EXISTS (SELECT 1 FROM commerce.accounts WHERE id=@actor_id AND disabled_at IS NULL)
    THROW 51003,'Account unavailable.',1;
  IF @confirmed=1 AND NOT EXISTS (SELECT 1 FROM commerce.seller_roles WITH (HOLDLOCK)
    WHERE account_id=@actor_id AND seller_id=@seller_id AND role_name IN ('manager','fulfillment'))
    THROW 51003,'Order access denied.',1;

  -- Use the same lock as cancellation, payment and dispatch.
  DECLARE @payment uniqueidentifier,@stage varchar(16),@current int;
  SELECT @payment=p.id FROM commerce.payments p WITH (UPDLOCK,HOLDLOCK)
    JOIN commerce.orders o ON o.id=p.order_id AND p.reference=o.reference
    WHERE p.order_id=@order_id AND p.method IN ('cash_on_delivery','khqr')
      AND (@confirmed=1 OR o.customer_id=@actor_id);
  IF @payment IS NULL THROW 51003,'Order unavailable.',1;
  SELECT @stage=stage,@current=schedule_version FROM commerce.delivery_plan
    WHERE order_id=@order_id AND seller_id=@seller_id;
  IF @stage IS NULL THROW 51003,'Shipment unavailable.',1;
  IF @current-1=@version AND EXISTS (SELECT 1 FROM commerce.delivery_window_events
    WHERE order_id=@order_id AND seller_id=@seller_id AND revision=@current AND actor_id=@actor_id
    AND confirmed=@confirmed AND delivery_day=@day AND slot=@slot)
  BEGIN
    COMMIT;
    SELECT 0 AS applied;
    RETURN;
  END;
  IF @current<>@version OR @stage NOT IN ('New','Accepted','Packed')
    THROW 51004,'Shipment changed.',1;
  DECLARE @today date=DATEADD(hour,7,SYSUTCDATETIME());
  IF @day<=@today OR @day>DATEADD(day,30,@today) THROW 51001,'Date outside schedule.',1;
  IF EXISTS (SELECT 1 FROM commerce.delivery_window_events
    WHERE order_id=@order_id AND seller_id=@seller_id AND revision=@current
      AND confirmed=@confirmed AND delivery_day=@day AND slot=@slot)
  BEGIN
    COMMIT;
    SELECT 0 AS applied;
    RETURN;
  END;
  INSERT commerce.delivery_window_events(order_id,seller_id,revision,actor_id,confirmed,delivery_day,slot)
    VALUES(@order_id,@seller_id,@current+1,@actor_id,@confirmed,@day,@slot);
  IF @confirmed=1
    INSERT commerce.order_notices(order_id,kind,seller_id) VALUES(@order_id,'scheduled',@seller_id);
  COMMIT;
  SELECT 1 AS applied;
END;
GO
GRANT EXECUTE ON OBJECT::commerce.SetDeliveryWindow TO bytebay_orders,commerce_runtime;
GO

ALTER PROCEDURE commerce.ReadOrderDelivery @actor_id uniqueidentifier,@order_id uniqueidentifier
AS
BEGIN
  SET NOCOUNT ON;
  EXEC commerce.OrderDelivery @actor_id,@order_id,0;
  SELECT s.name AS seller,f.seller_id,f.stage,f.tracking,f.total AS total_khr,
    f.schedule_version,f.first_day,f.last_day,f.requested_day,f.requested_slot,f.confirmed_day,f.confirmed_slot
  FROM commerce.delivery_plan f JOIN commerce.sellers s ON s.id=f.seller_id
  JOIN commerce.orders o ON o.id=f.order_id JOIN commerce.accounts a ON a.id=o.customer_id
  WHERE f.order_id=@order_id AND a.id=@actor_id AND a.disabled_at IS NULL
  ORDER BY s.name,s.id;
END;
GO

ALTER PROCEDURE commerce.ReadSellerOrders
  @actor_id uniqueidentifier,@seller_id uniqueidentifier,@order_id uniqueidentifier=NULL,
  @summary bit=0,@stage varchar(16)='All',@search nvarchar(100)=N'',@offset int=0,@limit int=20,@schedule varchar(12)='all'
AS
BEGIN
  SET NOCOUNT ON;
  IF NOT EXISTS (SELECT 1 FROM commerce.seller_roles r JOIN commerce.accounts a ON a.id=r.account_id
    WHERE a.id=@actor_id AND a.disabled_at IS NULL AND r.seller_id=@seller_id AND r.role_name IN ('manager','fulfillment'))
    THROW 51003, 'Order access denied.', 1;
  IF @offset IS NULL OR @offset < 0 OR @limit IS NULL OR @limit NOT BETWEEN 1 AND 100
    THROW 51001, 'Invalid pagination.', 1;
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
    SELECT s.schedule_version,s.first_day,s.last_day,s.requested_day,s.requested_slot,s.confirmed_day,s.confirmed_slot,
      s.order_id,s.reference,s.created_at,s.method,s.payment_status,s.stage,s.units,s.tracking,s.fee AS fee_khr,
      s.merchandise AS merchandise_khr,s.total AS total_khr,
      d.recipient,d.phone,d.address,d.city,
      (SELECT l.description,l.quantity,l.unit_price_khr,k.code AS sku,w.name AS warehouse
       FROM commerce.order_lines l JOIN commerce.stock_positions sp ON sp.id=l.position_id
       JOIN commerce.skus k ON k.id=sp.sku_id JOIN commerce.warehouses w ON w.id=sp.warehouse_id
       WHERE l.order_id=s.order_id AND sp.seller_id=@seller_id ORDER BY w.name,l.id FOR JSON PATH) AS items_json,
      (SELECT ev.action_name,ev.note,ev.recorded_at,ev.amount_khr,a.display_name AS staff
       FROM commerce.seller_order_events ev JOIN commerce.accounts a ON a.id=ev.actor_id
       WHERE ev.order_id=s.order_id AND ev.seller_id=@seller_id ORDER BY ev.recorded_at FOR JSON PATH) AS events_json
    FROM commerce.delivery_plan s LEFT JOIN commerce.order_delivery d
      ON d.order_id=s.order_id AND s.stage IN ('New','Accepted','Packed','Shipped')
    WHERE s.order_id=@order_id AND s.seller_id=@seller_id;
    RETURN;
  END;
  SELECT s.order_id,s.reference,s.created_at,s.method,s.payment_status,s.stage,s.units,s.total AS total_khr,s.tracking,
    s.requested_day,s.requested_slot,s.confirmed_day,s.confirmed_slot,COUNT(*) OVER() AS filtered_count
  FROM commerce.delivery_plan s
  WHERE s.seller_id=@seller_id AND (@stage='All' OR s.stage=@stage)
    AND (@search='' OR CHARINDEX(@search,s.reference)>0 OR CHARINDEX(@search,s.tracking)>0)
    AND (@schedule='all' OR (@schedule='requests' AND s.requested_day IS NOT NULL)
      OR (@schedule='unplanned' AND s.stage IN ('New','Accepted','Packed') AND s.confirmed_day IS NULL)
      OR (s.stage IN ('New','Accepted','Packed','Shipped') AND (
        (@schedule='today' AND s.confirmed_day=CONVERT(char(10),s.today,23))
        OR (@schedule='upcoming' AND s.confirmed_day>CONVERT(char(10),s.today,23))
        OR (@schedule='overdue' AND s.confirmed_day<CONVERT(char(10),s.today,23)))))
  ORDER BY CASE WHEN @schedule='requests' THEN s.requested_day WHEN @schedule<>'all' THEN s.confirmed_day END,
    s.created_at DESC,s.order_id OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY;
END;
GO
