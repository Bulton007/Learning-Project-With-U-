-- Each claim covers one order line at its original price. The delivery fee
-- is outside item refunds. Bank and cash payouts happen outside this ledger.
CREATE TABLE commerce.item_returns (
  id uniqueidentifier PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
  order_id uniqueidentifier NOT NULL REFERENCES commerce.orders(id),
  seller_id uniqueidentifier NOT NULL REFERENCES commerce.sellers(id),
  position_id uniqueidentifier NOT NULL,
  line_id uniqueidentifier NOT NULL,
  sequence_no int NOT NULL,
  quantity int NOT NULL CHECK (quantity>0),
  amount_khr bigint NOT NULL CHECK (amount_khr>0),
  reason nvarchar(200) NOT NULL,
  state varchar(12) NOT NULL CHECK (state IN ('requested','received','inspected','refunded','declined')),
  created_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  decision nvarchar(200) NULL,
  inspection varchar(12) NULL CHECK (inspection IN ('restock','quarantine')),
  receipt nvarchar(100) NULL,
  FOREIGN KEY(position_id,line_id) REFERENCES commerce.order_lines(position_id,id),
  UNIQUE(line_id,sequence_no)
);
CREATE INDEX returns_queue ON commerce.item_returns(seller_id,state,created_at);
CREATE INDEX returns_by_order ON commerce.item_returns(order_id,seller_id);
CREATE INDEX returns_by_position ON commerce.item_returns(position_id,state);
CREATE UNIQUE INDEX return_receipt ON commerce.item_returns(seller_id,receipt) WHERE receipt IS NOT NULL;
CREATE TABLE commerce.return_activity (
  return_id uniqueidentifier NOT NULL REFERENCES commerce.item_returns(id),
  actor_id uniqueidentifier NOT NULL REFERENCES commerce.accounts(id),
  action_name varchar(12) NOT NULL,
  note nvarchar(200) NOT NULL,
  recorded_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  PRIMARY KEY(return_id,action_name)
);
GO
-- A generic stock correction cannot release units reserved for inspection.
CREATE TRIGGER commerce.guard_inspection ON commerce.stock_positions AFTER UPDATE AS
BEGIN
  SET NOCOUNT ON;
  IF UPDATE(held) AND EXISTS (
    SELECT 1 FROM inserted i JOIN deleted d ON d.id=i.id
    WHERE i.held<d.held AND i.held<(SELECT SUM(CONVERT(bigint,r.quantity))
      FROM commerce.item_returns r WHERE r.position_id=i.id AND r.state='received'))
    THROW 51004,'Inspect the returned units first.',1;
END;
GO
-- The existing whole-shipment path shares the same payment lock. Do not let
-- a pending claim and a whole-shipment receipt settle the same goods twice.
CREATE TRIGGER commerce.guard_full_return ON commerce.seller_order_events AFTER INSERT AS
BEGIN
  SET NOCOUNT ON;
  IF EXISTS (SELECT 1 FROM inserted e JOIN commerce.item_returns r
      ON r.order_id=e.order_id AND r.seller_id=e.seller_id
      WHERE e.action_name IN ('return','refund') AND r.state<>'declined')
    THROW 51004,'An item return exists for this shipment.',1;
