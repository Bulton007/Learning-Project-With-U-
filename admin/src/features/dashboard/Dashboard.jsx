import Insights from '../../../../shared/dashboard/Insights'
import Notifications from '../../../../shared/dashboard/Notifications'
import Payments from '../../../../shared/dashboard/Payments'
import Orders from '../orders/Orders'
import InventoryAnalytics from './InventoryAnalytics'
import { Activity, Editor, Management, Navigation } from '../operations/Management'
import { useContext, useState } from 'react'
import { Boxes, ChevronRight, CircleAlert, PackageOpen, Search, Truck, Warehouse } from 'lucide-react'
import { Details, Pages, ReadState, Refresh, Session, useRead } from '../../../../shared/dashboard/reads'
import { money } from '../../../../shared/dashboard/money'
import { inventoryQuery, pageSize, totals } from '../inventory/stock'

const stats = [
  ['All', 'Available units', 'available', Boxes],
  ['Low stock', 'Low stock', 'low_stock', CircleAlert],
  ['Out of stock', 'Out of stock', 'out_of_stock', PackageOpen],
  ['Incoming', 'Incoming units', 'incoming', Truck],
]
const columns = [
  ['on_hand', 'On hand'], ['reserved', 'Reserved'], ['held', 'Held'],
  ['available', 'Available'], ['incoming', 'Incoming'],
]
const counts = new Intl.NumberFormat('en-US')
const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const arrival = value => date.format(new Date(value))
const warehouseName = row => row ? row.name + ' · ' + row.code : 'Warehouse unavailable'

function StockDetails({ base, row, location, close, seller, open, multiple }) {
  const product = useRead(base + 'products/' + row.sku_id)
  const item = product.rows?.[0]
  const [history, setHistory] = useState(false)
  const [incomingPage, setIncomingPage] = useState(0)
  const incoming = useRead(BigInt(row.incoming) > 0n ? base + 'incoming?' +
    new URLSearchParams({ positionId: row.position_id, offset: incomingPage * 25, limit: 25 }) : null)
  const lines = incoming.rows
  return (
    <Details title={row.name} close={close}>
      <p className="text-sm text-muted">{row.sku} · {location}</p>
      <p className="my-3 font-bold">{money(row.price_khr)} · {row.active ? row.status : 'Listing inactive'}</p>
      <ReadState read={product} noun="product"/>
      {item && <div className="mb-4 flex items-center gap-4 text-sm">
        {item.image_url?.startsWith('https://') && <img className="size-20 rounded-xl object-contain" alt={item.name}
          src={item.image_url} referrerPolicy="no-referrer"/>}
        <div>
          <p>{item.brand && item.brand + ' · '}{item.category} · {item.warranty_months} months warranty</p>
          {Object.entries(item.specs).map(([key, value]) =>
            <p className="text-muted" key={key}>{key} · {String(value)}</p>)}
        </div>
      </div>}
      <div className="op-buttons mb-4">
        {seller.canManage && multiple &&
          <button className="dash-action" onClick={() => open('position', row)}>Add to warehouse</button>}
        {seller.canManage && item &&
          <button className="dash-action" onClick={() => open('product', item)}>Edit product</button>}
        {seller.canStock && <button className="dash-action"
          onClick={() => open('reorder', { ...row, warehouse: location })}>Edit reorder point</button>}
        {seller.canStock &&
          <button className="op-primary" onClick={() => open('movement', { ...row, warehouse: location })}>Adjust stock</button>}
      </div>
      <dl className="grid grid-cols-[1fr_auto] gap-2 border-y border-line py-4">
        {[...columns, ['reorder_point', 'Reorder point']].map(([key, title]) =>
          <div key={key} className="contents">
            <dt className="text-sm text-muted">{title}</dt>
            <dd className="text-right font-semibold">{counts.format(row[key])}</dd>
          </div>)}
      </dl>
      <h3 className="mt-5 font-bold">Incoming shipments</h3>
      {BigInt(row.incoming) === 0n || lines?.length === 0
        ? <p className="mt-2 text-sm text-muted">No open shipments.</p>
        : <ReadState read={incoming} noun="shipments"/>}
      {lines?.map(line =>
        <div key={line.purchase_line_id} className="mt-3 rounded-2xl bg-surface p-4 text-sm">
          <div className="flex flex-wrap justify-between gap-2 font-semibold">
            <span>{line.reference}</span><span>Expected {arrival(line.expected_on)}</span>
          </div>
          <p className="mt-1 text-muted">{line.ordered} ordered · {line.received} received · {line.outstanding} outstanding</p>
          {seller.canStock && <button className="dash-action mt-3"
            onClick={() => open('movement', { ...line, name: row.name, warehouse: location }, 'receive')}>Receive</button>}
        </div>)}
      <Pages page={incomingPage} next={lines?.[0]?.total > (incomingPage + 1) * 25} change={setIncomingPage}/>
      {seller.canStock && <button className="dash-action mt-5" aria-expanded={history}
        onClick={() => setHistory(!history)}>{history ? 'Hide' : 'Show'} movement history</button>}
      {history && <Activity base={base} positionId={row.position_id}/>}
    </Details>
  )
}

