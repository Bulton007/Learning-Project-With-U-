-- A service can execute its own procedures, never arbitrary table queries.
-- Existing native deployments retain commerce_runtime during the transition.
CREATE ROLE bytebay_catalog;
CREATE ROLE bytebay_inventory;
CREATE ROLE bytebay_orders;

GRANT EXECUTE ON OBJECT::commerce.BrowseCatalog TO bytebay_catalog;
GRANT EXECUTE ON OBJECT::commerce.CatalogOptions TO bytebay_catalog;
GRANT EXECUTE ON OBJECT::commerce.GetShoppingList TO bytebay_catalog;
GRANT EXECUTE ON OBJECT::commerce.SetShoppingItem TO bytebay_catalog;
GRANT EXECUTE ON OBJECT::commerce.GetSavedItems TO bytebay_catalog;

GRANT EXECUTE ON OBJECT::commerce.GetInventoryRevision TO bytebay_inventory;
GRANT EXECUTE ON OBJECT::commerce.GetInventory TO bytebay_inventory;
GRANT EXECUTE ON OBJECT::commerce.GetIncoming TO bytebay_inventory;
GRANT EXECUTE ON OBJECT::commerce.GetStockSummary TO bytebay_inventory;
GRANT EXECUTE ON OBJECT::commerce.ReadAdministration TO bytebay_inventory;
GRANT EXECUTE ON OBJECT::commerce.ApplyAdministration TO bytebay_inventory;
GRANT EXECUTE ON OBJECT::commerce.SetReorderPoint TO bytebay_inventory;

GRANT EXECUTE ON OBJECT::commerce.GetCustomerOrders TO bytebay_orders;
GRANT EXECUTE ON OBJECT::commerce.Checkout TO bytebay_orders;
GRANT EXECUTE ON OBJECT::commerce.OrderDelivery TO bytebay_orders;
GRANT EXECUTE ON OBJECT::commerce.ReadOrderDelivery TO bytebay_orders;
GRANT EXECUTE ON OBJECT::commerce.ReadSellerOrders TO bytebay_orders;
GRANT EXECUTE ON OBJECT::commerce.ApplySellerOrder TO bytebay_orders;

-- Administration, checkout and fulfillment use this type inside procedures.
GRANT EXECUTE ON TYPE::commerce.MovementBatch TO bytebay_inventory;
GRANT REFERENCES ON TYPE::commerce.MovementBatch TO bytebay_inventory;
GRANT EXECUTE ON TYPE::commerce.MovementBatch TO bytebay_orders;
GRANT REFERENCES ON TYPE::commerce.MovementBatch TO bytebay_orders;
