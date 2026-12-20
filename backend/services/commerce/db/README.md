# Commerce database

PostgreSQL 17 stores money in whole Cambodian riel and timestamps as
`timestamptz`. A product represents a model. A SKU represents one seller's
configuration and price. A stock position is one SKU in one warehouse.

## Catalog, access and supply

```mermaid
erDiagram
  accounts ||--o{ seller_roles : has
  sellers ||--o{ seller_roles : scopes
  accounts ||--o{ saved_items : saves
  skus ||--o{ saved_items : identifies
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
staff roles at different sellers. Roles are data for the future API to enforce.
There are no passwords or sign-in endpoints in this milestone.

## Orders, payments and movements

```mermaid
erDiagram
  accounts ||--o{ orders : places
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

Insert one `stock_movements` row per event, with a stable UUID, a reason and the
authenticated actor. Reference the matching purchase or order line where required.
Balances start at zero. The insert trigger updates line and stock counters inside
the transaction. Invalid quantities roll back the insert. Use one transaction for
all lines of a bundle, sorted by position ID. Retry a deadlocked transaction as a unit.

For a duplicate UUID, check that the original event matches the request before
returning success. Never edit posted history. The future service must validate
the caller's seller membership or order ownership and prevent access across
sellers. Grant only the narrow writer privileges needed by that service.

## Install and verify

From the repository root, use the [Compose instructions](../../../../docker/README.md)
or set libpq connection settings for an empty development database and run

```sh
psql -X -f backend/services/commerce/db/migrate.sql
psql -X -c 'TABLE commerce.schema_migrations'
```

The installer runs in one transaction with an advisory lock. Add new numbered
migration files and register them in `migrate.sql` without editing applied versions.
The optional `grant-writer.sql` takes `-v writer=existing_service_role` and grants
a trusted backend role read access to stock views and permission to append events.
It does not remove any existing grants. Use a role with no direct table writes.
The owner and any application roles must be separate.

For local inspection, substitute the current seller ID in a bound query.
The dashboard exposes quantity, next expected arrival and replenishment status.

```sql
SELECT warehouse_id, sku, name, available, reserved, held, incoming, next_arrival, status
FROM commerce.inventory_dashboard
WHERE seller_id = $1 AND (available <= reorder_point OR incoming > 0)
ORDER BY available, next_arrival NULLS LAST, sku;
```

See [the database checks](../../../../pipeline/README.md) for the isolated fixtures,
negative cases, and concurrent reservation test. Production migrations create no demo data.