END;
GO
CREATE PROCEDURE commerce.ReturnLines @actor_id uniqueidentifier,@order_id uniqueidentifier
AS
BEGIN
  SET NOCOUNT ON;
  IF NOT EXISTS (SELECT 1 FROM commerce.orders o JOIN commerce.accounts a ON a.id=o.customer_id
    WHERE o.id=@order_id AND o.customer_id=@actor_id AND a.disabled_at IS NULL)
    THROW 51003,'Order unavailable.',1;
  SELECT l.id AS line_id,l.description,s.name AS seller,k.code AS sku,
    CONVERT(varchar(20),l.unit_price_khr) AS unit_price_khr,
    CASE WHEN f.stage IN ('Collected','Delivered (QR)') AND l.unit_price_khr>0
      THEN l.delivered-l.returned-COALESCE(t.pending,0) ELSE 0 END AS eligible,
    t.revision,
    (SELECT r.id AS return_id,r.quantity,r.state,r.reason,r.decision,r.created_at,
       CONVERT(varchar(20),r.amount_khr) AS amount_khr
       FROM commerce.item_returns r WHERE r.line_id=l.id ORDER BY r.sequence_no DESC FOR JSON PATH) AS claims_json
  FROM commerce.order_lines l JOIN commerce.stock_positions p ON p.id=l.position_id
  JOIN commerce.sellers s ON s.id=p.seller_id JOIN commerce.skus k ON k.id=p.sku_id
  JOIN commerce.seller_orders f ON f.order_id=l.order_id AND f.seller_id=p.seller_id
  CROSS APPLY (SELECT COUNT(*) AS revision,SUM(CASE WHEN state='requested' THEN quantity ELSE 0 END) AS pending
    FROM commerce.item_returns WHERE line_id=l.id) t
  WHERE l.order_id=@order_id AND (t.revision>0 OR
    (f.stage IN ('Collected','Delivered (QR)') AND l.unit_price_khr>0 AND l.delivered>l.returned))
  ORDER BY s.name,l.description,l.id;
END;
GO
CREATE PROCEDURE commerce.ReturnQueue @actor_id uniqueidentifier,@seller_id uniqueidentifier,
  @state varchar(12),@offset int,@search nvarchar(100)
AS
BEGIN
  SET NOCOUNT ON;
  IF NOT EXISTS (SELECT 1 FROM commerce.seller_roles r JOIN commerce.accounts a ON a.id=r.account_id
    WHERE r.seller_id=@seller_id AND r.account_id=@actor_id AND a.disabled_at IS NULL
      AND r.role_name IN ('manager','fulfillment')) THROW 51003,'Order access denied.',1;
  SELECT r.id AS return_id,r.order_id,r.state,o.reference,r.quantity,r.reason,r.decision,
    CASE WHEN EXISTS (SELECT 1 FROM commerce.seller_roles sr WHERE sr.account_id=@actor_id
      AND sr.seller_id=@seller_id AND sr.role_name='manager') THEN r.receipt END AS receipt,
    r.inspection,r.created_at,l.description,k.code AS sku,w.name AS warehouse,p.method,q.provider,
    CONVERT(varchar(20),r.amount_khr) AS amount_khr,COUNT(*) OVER() AS filtered_count
  FROM commerce.item_returns r JOIN commerce.orders o ON o.id=r.order_id
  JOIN commerce.payments p ON p.order_id=o.id AND p.reference=o.reference
  LEFT JOIN commerce.qr_sessions q ON q.order_id=o.id
  JOIN commerce.order_lines l ON l.id=r.line_id JOIN commerce.stock_positions sp ON sp.id=r.position_id
  JOIN commerce.warehouses w ON w.id=sp.warehouse_id JOIN commerce.skus k ON k.id=sp.sku_id
  WHERE r.seller_id=@seller_id AND (@state='all' OR r.state=@state OR
    (@state='open' AND r.state IN ('requested','received','inspected')))
    AND (@search='' OR CHARINDEX(@search,o.reference)>0 OR CHARINDEX(@search,k.code)>0)
  ORDER BY r.created_at DESC,r.id OFFSET @offset ROWS FETCH NEXT 20 ROWS ONLY;
END;
GO
CREATE PROCEDURE commerce.RequestReturn @actor_id uniqueidentifier,@order_id uniqueidentifier,
  @line_id uniqueidentifier,@quantity int,@revision int,@reason nvarchar(200)
