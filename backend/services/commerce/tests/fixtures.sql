SET XACT_ABORT ON;
BEGIN TRANSACTION;
DECLARE @staff uniqueidentifier = NEWID(), @buyer uniqueidentifier = NEWID(),
  @seller uniqueidentifier = NEWID(), @other uniqueidentifier = NEWID(),
  @wh uniqueidentifier = NEWID(), @supplier uniqueidentifier = NEWID(),
  @laptop uniqueidentifier = NEWID(), @mouse uniqueidentifier = NEWID(),
  @nb uniqueidentifier = NEWID(), @ms uniqueidentifier = NEWID(),
  @pos uniqueidentifier = NEWID(), @mousePos uniqueidentifier = NEWID(),
  @po uniqueidentifier = NEWID(), @purchase uniqueidentifier = NEWID(),
  @sale uniqueidentifier = NEWID(), @line uniqueidentifier = NEWID(),
  @saleA uniqueidentifier = NEWID(), @saleB uniqueidentifier = NEWID(),
  @lineA uniqueidentifier = NEWID(), @lineB uniqueidentifier = NEWID();

INSERT commerce.accounts(id,email,display_name) VALUES
  (@staff,'staff@example.test','Manager'), (@buyer,'buyer@example.test','Customer');
INSERT commerce.sellers(id,name) VALUES (@seller,'Circuit Hub'), (@other,'Byte Works');
INSERT commerce.seller_roles(seller_id,account_id,role_name) VALUES (@seller,@staff,'manager');
INSERT commerce.warehouses(id,seller_id,code,name) VALUES (@wh,@seller,'BKK1','Phnom Penh');
INSERT commerce.suppliers(id,seller_id,name) VALUES (@supplier,@seller,'Mekong Tech');
INSERT commerce.products(id,name,category) VALUES
  (@laptop,'NovaBook 14','laptop'), (@mouse,'Arc Mouse','accessory');
INSERT commerce.skus(id,seller_id,product_id,code,price_khr) VALUES
  (@nb,@seller,@laptop,'NB-14',3200000), (@ms,@seller,@mouse,'MS-02',48000),
  (NEWID(),@other,@mouse,'MS-02',50000);
INSERT commerce.stock_positions(id,seller_id,warehouse_id,sku_id) VALUES
  (@pos,@seller,@wh,@nb), (@mousePos,@seller,@wh,@ms);
INSERT commerce.purchase_orders(id,seller_id,warehouse_id,supplier_id,reference,expected_on)
  VALUES (@po,@seller,@wh,@supplier,'PO-8101',DATEADD(day,1,SYSUTCDATETIME()));
INSERT commerce.purchase_lines(id,warehouse_id,purchase_id,position_id,ordered,unit_cost_khr)
  VALUES (@purchase,@wh,@po,@pos,24,2500000);
INSERT commerce.orders(id,customer_id,reference,delivery_khr) VALUES
  (@sale,@buyer,'BB-7291',8000), (@saleA,@buyer,'RACE-A',0), (@saleB,@buyer,'RACE-B',0);
INSERT commerce.order_lines(id,order_id,position_id,description,quantity,unit_price_khr) VALUES
  (@line,@sale,@pos,'NovaBook 14',3,3200000),
  (@lineA,@saleA,@mousePos,'Arc Mouse',1,48000), (@lineB,@saleB,@mousePos,'Arc Mouse',1,48000);
CREATE USER test_writer WITHOUT LOGIN;
ALTER ROLE commerce_runtime ADD MEMBER test_writer;
COMMIT;
SELECT @staff staffId, @buyer buyerId, @seller sellerId, @other otherId,
       @pos positionId, @mousePos mouseId, @purchase purchaseId, @line lineId,
       @lineA firstId, @lineB secondId;
