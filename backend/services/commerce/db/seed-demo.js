// Only invoked by npm run db:seed-demo, never automatically by migration or
// server startup. The CLI is locked to the generated loopback dev profile.
import sql from 'mssql'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { readProfile, installer } from './local-profile.js'
import { openDatabase } from '../src/connection.js'
import { DEMO_SELLER, DEMO_SELLER_ID, demoProducts } from './demo-catalog.js'

export function demoEnvironment(env = process.env, load = readProfile) {
  if (Object.keys(env).some(key => key.toUpperCase().startsWith('SQL_'))) {
    throw new Error('Demo seed is local-only. Run it in a fresh terminal without custom SQL_ settings.')
  }
  const profile = load()
  if (!profile) throw new Error('Run npm run dev or npm run db:setup first.')
  return installer(profile)
}

export async function seedDemo(pool, managerEmail = null) {
  const statement = await readFile(new URL('./seed-demo.sql', import.meta.url), 'utf8')
  const result = await pool.request()
    .input('demo_seller', sql.UniqueIdentifier, DEMO_SELLER_ID)
    .input('demo_name', sql.NVarChar(128), DEMO_SELLER)
    .input('manager_email', sql.NVarChar(320), managerEmail)
    .input('catalog', sql.NVarChar(sql.MAX), JSON.stringify(demoProducts))
    .query(statement)
  return result.recordsets.at(-1)[0]
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let pool
  try {
    const args = process.argv.slice(2)
    if (args.some(arg => !arg.startsWith('--manager=')) || args.length > 1) {
      throw new Error('Usage: npm run db:seed-demo -- [--manager=registered-email]')
    }
    const managerEmail = args[0]?.slice('--manager='.length).trim() || null
    if (args.length && (!managerEmail || managerEmail.length > 320 || !managerEmail.includes('@'))) {
      throw new Error('Provide the email of an existing local customer account.')
    }
    Object.assign(process.env, demoEnvironment())
    pool = await openDatabase()
    const { created, total } = await seedDemo(pool, managerEmail)
    console.log(`Demo catalog: ${created} new listings, ${total} total. Refresh /shop and choose All products.`)
    if (managerEmail) console.log('The chosen local account can manage the demo seller after refreshing its session.')
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  } finally {
    await pool?.close()
  }
}
