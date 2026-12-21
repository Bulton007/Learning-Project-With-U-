// Loaded only by the disposable HTTP integration test, never shipped in the image.
import assert from 'node:assert/strict'
assert.equal(process.env.SQL_DATABASE, 'ByteBayTests')
globalThis.fetch = async (url, options) => {
  assert.equal(url, 'https://sit-api-bakong.nbc.org.kh/v1/check_transaction_by_md5')
  assert.equal(options.headers.Authorization, 'Bearer fixture')
  const { md5 } = JSON.parse(options.body)
  assert.match(md5, /^[a-f0-9]{32}$/)
  return Response.json({ responseCode: 0, data: {
    toAccountId: 'khqr@devb', amount: 18000, currency: 'KHR', hash: '1'.repeat(64),
  } })
}
