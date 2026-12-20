# Operations

Start [Spring Boot](../api/README.md) with migration 006 applied. Run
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
Receiving and adjusting stock still require a separate write workflow.
