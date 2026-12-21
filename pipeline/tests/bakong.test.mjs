import test from 'node:test'
import assert from 'node:assert/strict'
import { bakong, evaluate } from '../../backend/services/commerce/src/payments/bakong.js'

const row = { transaction_id: '0123456789ABCDEF1234', amount_khr: '18000',
  merchant: 'khqr@devb', expires_at: new Date(Date.now() + 900000), seconds_left: 900 }
const data = { currency: 'KHR', amount: 18000, toAccountId: row.merchant, hash: 'a'.repeat(64) }
const env = { BAKONG_MODE: 'sit', BAKONG_ACCOUNT: row.merchant, BAKONG_NAME: 'ByteBay',
  BAKONG_CITY: 'PHNOM PENH', BAKONG_TOKEN: 'fixture', BAKONG_BANK: 'Dev Bank', BAKONG_MERCHANT_ID: '123456' }

test('merchant KHQR and private verification use the same persisted lookup', async () => {
  assert.equal(bakong({}), null)
  assert.throws(() => bakong({ BAKONG_MODE: 'production' }))
  const bank = bakong(env, async (url, request) => {
    assert.equal(url, 'https://sit-api-bakong.nbc.org.kh/v1/check_transaction_by_md5')
    assert.deepEqual(JSON.parse(request.body), { md5: issued.lookup })
    assert.equal(request.redirect, 'error')
    return Response.json({ responseCode: 0, data })
  })
  const issued = await bank.issue(row)
  assert.match(issued.lookup, /^[0-9a-f]{32}$/)
  assert.match(issued.image, /^iVBOR/)
  assert.equal((await bank.check({ ...row, lookup_id: issued.lookup })).outcome, 'paid')
})

test('reject mismatches and never interpret an outage as a failed transfer', () => {
  for (const change of [{ currency: 'USD' }, { amount: 17999 }, { amount: 18000.1 },
    { hash: '' }, { toAccountId: 'another@devb' }]) {
    assert.equal(evaluate({ responseCode: 0, data: { ...data, ...change } }, row).outcome, 'review')
  }
  const pending = { responseCode: 1, errorCode: 1, data: null,
    responseMessage: 'Transaction could not be found. Please check and try again.' }
  assert.equal(evaluate(pending, row).outcome, 'pending')
  const late = { ...row, seconds_left: -121 }
  assert.equal(evaluate(pending, late).outcome, 'voided')
  assert.equal(evaluate(pending, { ...late, reviewed: true }).outcome, 'pending')
  assert.throws(() => evaluate({ ...pending, responseMessage: 'Expired token' }, late))
})
