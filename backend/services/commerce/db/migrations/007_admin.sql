ALTER TABLE commerce.skus ADD image_url nvarchar(1024) NULL,
  edit_version uniqueidentifier NOT NULL DEFAULT NEWID();
ALTER TABLE commerce.suppliers ADD contact nvarchar(200) NULL,
  active bit NOT NULL DEFAULT 1, edit_version uniqueidentifier NOT NULL DEFAULT NEWID();

-- One record per committed catalog or supply command. Stock events already
-- have their own immutable journal and request IDs in stock_movements.
CREATE TABLE commerce.admin_events (
  request_id uniqueidentifier PRIMARY KEY,
  seller_id uniqueidentifier NOT NULL REFERENCES commerce.sellers(id),
  actor_id uniqueidentifier NOT NULL REFERENCES commerce.accounts(id),
  operation varchar(32) NOT NULL,
  target_id uniqueidentifier NOT NULL,
  fingerprint binary(32) NOT NULL,
  description nvarchar(500) NOT NULL,
  recorded_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME()
);
CREATE INDEX seller_events ON commerce.admin_events(seller_id, recorded_at DESC);
GO
CREATE TRIGGER commerce.immutable_admin_events ON commerce.admin_events INSTEAD OF UPDATE, DELETE AS
BEGIN
  THROW 51000, 'Admin history is append-only.', 1;
END;
GO
ALTER PROCEDURE commerce.GetInventorySellers @account_id uniqueidentifier
AS
BEGIN
  SET NOCOUNT ON;
  SELECT s.id, s.name,
    MAX(CASE WHEN r.role_name = 'manager' THEN 1 ELSE 0 END) AS can_manage,
    MAX(CASE WHEN r.role_name IN ('manager','inventory') THEN 1 ELSE 0 END) AS can_stock
  FROM commerce.sellers s JOIN commerce.seller_roles r ON r.seller_id = s.id
  JOIN commerce.accounts a ON a.id = r.account_id
  WHERE a.id = @account_id AND a.disabled_at IS NULL AND r.role_name IN ('manager','inventory','fulfillment')
  GROUP BY s.id,s.name ORDER BY s.name,s.id;
END;
GO
CREATE PROCEDURE commerce.ReadAdministration
  @actor_id uniqueidentifier, @seller_id uniqueidentifier,
  @resource varchar(32), @target_id uniqueidentifier = NULL, @offset int = 0
AS
BEGIN
  SET NOCOUNT ON;
  DECLARE @revision uniqueidentifier;
  EXEC commerce.GetInventoryRevision @actor_id, @seller_id, @revision OUTPUT;
  IF @offset < 0 THROW 51001, 'Invalid offset.', 1;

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
    SELECT id, name, contact, active, edit_version FROM commerce.suppliers
      WHERE seller_id = @seller_id ORDER BY name, id;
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
    ORDER BY po.created_at DESC, po.id, k.code
    OFFSET @offset ROWS FETCH NEXT 25 ROWS ONLY;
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
    ORDER BY h.recorded_at DESC, h.event_id OFFSET @offset ROWS FETCH NEXT 25 ROWS ONLY;
  ELSE THROW 51001, 'Unknown resource.', 1;
END;
GO

-- @operation is chosen by the controller. The authenticated actor and route
-- scope are independent of the validated JSON body. Recheck access on retries.
CREATE PROCEDURE commerce.ApplyAdministration
  @actor_id uniqueidentifier, @seller_id uniqueidentifier, @request_id uniqueidentifier,
  @operation varchar(32), @target_id uniqueidentifier, @payload nvarchar(max)
