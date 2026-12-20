// Only run with the disposable local stack created by the CI workflow.
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'

const base = 'http://127.0.0.1:8090/api/v1'
for (const port of [8090, 5173, 5174]) {
  for (const [path, expected] of [
    ['/ready', 204], ['/catalog?limit=12&offset=0&sort=newest', 200],
    ['/catalog/options', 200], ['/auth/me', 401],
  ]) {
    const response = await fetch(base.replace('8090', String(port)) + path, {
      signal: AbortSignal.timeout(10000),
    })
    await response.body?.cancel()
    assert.equal(response.status, expected, port + ' ' + path + ' failed')
  }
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
