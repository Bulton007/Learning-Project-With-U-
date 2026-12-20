import { readFile, readdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import sql from 'mssql'
import { migrationEnvironment } from './local-profile.js'
import { openDatabase } from '../src/connection.js'

const directory = new URL('./migrations/', import.meta.url)

export async function migrate(pool) {
  const files = (await readdir(directory)).filter(f => /^\d{3}_\w+\.sql$/.test(f)).sort()
  const tx = pool.transaction()
  await tx.begin()
  try {
    await tx.request().batch(`
      DECLARE @rc int;
      EXEC @rc = sys.sp_getapplock @Resource = 'ByteBay.migrations',
        @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 15000;
      IF @rc < 0 THROW 51005, 'Could not acquire migration lock.', 1;
      IF SCHEMA_ID(N'commerce') IS NULL EXEC(N'CREATE SCHEMA commerce AUTHORIZATION dbo');
      IF OBJECT_ID(N'commerce.schema_migrations', N'U') IS NULL
        CREATE TABLE commerce.schema_migrations (
          filename varchar(128) PRIMARY KEY,
          applied_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME()
        );`)
    const { recordset } = await tx.request().query('SELECT filename FROM commerce.schema_migrations')
    const applied = new Set(recordset.map(row => row.filename))
    for (const filename of files) {
      if (applied.has(filename)) continue
      const source = await readFile(new URL(filename, directory), 'utf8')
      for (const batch of source.split(/^\s*GO\s*$/gim)) {
        if (batch.trim()) await tx.request().batch(batch)
      }
      await tx.request().input('file', sql.VarChar(128), filename)
        .query('INSERT INTO commerce.schema_migrations (filename) VALUES (@file)')
    }
    await tx.commit()
  } catch (error) {
    await tx.rollback().catch(() => {})
    throw error
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    Object.assign(process.env, migrationEnvironment(process.env))
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
  const name = process.env.SQL_DATABASE || 'ByteBay'
  if (!/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(name) || /^(master|tempdb|model|msdb)$/i.test(name)) {
    throw new Error('Choose a dedicated database name')
  }
  if (process.argv.includes('--create')) {
    const master = await openDatabase('master')
    try {
      await master.request().batch(`IF DB_ID(N'${name}') IS NULL CREATE DATABASE [${name}]`)
    } finally { await master.close() }
  }
  const pool = await openDatabase(name)
  try {
    await migrate(pool)
    console.log('Commerce migrations applied to', name)
  } finally { await pool.close() }
}
