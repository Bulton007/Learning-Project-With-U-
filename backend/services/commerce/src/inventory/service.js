import sql from 'mssql'
import { readInventory } from './cache.js'

function uuid(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)) {
    throw new TypeError('Expected a UUID')
  }
  return value.toLowerCase()
}
function integer(value, min, max = 2147483647) {
  if (!Number.isInteger(value) || value < min || value > max) throw new RangeError('Invalid integer')
  return value
}
function string(value, length) {
  if (typeof value !== 'string' || value.length > length) throw new TypeError('Invalid text')
  return value
}

// Supply actorId from the authenticated server context, never from a request body.
export function commerce(pool, cache = null) {
  const actor = id => pool.request().input('actor_id', sql.UniqueIdentifier, uuid(id))
  const scoped = (id, seller) => actor(id).input('seller_id', sql.UniqueIdentifier, uuid(seller))
  return {
    async catalog({ skuId, search, category, brand, sellerId, inStock, minimum, maximum, sort, offset, limit }) {
      const { recordset } = await pool.request()
        .input('sku_id', sql.UniqueIdentifier, skuId == null ? null : uuid(skuId))
        .input('search', sql.NVarChar(100), string(search, 100))
        .input('category', sql.NVarChar(128), category == null ? null : string(category, 128))
        .input('brand', sql.NVarChar(128), brand == null ? null : string(brand, 128))
        .input('seller_id', sql.UniqueIdentifier, sellerId == null ? null : uuid(sellerId))
        .input('in_stock', sql.Bit, inStock)
        .input('minimum', sql.BigInt, minimum == null ? null : integer(minimum, 0, Number.MAX_SAFE_INTEGER))
        .input('maximum', sql.BigInt, maximum == null ? null : integer(maximum, 0, Number.MAX_SAFE_INTEGER))
        .input('sort', sql.VarChar(16), string(sort, 16))
        .input('offset', sql.Int, integer(offset, 0))
        .input('limit', sql.Int, integer(limit, 1, 48))
        .execute('commerce.BrowseCatalog')
      return recordset.map(row => ({ ...row, specs: row.specs == null ? null : JSON.parse(row.specs) }))
    },
    async catalogOptions() {
      return (await pool.request().execute('commerce.CatalogOptions')).recordset
    },
    async sellerOrders(actorId, sellerId, { orderId, summary, stage, search, offset }) {
      const { recordset } = await scoped(actorId, sellerId)
        .input('order_id', sql.UniqueIdentifier, orderId == null ? null : uuid(orderId))
        .input('summary', sql.Bit, summary)
        .input('stage', sql.VarChar(16), string(stage, 16))
        .input('search', sql.NVarChar(100), string(search, 100))
        .input('offset', sql.Int, integer(offset, 0))
        .execute('commerce.ReadSellerOrders')
      if (!orderId) return recordset
      return recordset.map(({ items_json, events_json, ...row }) => ({
        ...row, items: JSON.parse(items_json || '[]'), events: JSON.parse(events_json || '[]'),
      }))
    },
    async sellerOrderAction(actorId, sellerId, { orderId, requestId, data }) {
      const { recordsets } = await scoped(actorId, sellerId)
        .input('order_id', sql.UniqueIdentifier, uuid(orderId))
        .input('request_id', sql.UniqueIdentifier, uuid(requestId))
        .input('action', sql.VarChar(12), string(data.action, 12))
        .input('note', sql.NVarChar(200), string(data.note, 200).trim())
        .input('amount', sql.BigInt, data.amountKhr == null ? null : integer(data.amountKhr, 0, Number.MAX_SAFE_INTEGER))
        .execute('commerce.ApplySellerOrder')
      return recordsets.at(-1)[0]
    },
    async checkout(actorId, { fee, delivery }) {
      const request = actor(actorId).input('fee', sql.Int, integer(fee, 0))
      if (delivery != null) {
        if (delivery.method !== 'cash_on_delivery') throw new TypeError('Unsupported payment')
        request.input('quote_id', sql.UniqueIdentifier, uuid(delivery.quoteId))
          .input('recipient', sql.NVarChar(100), string(delivery.recipient, 100).trim())
          .input('phone', sql.VarChar(16), string(delivery.phone, 16))
          .input('address', sql.NVarChar(350), string(delivery.address, 350).trim())
          .input('city', sql.NVarChar(100), string(delivery.city, 100).trim())
      }
      // The stock ledger may emit a movement count before the final result.
      const { recordsets } = await request.execute('commerce.Checkout')
      const [row] = recordsets.at(-1)
      if (delivery) return row
      const { items_json, ...quote } = row
      return { ...quote, items: JSON.parse(items_json) }
    },
    async delivery(actorId, { orderId, cancel }) {
      const request = actor(actorId).input('order_id', sql.UniqueIdentifier, uuid(orderId))
      if (cancel) {
        const { recordsets } = await request.input('cancel', sql.Bit, true).execute('commerce.OrderDelivery')
        return recordsets.at(-1)
      }
      const { recordsets: [rows, shipments] } = await request.execute('commerce.ReadOrderDelivery')
      return rows.map(row => ({ ...row, shipments }))
    },
    async shoppingList(actorId, list) {
      const result = await actor(actorId).input('list', sql.VarChar(12), string(list, 12))
        .execute('commerce.GetShoppingList')
      return result.recordset
    },
    async setShoppingItem(actorId, { list, skuId, quantity, previous }) {
      const result = await actor(actorId).input('list', sql.VarChar(12), string(list, 12))
        .input('sku_id', sql.UniqueIdentifier, uuid(skuId))
        .input('quantity', sql.Int, integer(quantity, 0))
        .input('previous', sql.Int, previous == null ? null : integer(previous, 0))
        .execute('commerce.SetShoppingItem')
      return result.recordset
    },
    async administration(actorId, sellerId, { resource, targetId, offset = 0 }) {
      const { recordset } = await scoped(actorId, sellerId)
        .input('resource', sql.VarChar(32), string(resource, 32))
        .input('target_id', sql.UniqueIdentifier, targetId == null ? null : uuid(targetId))
        .input('offset', sql.Int, integer(offset, 0))
        .execute('commerce.ReadAdministration')
      return recordset.map(row => {
        if (resource === 'product') return { ...row, specs: JSON.parse(row.specs) }
        if (resource === 'purchases') return { ...row, expected_on: row.expected_on.toISOString().slice(0, 10) }
        return row
      })
    },
    async command(actorId, sellerId, { operation, targetId, requestId, data }) {
      if (operation === 'reorder') {
        const { recordset } = await scoped(actorId, sellerId)
          .input('request_id', sql.UniqueIdentifier, uuid(requestId))
          .input('position_id', sql.UniqueIdentifier, uuid(targetId))
          .input('previous', sql.Int, integer(data.previous, 0))
          .input('reorder', sql.Int, integer(data.reorderPoint, 0))
          .execute('commerce.SetReorderPoint')
        return recordset[0]
      }
      const { recordset } = await scoped(actorId, sellerId)
        .input('operation', sql.VarChar(32), string(operation, 32))
        .input('request_id', sql.UniqueIdentifier, uuid(requestId))
        .input('target_id', sql.UniqueIdentifier, targetId == null ? null : uuid(targetId))
        .input('payload', sql.NVarChar(sql.MAX), JSON.stringify(data))
        .execute('commerce.ApplyAdministration')
      return recordset[0]
    },
    async inventory(actorId, sellerId, options = {}) {
      const seller = uuid(sellerId)
      const filters = {
        warehouse: options.warehouse == null ? null : uuid(options.warehouse),
        status: string(options.status ?? 'All', 20),
        search: string(options.search ?? '', 100).trim(),
        offset: integer(options.offset ?? 0, 0),
        limit: integer(options.limit ?? 50, 1, 100),
      }
      return readInventory({
        cache, seller, filters,
        async revision() {
          const result = await scoped(actorId, seller).output('revision', sql.UniqueIdentifier)
            .execute('commerce.GetInventoryRevision')
          return result.output.revision
        },
        async load() {
          const { recordset } = await scoped(actorId, seller)
            .input('warehouse_id', sql.UniqueIdentifier, filters.warehouse)
            .input('status', sql.VarChar(20), filters.status)
            .input('search', sql.NVarChar(100), filters.search)
            .input('offset', sql.Int, filters.offset)
            .input('limit', sql.Int, filters.limit)
            .execute('commerce.GetInventory')
          return recordset.map(row => ({
            ...row, next_arrival: row.next_arrival?.toISOString().slice(0, 10) ?? null,
          }))
        },
      })
    },
    async summary(actorId, sellerId) {
      const result = await scoped(actorId, sellerId).execute('commerce.GetStockSummary')
      return result.recordset
    },
    async savedItems(actorId) {
      const result = await actor(actorId).execute('commerce.GetSavedItems')
      return result.recordset
    },
    async incoming(actorId, sellerId, through = null) {
      const result = await scoped(actorId, sellerId).input('through', sql.Date, through)
        .execute('commerce.GetIncoming')
      return result.recordset
    },
    async orders(actorId, offset = 0, view = 'All') {
      const result = await actor(actorId).input('offset', sql.Int, integer(offset, 0))
        .input('view', sql.VarChar(16), string(view, 16))
        .execute('commerce.GetCustomerOrders')
      return result.recordset.map(({ items_json, ...order }) => ({
        ...order, items: JSON.parse(items_json || '[]'),
      }))
    },
    async post(actorId, kind, events) {
      if (!Array.isArray(events) || !events.length || events.length > 100) throw new RangeError('Invalid batch')
      const table = new sql.Table('commerce.MovementBatch')
      table.columns.add('event_id', sql.UniqueIdentifier)
      table.columns.add('position_id', sql.UniqueIdentifier)
      table.columns.add('units', sql.Int)
      table.columns.add('purchase_line_id', sql.UniqueIdentifier, { nullable: true })
      table.columns.add('order_line_id', sql.UniqueIdentifier, { nullable: true })
      table.columns.add('reason', sql.NVarChar(300))
      for (const e of events) {
        table.rows.add(uuid(e.eventId), uuid(e.positionId), integer(e.units, 1),
          e.purchaseLineId == null ? null : uuid(e.purchaseLineId),
          e.orderLineId == null ? null : uuid(e.orderLineId), string(e.reason, 300))
      }
      const result = await actor(actorId).input('kind', sql.VarChar(24), string(kind, 24))
        .input('events', table).execute('commerce.PostStockMovements')
      return result.recordset[0].applied
    },
  }
}
