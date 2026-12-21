import sql from 'mssql'
import { requests, uuid, integer, string } from '../parameters.js'

export function catalogStore(pool) {
  const { actor } = requests(pool)
  return {
    async catalog({ skuId, search, category, brand, sellerId, inStock, minimum, maximum, sort, offset, limit }) {
      const { recordset } = await pool.request()
        .input('sku_id', sql.UniqueIdentifier, skuId == null ? null : uuid(skuId))
        .input('search', sql.NVarChar(100), string(search, 100))
        .input('category', sql.NVarChar(128), category == null ? null : string(category, 128))
        .input('brand', sql.NVarChar(128), brand == null ? null : string(brand, 128))
        .input('seller_id', sql.UniqueIdentifier, sellerId == null ? null : uuid(sellerId))
        .input('in_stock', sql.Bit, inStock)
        .input('minimum', sql.BigInt, minimum == null ? null : integer(minimum, 0, Number.MAX_SAFE_INTEGER))
        .input('maximum', sql.BigInt, maximum == null ? null : integer(maximum, 0, Number.MAX_SAFE_INTEGER))
        .input('sort', sql.VarChar(16), string(sort, 16))
        .input('offset', sql.Int, integer(offset, 0))
        .input('limit', sql.Int, integer(limit, 1, 48))
        .execute('commerce.BrowseCatalog')
      return recordset.map(row => ({ ...row, specs: row.specs == null ? null : JSON.parse(row.specs) }))
    },
    async catalogOptions() {
      return (await pool.request().execute('commerce.CatalogOptions')).recordset
    },
    async shoppingList(actorId, list) {
      const result = await actor(actorId).input('list', sql.VarChar(12), string(list, 12))
        .execute('commerce.GetShoppingList')
      return result.recordset
    },
    async setShoppingItem(actorId, { list, skuId, quantity, previous }) {
      const result = await actor(actorId).input('list', sql.VarChar(12), string(list, 12))
        .input('sku_id', sql.UniqueIdentifier, uuid(skuId))
        .input('quantity', sql.Int, integer(quantity, 0))
        .input('previous', sql.Int, previous == null ? null : integer(previous, 0))
        .execute('commerce.SetShoppingItem')
      return result.recordset
    },
    async savedItems(actorId, offset = 0, limit = 8) {
      const result = await actor(actorId).input('offset', sql.Int, integer(offset, 0))
        .input('limit', sql.Int, integer(limit, 1, 100)).execute('commerce.GetSavedItems')
      return result.recordset
    },
  }
}
