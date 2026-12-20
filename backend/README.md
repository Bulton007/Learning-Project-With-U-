# Internal services

Reserve `services/commerce` for the planned Node.js service that owns the inventory
ledger, reservations, orders and payment state. A reservation checks availability
and records all order lines in a single transaction. Dispatch reduces physical and
reserved quantities together. Returns enter inspection holds.

Reserve `services/reporting` for Django reporting if needed. Read from projections
so reports cannot write to stock. The API layer owns external HTTP and partner
contracts. No service is deployed or connected to a database yet.
