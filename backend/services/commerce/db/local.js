// Private, loopback-only development stack. Never reset an existing SQL volume.
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { openDatabase, openCache } from '../src/connection.js'
import { connection, installer, readProfile, createProfile, localFile } from './local-profile.js'

const root = fileURLToPath(new URL('../../../../', import.meta.url))
const project = 'bytebay-local'
const redisPort = '16379'
const dockerEnv = { ...process.env, SQL_PORT: connection.SQL_PORT, REDIS_PORT: redisPort }
const compose = ['compose', '-p', project, '-f', 'docker/database.yaml']

function run(command, args, env, capture = false) {
  const result = spawnSync(command, args, {
    cwd: root, env, encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
  })
  if (result.error?.code === 'ENOENT' && command === 'docker') {
    throw new Error('Docker is missing. Install Docker Desktop, start Linux containers, reopen PowerShell and run npm run db:setup.')
  }
  if (result.status !== 0) {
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

async function provision(profile) {
  Object.assign(process.env, installer(profile))
  const pool = await openDatabase()
  try {
    for (const [login, role, password] of [
      ['bb_auth', 'bytebay_auth', profile.auth],
      ['bb_commerce', 'commerce_runtime', profile.commerce],
    ]) {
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
  for (const [user, password] of [['bb_auth', profile.auth], ['bb_commerce', profile.commerce]]) {
    process.env.SQL_USER = user
    process.env.SQL_PASSWORD = password
    const restricted = await openDatabase()
    try { await restricted.request().query('SELECT 1 AS ready') } finally { await restricted.close() }
  }
  process.env.REDIS_URL = 'redis://127.0.0.1:' + redisPort
  process.env.REDIS_PASSWORD = profile.redis
  const cache = openCache()
  try {
    const pong = await cache.ping()
    if (pong !== 'PONG') throw new Error('Redis did not respond.')
  } finally { if (cache.isOpen) cache.destroy() }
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
  console.log('ByteBay is ready. SQL Server on 127.0.0.1:14333 and Redis on 127.0.0.1:16379.')
  console.log('Keep the private credentials in ' + localFile + '. Reuse npm run db:setup after pulling changes.')
}

async function services(profile) {
  const jar = 'api/target/bytebay-api.jar'
  if (!existsSync(new URL('../../../../' + jar, import.meta.url))) {
    throw new Error('Build Spring Boot first with mvn -f api/pom.xml verify using Java 21.')
  }
  run('java', ['-version'], process.env, true)
  const env = { ...process.env, ...connection, COMMERCE_PORT: '8091', COMMERCE_SECRET: randomBytes(32).toString('hex') }
  for (const key of ['SQL_USER','SQL_PASSWORD','AUTH_SQL_USER','AUTH_SQL_PASSWORD','REDIS_PASSWORD']) delete env[key]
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
  start('java', ['-jar', jar], {
    AUTH_SQL_USER: 'bb_auth', AUTH_SQL_PASSWORD: profile.auth, API_BIND: '127.0.0.1',
    API_PORT: '8090', BROWSER_COOKIE_SECURE: 'false',
  })
}

try {
  if (process.argv[2] === 'setup') await setup()
  else {
    const profile = readProfile()
    if (!profile) throw new Error('Run npm run db:setup first.')
    if (process.argv[2] === 'stop') run('docker', [...compose, 'stop', 'db', 'redis'], composeEnv(profile))
    else if (process.argv[2] === 'services') await services(profile)
    else throw new Error('Choose setup, stop or services.')
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
