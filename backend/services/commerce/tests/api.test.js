import { mailbox, verifyEmail, enroll, recovery } from './account-security.js'
import { storefront } from './storefront.js'
import { operations } from './operations.js'
import assert from 'node:assert/strict'
import test from 'node:test'
import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { openDatabase } from '../src/connection.js'

const secret = () => randomBytes(32).toString('hex')
const base = 'http://127.0.0.1:8090/api/v1'
async function call(path, status, token, data, key, method) {
  const response = await fetch(base + path, {
    method: method ?? (data ? 'POST' : 'GET'),
    headers: {
      ...(key && { 'Idempotency-Key': key }),
      ...(data && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: 'Bearer ' + token }),
    },
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(10000),
  })
  if (Array.isArray(status)) {
    await response.body?.cancel()
    assert.ok(status.includes(response.status), path + ' got HTTP ' + response.status)
    return response.status
  }
  assert.equal(response.status, status, path + ' got HTTP ' + response.status)
  if (status === 200) return response.json()
  await response.body?.cancel()
}

async function start(t, command, args, env, probe, expected = 401) {
  const child = spawn(command, args, { env, stdio: 'inherit' })
  t.after(() => { child.kill() })
  for (let i = 0; i < 90; i++) {
    assert.equal(child.exitCode, null, command + ' exited during startup')
    const status = await fetch(probe, { signal: AbortSignal.timeout(1500) })
      .then(async r => { await r.body?.cancel(); return r.status }).catch(() => 0)
    if (status === expected) return child
    await sleep(500)
  }
  assert.fail(command + ' did not reach protected endpoint')
}

