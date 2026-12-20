# Operations

Start [Spring Boot](../api/README.md) with migrations through 010 applied. Run
`npm run dev:admin` from the repository root and open
[staff sign-in](http://localhost:5174/login) or [registration](http://localhost:5174/register).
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
are per SKU per warehouse. Stock positions show 12 rows per page. Combine a
product or SKU search with a status filter, then open a position to see its
reorder point, holds, reservations and open purchase lines.

The dashboard refreshes on focus, every minute while visible and on demand.
The API rechecks seller access on every read, including cached inventory.
## Manage a store

| Seller role | Actions available in this dashboard |
| --- | --- |
| Fulfillment | Read stock positions, product details and open shipments. |
| Inventory | Also manage suppliers, create purchase orders, receive or cancel incoming units, adjust counts, manage holds, set reorder points and review history. |
| Manager | Also create warehouses, add products, edit and deactivate listings, and add existing SKUs to new warehouses. |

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
