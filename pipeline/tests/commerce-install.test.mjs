import assert from 'node:assert/strict'
import test from 'node:test'

// A fresh root npm ci must resolve mssql and redis before any SQL credentials
// are needed. Importing the entry point must not run the migrations.
test('root install includes the commerce migration dependencies', async () => {
  const { migrate } = await import('../../backend/services/commerce/db/migrate.js')
  assert.equal(typeof migrate, 'function')
})
