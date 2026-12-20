// Only run with the disposable local stack created by the CI workflow.
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'

const base = 'http://127.0.0.1:8090/api/v1'
for (let i = 0; i < 90; i++) {
  const status = await fetch(base + '/catalog', { signal: AbortSignal.timeout(3000) })
    .then(async r => { await r.body?.cancel(); return r.status }).catch(() => 0)
  if (status === 200) break
  if (i === 89) assert.fail('Local catalog unavailable')
  await sleep(1000)
}
const customer = { email: randomUUID() + '@example.test', password: randomBytes(24).toString('hex') }
for (const [action, data, expected] of [['register', { ...customer, displayName: 'CI' }, 204], ['login', customer, 200]]) {
  const response = await fetch(base + '/auth/' + action, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    signal: AbortSignal.timeout(12000),
  })
  await response.body?.cancel()
  assert.equal(response.status, expected, action + ' failed')
}
console.log('Local stack served the catalog, registration and sign-in.')
