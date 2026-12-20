export const defaults = { search: '', category: '', sellerId: '', brand: '', minimum: '', maximum: '',
  inStock: false, sort: 'newest', page: 0 }
export const pageSize = 12

export function catalogPath({ page, ...filters }) {
  const params = new URLSearchParams({ limit: pageSize, offset: page * pageSize })
  for (const [key, value] of Object.entries(filters)) {
    if (value !== '' && value !== false) params.set(key, String(value).trim())
  }
  return 'catalog?' + params
}

export function priceError({ minimum, maximum }) {
  if ([minimum, maximum].some(v => v && (!/^\d+$/.test(v) || !Number.isSafeInteger(Number(v))))) {
    return 'Enter a whole number of riel for each price.'
  }
  if (minimum && maximum && Number(minimum) > Number(maximum)) {
    return 'Minimum price must be at or below maximum price.'
  }
  return ''
}
