-- Opt-in local development seed. The reserved seller/account identifiers
-- isolate the fixture from existing products, customer accounts and stock.
SET NOCOUNT, XACT_ABORT ON;
BEGIN TRY
  BEGIN TRANSACTION;
  DECLARE @lock int;
  EXEC @lock = sys.sp_getapplock @Resource = 'ByteBay.demo-catalog', @LockMode = 'Exclusive',
    @LockOwner = 'Transaction', @LockTimeout = 15000;
  IF @lock < 0 THROW 51005, 'Could not acquire demo catalog lock.', 1;

  DECLARE @seller uniqueidentifier = @demo_seller,
    @warehouse uniqueidentifier = 'bbda7000-0000-4000-8000-000000000002',
    @actor uniqueidentifier = 'bbda7000-0000-4000-8000-000000000003',
    @manager uniqueidentifier = NULL;
  IF NOT EXISTS (SELECT 1 FROM commerce.schema_migrations WHERE filename='014_pagination.sql')
    THROW 51001, 'Apply the latest migrations using npm run db:setup first.', 1;
  IF @manager_email IS NOT NULL
  BEGIN
    SELECT @manager = a.id FROM commerce.accounts a JOIN commerce.password_credentials c ON a.id = c.account_id
      WHERE a.email_key = LOWER(TRIM(@manager_email)) AND a.disabled_at IS NULL;
    IF @manager IS NULL THROW 51001, 'Register the requested demo manager first.', 1;
  END;

  IF EXISTS (SELECT 1 FROM commerce.sellers WHERE id = @seller AND name <> @demo_name)
    THROW 51004, 'Demo seller identifier is already in use.', 1;
  IF NOT EXISTS (SELECT 1 FROM commerce.sellers WHERE id = @seller)
    INSERT commerce.sellers(id,name) VALUES (@seller,@demo_name);
  IF EXISTS (SELECT 1 FROM commerce.warehouses WHERE id = @warehouse AND seller_id <> @seller)
    THROW 51004, 'Demo warehouse identifier is already in use.', 1;
  IF NOT EXISTS (SELECT 1 FROM commerce.warehouses WHERE id = @warehouse)
    INSERT commerce.warehouses(id,seller_id,code,name) VALUES (@warehouse,@seller,'DEMO','Local demo warehouse');

  -- This ledger actor has no password credentials and cannot sign in.
  IF EXISTS (SELECT 1 FROM commerce.accounts WHERE id=@actor AND email_key <> 'demo-catalog@bytebay.invalid')
    OR EXISTS (SELECT 1 FROM commerce.password_credentials WHERE account_id=@actor)
    THROW 51004, 'Demo stock actor identifier is already in use.', 1;
  IF NOT EXISTS (SELECT 1 FROM commerce.accounts WHERE id=@actor)
    INSERT commerce.accounts(id,email,display_name) VALUES (@actor,'demo-catalog@bytebay.invalid','Local demo stock');
  IF NOT EXISTS (SELECT 1 FROM commerce.seller_roles WHERE account_id=@actor AND seller_id=@seller AND role_name='inventory')
    INSERT commerce.seller_roles(account_id,seller_id,role_name) VALUES (@actor,@seller,'inventory');
  IF @manager IS NOT NULL AND NOT EXISTS (SELECT 1 FROM commerce.seller_roles
    WHERE account_id=@manager AND seller_id=@seller AND role_name='manager')
    INSERT commerce.seller_roles(account_id,seller_id,role_name) VALUES (@manager,@seller,'manager');

  DECLARE @code varchar(64), @name nvarchar(128), @category nvarchar(128),
    @price bigint, @units int, @warranty int, @specs nvarchar(max),
    @product uniqueidentifier, @sku uniqueidentifier, @position uniqueidentifier, @created int=0;
  DECLARE @movements commerce.MovementBatch;
  -- Existing demo codes are skipped, never re-priced, reactivated or restocked.
  DECLARE items CURSOR LOCAL FAST_FORWARD FOR
    SELECT i.code,i.name,i.category,i.priceKhr,i.units,i.warrantyMonths,i.specs
    FROM OPENJSON(@catalog) WITH (
      code varchar(64), name nvarchar(128), category nvarchar(128), priceKhr bigint,
      units int, warrantyMonths int, specs nvarchar(max) AS JSON
    ) i
    WHERE NOT EXISTS (SELECT 1 FROM commerce.skus k WHERE k.seller_id=@seller AND k.code=i.code COLLATE Latin1_General_100_BIN2)
    ORDER BY i.code;
  OPEN items;
  FETCH NEXT FROM items INTO @code,@name,@category,@price,@units,@warranty,@specs;
  WHILE @@FETCH_STATUS=0
  BEGIN
    SET @product=NEWID(); SET @sku=NEWID(); SET @position=NEWID();
    INSERT commerce.products(id,name,category,brand) VALUES (@product,@name,@category,N'ByteBay Demo');
    INSERT commerce.skus(id,seller_id,product_id,code,price_khr,warranty_months,specs)
      VALUES (@sku,@seller,@product,@code,@price,@warranty,@specs);
    INSERT commerce.stock_positions(id,seller_id,warehouse_id,sku_id)
      VALUES (@position,@seller,@warehouse,@sku);
    IF @units>0 INSERT @movements(event_id,position_id,units,reason)
      VALUES(NEWID(),@position,@units,N'Local demo opening balance');
    SET @created=@created+1;
    FETCH NEXT FROM items INTO @code,@name,@category,@price,@units,@warranty,@specs;
  END;
  CLOSE items; DEALLOCATE items;
  IF EXISTS (SELECT 1 FROM @movements)
    EXEC commerce.PostStockMovements @actor_id=@actor, @kind='adjust_in', @events=@movements;
  COMMIT;

  SELECT @created AS created, COUNT(*) AS total
    FROM commerce.skus WHERE seller_id=@seller;
END TRY
BEGIN CATCH
  IF XACT_STATE()<>0 ROLLBACK;
  THROW;
END CATCH;
