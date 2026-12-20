ALTER TABLE commerce.skus ADD listed_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME();
CREATE TABLE commerce.cart_items (
  account_id uniqueidentifier NOT NULL REFERENCES commerce.accounts(id),
  sku_id uniqueidentifier NOT NULL REFERENCES commerce.skus(id),
  quantity int NOT NULL CHECK (quantity > 0),
  updated_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  PRIMARY KEY (account_id, sku_id)
);
GO

-- The customer sees one listing per seller SKU, never the warehouse,
-- purchasing costs, supplier contact details, reservations or audit records.
CREATE VIEW commerce.shop_listings AS
SELECT k.id AS sku_id,k.code AS sku,k.seller_id,s.name AS seller,k.active,k.listed_at,
       p.name,p.brand,p.category,k.price_khr,k.warranty_months,k.image_url,k.specs,
       CASE WHEN k.active=1 THEN COALESCE(stock.units,0) ELSE 0 END AS available
FROM commerce.skus k
JOIN commerce.products p ON p.id=k.product_id
JOIN commerce.sellers s ON s.id=k.seller_id
OUTER APPLY (
  SELECT SUM(CONVERT(bigint,sp.available)) AS units
  FROM commerce.stock_positions sp WHERE sp.sku_id=k.id
) stock;
GO
CREATE PROCEDURE commerce.BrowseCatalog
  @sku_id uniqueidentifier=NULL, @search nvarchar(100)=N'', @category nvarchar(128)=NULL,
  @brand nvarchar(128)=NULL, @seller_id uniqueidentifier=NULL, @in_stock bit=0,
  @minimum bigint=NULL, @maximum bigint=NULL, @sort varchar(16)='newest',
  @offset int=0, @limit int=12
AS
BEGIN
  SET NOCOUNT ON;
  IF @offset<0 OR @limit NOT BETWEEN 1 AND 48 OR @minimum<0 OR @maximum<0 OR @minimum>@maximum
    OR @sort NOT IN ('newest','price_asc','price_desc','name')
    THROW 51001, 'Invalid catalog filters.', 1;

  SELECT sku_id,sku,seller_id,seller,name,brand,category,price_khr,warranty_months,image_url,
         available,CASE WHEN @sku_id IS NOT NULL THEN specs END AS specs,
         COUNT(*) OVER () AS total
  FROM commerce.shop_listings
  WHERE active=1 AND (@sku_id IS NULL OR sku_id=@sku_id)
    AND (@seller_id IS NULL OR seller_id=@seller_id)
    AND (@in_stock=0 OR available>0)
    AND (@category IS NULL OR category=@category) AND (@brand IS NULL OR brand=@brand)
    AND (@minimum IS NULL OR price_khr>=@minimum) AND (@maximum IS NULL OR price_khr<=@maximum)
    AND (@search=N'' OR CHARINDEX(UPPER(@search),sku)>0 OR CHARINDEX(@search,name)>0
      OR CHARINDEX(@search,brand)>0 OR CHARINDEX(@search,seller)>0)
  ORDER BY CASE WHEN @sort='price_asc' THEN price_khr END,
           CASE WHEN @sort='price_desc' THEN price_khr END DESC,
           CASE WHEN @sort='name' THEN name END,
           listed_at DESC,sku_id
  OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY;
END;
GO
CREATE PROCEDURE commerce.CatalogOptions
AS
BEGIN
  SET NOCOUNT ON;
  SELECT DISTINCT p.brand,k.seller_id,s.name AS seller
  FROM commerce.skus k JOIN commerce.products p ON p.id=k.product_id
    JOIN commerce.sellers s ON s.id=k.seller_id
  WHERE k.active=1 ORDER BY seller, p.brand, k.seller_id;
END;
GO

