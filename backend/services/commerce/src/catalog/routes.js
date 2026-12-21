export const catalogRoutes = store => ({
  '/internal/catalog': input => store.catalog(input),
  '/internal/catalog-options': () => store.catalogOptions(),
  '/internal/shopping-list': ({ actorId, list }) => store.shoppingList(actorId, list),
  '/internal/shopping-item': input => store.setShoppingItem(input.actorId, input),
  '/internal/saved-items': ({ actorId, offset, limit }) => store.savedItems(actorId, offset, limit),
})
