import { useState } from 'react'
import { Boxes, QrCode, ShoppingBag, ClipboardList, History, Plus, Users, Warehouse } from 'lucide-react'
import { Pages, ReadState, Refresh, useRead } from '../../../../shared/dashboard/reads'
import { money } from '../../../../shared/dashboard/money'
import { ThresholdForm, SupplierForm, ProductForm, WarehouseForm, PositionForm } from './forms'
import { labels, MovementForm, PurchaseForm } from './Supply'

const tabs = [
  ['Stock', Boxes], ['Orders', ShoppingBag], ['Payments', QrCode], ['Purchase orders', ClipboardList], ['Suppliers', Users], ['History', History],
]

export function Navigation({ tab, choose, seller, open, warehouses }) {
  return <div className="op-navigation">
    {(seller.canStock || seller.canFulfill) && <nav aria-label="Inventory sections">
      {tabs.filter(([name]) => name === 'Payments' ? seller.canManage : name === 'Orders' ? seller.canFulfill : name === 'Stock' || seller.canStock).map(([name, Icon]) => <button key={name} aria-pressed={tab === name} onClick={() => choose(name)}>
        <Icon size={16}/>{name}
      </button>)}
    </nav>}
    {tab === 'Stock' && seller.canManage && <div className="op-buttons">
      <button className="dash-action" onClick={() => open('warehouse')}><Warehouse size={16}/>New warehouse</button>
      <button className="op-primary" disabled={!warehouses?.length} onClick={() => open('product')}>
        <Plus size={17}/>Add product
      </button>
    </div>}
    {tab === 'Purchase orders' && <button className="op-primary" disabled={!warehouses?.length}
      onClick={() => open('purchase')}><Plus size={17}/>New purchase order</button>}
    {tab === 'Suppliers' && <button className="op-primary" onClick={() => open('supplier')}>
      <Plus size={17}/>New supplier</button>}
    {!warehouses?.length && warehouses && tab === 'Stock' &&
      <p className="op-hint">{seller.canManage ? 'Create a warehouse before adding your first product.' : 'Ask a manager to create a warehouse.'}</p>}
  </div>
}

export function Editor({ editor, ...props }) {
  const { type, row, action } = editor
  switch (type) {
    case 'product': return <ProductForm {...props} record={row}/>
    case 'warehouse': return <WarehouseForm {...props}/>
    case 'reorder': return <ThresholdForm {...props} row={row}/>
    case 'position': return <PositionForm {...props} row={row}/>
    case 'supplier': return <SupplierForm {...props} record={row}/>
    case 'purchase': return <PurchaseForm {...props}/>
    case 'movement': return <MovementForm {...props} row={row} action={action}/>
    default: return null
  }
}

function Purchase({ row, open }) {
  return <article className="op-row">
    <div>
      <p className="op-hint">{row.reference} · {row.supplier} · {row.warehouse}</p>
      <h3 className="my-1 font-bold">{row.name} · {row.sku}</h3>
      <p className="op-hint">{row.ordered} × {money(row.unit_cost_khr)} · Due {row.expected_on}</p>
    </div>
    <div>
      <b className={row.outstanding ? 'text-brand' : 'text-good'}>
        {row.outstanding ? row.outstanding + ' outstanding' : 'Closed'}
      </b>
      <p className="op-hint">{row.received} received · {row.cancelled} cancelled</p>
    </div>
    {row.outstanding > 0 && <div className="op-buttons">
      <button className="dash-action" onClick={() => open('movement', row, 'cancel_incoming')}>Cancel units</button>
      <button className="op-primary" onClick={() => open('movement', row, 'receive')}>Receive</button>
    </div>}
  </article>
}

export function Activity({ base, positionId }) {
  const [page, setPage] = useState(0)
  const read = useRead(base + 'history?limit=25&offset=' + page * 25 + (positionId ? '&positionId=' + positionId : ''))
  return <>
    {!positionId && <div className="op-heading"><h2>Activity history</h2><Refresh time={read.time}/></div>}
    <ReadState read={read} noun="history"/>
    {!read.rows?.length && read.rows && <p className="op-hint">No changes recorded.</p>}
    {read.rows?.map(row => <article key={row.event_id} className="op-row">
      <div className="min-w-0">
        <h3 className="font-bold">
          {labels[row.kind] || row.kind}{row.units != null && ' · ' + row.units + ' × ' + row.sku + ' · ' + row.warehouse}
        </h3>
        <p className="mt-1">{row.reference && row.reference + ' · '}{row.reason}</p>
      </div>
      <p className="op-hint">{row.actor} · {new Date(row.recorded_at).toLocaleString()}</p>
    </article>)}
    <Pages page={page} next={read.rows?.[0]?.total > (page + 1) * 25} change={setPage}/>
  </>
}

function SupplyList({ tab, base, open }) {
  const [page, setPage] = useState(0)
  const suppliers = tab === 'Suppliers'
  const read = useRead(base + (suppliers ? 'suppliers' : 'purchase-orders') + '?' + new URLSearchParams({ offset: page * 25, limit: 25 }))
  return <>
    <div className="op-heading"><h2>{tab}</h2><Refresh time={read.time}/></div>
    <ReadState read={read} noun={tab.toLowerCase()}/>
    {read.rows?.length === 0 && <p className="op-hint">{page ? "No more results." : "No " + tab.toLowerCase() + " yet."}</p>}
    {read.rows?.map(row => suppliers
      ? <article key={row.id} className="op-row">
          <div><h3 className="font-bold">{row.name}</h3><p className="op-hint">{row.contact}</p></div>
          <div className="op-buttons">
            <span className={row.active ? 'text-good' : 'text-muted'}>{row.active ? 'Active' : 'Inactive'}</span>
            <button className="dash-action" onClick={() => open('supplier', row)}>Edit supplier</button>
          </div>
        </article>
      : <Purchase key={row.purchase_line_id} row={row} open={open}/>)}
    <Pages page={page} next={read.rows?.[0]?.total > (page + 1) * 25} change={setPage}/>
  </>
}

export function Management({ tab, base, open }) {
  return <section className="mt-6 rounded-3xl border border-line bg-panel p-5 sm:p-7">
    {tab === 'History' ? <Activity base={base}/> : <SupplyList key={tab} tab={tab} base={base} open={open}/>}
  </section>
}
