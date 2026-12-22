// Private, loopback-only development stack. Never reset an existing SQL volume.
import { spawn, spawnSync } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { createHmac, randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { verifyRedis } from './verify-redis.js'
import { openDatabase } from '../src/connection.js'
import { connection, installer, servicePasswords, readProfile, createProfile, localFile } from './local-profile.js'

const root = fileURLToPath(new URL('../../../../', import.meta.url))
const project = 'bytebay-local'
const redisPort = '16379'
const dockerEnv = { ...process.env, SQL_PORT: connection.SQL_PORT, REDIS_PORT: redisPort }
const compose = ['compose', '-p', project, '-f', 'docker/database.yaml']

const stack = [...compose, '-f', 'docker/services.yaml']

function run(command, args, env, capture = false) {
  const result = spawnSync(command, args, {
    cwd: root, env, encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
  })
  if (result.error?.code === 'ENOENT' && command === 'docker') {
    throw new Error('Docker is missing. Install Docker Desktop, start Linux containers, reopen PowerShell and run npm run db:setup.')
  }
  if (result.status !== 0) {
    if (args.includes('docker/services.yaml')) {
      throw new Error('Service startup or shutdown failed. Check the Docker output above and ensure port 8090 is free for ByteBay.')
    }
    throw new Error(command === 'docker'
      ? 'Docker failed. Start Docker Desktop in Linux container mode, check docker info and docker compose version, and verify ports 14333 and 16379 are free.'
      : 'Could not apply migrations. Check the preceding SQL Server error.')
  }
  return result.stdout?.trim()
}

async function license() {
  if (process.env.ACCEPT_EULA === 'Y') return
  console.log('Local development uses SQL Server 2022 Developer. Review Microsoft’s license at https://aka.ms/useterms')
  if (process.stdin.isTTY) {
    const prompt = createInterface({ input: process.stdin, output: process.stdout })
    try {
      const answer = await prompt.question('Do you accept the SQL Server license for this local setup? [y/N] ')
      if (/^y(es)?$/i.test(answer.trim())) return
    } finally { prompt.close() }
  }
  throw new Error('Setup stopped before creating local services. License acceptance is required.')
}

function composeEnv(profile) {
  return { ...dockerEnv, ACCEPT_EULA: 'Y', SQL_PASSWORD: profile.installer, REDIS_PASSWORD: profile.redis }
}

// Reuse a domain-separated local encryption key across restarts and upgrades.
function dataKey(profile) {
  return createHmac('sha256', profile.installer).update('bytebay:auth:data:v1').digest('hex')
}

function stackEnv(profile) {
  const env = { ...composeEnv(profile), AUTH_SQL_PASSWORD: profile.auth, AUTH_DATA_KEY: dataKey(profile) }
  for (const [name, value] of Object.entries(servicePasswords(profile))) {
    env[name.toUpperCase() + '_SQL_PASSWORD'] = value
  }
  for (const name of ['IDENTITY', 'CATALOG', 'INVENTORY', 'ORDERS']) {
    env[name + '_SECRET'] = randomBytes(32).toString('hex')
  }
  return env
}

async function provision(profile) {
  const accounts = [
    ['bb_auth', 'bytebay_auth', profile.auth],
    ['bb_commerce', 'commerce_runtime', profile.commerce],
    ...Object.entries(servicePasswords(profile)).map(([name, value]) => ['bb_' + name, 'bytebay_' + name, value]),
  ]
  Object.assign(process.env, installer(profile))
  const pool = await openDatabase()
  try {
    for (const [login, role, password] of accounts) {
      // Login and role names are constants. Bind and quote the password on the
      // server. Never reset an existing login, even on a repeated setup.
      await pool.request().input('secret', password).query(`
        IF SUSER_ID('${login}') IS NULL
        BEGIN
          DECLARE @statement nvarchar(max)=N'CREATE LOGIN [${login}] WITH PASSWORD=' + QUOTENAME(@secret, '''');
          EXEC sys.sp_executesql @statement;
        END;
        IF USER_ID('${login}') IS NULL CREATE USER [${login}] FOR LOGIN [${login}];
        IF IS_ROLEMEMBER('${role}','${login}')=0 ALTER ROLE [${role}] ADD MEMBER [${login}];
      `)
    }
  } finally { await pool.close() }
  for (const [user, , password] of accounts) {
    process.env.SQL_USER = user
    process.env.SQL_PASSWORD = password
    const restricted = await openDatabase()
    try { await restricted.request().query('SELECT 1 AS ready') } finally { await restricted.close() }
  }
  await verifyRedis(Number(redisPort), profile.redis)
}

async function setup() {
  const engine = run('docker', ['info', '--format', '{{.OSType}}'], dockerEnv, true)
  if (engine !== 'linux') throw new Error('Switch Docker Desktop to Linux containers.')
  run('docker', ['compose', 'version'], dockerEnv, true)
  await license()
  let profile = readProfile()
  if (!profile) {
    const volumes = run('docker', ['volume', 'ls', '--filter', 'name=^bytebay-local_bytebay_sqlserver$', '--quiet'], dockerEnv, true)
    if (volumes) throw new Error('Existing local SQL volume found. Restore ' + localFile + ' before continuing.')
    profile = createProfile()
  }
  run('docker', [...compose, 'up', '-d', '--wait', '--wait-timeout', '240', 'db', 'redis'], composeEnv(profile))
  run(process.execPath, ['backend/services/commerce/db/migrate.js', '--create'], { ...process.env, ...installer(profile) })
  await provision(profile)
  console.log('Database ready. SQL Server on 127.0.0.1:14333 and Redis on 127.0.0.1:16379.')
  console.log('Keep the private credentials in ' + localFile + '. Reuse npm run db:setup after pulling changes.')
  return profile
}

async function up() {
  const env = stackEnv(await setup())
  run('docker', [...stack, 'up', '-d', 'mailpit'], env)
  console.log('Local email inbox for verification and recovery at http://127.0.0.1:8025')
  run('docker', [...stack, 'build', 'identity', 'inventory'], env)
  run('docker', [...stack, 'up', '-d', '--no-build', '--pull', 'never', '--no-deps',
    'identity', 'inventory', 'catalog', 'orders', 'gateway'], env)
  console.log('Waiting for identity, inventory, catalog and orders...')
  const base = 'http://127.0.0.1:8090/api/v1'
  const deadline = Date.now() + 120000
  while (Date.now() < deadline) {
    const status = await fetch(base + '/ready', { redirect: 'error', signal: AbortSignal.timeout(5000) })
      .then(async r => { await r.body?.cancel(); return r.status }).catch(() => 0)
    if (status === 204) {
      console.log('ByteBay API ready at ' + base)
      return
    }
    await sleep(1500)
  }
  run('docker', [...stack, 'ps', '-a'], env)
  throw new Error('API unavailable on port 8090 after two minutes. Check Docker Desktop logs for bytebay-local.')
}

async function services(profile) {
  const jar = 'api/target/bytebay-api.jar'
  if (!existsSync(new URL('../../../../' + jar, import.meta.url))) {
    throw new Error('Build Spring Boot first with mvn -f api/pom.xml verify using Java 21.')
  }
  run('java', ['-version'], process.env, true)
  const env = { ...process.env, ...connection, COMMERCE_PORT: '8091', COMMERCE_SECRET: randomBytes(32).toString('hex') }
  for (const key of ['SQL_USER','SQL_PASSWORD','AUTH_SQL_USER','AUTH_SQL_PASSWORD','REDIS_PASSWORD']) delete env[key]
  if (!process.env.MAIL_HOST) {
    run('docker', [...stack, 'up', '-d', 'mailpit'], stackEnv(profile))
    console.log('Local email inbox at http://127.0.0.1:8025')
  }
  const children = []
  const stop = () => { for (const child of children) if (child.exitCode === null) child.kill() }
  function start(command, args, settings) {
    const child = spawn(command, args, { cwd: root, env: { ...env, ...settings }, stdio: 'inherit' })
    children.push(child)
    child.once('error', () => { console.error('Unable to start ' + command); process.exitCode = 1; stop() })
    child.once('exit', code => { if (code) process.exitCode = code; stop() })
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  start(process.execPath, ['backend/services/commerce/src/server.js'], {
    SQL_USER: 'bb_commerce', SQL_PASSWORD: profile.commerce,
    REDIS_URL: 'redis://127.0.0.1:' + redisPort, REDIS_PASSWORD: profile.redis,
  })
  for (const key of Object.keys(env)) if (key.startsWith('BAKONG_')) delete env[key]
  start('java', ['-jar', jar], {
    AUTH_DATA_KEY: dataKey(profile),
    ...(!process.env.MAIL_HOST && { MAIL_LOCAL: 'true', MAIL_HOST: '127.0.0.1', MAIL_PORT: '1025', MAIL_FROM: 'accounts@bytebay.test' }),
    AUTH_SQL_USER: 'bb_auth', AUTH_SQL_PASSWORD: profile.auth, API_BIND: '127.0.0.1',
    API_PORT: '8090', BROWSER_COOKIE_SECURE: 'false',
  })
}

try {
  if (process.argv[2] === 'setup') await setup()
  else if (process.argv[2] === 'up') await up()
  else {
    const profile = readProfile()
    if (!profile) throw new Error('Run npm run db:setup first.')
    if (process.argv[2] === 'stop') run('docker', [...stack, 'stop'], stackEnv(profile))
    else if (process.argv[2] === 'services') await services(profile)
    else throw new Error('Choose setup, up, stop or services.')
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
