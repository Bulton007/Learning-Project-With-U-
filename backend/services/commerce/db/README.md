# Commerce database

SQL Server 2022 stores money in whole Cambodian riel and timestamps as
UTC `datetime2(3)`. A product represents a model. A SKU represents one seller's
configuration and price. A stock position is one SKU in one warehouse.

## Catalog, access and supply

```mermaid
erDiagram
  accounts ||--o| password_credentials : authenticates
  accounts ||--o{ access_sessions : opens
  accounts ||--o{ seller_roles : has
  sellers ||--o{ seller_roles : scopes
  accounts ||--o{ saved_items : saves
  skus ||--o{ saved_items : identifies
  accounts ||--o{ cart_items : selects
  skus ||--o{ cart_items : identifies
  products ||--o{ skus : describes
  sellers ||--o{ skus : lists
  sellers ||--o{ warehouses : operates
  sellers ||--o{ suppliers : uses
  warehouses ||--o{ stock_positions : stores
  skus ||--o{ stock_positions : tracks
  suppliers ||--o{ purchase_orders : supplies
  warehouses ||--o{ purchase_orders : receives
  purchase_orders ||--o{ purchase_lines : contains
  stock_positions ||--o{ purchase_lines : expects
```

Composite keys keep a seller's warehouse, SKU and supplier together. Codes are
unique within a seller. The same account can buy products and hold separate
staff roles at different sellers. Procedures check active accounts and role assignments. The [API](../../../../api/) authenticates callers through a dedicated SQL user
in the `bytebay_auth` role. Migration 004 grants this role execute access to
registration, login lookup, throttling and session procedures. Existing accounts
without credentials cannot be claimed through public registration.

## Orders, payments and movements

```mermaid
erDiagram
  accounts ||--o| checkout_quotes : reviews
  accounts ||--o{ orders : places
  orders ||--o| order_delivery : ships
  orders ||--o{ order_lines : contains
  stock_positions ||--o{ order_lines : fulfills
  orders ||--o{ payments : attempts
  payments ||--o{ payment_events : records
  accounts ||--o{ stock_movements : initiates
  stock_positions ||--o{ stock_movements : changes
  purchase_lines o|--o{ stock_movements : receives
  order_lines o|--o{ stock_movements : allocates
```

Order lines preserve the description and checkout price. The `order_totals` view
shows the original quote with delivery. Partial cancellations and returns do
not rewrite that quote. The service must calculate refunds separately.

Payment attempts have distinct provider references. Only one payment per order
can be marked paid at a time. Webhook event IDs are unique per method. Verify
the provider signature and match the amount and order before accepting a
payment. Apply the status change and record the event in the same transaction.
Actual payment processing, refunds and webhook verification are future work.

## Stock rules

Available = on hand − reserved − held. Incoming is the outstanding quantity
on purchase lines. It contributes to availability only after a receipt.

| Event | On hand | Reserved | Held | Other effect |
| --- | ---: | ---: | ---: | --- |
| receive | +n | 0 | 0 | Decrease incoming by n |
| cancel_incoming | 0 | 0 | 0 | Decrease incoming by n |
| adjust_in / adjust_out | ±n | 0 | 0 | Record an opening balance or a count correction |
| hold / clear_hold | 0 | 0 | ±n | Block or release units for inspection |
| reserve | 0 | +n | 0 | Allocate units to the specified order line |
| cancel | 0 | −n | 0 | Cancel reserved units on that line |
| dispatch | −n | −n | 0 | Ship reserved units |
| deliver | 0 | 0 | 0 | Confirm delivery of shipped units |
| return | +n | 0 | +n | Put delivered units on inspection hold |

## Stored procedures

The trusted backend supplies the authenticated account ID. Grant its database
user membership in `commerce_runtime` only. That role can execute procedures and
use the table type. It has no direct table access. Keep schema migrations and
user provisioning on a separate administrative connection.

