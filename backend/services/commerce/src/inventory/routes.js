export const inventoryRoutes = store => ({
  '/internal/stock-insights': input => store.stockInsights(input),
  '/internal/stock-notices': input => store.stockNotices(input),
  '/internal/administration': input => store.administration(input.actorId, input.sellerId, input),
  '/internal/command': input => store.command(input.actorId, input.sellerId, input),
  '/internal/stock-summary': ({ actorId, sellerId }) => store.summary(actorId, sellerId),
  '/internal/inventory': ({ actorId, sellerId, warehouse, status, search, limit, offset }) =>
    store.inventory(actorId, sellerId, { warehouse, status, search, limit, offset }),
  '/internal/incoming': ({ actorId, sellerId, through, positionId, offset, limit }) =>
    store.incoming(actorId, sellerId, through == null ? null : new Date(through), { positionId, offset, limit }),
})
