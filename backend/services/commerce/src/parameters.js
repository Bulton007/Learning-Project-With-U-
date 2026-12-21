import sql from 'mssql'

export function uuid(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)) {
    throw new TypeError('Expected a UUID')
  }
  return value.toLowerCase()
}
export function integer(value, min, max = 2147483647) {
  if (!Number.isInteger(value) || value < min || value > max) throw new RangeError('Invalid integer')
  return value
}
export function string(value, length) {
  if (typeof value !== 'string' || value.length > length) throw new TypeError('Invalid text')
  return value
}

// Only the gateway supplies the authenticated actor ID.
export function requests(pool) {
  const actor = id => pool.request().input('actor_id', sql.UniqueIdentifier, uuid(id))
  const scoped = (id, seller) => actor(id).input('seller_id', sql.UniqueIdentifier, uuid(seller))
  return { actor, scoped }
}