test('Spring Security, SQL Server, commerce and Redis', { timeout: 240000 }, async t => {
  assert.equal(process.env.SQL_DATABASE, 'ByteBayTests')
  const owner = await openDatabase()
  const master = await openDatabase('master')
  t.after(async () => { await owner.close(); await master.close() })
  const query = async statement => (await owner.request().batch(statement)).recordset
  const { PATH, JAVA_HOME, SQL_HOST, SQL_PORT, SQL_DATABASE, SQL_TRUST_LOCAL_CERT,
    REDIS_URL, REDIS_PASSWORD } = process.env
  const sql = { PATH, SQL_HOST, SQL_PORT, SQL_DATABASE, SQL_TRUST_LOCAL_CERT }
  const gateway = { PATH, JAVA_HOME, SPRING_PROFILES_ACTIVE: 'gateway', BROWSER_COOKIE_SECURE: 'false' }
  const jar = ['-Xmx256m', '-jar', '../../../api/target/bytebay-api.jar']
  const workers = {}
  for (const [name, port, role] of [
    ['inventory', 8091, 'bytebay_inventory'], ['catalog', 8092, 'bytebay_catalog'],
    ['orders', 8093, 'bytebay_orders'], ['identity', 8094, 'bytebay_auth'],
  ]) {
    const login = 'bb_test_' + name
    const password = 'A1!' + secret()
    const key = secret()
    gateway[name.toUpperCase() + '_SECRET'] = key
    await master.request().batch(`CREATE LOGIN [${login}] WITH PASSWORD = '${password}'`)
    await query(`CREATE USER [${login}] FOR LOGIN [${login}]; ALTER ROLE [${role}] ADD MEMBER [${login}]`)
    if (name === 'identity') {
      await start(t, 'java', jar, { ...sql, JAVA_HOME, SPRING_PROFILES_ACTIVE: 'identity',
        AUTH_SQL_USER: login, AUTH_SQL_PASSWORD: password, IDENTITY_SECRET: key, ...await mailbox(t),
      }, 'http://127.0.0.1:8094/api/v1/auth/me', 403)
    } else {
      workers[name] = await start(t, process.execPath, [...(name === 'orders' ? ['--import', './tests/bank-fixture.js'] : []), 'src/' + name + '/server.js'], {
        ...sql, SQL_USER: login, SQL_PASSWORD: password, SERVICE_SECRET: key,
        ...(name === 'orders' && { BAKONG_MODE: 'sit', BAKONG_ACCOUNT: 'khqr@devb', BAKONG_NAME: 'ByteBay',
          BAKONG_CITY: 'PHNOM PENH', BAKONG_TOKEN: 'fixture', BAKONG_BANK: 'Dev Bank', BAKONG_MERCHANT_ID: '123456' }),
        ...(name === 'inventory' && { REDIS_URL, REDIS_PASSWORD }),
      }, 'http://127.0.0.1:' + port + '/internal/ready')
    }
  }
  await start(t, 'java', jar, gateway, base + '/auth/me')
  await call('/ready', 204)
  const post = key => fetch('http://127.0.0.1:8092/internal/checkout', {
    method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: '{}',
  })
  assert.equal((await post(gateway.ORDERS_SECRET)).status, 401)
  assert.equal((await post(gateway.CATALOG_SECRET)).status, 404)
  const [rights] = await query(`EXECUTE AS USER='bb_test_catalog';
    SELECT ISNULL(HAS_PERMS_BY_NAME('commerce.Checkout','OBJECT','EXECUTE'),0) AS unauthorized;
    REVERT;`)
  assert.equal(rights.unauthorized, 0)

  const user = { email: 'shopper@example.test', password: secret() }
  const credentials = { ...user, displayName: 'Shopper' }
  await call('/auth/register', 400, null, { ...credentials, role: 'manager' })
  await call('/auth/register', 204, null, credentials)
  await call('/auth/register', 204, null, { ...credentials, password: secret() })
  await call('/auth/login', 401, null, { ...user, password: 'wrong' })
  let { accessToken: token, expiresIn } = await call('/auth/login', 200, null, user)
  assert.equal(expiresIn, 1800)
  await verifyEmail(call, token, user.email)
  const profile = await call('/auth/me', 200, token)
  assert.deepEqual(profile.inventorySellers, [])
  assert.equal(profile.email, user.email)
  assert.equal(profile.displayName, 'Shopper')
  const [ids] = await query(`
    SELECT a.id AS buyer, s.id AS seller FROM commerce.accounts a CROSS JOIN commerce.sellers s
    WHERE a.email='buyer@example.test' AND s.name='Circuit Hub'`)
  const orders = '/orders?actorId=' + ids.buyer
  assert.deepEqual(await call(orders, 200, token), [])
  await query(`UPDATE commerce.orders SET customer_id = (
    SELECT id FROM commerce.accounts WHERE email='shopper@example.test'
  ) WHERE reference='BB-7291'`)
  const own = await call(orders, 200, token)
  assert.deepEqual(own.map(order => order.reference), ['BB-7291'])
  assert.equal(own[0].status, 'Returned')
  assert.equal(own[0].filtered_count, 1)
  assert.deepEqual(await call('/orders?view=Active', 200, token), [])
  assert.equal((await call('/orders?view=Returns', 200, token)).length, 1)
  await call('/orders?view=Invalid', 400, token)
  await call('/orders?limit=101', 400, token)
  await call('/orders?offset=-1', 400, token)
  assert.equal((await call('/orders?limit=1&view=Returns', 200, token))[0].filtered_count, 1)
  assert.deepEqual(await call('/orders?limit=1&offset=1&view=Returns', 200, token), [])
  await query(`INSERT commerce.saved_items (account_id,sku_id)
    SELECT a.id,s.id FROM commerce.accounts a CROSS JOIN commerce.skus s
    WHERE a.email='buyer@example.test' AND s.code='NB-14'`)
  assert.deepEqual(await call('/saved-items?actorId=' + ids.buyer, 200, token), [])
  const path = '/sellers/' + ids.seller
  await call(path + '/stock-summary', 403, token)
  await call(path + '/inventory', 403, token)
  await query(`INSERT commerce.seller_roles(seller_id, account_id, role_name)
    SELECT s.id,a.id,'inventory' FROM commerce.sellers s CROSS JOIN commerce.accounts a
    WHERE a.email='shopper@example.test' AND s.name='Circuit Hub'`)
  const factor = await enroll(call, user, token, path)
  token = factor.accessToken
  assert.deepEqual((await call('/auth/me', 200, token)).inventorySellers.map(s => s.name), ['Circuit Hub'])
  const [summary] = await call(path + '/stock-summary', 200, token)
  assert.equal(summary.positions, 2)
  assert.equal(summary.low_stock, 1)
  assert.equal(summary.out_of_stock, 1)
  assert.equal(Number(summary.available), 3)
  const rows = await call(path + '/inventory?search=nb-14&limit=1', 200, token)
  assert.deepEqual(rows.map(row => row.sku), ['NB-14'])
  await call(path + '/inventory?limit=101', 400, token)
  await call(path + '/incoming', 200, token)
  await call('/insights', 401)
  await call('/insights?days=8', 400, token)
  const summaryDays = await call('/insights?days=30', 200, token)
  assert.equal(summaryDays.length, 30)
  assert.equal(new Set(summaryDays.map(r => r.day_key)).size, 30)
  assert.ok(summaryDays.every(r => r.paid_khr === '0'))
  assert.equal((await call(path + '/insights?warehouse=' + summary.warehouse_id, 200, token)).length, 7)
  const alerts = await call(path + '/notifications?unread=true', 200, token)
  assert.ok(alerts.some(r => r.kind === 'empty') && alerts.some(r => r.kind === 'low'))
  const receipt = { ids: [alerts[0].notice_key] }
  await call(path + '/notifications/read', 400, token, { ids: [] })
  assert.equal((await call(path + '/notifications/read', 200, token, receipt)).acknowledged, 1)
  assert.equal((await call(path + '/notifications/read', 200, token, receipt)).acknowledged, 0)
  assert.ok((await call(path + '/notifications?unread=true', 200, token)).every(r => r.notice_key !== receipt.ids[0]))
  await t.test('Product, purchasing and stock commands', () => operations(call, query, token, path))
  await query(`DELETE FROM commerce.seller_roles WHERE account_id = (
    SELECT id FROM commerce.accounts WHERE email='shopper@example.test')`)
  await call(path + '/inventory?search=nb-14&limit=1', 403, token)
  await call(path + '/insights', 403, token)
  await call(path + '/notifications', 403, token)
  await call(path + '/notifications/read', 403, token, receipt)
  await t.test('Catalog, shopping lists, checkout and cancellation', () => storefront(call, query, token, ids))
  await call('/auth/logout', 204, token, {})
  await call('/auth/me', 401, token)
  await t.test('Reset revokes sessions and retains MFA until offline recovery', () =>
    recovery(call, query, ids.seller, user, factor.recoveryKey))
  // Keep the independent expiration and throttling scenarios in their own window.
  await query('DELETE FROM commerce.auth_windows')
  const again = await call('/auth/login', 200, null, user)
  await query("UPDATE commerce.access_sessions SET expires_at = DATEADD(minute,-1,SYSUTCDATETIME())")
  await call('/auth/me', 401, again.accessToken)
  const last = await call('/auth/login', 200, null, user)
  await query("UPDATE commerce.accounts SET disabled_at=SYSUTCDATETIME() WHERE email='shopper@example.test'")
  await call('/auth/me', 401, last.accessToken)
  await call('/auth/login', 401, null, user)
  await query("UPDATE commerce.accounts SET disabled_at=NULL WHERE email='shopper@example.test'")
  await call('/auth/me', 401, last.accessToken)

  // Exercise the actual per-email window, including case normalization.
  const invalid = { email: 'unknown@example.test', password: secret() }
  for (let i = 0; i < 10; i++) await call('/auth/login', 401, null, invalid)
  await call('/auth/login', 429, null, { ...invalid, email: invalid.email.toUpperCase() })
  await call('/auth/login', 200, null, user)

  if (process.env.CHROME_BIN) {
    const { browserAccounts } = await import('../../../../pipeline/browser.mjs')
    await t.test('React web and admin account flows', t => browserAccounts(t, query))
  }

  await t.test('orders outage affects readiness but leaves public browsing available', async () => {
    const stopped = new Promise(resolve => workers.orders.once('exit', resolve))
    workers.orders.kill()
    await stopped
    await call('/ready', 503)
    await call('/catalog', 200)
    const { accessToken } = await call('/auth/login', 200, null, user)
    await call('/orders', 503, accessToken)
  })
})
