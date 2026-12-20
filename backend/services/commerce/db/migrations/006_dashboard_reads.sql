-- Aggregate before pagination. A position is one SKU in one warehouse.
CREATE PROCEDURE commerce.GetStockSummary
  @actor_id uniqueidentifier, @seller_id uniqueidentifier
AS
BEGIN
  SET NOCOUNT ON;
  DECLARE @revision uniqueidentifier;
  EXEC commerce.GetInventoryRevision @actor_id, @seller_id, @revision OUTPUT;

  SELECT w.id AS warehouse_id, w.code, w.name,
    COUNT(d.position_id) AS positions,
    COALESCE(SUM(CONVERT(bigint,d.available)),0) AS available,
    COUNT(CASE WHEN d.status = 'Low stock' THEN 1 END) AS low_stock,
    COUNT(CASE WHEN d.status = 'Out of stock' THEN 1 END) AS out_of_stock,
    COALESCE(SUM(d.incoming),0) AS incoming
  FROM commerce.warehouses w LEFT JOIN commerce.inventory_dashboard d
    ON w.seller_id = d.seller_id AND w.id = d.warehouse_id
  WHERE w.seller_id = @seller_id
  GROUP BY w.id, w.code, w.name
  ORDER BY w.name, w.code;
END;
GO
CREATE PROCEDURE commerce.GetSavedItems @actor_id uniqueidentifier
AS
BEGIN
  SET NOCOUNT ON;
  SELECT TOP (8) sku.id AS sku_id, sku.code AS sku, p.name, p.category,
    s.name AS seller, sku.price_khr, sku.active,
    CONVERT(bit, CASE WHEN sku.active = 1 AND EXISTS (
      SELECT 1 FROM commerce.stock_positions sp WHERE sp.sku_id = sku.id AND sp.available > 0
    ) THEN 1 ELSE 0 END) AS in_stock
  FROM commerce.saved_items i
  JOIN commerce.accounts a ON a.id = i.account_id AND a.disabled_at IS NULL
  JOIN commerce.skus sku ON sku.id = i.sku_id
  JOIN commerce.sellers s ON s.id = sku.seller_id
  JOIN commerce.products p ON p.id = sku.product_id
  WHERE i.account_id = @actor_id
  ORDER BY i.saved_at DESC, i.sku_id;
END;
GO
GRANT EXECUTE ON OBJECT::commerce.GetStockSummary TO commerce_runtime;
GRANT EXECUTE ON OBJECT::commerce.GetSavedItems TO commerce_runtime;
GO

-- A delivery is a subset of dispatched units and a return is a subset of deliveries.
-- Filter the customer's full history before paging. Amounts remain the original quote.
ALTER PROCEDURE commerce.GetCustomerOrders
  @actor_id uniqueidentifier, @offset int = 0, @view varchar(16) = 'All'
AS
BEGIN
  SET NOCOUNT ON;
  IF @offset < 0 OR @view NOT IN ('All','Active','Delivered','Cancelled','Returns')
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
  ORDER BY t.created_at DESC, t.order_id OFFSET @offset ROWS FETCH NEXT 25 ROWS ONLY;
END;
GO