AS
BEGIN
  SET NOCOUNT,XACT_ABORT ON;
  IF @quantity IS NULL OR @quantity<1 OR @revision IS NULL OR @revision<0 OR NULLIF(TRIM(@reason),'') IS NULL
    THROW 51001,'Invalid request.',1;
  BEGIN TRANSACTION;
  DECLARE @payment uniqueidentifier,@seller uniqueidentifier,@position uniqueidentifier,
    @eligible int,@price bigint,@stage varchar(16),@pending int,@current int;
  SELECT @payment=p.id FROM commerce.payments p WITH (UPDLOCK,HOLDLOCK)
    JOIN commerce.orders o ON o.id=p.order_id AND p.reference=o.reference
    JOIN commerce.accounts a ON a.id=o.customer_id
    WHERE o.id=@order_id AND o.customer_id=@actor_id AND a.disabled_at IS NULL;
  IF @payment IS NULL THROW 51003,'Order unavailable.',1;
  SELECT @position=l.position_id,@seller=sp.seller_id,@eligible=l.delivered-l.returned,
    @price=l.unit_price_khr,@stage=f.stage FROM commerce.order_lines l
    JOIN commerce.stock_positions sp ON sp.id=l.position_id
    JOIN commerce.seller_orders f ON f.order_id=l.order_id AND f.seller_id=sp.seller_id
    WHERE l.order_id=@order_id AND l.id=@line_id;
  IF @position IS NULL THROW 51003,'Line unavailable.',1;
  SELECT @current=COUNT(*),@pending=COALESCE(SUM(CASE WHEN state='requested' THEN quantity ELSE 0 END),0)
    FROM commerce.item_returns WHERE line_id=@line_id;
  IF @revision<>@current OR @stage NOT IN ('Collected','Delivered (QR)') OR @price<=0 OR @quantity>@eligible-@pending
    THROW 51004,'Return eligibility changed.',1;
  INSERT commerce.item_returns(order_id,seller_id,position_id,line_id,sequence_no,quantity,amount_khr,reason,state)
    VALUES(@order_id,@seller,@position,@line_id,@current+1,@quantity,@price*@quantity,TRIM(@reason),'requested');
  COMMIT;
  SELECT 1 AS applied;
END;
GO
CREATE PROCEDURE commerce.ProcessReturn @actor_id uniqueidentifier,@seller_id uniqueidentifier,
  @order_id uniqueidentifier,@return_id uniqueidentifier,@action varchar(12),@note nvarchar(200),@amount bigint=NULL
AS
BEGIN
  SET NOCOUNT,XACT_ABORT ON;
  IF @action IS NULL OR @action NOT IN ('receive','restock','quarantine','refund','decline') OR NULLIF(TRIM(@note),'') IS NULL
    OR (@action='refund' AND LEN(@note)>100) THROW 51001,'Invalid return action.',1;
  BEGIN TRANSACTION;
  IF NOT EXISTS (SELECT 1 FROM commerce.seller_roles r WITH (HOLDLOCK)
    JOIN commerce.accounts a ON a.id=r.account_id WHERE a.id=@actor_id AND a.disabled_at IS NULL
      AND r.seller_id=@seller_id AND (r.role_name='manager' OR (r.role_name='fulfillment' AND @action='receive')))
    THROW 51003,'Action denied.',1;
  DECLARE @payment uniqueidentifier,@state varchar(12),@units int,@position uniqueidentifier,
    @line uniqueidentifier,@expected bigint,@kind varchar(20);
  SELECT @payment=p.id FROM commerce.payments p WITH (UPDLOCK,HOLDLOCK)
    JOIN commerce.orders o ON o.id=p.order_id AND p.reference=o.reference WHERE o.id=@order_id;
  SELECT @state=state,@units=quantity,@position=position_id,@line=line_id,@expected=amount_khr
    FROM commerce.item_returns WITH (UPDLOCK,HOLDLOCK)
    WHERE id=@return_id AND order_id=@order_id AND seller_id=@seller_id;
  IF @payment IS NULL OR @state IS NULL THROW 51003,'Return unavailable.',1;
  IF NOT ((@state='requested' AND @action IN ('receive','decline')) OR
    (@state='received' AND @action IN ('restock','quarantine')) OR
    (@state='inspected' AND @action='refund' AND @amount IS NOT NULL AND @amount=@expected))
    THROW 51004,'State or amount changed.',1;
  UPDATE commerce.item_returns SET
    state=CASE @action WHEN 'receive' THEN 'received' WHEN 'decline' THEN 'declined'
      WHEN 'refund' THEN 'refunded' ELSE 'inspected' END,
    decision=CASE WHEN @action='decline' THEN TRIM(@note) ELSE decision END,
    inspection=CASE WHEN @action IN ('restock','quarantine') THEN @action ELSE inspection END,
    receipt=CASE WHEN @action='refund' THEN TRIM(@note) ELSE receipt END
    WHERE id=@return_id;
  IF @action IN ('receive','restock')
  BEGIN
    DECLARE @events commerce.MovementBatch;
    DECLARE @movement varchar(24)=CASE @action WHEN 'receive' THEN 'return' ELSE 'clear_hold' END;
    INSERT @events(event_id,position_id,units,order_line_id,reason)
      VALUES(NEWID(),@position,@units,CASE WHEN @action='receive' THEN @line END,CONCAT(N'Item return ',@return_id));
    EXEC commerce.PostStockMovements @actor_id,@movement,@events;
  END;
  INSERT commerce.return_activity(return_id,actor_id,action_name,note) VALUES(@return_id,@actor_id,@action,TRIM(@note));
  SET @kind=CASE @action WHEN 'receive' THEN 'item_received' WHEN 'decline' THEN 'item_declined'
    WHEN 'refund' THEN 'item_refunded' ELSE 'item_inspected' END;
  INSERT commerce.order_notices(order_id,kind,seller_id) VALUES(@order_id,@kind,@seller_id);
  COMMIT;
  SELECT 1 AS applied;
