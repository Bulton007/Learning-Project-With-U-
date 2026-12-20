import { availability } from './stock'

export const inventory = [
  { sku: 'NB-14', name: 'NovaBook 14', onHand: 4, reserved: 4, held: 0, incoming: 24, threshold: 3 },
  { sku: 'MS-02', name: 'Arc Mouse', onHand: 7, reserved: 5, held: 0, incoming: 12, threshold: 3 },
  { sku: 'GC-07', name: 'Aero RTX 5070', onHand: 5, reserved: 0, held: 1, incoming: 8, threshold: 4 },
  { sku: 'RM-21', name: 'Core DDR5 Kit', onHand: 10, reserved: 3, held: 2, incoming: 6, threshold: 3 },
  { sku: 'PC-03', name: 'Studio PC', onHand: 18, reserved: 6, held: 0, incoming: 0, threshold: 3 },
  { sku: 'HS-015', name: 'Aero Wireless', onHand: 7, reserved: 0, held: 0, incoming: 0, threshold: 3 },
].map(row => ({ ...row, ...availability(row) }))
