import { createHmac, randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const localFile = join(homedir(), '.bytebay', 'local-sql.json')
const keys = ['installer', 'auth', 'commerce', 'redis']
const generate = () => 'Bb1!' + randomBytes(30).toString('hex')

export function readProfile(file = localFile) {
  let raw
  try {
    raw = readFileSync(file, 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT') return null
    throw err
  }
  let data
  try { data = JSON.parse(raw) } catch { /* Never print the file contents. */ }
  if (!keys.every(key => typeof data?.[key] === 'string' && /^Bb1![a-f0-9]{60}$/.test(data[key]))) {
    throw new Error('Invalid local database credentials. Restore the existing file at ' + file)
  }
  return data
}

export function createProfile(file = localFile) {
  const data = Object.fromEntries(keys.map(key => [key, generate()]))
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  writeFileSync(file, JSON.stringify(data), { mode: 0o600, flag: 'wx' })
  return data
}

export const connection = {
  SQL_HOST: '127.0.0.1', SQL_PORT: '14333', SQL_DATABASE: 'ByteBay', SQL_TRUST_LOCAL_CERT: 'true',
}

export function installer(profile) {
  return { ...connection, SQL_USER: 'sa', SQL_PASSWORD: profile.installer }
}

// An explicitly configured database must never silently inherit local credentials.
export function migrationEnvironment(env, load = readProfile) {
  if (env.SQL_USER && env.SQL_PASSWORD) return {}
  if (!Object.keys(env).some(key => key.toUpperCase().startsWith('SQL_'))) {
    const profile = load()
    if (profile) return installer(profile)
  }
  throw new Error('Missing SQL credentials. For a new local database run npm run db:setup from the repository root. For your own SQL Server set SQL_USER and SQL_PASSWORD in this terminal.')
}

// Derive stable, separate SQL passwords without replacing a previous installation's file.
export function servicePasswords(profile) {
  return Object.fromEntries(['catalog', 'inventory', 'orders'].map(name => [
    name, 'Bb1!' + createHmac('sha256', profile.installer).update('bytebay:sql:' + name).digest('hex'),
  ]))
}
