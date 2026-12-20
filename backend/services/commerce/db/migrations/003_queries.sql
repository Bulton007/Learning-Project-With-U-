-- Called on every dashboard request, including Redis hits.
CREATE PROCEDURE commerce.GetInventoryRevision
  @actor_id uniqueidentifier, @seller_id uniqueidentifier,
  @revision uniqueidentifier OUTPUT
AS
BEGIN
  SET NOCOUNT ON;
  SET @revision = NULL;
  SELECT @revision = s.inventory_revision
  FROM commerce.sellers s
  WHERE s.id = @seller_id AND EXISTS (
    SELECT 1 FROM commerce.seller_roles r JOIN commerce.accounts a ON r.account_id = a.id
    WHERE r.seller_id = s.id AND a.id = @actor_id AND a.disabled_at IS NULL
      AND r.role_name IN ('inventory','manager','fulfillment')
  );
  IF @revision IS NULL THROW 51003, 'Inventory access denied.', 1;
END;
GO
CREATE PROCEDURE commerce.GetInventory
  @actor_id uniqueidentifier, @seller_id uniqueidentifier,
  @warehouse_id uniqueidentifier = NULL, @status varchar(20) = 'All',
  @search nvarchar(100) = N'', @offset int = 0, @limit int = 50
AS
BEGIN
  SET NOCOUNT ON;
  DECLARE @revision uniqueidentifier;
  EXEC commerce.GetInventoryRevision @actor_id, @seller_id, @revision OUTPUT;
  IF @offset < 0 OR @limit NOT BETWEEN 1 AND 100 OR @status NOT IN
    ('All','In stock','Low stock','Out of stock','Incoming','On hold','Reserved')
    THROW 51001, 'Invalid inventory filters.', 1;

  SELECT position_id, warehouse_id, sku_id, sku, name, category, active, price_khr,
    on_hand, reserved, held, available, reorder_point, incoming, next_arrival, status
  FROM commerce.inventory_dashboard
  WHERE seller_id = @seller_id AND (@warehouse_id IS NULL OR warehouse_id = @warehouse_id)
    AND (@status = 'All' OR status = @status OR (@status = 'Incoming' AND incoming > 0)
      OR (@status = 'On hold' AND held > 0) OR (@status = 'Reserved' AND reserved > 0))
    AND (@search = N'' OR CHARINDEX(UPPER(@search),sku) > 0 OR CHARINDEX(@search,name) > 0)
  ORDER BY sku, position_id OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY;
END;
GO
CREATE PROCEDURE commerce.GetIncoming
  @actor_id uniqueidentifier, @seller_id uniqueidentifier, @through date = NULL
AS
BEGIN
  SET NOCOUNT ON;
  DECLARE @revision uniqueidentifier;
  EXEC commerce.GetInventoryRevision @actor_id, @seller_id, @revision OUTPUT;
  SELECT i.reference, i.warehouse_id, i.purchase_line_id, i.position_id, s.code AS sku,
    i.expected_on, i.ordered, i.received, i.outstanding
  FROM commerce.incoming_stock i
  JOIN commerce.stock_positions p ON p.id = i.position_id
  JOIN commerce.skus s ON s.id = p.sku_id
  WHERE i.seller_id = @seller_id AND (@through IS NULL OR i.expected_on <= @through)
  ORDER BY i.expected_on, i.purchase_line_id;
END;
GO
CREATE PROCEDURE commerce.GetCustomerOrders @actor_id uniqueidentifier, @offset int = 0
AS
BEGIN
  SET NOCOUNT ON;
  IF @offset < 0 THROW 51001, 'Invalid offset.', 1;
  SELECT t.order_id, t.reference, t.created_at, t.subtotal_khr, t.delivery_khr, t.total_khr,
    (SELECT l.description, l.quantity, l.unit_price_khr, l.reserved, l.dispatched,
            l.delivered, l.cancelled, l.returned
     FROM commerce.order_lines l WHERE l.order_id = t.order_id ORDER BY l.id
     FOR JSON PATH) AS items_json
  FROM commerce.order_totals t JOIN commerce.accounts a ON a.id = t.customer_id
  WHERE a.id = @actor_id AND a.disabled_at IS NULL
  ORDER BY t.created_at DESC, t.order_id OFFSET @offset ROWS FETCH NEXT 25 ROWS ONLY;
END;
GO
-- This role is for the trusted commerce service. Never grant it to browser clients.
CREATE ROLE commerce_runtime;
GRANT EXECUTE ON OBJECT::commerce.GetInventoryRevision TO commerce_runtime;
GRANT EXECUTE ON OBJECT::commerce.GetInventory TO commerce_runtime;
GRANT EXECUTE ON OBJECT::commerce.GetIncoming TO commerce_runtime;
GRANT EXECUTE ON OBJECT::commerce.GetCustomerOrders TO commerce_runtime;
GRANT EXECUTE ON OBJECT::commerce.PostStockMovements TO commerce_runtime;
GRANT EXECUTE ON TYPE::commerce.MovementBatch TO commerce_runtime;
GRANT REFERENCES ON TYPE::commerce.MovementBatch TO commerce_runtime;
GO
