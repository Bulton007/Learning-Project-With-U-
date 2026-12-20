# Operations

Start [Spring Boot](../api/README.md) with migration 005 applied. Run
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
at any seller opens the stock preview. Finance alone does not grant access.
Removing the last eligible role closes the preview on the next session check.
Real stock reads always enforce the specific seller assignment on the server.

This dashboard still uses sample quantities. Receiving, orders, payments and
stock adjustments need separate server-side actions.