END;
GO
GRANT EXECUTE ON OBJECT::commerce.ReturnLines TO bytebay_orders,commerce_runtime;
GRANT EXECUTE ON OBJECT::commerce.ReturnQueue TO bytebay_orders,commerce_runtime;
GRANT EXECUTE ON OBJECT::commerce.RequestReturn TO bytebay_orders,commerce_runtime;
GRANT EXECUTE ON OBJECT::commerce.ProcessReturn TO bytebay_orders,commerce_runtime;
GO

CREATE VIEW commerce.order_refunds AS
SELECT order_id,seller_id,SUM(amount_khr) AS amount_khr
FROM (
  SELECT order_id,seller_id,amount_khr FROM commerce.item_returns WHERE state='refunded'
  UNION ALL
  SELECT order_id,seller_id,amount_khr FROM commerce.seller_order_events WHERE action_name='refund'
) ledger GROUP BY order_id,seller_id;
GO
ALTER PROCEDURE commerce.PaymentHistory
  @actor_id uniqueidentifier, @seller_id uniqueidentifier=NULL, @offset int=0,
  @state varchar(16)='all', @search nvarchar(100)=N'', @limit int=20
AS
BEGIN
  SET NOCOUNT ON;
  IF NOT EXISTS (SELECT 1 FROM commerce.accounts a WHERE a.id=@actor_id AND a.disabled_at IS NULL)
    OR (@seller_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM commerce.seller_roles
      WHERE account_id=@actor_id AND seller_id=@seller_id AND role_name='manager'))
    THROW 51003, 'Payment access denied.', 1;
  IF @offset IS NULL OR @offset < 0 OR @limit IS NULL OR @limit NOT BETWEEN 1 AND 100
    THROW 51001, 'Invalid pagination.', 1;

  ;WITH ledger AS (
    SELECT o.id AS order_id,o.reference,p.created_at,p.method,
      CASE WHEN @seller_id IS NOT NULL AND f.refunded IS NOT NULL THEN 'refunded'
           WHEN @seller_id IS NOT NULL AND f.collected IS NOT NULL THEN 'paid'
           ELSE p.status END AS status,
      CONVERT(varchar(20),COALESCE(f.total,p.amount_khr)) AS amount_khr,
      CONVERT(varchar(20),adj.refunded) AS refunded_khr,
      CONVERT(varchar(20),COALESCE(f.total,p.amount_khr)-adj.refunded) AS net_khr,
      q.transaction_id,q.bank_hash,q.expires_at,q.verified_at,q.provider,q.reviewed
    FROM commerce.orders o JOIN commerce.payments p ON p.order_id=o.id AND p.reference=o.reference
    LEFT JOIN commerce.qr_sessions q ON q.order_id=o.id
    LEFT JOIN commerce.seller_orders f ON f.order_id=o.id AND f.seller_id=@seller_id
    OUTER APPLY (SELECT COALESCE(SUM(x.amount_khr),0) AS refunded FROM commerce.order_refunds x
      WHERE x.order_id=o.id AND (@seller_id IS NULL OR x.seller_id=@seller_id)) adj
    WHERE (@seller_id IS NULL AND o.customer_id=@actor_id) OR f.seller_id IS NOT NULL
  )
  SELECT *,COUNT(*) OVER() AS filtered_count FROM ledger
    WHERE (@state='all' OR status=@state OR (@state='review' AND reviewed=1))
      AND (@search='' OR CHARINDEX(@search,reference)>0 OR CHARINDEX(@search,transaction_id)>0)
    ORDER BY created_at DESC,order_id OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY;
