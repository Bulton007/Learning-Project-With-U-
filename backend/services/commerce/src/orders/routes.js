export const ordersRoutes = store => ({
  '/internal/customer-insights': input => store.customerInsights(input),
  '/internal/customer-notices': input => store.customerNotices(input),
  '/internal/payments': input => store.history(input),
  '/internal/payment-check': input => store.verify(input),
  '/internal/orders': ({ actorId, offset, view, limit }) => store.orders(actorId, offset, view, limit),
  '/internal/checkout': input => store.checkout(input.actorId, input),
  '/internal/delivery-window': input => store.deliveryWindow(input),
  '/internal/delivery': input => store.delivery(input.actorId, input),
  '/internal/seller-orders': input => store.sellerOrders(input.actorId, input.sellerId, input),
  '/internal/seller-order-action': input => store.sellerOrderAction(input.actorId, input.sellerId, input),
})
