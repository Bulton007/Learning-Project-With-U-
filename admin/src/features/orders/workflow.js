// The server enforces the same transitions and permissions on every command.
export const flow = {
  New: { action: 'accept', label: 'Accept order', event: 'Order accepted' },
  Accepted: { action: 'pack', label: 'Mark packed', event: 'Packed' },
  Packed: { action: 'dispatch', label: 'Ship order', event: 'Shipped', field: 'Tracking reference' },
  Shipped: { action: 'deliver', label: 'Confirm delivery', event: 'Delivered' },
  Delivered: { action: 'collect', label: 'Record collection', event: 'Cash collected',
    field: 'Cash receipt reference', manager: true, cash: true },
  Collected: { action: 'return', label: 'Receive return', event: 'Returned to inspection',
    field: 'Return reason', manager: true },
  Returned: { action: 'refund', label: 'Record refund', event: 'Cash refunded',
    field: 'Refund receipt reference', manager: true, cash: true },
}
export const stages = ['All', ...Object.keys(flow), 'Awaiting payment', 'Delivered (QR)', 'Refunded', 'Cancelled']

export function actionData(order, input) {
  const step = flow[order.stage]
  if (!step) throw new Error('This order is closed.')
  const note = input.note?.trim() || ''
  if (step.field && !note) throw new Error('Enter a reference or reason.')
  if (step.cash && (!/^\d+$/.test(input.amount) || BigInt(input.amount) !== BigInt(order.total_khr))) {
    throw new Error('The cash amount must match this seller’s total.')
  }
  return { action: step.action, note, amountKhr: step.cash ? Number(input.amount) : null }
}

export function netCash(summary) {
  return BigInt(summary.collected_khr) - BigInt(summary.refunded_khr)
}
