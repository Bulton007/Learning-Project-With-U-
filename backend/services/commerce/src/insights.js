import sql from 'mssql'
import { requests, uuid } from './parameters.js'

export function insightReader(pool, stock) {
  const { actor, scoped } = requests(pool)
  return async ({ actorId, sellerId, days, warehouse }) => {
    if (![7, 30].includes(days)) throw new RangeError('Invalid period')
    const request = stock ? scoped(actorId, sellerId) : actor(actorId)
    if (stock) request.input('warehouse_id', sql.UniqueIdentifier, warehouse == null ? null : uuid(warehouse))
    const result = await request.input('days', sql.Int, days)
      .execute(stock ? 'commerce.StockInsights' : 'commerce.CustomerInsights')
    return result.recordset
  }
}
