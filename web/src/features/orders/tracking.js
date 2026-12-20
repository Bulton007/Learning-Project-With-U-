export const stages = ['Confirmed', 'Preparing', 'In transit', 'Delivered']

export function orderStage(status) {
  if (status === 'Partially delivered') return 2
  if (status === 'Returned' || status === 'Partially returned') return 3
  return stages.indexOf(status)
}

// Dispatched includes deliveries, and delivered includes returns. Display
// mutually exclusive quantities, even for mixed shipments and cancellations.
export function breakdown(line) {
  return [
    ['Confirmed', line.quantity - line.cancelled - line.reserved - line.dispatched],
    ['Preparing', line.reserved],
    ['In transit', line.dispatched - line.delivered],
    ['Delivered', line.delivered - line.returned],
    ['Returned', line.returned],
    ['Cancelled', line.cancelled],
  ].filter(([, count]) => count > 0)
}
