// A warehouse position is a SKU at a single location. Do not count a paged
// subset of inventory as the seller's total, or add incoming units to available.
export function totals(warehouses, warehouse) {
  const result = { available: 0n, low_stock: 0n, out_of_stock: 0n, incoming: 0n }
  for (const row of warehouses) {
    if (warehouse && row.warehouse_id !== warehouse) continue
    for (const key of Object.keys(result)) result[key] += BigInt(row[key])
  }
  return result
}

export const pageSize = 12

export function inventoryQuery({ warehouse, status, search, page }) {
  const params = new URLSearchParams({
    // Request one extra position to detect the last page.
    limit: pageSize + 1,
    offset: page * pageSize,
    status,
  })
  if (warehouse) params.set('warehouse', warehouse)
  if (search.trim()) params.set('search', search.trim())
  return 'inventory?' + params
}
