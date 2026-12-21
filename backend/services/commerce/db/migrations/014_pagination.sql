-- Bound collection reads at the database, after tenant and filter predicates.
-- Keep existing procedure permissions, output shapes, and existing page defaults.
ALTER PROCEDURE commerce.GetSavedItems @actor_id uniqueidentifier, @offset int = 0, @limit int = 8
AS
BEGIN
  SET NOCOUNT ON;
  IF @offset IS NULL OR @offset < 0 OR @limit IS NULL OR @limit NOT BETWEEN 1 AND 100
    THROW 51001, 'Invalid pagination.', 1;
  SELECT sku.id AS sku_id, sku.code AS sku, p.name, p.category,
    s.name AS seller, sku.price_khr, sku.active,
    CONVERT(bit, CASE WHEN sku.active = 1 AND EXISTS (
      SELECT 1 FROM commerce.stock_positions sp WHERE sp.sku_id = sku.id AND sp.available > 0
    ) THEN 1 ELSE 0 END) AS in_stock, COUNT(*) OVER () AS total
  FROM commerce.saved_items i
  JOIN commerce.accounts a ON a.id = i.account_id AND a.disabled_at IS NULL
  JOIN commerce.skus sku ON sku.id = i.sku_id
  JOIN commerce.sellers s ON s.id = sku.seller_id
  JOIN commerce.products p ON p.id = sku.product_id
  WHERE i.account_id = @actor_id
  ORDER BY i.saved_at DESC, i.sku_id OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY;
END;
GO

ALTER PROCEDURE commerce.GetCustomerOrders
  @actor_id uniqueidentifier, @offset int = 0, @view varchar(16) = 'All', @limit int = 25
AS
BEGIN
  SET NOCOUNT ON;
  IF @offset IS NULL OR @offset < 0 OR @limit IS NULL OR @limit NOT BETWEEN 1 AND 100 OR @view NOT IN ('All','Active','Delivered','Cancelled','Returns')
    THROW 51001, 'Invalid order filters.', 1;

  SELECT t.order_id, t.reference, t.created_at, t.subtotal_khr, t.delivery_khr, t.total_khr,
    progress.status, COUNT(*) OVER () AS filtered_count,
    (SELECT l.description, l.quantity, l.unit_price_khr, l.reserved, l.dispatched,
            l.delivered, l.cancelled, l.returned
     FROM commerce.order_lines l WHERE l.order_id = t.order_id ORDER BY l.id
     FOR JSON PATH) AS items_json
  FROM commerce.order_totals t JOIN commerce.accounts a ON a.id = t.customer_id
  CROSS APPLY (
    SELECT SUM(CONVERT(bigint, l.quantity) - l.cancelled) AS units,
           SUM(CONVERT(bigint, l.reserved)) AS reserved,
           SUM(CONVERT(bigint, l.dispatched)) AS dispatched,
           SUM(CONVERT(bigint, l.delivered)) AS delivered,
           SUM(CONVERT(bigint, l.returned)) AS returned
    FROM commerce.order_lines l WHERE l.order_id = t.order_id
  ) counts
  CROSS APPLY (SELECT CASE
    WHEN counts.units = 0 THEN 'Cancelled'
    WHEN counts.returned = counts.units THEN 'Returned'
    WHEN counts.delivered = counts.units AND counts.returned > 0 THEN 'Partially returned'
    WHEN counts.delivered = counts.units THEN 'Delivered'
    WHEN counts.delivered > 0 THEN 'Partially delivered'
    WHEN counts.dispatched > 0 THEN 'In transit'
    WHEN counts.reserved > 0 THEN 'Preparing'
    ELSE 'Confirmed' END AS status) progress
  WHERE a.id = @actor_id AND a.disabled_at IS NULL
    AND (@view = 'All' OR @view = progress.status
      OR (@view = 'Active' AND progress.status IN ('Confirmed','Preparing','In transit','Partially delivered'))
      OR (@view = 'Returns' AND counts.returned > 0))
  ORDER BY t.created_at DESC, t.order_id OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY;
END;
GO

ALTER PROCEDURE commerce.ReadAdministration
  @actor_id uniqueidentifier, @seller_id uniqueidentifier,
  @resource varchar(32), @target_id uniqueidentifier = NULL, @offset int = 0, @limit int = 25,
  @search nvarchar(100) = N'', @active_only bit = 0
