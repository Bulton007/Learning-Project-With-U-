# Internal services

The [commerce database](services/commerce/db/) holds the PostgreSQL migrations,
inventory ledger, read models, test fixtures and relationship diagram. The planned
Node.js service owns transactions and order processing. It must derive the acting
account from authenticated API context and validate seller access.

Use one database transaction per checkout. Allocate every SKU in a custom PC or
gaming setup. Write lines and movements in consistent position order, and roll
back the whole order if any component is unavailable.

Reserve `services/reporting` for optional Django reporting. Read from projections
so reports cannot write to stock. The Spring Boot API owns HTTP and partner
contracts. The current React dashboards remain independent of the database.
