import { useCheckout } from '../checkout/Checkout'
import { lazy, Suspense, useContext, useEffect, useRef, useState } from 'react'
import { Heart, Search, ShoppingBag, SlidersHorizontal, UserRound, X } from 'lucide-react'
import { Details, Pages, ReadState, Session, useRead } from '../../../../shared/dashboard/reads'
import { categories, ProductCard, ProductDetail } from './Product'
import { defaults, catalogPath, pageSize } from './filters'
import { Filters, SearchPanel } from './Discovery'
import ShoppingList from '../cart/ShoppingList'
import { useShopping } from '../cart/useShopping'
import './store.css'
import ShopHero from './ShopHero'

const Studio = lazy(() => import('../builds/Studio'))

const titles = { search: 'Search', filter: 'Filters', product: 'Product details', wishlist: 'Wishlist', cart: 'Shopping cart' }

export default function Storefront(props) {
  const session = useContext(Session)
  const [revision, setRevision] = useState(0)
  const refresh = () => setRevision(v => v + 1)
  useEffect(() => {
    if (session.profile) return // Signed-in sessions already refresh on focus and every minute.
    const visible = () => { if (!document.hidden) refresh() }
    window.addEventListener('focus', visible)
    const timer = setInterval(visible, 60000)
    return () => { window.removeEventListener('focus', visible); clearInterval(timer) }
  }, [session.profile])
  return <Session.Provider value={{ ...session, revision }}>
    <Shop {...props} refresh={refresh}/>
  </Session.Provider>
}

