// Held and reserved units are separate subsets of physical stock.
export function availability({ onHand, reserved, held, threshold }) {
  const available = onHand - reserved - held
  if (![onHand, reserved, held, threshold].every(n => Number.isSafeInteger(n) && n >= 0) || available < 0) {
    throw new RangeError('Invalid stock count')
  }
  const status = available === 0 ? 'Out of stock' : available <= threshold ? 'Low stock' : 'In stock'
  return { available, status }
}

export function filterInventory(rows, view, query) {
  const term = query.trim().toLowerCase()
  return rows.filter(row => {
    const matches = (row.name + ' ' + row.sku).toLowerCase().includes(term)
    if (view === 'Incoming') return matches && row.incoming > 0
    return matches && (view === 'All' || row.status === view)
  })
}
