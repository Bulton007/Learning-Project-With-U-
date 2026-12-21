import sql from 'mssql'
import { integer, requests } from './parameters.js'

export function noticeReader(pool, stock) {
  const { actor, scoped } = requests(pool)
  return async ({ actorId, sellerId, offset = 0, unread = false, ids }) => {
    if (ids != null && (!Array.isArray(ids) || ids.length < 1 || ids.length > 15 ||
        ids.some(key => typeof key !== 'string' || key.length > 64 || !/^[a-z]+-[a-zA-Z0-9-]{1,50}$/.test(key)))) {
      throw new TypeError('Invalid notification keys')
    }
    const request = stock ? scoped(actorId, sellerId) : actor(actorId)
    const { recordset } = await request
      .input('offset', sql.Int, integer(offset, 0))
      .input('unread', sql.Bit, unread)
      .input('ids', sql.NVarChar(1600), ids == null ? null : JSON.stringify(ids))
      .execute(stock ? 'commerce.StockNotifications' : 'commerce.CustomerNotifications')
    return ids == null ? recordset : recordset[0]
  }
}
