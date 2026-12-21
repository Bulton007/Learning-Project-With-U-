export const ordersRoutes = store => ({
  '/internal/payments': input => store.history(input),
  '/internal/payment-check': input => store.verify(input),
  '/internal/orders': ({ actorId, offset, view }) => store.orders(actorId, offset, view),
  '/internal/checkout': input => store.checkout(input.actorId, input),
  '/internal/delivery': input => store.delivery(input.actorId, input),
  '/internal/seller-orders': input => store.sellerOrders(input.actorId, input.sellerId, input),
  '/internal/seller-order-action': input => store.sellerOrderAction(input.actorId, input.sellerId, input),
})