AS
BEGIN
  SET NOCOUNT, XACT_ABORT ON;
  IF ISJSON(@payload, OBJECT) <> 1 THROW 51001, 'Invalid document.', 1;
  BEGIN TRANSACTION;
  IF NOT EXISTS (
    SELECT 1 FROM commerce.seller_roles r WITH (HOLDLOCK)
    JOIN commerce.accounts a WITH (HOLDLOCK) ON a.id = r.account_id
    WHERE r.seller_id = @seller_id AND r.account_id = @actor_id AND a.disabled_at IS NULL
    AND (r.role_name = 'manager' OR (r.role_name = 'inventory'
      AND @operation IN ('supplier_create','supplier_update','purchase','movement')))
  ) THROW 51003, 'Action denied.', 1;

  DECLARE @warehouse uniqueidentifier = JSON_VALUE(@payload,'$.warehouseId'),
    @name nvarchar(128) = TRIM(JSON_VALUE(@payload,'$.name')),
    @code nvarchar(128) = JSON_VALUE(@payload,'$.code'),
    @active bit = JSON_VALUE(@payload,'$.active'),
    @version uniqueidentifier = JSON_VALUE(@payload,'$.version'),
    @reorder int = JSON_VALUE(@payload,'$.reorderPoint'),
    @description nvarchar(500), @id uniqueidentifier = COALESCE(@target_id,NEWID());

  IF @operation = 'movement'
  BEGIN
    DECLARE @kind varchar(24) = JSON_VALUE(@payload,'$.kind'),
      @position uniqueidentifier = JSON_VALUE(@payload,'$.positionId'),
      @line uniqueidentifier = JSON_VALUE(@payload,'$.purchaseLineId');
    DECLARE @events commerce.MovementBatch;
    IF @kind IS NULL OR @kind NOT IN ('adjust_in','adjust_out','hold','clear_hold','receive','cancel_incoming')
      THROW 51001, 'Unsupported operation.', 1;
    IF NOT EXISTS (SELECT 1 FROM commerce.stock_positions WITH (UPDLOCK,HOLDLOCK)
      WHERE id = @position AND seller_id = @seller_id)
      THROW 51003, 'Position outside this seller.', 1;
    IF (@kind IN ('receive','cancel_incoming') AND @line IS NULL)
      OR (@kind NOT IN ('receive','cancel_incoming') AND @line IS NOT NULL)
      THROW 51001, 'Invalid purchase reference.', 1;
    INSERT @events(event_id,position_id,units,purchase_line_id,reason)
      VALUES (@request_id,@position,JSON_VALUE(@payload,'$.units'),@line,TRIM(JSON_VALUE(@payload,'$.reason')));
    EXEC commerce.PostStockMovements @actor_id,@kind,@events;
    COMMIT;
    RETURN;
  END;

  DECLARE @fingerprint binary(32) = HASHBYTES('SHA2_256',
    CONCAT(@operation, N'/', CONVERT(nvarchar(36),@target_id), N'/', @payload));
  IF EXISTS (SELECT 1 FROM commerce.admin_events WITH (UPDLOCK,HOLDLOCK) WHERE request_id = @request_id)
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM commerce.admin_events WHERE request_id = @request_id
      AND actor_id = @actor_id AND seller_id = @seller_id AND fingerprint = @fingerprint)
      THROW 51004, 'Request ID already used.', 1;
    SELECT @id = target_id FROM commerce.admin_events WHERE request_id = @request_id;
    COMMIT;
    SELECT 0 AS applied, @id AS id;
    RETURN;
  END;

  IF @operation = 'warehouse'
  BEGIN
    INSERT commerce.warehouses(id,seller_id,code,name) VALUES(@id,@seller_id,@code,@name);
    SET @description = CONCAT(@code,N' · ',@name);
  END
  ELSE IF @operation IN ('supplier_create','supplier_update')
  BEGIN
    DECLARE @contact nvarchar(200) = NULLIF(TRIM(JSON_VALUE(@payload,'$.contact')),N'');
    IF @operation = 'supplier_create'
      INSERT commerce.suppliers(id,seller_id,name,contact,active) VALUES(@id,@seller_id,@name,@contact,@active);
    ELSE
    BEGIN
      UPDATE commerce.suppliers SET name=@name,contact=@contact,active=@active,edit_version=NEWID()
        WHERE id=@id AND seller_id=@seller_id AND edit_version=@version;
      IF @@ROWCOUNT = 0 THROW 51004, 'Supplier changed.', 1;
    END;
    SET @description = CONCAT(@name,CASE WHEN @active=1 THEN N' · Active' ELSE N' · Inactive' END);
  END
  ELSE IF @operation IN ('product_create','product_update')
  BEGIN
    DECLARE @model uniqueidentifier, @brand nvarchar(128) = NULLIF(TRIM(JSON_VALUE(@payload,'$.brand')),N''),
      @category nvarchar(128) = JSON_VALUE(@payload,'$.category'),
      @price bigint = JSON_VALUE(@payload,'$.priceKhr'), @warranty int = JSON_VALUE(@payload,'$.warrantyMonths'),
      @specs nvarchar(max) = JSON_QUERY(@payload,'$.specs'), @image nvarchar(1024) = NULLIF(JSON_VALUE(@payload,'$.imageUrl'),N'');
    IF @operation = 'product_update'
    BEGIN
      SELECT @model=product_id,@code=code FROM commerce.skus WITH (UPDLOCK,HOLDLOCK)
        WHERE id=@id AND seller_id=@seller_id AND edit_version=@version;
      IF @model IS NULL THROW 51004, 'Product changed.', 1;
      -- A shared model may belong to another listing. Copy it before editing.
      IF EXISTS (SELECT 1 FROM commerce.skus WITH (HOLDLOCK) WHERE product_id=@model AND id<>@id)
        SET @model = NULL;
    END;
    IF @model IS NULL
    BEGIN
      SET @model=NEWID();
      INSERT commerce.products(id,name,brand,category) VALUES(@model,@name,@brand,@category);
    END
    ELSE UPDATE commerce.products SET name=@name,brand=@brand,category=@category WHERE id=@model;

    IF @operation = 'product_create'
    BEGIN
      INSERT commerce.skus(id,seller_id,product_id,code,price_khr,warranty_months,specs,active,image_url)
        VALUES(@id,@seller_id,@model,@code,@price,@warranty,@specs,@active,@image);
      INSERT commerce.stock_positions(seller_id,warehouse_id,sku_id,reorder_point)
        VALUES(@seller_id,@warehouse,@id,@reorder);
    END
    ELSE UPDATE commerce.skus SET product_id=@model,price_khr=@price,warranty_months=@warranty,
      specs=@specs,active=@active,image_url=@image,edit_version=NEWID() WHERE id=@id AND seller_id=@seller_id;
    SET @description=CONCAT(@code,N' · ',@name,N' · ',@price,N' KHR',CASE WHEN @active=1 THEN N' · Active' ELSE N' · Inactive' END);
  END
  ELSE IF @operation='position'
  BEGIN
    INSERT commerce.stock_positions(seller_id,warehouse_id,sku_id,reorder_point)
      VALUES(@seller_id,@warehouse,@id,@reorder);
    SELECT @description=CONCAT(k.code,N' · ',w.code,N' · Reorder at ',@reorder)
      FROM commerce.skus k CROSS JOIN commerce.warehouses w WHERE k.id=@id AND w.id=@warehouse;
  END
  ELSE IF @operation='purchase'
  BEGIN
    DECLARE @supplier uniqueidentifier=JSON_VALUE(@payload,'$.supplierId'),
      @reference nvarchar(128)=TRIM(JSON_VALUE(@payload,'$.reference')),
      @expected date=JSON_VALUE(@payload,'$.expectedOn');
    IF NOT EXISTS (SELECT 1 FROM commerce.suppliers WITH (HOLDLOCK)
      WHERE id=@supplier AND seller_id=@seller_id AND active=1)
      THROW 51004, 'Unavailable supplier.', 1;
    INSERT commerce.purchase_orders(id,seller_id,warehouse_id,supplier_id,reference,expected_on)
      VALUES(@id,@seller_id,@warehouse,@supplier,@reference,@expected);

    DECLARE @lines TABLE(position_id uniqueidentifier PRIMARY KEY, units int, cost bigint);
    INSERT @lines SELECT positionId,units,unitCostKhr FROM OPENJSON(@payload,'$.lines')
      WITH (positionId uniqueidentifier, units int, unitCostKhr bigint);
    IF (SELECT COUNT(*) FROM @lines) NOT BETWEEN 1 AND 25 THROW 51001, 'Invalid purchase size.', 1;
    IF EXISTS (SELECT 1 FROM @lines l WHERE NOT EXISTS (
      SELECT 1 FROM commerce.stock_positions sp JOIN commerce.skus k WITH (HOLDLOCK) ON k.id=sp.sku_id
      WHERE sp.id=l.position_id AND sp.seller_id=@seller_id AND sp.warehouse_id=@warehouse AND k.active=1
    )) THROW 51004, 'Inactive or mismatched item.', 1;
    INSERT commerce.purchase_lines(warehouse_id,purchase_id,position_id,ordered,unit_cost_khr)
      SELECT @warehouse,@id,position_id,units,cost FROM @lines;
    SET @description=CONCAT(@reference,N' · Due ',CONVERT(nvarchar(10),@expected,23));
  END
  ELSE THROW 51001, 'Unknown command.', 1;

  INSERT commerce.admin_events(request_id,seller_id,actor_id,operation,target_id,fingerprint,description)
    VALUES(@request_id,@seller_id,@actor_id,@operation,@id,@fingerprint,@description);
  COMMIT;
  SELECT 1 AS applied, @id AS id;
END;
GO
GRANT EXECUTE ON OBJECT::commerce.ReadAdministration TO commerce_runtime;
GRANT EXECUTE ON OBJECT::commerce.ApplyAdministration TO commerce_runtime;
