export const stages = ['Confirmed', 'Preparing', 'In transit', 'Delivered']

export function selectOrders(orders, view) {
  if (view === 'Active') return orders.filter(order => stages.slice(0, -1).includes(order.status))
  if (view === 'Delivered') return orders.filter(order => order.status === 'Delivered')
  return orders
}
