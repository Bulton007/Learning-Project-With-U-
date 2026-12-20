// Quantities are compared on the server. Never post a price or a customer ID.
export function itemRequest(list, id, quantity, previous) {
  const path = list + '/' + encodeURIComponent(id)
  if (list === 'wishlist') return [path, { method: quantity ? 'PUT' : 'DELETE' }]
  if (!quantity) return [path + '?previous=' + previous, { method: 'DELETE' }]
  return [path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ quantity, previous }),
  }]
}

export function canFulfill(item) {
  return item.active && item.quantity <= Number(item.available)
}

export function subtotal(items) {
  return items.reduce((sum, item) => canFulfill(item) ? sum + BigInt(item.line_khr) : sum, 0n)
}