function Shop({ brand, theme, dashboard, signIn, initial, refresh, accountError }) {
  const { profile } = useContext(Session)
  const [filters, setFilters] = useState(initial?.filters || defaults)
  const [panel, setPanel] = useState(initial?.panel || '')
  const [id, setId] = useState(initial?.id)
  const [studio, setStudio] = useState('')
  const results = useRef(null)
  const read = useRead(catalogPath(filters))
  const options = useRead('catalog/options')
  const lists = useShopping(refresh)
  const total = read.rows?.[0]?.total ?? 0
  const count = lists.cart.reduce((n, row) => n + row.quantity, 0)
  const chips = {
    search: filters.search, brand: filters.brand,
    sellerId: filters.sellerId && (options.rows?.find(s => s.seller_id === filters.sellerId)?.seller || 'Selected seller'),
    minimum: filters.minimum && 'From ' + filters.minimum + ' KHR',
    maximum: filters.maximum && 'Up to ' + filters.maximum + ' KHR',
    inStock: filters.inStock && 'In stock',
  }
  function open(next, itemId) {
    lists.clear()
    setId(itemId)
    setPanel(next)
    if (next === 'cart' || next === 'wishlist') lists.reload()
  }
  function login(next) {
    signIn({ panel: next, filters, id })
  }
  function close() { open('') }
  function design(mode) {
    setStudio(mode)
    window.scrollTo(0, 0)
  }
  function update(values) {
    if (studio) design('')
    setFilters({ ...filters, page: 0, ...values })
    close()
    results.current.scrollIntoView({ block: 'start' })
  }
  const checkout = useCheckout({ bag: () => open('cart'), dashboard, refresh })
  const actions = {
    checkout: () => { close(); checkout.start() },
    ...lists,
    disabled: lists.busy || !lists.ready,
    view: item => open('product', item.sku_id),
    bag: () => open('cart'),
    save: (item, saved) => profile ? lists.change('wishlist', item, Number(saved)) : signIn({ panel: 'product', id: item.sku_id, filters }),
    add: async (item, quantity) => {
      if (!profile) return signIn({ panel: 'product', id: item.sku_id, filters })
      if (await lists.change('cart', item, quantity)) open('cart')
    },
  }
  const errors = <>
    {lists.error && <p role="alert" className="mb-3 text-alert">{lists.error}{' '}
      <button className="underline" onClick={lists.reload}>Retry</button></p>}
    {lists.notice && <p className="mb-3 text-alert" role="alert">{lists.notice}</p>}
  </>
  return <div className="store">
    <header className="shop-top">
      <nav className="shop-wrap" aria-label="Shopping">
        <button onClick={() => { setFilters(defaults); design('') }}>{brand}</button>
        <button className="shop-query" aria-label="Search" onClick={() => open('search')}>
          <Search size={18}/><span>{filters.search || 'Search products, brands or SKUs'}</span>
        </button>
        {theme}
        <button className="shop-icon" aria-label="Wishlist" onClick={() => open('wishlist')}>
          <Heart size={19}/>{lists.ready && lists.wishlist.length > 0 && <b>{lists.wishlist.length}</b>}
        </button>
        <button className="shop-icon" aria-label="Shopping cart" onClick={actions.bag}>
          <ShoppingBag size={19}/>{lists.ready && count > 0 && <b>{count}</b>}
        </button>
        <button className="account-exit" aria-label={profile ? 'Dashboard' : 'Sign in'}
          onClick={() => profile ? dashboard() : login('')}>
          <UserRound size={17}/><span>{profile ? 'Dashboard' : 'Sign in'}</span>
        </button>
      </nav>
    </header>
    <main className="shop-wrap pb-16">
      {accountError && <p role="alert" className="text-alert">{accountError}</p>}
      {studio && <Suspense fallback={<p role="status">Loading studio…</p>}>
        <Studio startRoom={studio==='room'} close={()=>design('')} view={actions.view}
          search={category=>update({...defaults,category})}/>
      </Suspense>}
      <div hidden={!!studio}>
      <ShopHero explore={() => update(defaults)} design={design}/>

      <section ref={results} className="shop-results" aria-label="Catalog">
        <div className="category-row">
          {Object.entries(categories).map(([key, [name, Icon]]) =>
            <button key={key} aria-pressed={filters.category === key} onClick={() => update({ category: key })}>
              <Icon size={17}/>{name}
            </button>)}
        </div>
        <div className="shop-toolbar">
          <h2>{filters.search ? 'Results for “' + filters.search + '”' : categories[filters.category][0]}
            <span aria-live="polite">{read.rows && (total || !filters.page) ? ' (' + total + ')' : ''}</span>
          </h2>
          <button className="dash-action" onClick={() => open('filter')}><SlidersHorizontal size={15}/>Filters</button>
          <select className="dash-select" aria-label="Sort products" value={filters.sort}
            onChange={e => update({ sort: e.target.value })}>
            <option value="newest">Newest</option><option value="price_asc">Price ↑</option>
            <option value="price_desc">Price ↓</option><option value="name">Name A–Z</option>
          </select>
        </div>
        {Object.values(chips).some(Boolean) && <div className="shop-chips">
          {Object.entries(chips).filter(([, label]) => label).map(([key, label]) =>
            <button key={key} onClick={() => update({ [key]: defaults[key] })}>{label}<X size={14}/></button>)}
          <button onClick={() => update(defaults)}>Clear all</button>
        </div>}
        {!panel && errors}
        <ReadState read={read} noun="products"/>
        {read.rows?.length === 0 && <div className="shop-empty">
          <Search/><p>{filters.page ? 'No more products on this page.' : Object.values(chips).some(Boolean)
            ? 'No products match your filters.' : filters.category
              ? 'No active listings in ' + categories[filters.category][0] + ' yet.'
              : 'No active products in the store yet.'}</p>
          {import.meta.env.DEV && !filters.page && !Object.values(chips).some(Boolean) &&
            <p className="shop-seed-hint">For local testing, run <code>npm run db:seed-demo</code> in a separate terminal, then refresh.</p>}
          <button className="dash-action" onClick={() => { refresh(); update(defaults) }}>Show all products</button>
        </div>}
        <div className="product-grid">
          {read.rows?.map(item => <ProductCard key={item.sku_id} item={item} actions={actions}/>)}
        </div>
        <Pages page={filters.page} next={(filters.page + 1) * pageSize < total} change={page => update({ page })}/>
      </section>
      </div>
    </main>
    {checkout.dialog}
    {panel && <Details key={panel} title={titles[panel]} close={close} busy={lists.busy}>
      {errors}
      {panel === 'search' && <SearchPanel current={filters.search} view={actions.view}
        submit={search => update({ ...defaults, search })}/>}
      {panel === 'filter' && <Filters filters={filters} options={options} apply={draft => update({ ...draft, page: 0 })} reset={() => update(defaults)}/>}
      {panel === 'product' && <ProductDetail id={id} actions={actions}/>}
      {['wishlist', 'cart'].includes(panel) && (profile
        ? <ShoppingList list={panel} actions={actions} close={close}/>
        : <div className="shop-empty"><p>Sign in to access your {panel} across devices.</p>
          <button className="shop-cta" onClick={() => login(panel)}>Sign in</button></div>)}
    </Details>}
  </div>
}
