import { itemReturns } from './returns.js'
import { insightReader } from '../insights.js'
import { noticeReader } from '../notifications.js'
import { bakong } from '../payments/bakong.js'
import { payments } from '../payments/service.js'
import sql from 'mssql'
import { requests, uuid, integer, string } from '../parameters.js'

export function ordersStore(pool, bank = bakong()) {
  const { actor, scoped } = requests(pool)
  return {
    customerNotices: noticeReader(pool, false),
    customerInsights: insightReader(pool, false),
    ...payments(pool, bank),
    ...itemReturns(pool),
    async sellerOrders(actorId, sellerId, { orderId, summary, stage, search, schedule = 'all', offset = 0, limit = 20 }) {
      const { recordset } = await scoped(actorId, sellerId)
        .input('order_id', sql.UniqueIdentifier, orderId == null ? null : uuid(orderId))
        .input('summary', sql.Bit, summary)
        .input('schedule', sql.VarChar(12), string(schedule, 12))
        .input('stage', sql.VarChar(16), string(stage, 16))
        .input('search', sql.NVarChar(100), string(search, 100))
        .input('offset', sql.Int, integer(offset, 0))
        .input('limit', sql.Int, integer(limit, 1, 100))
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
        if (delivery.method !== 'cash_on_delivery' && !(bank && delivery.method === 'khqr')) {
          throw new TypeError('Unsupported payment')
        }
        request.input('method', sql.VarChar(24), delivery.method)
          .input('provider', sql.VarChar(16), bank?.mode ?? null)
          .input('merchant', sql.VarChar(64), bank?.account ?? null)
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
      return { ...quote, khqr: bank && Number(quote.total_khr) >= 100 && Number(quote.total_khr) <= 9999999999999 ? bank.mode : null, items: JSON.parse(items_json) }
    },
    async deliveryWindow({ actorId, sellerId, orderId, confirmed, window }) {
      const { day, slot, version } = window
      if (typeof confirmed !== 'boolean' || !['morning', 'afternoon', 'evening'].includes(slot) ||
          typeof day !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day) ||
          new Date(day).toISOString().slice(0, 10) !== day) throw new TypeError('Invalid delivery window')
      const { recordset } = await scoped(actorId, sellerId)
        .input('order_id', sql.UniqueIdentifier, uuid(orderId))
        .input('confirmed', sql.Bit, confirmed)
        .input('day', sql.Date, new Date(day))
        .input('slot', sql.VarChar(12), slot)
        .input('version', sql.Int, integer(version, 0))
        .execute('commerce.SetDeliveryWindow')
      return recordset[0]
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
    async orders(actorId, offset = 0, view = 'All', limit = 25) {
      const result = await actor(actorId).input('offset', sql.Int, integer(offset, 0))
        .input('view', sql.VarChar(16), string(view, 16))
        .input('limit', sql.Int, integer(limit, 1, 100))
        .execute('commerce.GetCustomerOrders')
      return result.recordset.map(({ items_json, ...order }) => ({
        ...order, items: JSON.parse(items_json || '[]'),
      }))
    },
  }
}
