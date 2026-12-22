import assert from 'node:assert/strict'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { createHmac, randomBytes } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'

// Disposable loopback inbox. Exercise real SMTP delivery without provider credentials.
const codes = new Map()
export async function mailbox(t) {
  const server = createServer(socket => {
    let input = '', recipient, body = null
    socket.setEncoding('utf8')
    socket.write('220 test.local ESMTP\r\n')
    socket.on('data', chunk => {
      input += chunk
      while (input.includes('\r\n')) {
        const at = input.indexOf('\r\n')
        const line = input.slice(0, at)
        input = input.slice(at + 2)
        if (body !== null) {
          if (line !== '.') { body.push(line); continue }
          const code = body.find(s => /^[0-9]{8}$/.test(s))
          if (code) codes.set(recipient, code)
          body = null
        } else if (line.startsWith('RCPT TO:')) recipient = line.match(/<([^>]+)>/)[1]
        else if (line === 'DATA') { body = []; socket.write('354 Send mail\r\n'); continue }
        else if (line === 'QUIT') { socket.end('221 Bye\r\n'); return }
        socket.write('250 OK\r\n')
      }
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  return { MAIL_LOCAL: 'true', MAIL_HOST: '127.0.0.1', MAIL_PORT: String(server.address().port),
    MAIL_FROM: 'accounts@bytebay.test', AUTH_DATA_KEY: randomBytes(32).toString('hex') }
}

export async function readCode(email) {
  for (let n = 0; n < 100 && !codes.has(email); n++) await sleep(60)
  const code = codes.get(email)
  codes.delete(email)
  assert.ok(code, 'Email code did not arrive')
  return code
}

// Independent test client for the same Base32 setup value a phone receives.
export function phoneCode(secret, offset = 0) {
  assert.match(secret, /^[A-Z2-7]{32}$/)
  const bits = [...secret].map(ch => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(ch).toString(2).padStart(5,'0')).join('')
  const key = Buffer.from(bits.match(/.{8}/g).map(byte => parseInt(byte,2)))
  const time = Buffer.alloc(8)
  time.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000) + offset))
  const hash = createHmac('sha1', key).update(time).digest()
  return String((hash.readUInt32BE(hash[19] & 15) & 0x7fffffff) % 1000000).padStart(6, '0')
}

export async function verifyEmail(call, token, email) {
  await call('/orders', 403, token)
  await call('/auth/email/send', 204, token, {})
  const code = await readCode(email)
  await call('/auth/email/verify', 400, token, { code: code === '00000000' ? '11111111' : '00000000' })
  await call('/auth/email/verify', 204, token, { code })
  await call('/auth/email/verify', 400, token, { code })
  assert.equal((await call('/auth/me', 200, token)).emailVerified, true)
}

export async function enroll(call, user, token, path) {
  await call(path + '/inventory', 403, token)
  const profile = await call('/auth/me', 200, token)
  assert.equal(profile.staff, true)
  assert.deepEqual(profile.inventorySellers, [])
  const setup = await call('/auth/mfa/setup', 200, token, {})
  const code = phoneCode(setup.secret)
  const result = await call('/auth/mfa/confirm', 200, token, { code })
  assert.match(result.recoveryKey, /^[0-9a-f]{32}$/)
  assert.ok(result.accessToken && result.accessToken !== token)
  await call('/auth/me', 401, token)
  const second = (await call('/auth/login', 200, null, user)).accessToken
  await call('/auth/mfa/setup', 403, second, {})
  await call('/auth/mfa/confirm', 400, second, { code })
  await call(path + '/inventory', 403, second)
  await call('/auth/logout', 204, second, {})
  return result
}

export async function recovery(call, query, seller, user, recoveryKey) {
  const password = randomBytes(24).toString('hex')
  const old = (await call('/auth/login', 200, null, user)).accessToken
  await call('/auth/forgot', 204, null, { email: 'missing-account@example.test' })
  await call('/auth/forgot', 204, null, { email: user.email })
  const code = await readCode(user.email)
  await call('/auth/forgot', 429, null, { email: user.email })
  const data = { email: user.email, code, password }
  await call('/auth/reset', 400, null, { ...data, password: 'short' })
  const reset = () => call('/auth/reset', [204,400], null, data)
  assert.deepEqual((await Promise.all([reset(),reset()])).sort(), [204,400])
  await call('/auth/me', 401, old)
  await call('/auth/login', 401, null, user)
  user.password = password
  const fresh = (await call('/auth/login', 200, null, user)).accessToken
  assert.equal((await call('/auth/me', 200, fresh)).mfaEnrolled, true)
  await query(`INSERT commerce.seller_roles(seller_id,account_id,role_name)
    SELECT '${seller}',id,'inventory' FROM commerce.accounts WHERE email='shopper@example.test'`)
  await call('/sellers/' + seller + '/inventory', 403, fresh)
  await call('/auth/mfa/recover', 400, fresh, { code: '0'.repeat(32) })
  await call('/auth/mfa/recover', 204, fresh, { code: recoveryKey })
  await call('/auth/me', 401, fresh)
  await query("DELETE commerce.seller_roles WHERE account_id=(SELECT id FROM commerce.accounts WHERE email='shopper@example.test')")
}