END;
GO
ALTER PROCEDURE commerce.CustomerInsights @actor_id uniqueidentifier,@days int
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
      SUM(CASE WHEN p.status='paid' THEN CONVERT(decimal(38,0),p.amount_khr-adj.refunded) ELSE 0 END) AS paid_khr,
      COUNT(CASE WHEN p.status='paid' THEN 1 END) AS paid,
      COUNT(CASE WHEN p.status='pending' THEN 1 END) AS pending,
      COUNT(CASE WHEN p.status IN ('voided','failed','refunded') THEN 1 END) AS closed
    FROM commerce.orders o JOIN commerce.payments p ON p.order_id=o.id AND p.reference=o.reference
    LEFT JOIN commerce.qr_sessions q ON q.order_id=o.id
    OUTER APPLY (SELECT COALESCE(SUM(x.amount_khr),0) AS refunded FROM commerce.order_refunds x
      WHERE x.order_id=o.id) adj
    WHERE o.customer_id=@actor_id AND o.created_at>=DATEADD(hour,-7,CONVERT(datetime2,@start))
      AND (q.provider IS NULL OR q.provider<>'sit')
    GROUP BY CONVERT(date,DATEADD(hour,7,o.created_at))
  )
  SELECT CONVERT(char(10),c.dt,23) AS day_key,CONVERT(varchar(40),COALESCE(d.paid_khr,0)) AS paid_khr,
    COALESCE(d.paid,0) AS paid,COALESCE(d.pending,0) AS pending,COALESCE(d.closed,0) AS closed
    FROM calendar c LEFT JOIN daily d ON d.dt=c.dt ORDER BY c.dt;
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
      CONVERT(varchar(40),COALESCE(SUM(CONVERT(decimal(38,0),adj.amount_khr)),0)) AS refunded_khr,
      CONVERT(varchar(40),COALESCE(SUM(CASE WHEN stage='Delivered' THEN CONVERT(decimal(38,0),total) ELSE 0 END),0)) AS due_khr
    FROM commerce.seller_orders so LEFT JOIN commerce.order_refunds adj
      ON so.order_id=adj.order_id AND so.seller_id=adj.seller_id AND so.method='cash_on_delivery'
    WHERE so.seller_id=@seller_id;
    RETURN;
  END;
  IF @order_id IS NOT NULL
  BEGIN
    SELECT s.schedule_version,s.first_day,s.last_day,s.requested_day,s.requested_slot,s.confirmed_day,s.confirmed_slot,
      s.order_id,s.reference,s.created_at,s.method,s.payment_status,s.stage,s.units,s.tracking,s.fee AS fee_khr,
      s.merchandise AS merchandise_khr,s.total AS total_khr,
      CONVERT(bit,CASE WHEN EXISTS (SELECT 1 FROM commerce.item_returns r WHERE r.order_id=s.order_id
        AND r.seller_id=s.seller_id AND r.state<>'declined') THEN 1 ELSE 0 END) AS item_returns,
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
