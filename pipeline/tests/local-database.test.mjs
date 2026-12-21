import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createProfile, readProfile, migrationEnvironment } from '../../backend/services/commerce/db/local-profile.js'

test('never overwrite generated credentials or expose invalid file content', t => {
  const temp = mkdtempSync(join(tmpdir(), 'bytebay-test-'))
  t.after(() => rmSync(temp, { recursive: true, force: true }))
  const file = join(temp, 'test.json')
  assert.equal(readProfile(file), null)
  const profile = createProfile(file)
  assert.equal(new Set(Object.values(profile)).size, 4)
  assert.throws(() => createProfile(file), { code: 'EEXIST' })
  assert.deepEqual(readProfile(file), profile)
  const env = migrationEnvironment({}, () => readProfile(file))
  assert.equal(env.SQL_HOST, '127.0.0.1')
  assert.equal(env.SQL_PORT, '14333')
  assert.equal(env.SQL_PASSWORD, profile.installer)
  writeFileSync(file, 'private malformed data')
  assert.throws(() => readProfile(file), err => !err.message.includes('private malformed data'))
})

test('explicit SQL settings never inherit local secrets', () => {
  const noFallback = () => assert.fail('unexpected credential lookup')
  for (const env of [{ SQL_HOST: 'external' }, { SQL_USER: 'someone' }, { sql_port: '1234' }]) {
    assert.throws(() => migrationEnvironment(env, noFallback), /SQL_USER and SQL_PASSWORD/)
  }
  assert.deepEqual(migrationEnvironment({ SQL_USER: 'test', SQL_PASSWORD: 'fake' }, noFallback), {})
  assert.throws(() => migrationEnvironment({}, () => null), /npm run db:setup/)
})

test('local Redis check waits for authentication before issuing PING and closes the socket', async t => {
  const { createServer } = await import('node:net')
  const { once } = await import('node:events')
  const { verifyRedis } = await import('../../backend/services/commerce/db/verify-redis.js')
  let authenticated = false
  let checked = false
  const server = createServer(socket => {
    socket.on('data', bytes => {
      const message = bytes.toString()
      if (message.includes('PING')) {
        checked = authenticated
        socket.write('+PONG\r\n')
      } else {
        const commands = message.split('\r\n').filter(line => line.startsWith('*')).length
        setTimeout(() => {
          authenticated = message.includes('AUTH')
          socket.write('+OK\r\n'.repeat(commands))
        }, 25)
      }
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  await verifyRedis(server.address().port, 'example')
  assert.equal(checked, true)
})

test('SQL passwords are stable across restarts and distinct per service and installation', async () => {
  const { servicePasswords } = await import('../../backend/services/commerce/db/local-profile.js')
  const profile = { installer: 'test-install' }
  const credentials = servicePasswords(profile)
  assert.deepEqual(credentials, servicePasswords({ ...profile }))
  assert.equal(new Set(Object.values(credentials)).size, 3)
  for (const name of ['inventory', 'catalog', 'orders']) {
    assert.match(credentials[name], /^Bb1![0-9a-f]{64}$/)
    assert.notEqual(credentials[name], servicePasswords({ installer: 'other' })[name])
  }
})
