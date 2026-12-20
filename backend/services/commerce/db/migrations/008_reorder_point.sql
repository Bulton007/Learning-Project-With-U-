-- A reorder point belongs to one SKU at one warehouse. Changing it does
-- not move stock. The positions trigger refreshes the seller cache revision.
CREATE PROCEDURE commerce.SetReorderPoint
  @actor_id uniqueidentifier, @seller_id uniqueidentifier, @request_id uniqueidentifier,
  @position_id uniqueidentifier, @previous int, @reorder int
AS
BEGIN
  SET NOCOUNT, XACT_ABORT ON;
  IF @previous IS NULL OR @previous < 0 OR @reorder IS NULL OR @reorder < 0
    THROW 51001, 'Invalid reorder point.', 1;
  BEGIN TRANSACTION;
  IF NOT EXISTS (
    SELECT 1 FROM commerce.seller_roles r WITH (HOLDLOCK)
      JOIN commerce.accounts a WITH (HOLDLOCK) ON a.id = r.account_id
    WHERE r.seller_id = @seller_id AND r.account_id = @actor_id
      AND a.disabled_at IS NULL AND r.role_name IN ('manager','inventory')
  ) THROW 51003, 'Inventory staff only.', 1;

  DECLARE @fingerprint binary(32) = HASHBYTES('SHA2_256', CONCAT('reorder/',@previous,'/',@reorder));
  IF EXISTS (SELECT 1 FROM commerce.admin_events WITH (UPDLOCK,HOLDLOCK) WHERE request_id=@request_id)
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM commerce.admin_events WHERE request_id=@request_id
      AND actor_id=@actor_id AND seller_id=@seller_id AND operation='reorder'
      AND target_id=@position_id AND fingerprint=@fingerprint)
      THROW 51004, 'Request ID already used.', 1;
    COMMIT;
    SELECT 0 AS applied, @position_id AS id;
    RETURN;
  END;

  UPDATE commerce.stock_positions SET reorder_point=@reorder
    WHERE id=@position_id AND seller_id=@seller_id AND reorder_point=@previous;
  IF @@ROWCOUNT = 0 THROW 51004, 'Position or reorder point changed.', 1;

  INSERT commerce.admin_events(request_id,seller_id,actor_id,operation,target_id,fingerprint,description)
    SELECT @request_id,@seller_id,@actor_id,'reorder',sp.id,@fingerprint,
           CONCAT(k.code,N' · ',w.code,N' · ',@previous,N' → ',@reorder)
    FROM commerce.stock_positions sp JOIN commerce.skus k ON k.id=sp.sku_id
      JOIN commerce.warehouses w ON w.id=sp.warehouse_id WHERE sp.id=@position_id;
  COMMIT;
  SELECT 1 AS applied, @position_id AS id;
END;
GO
GRANT EXECUTE ON OBJECT::commerce.SetReorderPoint TO commerce_runtime;
