import sql from 'mssql'
import { requests, uuid, integer, string } from '../parameters.js'

export function itemReturns(pool) {
  const { actor, scoped } = requests(pool)
  const order = (actorId, orderId) => actor(actorId).input('order_id', sql.UniqueIdentifier, uuid(orderId))
  return {
    async returnLines({ actorId, orderId }) {
      const { recordset } = await order(actorId, orderId).execute('commerce.ReturnLines')
      return recordset.map(({ claims_json, ...line }) => ({ ...line, claims: JSON.parse(claims_json || '[]') }))
    },
    async requestReturn({ actorId, orderId, data }) {
      const { recordset } = await order(actorId, orderId)
        .input('line_id', sql.UniqueIdentifier, uuid(data.lineId))
        .input('quantity', sql.Int, integer(data.quantity, 1))
        .input('revision', sql.Int, integer(data.revision, 0))
        .input('reason', sql.NVarChar(200), string(data.reason, 200).trim())
        .execute('commerce.RequestReturn')
      return recordset[0]
    },
    async returnQueue({ actorId, sellerId, state, offset, search }) {
      const { recordset } = await scoped(actorId, sellerId)
        .input('state', sql.VarChar(12), string(state, 12))
        .input('offset', sql.Int, integer(offset, 0))
        .input('search', sql.NVarChar(100), string(search, 100))
        .execute('commerce.ReturnQueue')
      return recordset
    },
    async processReturn({ actorId, sellerId, orderId, returnId, data }) {
      const { recordsets } = await scoped(actorId, sellerId)
        .input('order_id', sql.UniqueIdentifier, uuid(orderId))
        .input('return_id', sql.UniqueIdentifier, uuid(returnId))
        .input('action', sql.VarChar(12), string(data.action, 12))
        .input('note', sql.NVarChar(200), string(data.note, data.action === 'refund' ? 100 : 200).trim())
        .input('amount', sql.BigInt, data.amountKhr == null ? null : integer(data.amountKhr, 1, Number.MAX_SAFE_INTEGER))
        .execute('commerce.ProcessReturn')
      return recordsets.at(-1)[0]
    },
  }
}
