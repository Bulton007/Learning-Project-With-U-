export const ordersRoutes = store => ({
  '/internal/orders': ({ actorId, offset, view, limit }) => store.orders(actorId, offset, view, limit),
  '/internal/checkout': input => store.checkout(input.actorId, input),
  '/internal/delivery': input => store.delivery(input.actorId, input),
  '/internal/seller-orders': input => store.sellerOrders(input.actorId, input.sellerId, input),
  '/internal/seller-order-action': input => store.sellerOrderAction(input.actorId, input.sellerId, input),
})
