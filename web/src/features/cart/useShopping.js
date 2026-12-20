import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { Session } from '../../../../shared/dashboard/reads'
import { itemRequest } from './shopping'

async function request(path, options = {}) {
  const response = await fetch('/api/v1/' + path, {
    mode: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(12000),
    ...options, headers: { 'X-ByteBay-Client': 'web', ...options.headers },
  })
  if (!response.ok) throw Object.assign(new Error('Shopping request failed'), { status: response.status })
  const rows = await response.json()
  if (!Array.isArray(rows)) throw new Error('Unexpected response')
  return rows
}

export function useShopping(refresh) {
  const { profile, check, revision } = useContext(Session)
  const [lists, setLists] = useState({ cart: [], wishlist: [] })
  const [ready, setReady] = useState(!profile)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const version = useRef(0)
  const writing = useRef(false)

  const reload = useCallback(async () => {
    if (!profile || writing.current) return
    const current = ++version.current
    try {
      const [cart, wishlist] = await Promise.all([request('cart'), request('wishlist')])
      if (current !== version.current) return
      setLists({ cart, wishlist })
      setReady(true)
      setError('')
    } catch (err) {
      if (current !== version.current) return
      setReady(false)
      setError('Couldn’t load your wishlist and cart.')
      if (err.status === 401) check()
    }
  }, [profile, check, revision])

  useEffect(() => {
    reload()
    return () => { version.current++ }
  }, [reload])

  async function change(list, product, quantity) {
    if (!profile || !ready || writing.current) return false
    const previous = lists.cart.find(row => row.sku_id === product.sku_id)?.quantity ?? 0
    writing.current = true
    version.current++ // Ignore any older read still in flight.
    setBusy(true)
    setNotice('')
    try {
      const rows = await request(...itemRequest(list, product.sku_id, quantity, previous))
      setLists(old => ({ ...old, [list]: rows }))
      return true
    } catch (err) {
      if (err.status === 401) check()
      setNotice(err.status === 409
        ? 'Stock or your cart changed. Check the updated quantities and try again.'
        : 'Couldn’t confirm this change. Check your list before trying again.')
      setReady(false)
      refresh()
      return false
    } finally {
      writing.current = false
      setBusy(false)
    }
  }

  return { ...lists, ready, busy, change, error, notice, clear: () => setNotice(''), reload }
}
