import sql from 'mssql'
import { integer, requests, string, uuid } from '../parameters.js'

export function payments(pool, bank) {
  const { actor } = requests(pool)
  async function history({ actorId, sellerId, state, search, offset = 0, limit = 20 }) {
    const { recordset } = await actor(actorId)
      .input('seller_id', sql.UniqueIdentifier, sellerId == null ? null : uuid(sellerId))
      .input('state', sql.VarChar(16), string(state, 16))
      .input('search', sql.NVarChar(100), string(search, 100))
      .input('offset', sql.Int, integer(offset, 0))
      .input('limit', sql.Int, integer(limit, 1, 100))
      .execute('commerce.PaymentHistory')
    return recordset
  }

  async function processOne(orderId, actorId, sellerId, worker) {
    async function read(peek = false) {
      const { recordset } = await pool.request()
        .input('actor_id', sql.UniqueIdentifier, actorId)
        .input('seller_id', sql.UniqueIdentifier, sellerId)
        .input('order_id', sql.UniqueIdentifier, orderId)
        .input('worker', sql.Bit, worker)
        .input('peek', sql.Bit, peek)
        .execute('commerce.OpenQr')
      if (!recordset.length) throw Object.assign(new Error('No QR payment'), { number: 51003 })
      return recordset[0]
    }
    async function resolve(row, { outcome, image, lookup, hash }) {
      await pool.request().input('order_id', sql.UniqueIdentifier, orderId)
        .input('transaction_id', sql.VarChar(20), row.transaction_id)
        .input('amount', sql.BigInt, Number(row.amount_khr))
        .input('outcome', sql.VarChar(12), outcome)
        .input('image', sql.VarChar(sql.MAX), image ?? null)
        .input('lookup', sql.Char(32), lookup ?? null)
        .input('bank_hash', sql.Char(64), hash ?? null)
        .execute('commerce.ResolveQr')
    }
    let row = await read()
    if (row.status === 'pending' && row.claimed) {
      let result
      if (!row.issued_at && row.seconds_left <= 0) result = { outcome: 'voided' }
      else if (!bank || row.provider !== bank.mode || row.merchant !== bank.account) {
        throw new Error('Bakong configuration changed')
      } else if (!row.issued_at && !worker && !sellerId) {
        result = await bank.issue(row)
      } else if (row.issued_at) {
        try {
          result = await bank.check(row)
        } catch {
          if (row.seconds_left > 0) throw new Error('Verification unavailable')
          result = { outcome: 'review' }
        }
      }
      if (result && result.outcome !== 'pending') {
        try {
          await resolve(row, result)
        } catch (error) {
          if (![2601, 2627].includes(error.number)) throw error
          await resolve(row, { outcome: 'review' })
        }
        if (!worker) row = await read(true)
      }
    }
    if (worker) return
    const { order_id, reference, transaction_id, status, expires_at, provider, reviewed,
      seconds_left, amount_khr, qr_image, bank_hash } = row
    const summary = { order_id, reference, transaction_id, provider, status, expires_at, reviewed, bank_hash }
    if (sellerId) return summary
    return { ...summary, amount_khr,
      image: status === 'pending' && seconds_left > 0 && !reviewed ? qr_image : null }
  }

  return {
    history,
    verify: ({ actorId, sellerId, orderId }) =>
      processOne(uuid(orderId), uuid(actorId), sellerId == null ? null : uuid(sellerId), false),
    async reconcile() {
      const { recordset } = await pool.request().execute('commerce.DueQr')
      // Bound concurrency and isolate failures between orders.
      for (let i = 0; i < recordset.length; i += 5) {
        const checks = await Promise.allSettled(recordset.slice(i, i + 5)
          .map(row => processOne(row.order_id, null, null, true)))
        if (checks.some(r => r.status === 'rejected')) console.warn('Bakong check deferred')
      }
    },
  }
}