function Inventory({ seller, chooseSeller, sellers }) {
  const base = 'sellers/' + encodeURIComponent(seller.id) + '/'
  const { check } = useContext(Session)
  const [section, setSection] = useState('Stock')
  const tab = section === 'Payments' ? (seller.canManage ? section : 'Stock')
    : section === 'Orders' ? (seller.canFulfill ? section : 'Stock')
    : seller.canStock ? section : 'Stock'
  const [editor, setEditor] = useState(null)
  const [notice, setNotice] = useState('')
  const [warehouse, setWarehouse] = useState('')
  const [status, setStatus] = useState('All')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState(null)
  const summary = useRead(base + 'stock-summary')
  const stock = useRead(tab === 'Stock' ? base + inventoryQuery({ warehouse, status, search, page }) : null, search ? 250 : 0)
  const values = summary.rows && totals(summary.rows, warehouse)
  const locations = new Map(summary.rows?.map(row => [row.warehouse_id, row]))
  const selectedRow = stock.rows?.find(row => row.position_id === selected)
  function open(type, row, action) {
    setSelected(null)
    setNotice('')
    setEditor({ type, row, action })
  }
  function done() {
    setNotice({
      product: 'Product saved.', warehouse: 'Warehouse created.', position: 'Stock position added.',
      reorder: 'Reorder point updated.', movement: 'Stock movement recorded.', supplier: 'Supplier saved.', purchase: 'Purchase order placed.',
    }[editor.type])
    if (editor.type === 'product' && !editor.row) clear()
    setEditor(null)
    check()
  }
  function filter(value) { setStatus(value); setPage(0) }
  function clear() { filter('All'); setSearch(''); setWarehouse('') }
  return (
    <>
      <div className="my-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-xs font-extrabold uppercase tracking-widest text-brand">Operations</p>
          <h1 className="text-3xl sm:text-4xl">Inventory dashboard</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {seller.canStock && <Notifications key={seller.id} base={base} openItem={row => {
            setSection('Stock')
            setWarehouse(row.warehouse_id)
            setSearch(row.sku)
            filter('All')
            setSelected(row.position_id)
          }}/>}
          {tab === 'Stock' && <Refresh time={stock.time}/>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <select className="dash-select" aria-label="Seller" value={seller.id}
          onChange={e => chooseSeller(e.target.value)}>
          {sellers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        {tab === 'Stock' && <select className="dash-select" aria-label="Warehouse" value={warehouse}
          onChange={e => { setWarehouse(e.target.value); setPage(0) }}>
          <option value="">All warehouses</option>
          {summary.rows?.map(row => <option key={row.warehouse_id} value={row.warehouse_id}>{warehouseName(row)}</option>)}
        </select>}
      </div>
      <Navigation seller={seller} tab={tab} warehouses={summary.rows} open={open}
        choose={next => { setSection(next); setNotice('') }}/>
      {notice && <p role="status" className="op-feedback">{notice}</p>}
      {editor && <Editor editor={editor} base={base} warehouse={warehouse} warehouses={summary.rows || []}
        close={() => setEditor(null)} done={done}/>}
      {tab === 'Payments' ? <Payments key={base} base={base}/> : tab === 'Orders' ? <Orders base={base} seller={seller}/> : tab !== 'Stock' ? <Management tab={tab} base={base} open={open}/> : <>
      <ReadState read={summary} noun="warehouse totals"/>
      {values && <>
        <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          {stats.map(([filterName, label, field, Icon]) =>
            <button key={field} aria-pressed={status === filterName} onClick={() => filter(filterName)}
              className="rounded-2xl border border-line bg-panel p-4 text-left transition-colors hover:border-brand aria-pressed:border-brand aria-pressed:bg-brand/10 sm:p-6">
              <span className="flex items-center justify-between gap-2 text-sm font-semibold text-muted">
                {label}<Icon size={19} className="shrink-0 text-brand"/>
              </span>
              <strong className="mt-3 block text-3xl tabular-nums">{counts.format(values[field])}</strong>
            </button>)}
        </div>
        <p className="mt-3 text-xs text-muted">Totals cover the selected warehouses across all pages. Low and out-of-stock counts are per SKU per warehouse.</p>
        <Insights base={base} warehouse={warehouse}>
          <InventoryAnalytics rows={summary.rows} warehouse={warehouse} status={status} filter={filter}/>
        </Insights>
      </>}
      <section className="mt-6 rounded-3xl border border-line bg-panel p-4 sm:p-7">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-xl">Stock positions</h2>
          <div className="flex w-full flex-wrap gap-2 md:w-auto">
            <label className="flex w-full min-w-0 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm focus-within:border-brand md:w-72">
              <Search size={18} className="shrink-0 text-muted"/>
              <input type="search" aria-label="Search product or SKU" placeholder="Search product or SKU"
                maxLength={100} value={search} onChange={e => { setPage(0); setSearch(e.target.value) }}
                className="min-w-0 grow py-3 outline-none!"/>
            </label>
            <select className="dash-select" aria-label="Stock status" value={status} onChange={e => filter(e.target.value)}>
              {['All','In stock','Low stock','Out of stock','Incoming','On hold','Reserved'].map(label =>
                <option key={label} value={label}>{label === 'All' ? 'All stock' : label}</option>)}
            </select>
            <button className="dash-action" onClick={clear}>Clear filters</button>
          </div>
        </div>
        <ReadState read={stock} noun="inventory"/>
        {stock.rows?.length === 0 && <div className="border-t border-line py-12 text-center text-muted" role="status">
          <Warehouse className="mx-auto mb-3 text-brand" size={32}/>
          {page || search || warehouse || status !== 'All' ? 'No products match these filters.' : 'No stock positions yet.'}
        </div>}
        {summary.rows && stock.rows?.slice(0, pageSize).map(row =>
          <button key={row.position_id} onClick={() => setSelected(row.position_id)}
            className="grid w-full grid-cols-[1fr_auto] items-center gap-3 border-t border-line py-5 text-left hover:text-brand md:grid-cols-[1.65fr_3fr_1fr]">
            <span className="min-w-0">
              <b>{row.name}</b>
              <span className="mt-1 block text-xs text-muted">{row.sku} · {locations.get(row.warehouse_id)?.code}</span>
              {!row.active && <span className="text-xs text-alert">Listing inactive</span>}
            </span>
            <span className="col-span-2 row-start-2 grid grid-cols-5 gap-1 md:col-span-1 md:row-start-auto">
              {columns.map(([field, label]) =>
                <span key={field} className="text-center">
                  <span className="mb-1 block text-[10px] text-muted sm:text-xs">{label}</span>
                  <span className={field === 'available' ? 'font-bold text-brand' : ''}>{counts.format(row[field])}</span>
                </span>)}
            </span>
            <span className="flex items-center justify-end gap-1 text-right">
              <span>
                <span className={'inline-block rounded-full bg-current/10 px-3 py-1.5 text-xs font-bold ' +
                  (row.status === 'In stock' ? 'text-good' : 'text-alert')}>{row.status}</span>
                {row.next_arrival && <span className="mt-1 block text-xs text-muted">Due {arrival(row.next_arrival)}</span>}
              </span>
              <ChevronRight size={15} className="shrink-0 text-muted"/>
            </span>
          </button>)}
        <Pages page={page} next={stock.rows?.length > pageSize} change={setPage}/>
      </section>
      <p className="mt-4 text-sm text-muted">Available units exclude reservations and holds. Incoming units count after receipt.</p>
      {selectedRow && summary.rows && <StockDetails base={base} row={selectedRow}
        seller={seller} open={open} multiple={summary.rows.length > 1}
        location={warehouseName(locations.get(selectedRow.warehouse_id))} close={() => setSelected(null)}/>}
      </>}
    </>
  )
}

export default function Dashboard() {
  const { profile } = useContext(Session)
  const sellers = profile.inventorySellers
  const [chosen, chooseSeller] = useState('')
  const seller = sellers.find(item => item.id === chosen) || sellers[0]
  return <Inventory key={seller.id} seller={seller} sellers={sellers} chooseSeller={chooseSeller}/>
}
