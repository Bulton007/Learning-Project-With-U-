import { useContext, useRef, useState } from 'react'
import { LoaderCircle, Plus, Trash2 } from 'lucide-react'
import { Details, Session } from '../../../../shared/dashboard/reads'
import './operations.css'

export function Field({ label, ...props }) {
  return <label className="op-field">{label}
    <input required maxLength={128} {...props}/>
  </label>
}

export function Quantity({ label, min = 0, max = 2147483647, ...props }) {
  return <Field label={label} type="number" step="1" inputMode="numeric" min={min} max={max} {...props}/>
}

export function Warehouse({ warehouses, value, onChange }) {
  return <label className="op-field">Warehouse
    <select name="warehouseId" required defaultValue={value || ''} onChange={onChange}>
      <option value="" disabled>Select warehouse</option>
      {warehouses.map(w => <option key={w.warehouse_id} value={w.warehouse_id}>{w.name} · {w.code}</option>)}
    </select>
  </label>
}

// Keep the same request ID when retrying an uncertain response. Never apply
// a different payload under the same key.
export function WriteForm({ base, path, title, submit, method = 'POST', build, done, close, children }) {
  const { check } = useContext(Session)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const request = useRef(null)

  async function save(event) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    let body
    try {
      body = JSON.stringify(build(Object.fromEntries(form), form))
    } catch (err) {
      return setError(err.message)
    }
    if (request.current?.body !== body) request.current = { body, id: crypto.randomUUID() }
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/v1/' + base + path, {
        method, body, mode: 'same-origin', signal: AbortSignal.timeout(12000),
        headers: { 'Content-Type': 'application/json', 'X-ByteBay-Client': 'admin',
          'Idempotency-Key': request.current.id },
      })
      if ([401, 403].includes(response.status)) {
        setError('Access changed. Sign in again or ask your manager.')
        await check()
      } else if (response.status === 409) {
        setError(path === 'stock-movements'
          ? 'The quantity is unavailable or this shipment changed. Refresh the stock position before retrying.'
          : 'A code or reference is already used, or the record changed. Check the details and refresh before retrying.')
      } else if ([400, 413].includes(response.status)) {
        setError('Check the required fields, text lengths and quantities.')
      } else {
        if (!response.ok) throw new Error()
        const result = await response.json()
        if (![0, 1].includes(result.applied)) throw new Error()
        done()
      }
    } catch {
      setError('Could not confirm the change. Retry here without editing, or check history before submitting again.')
    } finally {
      setBusy(false)
    }
  }

  return <Details title={title} close={close} busy={busy}>
    <form onSubmit={save}>
      <fieldset className="op-form" disabled={busy}>
        {children}
        {error && <p role="alert" className="text-sm text-alert">{error}</p>}
        <div className="op-buttons">
          <button type="button" className="dash-action" onClick={close}>Cancel</button>
          <button className="op-primary">{busy && <LoaderCircle size={16} className="account-spin"/>}{submit}</button>
        </div>
      </fieldset>
    </form>
  </Details>
}

function Active({ record, label }) {
  return <label className="flex items-center gap-2 text-sm font-bold">
    <input className="size-4 accent-brand" name="active" type="checkbox" defaultChecked={record?.active ?? true}/>
    {label}
  </label>
}

export function WarehouseForm(props) {
  return <WriteForm {...props} title="New warehouse" submit="Create warehouse" path="warehouses"
    build={data => ({ name: data.name.trim(), code: data.code.toUpperCase() })}>
    <Field label="Warehouse name" name="name" placeholder="Phnom Penh"/>
    <Field label="Warehouse code" name="code" pattern="[a-zA-Z0-9][a-zA-Z0-9._\-]{0,31}" maxLength={32} placeholder="PP-01"/>
  </WriteForm>
}

export function SupplierForm({ record, ...props }) {
  return <WriteForm {...props} path={record ? 'suppliers/' + record.id : 'suppliers'}
    title={record ? 'Edit supplier' : 'New supplier'} submit="Save supplier" method={record ? 'PUT' : 'POST'}
    build={data => ({ name: data.name.trim(), contact: data.contact.trim(), version: record?.edit_version, active: !!data.active })}>
    <Field label="Supplier name" name="name" defaultValue={record?.name}/>
    <Field label="Contact details" name="contact" required={false} maxLength={200}
      placeholder="Phone or email" defaultValue={record?.contact}/>
    <Active record={record} label="Available for new orders"/>
  </WriteForm>
}

function LocationFields({ warehouses, warehouse }) {
  return <div className="op-pair">
    <Warehouse warehouses={warehouses} value={warehouse}/>
    <Quantity name="reorderPoint" label="Reorder point" defaultValue="3"/>
  </div>
}

