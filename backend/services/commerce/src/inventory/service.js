import { insightReader } from '../insights.js'
import { noticeReader } from '../notifications.js'
import sql from 'mssql'
import { requests, uuid, integer, string } from '../parameters.js'
import { readInventory } from './cache.js'

export function inventoryStore(pool, cache = null) {
  const { actor, scoped } = requests(pool)
  return {
    stockNotices: noticeReader(pool, true),
    stockInsights: insightReader(pool, true),
    async administration(actorId, sellerId, { resource, targetId, offset = 0, limit = 25, search = '', activeOnly = false }) {
      if (typeof activeOnly !== 'boolean') throw new TypeError('Invalid activeOnly filter')
      const { recordset } = await scoped(actorId, sellerId)
        .input('resource', sql.VarChar(32), string(resource, 32))
        .input('target_id', sql.UniqueIdentifier, targetId == null ? null : uuid(targetId))
        .input('offset', sql.Int, integer(offset, 0))
        .input('limit', sql.Int, integer(limit, 1, 100))
        .input('search', sql.NVarChar(100), string(search, 100).trim())
        .input('active_only', sql.Bit, activeOnly)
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
    async incoming(actorId, sellerId, through = null, { positionId, offset = 0, limit = 25 } = {}) {
      const result = await scoped(actorId, sellerId).input('through', sql.Date, through)
        .input('position_id', sql.UniqueIdentifier, positionId == null ? null : uuid(positionId))
        .input('offset', sql.Int, integer(offset, 0))
        .input('limit', sql.Int, integer(limit, 1, 100))
        .execute('commerce.GetIncoming')
      return result.recordset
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
