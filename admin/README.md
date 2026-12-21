# Operations

Follow the [local setup guide](../docker/README.md) and run `npm run dev`
from the root. Open [staff sign-in](http://127.0.0.1:5174/login) or [registration](http://127.0.0.1:5174/register).
A customer can use their existing ByteBay account. New accounts start without staff privileges.

## Grant inventory access

For a local test, confirm the account owner's identity, then use the database
administrator connection. Look up the exact account and seller IDs and bind them
to `@accountId` and `@sellerId` as uniqueidentifiers in the following example.

```sql
INSERT commerce.seller_roles (seller_id, account_id, role_name)
VALUES (@sellerId, @accountId, 'inventory');
```

Select **Check access again**. A manager, inventory or fulfillment assignment
at any seller opens the inventory dashboard. Finance alone does not grant access.
Removing the last eligible role closes the dashboard on the next session check.
Real stock reads always enforce the specific seller assignment on the server.

## Read stock

Select a seller and warehouse. The cards show totals across the selected
warehouses regardless of search, status or page. Low and out-of-stock counts
are per SKU per warehouse. **Stock health** shows a donut of in-stock,
low-stock and out-of-stock positions; select a legend row to filter the
stock table. **Warehouse supply** compares available and incoming units
using the same complete warehouse totals. Both charts follow the selected
seller/warehouse but never narrow their totals to the table's current page
or search. Stock positions show 12 rows per page. Combine a
product or SKU search with a status filter, then open a position to see its
reorder point, holds, reservations and open purchase lines.

The dashboard refreshes on focus, every minute while visible and on demand.
The API rechecks seller access on every read, including cached inventory.
## Manage a store

| Seller role | Actions available in this dashboard |
| --- | --- |
| Fulfillment | Read stock and process customer orders through delivery. |
| Inventory | Read stock, manage suppliers, create purchase orders, receive or cancel incoming units, adjust counts, manage holds, set reorder points and review history. |
| Manager | All inventory and fulfillment actions, catalog and warehouse management, cash collection, returns and refunds. |

For a new development database, register a local account first. Verify the owner
before assigning a role. Run this once as the installer, replacing the example
email with the local test account. For an existing seller, use the assignment
example above with the appropriate role instead of creating a second seller.

```sql
SET XACT_ABORT ON;
BEGIN TRANSACTION;
DECLARE @account uniqueidentifier = (
  SELECT id FROM commerce.accounts WHERE email_key = 'owner@example.test' AND disabled_at IS NULL
);
IF @account IS NULL THROW 51001, 'Register the local account first.', 1;
DECLARE @seller uniqueidentifier = NEWID();
INSERT commerce.sellers (id, name) VALUES (@seller, N'Local store');
INSERT commerce.seller_roles (seller_id, account_id, role_name) VALUES (@seller, @account, 'manager');
COMMIT;
```

1. Select **Check access again** or refresh. Under **Stock**, choose **New warehouse** and assign a unique code.
2. Choose **Add product**. Enter its SKU, category, KHR price, warranty and reorder point. Brand, specifications and a public HTTPS image URL are optional. Images load directly from their hosts. The service does not upload files.
3. Open a position to edit a listing or add the same SKU to another warehouse. Each new position starts at zero. SKU codes stay fixed. Clearing **Active listing** stops new purchase orders for that SKU and preserves its history.
4. In **Suppliers**, create a supplier. Under **Purchase orders**, select a supplier and warehouse, enter a unique reference and arrival date, and add up to 25 distinct positions with quantities and unit costs. Placing the order records incoming units only. No order is sent to the supplier.
5. Use **Receive** on a purchase line to record a partial or full delivery. Use **Cancel units** for a remaining quantity that will never arrive. Both require a reason or document reference.
6. For a count correction or inspection, open a position and choose **Adjust stock**. Enter a positive quantity and select the direction. Removing or holding stock cannot consume reserved or already held units.
7. Choose **Edit reorder point** on a position to set its warehouse-specific low-stock threshold without changing the balance.
8. Use **History** for the seller audit trail or **Show movement history** for one position. Correct stock errors with a new documented entry.

If a save times out, retry unchanged in the same form. If the form was closed,
check history before entering the change again. After a conflicting edit,
refresh and reopen the latest record before reapplying changes.

## Customer orders

Select a seller and open **Orders**. Search by order or tracking reference,
filter by stage and select a shipment. The top cards show all-time figures for
this seller, independent of the current filters. Net cash is collections less
recorded refunds, including delivery. Cash due covers delivered shipments
awaiting collection.

1. Accept the order. Pick all listed items at the indicated warehouses.
2. Mark the shipment packed. Enter a tracking reference when shipping.
3. Confirm delivery. The customer can see the seller and tracking reference
   on their dashboard. The address and phone leave the staff view after delivery.
4. A manager records the full seller total after receiving cash. Enter the
   exact amount and receipt reference. The order becomes paid after every
   seller collects its share.
5. For a full return, receive all items and give a reason. The ledger puts
   them on inspection hold. After returning the cash, record the full amount
   including this seller's delivery charge and the refund receipt reference.

Actions apply to one seller's complete shipment. A customer can cancel the
whole order until dispatch begins. The cash actions record completed offline
transactions. They do not initiate payments or refunds. Use **Activity** in
the order dialog to review who recorded each action.
