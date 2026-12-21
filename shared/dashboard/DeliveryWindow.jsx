import { useContext, useState } from 'react'
import { CalendarDays, CalendarCheck, Clock3, Sunrise, Sun, Sunset } from 'lucide-react'
import { Session } from './reads'
import { canSchedule, dayLabel, deliveryDays, slots, windowLabel } from './deliveryWindows'

const icons = { morning: Sunrise, afternoon: Sun, evening: Sunset }

export function WindowStatus({ shipment: s }) {
  return <>
    {s.confirmed_day && <p className="mt-2 flex items-start gap-2 text-sm font-bold text-good">
      <CalendarCheck size={16} className="mt-0.5 shrink-0"/>
      Confirmed · {windowLabel(s.confirmed_day, s.confirmed_slot)}
    </p>}
    {s.requested_day && <p className="mt-2 flex items-start gap-2 text-sm font-semibold text-brand">
      <Clock3 size={16} className="mt-0.5 shrink-0"/>
      Requested · {windowLabel(s.requested_day, s.requested_slot)}
    </p>}
  </>
}

export default function DeliveryWindow({ shipment, path, busy, setBusy, saved, back, reload }) {
  const { client, check } = useContext(Session)
  const staff = client === 'admin'
  const days = deliveryDays(shipment)
  const preferred = shipment.requested_day || shipment.confirmed_day
  const [day, choose] = useState(days.includes(preferred) ? preferred : days[0])
  const [slot, pick] = useState(shipment.requested_slot || shipment.confirmed_slot || 'morning')
  const [error, report] = useState('')
  const [stale, conflict] = useState(false)
  const expired = shipment.requested_day && !days.includes(shipment.requested_day)

  async function save() {
    if (busy || stale || !canSchedule(shipment)) return
    setBusy(true)
    report('')
    try {
      const result = await fetch('/api/v1/' + path, {
        method: 'POST', mode: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json', 'X-ByteBay-Client': client },
        body: JSON.stringify({ day, slot, version: shipment.schedule_version }),
        signal: AbortSignal.timeout(12000),
      })
      if ([401,403].includes(result.status)) {
        check()
        report('Your access changed. Reopen this order.')
      } else if ([400,409].includes(result.status)) {
        conflict(true)
        report('This shipment or its available dates changed. Reload before choosing a time.')
      } else {
        if (!result.ok || ![0,1].includes((await result.json()).applied)) throw new Error()
        saved()
      }
    } catch {
      report('Couldn’t confirm this change. Retry or reopen the order to check its status.')
    } finally {
      setBusy(false)
    }
  }

  return <fieldset disabled={busy} className="mt-3 grid min-w-0 gap-3 rounded-2xl border border-line bg-panel p-3 text-sm">
    <legend className="flex items-center gap-2 px-1 font-bold"><CalendarDays size={16}/>Delivery time</legend>
    <p className="text-xs text-muted">Cambodia time · {staff ? 'The customer will receive an update.' : 'The store must confirm your request before shipping.'}</p>
    {expired && <p className="text-xs text-alert">The requested date is no longer available. Choose a new day.</p>}
    <select className="dash-select w-full" aria-label="Delivery date" value={day} onChange={e => choose(e.target.value)}>
      {days.map(d => <option key={d} value={d}>{dayLabel(d)}</option>)}
    </select>
    <div className="flex flex-wrap gap-2">
      {Object.entries(slots).map(([key,time]) => {
        const Icon = icons[key]
        return <button key={key} type="button" aria-pressed={slot === key} onClick={() => pick(key)}
          className="grid grow justify-items-center gap-1 rounded-xl border border-line p-2 text-xs aria-pressed:border-brand aria-pressed:bg-brand/10 aria-pressed:text-brand">
          <Icon size={17}/><b className="capitalize">{key}</b>{time}
        </button>
      })}
    </div>
    {error && <p role="alert" className="text-alert">{error}</p>}
    {stale ? <button className="dash-action justify-center" type="button" onClick={reload}>Reload delivery</button> :
      <button className="rounded-xl bg-brand p-3 font-bold text-panel" type="button" onClick={save}>
        {busy ? 'Saving…' : staff ? 'Confirm delivery time' : 'Send time request'}
      </button>}
    <button className="text-sm font-bold text-muted" type="button" onClick={back}>Back to order</button>
  </fieldset>
}