| Procedure | Inputs and result |
| --- | --- |
| `commerce.GetInventoryRevision` | Checks active seller membership and returns the seller's current cache revision via an output parameter. |
| `commerce.GetInventory` | Lists stock by seller, warehouse, status and product or SKU search. Pages contain up to 100 positions. |
| `commerce.GetIncoming` | Lists outstanding shipments ordered by expected date, optionally through a cutoff date. |
| `commerce.GetCustomerOrders` | Filters by fulfillment status before paging up to 25 orders with original prices and JSON line details. |
| `commerce.BrowseCatalog` | Public active listings and single-SKU details. Reads sellable stock across warehouses directly from SQL. |
| `commerce.CatalogOptions` | Public seller and brand options from active listings. |
| `commerce.GetShoppingList` | Current prices, quantities and availability by account. |
| `commerce.SetShoppingItem` | Save, remove or set an absolute quantity. Checks prior cart quantity and stock within one transaction. |
| `commerce.Checkout` | Quotes the full cart or places it with customer-owned quote replay protection. |
| `commerce.OrderDelivery` | Reads an owned destination or cancels a pending, fully reserved COD order. |
| `commerce.GetSavedItems` | Returns the current customer's eight most recent saves, including inactive listings. |
| `commerce.GetStockSummary` | Checks seller access and aggregates stock positions by warehouse, including empty warehouses. |
| `commerce.ReadAdministration` | Reads a seller listing, suppliers, purchase lines or activity based on staff permissions. |
| `commerce.ApplyAdministration` | Checks the signed-in role and writes a catalog change, supplier, purchase or stock transaction. |
| `commerce.SetReorderPoint` | Updates one warehouse threshold only if the previous value still matches. Migration 008 logs the change and uses the existing stock revision trigger. |
| `commerce.PostStockMovements` | Accepts one action and a table of up to 100 events. Returns the number applied, or zero for a replay. |

Migration 009 adds listing timestamps, the `shop_listings` view and
`cart_items`. Existing SKUs receive the migration timestamp, with ties broken
by SKU ID. The view sums on-hand units less held and reserved quantities.
Incoming purchase orders contribute only after receipt. Cart lines do not
change this balance. Migration 010 stores one expiring quote per customer.
Placement locks the cart, verifies the quote and allocates sellable units
from the largest positions first. Order lines keep the reviewed unit prices.
Reservation through `PostStockMovements`, the delivery snapshot, pending
payment and cart removal commit together. On cancellation, the same ledger
releases all units and the payment becomes voided. Existing orders without
a delivery snapshot continue to appear in order history.

Managers can perform all stock actions for their seller. Inventory staff can
receive or cancel supply, adjust, hold, clear holds and inspect returns.
Fulfillment staff handle order events. Customers can reserve or cancel their
own order lines. Finance alone does not grant warehouse access.

For example, in a development database containing an active inventory manager,
set the parameters to that account and seller before running the following query.

```sql
EXEC commerce.GetInventory @actor_id = @staff, @seller_id = @seller,
    @status = 'Incoming', @search = N'NB-14', @offset = 0, @limit = 25;
```

To receive three units against an open purchase line, pass the same event ID
when retrying the request. Use a different ID for a new receipt.

```sql
DECLARE @batch commerce.MovementBatch;
INSERT INTO @batch (event_id, position_id, units, purchase_line_id, reason)
VALUES (@receipt_id, @position, 3, @purchase_line, N'Delivery note 104');
EXEC commerce.PostStockMovements @actor_id = @staff, @kind = 'receive', @events = @batch;
```

Use stable UUIDs per event. The procedure locks positions in a consistent order
and updates the ledger, lines and positions in one transaction. If any component
fails, the transaction rolls back. Retrying identical events returns zero.
Reusing IDs for different data or mixing old and new IDs fails. The procedure
rolls back the enclosing transaction on error. Retry the entire transaction
after a deadlock. Never reuse a failed request's IDs for different inputs.

## Admin writes

Migration 007 adds image URLs, edit versions, supplier contact and active flags,
and the append-only `commerce.admin_events` journal. Catalog and purchasing
commands record a request fingerprint and result in the same transaction.
For stock changes the request ID becomes the movement event ID. The original
ledger enforces quantity constraints and invalidates affected Redis pages.
Editing a shared product model copies it for that listing before changing its
attributes. Existing order lines retain the price and description at checkout.

## Install and verify

See [local setup](../../../../docker/README.md) and [integration tests](../../../../pipeline/README.md).
The Node installer accepts a fresh SQL Server database. It applies numbered
SQL files in order under a transaction-scoped application lock, recording each
filename in `commerce.schema_migrations`. Add a new numbered script to change
an installed database. A standalone GO line separates batches. The installer
creates no accounts, demo products or sample orders. Development fixtures only
run in the disposable test project.

## Seller fulfillment

Migration 011 records one sequence of events per checkout order and seller.
`ReadSellerOrders` limits the queue, summary and details to the authorized
seller. `ApplySellerOrder` serializes updates on the order payment row with
customer cancellation, then posts shipment, delivery and inspection returns
via the existing stock ledger. The checkout delivery charge is divided equally
among participating sellers. A payment becomes paid or refunded only after all
seller shares reach that stage. `ReadOrderDelivery` returns customer-owned
delivery details and a limited shipment projection.