export function ThresholdForm({ row, ...props }) {
  return <WriteForm {...props} title="Edit reorder point" method="PUT" submit="Save threshold"
    path={'positions/' + row.position_id + '/reorder-point'}
    build={data => ({ previous: row.reorder_point, reorderPoint: Number(data.reorderPoint) })}>
    <div className="op-summary">
      <b>{row.name} · {row.sku}</b>
      <p>{row.warehouse} · {row.available} available</p>
    </div>
    <Quantity name="reorderPoint" label="Reorder point" defaultValue={row.reorder_point}/>
    <p className="op-hint">Low stock starts when available units reach this level. Zero available units always shows as out of stock.</p>
  </WriteForm>
}

export function PositionForm({ row, warehouses, ...props }) {
  return <WriteForm {...props} title="Add to warehouse" submit="Add stock position" path={'products/' + row.sku_id + '/positions'}
    build={data => ({ warehouseId: data.warehouseId, reorderPoint: Number(data.reorderPoint) })}>
    <p>{row.name} · {row.sku}</p>
    <LocationFields warehouses={warehouses.filter(w => w.warehouse_id !== row.warehouse_id)}/>
    <p className="op-hint">The new location starts with zero units.</p>
  </WriteForm>
}

export function ProductForm({ record, warehouses, warehouse, ...props }) {
  const [specs, setSpecs] = useState(() => Object.entries(record?.specs || {}).map(([name, value], id) => ({ name, value, id })))
  const next = useRef(specs.length)
  const [image, setImage] = useState(record?.image_url || '')
  function product(data, form) {
    const names = form.getAll('specName').map(key => key.trim())
    const values = form.getAll('specValue').map(value => value.trim())
    if (new Set(names).size !== names.length) throw new Error('Each specification needs a unique name.')
    return {
      name: data.name.trim(), brand: data.brand.trim(), category: data.category, imageUrl: data.imageUrl.trim() || null,
      active: !!data.active, priceKhr: Number(data.priceKhr), warrantyMonths: Number(data.warrantyMonths),
      specs: Object.fromEntries(names.map((key, i) => [key, values[i]])),
      ...(record ? { version: record.edit_version } : {
        code: data.code.toUpperCase(), warehouseId: data.warehouseId, reorderPoint: Number(data.reorderPoint),
      }),
    }
  }
  return <WriteForm {...props} title={record ? 'Edit ' + record.code : 'New product'}
    submit={record ? 'Save product' : 'Create product'} method={record ? 'PUT' : 'POST'}
    path={record ? 'products/' + record.id : 'products'} build={product}>
    <Field name="name" label="Product name" placeholder="NovaBook 14" defaultValue={record?.name}/>
    <div className="op-pair">
      {!record && <Field name="code" label="SKU" maxLength={64} pattern="[a-zA-Z0-9][a-zA-Z0-9._\-]{1,63}" placeholder="NB-14"/>}
      <Field name="brand" label="Brand" required={false} defaultValue={record?.brand}/>
      <label className="op-field">Category
        <select name="category" defaultValue={record?.category || 'component'}>
          {['desktop','laptop','component','accessory','furniture'].map(item =>
            <option value={item} key={item}>{item[0].toUpperCase() + item.slice(1)}</option>)}
        </select>
      </label>
    </div>
    <div className="op-pair">
      <Quantity name="priceKhr" label="Price (KHR)" max={999999999999} defaultValue={record?.price_khr}/>
      <Quantity name="warrantyMonths" label="Warranty (months)" max={600} defaultValue={record?.warranty_months ?? 12}/>
    </div>
    {!record && <LocationFields warehouses={warehouses} warehouse={warehouse}/>}
    <Field name="imageUrl" label="Product image URL" type="url" placeholder="https://…" required={false}
      maxLength={1024} defaultValue={image} onBlur={e => setImage(e.target.value)}/>
    {image.startsWith('https://') && <img src={image} alt="Product preview" referrerPolicy="no-referrer"
      className="max-h-28 rounded-xl object-contain"/>}
    {specs.map(spec => <div key={spec.id} className="flex items-end gap-2">
      <Field name="specName" label="Specification" maxLength={64} defaultValue={spec.name} placeholder="Memory"/>
      <Field name="specValue" label="Value" maxLength={256} defaultValue={spec.value} placeholder="32 GB"/>
      <button type="button" className="dash-action" aria-label="Remove specification"
        onClick={() => setSpecs(specs.filter(s => s.id !== spec.id))}><Trash2 size={16}/></button>
    </div>)}
    <button type="button" className="dash-action justify-self-start" disabled={specs.length >= 24}
      onClick={() => setSpecs([...specs, { id: next.current++ }])}><Plus size={16}/>Add specification</button>
    <Active label="Active listing" record={record}/>
    <p className="op-hint">{record ? 'Listing changes apply across this seller’s warehouses. Inactive products keep their stock and history.'
      : 'New stock starts at zero. Receive a purchase order or record a counted adjustment to add units.'}</p>
  </WriteForm>
}
