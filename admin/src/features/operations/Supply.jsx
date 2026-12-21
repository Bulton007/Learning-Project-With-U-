import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Pages, ReadState, useRead } from '../../../../shared/dashboard/reads'
import { money } from '../../../../shared/dashboard/money'
import { WriteForm, Quantity, Field, Warehouse } from './forms'

export const labels = {
  reorder: 'Reorder point changed', receive: 'Receive stock', cancel_incoming: 'Cancel incoming units', adjust_in: 'Add units',
  adjust_out: 'Remove units', hold: 'Place on hold', clear_hold: 'Release hold',
  supplier_create: 'Supplier created', supplier_update: 'Supplier updated', product_create: 'Product created',
  product_update: 'Product updated', purchase: 'Purchase ordered', warehouse: 'Warehouse created',
  position: 'Position added', reserve: 'Reserved', cancel: 'Reservation cancelled', dispatch: 'Dispatched',
  deliver: 'Delivered', return: 'Returned',
}

export function MovementForm({ row, action, ...props }) {
  const [kind, setKind] = useState(action || 'adjust_in')
  const shipment = !!row.purchase_line_id
  const max = shipment ? row.outstanding : ({
    hold: row.available, clear_hold: row.held, adjust_out: row.available,
    adjust_in: 2147483647 - row.on_hand,
  })[kind]
  return <WriteForm {...props} title={shipment ? labels[kind] : 'Adjust stock'} path="stock-movements"
    submit={shipment ? labels[kind] : 'Record adjustment'}
    build={data => ({ positionId: row.position_id, purchaseLineId: row.purchase_line_id,
      kind, units: Number(data.units), reason: data.reason.trim() })}>
    <div className="op-summary">
      <b>{row.name} · {row.sku}</b>
      <p>{row.warehouse} · {shipment ? row.reference + ' · ' + row.outstanding + ' outstanding'
        : row.available + ' available · ' + row.held + ' held'}</p>
    </div>
    {!shipment && <label className="op-field">Action
      <select value={kind} onChange={e => setKind(e.target.value)}>
        {['adjust_in','adjust_out','hold','clear_hold'].map(item =>
          <option key={item} value={item}>{labels[item]}</option>)}
      </select>
    </label>}
    <Quantity label="Units" key={kind} name="units" min={1} max={max} defaultValue={max ? 1 : ''}/>
    {max === 0 && <p className="op-hint">There are no units available for this action.</p>}
    <Field label="Reason or document reference" name="reason" maxLength={300}
      placeholder={shipment ? 'Delivery slip or cancellation reason' : 'Stock count or inspection note'}/>
    <p className="op-hint">This action is recorded in stock history. Corrections require a new entry.</p>
  </WriteForm>
}