CREATE PROCEDURE commerce.GetShoppingList @actor_id uniqueidentifier, @list varchar(12)
AS
BEGIN
  SET NOCOUNT ON;
  IF @list NOT IN ('wishlist','cart') THROW 51001, 'Invalid list.', 1;
  WITH entries AS (
    SELECT sku_id,quantity,updated_at FROM commerce.cart_items WHERE account_id=@actor_id AND @list='cart'
    UNION ALL
    SELECT sku_id,NULL,saved_at FROM commerce.saved_items WHERE account_id=@actor_id AND @list='wishlist'
  )
  SELECT k.sku_id,k.sku,k.name,k.category,k.brand,k.seller_id,k.seller,k.active,k.price_khr,
         k.image_url,k.available,e.quantity,
         CONVERT(varchar(40),CONVERT(decimal(20,0),k.price_khr)*e.quantity) AS line_khr
  FROM entries e JOIN commerce.shop_listings k ON k.sku_id=e.sku_id
  WHERE EXISTS (SELECT 1 FROM commerce.accounts WHERE id=@actor_id AND disabled_at IS NULL)
  ORDER BY k.seller,k.seller_id,e.updated_at DESC,e.sku_id;
END;
GO

-- Cart quantities are intentions, never reservations. Compare the previously
-- observed quantity to avoid losing changes across tabs. Retrying the same
-- absolute quantity is safe. Inactive listings can always be removed.
CREATE PROCEDURE commerce.SetShoppingItem
  @actor_id uniqueidentifier,@list varchar(12),@sku_id uniqueidentifier,
  @quantity int,@previous int=NULL
AS
BEGIN
  SET NOCOUNT,XACT_ABORT ON;
  IF @list NOT IN ('wishlist','cart') OR @quantity IS NULL OR @quantity<0
     OR (@list='wishlist' AND @quantity>1)
     OR (@list='cart' AND (@previous IS NULL OR @previous<0))
    THROW 51001, 'Invalid request.', 1;
  BEGIN TRANSACTION;
  IF NOT EXISTS (SELECT 1 FROM commerce.accounts WITH (HOLDLOCK)
      WHERE id=@actor_id AND disabled_at IS NULL)
    THROW 51003, 'Account unavailable.', 1;
  DECLARE @current int=0;
  IF @list='cart'
    SELECT @current=quantity FROM commerce.cart_items WITH (UPDLOCK,HOLDLOCK)
      WHERE account_id=@actor_id AND sku_id=@sku_id;
  ELSE
    SELECT @current=1 FROM commerce.saved_items WITH (UPDLOCK,HOLDLOCK)
      WHERE account_id=@actor_id AND sku_id=@sku_id;

  IF @list='cart' AND @current<>@previous AND @current<>@quantity
    THROW 51004, 'Cart changed.', 1;
  IF @quantity>0 AND NOT EXISTS (SELECT 1 FROM commerce.skus WITH (HOLDLOCK)
      WHERE id=@sku_id AND active=1)
    THROW 51004, 'Listing unavailable.', 1;
  IF @list='cart' AND @quantity>0 AND @quantity > (
    SELECT COALESCE(SUM(CONVERT(bigint,available)),0) FROM commerce.stock_positions WITH (HOLDLOCK)
    WHERE sku_id=@sku_id
  ) THROW 51004, 'Insufficient stock.', 1;

  IF @quantity<>@current
  BEGIN
    IF @list='wishlist'
    BEGIN
      IF @quantity=0 DELETE commerce.saved_items WHERE account_id=@actor_id AND sku_id=@sku_id;
      ELSE INSERT commerce.saved_items(account_id,sku_id) VALUES (@actor_id,@sku_id);
    END
    ELSE IF @quantity=0 DELETE commerce.cart_items WHERE account_id=@actor_id AND sku_id=@sku_id;
    ELSE IF @current=0 INSERT commerce.cart_items(account_id,sku_id,quantity) VALUES (@actor_id,@sku_id,@quantity);
    ELSE UPDATE commerce.cart_items SET quantity=@quantity,updated_at=SYSUTCDATETIME()
      WHERE account_id=@actor_id AND sku_id=@sku_id;
  END;
  COMMIT;
  EXEC commerce.GetShoppingList @actor_id,@list;
END;
GO
GRANT EXECUTE ON OBJECT::commerce.BrowseCatalog TO commerce_runtime;
GRANT EXECUTE ON OBJECT::commerce.CatalogOptions TO commerce_runtime;
GRANT EXECUTE ON OBJECT::commerce.GetShoppingList TO commerce_runtime;
GRANT EXECUTE ON OBJECT::commerce.SetShoppingItem TO commerce_runtime;