AS
BEGIN
  SET NOCOUNT ON;
  DECLARE @revision uniqueidentifier;
  EXEC commerce.GetInventoryRevision @actor_id, @seller_id, @revision OUTPUT;
  IF @offset IS NULL OR @offset < 0 OR @limit IS NULL OR @limit NOT BETWEEN 1 AND 100
    THROW 51001, 'Invalid pagination.', 1;

  IF @resource = 'product'
  BEGIN
    SELECT k.id, k.code, p.name, p.category, p.brand, k.specs, k.price_khr,
      k.warranty_months, k.active, k.image_url, k.edit_version
    FROM commerce.skus k JOIN commerce.products p ON p.id = k.product_id
    WHERE k.id = @target_id AND k.seller_id = @seller_id;
    RETURN;
  END;

  IF NOT EXISTS (SELECT 1 FROM commerce.seller_roles
    WHERE seller_id = @seller_id AND account_id = @actor_id AND role_name IN ('manager','inventory'))
    THROW 51003, 'Inventory staff only.', 1;
  IF @resource = 'suppliers'
    SELECT id, name, contact, active, edit_version, COUNT(*) OVER () AS total
      FROM commerce.suppliers WHERE seller_id = @seller_id
        AND (@active_only = 0 OR active = 1)
        AND (@search = N'' OR CHARINDEX(@search, name) > 0)
      ORDER BY name, id OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY;
  ELSE IF @resource = 'purchases'
    SELECT po.reference, po.expected_on, sup.name AS supplier, w.code AS warehouse,
      l.id AS purchase_line_id, l.position_id, k.code AS sku, p.name,
      l.ordered, l.received, l.cancelled, l.outstanding, l.unit_cost_khr,
      COUNT(*) OVER () AS total
    FROM commerce.purchase_orders po
    JOIN commerce.purchase_lines l ON l.purchase_id = po.id
    JOIN commerce.suppliers sup ON sup.id = po.supplier_id
    JOIN commerce.warehouses w ON w.id = po.warehouse_id
    JOIN commerce.stock_positions sp ON sp.id = l.position_id
    JOIN commerce.skus k ON k.id = sp.sku_id
    JOIN commerce.products p ON p.id = k.product_id
    WHERE po.seller_id = @seller_id
    ORDER BY po.created_at DESC, po.id, k.code, l.id
    OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY;
  ELSE IF @resource = 'history'
    SELECT h.*, a.display_name AS actor, COUNT(*) OVER () AS total FROM (
      SELECT m.event_id, m.recorded_at, m.actor_id, m.kind, m.units, m.reason,
        k.code AS sku, w.code AS warehouse, po.reference
      FROM commerce.stock_movements m
      JOIN commerce.stock_positions sp ON sp.id = m.position_id
      JOIN commerce.warehouses w ON w.id = sp.warehouse_id
      JOIN commerce.skus k ON k.id = sp.sku_id
      LEFT JOIN commerce.purchase_lines l ON l.id = m.purchase_line_id
      LEFT JOIN commerce.purchase_orders po ON po.id = l.purchase_id
      WHERE sp.seller_id = @seller_id AND (@target_id IS NULL OR m.position_id = @target_id)
      UNION ALL
      SELECT request_id, recorded_at, actor_id, operation, NULL, description, NULL, NULL, NULL
        FROM commerce.admin_events WHERE seller_id = @seller_id AND @target_id IS NULL
    ) h JOIN commerce.accounts a ON a.id = h.actor_id
    ORDER BY h.recorded_at DESC, h.event_id OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY;
  ELSE THROW 51001, 'Unknown resource.', 1;
END;
GO

ALTER PROCEDURE commerce.GetIncoming
  @actor_id uniqueidentifier, @seller_id uniqueidentifier, @through date = NULL,
  @position_id uniqueidentifier = NULL, @offset int = 0, @limit int = 25
AS
BEGIN
  SET NOCOUNT ON;
  DECLARE @revision uniqueidentifier;
  EXEC commerce.GetInventoryRevision @actor_id, @seller_id, @revision OUTPUT;
  IF @offset IS NULL OR @offset < 0 OR @limit IS NULL OR @limit NOT BETWEEN 1 AND 100
    THROW 51001, 'Invalid pagination.', 1;
  SELECT i.reference, i.warehouse_id, i.purchase_line_id, i.position_id, s.code AS sku,
    i.expected_on, i.ordered, i.received, i.outstanding, COUNT(*) OVER () AS total
  FROM commerce.incoming_stock i
  JOIN commerce.stock_positions p ON p.id = i.position_id
  JOIN commerce.skus s ON s.id = p.sku_id
  WHERE i.seller_id = @seller_id AND (@through IS NULL OR i.expected_on <= @through)
    AND (@position_id IS NULL OR i.position_id = @position_id)
  ORDER BY i.expected_on, i.purchase_line_id OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY;
END;
GO

ALTER PROCEDURE commerce.ReadSellerOrders
  @actor_id uniqueidentifier,@seller_id uniqueidentifier,@order_id uniqueidentifier=NULL,
  @summary bit=0,@stage varchar(16)='All',@search nvarchar(100)=N'',@offset int=0,@limit int=20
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
  ORDER BY s.created_at DESC,s.order_id OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY;
END;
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
      q.transaction_id,q.bank_hash,q.expires_at,q.verified_at,q.provider,q.reviewed
    FROM commerce.orders o JOIN commerce.payments p ON p.order_id=o.id AND p.reference=o.reference
    LEFT JOIN commerce.qr_sessions q ON q.order_id=o.id
    LEFT JOIN commerce.seller_orders f ON f.order_id=o.id AND f.seller_id=@seller_id
    WHERE (@seller_id IS NULL AND o.customer_id=@actor_id) OR f.seller_id IS NOT NULL
  )
  SELECT *,COUNT(*) OVER() AS filtered_count FROM ledger
    WHERE (@state='all' OR status=@state OR (@state='review' AND reviewed=1))
      AND (@search='' OR CHARINDEX(@search,reference)>0 OR CHARINDEX(@search,transaction_id)>0)
    ORDER BY created_at DESC,order_id OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY;
END;
GO