export function PurchaseForm({ warehouses, warehouse, ...props }) {
  const [location, setLocation] = useState(warehouse || warehouses[0]?.warehouse_id || '')
  const [search, setSearch] = useState('')
  const [lines, setLines] = useState([])
  const [supplierPage, setSupplierPage] = useState(0)
  const [supplierSearch, setSupplierSearch] = useState('')
  const [selectedSupplier, setSelectedSupplier] = useState(null)
  const [productPage, setProductPage] = useState(0)
  const suppliers = useRead(props.base + 'suppliers?' + new URLSearchParams({
    activeOnly: true, search: supplierSearch.trim(), offset: supplierPage * 25, limit: 25,
  }), supplierSearch ? 220 : 0)
  const supplierRows = suppliers.rows?.filter(row => row.active) || []
  const choices = selectedSupplier && !supplierRows.some(row => row.id === selectedSupplier.id)
    ? [selectedSupplier, ...supplierRows] : supplierRows
  const products = useRead(location && props.base + 'inventory?' +
    new URLSearchParams({ warehouse: location, search: search.trim(), limit: 11, offset: productPage * 10 }), search ? 220 : 0)
  const available = products.rows?.slice(0, 10).filter(row => row.active && !lines.some(l => l.position_id === row.position_id))
  function update(row, field, value) {
    setLines(lines.map(l => l === row ? { ...l, [field]: value } : l))
  }
  function build(data) {
    if (!lines.length) throw new Error('Add at least one product to this order.')
    return {
      supplierId: data.supplierId, reference: data.reference.trim(), expectedOn: data.expectedOn, warehouseId: location,
      lines: lines.map(line => ({ positionId: line.position_id, units: Number(line.units), unitCostKhr: Number(line.cost) })),
    }
  }
  const total = lines.reduce((sum, line) => {
    const price = Number(line.cost), units = Number(line.units)
    return Number.isSafeInteger(price) && Number.isSafeInteger(units) ? sum + BigInt(price) * BigInt(units) : sum
  }, 0n)
  return <WriteForm {...props} path="purchase-orders" title="New purchase order" submit="Place order" build={build}>
    <Field label="Find a supplier" type="search" maxLength={100} required={false}
      placeholder="Supplier name" value={supplierSearch} onChange={e => {
        setSupplierSearch(e.target.value); setSupplierPage(0)
      }}/>
    <ReadState read={suppliers} noun="suppliers"/>
    <label className="op-field">Supplier
      <select name="supplierId" required value={selectedSupplier?.id || ''}
        onChange={e => setSelectedSupplier(choices.find(row => row.id === e.target.value) || null)}>
        <option value="" disabled>Select supplier</option>
        {choices.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select>
    </label>
    {suppliers.rows && !supplierRows.length &&
      <p className="op-hint">{supplierSearch || supplierPage ? 'No active suppliers in these results.' : 'Add an active supplier in Suppliers first.'}</p>}
    <Pages page={supplierPage} next={suppliers.rows?.[0]?.total > (supplierPage + 1) * 25} change={setSupplierPage}/>
    <Warehouse warehouses={warehouses} value={location} onChange={e => {
      setLocation(e.target.value)
      setProductPage(0)
      setLines([])
    }}/>
    {lines.length > 0 && <p className="op-hint">Changing warehouse clears the selected products.</p>}
    <div className="op-pair">
      <Field name="reference" label="PO reference" placeholder="PO-2026-01"/>
      <Field name="expectedOn" type="date" label="Expected arrival" max="9999-12-31" min="0001-01-01"/>
    </div>
    <Field label="Find a product" type="search" maxLength={100} required={false}
      placeholder="Product or SKU" value={search} onChange={e => { setSearch(e.target.value); setProductPage(0) }}/>
    <ReadState read={products} noun="products"/>
    <div className="op-picker">
      {available?.map(row => <button type="button" key={row.position_id} disabled={lines.length >= 25}
        onClick={() => setLines([...lines, { ...row, units: '1', cost: '' }])}>
        <span>{row.name} · {row.sku}</span><Plus size={16}/>
      </button>)}
      {!available?.length && products.rows && <p className="op-hint">No more active products in these results.</p>}
    </div>
    <Pages page={productPage} next={products.rows?.length > 10} change={setProductPage}/>
    {lines.map(line => <div key={line.position_id} className="op-summary">
      <div className="mb-2 flex items-center justify-between gap-2">
        <b>{line.name} · {line.sku}</b>
        <button type="button" aria-label={'Remove ' + line.sku} onClick={() => setLines(lines.filter(l => l !== line))}>
          <Trash2 size={17}/></button>
      </div>
      <div className="op-pair">
        <Quantity min={1} label="Quantity" value={line.units} onChange={e => update(line, 'units', e.target.value)}/>
        <Quantity label="Unit cost (KHR)" value={line.cost} max={999999999999}
          onChange={e => update(line, 'cost', e.target.value)}/>
      </div>
    </div>)}
    <div className="flex justify-between gap-4 font-bold"><span>Total cost</span>{money(total)}</div>
    <p className="op-hint">Placing an order adds incoming stock. Units become available when received.</p>
  </WriteForm>
}
