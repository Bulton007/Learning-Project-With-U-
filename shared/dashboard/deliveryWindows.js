export const slots = {
  morning: '08:00–12:00',
  afternoon: '12:00–17:00',
  evening: '17:00–20:00',
}

export const canSchedule = shipment => shipment?.first_day && ['New', 'Accepted', 'Packed'].includes(shipment.stage)

const date = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
})
export const dayLabel = day => date.format(new Date(day))
export const windowLabel = (day, slot) => dayLabel(day) + ' · ' + slots[slot]

export function deliveryDays({ first_day, last_day }) {
  const start = Date.parse(first_day)
  return Array.from({ length: 30 }, (_, i) => new Date(start + i * 86400000).toISOString().slice(0, 10))
    .filter(day => day <= last_day)
}
